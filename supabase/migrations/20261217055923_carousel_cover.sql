-- A picture of the owner's own behind the server's card in the carousels
-- (17 Dec 2026). Like the logo: in our storage (server-images); for a server
-- already on the site a new one waits in cover_pending for the moderator
-- while the old one stays, taking it away applies at once.

alter table public.servers add column cover text check (
  cover is null or (
    cover ~ '^https://xpfgjhyuompskzxsmwrc\.supabase\.co/storage/v1/object/public/server-images/'
    and char_length(cover) <= 300
  )
);
alter table public.servers add column cover_pending text check (
  cover_pending is null or (
    cover_pending ~ '^https://xpfgjhyuompskzxsmwrc\.supabase\.co/storage/v1/object/public/server-images/'
    and char_length(cover_pending) <= 300
  )
);

grant insert (cover) on public.servers to authenticated;
grant update (cover, cover_pending) on public.servers to authenticated;

create or replace function public.servers_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if not public.is_admin() then
    new.owner_id := old.owner_id;
    new.logo_pending := old.logo_pending;
    new.cover_pending := old.cover_pending;
    new.moderation_note := old.moderation_note;
    if new.status is distinct from old.status and new.status not in ('hidden', 'pending') then
      new.status := old.status;
    end if;
    if old.status = 'approved' and new.logo is distinct from old.logo then
      if new.logo is null then
        new.logo_pending := null;
      else
        new.logo_pending := new.logo;
        new.logo := old.logo;
      end if;
    end if;
    -- The carousel picture, the same way as the logo.
    if old.status = 'approved' and new.cover is distinct from old.cover then
      if new.cover is null then
        new.cover_pending := null;
      else
        new.cover_pending := new.cover;
        new.cover := old.cover;
      end if;
    end if;
    -- A change to a listed server goes back to review; so does a rejected
    -- server its owner has corrected (it would otherwise stay rejected).
    if (new.name, new.game, new.requested_game, new.chronicle, new.rate, new.rate_text, new.url, new.description, new.language, new.language_text, new.links)
       is distinct from (old.name, old.game, old.requested_game, old.chronicle, old.rate, old.rate_text, old.url, old.description, old.language, old.language_text, old.links)
       and old.status in ('approved', 'rejected') then
      new.status := 'pending';
    end if;
  end if;
  -- Approved: whatever was said against it before no longer stands.
  if new.status = 'approved' then
    new.moderation_note := null;
  end if;
  if new.status = 'approved' and new.game = 'other' then
    raise exception 'Add % to the site before approving this server', new.requested_game
      using errcode = 'check_violation';
  end if;
  if new.status = 'approved' and new.listed_at is null then
    new.listed_at := now();
  end if;
  return new;
end $$;
