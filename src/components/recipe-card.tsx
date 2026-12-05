import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Colors, Radius } from '@/constants/theme';
import { Glass } from './glass';
import type { Recipe } from '@/lib/types';
import { RecipeArt } from './plate';
import { Press } from '@/components/press';

const HEIGHTS = [210, 260, 230, 290, 240, 270];

export function RecipeCard({ recipe, index, height }: { recipe: Recipe; index: number; height?: number }) {
  const h = height ?? HEIGHTS[(index * 7 + recipe.id.length) % HEIGHTS.length];
  return (
    <Press scale={0.97} onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: recipe.id } })} style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]} accessibilityLabel={recipe.title}>
      <View style={[styles.tile, { height: h }]}>
        <RecipeArt recipe={recipe} style={StyleSheet.absoluteFill} />
        {recipe.kcal > 0 && (
          <Glass strong style={styles.pill}>
            <Text style={styles.pillText}>{Math.round(recipe.kcal)} kcal</Text>
          </Glass>
        )}
      </View>
      <Text style={styles.title} numberOfLines={2}>{recipe.title}</Text>
      <Text style={styles.meta}>
        {recipe.by && (
          <Text style={styles.by} onPress={recipe.byId ? () => router.push({ pathname: '/person/[id]', params: { id: recipe.byId! } }) : undefined}>@{recipe.by} · </Text>
        )}
        {[recipe.kcal > 0 && `${Math.round(recipe.kcal)} kcal`, recipe.min > 0 && `${recipe.min} min`].filter(Boolean).join(' · ')}
      </Text>
    </Press>
  );
}

/** Two-column Pinterest-style board: each card goes into the shorter column. */
export function Masonry({ recipes }: { recipes: Recipe[] }) {
  const cols: [{ r: Recipe; i: number }[], { r: Recipe; i: number }[]] = [[], []];
  const heights = [0, 0];
  recipes.forEach((r, i) => {
    const c = heights[0] <= heights[1] ? 0 : 1;
    cols[c].push({ r, i });
    heights[c] += HEIGHTS[(i * 7 + r.id.length) % HEIGHTS.length] + 60;
  });
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      {cols.map((col, ci) => (
        <View key={ci} style={{ flex: 1, gap: 18 }}>
          {col.map(({ r, i: at }, i) => (
            // The first cards slide up into place one after another; ones further down just appear, so long boards stay quick.
            <Animated.View key={r.id} entering={at < 10 ? FadeInDown.delay(Math.min(i * 2 + ci, 10) * 55).springify().damping(16) : undefined}>
              <RecipeCard recipe={r} index={at} />
            </Animated.View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 4 },
  tile: { borderRadius: Radius.lg, overflow: 'hidden', backgroundColor: Colors.tile },
  title: { fontSize: 15, fontWeight: '600', color: Colors.ink, marginTop: 6, paddingHorizontal: 2 },
  meta: { fontSize: 12, color: Colors.muted, paddingHorizontal: 2 },
  by: { fontWeight: '700', color: Colors.ink },
  pill: { position: 'absolute', left: 8, bottom: 8, borderRadius: 99, paddingVertical: 4, paddingHorizontal: 9 },
  pillText: { fontSize: 11, fontWeight: '700', color: Colors.ink },
});
