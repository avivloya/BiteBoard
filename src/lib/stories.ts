import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { filmVideo } from './recorder';
import { supabase, uploadPhoto } from './social';
import { useSocial } from './social-store';
import type { VideoText } from './types';

/**
 * Stories: short videos on your profile that disappear after 24 hours (same "stories" table as the website,
 * migration 0022). Filmed with Chompo's own camera. The server hides stories from people who blocked each other
 * and refuses words on the video that aren't allowed.
 */
export type StoryMeta = {
  speed?: number; filter?: string; cuts?: [number, number][]; music?: string; mvol?: number; ovol?: number; texts?: VideoText[];
};
export type Story = { id: string; owner: string; video: string; meta: StoryMeta; at: number };

const DAY = 24 * 3600 * 1000;
const SEEN_KEY = 'chompo:story-seen';

type StoriesState = { list: Story[]; seen: string[]; loaded: boolean };
export const useStories = create<StoriesState>(() => ({ list: [], seen: [], loaded: false }));
AsyncStorage.getItem(SEEN_KEY).then((s) => { try { useStories.setState({ seen: JSON.parse(s ?? '[]') }); } catch {} }).catch(() => {});

const liveOf = (list: Story[], blocked: string[]) => list.filter((s) => s.at + DAY > Date.now() && !blocked.includes(s.owner));

/** Live stories of one person, oldest first. */
export function useStoriesOf(id?: string | null) {
  const list = useStories((s) => s.list);
  const blocked = useSocial((s) => s.blocked);
  return id ? liveOf(list, blocked).filter((s) => s.owner === id) : [];
}
/** 'new' = a story you haven't watched, 'seen' = all watched, null = no story. */
export function useStoryState(id?: string | null): 'new' | 'seen' | null {
  const mine = useStoriesOf(id);
  const seen = useStories((s) => s.seen);
  if (!mine.length) return null;
  return mine.every((s) => seen.includes(s.id)) ? 'seen' : 'new';
}
/** People you follow with a story: unwatched first, newest first. */
export function useStoryPeople() {
  const list = useStories((s) => s.list);
  const seen = useStories((s) => s.seen);
  const { blocked, friendIds, userId } = useSocial();
  const live = liveOf(list, blocked);
  const ids = [...new Set(live.map((s) => s.owner))].filter((id) => id !== userId && friendIds.includes(id));
  const allSeen = (id: string) => live.filter((s) => s.owner === id).every((s) => seen.includes(s.id));
  const last = (id: string) => Math.max(...live.filter((s) => s.owner === id).map((s) => s.at));
  return ids.sort((a, b) => Number(allSeen(a)) - Number(allSeen(b)) || last(b) - last(a));
}

export async function loadStories() {
  if (!supabase) return;
  const { data, error } = await supabase.from('stories').select('id,owner,video,meta,created_at')
    .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: true }).limit(500);
  if (error) return;
  useStories.setState({ loaded: true, list: (data ?? []).map((r) => ({ id: r.id, owner: r.owner, video: r.video, meta: (r.meta ?? {}) as StoryMeta, at: Date.parse(r.created_at) })) });
}

export function markSeen(id: string) {
  const seen = useStories.getState().seen;
  if (seen.includes(id)) return;
  const next = [...seen, id].slice(-400);
  useStories.setState({ seen: next });
  AsyncStorage.setItem(SEEN_KEY, JSON.stringify(next)).catch(() => {});
}

/** Opens Chompo's camera (the same one used for posts) and puts the video on your story. Returns true when shared. */
export async function addToStory(userId: string) {
  if (!supabase) throw new Error('Stories need an account.');
  const v = await filmVideo({ story: true });
  if (!v) return false;
  const url = await uploadPhoto(userId, `story-${Date.now()}`, v.uri);
  const meta: StoryMeta = JSON.parse(JSON.stringify({
    speed: v.speed !== 1 ? v.speed : undefined, filter: v.filter && v.filter !== 'none' ? v.filter : undefined, cuts: v.cuts,
    music: v.music, mvol: v.music ? v.mvol : undefined, ovol: v.ovol, texts: v.texts,
  }));
  const { data, error } = await supabase.from('stories').insert({ video: url, meta }).select('id,owner,video,meta,created_at').single();
  if (error) throw new Error(error.message);
  useStories.setState((s) => ({ list: [...s.list, { id: data.id, owner: data.owner, video: data.video, meta: (data.meta ?? {}) as StoryMeta, at: Date.parse(data.created_at) }] }));
  return true;
}

export async function deleteStory(id: string) {
  if (!supabase) return;
  const { error } = await supabase.from('stories').delete().eq('id', id);
  if (error) throw new Error(error.message);
  useStories.setState((s) => ({ list: s.list.filter((x) => x.id !== id) }));
}
