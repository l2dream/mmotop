-- The reward for a vote is on by default (9 December 2026, the owner): every
-- server gets its server_postbacks row, switched on, as it is added. With it
-- on, the vote box asks for the in-game nickname, and the game server learns
-- of the vote by its postback address or by reading the vote list with its
-- key. The owner can still switch it off in the account.
alter table public.server_postbacks alter column enabled set default true;

create or replace function public.servers_reward_on()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into public.server_postbacks (server_id, enabled) values (new.id, true)
  on conflict (server_id) do nothing;
  return new;
end $$;
revoke execute on function public.servers_reward_on() from public, anon, authenticated;

drop trigger if exists servers_reward_on on public.servers;
create trigger servers_reward_on after insert on public.servers
for each row execute function public.servers_reward_on();

-- Every server already added: on as well (the owner asked for the old ones too).
insert into public.server_postbacks (server_id, enabled)
select id, true from public.servers
on conflict (server_id) do update set enabled = true;
