-- The app is now called Chompo. Updates the messages people see and saves the @chompo username for the
-- official account. Safe to run even if you set up the database after the rename.

create or replace function public.reserved_handles() returns trigger language plpgsql as $$
begin
  if lower(new.handle) in ('chompo', 'snapspoon') and not new.verified then
    raise exception 'That username is saved for the official Chompo account.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.refuse_blocked_words() returns trigger language plpgsql set search_path = '' as $$
declare t text;
begin
  if tg_table_name in ('post_comments', 'messages') then t := new.body;
  elsif tg_table_name = 'profiles' then t := concat_ws(' ', new.handle, new.name, new.bio);
  elsif tg_table_name = 'shared_recipes' then t := (new.recipe - 'image' - 'video' - 'cover')::text;
  end if;
  if public.has_blocked_words(t) then
    raise exception 'That has words that aren''t allowed on Chompo. Please change it and try again.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.web_docs_words() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.collection in ('profiles', 'comments', 'messages', 'challenges')
     and public.has_blocked_words((new.data - 'photo' - 'recipes')::text) then
    raise exception 'That has words that aren''t allowed on Chompo. Please change it and try again.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
