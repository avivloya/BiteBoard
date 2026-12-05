import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Masonry } from '@/components/recipe-card';
import { CREAM, Icon, VideoFeed } from '@/components/video-feed';
import { Button, Chip, T, styles as ui } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { tr } from '@/lib/i18n';
import { FILTERS, LIBRARY } from '@/data/recipes';
import { STARTER_VIDEOS } from '@/data/starter-videos';
import { ensureSession, forYouRanked, friendIds, postKey, socialConfigured } from '@/lib/social';
import { rankFeed, useFeedSeed } from '@/lib/for-you';
import { useSocial } from '@/lib/social-store';
import { startPost } from '@/lib/recorder';
import { useStore } from '@/lib/store';
import { errText } from '@/lib/errors';

type Feed = 'watch' | 'recipes';

/** Watch tab: opens straight into full-screen cooking videos, with a switch at the top to browse recipes instead. */
export default function Explore() {
  const mine = useStore((s) => s.mine);
  const forYou = useSocial((s) => s.forYou);
  const friends = useSocial((s) => s.friendIds);
  const [feed, setFeed] = useState<Feed>('watch');
  const [loading, setLoading] = useState(false);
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
  const recipes = useMemo(() => [...posts, ...mine.filter((r) => !r.shared), ...LIBRARY].filter(
    (r) => (filter === 'All' || r.tags.includes(filter) || r.cat === filter) &&
      (!term || `${r.title} ${r.ing.join(' ')} ${r.tags.join(' ')} ${r.by ?? ''}`.toLowerCase().includes(term)),
  ), [posts, mine, term, filter]);

  // Videos and Recipes are two pages side by side inside one brown frame: swipe sideways, or tap the switch.
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [pageW, setPageW] = useState(0);
  const go = (value: Feed) => { setFeed(value); pager.current?.scrollTo({ x: value === 'recipes' ? pageW : 0, animated: true }); };
  const onRecipes = feed === 'recipes';
  const ink = onRecipes ? Colors.accent : CREAM;
  const pill = (value: Feed, label: string) => (
    <Pressable onPress={() => go(value)} accessibilityRole="tab" accessibilityState={{ selected: feed === value }}
      style={{ paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999, backgroundColor: feed === value ? CREAM : 'transparent' }}>
      <T style={{ fontSize: 14.5, fontWeight: '800', color: feed === value ? Colors.ink : CREAM }}>{tr(label)}</T>
    </Pressable>
  );
  const top = (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: onRecipes ? Colors.bg : 'transparent' }} pointerEvents="box-none">
      <Pressable onPress={() => router.push('/search')} accessibilityRole="button" accessibilityLabel="Search" hitSlop={8}>
        <Icon d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-3.5-3.5" size={28} width={2.1} color={ink} outline={!onRecipes} />
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 2, padding: 3, borderRadius: 999, borderWidth: 1.5, borderColor: '#6B4026', backgroundColor: 'rgba(74,46,28,0.55)' }}>{pill('watch', 'Videos')}{pill('recipes', 'Recipes')}</View>
      <Pressable onPress={() => (onRecipes ? router.push('/write-recipe') : startPost())} accessibilityRole="button" accessibilityLabel={onRecipes ? 'Add a recipe' : 'Film a post'} hitSlop={8}>
        <Icon d="M12 5v14M5 12h14" size={28} width={2.2} color={ink} outline={!onRecipes} />
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: Colors.bg }}>
      <View style={{ flex: 1, marginHorizontal: 8, marginTop: 4, marginBottom: 8, borderRadius: 26, borderWidth: 3, borderColor: '#6B4026', overflow: 'hidden', backgroundColor: Colors.bg }}
        onLayout={(e) => setPageW(Math.round(e.nativeEvent.layout.width) - 6)}>
        {pageW > 0 && (
          <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} bounces={false} directionalLockEnabled
            contentOffset={{ x: onRecipes ? pageW : 0, y: 0 }}
            onMomentumScrollEnd={(e) => setFeed(e.nativeEvent.contentOffset.x > pageW / 2 ? 'recipes' : 'watch')}>
            <View style={{ width: pageW, backgroundColor: '#120C07' }}>
              {loading && !reels.length ? <ActivityIndicator color={CREAM} style={{ flex: 1 }} />
                : <VideoFeed key={seed} posts={reels} embedded off={onRecipes} onRefresh={refresh} refreshing={loading} />}
            </View>
            <ScrollView style={{ width: pageW }} contentContainerStyle={{ padding: 14, paddingTop: 66, gap: 14 }} keyboardShouldPersistTaps="handled"
              refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={Colors.accent} />}>
              <TextInput value={q} onChangeText={setQ} placeholder={tr('Search recipes')} placeholderTextColor={Colors.muted} returnKeyType="search"
                style={[ui.input, { borderRadius: 999, backgroundColor: Colors.glass, borderColor: 'transparent' }]} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} nestedScrollEnabled>
                {FILTERS.map((f) => <Chip key={f} label={f} selected={filter === f} onPress={() => setFilter(f)} />)}
              </ScrollView>
              {recipes.length ? <Masonry recipes={recipes} /> : (
                <Empty title="No recipes match" body="Try another search, or ask AI to make one." />
              )}
              {!recipes.length && <Button title="Create with AI" kind="primary" onPress={() => router.push('/ai-recipe')} />}
              {!!error && <T variant="muted" style={{ textAlign: 'center' }}>{error}</T>}
            </ScrollView>
          </ScrollView>
        )}
        {top}
      </View>
    </SafeAreaView>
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
