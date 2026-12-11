import { router } from 'expo-router';
import { ActionSheetIOS, Alert, Platform } from 'react-native';

import type { VideoFilter } from '@/components/recipe-video';
import { tr } from '@/lib/i18n';
import type { VideoText } from '@/lib/types';

export type Filmed = {
  uri: string; speed: number; trim?: [number, number]; filter?: VideoFilter; cuts?: [number, number][];
  /** from the editor: a Chompo sound and the two volumes, words on the video, and the cover frame */
  music?: string; mvol?: number; ovol?: number; texts?: VideoText[]; cover?: string;
};

/** The editor's words travel between screens as JSON; anything that doesn't look right is dropped. */
export const textsFromParam = (s?: string): VideoText[] | undefined => {
  try {
    const t = JSON.parse(s ?? '') as VideoText[];
    return Array.isArray(t) && t.length ? t.filter((x) => typeof x?.text === 'string' && x.text.trim()).slice(0, 10) : undefined;
  } catch { return undefined; }
};

/** Deleted clips travel between screens as "1.5-2.7,4-5". */
export const cutsToParam = (c?: [number, number][]) => (c ?? []).map((x) => x.join('-')).join(',');
export const cutsFromParam = (s?: string): [number, number][] | undefined => {
  const c = (s ?? '').split(',').filter(Boolean).map((x) => x.split('-').map(Number) as [number, number]).filter(([a, b]) => b > a);
  return c.length ? c : undefined;
};

let pending: ((v: Filmed | null) => void) | null = null;

/** Opens the camera to film a cooking video. Resolves with the saved video, or null if the person backs out. */
export function filmVideo(opts?: { story?: boolean }): Promise<Filmed | null> {
  pending?.(null);
  return new Promise((resolve) => {
    pending = resolve;
    router.push(opts?.story ? { pathname: '/record-video', params: { story: '1' } } : '/record-video');
  });
}

let presetSound: string | undefined;
/** The sound picked with "Use this sound" on a video; the editor starts with it once. */
export function takePresetSound() { const s = presetSound; presetSound = undefined; return s; }

/** Opens the camera to start a new post. After filming, it moves on to the caption and recipe details. */
export function startPost(sound?: unknown) {
  presetSound = typeof sound === 'string' ? sound : undefined;
  pending?.(null);
  pending = null;
  router.push({ pathname: '/record-video', params: { post: '1' } });
}

/**
 * The + button: a video and a recipe are two separate posts (Aviv 2026-12-11).
 * A video opens the Chompo camera and goes to For You; a recipe opens the recipe form and goes to the Recipes page.
 */
export function newPost() {
  const video = () => startPost();
  const recipe = () => router.push({ pathname: '/write-recipe', params: { mode: 'recipe' } });
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions({ title: tr('New post'), options: [tr('Post a video'), tr('Post a recipe'), tr('Cancel')], cancelButtonIndex: 2 },
      (i) => { if (i === 0) video(); if (i === 1) recipe(); });
  } else {
    Alert.alert(tr('New post'), undefined, [{ text: tr('Post a video'), onPress: video }, { text: tr('Post a recipe'), onPress: recipe }, { text: tr('Cancel'), style: 'cancel' }]);
  }
}

/** Called by the camera screen when it closes. Returns false if no one was waiting (a new post). */
export function finishFilming(v: Filmed | null) {
  const waiting = !!pending;
  pending?.(v);
  pending = null;
  return waiting;
}
