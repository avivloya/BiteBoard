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
