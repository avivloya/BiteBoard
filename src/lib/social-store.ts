import { create } from 'zustand';

import type { PublicProfile } from './social';
import type { Recipe } from './types';

/** People data fetched from Supabase. Kept in memory only; refetched when Account or Explore opens. */
type SocialState = {
  userId: string | null;
  me: PublicProfile | null;
  friendIds: string[];
  people: Record<string, PublicProfile>;
  feed: Recipe[];
  /** newest posts from everyone, for Explore */
  forYou: Recipe[];
  /** Newest recipe posts (not videos) from everyone else, for the Recipes page and Today's ideas. */
  recipePosts: Recipe[];
  /** the videos the full-screen player swipes through, and where it starts */
  watch: { posts: Recipe[]; index: number };
  /** messages you haven't read yet, for the Inbox badge */
  unread: number;
  /** people you blocked, and posts or comments you reported or marked "not interested" */
  blocked: string[];
  hidden: string[];
  /** new activity since you last looked, for the bell */
  activityNew: number;
  set: (patch: Partial<Omit<SocialState, 'set'>>) => void;
};

export const useSocial = create<SocialState>()((set) => ({
  userId: null,
  me: null,
  friendIds: [],
  people: {},
  feed: [],
  forYou: [],
  recipePosts: [],
  watch: { posts: [], index: 0 },
  unread: 0,
  blocked: [],
  hidden: [],
  activityNew: 0,
  set: (patch) => set(patch),
}));
