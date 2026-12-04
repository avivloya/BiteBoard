import { LIBRARY } from '@/data/recipes';
import type { Recipe } from '@/lib/types';

/**
 * Starter videos from the official @chompo account, so Watch is never empty, even on day one
 * and even before the cloud is set up. Each one is a short recipe video Chompo made itself
 * from its own recipe photos and music (no outside footage). The MP4s live on the website in
 * docs/videos/ so the app streams them instead of making the download bigger.
 * To add one: put the MP4 in docs/videos/ and add an entry below (and in STARTER in docs/index.html).
 */
const BASE = 'https://avivloya.github.io/BiteBoard/videos/';
const ORDER = ['r2', 'r1', 'r3', 'r12', 'r9', 'r8', 'r5', 'r16', 'r13', 'r6', 'r15', 'r4', 'r11', 'r14', 'r7', 'r10'];

export const STARTER_HANDLE = 'chompo';

export const STARTER_VIDEOS: Recipe[] = ORDER.map((id) => LIBRARY.find((r) => r.id === id)!).filter(Boolean).map((r) => ({
  ...r,
  video: `${BASE}${r.id}.mp4`,
  cover: `${BASE}${r.id}.jpg`,
  caption: `${r.title}: ${r.kcal} kcal and ${r.p} g protein in ${r.min} minutes. Save it for later.`,
  by: STARTER_HANDLE,
  official: true,
}));
