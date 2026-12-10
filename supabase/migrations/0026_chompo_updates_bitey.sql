-- @chompo updates and Bitey answering @chompo's DMs (Aviv, 2026-12-10).
--   1. Updates: the @chompo account can send one message to everyone (app Inbox and website Inbox) with
--      chompo_broadcast(text). At most one a day, so people don't get spammed. Updates show in the Inbox
--      but don't buzz phones (App Store rule 4.5.4: no promo pushes without opt-in). Blocking @chompo stops them.
--   2. Bitey: when someone messages @chompo, the "chompo-dm" function answers as Bitey (labeled as AI).
--      If @chompo itself (Aviv) wrote in that chat in the last 12 hours, Bitey stays quiet so Aviv can take over.
-- Messages from @chompo now carry a kind: null (written by a person), 'welcome', 'news' or 'bitey'.
-- Needs 0020 (push) and 0023 (welcome). Safe to run more than once.

-- What kind of message it is. Only the database sets it; anything a person sends is a normal message.
alter table public.messages add column if not exists kind text check (kind in ('welcome', 'news', 'bitey'));
create or replace function public.messages_kind_guard() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then new.kind := null; end if;
  return new;
end $$;
drop trigger if exists messages_kind_guard on public.messages;
create trigger messages_kind_guard before insert or update on public.messages
  for each row execute function public.messages_kind_guard();

-- Welcomes sent by 0023 (before kinds existed) are welcomes too, so Bitey doesn't mistake them for Aviv writing.
update public.messages set kind = 'welcome'
where sender = '33217767-61eb-4acd-a939-7a09b9226e0a'::uuid and kind is null and body like 'Hi %Welcome to Chompo, we''re so happy you''re here.%';

-- Sends one message from @chompo to one person, in the app or on the website. Used by the welcome,
-- updates and Bitey. Only the database and the chompo-dm function (service role) can call it.
create or replace function public.chompo_send(to_user uuid, place text, body text, msg_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  chompo constant uuid := '33217767-61eb-4acd-a939-7a09b9226e0a';
  item jsonb;
begin
  if to_user = chompo or coalesce(btrim(body), '') = '' then return; end if;
  if place = 'app' then
    insert into public.messages (sender, recipient, body, kind) values (chompo, to_user, left(body, 1000), msg_kind);
  elsif place = 'web' then
    item := jsonb_build_object('id', coalesce(msg_kind, 'm') || '-' || replace(gen_random_uuid()::text, '-', ''), 'to', to_user::text,
      'text', left(body, 1000), 'at', (extract(epoch from clock_timestamp()) * 1000)::bigint)
      || case when msg_kind is null then '{}'::jsonb else jsonb_build_object('kind', msg_kind) end;
    insert into public.web_docs (collection, id, owner, recipient, data)
    values ('messages', chompo::text || '>' || to_user::text, chompo, to_user, jsonb_build_object('items', jsonb_build_array(item)))
    on conflict (collection, id) do update
      set data = jsonb_set(public.web_docs.data, '{items}', (coalesce(public.web_docs.data->'items', '[]'::jsonb) || item)),
          client_id = null;
  end if;
end $$;
revoke all on function public.chompo_send(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.chompo_send(uuid, text, text, text) to service_role;

-- The welcome (0023) now goes through chompo_send, marked as a welcome.
create or replace function public.welcome_app_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare chompo constant uuid := '33217767-61eb-4acd-a939-7a09b9226e0a';
begin
  if new.id = chompo or not exists (select 1 from auth.users where id = chompo) then return new; end if;
  insert into private.welcomed (user_id, place) values (new.id, 'app') on conflict do nothing;
  if found then perform public.chompo_send(new.id, 'app', public.welcome_text(new.name), 'welcome'); end if;
  return new;
exception when others then
  return new;
end $$;
create or replace function public.welcome_web_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare chompo constant uuid := '33217767-61eb-4acd-a939-7a09b9226e0a';
begin
  if new.collection <> 'profiles' or new.id <> new.owner::text or new.owner = chompo
     or not exists (select 1 from auth.users where id = chompo) then
    return new;
  end if;
  insert into private.welcomed (user_id, place) values (new.owner, 'web') on conflict do nothing;
  if found then perform public.chompo_send(new.owner, 'web', public.welcome_text(new.data->>'name'), 'welcome'); end if;
  return new;
exception when others then
  return new;
end $$;

-- The welcome also says that Bitey answers here, so people know an AI replies before they write.
create or replace function public.welcome_text(who text) returns text
language sql immutable set search_path = '' as $$
  select 'Hi ' || coalesce(nullif(split_part(btrim(coalesce(who, '')), ' ', 1), ''), 'there') || '! 👋 Welcome to Chompo, we''re so happy you''re here. '
      || 'Snap a photo of your meal to log it, find healthy recipes you love, and follow friends for ideas. '
      || 'Questions? Just reply here. Bitey, our AI helper, answers right away, and the Chompo team reads messages too. Enjoy! 🧡'
$$;

-- 1. Updates to everyone. Only the @chompo account can send one, at most once every 20 hours.
create table if not exists private.broadcasts (
  id bigint generated always as identity primary key,
  body text not null,
  sent_at timestamptz not null default now(),
  app_count int not null default 0,
  web_count int not null default 0
);
revoke all on private.broadcasts from public, anon, authenticated;
alter table private.broadcasts enable row level security;

create or replace function public.chompo_broadcast(msg text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  chompo constant uuid := '33217767-61eb-4acd-a939-7a09b9226e0a';
  body text := btrim(coalesce(msg, ''));
  last timestamptz;
  n_app int := 0;
  n_web int := 0;
  r record;
begin
  -- From the app/website only the @chompo account may send; the SQL Editor (no signed-in user) may too.
  if auth.uid() is not null and auth.uid() <> chompo then
    raise exception 'Only the official @chompo account can send updates.' using errcode = 'P0001';
  end if;
  if char_length(body) < 5 then raise exception 'Write the update first.' using errcode = 'P0001'; end if;
  if char_length(body) > 900 then raise exception 'Keep updates under 900 characters.' using errcode = 'P0001'; end if;
  if public.has_blocked_words(body) then
    raise exception 'That has words that aren''t allowed on Chompo.' using errcode = 'P0001';
  end if;
  select max(sent_at) into last from private.broadcasts;
  if last > now() - interval '20 hours' then
    raise exception 'You can send one update a day, so people don''t get too many. Next one after %.',
      to_char(last + interval '20 hours', 'FMMonth FMDD, HH24:MI "UTC"') using errcode = 'P0001';
  end if;
  body := '📣 ' || body;
  for r in select p.id from public.profiles p
           where p.id <> chompo and not exists (select 1 from public.blocks b where (b.blocker = p.id and b.blocked = chompo) or (b.blocker = chompo and b.blocked = p.id)) loop
    perform public.chompo_send(r.id, 'app', body, 'news');
    n_app := n_app + 1;
  end loop;
  for r in select w.owner as id from public.web_docs w
           where w.collection = 'profiles' and w.id = w.owner::text and w.owner <> chompo loop
    perform public.chompo_send(r.id, 'web', body, 'news');
    n_web := n_web + 1;
  end loop;
  insert into private.broadcasts (body, app_count, web_count) values (body, n_app, n_web);
  return format('Update sent: %s in the app, %s on the website.', n_app, n_web);
end $$;
revoke all on function public.chompo_broadcast(text) from public, anon;
grant execute on function public.chompo_broadcast(text) to authenticated;

-- Updates don't buzz phones (they still show in the Inbox). Saves one web call per person too.
drop trigger if exists push_on_message on public.messages;
create trigger push_on_message after insert on public.messages
  for each row when (new.kind is distinct from 'news') execute function public.send_push_webhook();

-- 2. Bitey answers DMs to @chompo. Each new message to @chompo calls the chompo-dm function (same secret as pushes).
insert into private.settings (key, value)
values ('chompo_dm_url', 'https://dbzxbsnkgtlqaeuzpjor.supabase.co/functions/v1/chompo-dm')
on conflict (key) do nothing;

create or replace function public.call_chompo_dm(payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := (select value from private.settings where key = 'chompo_dm_url'),
    body := payload,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-webhook-secret', (select value from private.settings where key = 'webhook_secret')),
    timeout_milliseconds := 5000
  );
exception when others then
  null; -- never stop the message itself
end $$;
revoke all on function public.call_chompo_dm(jsonb) from public, anon, authenticated;

-- App: a new message to @chompo.
create or replace function public.chompo_dm_app() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.recipient = '33217767-61eb-4acd-a939-7a09b9226e0a'::uuid and new.sender <> new.recipient then
    perform public.call_chompo_dm(jsonb_build_object('place', 'app', 'user', new.sender, 'msg', new.id));
  end if;
  return new;
end $$;
revoke all on function public.chompo_dm_app() from public, anon, authenticated;
drop trigger if exists messages_chompo_dm on public.messages;
create trigger messages_chompo_dm after insert on public.messages
  for each row execute function public.chompo_dm_app();

-- Website: the person's conversation document to @chompo got a new message. (The website saves every
-- conversation again whenever you send anything, so only a newer last message counts.)
create table if not exists private.chompo_dm_seen (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_at bigint not null
);
revoke all on private.chompo_dm_seen from public, anon, authenticated;
alter table private.chompo_dm_seen enable row level security;

create or replace function public.chompo_dm_web() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  chompo constant uuid := '33217767-61eb-4acd-a939-7a09b9226e0a';
  newest bigint;
begin
  if new.collection = 'messages' and new.recipient = chompo and new.owner <> chompo then
    select max((i->>'at')::bigint) into newest from jsonb_array_elements(coalesce(new.data->'items', '[]'::jsonb)) i
      where i->>'at' ~ '^\d+$';
    if newest is not null then
      insert into private.chompo_dm_seen as s (user_id, last_at) values (new.owner, newest)
      on conflict (user_id) do update set last_at = excluded.last_at where s.last_at < excluded.last_at;
      if found then
        perform public.call_chompo_dm(jsonb_build_object('place', 'web', 'user', new.owner, 'at', newest));
      end if;
    end if;
  end if;
  return new;
exception when others then
  return new;
end $$;
revoke all on function public.chompo_dm_web() from public, anon, authenticated;
drop trigger if exists web_docs_chompo_dm on public.web_docs;
create trigger web_docs_chompo_dm after insert or update on public.web_docs
  for each row execute function public.chompo_dm_web();

-- Website messages people already sent before today don't get answered now.
insert into private.chompo_dm_seen (user_id, last_at)
select w.owner, max((i->>'at')::bigint)
from public.web_docs w, jsonb_array_elements(coalesce(w.data->'items', '[]'::jsonb)) i
where w.collection = 'messages' and w.recipient = '33217767-61eb-4acd-a939-7a09b9226e0a'::uuid and i->>'at' ~ '^\d+$'
group by w.owner
on conflict (user_id) do nothing;

select 'Chompo updates and Bitey replies are on' as result;
