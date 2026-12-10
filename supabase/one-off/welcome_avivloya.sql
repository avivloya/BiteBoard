-- One-off (Aviv, 2026-12-10): turns on the welcome message (same as migration 0023, safe to run again),
-- then sends the welcome to @avivloya so you can see it, in the app and on the website (where that profile exists).
-- Running it again won't send a second copy.

-- Welcome message from the official @chompo account (Aviv, 2026-12-10).
-- Everyone who makes a profile gets one friendly DM from @chompo, sent by the database itself,
-- so it works the same for the app and the website and nobody can fake it.
--   * App: a row in public.messages, the moment their app profile is created.
--   * Website: added to the @chompo conversation in web_docs, the moment their website profile is created.
-- It goes once per person in each place (the app and the website have separate inboxes), never to @chompo
-- itself, and never to guests without a profile. It also makes the app @chompo profile if it's missing,
-- so the message shows up in the app's Inbox. Safe to run more than once.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Who has been welcomed, and where. Only the database reads or writes it.
create table if not exists private.welcomed (
  user_id uuid not null references auth.users (id) on delete cascade,
  place text not null check (place in ('app', 'web')),
  at timestamptz not null default now(),
  primary key (user_id, place)
);
revoke all on private.welcomed from public, anon, authenticated;
alter table private.welcomed enable row level security; -- no policies: only the functions below use it

-- The message. Short and warm; no weight-loss promises (see the compliance rules).
create or replace function public.welcome_text(who text) returns text
language sql immutable set search_path = '' as $$
  select 'Hi ' || coalesce(nullif(split_part(btrim(coalesce(who, '')), ' ', 1), ''), 'there') || '! 👋 Welcome to Chompo, we''re so happy you''re here. '
      || 'Snap a photo of your meal to log it, find healthy recipes you love, and follow friends for ideas. '
      || 'If you ever have a question, just reply here. Enjoy! 🧡 The Chompo team'
$$;

-- App: new profile → a DM in public.messages.
create or replace function public.welcome_app_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare chompo constant uuid := '33217767-61eb-4acd-a939-7a09b9226e0a';
begin
  if new.id = chompo or not exists (select 1 from auth.users where id = chompo) then return new; end if;
  insert into private.welcomed (user_id, place) values (new.id, 'app') on conflict do nothing;
  if found then
    insert into public.messages (sender, recipient, body) values (chompo, new.id, public.welcome_text(new.name));
  end if;
  return new;
exception when others then
  return new; -- a welcome problem must never stop someone making their profile
end $$;
revoke all on function public.welcome_app_profile() from public, anon, authenticated;

drop trigger if exists profiles_welcome on public.profiles;
create trigger profiles_welcome after insert on public.profiles
  for each row execute function public.welcome_app_profile();

-- Website: new profile document → an item in the @chompo conversation document ("<chompo id>><their id>").
create or replace function public.welcome_web_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  chompo constant uuid := '33217767-61eb-4acd-a939-7a09b9226e0a';
  item jsonb;
begin
  if new.collection <> 'profiles' or new.id <> new.owner::text or new.owner = chompo
     or not exists (select 1 from auth.users where id = chompo) then
    return new;
  end if;
  insert into private.welcomed (user_id, place) values (new.owner, 'web') on conflict do nothing;
  if found then
    item := jsonb_build_object('id', 'welcome-' || new.owner::text, 'to', new.owner::text,
      'text', public.welcome_text(new.data->>'name'), 'at', (extract(epoch from now()) * 1000)::bigint);
    insert into public.web_docs (collection, id, owner, recipient, data)
    values ('messages', chompo::text || '>' || new.owner::text, chompo, new.owner, jsonb_build_object('items', jsonb_build_array(item)))
    on conflict (collection, id) do update
      set data = jsonb_set(public.web_docs.data, '{items}', coalesce(public.web_docs.data->'items', '[]'::jsonb) || item),
          client_id = null;
  end if;
  return new;
exception when others then
  return new;
end $$;
revoke all on function public.welcome_web_profile() from public, anon, authenticated;

drop trigger if exists web_docs_welcome on public.web_docs;
create trigger web_docs_welcome after insert on public.web_docs
  for each row execute function public.welcome_web_profile();

-- The app @chompo profile, so the message has a name and picture in the app. Copies the website profile if there is one.
insert into public.profiles (id, handle, name, bio, photo, verified)
select u.id, 'chompo', coalesce(nullif(w.data->>'name', ''), 'Chompo'),
       coalesce(w.data->>'bio', 'The official Chompo account. Healthy recipes, tips and news.'),
       nullif(w.data->>'photo', ''), true
from auth.users u
left join public.web_docs w on w.collection = 'profiles' and w.id = u.id::text
where u.id = '33217767-61eb-4acd-a939-7a09b9226e0a'
  and not exists (select 1 from public.profiles p where p.id = u.id)
  and not exists (select 1 from public.profiles p where lower(p.handle) = 'chompo');

-- People who already had a profile before today don't get one now; only new people from here on.
insert into private.welcomed (user_id, place)
select id, 'app' from public.profiles on conflict do nothing;
insert into private.welcomed (user_id, place)
select owner, 'web' from public.web_docs where collection = 'profiles' on conflict do nothing;


-- Send it to @avivloya now.
do $$
declare
  chompo constant uuid := '33217767-61eb-4acd-a939-7a09b9226e0a';
  p record;
  item jsonb;
begin
  -- App
  for p in select id, name from public.profiles where lower(handle) = 'avivloya' and id <> chompo loop
    if not exists (select 1 from public.messages where sender = chompo and recipient = p.id and body like 'Hi %Welcome to Chompo%') then
      insert into public.messages (sender, recipient, body) values (chompo, p.id, public.welcome_text(p.name));
    end if;
  end loop;
  -- Website
  for p in select owner as id, data->>'name' as name from public.web_docs
           where collection = 'profiles' and lower(data->>'handle') = 'avivloya' and owner <> chompo loop
    if not exists (select 1 from public.web_docs where collection = 'messages' and id = chompo::text || '>' || p.id::text
                   and data->'items' @> jsonb_build_array(jsonb_build_object('id', 'welcome-' || p.id::text))) then
      item := jsonb_build_object('id', 'welcome-' || p.id::text, 'to', p.id::text,
        'text', public.welcome_text(p.name), 'at', (extract(epoch from now()) * 1000)::bigint);
      insert into public.web_docs (collection, id, owner, recipient, data)
      values ('messages', chompo::text || '>' || p.id::text, chompo, p.id, jsonb_build_object('items', jsonb_build_array(item)))
      on conflict (collection, id) do update
        set data = jsonb_set(public.web_docs.data, '{items}', coalesce(public.web_docs.data->'items', '[]'::jsonb) || item),
            client_id = null;
    end if;
  end loop;
end $$;

select case
  when (select count(*) from public.profiles where lower(handle) = 'avivloya') + (select count(*) from public.web_docs where collection = 'profiles' and lower(data->>'handle') = 'avivloya') = 0
    then 'Welcome is on, but no @avivloya profile was found'
  else 'Welcome sent to @avivloya (app: ' || (select count(*) from public.profiles where lower(handle) = 'avivloya')
       || ', website: ' || (select count(*) from public.web_docs where collection = 'profiles' and lower(data->>'handle') = 'avivloya') || ')'
  end as result;
