begin;
alter table public.contest_entries drop constraint if exists contest_entries_platform_check;
alter table public.contest_entries add constraint contest_entries_platform_check
  check (platform in ('youtube', 'instagram', 'tiktok', 'facebook'));
create index if not exists contest_entries_public_page_idx
  on public.contest_entries (created_at desc, id desc) where status = 'approved';
commit;
