import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';

import { Masonry } from '@/components/recipe-card';
import { RecipeVideo } from '@/components/recipe-video';
import { Row, Screen } from '@/components/screen';
import { Icon } from '@/components/video-feed';
import { Button, Chip, T, styles as ui } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { tr } from '@/lib/i18n';
import { FILTERS, LIBRARY } from '@/data/recipes';
import { STARTER_VIDEOS } from '@/data/starter-videos';
import { ensureSession, forYouRanked, friendIds, postKey, socialConfigured } from '@/lib/social';
import { rankFeed, useFeedSeed } from '@/lib/for-you';
import { useSocial } from '@/lib/social-store';
import { startPost } from '@/lib/recorder';
import { totals, useStore } from '@/lib/store';
import { dayKey } from '@/lib/dates';
import type { Recipe } from '@/lib/types';
import { errText } from '@/lib/errors';

/**
 * Recipes tab (was Watch, simplify pass 2026-12-06): the discovery page. Healthy meals that fit your calories,
 * with cooking videos in a row at the top. A video opens the full-screen player (app/watch.tsx).
 */
export default function Explore() {
  const mine = useStore((s) => s.mine);
  const forYou = useSocial((s) => s.forYou);
  const friends = useSocial((s) => s.friendIds);
  const [, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('All');

  const load = useCallback(() => {
    if (!socialConfigured) return Promise.resolve();
    setLoading(true);
    return ensureSession()
      .then(async (id) => {
        const [posts, ids] = await Promise.all([forYouRanked(id), friendIds(id)]);
        useSocial.getState().set({ userId: id, forYou: posts, friendIds: ids });
        setError('');
      })
      .catch((e) => setError(errText(e, 'Could not load posts.')))
      .finally(() => setLoading(false));
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Recipes page: people you follow first, then everyone else, newest first.
  const posts = useMemo(() => [...forYou].sort((a, b) =>
    Number(friends.includes(b.byId ?? '')) - Number(friends.includes(a.byId ?? '')) || (b.posted ?? 0) - (a.posted ?? 0)), [forYou, friends]);
  const hidden = useSocial((s) => s.hidden);
  const userId = useSocial((s) => s.userId);
  const profile = useStore((s) => s.profile);
  // Videos page: ranked For You (lib/for-you). A new order every time the app opens or you pull down to refresh;
  // in between, the order stays put so videos don't jump around while you watch.
  const seed = useFeedSeed((s) => s.seed);
  const order = useRef<{ seed: number; keys: string[]; real: number }>({ seed: 0, keys: [], real: 0 });
  const reels = useMemo(() => {
    const key = (r: (typeof posts)[number]) => postKey(r, userId);
    const all = [
      ...[...posts, ...mine.filter((r) => r.shared)].filter((r) => r.video || r.slides?.length),
      ...STARTER_VIDEOS,
    ].filter((r) => !hidden.includes(key(r)));
    const input = { key, seed, me: profile, following: friends };
    // Rank again on a new open, or when the first real posts arrive (the app shows starter videos while loading).
    if (order.current.seed !== seed || (!order.current.real && posts.length)) {
      order.current = { seed, keys: rankFeed({ ...input, posts: all }).map(key), real: posts.length };
    }
    // Same open: keep the order we already showed, and put anything new after it (ranked too).
    const at = new Map(order.current.keys.map((k, i) => [k, i]));
    const known = all.filter((r) => at.has(key(r))).sort((a, b) => at.get(key(a))! - at.get(key(b))!);
    const added = rankFeed({ ...input, posts: all.filter((r) => !at.has(key(r))) });
    order.current.keys.push(...added.map(key));
    return [...known, ...added];
  }, [posts, mine, hidden, seed, userId]);
  const refresh = useCallback(() => load().then(() => useFeedSeed.getState().refresh()), [load]);

  const term = q.trim().toLowerCase();
  const targets = useStore((s) => s.targets);
  const eaten = useStore((s) => totals(s.days[dayKey()]).kcal);
  const left = Math.round(targets.kcal - eaten);
  const fits = (k: number) => k > 0 && k <= Math.max(150, left);
  const recipes = useMemo(() => [...posts, ...mine.filter((r) => !r.shared), ...LIBRARY].filter(
    (r) => (filter === 'All' || (filter === 'Fits today' ? fits(r.kcal) : r.tags.includes(filter) || r.cat === filter)) &&
      (!term || `${r.title} ${r.ing.join(' ')} ${r.tags.join(' ')} ${r.by ?? ''}`.toLowerCase().includes(term)),
  ), [posts, mine, term, filter, left]); // eslint-disable-line react-hooks/exhaustive-deps

  const watch = (i: number) => { useSocial.getState().set({ watch: { posts: reels, index: i } }); router.push('/watch'); };
  const add = () => {
    const film = () => startPost();
    const write = () => router.push('/write-recipe');
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({ options: [tr('Film a post'), tr('Add a recipe'), tr('Cancel')], cancelButtonIndex: 2 }, (i) => { if (i === 0) film(); if (i === 1) write(); });
    } else {
      Alert.alert(tr('New post'), undefined, [{ text: tr('Film a post'), onPress: film }, { text: tr('Add a recipe'), onPress: write }, { text: tr('Cancel'), style: 'cancel' }]);
    }
  };
  const round = { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' } as const;

  return (
    <Screen style={{ gap: 14 }} onRefresh={refresh}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', marginTop: 4 }}>
        <View style={{ flexShrink: 1 }}>
          <T variant="title">Recipes</T>
          <T variant="muted">{left > 0 ? `Meals that fit your day · ${left} kcal left` : 'Light ideas for the rest of today'}</T>
        </View>
        <Row style={{ flexWrap: 'nowrap', gap: 8 }}>
          <Pressable onPress={() => router.push('/search')} accessibilityRole="button" accessibilityLabel="Search" hitSlop={6} style={[round, { backgroundColor: Colors.surface }]}>
            <Icon d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-3.5-3.5" size={22} width={2.1} color={Colors.ink} />
          </Pressable>
          <Pressable onPress={add} accessibilityRole="button" accessibilityLabel="Film a post or add a recipe" hitSlop={6} style={[round, { backgroundColor: Colors.accent }]}>
            <Icon d="M12 5v14M5 12h14" size={22} width={2.4} color={Colors.accentInk} />
          </Pressable>
        </Row>
      </Row>

      {reels.length > 0 && (
        <View style={{ gap: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="h3" style={{ fontSize: 19 }}>Cooking videos</T>
            <Pressable onPress={() => watch(0)} hitSlop={8}><T variant="muted" style={{ fontWeight: '600' }}>Watch all</T></Pressable>
          </Row>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }} style={{ marginHorizontal: -16, paddingHorizontal: 16 }}>
            {reels.slice(0, 12).map((r, i) => <VideoTile key={`${r.byId ?? ''}:${r.id}`} r={r} onPress={() => watch(i)} />)}
          </ScrollView>
        </View>
      )}

      <TextInput value={q} onChangeText={setQ} placeholder={tr('Search recipes')} placeholderTextColor={Colors.muted} returnKeyType="search"
        style={[ui.input, { borderRadius: 999, backgroundColor: Colors.glass, borderColor: 'transparent' }]} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }} style={{ marginHorizontal: -16, paddingHorizontal: 16 }}>
        {['All', 'Fits today', ...FILTERS.slice(1)].map((f) => <Chip key={f} label={f} selected={filter === f} onPress={() => setFilter(f)} />)}
      </ScrollView>
      {recipes.length ? <Masonry recipes={recipes} /> : (
        <Empty title="No recipes match" body="Try another search, or ask AI to make one." />
      )}
      {!recipes.length && <Button title="Create with AI" kind="primary" onPress={() => router.push('/ai-recipe')} />}
      {!!error && <T variant="muted" style={{ textAlign: 'center' }}>{error}</T>}
    </Screen>
  );
}

/** A small 9:16 video cover in the Cooking videos row. */
function VideoTile({ r, onPress }: { r: Recipe; onPress: () => void }) {
  const cover = r.cover ?? r.slides?.[0];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={r.caption || r.title}
      style={{ width: 104, aspectRatio: 9 / 14, borderRadius: 14, borderWidth: 2, borderColor: '#6B4026', overflow: 'hidden', backgroundColor: '#120C07' }}>
      {cover ? <Image source={{ uri: cover }} style={{ flex: 1 }} contentFit="cover" cachePolicy="memory-disk" />
        : <RecipeVideo uri={r.video!} controls={false} muted speed={r.speed} filter={r.filter} style={{ flex: 1 }} />}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 6, paddingTop: 16, paddingBottom: 5, backgroundColor: 'rgba(18,12,7,0.55)' }}>
        <T style={{ color: '#fff', fontSize: 11 }} numberOfLines={1}>{r.official ? '@chompo' : r.by ? `@${r.by}` : ''}</T>
        <T style={{ color: '#fff', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>{r.title || r.caption}</T>
      </View>
    </Pressable>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <View style={{ padding: 28, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Colors.line, alignItems: 'center', gap: 6 }}>
      <T variant="h3">{title}</T>
      <T variant="muted" style={{ textAlign: 'center' }}>{body}</T>
    </View>
  );
}
