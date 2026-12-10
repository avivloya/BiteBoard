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
