-- `vote_count` is also an OUT parameter of this function. Qualifying the table
-- column prevents PostgreSQL from treating the increment as ambiguous.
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
  set vote_count = public.contest_entries.vote_count + 1,
      updated_at = now()
  where public.contest_entries.id = p_entry_id
  returning public.contest_entries.vote_count into resulting_vote_count;

  return query select p_entry_id, resulting_vote_count;
end;
$$;

revoke all on function public.cast_contest_vote(uuid) from public;
grant execute on function public.cast_contest_vote(uuid) to authenticated;
