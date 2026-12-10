-- ============================================================================
-- CHOMPO: full database setup, all in one.
-- Paste this whole file into Supabase > SQL Editor > New query, then tap Run.
-- It runs every migration (0001 onward) in order. Safe to run again: running it a
-- second time changes nothing and gives no errors.
-- Made from supabase/migrations by tools/combine-migrations.py (don't edit by hand).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0001_social.sql
-- ---------------------------------------------------------------------------
-- Public profiles, friendships and shared recipes for Chompo.
-- Private data (weight, food log) stays on the device and is never stored here.

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  handle text not null unique check (handle ~ '^[A-Za-z0-9_.]{3,20}$'),
  name text not null,
  bio text not null default '',
  streak int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.shared_recipes (
  id text primary key,
  owner uuid not null references public.profiles on delete cascade,
  recipe jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.friendships (
  user_id uuid not null references public.profiles on delete cascade,
  friend_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

alter table public.profiles enable row level security;
alter table public.shared_recipes enable row level security;
alter table public.friendships enable row level security;

-- Profiles and shared recipes are public to signed-in users; only the owner can write.
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles for select to authenticated using (true);
drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles for update to authenticated using (id = auth.uid());
drop policy if exists "own profile delete" on public.profiles;
create policy "own profile delete" on public.profiles for delete to authenticated using (id = auth.uid());

drop policy if exists "recipes readable" on public.shared_recipes;
create policy "recipes readable" on public.shared_recipes for select to authenticated using (true);
drop policy if exists "own recipes write" on public.shared_recipes;
create policy "own recipes write" on public.shared_recipes for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

-- You see and manage your own friend list.
drop policy if exists "own friendships" on public.friendships;
create policy "own friendships" on public.friendships for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 0002_posts.sql
-- ---------------------------------------------------------------------------
-- Posting recipes with photos, and the For you feed.

create index if not exists shared_recipes_created_at on public.shared_recipes (created_at desc);

-- Recipe photos: anyone can view them; you can only add, replace or delete files in your own folder ({your user id}/...).
insert into storage.buckets (id, name, public) values ('recipe-photos', 'recipe-photos', true)
on conflict (id) do nothing;

drop policy if exists "recipe photos insert own" on storage.objects;
create policy "recipe photos insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'recipe-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "recipe photos update own" on storage.objects;
create policy "recipe photos update own" on storage.objects for update to authenticated
  using (bucket_id = 'recipe-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "recipe photos delete own" on storage.objects;
create policy "recipe photos delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'recipe-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- 0003_profile_photo.sql
-- ---------------------------------------------------------------------------
-- Profile pictures. The file lives in the poster's own folder of the recipe-photos bucket
-- ({user id}/avatar.*), so the storage policies from 0002 already stop anyone else replacing it.
alter table public.profiles add column if not exists photo text;

-- ---------------------------------------------------------------------------
-- 0004_follows.sql
-- ---------------------------------------------------------------------------
-- Following is public: anyone signed in can see who follows whom (for follower counts).
-- Only you can follow or unfollow on your own behalf (the "own friendships" policy from 0001).
drop policy if exists "follows readable" on public.friendships;
create policy "follows readable" on public.friendships for select to authenticated using (true);
create index if not exists friendships_friend_id on public.friendships (friend_id);

-- ---------------------------------------------------------------------------
-- 0005_delete_account.sql
-- ---------------------------------------------------------------------------
-- Lets people delete their own account from the app (required by the App Store and Google Play).
-- Removing the auth user also removes their profile, posts and follows through on delete cascade.
create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = auth.uid();
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------------------
-- 0006_unique_usernames.sql
-- ---------------------------------------------------------------------------
-- Usernames are unique regardless of capitals: "Aviv" and "aviv" can't both exist.
create unique index if not exists profiles_handle_lower on public.profiles (lower(handle));

-- ---------------------------------------------------------------------------
-- 0007_likes_comments_messages.sql
-- ---------------------------------------------------------------------------
-- Likes, comments and direct messages.
-- A post is named "{owner id}:{recipe id}", the same way the website names it.
-- Everything is removed with the person's account (on delete cascade).

create table if not exists public.post_likes (
  post_id text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.post_likes enable row level security;
drop policy if exists "likes readable" on public.post_likes;
create policy "likes readable" on public.post_likes for select to authenticated using (true);
drop policy if exists "like as yourself" on public.post_likes;
create policy "like as yourself" on public.post_likes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "unlike your own" on public.post_likes;
create policy "unlike your own" on public.post_likes for delete to authenticated using (user_id = auth.uid());

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post on public.post_comments (post_id, created_at);
alter table public.post_comments enable row level security;
drop policy if exists "comments readable" on public.post_comments;
create policy "comments readable" on public.post_comments for select to authenticated using (true);
drop policy if exists "comment as yourself" on public.post_comments;
create policy "comment as yourself" on public.post_comments for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "delete your own comments" on public.post_comments;
create policy "delete your own comments" on public.post_comments for delete to authenticated using (user_id = auth.uid());

-- Messages are private: only the sender and the recipient can read them.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipient uuid not null references auth.users (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 1000),
  post jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (body <> '' or post is not null)
);
create index if not exists messages_sender on public.messages (sender, created_at desc);
create index if not exists messages_recipient on public.messages (recipient, created_at desc);
alter table public.messages enable row level security;
drop policy if exists "read your own messages" on public.messages;
create policy "read your own messages" on public.messages for select to authenticated
  using (sender = auth.uid() or recipient = auth.uid());
drop policy if exists "send as yourself" on public.messages;
create policy "send as yourself" on public.messages for insert to authenticated
  with check (sender = auth.uid() and recipient <> auth.uid());

-- The recipient can mark a message as read, and nothing else.
create or replace function public.mark_read(other uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.messages set read_at = now() where recipient = auth.uid() and sender = other and read_at is null;
$$;
revoke all on function public.mark_read(uuid) from public, anon;
grant execute on function public.mark_read(uuid) to authenticated;

-- New messages arrive in the app right away.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 0008_verified.sql
-- ---------------------------------------------------------------------------
-- Verified badge. Only Chompo (the service role or the SQL editor) can turn it on or off;
-- a user's own profile save can never change it. See the Chompo verification rules.

alter table public.profiles add column if not exists verified boolean not null default false;

create or replace function public.keep_verified() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.verified := coalesce(case when tg_op = 'UPDATE' then old.verified end, false);
  end if;
  return new;
end $$;

drop trigger if exists profiles_keep_verified on public.profiles;
create trigger profiles_keep_verified before insert or update on public.profiles
  for each row execute function public.keep_verified();

-- The founder's account.
update public.profiles set verified = true where lower(handle) = 'avivloya';

-- @chompo is the official account. Only a verified profile can use the name.
create or replace function public.reserved_handles() returns trigger language plpgsql as $$
begin
  if lower(new.handle) in ('chompo') and not new.verified then
    raise exception 'That username is saved for the official Chompo account.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Runs after profiles_keep_verified (triggers run in name order), so a user can't sneak verified = true past it.
drop trigger if exists profiles_reserved_handles on public.profiles;
create trigger profiles_reserved_handles before insert or update on public.profiles
  for each row execute function public.reserved_handles();

-- ---------------------------------------------------------------------------
-- 0009_safety_activity_push.sql
-- ---------------------------------------------------------------------------
-- Replies, reporting and blocking, and push notifications.

-- Replies: a comment can answer another comment on the same post.
alter table public.post_comments add column if not exists parent_id uuid references public.post_comments (id) on delete set null;

-- Reports go to Chompo. People can file them but never read them; review them in the Supabase dashboard.
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('post', 'comment', 'user', 'message')),
  target text not null,
  target_user uuid references auth.users (id) on delete set null,
  reason text not null check (char_length(reason) between 1 and 100),
  details text not null default '' check (char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'removed', 'no_action')),
  created_at timestamptz not null default now()
);
create index if not exists reports_open on public.reports (status, created_at);
alter table public.reports enable row level security;
drop policy if exists "report as yourself" on public.reports;
create policy "report as yourself" on public.reports for insert to authenticated with check (reporter = auth.uid());

-- Blocks are private to the person who blocks.
create table if not exists public.blocks (
  blocker uuid not null default auth.uid() references auth.users (id) on delete cascade,
  blocked uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.blocks enable row level security;
drop policy if exists "see your blocks" on public.blocks;
create policy "see your blocks" on public.blocks for select to authenticated using (blocker = auth.uid());
drop policy if exists "block as yourself" on public.blocks;
create policy "block as yourself" on public.blocks for insert to authenticated with check (blocker = auth.uid());
drop policy if exists "unblock" on public.blocks;
create policy "unblock" on public.blocks for delete to authenticated using (blocker = auth.uid());

-- Is either person blocking the other? Used by the rules below without exposing anyone's block list.
create or replace function public.blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a));
$$;
revoke all on function public.blocked_between(uuid, uuid) from public, anon;
grant execute on function public.blocked_between(uuid, uuid) to authenticated;

-- You can't message someone who blocked you (or whom you blocked).
drop policy if exists "send as yourself" on public.messages;
create policy "send as yourself" on public.messages for insert to authenticated
  with check (sender = auth.uid() and recipient <> auth.uid() and not public.blocked_between(sender, recipient));

-- Blocking also unfollows, both ways.
create or replace function public.block_unfollows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friendships where (user_id = new.blocker and friend_id = new.blocked) or (user_id = new.blocked and friend_id = new.blocker);
  return new;
end $$;
drop trigger if exists blocks_unfollow on public.blocks;
create trigger blocks_unfollow after insert on public.blocks for each row execute function public.block_unfollows();

-- Push notifications: each phone saves its Expo push token here.
create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.push_tokens enable row level security;
drop policy if exists "your tokens" on public.push_tokens;
create policy "your tokens" on public.push_tokens for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Activity timestamps for follows already exist (friendships.created_at), likes (post_likes.created_at),
-- comments and messages. The "notify" edge function sends the pushes; connect it in the dashboard under
-- Database › Webhooks for inserts on post_likes, post_comments, friendships and messages (see the launch guide).

-- ---------------------------------------------------------------------------
-- 0010_word_filter_crashes.sql
-- ---------------------------------------------------------------------------
-- Word filter: the database refuses hate, threats, self-harm and pro-eating-disorder words even if someone skips the app.
-- Same list as src/lib/moderation.ts (BLOCKED) and the website. Swearing is starred out by the app, not refused here.

create or replace function public.has_blocked_words(t text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(translate(lower(t), '_.', '  ') ~ '\m(nigger[a-z]*|nigga[a-z]*|niggah|chink[a-z]*|spic|spics|kike[a-z]*|wetback[a-z]*|gook[a-z]*|raghead[a-z]*|towelhead[a-z]*|beaner[a-z]*|coon|coons|jigaboo[a-z]*|paki|pakis|faggot[a-z]*|fag|fags|dyke|dykes|tranny|trannies|shemale[a-z]*|retard|retards|retarded|kys|kill\s+yourself|kill\s+urself|go\s+die|hope\s+you\s+die|neck\s+yourself|drink\s+bleach|slit\s+your\s+wrists|proana|pro\s+ana|promia|pro\s+mia|thinspo[a-z]*|thinspiration|meanspo|bonespo|skinnyspo|starve\s+yourself|child\s+porn|pedo|pedos|pedophile[a-z]*|paedo[a-z]*|cp\s+links|heil\s+hitler|sieg\s+heil|1488|white\s+power)\M', false)
$$;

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

drop trigger if exists post_comments_words on public.post_comments;
create trigger post_comments_words before insert or update on public.post_comments for each row execute function public.refuse_blocked_words();
drop trigger if exists messages_words on public.messages;
create trigger messages_words before insert or update on public.messages for each row execute function public.refuse_blocked_words();
drop trigger if exists profiles_words on public.profiles;
create trigger profiles_words before insert or update on public.profiles for each row execute function public.refuse_blocked_words();
drop trigger if exists shared_recipes_words on public.shared_recipes;
create trigger shared_recipes_words before insert or update on public.shared_recipes for each row execute function public.refuse_blocked_words();

-- Crash reports. The app sends one when it hits an error; only you can read them (Table Editor › app_errors).
create table if not exists public.app_errors (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  message text not null check (char_length(message) <= 500),
  stack text check (char_length(stack) <= 4000),
  screen text check (char_length(screen) <= 200),
  platform text check (char_length(platform) <= 40),
  app_version text check (char_length(app_version) <= 40),
  fatal boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.app_errors enable row level security;
drop policy if exists "anyone can send a crash report" on public.app_errors;
create policy "anyone can send a crash report" on public.app_errors for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 0011_ai_usage.sql
-- ---------------------------------------------------------------------------
-- Weekly AI uses per account, counted by the AI function (supabase/functions/ai) so the free limit can't be skipped.
-- Only the function (service role) reads or writes this table. Weeks start on Monday (UTC).
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  week date not null,
  scans int not null default 0,
  recipes int not null default 0,
  fixes int not null default 0,
  bitey int not null default 0,
  primary key (user_id, week)
);
alter table public.ai_usage enable row level security;

-- Adds one use of `kind` this week if the account is under `lim`. Returns true when the use is allowed.
create or replace function public.use_ai(uid uuid, kind text, lim int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  wk date := date_trunc('week', now() at time zone 'utc')::date;
  used int;
begin
  if kind not in ('scans', 'recipes', 'fixes', 'bitey') then raise exception 'unknown kind %', kind; end if;
  insert into public.ai_usage (user_id, week) values (uid, wk) on conflict do nothing;
  execute format('update public.ai_usage set %1$I = %1$I + 1 where user_id = $1 and week = $2 and %1$I < $3 returning %1$I', kind)
    into used using uid, wk, lim;
  return used is not null;
end $$;

revoke all on function public.use_ai(uuid, text, int) from public, anon, authenticated;
grant execute on function public.use_ai(uuid, text, int) to service_role;

-- How many AI uses you have left is shown in the app from this (your own rows only).
drop policy if exists "read own ai usage" on public.ai_usage;
create policy "read own ai usage" on public.ai_usage for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 0012_user_data.sql
-- ---------------------------------------------------------------------------
-- Cloud backup of the app's private data (food log, weigh-ins, targets, boards, own recipes, water).
-- One row per account, readable and writable only by its owner. Deleting the account deletes it.
create table if not exists public.user_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;

drop policy if exists "read own data" on public.user_data;
create policy "read own data" on public.user_data for select to authenticated using (user_id = auth.uid());
drop policy if exists "add own data" on public.user_data;
create policy "add own data" on public.user_data for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "change own data" on public.user_data;
create policy "change own data" on public.user_data for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 0013_website_docs.sql
-- ---------------------------------------------------------------------------
-- Storage for the Chompo website (docs/index.html, served by GitHub Pages).
-- The website keeps its data as small JSON documents, like "data/users/<you>/day-2026-11-25" or "profiles/<you>".
-- docs/cloud.js reads and writes them here after you sign in with Google.
--
-- Who can see what:
--   data/users/<you>/...  your food log, boards, goals, recipes: only you
--   profiles, likes, comments: everyone signed in (they're public on the site), but you only write your own
--   messages: one row per conversation, seen only by the sender and the person it's to
--   reports: only you (read them in the Table Editor)

create table if not exists public.web_docs (
  collection text not null check (char_length(collection) <= 120),
  id text not null check (char_length(id) <= 120),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipient uuid references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  client_id text check (char_length(client_id) <= 40),
  updated_at timestamptz not null default now(),
  primary key (collection, id),
  constraint web_docs_size check (pg_column_size(data) < 1000000)
);

create index if not exists web_docs_owner on public.web_docs (owner);
create index if not exists web_docs_recipient on public.web_docs (recipient) where recipient is not null;

-- Where you're allowed to write.
create or replace function public.web_doc_allowed(c text, i text, r uuid) returns boolean
language sql stable set search_path = '' as $$
  select case
    when c = 'data/users/' || auth.uid()::text then r is null
    when c in ('profiles', 'likes', 'comments', 'reports') then i = auth.uid()::text and r is null
    when c = 'messages' then r is not null and i = auth.uid()::text || '>' || r::text
    else false
  end
$$;

alter table public.web_docs enable row level security;

drop policy if exists "read own, shared, or messages to you" on public.web_docs;
create policy "read own, shared, or messages to you" on public.web_docs for select to authenticated
  using (owner = auth.uid() or recipient = auth.uid() or collection in ('profiles', 'likes', 'comments'));
drop policy if exists "add your own" on public.web_docs;
create policy "add your own" on public.web_docs for insert to authenticated
  with check (owner = auth.uid() and public.web_doc_allowed(collection, id, recipient));
drop policy if exists "change your own" on public.web_docs;
create policy "change your own" on public.web_docs for update to authenticated
  using (owner = auth.uid())
  with check (owner = auth.uid() and public.web_doc_allowed(collection, id, recipient));
drop policy if exists "delete your own" on public.web_docs;
create policy "delete your own" on public.web_docs for delete to authenticated
  using (owner = auth.uid());

-- Same word filter as the app (migration 0010) for public text and messages.
create or replace function public.web_docs_words() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.collection in ('profiles', 'comments', 'messages')
     and public.has_blocked_words((new.data - 'photo' - 'recipes')::text) then
    raise exception 'That has words that aren''t allowed on Chompo. Please change it and try again.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists web_docs_words on public.web_docs;
create trigger web_docs_words before insert or update on public.web_docs
  for each row execute function public.web_docs_words();

-- Live updates (new likes, comments, messages, and your other devices).
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'web_docs') then
    alter publication supabase_realtime add table public.web_docs;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 0014_challenges_classes_chefs.sql
-- ---------------------------------------------------------------------------
-- Group challenges with leaderboards, live cooking classes, and healthy chef profiles.

-- Challenges: anyone signed in can start one; everyone can see them.
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 60),
  about text not null default '' check (char_length(about) <= 300),
  days int not null default 30 check (days between 3 and 100),
  starts_on date not null default current_date,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.challenges enable row level security;
drop policy if exists "challenges are public" on public.challenges;
create policy "challenges are public" on public.challenges for select using (true);
drop policy if exists "start a challenge" on public.challenges;
create policy "start a challenge" on public.challenges for insert to authenticated with check (created_by = auth.uid());
drop policy if exists "creator can delete" on public.challenges;
create policy "creator can delete" on public.challenges for delete to authenticated using (created_by = auth.uid());

create table if not exists public.challenge_members (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
alter table public.challenge_members enable row level security;
drop policy if exists "members are public" on public.challenge_members;
create policy "members are public" on public.challenge_members for select using (true);
drop policy if exists "join yourself" on public.challenge_members;
create policy "join yourself" on public.challenge_members for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "leave yourself" on public.challenge_members;
create policy "leave yourself" on public.challenge_members for delete to authenticated using (user_id = auth.uid());

-- One check-in per person per day. The leaderboard counts them.
create table if not exists public.challenge_checkins (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  day date not null default current_date,
  primary key (challenge_id, user_id, day),
  foreign key (challenge_id, user_id) references public.challenge_members (challenge_id, user_id) on delete cascade
);
alter table public.challenge_checkins enable row level security;
drop policy if exists "check-ins are public" on public.challenge_checkins;
create policy "check-ins are public" on public.challenge_checkins for select using (true);
drop policy if exists "check in yourself" on public.challenge_checkins;
create policy "check in yourself" on public.challenge_checkins for insert to authenticated
  with check (user_id = auth.uid() and day between current_date - 1 and current_date + 1);
drop policy if exists "undo your check-in" on public.challenge_checkins;
create policy "undo your check-in" on public.challenge_checkins for delete to authenticated using (user_id = auth.uid());

-- Official starter challenges.
insert into public.challenges (title, about, days, created_by)
select v.title, v.about, v.days, null::uuid from (values
  ('30 days, no soda', 'Swap soda for water, tea or sparkling water. Check in every day you skip it.', 30, null),
  ('Protein at breakfast', 'Get 25 g of protein before 10am for two weeks.', 14, null),
  ('Log every meal', 'Snap or log every meal for 21 days in a row.', 21, null),
  ('10k steps a day', 'Walk 10,000 steps a day for a month.', 30, null)
) as v(title, about, days, created_by)
where not exists (select 1 from public.challenges c where c.title = v.title and c.created_by is null);

-- Healthy chef profiles: like the verified badge, only Chompo can turn this on.
alter table public.profiles add column if not exists chef boolean not null default false;
alter table public.profiles add column if not exists specialty text not null default '' check (char_length(specialty) <= 60);

create or replace function public.keep_chef() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.chef := coalesce(case when tg_op = 'UPDATE' then old.chef end, false);
  end if;
  return new;
end $$;
drop trigger if exists profiles_keep_chef on public.profiles;
create trigger profiles_keep_chef before insert or update on public.profiles
  for each row execute function public.keep_chef();

-- Live cooking classes. Verified accounts and chefs can host; the class itself runs on a link
-- (Instagram Live, YouTube Live, Zoom...). Everyone can see the schedule and save a spot.
create table if not exists public.cooking_classes (
  id uuid primary key default gen_random_uuid(),
  host uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 80),
  about text not null default '' check (char_length(about) <= 500),
  starts_at timestamptz not null,
  minutes int not null default 45 check (minutes between 10 and 240),
  link text not null check (link ~ '^https://'),
  created_at timestamptz not null default now()
);
alter table public.cooking_classes enable row level security;
drop policy if exists "classes are public" on public.cooking_classes;
create policy "classes are public" on public.cooking_classes for select using (true);
drop policy if exists "verified hosts add classes" on public.cooking_classes;
create policy "verified hosts add classes" on public.cooking_classes for insert to authenticated
  with check (host = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and (p.verified or p.chef)));
drop policy if exists "hosts remove their classes" on public.cooking_classes;
create policy "hosts remove their classes" on public.cooking_classes for delete to authenticated using (host = auth.uid());

create table if not exists public.class_rsvps (
  class_id uuid not null references public.cooking_classes (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (class_id, user_id)
);
alter table public.class_rsvps enable row level security;
drop policy if exists "rsvps are public" on public.class_rsvps;
create policy "rsvps are public" on public.class_rsvps for select using (true);
drop policy if exists "rsvp yourself" on public.class_rsvps;
create policy "rsvp yourself" on public.class_rsvps for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "cancel your rsvp" on public.class_rsvps;
create policy "cancel your rsvp" on public.class_rsvps for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 0015_ai_usage_live.sql
-- ---------------------------------------------------------------------------
-- Live camera guesses get their own weekly count, so they don't use up photo scans.
alter table public.ai_usage add column if not exists live int not null default 0;

create or replace function public.use_ai(uid uuid, kind text, lim int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  wk date := date_trunc('week', now() at time zone 'utc')::date;
  used int;
begin
  if kind not in ('scans', 'recipes', 'fixes', 'bitey', 'live') then raise exception 'unknown kind %', kind; end if;
  insert into public.ai_usage (user_id, week) values (uid, wk) on conflict do nothing;
  execute format('update public.ai_usage set %1$I = %1$I + 1 where user_id = $1 and week = $2 and %1$I < $3 returning %1$I', kind)
    into used using uid, wk, lim;
  return used is not null;
end $$;

revoke all on function public.use_ai(uuid, text, int) from public, anon, authenticated;
grant execute on function public.use_ai(uuid, text, int) to service_role;

-- ---------------------------------------------------------------------------
-- 0016_web_challenges.sql
-- ---------------------------------------------------------------------------
-- Website challenges (docs/extras.js): each person keeps one public "challenges/<their id>" document with the
-- challenges they started, the ones they joined and their daily check-ins. Everyone signed in can read them
-- to build the leaderboards; you can only write your own. Same word filter as profiles and comments.

create or replace function public.web_doc_allowed(c text, i text, r uuid) returns boolean
language sql stable set search_path = '' as $$
  select case
    when c = 'data/users/' || auth.uid()::text then r is null
    when c in ('profiles', 'likes', 'comments', 'reports', 'challenges') then i = auth.uid()::text and r is null
    when c = 'messages' then r is not null and i = auth.uid()::text || '>' || r::text
    else false
  end
$$;

drop policy if exists "read own, shared, or messages to you" on public.web_docs;
create policy "read own, shared, or messages to you" on public.web_docs for select to authenticated
  using (owner = auth.uid() or recipient = auth.uid() or collection in ('profiles', 'likes', 'comments', 'challenges'));

create or replace function public.web_docs_words() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.collection in ('profiles', 'comments', 'messages', 'challenges')
     and public.has_blocked_words((new.data - 'photo' - 'recipes')::text) then
    raise exception 'That has words that aren''t allowed on Chompo. Please change it and try again.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 0017_rename_chompo.sql
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 0018_username_rules.sql
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 0019_for_you.sql
-- ---------------------------------------------------------------------------
-- For You feed (Aviv, 2026-12-05): the Watch feed learns what each person likes and is different every open.
--   * video_events: what each person did with each video (watched, finished, rewatched, skipped, liked, saved...).
--   * for_you_feed(): ranks posts for the signed-in person from their taste (tags, meal types, creators),
--     who they follow, how fresh each post is and how much everyone else engaged with it, with a little shuffle.
-- The app also ranks on the phone, so the feed still works before this is run.
-- A post is named "{owner id}:{recipe id}" (Chompo starter videos are "chompo:r1" and so on).
-- Safe to run more than once.

create table if not exists public.video_events (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  post_id text not null,
  kind text not null check (kind in ('view', 'watch', 'complete', 'rewatch', 'skip', 'like', 'unlike', 'save', 'comment', 'share', 'not_interested', 'follow')),
  ms integer not null default 0 check (ms between 0 and 3600000),
  created_at timestamptz not null default now()
);
create index if not exists video_events_user on public.video_events (user_id, created_at desc);
create index if not exists video_events_post on public.video_events (post_id, created_at desc);
alter table public.video_events enable row level security;
drop policy if exists "log your own video events" on public.video_events;
create policy "log your own video events" on public.video_events for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "read your own video events" on public.video_events;
create policy "read your own video events" on public.video_events for select to authenticated using (user_id = auth.uid());

-- How much each action says "I like this".
create or replace function public.video_event_weight(kind text, ms integer) returns double precision
language sql immutable as $$
  select case kind
    when 'complete' then 2 when 'rewatch' then 3 when 'like' then 3 when 'unlike' then -2 when 'save' then 4
    when 'comment' then 3 when 'share' then 4 when 'follow' then 4 when 'skip' then -1.5 when 'not_interested' then -8
    when 'watch' then least(2.0, ms / 15000.0) else 0 end;
$$;

-- Posts ranked For You. Returns the newest 400 posts scored, best first; the app adds its own shuffle on top.
create or replace function public.for_you_feed(lim integer default 80)
returns table (id text, owner uuid, recipe jsonb, created_at timestamptz, handle text, score double precision, seen boolean)
language sql volatile security definer set search_path = '' as $$
  with me as (select auth.uid() as uid),
  candidates as (
    select s.id, s.owner, s.recipe, s.created_at, p.handle, s.owner::text || ':' || s.id as key
    from public.shared_recipes s join public.profiles p on p.id = s.owner, me
    where s.owner <> me.uid and not public.blocked_between(me.uid, s.owner)
      and (s.recipe ? 'video' or s.recipe ? 'slides')
    order by s.created_at desc limit 400
  ),
  -- My last 60 days of events, joined to the post they were about.
  mine as (
    select e.post_id, public.video_event_weight(e.kind, e.ms) * exp(-extract(epoch from now() - e.created_at) / (86400.0 * 30)) as w, e.kind
    from public.video_events e, me where e.user_id = me.uid and e.created_at > now() - interval '60 days'
  ),
  my_posts as (
    select s.owner, s.recipe, m.w from mine m join public.shared_recipes s on s.owner::text || ':' || s.id = m.post_id
  ),
  tag_taste as (
    select lower(t) as tag, sum(w) as w from my_posts,
      lateral (select jsonb_array_elements_text(coalesce(recipe->'tags', '[]'::jsonb)) as t union all select recipe->>'cat') x
    where t is not null group by 1
  ),
  creator_taste as (select owner, sum(w) as w from my_posts group by owner),
  seen as (
    select post_id, bool_or(kind in ('complete', 'rewatch', 'not_interested')) as done, sum(case when kind in ('view', 'watch') then 1 else 0 end) as n
    from mine group by post_id
  ),
  -- Everyone's engagement in the last 14 days, as a rate per view so small posts can still win.
  pop as (
    select e.post_id,
      sum(case e.kind when 'view' then 1 else 0 end) as views,
      sum(case when e.kind in ('like', 'save', 'share', 'comment', 'complete', 'rewatch') then public.video_event_weight(e.kind, 0)
               when e.kind in ('skip', 'not_interested') then public.video_event_weight(e.kind, 0) / 2 else 0 end) as good
    from public.video_events e where e.created_at > now() - interval '14 days'
      and e.post_id in (select key from candidates)
    group by e.post_id
  ),
  scored as (
    select c.*,
      coalesce((select sum(tanh(tt.w / 12)) / sqrt(greatest(1, count(*))) from tag_taste tt
        where tt.tag in (select lower(jsonb_array_elements_text(coalesce(c.recipe->'tags', '[]'::jsonb))) union select lower(c.recipe->>'cat'))), 0) * 1.4
      + coalesce(tanh((select ct.w from creator_taste ct where ct.owner = c.owner) / 10) * 1.2, 0)
      + case when exists (select 1 from public.friendships f, me where f.user_id = me.uid and f.friend_id = c.owner) then 0.8 else 0 end
      + exp(-extract(epoch from now() - c.created_at) / (3600.0 * 72)) * 1.2
      + coalesce(tanh((select pp.good / (pp.views + 5) from pop pp where pp.post_id = c.key)), 0) * 1.5
      + coalesce((select count(*) from public.post_likes l where l.post_id = c.key), 0)::double precision ^ 0.5 * 0.08
      - case when sd.done then 3 when sd.n > 0 then 1.2 else 0 end
      + random() * 0.4 as score,
      sd.post_id is not null as seen
    from candidates c left join seen sd on sd.post_id = c.key
  )
  select id, owner, recipe, created_at, handle, score, seen from scored order by score desc limit greatest(1, least(lim, 200));
$$;
revoke all on function public.for_you_feed(integer) from public, anon;
grant execute on function public.for_you_feed(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 0020_push_webhooks.sql
-- ---------------------------------------------------------------------------
-- Push notifications without any dashboard setup (Aviv, 2026-12-05).
-- Every new like, comment, follow and message calls the "notify" edge function, which sends the push.
-- The webhook secret is made here, inside the database, and never leaves it: the triggers send it in the
-- x-webhook-secret header, and the function asks the database (webhook_secret_ok) whether it matches.
-- Safe to run more than once.

create extension if not exists pg_net with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.settings (key text primary key, value text not null);
revoke all on private.settings from public, anon, authenticated;
alter table private.settings enable row level security; -- no policies: only the database owner (the functions below) can read it
insert into private.settings (key, value)
values ('webhook_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;
insert into private.settings (key, value)
values ('notify_url', 'https://dbzxbsnkgtlqaeuzpjor.supabase.co/functions/v1/notify')
on conflict (key) do nothing;

-- Only the notify function (service role) can check a secret.
create or replace function public.webhook_secret_ok(s text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.settings where key = 'webhook_secret' and value = s);
$$;
revoke all on function public.webhook_secret_ok(text) from public, anon, authenticated;
grant execute on function public.webhook_secret_ok(text) to service_role;

-- Sends the new row to the notify function, in the same shape as a Supabase Database Webhook.
create or replace function public.send_push_webhook() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  url text := (select value from private.settings where key = 'notify_url');
  secret text := (select value from private.settings where key = 'webhook_secret');
begin
  perform net.http_post(
    url := url,
    body := jsonb_build_object('type', 'INSERT', 'table', tg_table_name, 'schema', tg_table_schema, 'record', to_jsonb(new), 'old_record', null),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', secret),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  return new; -- a push problem must never stop the like, comment, follow or message itself
end $$;
revoke all on function public.send_push_webhook() from public, anon, authenticated;

drop trigger if exists push_on_like on public.post_likes;
create trigger push_on_like after insert on public.post_likes for each row execute function public.send_push_webhook();
drop trigger if exists push_on_comment on public.post_comments;
create trigger push_on_comment after insert on public.post_comments for each row execute function public.send_push_webhook();
drop trigger if exists push_on_follow on public.friendships;
create trigger push_on_follow after insert on public.friendships for each row execute function public.send_push_webhook();
drop trigger if exists push_on_message on public.messages;
create trigger push_on_message after insert on public.messages for each row execute function public.send_push_webhook();

select 'Chompo notifications are on' as result;

-- ---------------------------------------------------------------------------
-- 0021_official_account.sql
-- ---------------------------------------------------------------------------
-- The official @chompo account (Aviv, 2026-12-05): chompoapp@gmail.com, user id 33217767-61eb-4acd-a939-7a09b9226e0a.
-- That account is always verified in the app's profiles table, so it can take the reserved @chompo username.
-- (The website's verified list is VERIFIED_IDS in docs/index.html.) Safe to run more than once.

create or replace function public.keep_verified() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.verified := new.id = '33217767-61eb-4acd-a939-7a09b9226e0a'::uuid
      or coalesce(case when tg_op = 'UPDATE' then old.verified end, false);
  end if;
  return new;
end $$;

update public.profiles set verified = true where id = '33217767-61eb-4acd-a939-7a09b9226e0a';

select 'Official @chompo account is set' as result;

-- ---------------------------------------------------------------------------
-- 0022_stories.sql
-- ---------------------------------------------------------------------------
-- Stories: short videos on your profile that disappear after 24 hours (app + website).
-- Filmed with Chompo's own camera, uploaded to your folder in the recipe-photos bucket.
-- Everyone signed in can see a story while it's live, except people who blocked each other.
-- Words on the video go through the same word filter as posts and comments.

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  video text not null check (char_length(video) <= 1000),
  -- how it plays: speed, filter, mirror, deleted clips, sound + volumes, words on the video
  meta jsonb not null default '{}'::jsonb check (pg_column_size(meta) < 20000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);

create index if not exists stories_owner_live on public.stories (owner, expires_at);

-- True when neither person blocked the other. Runs as the owner so it can read both sides of the blocks table.
create or replace function public.not_blocked(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.blocks
    where (blocker = auth.uid() and blocked = other) or (blocker = other and blocked = auth.uid())
  )
$$;

alter table public.stories enable row level security;

drop policy if exists "see live stories" on public.stories;
create policy "see live stories" on public.stories for select to authenticated
  using (owner = auth.uid() or (expires_at > now() and public.not_blocked(owner)));
drop policy if exists "add your own story" on public.stories;
create policy "add your own story" on public.stories for insert to authenticated
  with check (owner = auth.uid() and expires_at <= now() + interval '25 hours');
drop policy if exists "delete your own story" on public.stories;
create policy "delete your own story" on public.stories for delete to authenticated
  using (owner = auth.uid());

create or replace function public.stories_words() returns trigger language plpgsql set search_path = '' as $$
begin
  if public.has_blocked_words(coalesce(new.meta -> 'texts', '[]'::jsonb)::text) then
    raise exception 'That has words that aren''t allowed on Chompo. Please change it and try again.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists stories_words on public.stories;
create trigger stories_words before insert or update on public.stories
  for each row execute function public.stories_words();

-- Old stories are cleaned up whenever someone adds a new one (no scheduler needed).
create or replace function public.stories_cleanup() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.stories where expires_at < now() - interval '1 hour';
  return new;
end $$;

drop trigger if exists stories_cleanup on public.stories;
create trigger stories_cleanup after insert on public.stories
  for each statement execute function public.stories_cleanup();

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'stories') then
    alter publication supabase_realtime add table public.stories;
  end if;
end $$;

select 'Chompo stories are on' as result;

-- ---------------------------------------------------------------------------
-- 0023_welcome_dm.sql
-- ---------------------------------------------------------------------------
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

select 'Chompo welcome message is on' as result;

-- ---------------------------------------------------------------------------
-- 0024_free_pro.sql
-- ---------------------------------------------------------------------------
-- Free Pro at launch (Aviv 2026-12-10):
--   * the first 50 people with a real Chompo account get Chompo Pro free for 3 months ('first50')
--   * everyone after them gets the Grand Opening: Pro free for their first month ('opening')
-- No card and no store purchase, so nothing is ever charged: when it ends it simply stops, and they can subscribe.
-- It's claimed the first time the app or website calls early_pro() while signed in (guests and the official
-- @chompo owner account don't count). The AI server reads the same table.
-- To end the Grand Opening later: update public.free_pro_settings set opening = false;

create table if not exists public.early_pro (
  user_id uuid primary key references auth.users (id) on delete cascade,
  claimed_at timestamptz not null default now(),
  until timestamptz not null,
  kind text not null default 'first50' check (kind in ('first50', 'opening'))
);
alter table public.early_pro add column if not exists kind text not null default 'first50';

-- One row of switches. Nobody can read or change it from the app (RLS on, no policies).
create table if not exists public.free_pro_settings (id int primary key default 1 check (id = 1), opening boolean not null default true);
insert into public.free_pro_settings (id) values (1) on conflict (id) do nothing;
alter table public.free_pro_settings enable row level security;

-- Only the functions below write it. People can read their own row.
alter table public.early_pro enable row level security;
drop policy if exists "see my early pro" on public.early_pro;
create policy "see my early pro" on public.early_pro for select to authenticated using (user_id = auth.uid());

-- Claims free Pro if this account can get it, and returns when it ends (null if it has none). The app reads its own row for the kind.
create or replace function public.early_pro() returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ends timestamptz;
begin
  if me is null then return null; end if;
  select until into ends from public.early_pro where user_id = me;
  if found then return ends; end if;
  -- guests (anonymous sign-in) and the owner account don't take a spot
  if me = '33217767-61eb-4acd-a939-7a09b9226e0a'::uuid then return null; end if;
  if coalesce((select is_anonymous from auth.users where id = me), true) then return null; end if;
  -- one claim at a time, so there are never more than 50
  perform pg_advisory_xact_lock(hashtext('chompo_early_pro'));
  if (select count(*) from public.early_pro where kind = 'first50') < 50 then
    insert into public.early_pro (user_id, until, kind) values (me, now() + interval '3 months', 'first50') on conflict (user_id) do nothing;
  elsif coalesce((select opening from public.free_pro_settings where id = 1), false) then
    insert into public.early_pro (user_id, until, kind) values (me, now() + interval '1 month', 'opening') on conflict (user_id) do nothing;
  else
    return null;
  end if;
  select until into ends from public.early_pro where user_id = me;
  return ends;
end $$;

revoke all on function public.early_pro() from public, anon;
grant execute on function public.early_pro() to authenticated;

select 'Free Pro offers are on' as result;

-- ---------------------------------------------------------------------------
-- 0025_paid_verified.sql
-- ---------------------------------------------------------------------------
-- Paid verification (Aviv 2026-12-10): "Chompo Verified", $10 a month through the App Store / Google Play (RevenueCat
-- entitlement + offering "verified"). Paying sends a request; the badge only turns on after Chompo checks a photo ID.
-- Review requests in the SQL Editor:
--   select * from public.verification_queue;                 -- who is waiting, with their ID photo path
--   select public.approve_verification('their_username');    -- badge on
--   select public.reject_verification('their_username');     -- turned down (tell them why in the Inbox)
-- When a paid plan ends, the "revenuecat" edge function turns a paid badge off by itself.

-- verified_paid = the badge came from the paid plan (so cancelling removes it). Users can't change it.
alter table public.profiles add column if not exists verified_paid boolean not null default false;

create or replace function public.keep_verified() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.verified := new.id = '33217767-61eb-4acd-a939-7a09b9226e0a'::uuid
      or coalesce(case when tg_op = 'UPDATE' then old.verified end, false);
    new.verified_paid := coalesce(case when tg_op = 'UPDATE' then old.verified_paid end, false);
  end if;
  return new;
end $$;

create table if not exists public.verification_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null default 'paid' check (kind in ('paid', 'free')),
  id_photo text check (char_length(id_photo) <= 300),     -- path in the private verification-ids bucket
  note text check (char_length(note) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists verification_requests_user on public.verification_requests (user_id, created_at desc);

alter table public.verification_requests enable row level security;
drop policy if exists "see my verification requests" on public.verification_requests;
create policy "see my verification requests" on public.verification_requests for select to authenticated using (user_id = auth.uid());
drop policy if exists "send a verification request" on public.verification_requests;
create policy "send a verification request" on public.verification_requests for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and decided_at is null
    and (id_photo is null or split_part(id_photo, '/', 1) = auth.uid()::text)
    -- one waiting request at a time
    and not exists (select 1 from public.verification_requests r where r.user_id = auth.uid() and r.status = 'pending'));

-- ID photos: private. People can add files to their own folder only; nobody can read them from the app.
-- Chompo looks at them in Supabase > Storage > verification-ids, and deletes them after the review (rules promise 30 days).
insert into storage.buckets (id, name, public) values ('verification-ids', 'verification-ids', false)
on conflict (id) do nothing;
drop policy if exists "verification ids insert own" on storage.objects;
create policy "verification ids insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'verification-ids' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace view public.verification_queue with (security_invoker = true) as
  select r.created_at, p.handle, p.name, r.kind, r.id_photo, r.note, r.user_id
  from public.verification_requests r left join public.profiles p on p.id = r.user_id
  where r.status = 'pending' order by r.created_at;
revoke all on public.verification_queue from anon, authenticated;

create or replace function public.approve_verification(username text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid; k text;
begin
  select id into uid from public.profiles where lower(handle) = lower(username);
  if uid is null then return 'No one has that username'; end if;
  select kind into k from public.verification_requests where user_id = uid and status = 'pending' order by created_at desc limit 1;
  update public.profiles set verified = true, verified_paid = coalesce(k, 'free') = 'paid' where id = uid;
  update public.verification_requests set status = 'approved', decided_at = now() where user_id = uid and status = 'pending';
  return '@' || username || ' is verified';
end $$;

create or replace function public.reject_verification(username text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  select id into uid from public.profiles where lower(handle) = lower(username);
  if uid is null then return 'No one has that username'; end if;
  update public.verification_requests set status = 'rejected', decided_at = now() where user_id = uid and status = 'pending';
  return '@' || username || ' was turned down';
end $$;

-- Only Chompo (SQL Editor / service role) runs these.
revoke all on function public.approve_verification(text) from public, anon, authenticated;
revoke all on function public.reject_verification(text) from public, anon, authenticated;

select 'Paid verification is on' as result;

-- ---------------------------------------------------------------------------
-- 0026_chompo_updates_bitey.sql
-- ---------------------------------------------------------------------------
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

select 'Chompo database is ready' as result;
