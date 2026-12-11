-- Brand Reel Challenge: public submissions, private moderation, and one
-- verified-email vote per contest. Run this migration in Supabase before
-- enabling the public Contest Hub.

create table if not exists public.contest_entries (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (char_length(business_name) between 2 and 120),
  contact_name text not null check (char_length(contact_name) between 2 and 100),
  email text not null check (char_length(email) <= 254),
  website text check (website is null or char_length(website) <= 300),
  category text check (category is null or char_length(category) <= 80),
  reel_url text not null check (char_length(reel_url) <= 500),
  platform text not null check (platform in ('youtube', 'instagram', 'tiktok')),
  thumbnail_url text check (thumbnail_url is null or char_length(thumbnail_url) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 1000),
  vote_count integer not null default 0 check (vote_count >= 0),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.contest_votes (
  id uuid primary key default gen_random_uuid(),
  contest_key text not null default 'brand-reel-concert',
  entry_id uuid not null references public.contest_entries(id) on delete cascade,
  voter_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint contest_votes_one_vote_per_contest unique (contest_key, voter_id)
);

create index if not exists contest_entries_status_created_idx
  on public.contest_entries (status, created_at desc);
create index if not exists contest_entries_email_created_idx
  on public.contest_entries (email, created_at desc);
create index if not exists contest_votes_entry_idx
  on public.contest_votes (entry_id);

alter table public.contest_entries enable row level security;
alter table public.contest_votes enable row level security;

-- The private submissions table contains applicant emails. The browser never
-- reads it directly; the admin uses the server-only service key.
revoke all on table public.contest_entries from anon, authenticated;
revoke all on table public.contest_votes from anon, authenticated;
grant all on table public.contest_entries to service_role;
grant all on table public.contest_votes to service_role;

-- Public list deliberately exposes only approved, safe-to-display columns.
create or replace view public.contest_voting_entries
with (security_invoker = false) as
  select
    id,
    business_name,
    reel_url,
    platform,
    category,
    thumbnail_url,
    vote_count,
    created_at
  from public.contest_entries
  where status = 'approved';

grant select on public.contest_voting_entries to anon, authenticated;

-- This is the only route a logged-in voter has for writing a vote. The unique
-- constraint makes it one vote across the whole contest, not one per reel.
create or replace function public.cast_contest_vote(p_entry_id uuid)
returns table (entry_id uuid, vote_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_vote uuid;
  resulting_vote_count integer;
begin
  if auth.uid() is null then
    raise exception 'Verify your email before voting.';
  end if;

  if not exists (
    select 1 from public.contest_entries
    where id = p_entry_id and status = 'approved'
  ) then
    raise exception 'This reel is not available for voting.';
  end if;

  insert into public.contest_votes (entry_id, voter_id)
  values (p_entry_id, auth.uid())
  on conflict (contest_key, voter_id) do nothing
  returning id into inserted_vote;

  if inserted_vote is null then
    raise exception 'You have already used your vote in this contest.';
  end if;

  update public.contest_entries
  set vote_count = public.contest_entries.vote_count + 1, updated_at = now()
  where public.contest_entries.id = p_entry_id
  returning public.contest_entries.vote_count into resulting_vote_count;

  return query select p_entry_id, resulting_vote_count;
end;
$$;

revoke all on function public.cast_contest_vote(uuid) from public;
grant execute on function public.cast_contest_vote(uuid) to authenticated;
