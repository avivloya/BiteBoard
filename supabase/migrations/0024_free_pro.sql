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
