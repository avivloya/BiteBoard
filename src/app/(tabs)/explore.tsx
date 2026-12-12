import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { Masonry } from '@/components/recipe-card';
import { Row, Screen } from '@/components/screen';
import { Icon } from '@/components/icon';
import { Button, Chip, T, styles as ui } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { tr } from '@/lib/i18n';
import { FILTERS, LIBRARY } from '@/data/recipes';
import { ensureSession, friendIds, recipePosts, socialConfigured } from '@/lib/social';
import { useSocial } from '@/lib/social-store';
import { newPost } from '@/lib/recorder';
import { totals, useStore } from '@/lib/store';
import { dayKey } from '@/lib/dates';
import { isVideoPost } from '@/lib/types';
import { errText } from '@/lib/errors';

/**
 * Recipes tab: the discovery page. Healthy meals that fit your calories, and recipes people posted.
 * Chompo has no videos or For You feed anymore (Aviv 2026-12-12).
 */
export default function Explore() {
  const mine = useStore((s) => s.mine);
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
        const [recs, ids] = await Promise.all([recipePosts(id).catch(() => useSocial.getState().recipePosts), friendIds(id)]);
        useSocial.getState().set({ userId: id, recipePosts: recs, friendIds: ids });
        setError('');
      })
      .catch((e) => setError(errText(e, 'Could not load posts.')))
      .finally(() => setLoading(false));
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Recipes page: recipes people posted (people you follow first, then everyone else, newest first).
  const recipePostsAll = useSocial((s) => s.recipePosts);
  const posted = useMemo(() => recipePostsAll.filter((r) => !isVideoPost(r)).sort((a, b) =>
    Number(friends.includes(b.byId ?? '')) - Number(friends.includes(a.byId ?? '')) || (b.posted ?? 0) - (a.posted ?? 0)), [recipePostsAll, friends]);
  const refresh = load;

  const term = q.trim().toLowerCase();
  const targets = useStore((s) => s.targets);
  const eaten = useStore((s) => totals(s.days[dayKey()]).kcal);
  const left = Math.round(targets.kcal - eaten);
  const fits = (k: number) => k > 0 && k <= Math.max(150, left);
  const recipes = useMemo(() => [...posted, ...mine.filter((r) => !isVideoPost(r)), ...LIBRARY].filter(
    (r) => (filter === 'All' || (filter === 'Fits today' ? fits(r.kcal) : r.tags.includes(filter) || r.cat === filter)) &&
      (!term || `${r.title} ${r.ing.join(' ')} ${r.tags.join(' ')} ${r.by ?? ''}`.toLowerCase().includes(term)),
  ), [posted, mine, term, filter, left]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = newPost;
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
          <Pressable onPress={add} accessibilityRole="button" accessibilityLabel="Post a recipe" hitSlop={6} style={[round, { backgroundColor: Colors.accent }]}>
            <Icon d="M12 5v14M5 12h14" size={22} width={2.4} color={Colors.accentInk} />
          </Pressable>
        </Row>
      </Row>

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

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <View style={{ padding: 28, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Colors.line, alignItems: 'center', gap: 6 }}>
      <T variant="h3">{title}</T>
      <T variant="muted" style={{ textAlign: 'center' }}>{body}</T>
    </View>
  );
}
