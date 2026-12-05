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
