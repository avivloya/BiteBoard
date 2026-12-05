import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { Profile, Recipe } from './types';

/**
 * The For You algorithm for the Watch feed.
 *
 * It learns from what you do with each video (how long you watch, finishing or rewatching it, likes, saves,
 * comments, shares, swiping away in under 2 seconds, "Not interested") and builds a taste profile:
 * which tags and meal types you like, and which creators. Every time the app opens (or you pull down to
 * refresh) the feed is ranked again from that profile, plus how fresh and how popular each video is,
 * how well it fits your calorie goal, some new videos to explore, and a little shuffle, so it's never
 * the same twice. Videos you already watched go to the back.
 *
 * Everything works on the phone alone. With Supabase set up, events are also saved to `video_events`
 * and the server's `for_you_feed` ranking (migration 0019) is mixed in, so popularity uses everyone's views.
 */

export type Signal = 'view' | 'watch' | 'complete' | 'rewatch' | 'skip' | 'like' | 'unlike' | 'save' | 'comment' | 'share' | 'not_interested' | 'follow';

/** How much each action says "I like this". Negative means "less of this". */
const WEIGHT: Record<Signal, number> = {
  view: 0, watch: 0, complete: 2, rewatch: 3, skip: -1.5, like: 3, unlike: -2, save: 4, comment: 3, share: 4, not_interested: -8, follow: 4,
};

type Seen = { n: number; ms: number; done: number; last: number };
type ForYouState = {
  /** per post key: times shown, total watch time, times finished, last time shown */
  seen: Record<string, Seen>;
  /** taste profile: tag or meal type -> score, creator id -> score */
  tags: Record<string, number>;
  creators: Record<string, number>;
  set: (patch: Partial<Omit<ForYouState, 'set'>>) => void;
};

export const useForYou = create<ForYouState>()(
  persist(
    (set) => ({ seen: {}, tags: {}, creators: {}, set: (patch) => set(patch) }),
    { name: 'chompo:for-you', storage: createJSONStorage(() => AsyncStorage), partialize: ({ set: _s, ...rest }) => rest },
  ),
);

/** Keeps only the `max` biggest (or most recent) entries so the saved profile stays small. */
function trim<T>(map: Record<string, T>, max: number, by: (v: T) => number) {
  const keys = Object.keys(map);
  if (keys.length <= max) return map;
  return Object.fromEntries(keys.map((k) => [k, map[k]] as const).sort((a, b) => by(b[1]) - by(a[1])).slice(0, max));
}

/** What a video is about, for the taste profile. */
export const topics = (r: Pick<Recipe, 'tags' | 'cat'>) => [...new Set([...(r.tags ?? []), r.cat].filter(Boolean).map((t) => String(t).toLowerCase()))];

/** Teach the algorithm something about a video. `ms` is watch time for 'watch'. */
export function track(r: Recipe, key: string, kind: Signal, ms = 0) {
  const st = useForYou.getState();
  const seen = { ...st.seen };
  const was = seen[key] ?? { n: 0, ms: 0, done: 0, last: 0 };
  let w = WEIGHT[kind];
  if (kind === 'view') seen[key] = { ...was, n: was.n + 1, last: Date.now() };
  if (kind === 'watch') { seen[key] = { ...was, ms: was.ms + ms }; w = Math.min(2, ms / 15000); }
  if (kind === 'complete' || kind === 'rewatch') seen[key] = { ...was, done: was.done + 1 };
  const patch: Partial<ForYouState> = { seen: trim(seen, 1500, (v) => v.last) };
  if (w) {
    // Taste fades slowly, so what you liked months ago counts less than what you like now.
    const tags = { ...st.tags }, creators = { ...st.creators };
    for (const t of topics(r)) tags[t] = clamp((tags[t] ?? 0) * 0.995 + w, -30, 60);
    const who = r.official ? 'chompo' : r.byId;
    if (who) creators[who] = clamp((creators[who] ?? 0) * 0.995 + w, -30, 60);
    patch.tags = trim(tags, 300, Math.abs);
    patch.creators = trim(creators, 300, Math.abs);
  }
  st.set(patch);
  send(key, kind, ms);
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// ---------- saving events to Supabase (optional) ----------

type Uploader = (rows: { post_id: string; kind: Signal; ms: number }[]) => Promise<void>;
let uploader: Uploader | null = null;
let queue: { post_id: string; kind: Signal; ms: number }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
/** Set by lib/social when Supabase is on and you're signed in. */
export function setEventUploader(fn: Uploader | null) { uploader = fn; }
function send(post_id: string, kind: Signal, ms: number) {
  if (!uploader) return;
  queue.push({ post_id, kind, ms: Math.round(ms) });
  if (queue.length >= 15) flush();
  else if (!timer) timer = setTimeout(flush, 8000);
}
export function flush() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!uploader || !queue.length) return;
  const rows = queue;
  queue = [];
  // If the table isn't there yet (migration not run), stop trying until the app restarts.
  uploader(rows).catch(() => { uploader = null; });
}

// ---------- server scores (optional) ----------

/** Scores from the server's for_you_feed, by post key: personal taste + everyone's engagement. */
let serverScores: Record<string, number> = {};
export function setServerScores(s: Record<string, number>) { serverScores = s; }

// ---------- when to reshuffle ----------

/** Changes every time the app opens (or comes back after 10+ minutes away), and on pull-to-refresh. */
export const useFeedSeed = create<{ seed: number; refresh: () => void }>()((set) => ({ seed: Date.now(), refresh: () => set({ seed: Date.now() }) }));
let awayAt = 0;
AppState.addEventListener('change', (s) => {
  if (s === 'active') { if (awayAt && Date.now() - awayAt > 10 * 60_000) useFeedSeed.getState().refresh(); awayAt = 0; }
  else { if (!awayAt) awayAt = Date.now(); flush(); }
});

// ---------- ranking ----------

/** A repeatable random number from a seed and a string, so the same open keeps the same order. */
function rand(seed: number, s: string) {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** How well a video fits your goal: lighter, higher-protein food when you're losing weight. */
function goalFit(r: Recipe, me: Profile | null) {
  if (!r.kcal || r.kcal <= 0) return 0;
  const lose = !me || me.goalKg < me.weightKg - 0.5, gain = !!me && me.goalKg > me.weightKg + 0.5;
  const protein = clamp((r.p * 4) / r.kcal, 0, 0.6); // share of calories from protein
  const light = clamp((700 - r.kcal) / 500, -1, 1);    // 200 kcal = 1, 700 = 0, 1200 = -1
  return protein * 1.2 + (lose ? light * 0.6 : gain ? -light * 0.3 : 0);
}

/** Breakfast videos in the morning, dinner ones in the evening. */
function mealNow(r: Recipe, hour: number) {
  const now = hour < 11 ? 'Breakfast' : hour < 15 ? 'Lunch' : hour < 21 ? 'Dinner' : 'Snack';
  return r.cat === now ? 0.35 : 0;
}

export type RankInput = { posts: Recipe[]; key: (r: Recipe) => string; seed: number; me: Profile | null; following: string[] };

/**
 * Orders videos For You. Real posts come before Chompo's starter videos (which are filler),
 * and videos you've already watched go after ones you haven't.
 */
export function rankFeed({ posts, key, seed, me, following }: RankInput): Recipe[] {
  const { seen, tags, creators } = useForYou.getState();
  const now = Date.now(), hour = new Date().getHours();
  const scored = posts.map((r) => {
    const k = key(r), s = seen[k];
    const ts = topics(r);
    const taste = ts.length ? ts.reduce((a, t) => a + Math.tanh((tags[t] ?? 0) / 12), 0) / Math.sqrt(ts.length) : 0;
    const who = r.official ? 'chompo' : r.byId ?? '';
    const creator = Math.tanh((creators[who] ?? 0) / 10) * 1.2 + (following.includes(who) ? 0.8 : 0);
    const ageH = r.posted ? (now - r.posted) / 3.6e6 : 24 * 30;
    const fresh = Math.exp(-ageH / 72) * 1.2;
    const server = serverScores[k] ?? 0;
    // Seen before: watched a lot or finished means push it way back; just scrolled past is a smaller nudge.
    const tired = !s ? 0 : s.done > 0 || s.ms > 8000 ? 3 : s.n > 0 ? 1 + Math.min(1, s.n * 0.3) : 0;
    const explore = !s && Math.abs(taste) < 0.05 && Math.abs(creator) < 0.05;
    // Gumbel-style noise: a real shuffle each open, but strong matches still mostly win.
    const noise = -Math.log(-Math.log(Math.max(1e-9, rand(seed, k)))) * 0.45;
    const score = taste * 1.4 + creator + fresh + goalFit(r, me) + mealNow(r, hour) + server * 0.8 - tired + noise;
    return { r, k, who, score, unseen: !tired, explore };
  });
  const tier = (x: (typeof scored)[number]) => (x.unseen ? 0 : 2) + (x.r.official ? 1 : 0);
  const byScore = (a: (typeof scored)[number], b: (typeof scored)[number]) => tier(a) - tier(b) || b.score - a.score;
  const main = scored.filter((x) => !x.explore || tier(x) > 0).sort(byScore);
  // Exploration: about 1 in 5 slots goes to a brand-new kind of video, so you can find new tastes.
  const fresh = scored.filter((x) => x.explore && tier(x) === 0).sort(byScore);
  const out: typeof scored = [];
  let mi = 0;
  while (mi < main.length || fresh.length) {
    const exploreTurn = fresh.length && (out.length % 5 === 3 || mi >= main.length || tier(main[mi]) > 0);
    out.push(exploreTurn ? fresh.shift()! : main[mi++]);
  }
  // Don't show the same creator twice in a row when there's someone else to show.
  for (let i = 1; i < out.length; i++) {
    if (out[i].who && out[i].who === out[i - 1].who && out[i].who !== 'chompo') {
      const j = out.findIndex((x, n) => n > i && x.who !== out[i].who && tier(x) === tier(out[i]));
      if (j > 0) [out[i], out[j]] = [out[j], out[i]];
    }
  }
  return out.map((x) => x.r);
}
