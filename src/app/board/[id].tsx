import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Share, View } from 'react-native';

import { Masonry } from '@/components/recipe-card';
import { Row, Screen } from '@/components/screen';
import { Button, Field, T } from '@/components/ui';
import { findRecipe, useStore } from '@/lib/store';

export default function BoardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const board = useStore((s) => s.boards.find((b) => b.id === id));
  const rename = useStore((s) => s.renameBoard);
  const remove = useStore((s) => s.deleteBoard);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(board?.name ?? '');
  if (!board) return null;
  const recipes = board.ids.map((r) => findRecipe(r)).filter((r) => !!r);

  return (
    <Screen edges={[]} back={false}>
      <Stack.Screen options={{ title: '' }} />
      {editing ? (
        <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label="Board name" value={name} onChangeText={setName} autoFocus /></View>
          <Button title="Save" kind="primary" onPress={() => { if (name.trim()) rename(board.id, name.trim()); setEditing(false); }} />
        </Row>
      ) : (
        <View style={{ gap: 4 }}>
          <T variant="title">{board.name}</T>
          <T variant="muted">{recipes.length} recipe{recipes.length === 1 ? '' : 's'}</T>
        </View>
      )}
      <Row>
        {recipes.length > 0 && <Button title="Shopping list" kind="primary" onPress={() => Share.share({ message: shoppingList(board.name, recipes) })} />}
        <Button title="Rename" onPress={() => setEditing(true)} />
        <Button title="Delete board" kind="ghost" onPress={() => Alert.alert('Delete this board?', 'The recipes stay in Watch › Recipes.', [
          { text: 'Keep it', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => { remove(board.id); router.back(); } },
        ])} />
      </Row>
      {recipes.length ? <Masonry recipes={recipes} /> : <T variant="muted">This board is empty. Open any recipe and tap Save to add it here.</T>}
    </Screen>
  );
}

/** Every ingredient on the board, grouped by recipe, ready to send to Notes, Reminders or a friend. */
function shoppingList(name: string, recipes: { title: string; ing: string[] }[]) {
  const seen = new Set<string>();
  const parts = recipes
    .map((r) => {
      const items = r.ing.filter((i) => { const k = i.trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; });
      return items.length ? `${r.title}\n${items.map((i) => `☐ ${i}`).join('\n')}` : '';
    })
    .filter(Boolean);
  return `Shopping list: ${name}\n\n${parts.join('\n\n')}\n\nMade with Chompo`;
}
