-- An international server may name its main languages too (10 December
-- 2026): "intl,en,sk" — international first, then up to nine codes. "other"
-- (with language_text) still stands alone.
alter table public.servers drop constraint if exists servers_language_check;
alter table public.servers add constraint servers_language_check check (
  language is null
  or language ~ '^(intl,)?[a-z]{2}(,[a-z]{2}){0,8}$'
  or language ~ '^[a-z]{2}(,[a-z]{2}){0,9}$'
  or language in ('intl', 'other')
);
