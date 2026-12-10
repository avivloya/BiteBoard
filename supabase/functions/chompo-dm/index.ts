// Bitey answers messages sent to the official @chompo account (Supabase Edge Function, Deno). Aviv, 2026-12-10.
// Migration 0026 calls this for every new message to @chompo (app: { place: 'app', user, msg },
// website: { place: 'web', user, at }), with the database's webhook secret in "x-webhook-secret".
// Bitey replies as @chompo, always starting with "🤖 Bitey (AI):" so people know it's an AI.
// It stays quiet when:
//   * a newer message came in a moment later (it answers that one instead, so quick texts get one reply),
//   * @chompo itself (Aviv) wrote in this chat in the last 12 hours (Aviv has taken over),
//   * it already answered 15 times in this chat today, or the two have blocked each other.
// Free for everyone (this is support, not the Pro Bitey chat). Secret: ANTHROPIC_API_KEY (already set for "ai").
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js@2';

import { BITEY_GUIDE } from '../ai/bitey.ts';

const CHOMPO = '33217767-61eb-4acd-a939-7a09b9226e0a';
const MODEL = 'claude-opus-5-5';
const PREFIX = '🤖 Bitey (AI): ';
const QUIET_AFTER_HUMAN_MS = 12 * 3600_000;
const MAX_PER_DAY = 15;
const WAIT_MS = 6000;

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') });

const DM_GUIDE = `${BITEY_GUIDE}

Right now you are answering direct messages sent to the official @chompo account, on behalf of the Chompo team. People may ask about the app, report a bug, ask about Chompo Pro or billing, or just say hi.
- Never pretend to be a human. If someone asks, say you're Bitey, Chompo's AI helper, and that the team reads these chats too.
- For bugs, billing, refunds, account problems, partnerships, press, or anything you can't solve: thank them, say the Chompo team will read the chat and reply here, and mention they can also email chompoapp@gmail.com. Don't promise a time.
- Never promise weight-loss results or specific amounts of weight lost.
- If someone seems in crisis or mentions self-harm or an eating disorder, answer kindly, encourage them to reach out to someone they trust or a local helpline, and say the team will see the message.
- Plain text only, no markdown. Keep it to 1 to 4 short sentences.`;

type Item = { from: 'user' | 'chompo'; text: string; kind: string | null; at: number; id: string };

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

async function history(place: string, user: string): Promise<Item[]> {
  if (place === 'app') {
    const { data } = await db.from('messages').select('id, sender, body, post, kind, created_at')
      .or(`and(sender.eq.${user},recipient.eq.${CHOMPO}),and(sender.eq.${CHOMPO},recipient.eq.${user})`)
      .order('created_at', { ascending: false }).limit(40);
    return (data ?? []).reverse().map((m) => ({
      id: m.id, from: m.sender === CHOMPO ? 'chompo' : 'user', kind: m.kind ?? null, at: Date.parse(m.created_at),
      text: m.body || (m.post ? `[shared a video: ${m.post.title || m.post.caption || 'cooking video'}]` : ''),
    }));
  }
  const { data } = await db.from('web_docs').select('owner, data').eq('collection', 'messages')
    .in('id', [`${user}>${CHOMPO}`, `${CHOMPO}>${user}`]);
  const items: Item[] = [];
  for (const row of data ?? []) {
    const from = row.owner === CHOMPO ? 'chompo' : 'user';
    for (const m of row.data?.items ?? []) {
      if (!m || typeof m.at !== 'number') continue;
      if (from === 'chompo' && m.to !== user) continue;
      if (from === 'user' && m.to !== CHOMPO) continue;
      // Welcomes sent before migration 0026 have no kind, only their "welcome-" id.
      const id = String(m.id ?? '');
      items.push({ id, from, kind: m.kind ?? (id.startsWith('welcome-') ? 'welcome' : null), at: m.at,
        text: m.text || (m.post ? `[shared a video: ${m.post.title || m.post.caption || 'cooking video'}]` : '') });
    }
  }
  return items.sort((a, b) => a.at - b.at).slice(-40);
}

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

Deno.serve(async (req) => {
  const given = req.headers.get('x-webhook-secret') ?? '';
  const ok = !!given && (await db.rpc('webhook_secret_ok', { s: given })).data === true;
  if (!ok) return json({ skip: 'secret' }, 401);
  const { place, user, msg, at } = await req.json().catch(() => ({}));
  if ((place !== 'app' && place !== 'web') || typeof user !== 'string' || user === CHOMPO) return json({ skip: 'bad' }, 400);
  // The database only waits 5 seconds for an answer, so do the work in the background and answer right away.
  const work = answer(place, user, msg, at).then((r) => console.log('chompo-dm', user, r)).catch((e) => console.error('chompo-dm', e));
  if (typeof EdgeRuntime !== 'undefined') { EdgeRuntime.waitUntil(work); return json({ queued: true }, 202); }
  await work;
  return json({ done: true });
});

async function answer(place: 'app' | 'web', user: string, msg: unknown, at: unknown): Promise<string> {
  // Let quick follow-up texts arrive, then answer only the newest one.
  await new Promise((r) => setTimeout(r, WAIT_MS));
  const items = await history(place, user);
  const last = items[items.length - 1];
  if (!last || last.from !== 'user') return 'answered';
  if (place === 'app' ? last.id !== msg : last.at !== at) return 'newer';

  const now = Date.now();
  if (items.some((m) => m.from === 'chompo' && !m.kind && now - m.at < QUIET_AFTER_HUMAN_MS)) return 'human';
  if (items.filter((m) => m.kind === 'bitey' && now - m.at < 86400_000).length >= MAX_PER_DAY) return 'limit';
  const { data: blocked } = await db.rpc('blocked_between', { a: user, b: CHOMPO });
  if (blocked) return 'blocked';

  // The chat so far, as turns: their messages are "user", @chompo's (Bitey, Aviv, updates) are "assistant".
  const turns: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const m of items.slice(-14)) {
    const role = m.from === 'user' ? 'user' : 'assistant';
    const text = (m.kind === 'bitey' ? m.text.replace(PREFIX, '') : m.text).slice(0, 1000).trim();
    if (!text) continue;
    const prev = turns[turns.length - 1];
    if (prev && prev.role === role) prev.content += `\n${text}`;
    else turns.push({ role, content: text });
  }
  while (turns.length && turns[0].role !== 'user') turns.shift();
  if (!turns.length) return 'empty';

  let reply = '';
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 1500,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system: DM_GUIDE,
      messages: turns,
    });
    const t = response.content.find((b: { type: string }) => b.type === 'text');
    reply = response.stop_reason === 'refusal' || !t || t.type !== 'text' ? '' : t.text.trim();
  } catch (e) {
    console.error('bitey dm', e);
  }
  if (!reply) reply = "Thanks for your message! I couldn't answer that one, but the Chompo team will read it and reply here.";

  // Someone may have written again (or Aviv jumped in) while Bitey was thinking.
  const after = await history(place, user);
  const end = after[after.length - 1];
  if (!end || end.from !== 'user' || (place === 'app' ? end.id !== msg : end.at !== at)) return 'moved on';

  const { error } = await db.rpc('chompo_send', { to_user: user, place, body: PREFIX + reply.slice(0, 950), msg_kind: 'bitey' });
  return error ? `error: ${error.message}` : 'sent';
}
