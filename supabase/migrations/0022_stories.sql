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
