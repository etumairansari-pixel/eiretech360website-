begin;
alter table public.contest_entries
  add column if not exists age_restricted boolean not null default false,
  add column if not exists preview_url text check (char_length(preview_url) <= 500);

-- Preserve the original Watch link, votes and the approved-only public projection.
create or replace view public.contest_voting_entries
with (security_invoker = false) as
  select id, business_name, reel_url, platform, category, thumbnail_url, vote_count,
         created_at, age_restricted, preview_url
  from public.contest_entries
  where status = 'approved';
notify pgrst, 'reload schema';
commit;
