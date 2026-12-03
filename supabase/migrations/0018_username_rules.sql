-- Username and name rules (Aviv, 2026-12-03):
--   * Usernames are all lowercase, and only one person can have a username at a time.
--   * You can change your name once every 5 days, and your username once every 30 days.
--     The username you pick when you sign up doesn't count, so the first change is free.
-- Works for both the app (profiles table) and the website (web_docs "profiles" documents).
-- Safe to run more than once.

-- 1. Lowercase every username that's already saved, and only allow lowercase from now on.
--    (0006 already stops "Aviv" and "aviv" from both existing, so this can't clash.)
update public.profiles set handle = lower(handle) where handle <> lower(handle);
alter table public.profiles drop constraint if exists profiles_handle_check;
alter table public.profiles drop constraint if exists profiles_handle_lowercase;
alter table public.profiles add constraint profiles_handle_lowercase check (handle ~ '^[a-z0-9_.]{3,20}$');

update public.web_docs set data = jsonb_set(data, '{handle}', to_jsonb(lower(data->>'handle')))
  where collection = 'profiles' and data->>'handle' <> lower(data->>'handle');
create unique index if not exists web_docs_profile_handle on public.web_docs (lower(data->>'handle'))
  where collection = 'profiles' and coalesce(data->>'handle', '') <> '';

-- 2. When each person last changed their name and username. Kept apart from the profile, so deleting
--    and re-making a profile doesn't reset the clock. People can read their own row; only the database writes it.
create table if not exists public.name_changes (
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('app', 'web')),
  name text,
  handle text,
  name_changed_at timestamptz,
  handle_changed_at timestamptz,
  primary key (user_id, source)
);
alter table public.name_changes enable row level security;
drop policy if exists "read your own name changes" on public.name_changes;
create policy "read your own name changes" on public.name_changes for select to authenticated using (user_id = auth.uid());

-- Checks a new name/username against the last one, and remembers it. Returns the lowercased username.
create or replace function public.check_name_change(uid uuid, src text, new_name text, new_handle text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  r public.name_changes;
  h text := lower(new_handle);
  name_moved boolean;
  handle_moved boolean;
begin
  select * into r from public.name_changes where user_id = uid and source = src;
  if not found then
    insert into public.name_changes (user_id, source, name, handle) values (uid, src, new_name, h);
    return h;
  end if;
  name_moved := coalesce(new_name, '') is distinct from coalesce(r.name, '') and r.name is not null;
  handle_moved := coalesce(h, '') is distinct from coalesce(r.handle, '') and r.handle is not null;
  if handle_moved and r.handle_changed_at > now() - interval '30 days' then
    raise exception 'You can change your username once every 30 days. Next change: %.',
      to_char(r.handle_changed_at + interval '30 days', 'FMMonth FMDD') using errcode = 'P0001';
  end if;
  if name_moved and r.name_changed_at > now() - interval '5 days' then
    raise exception 'You can change your name once every 5 days. Next change: %.',
      to_char(r.name_changed_at + interval '5 days', 'FMMonth FMDD') using errcode = 'P0001';
  end if;
  update public.name_changes set
    name = new_name,
    handle = h,
    name_changed_at = case when name_moved then now() else name_changed_at end,
    handle_changed_at = case when handle_moved then now() else handle_changed_at end
  where user_id = uid and source = src;
  return h;
end $$;
revoke all on function public.check_name_change(uuid, text, text, text) from public, anon, authenticated;

-- App profiles. (The trigger functions run as the database owner so they can call the checker above,
-- which people can't call directly.)
create or replace function public.profiles_name_rules() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.handle := public.check_name_change(new.id, 'app', new.name, new.handle);
  return new;
end $$;
drop trigger if exists profiles_a_name_rules on public.profiles;
create trigger profiles_a_name_rules before insert or update of handle, name on public.profiles
  for each row execute function public.profiles_name_rules();

-- Website profiles (web_docs, collection "profiles", one document per person).
create or replace function public.web_docs_name_rules() returns trigger language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  if new.collection = 'profiles' and (new.data ? 'handle' or new.data ? 'name') then
    h := public.check_name_change(new.owner, 'web', new.data->>'name', new.data->>'handle');
    if h is not null then
      if h !~ '^[a-z0-9_.]{3,20}$' then
        raise exception 'Use 3 to 20 lowercase letters, numbers, dots or underscores.' using errcode = 'P0001';
      end if;
      if exists (select 1 from public.web_docs w where w.collection = 'profiles' and w.id <> new.id
                 and lower(w.data->>'handle') = h) then
        raise exception '@% is taken. Try another one.', h using errcode = 'P0001';
      end if;
      new.data := jsonb_set(new.data, '{handle}', to_jsonb(h));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists web_docs_a_name_rules on public.web_docs;
create trigger web_docs_a_name_rules before insert or update on public.web_docs
  for each row execute function public.web_docs_name_rules();

-- The unique username rule gives a plain message instead of a database error.
create or replace function public.handle_taken_message() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.profiles where lower(handle) = lower(new.handle) and id <> new.id) then
    raise exception '@% is taken. Try another one.', lower(new.handle) using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists profiles_b_handle_taken on public.profiles;
create trigger profiles_b_handle_taken before insert or update of handle on public.profiles
  for each row execute function public.handle_taken_message();
