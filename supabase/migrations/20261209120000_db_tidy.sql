-- Tidying from the 26 November audit (Supabase advisor), 9 December 2026.

-- 1. profiles_guard: a fixed search_path, as every other function here has.
alter function public.profiles_guard() set search_path = public;

-- 2. Row rules: auth.uid() read once per query, not once per row
--    ((select auth.uid()) is evaluated a single time). Same meaning.
alter policy "profiles: read own" on public.profiles using ((select auth.uid()) = id);
alter policy "profiles: update own" on public.profiles using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
alter policy "servers: owner reads own" on public.servers using ((select auth.uid()) = owner_id);
alter policy "servers: owner adds" on public.servers with check (((select auth.uid()) = owner_id) and (status = 'pending'));
alter policy "servers: owner edits own" on public.servers using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
alter policy "servers: owner deletes own" on public.servers using ((select auth.uid()) = owner_id);
alter policy "postbacks: owner reads" on public.server_postbacks
  using (exists (select 1 from public.servers s where s.id = server_postbacks.server_id and s.owner_id = (select auth.uid())));
alter policy "postbacks: owner updates" on public.server_postbacks
  using (exists (select 1 from public.servers s where s.id = server_postbacks.server_id and s.owner_id = (select auth.uid())));
alter policy "postbacks: owner writes" on public.server_postbacks
  with check (exists (select 1 from public.servers s where s.id = server_postbacks.server_id and s.owner_id = (select auth.uid())));
alter policy "postback_log: owner reads" on public.postback_log
  using (exists (select 1 from public.servers s where s.id = postback_log.server_id and s.owner_id = (select auth.uid())));

-- 3. Indexes under the foreign keys that had none (deleting an account or a
--    server looks these up).
create index if not exists login_requests_approved_user_idx on public.login_requests (approved_user);
create index if not exists postback_retries_server_id_idx on public.postback_retries (server_id);
create index if not exists vote_annulments_by_user_idx on public.vote_annulments (by_user);
create index if not exists votes_user_id_idx on public.votes (user_id);

-- 4. QR sign-in requests long expired. qr-login clears these itself each time
--    a new request starts; these were left from before the last one.
delete from public.login_requests where expires_at < now() - interval '1 hour';
