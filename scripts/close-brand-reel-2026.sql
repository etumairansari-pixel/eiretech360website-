-- One-time production close. Run only for the 2026 Brand Reel Challenge.
begin;
set local lock_timeout = '5s';
lock table public.contest_entries in share row exclusive mode;
create table if not exists public.contest_results (
  contest_key text primary key,
  winner_id uuid not null references public.contest_entries(id),
  closed_at timestamptz not null default now(),
  standings jsonb not null
);
alter table public.contest_results enable row level security;
revoke all on public.contest_results from public, anon, authenticated;
do $$
declare
  top_entry uuid;
  standings jsonb;
begin
  if exists (select 1 from public.contest_entries where status = 'pending') then
    raise exception 'Review pending entries before closing.';
  end if;
  select id into top_entry from public.contest_voting_entries
    order by vote_count desc, id limit 1;
  if top_entry is distinct from '50acb675-a623-4717-a9f8-bad74190c694'::uuid
     or exists (select 1 from public.contest_voting_entries where id <> top_entry
       and vote_count >= (select vote_count from public.contest_entries where id = top_entry)) then
    raise exception 'The News Peek is not the sole leader. Review the standings.';
  end if;
  select jsonb_agg(to_jsonb(e) order by vote_count desc, id) into standings
    from (select id, business_name, vote_count, reel_url, platform from public.contest_voting_entries) e;
  insert into public.contest_results (contest_key, winner_id, standings)
    values ('brand-reel-concert', top_entry, standings);
end $$;
revoke execute on function public.record_browser_vote(uuid,text,text,text) from service_role, public, anon, authenticated;
revoke insert on public.contest_entries from service_role;
notify pgrst, 'reload schema';
commit;
