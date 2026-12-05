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
