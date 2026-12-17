-- Keep existing email votes intact. Browser votes use a separate identity.
create table if not exists public.contest_browser_votes (
  contest_key text not null,
  browser_hash text not null,
  entry_id uuid not null references public.contest_entries(id),
  created_at timestamptz not null default now(),
  primary key (contest_key, browser_hash)
);
create table if not exists public.contest_vote_activity (
  network_hash text not null,
  device_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists contest_network_activity on public.contest_vote_activity(network_hash, created_at);
create index if not exists contest_vote_expiry on public.contest_vote_activity(created_at);
create table if not exists public.contest_vote_limits (
  network_hash text primary key,
  started_at timestamptz not null,
  attempts integer not null
);
create index if not exists contest_limits_expiry on public.contest_vote_limits(started_at);
alter table public.contest_vote_limits enable row level security;
revoke all on public.contest_vote_limits from public, anon, authenticated;
alter table public.contest_browser_votes enable row level security;
alter table public.contest_vote_activity enable row level security;
revoke all on public.contest_browser_votes, public.contest_vote_activity from public, anon, authenticated;

create or replace function public.record_browser_vote(
  p_entry uuid, p_browser text, p_network text, p_device text
) returns table(outcome text, total integer)
language plpgsql security definer set search_path = '' as $$
declare
  campaign constant text := 'brand-reel-concert';
  new_total integer;
  attempts_now integer;
begin
  if p_entry is null or p_browser is null or p_network is null or p_device is null
    or p_browser !~ '^[a-f0-9]{64}$' or p_network !~ '^[a-f0-9]{64}$' or p_device !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid vote parameters';
  end if;
  -- Serialize this network's burst checks. The primary key also covers simultaneous
  -- attempts from the same browser on different networks or different reels.
  perform pg_advisory_xact_lock(hashtextextended(p_network, 0));
  delete from public.contest_vote_limits where started_at < now() - interval '10 minutes';
  insert into public.contest_vote_limits as limits(network_hash,started_at,attempts)
    values(p_network, now(), 1)
    on conflict (network_hash) do update set
      attempts = case when limits.started_at <= now() - interval '1 minute' then 1 else limits.attempts + 1 end,
      started_at = case when limits.started_at <= now() - interval '1 minute' then now() else limits.started_at end
    returning attempts into attempts_now;
  if attempts_now > 30 then
    return query select 'limited', null::integer;
    return;
  end if;
  if exists (select from public.contest_browser_votes
    where contest_key = campaign and browser_hash = p_browser) then
    return query select 'duplicate', null::integer;
    return;
  end if;
  delete from public.contest_vote_activity where created_at < now() - interval '10 minutes';
  if (select count(*) from public.contest_vote_activity
      where network_hash = p_network and created_at > now() - interval '1 minute') >= 8 then
    return query select 'limited', null::integer;
    return;
  end if;
  if exists (select from public.contest_vote_activity
      where network_hash = p_network and device_hash = p_device) then
    return query select 'cooldown', null::integer;
    return;
  end if;

  perform 1 from public.contest_entries where id = p_entry and status = 'approved' for update;
  if not found then
    return query select 'unavailable', null::integer;
    return;
  end if;
  insert into public.contest_browser_votes(contest_key,browser_hash,entry_id)
    values (campaign,p_browser,p_entry) on conflict do nothing;
  if not found then
    return query select 'duplicate', null::integer;
    return;
  end if;
  insert into public.contest_vote_activity(network_hash,device_hash) values(p_network,p_device);
  update public.contest_entries as e set vote_count = e.vote_count + 1, updated_at = now()
    where e.id = p_entry returning e.vote_count into new_total;
  return query select 'ok', new_total;
end;
$$;
revoke all on function public.record_browser_vote(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.record_browser_vote(uuid,text,text,text) to service_role;
