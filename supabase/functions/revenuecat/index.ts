// RevenueCat webhook (Supabase Edge Function, Deno), added 2026-12-10 for paid verification.
// When a "Chompo Verified" plan ends (expired, refunded, or billing never recovered), the paid badge comes off.
// A free badge (verified_paid = false: notable accounts, staff, @chompo) is never touched.
// Set up: RevenueCat > Project > Integrations > Webhooks, URL https://<project>.supabase.co/functions/v1/revenuecat,
// Authorization header = the same value as the REVENUECAT_WEBHOOK_SECRET secret in Supabase (Edge Functions > Secrets).
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const SECRET = Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Events that mean the plan is over now. (CANCELLATION only turns off renewal; the badge stays until it EXPIRES.)
const ENDED = new Set(['EXPIRATION', 'SUBSCRIPTION_PAUSED']);

Deno.serve(async (req) => {
  if (!SECRET || (req.headers.get('Authorization') ?? '') !== SECRET) return new Response('no', { status: 401 });
  try {
    const { event } = await req.json();
    const ids: string[] = event?.entitlement_ids ?? (event?.entitlement_id ? [event.entitlement_id] : []);
    const refund = event?.type === 'CANCELLATION' && event?.cancel_reason === 'CUSTOMER_SUPPORT';
    if (!ids.includes('verified') || !(ENDED.has(event?.type) || refund)) return new Response('ok');
    // The app logs in to RevenueCat with the Supabase user id, so that's the app_user_id (or one of its aliases).
    const users = [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? [])].filter((x): x is string => typeof x === 'string' && UUID.test(x));
    if (users.length) await db.from('profiles').update({ verified: false, verified_paid: false }).in('id', users).eq('verified_paid', true);
    return new Response('ok');
  } catch {
    return new Response('bad request', { status: 400 });
  }
});
