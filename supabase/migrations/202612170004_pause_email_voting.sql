-- Apply at cutover. Keep previous votes, Auth users and the OTP RPC for rollback.
revoke execute on function public.cast_contest_vote(uuid) from public, anon, authenticated;
notify pgrst, 'reload schema';
