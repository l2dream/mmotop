-- The site rebuilds itself (9 December 2026). GitHub's own schedule cannot
-- be relied on for a free repository (runs come hours late or not at all),
-- so the database asks GitHub to run "Refresh from the database"
-- (refresh.yml: checks what changed, then deploys) — at once when a listed
-- server changes (approved, edited, hidden, deleted) and every 30 minutes for
-- the votes. The GitHub token (fine-grained: l2dream/mmotop, Actions read and
-- write) is kept in Supabase Vault as `github_dispatch_token`; without it
-- this does nothing.

create table if not exists public.site_refresh_log (
  id bigserial primary key,
  reason text not null,
  requested_at timestamptz not null default now(),
  request_id bigint
);
alter table public.site_refresh_log enable row level security;

create or replace function public.request_site_refresh(p_reason text default 'manual')
returns bigint
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  token text;
  rid bigint;
begin
  select decrypted_secret into token from vault.decrypted_secrets where name = 'github_dispatch_token' limit 1;
  if token is null or token = '' then return null; end if;
  -- Several approvals in a row: one run is enough (the run reads everything).
  if exists (select 1 from public.site_refresh_log where reason <> 'schedule' and requested_at > now() - interval '2 minutes') and p_reason <> 'schedule' then
    return null;
  end if;
  select net.http_post(
    url := 'https://api.github.com/repos/l2dream/mmotop/actions/workflows/refresh.yml/dispatches',
    body := jsonb_build_object('ref', 'main'),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'mmotop-database',
      'Content-Type', 'application/json'
    )
  ) into rid;
  insert into public.site_refresh_log (reason, request_id) values (p_reason, rid);
  delete from public.site_refresh_log where requested_at < now() - interval '30 days';
  return rid;
end $$;
revoke execute on function public.request_site_refresh(text) from public, anon, authenticated;

create or replace function public.servers_refresh_site()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'approved' then perform public.request_site_refresh('deleted ' || old.id); end if;
    return old;
  end if;
  -- Only what the site shows: a server coming onto it, leaving it, or a
  -- listed one changed (a moderator's fix, a logo, the reward switch).
  if (old.status = 'approved' or new.status = 'approved')
     and (row(new.*) is distinct from row(old.*)) then
    perform public.request_site_refresh(new.status || ' ' || new.id);
  end if;
  return new;
end $$;
revoke execute on function public.servers_refresh_site() from public, anon, authenticated;

drop trigger if exists servers_refresh_site on public.servers;
create trigger servers_refresh_site after update or delete on public.servers
for each row execute function public.servers_refresh_site();

-- The votes: every half hour; refresh.yml deploys only if something changed.
select cron.unschedule('site-refresh') where exists (select 1 from cron.job where jobname = 'site-refresh');
select cron.schedule('site-refresh', '7,37 * * * *', $$select public.request_site_refresh('schedule')$$);
