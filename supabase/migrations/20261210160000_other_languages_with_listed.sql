-- "Other language…" goes with the listed ones, and may name several (10
-- December 2026): `language` is a comma list of "intl" (first), two-letter
-- codes and "other" (last), e.g. "intl,en,other" or "other"; language_text
-- then holds the names of the others, comma-separated ("Tagalog, Hindi").
-- A moderator turns them into codes when approving (AdminQueue).
alter table public.servers drop constraint if exists servers_language_check;
alter table public.servers add constraint servers_language_check check (
  language is null
  or language ~ '^(intl|[a-z]{2}|other)(,([a-z]{2}|other)){0,10}$'
);
alter table public.servers drop constraint if exists servers_language_text_check;
alter table public.servers add constraint servers_language_text_check check (
  language_text is null or char_length(language_text) between 2 and 100
);
alter table public.servers drop constraint if exists servers_other_language;
alter table public.servers add constraint servers_other_language check (
  coalesce(language ~ '(^|,)other$', false) = (language_text is not null)
);
