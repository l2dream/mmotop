-- The sign-in letter is sent by email-login itself now (in the page's
-- language): its own limit per address, as Supabase's mailer had one.
alter table public.email_login_log add column if not exists email_hash text;
create index if not exists email_login_log_email_idx on public.email_login_log (email_hash, created_at);
