import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Switch, TextInput, View } from 'react-native';

import { Row, Screen } from '@/components/screen';
import { Button, Field, Segmented, T } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';
import { tr } from '@/lib/i18n';
import { pickRecipePhoto } from '@/lib/photos';
import { setShared } from '@/lib/social';
import { useSocial } from '@/lib/social-store';
import { useStore } from '@/lib/store';
import { MEALS, type Meal } from '@/lib/types';
import { blockedReason } from '@/lib/moderation';
import { useShallow } from 'zustand/react/shallow';
import { errText } from '@/lib/errors';

/**
 * The New recipe screen (the + button). Chompo posts are recipes only (Aviv 2026-12-12: videos and For You removed):
 * name, photo, numbers, ingredients, steps. It goes to the Recipes page and your profile.
 */
export default function WriteRecipe() {
  const { addRecipe, setPhoto } = useStore(useShallow((s) => ({ addRecipe: s.addRecipe, setPhoto: s.setPhoto })));
  const [photo, setPhotoUri] = useState<string | null>(null);
  const { userId, me } = useSocial();
  const canPost = !!(userId && me);
  const [post, setPost] = useState(true);
  const [caption, setCaption] = useState('');
  const [title, setTitle] = useState('');
  const [cat, setCat] = useState<Meal>('Dinner');
  const [n, setN] = useState({ min: '20', serv: '2', kcal: '', p: '', c: '', f: '' });
  const [ing, setIng] = useState('');
  const [steps, setSteps] = useState('');
  const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const valid = title.trim() && Number(n.kcal) > 0 && lines(ing).length && lines(steps).length;

  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try { await saveNow(); } catch (e) {
      Alert.alert("Couldn't save", errText(e, 'Try again.'));
    } finally { setBusy(false); }
  };
  const saveNow = async () => {
    const kcal = Number(n.kcal) || 0, p = Number(n.p) || 0;
    const name = title.trim();
    const tags = [kcal > 0 && kcal < 400 && 'Under 400', p >= 25 && 'High protein'].filter((x): x is string => !!x);
    const shared = canPost && post;
    const why = shared && blockedReason([name, caption, ing, steps].join('\n'));
    if (why) return Alert.alert('Change a few words', why);
    const id = addRecipe({
      kind: 'recipe', own: true, shared, posted: shared ? Date.now() : undefined, title: name, caption: caption.trim() || undefined, cat,
      min: Number(n.min) || 20, serv: Number(n.serv) || 1, kcal, p, c: Number(n.c) || 0, f: Number(n.f) || 0, tags, ing: lines(ing), steps: lines(steps),
    });
    if (photo) setPhoto(id, photo);
    const saved = useStore.getState().mine.find((r) => r.id === id);
    if (shared && userId && saved) {
      // Posting runs on after this screen closes, so a failure must never throw: it only says so, gently, once the next screen is up.
      setShared(userId, saved, true, photo ?? undefined).catch((e) => {
        try { useStore.getState().updateRecipe(id, { shared: false, posted: undefined }); } catch { /* the post may be gone */ }
        setTimeout(() => Alert.alert('Saved, but not posted',
          errText(e, "We couldn't post your recipe. It's saved: open it and tap Post to Recipes.")), 600);
      });
    }
    router.replace({ pathname: '/recipe/[id]', params: { id } });
  };

  const num = (k: keyof typeof n, label: string) => (
    <View style={{ flex: 1 }}><Field label={label} value={n[k]} onChangeText={(v) => setN({ ...n, [k]: v })} keyboardType="number-pad" /></View>
  );
  const choosePhoto = async () => { const uri = await pickRecipePhoto(); if (uri) setPhotoUri(uri); };

  return (
    <Screen edges={[]} bg={Colors.surface}>
      <T variant="h2">New recipe</T>

      <Row style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 12 }}>
        <View style={{ flex: 1, minHeight: 190, backgroundColor: Colors.bg, borderRadius: Radius.md, padding: 12 }}>
          <TextInput value={caption} onChangeText={setCaption} placeholder={tr('Say something about it (optional)')} placeholderTextColor={Colors.muted} multiline maxLength={300}
            style={{ flex: 1, fontSize: 16, color: Colors.ink, textAlignVertical: 'top' }} />
        </View>
        {(
          <Pressable onPress={choosePhoto} accessibilityLabel={photo ? 'Change photo' : 'Add a photo'}
            style={{ width: 112, height: 190, borderRadius: Radius.md, overflow: 'hidden', backgroundColor: Colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
            {photo ? <Image accessibilityLabel="Recipe photo" source={{ uri: photo }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <T variant="muted" style={{ textAlign: 'center' }}>+ Cover photo</T>}
          </Pressable>
        )}
      </Row>
      <T variant="label">Recipe</T>
      <Field label="Recipe name" value={title} onChangeText={setTitle} placeholder={tr("Mom's lentil salad")} />
      <Segmented value={cat} onChange={setCat} options={MEALS.map((m) => ({ value: m, label: m }))} />
      <Row style={{ flexWrap: 'nowrap' }}>{num('min', 'Minutes')}{num('serv', 'Servings')}{num('kcal', 'kcal / serving')}</Row>
      <Row style={{ flexWrap: 'nowrap' }}>{num('p', 'Protein g')}{num('c', 'Carbs g')}{num('f', 'Fat g')}</Row>
      <Field label="Ingredients, one per line" value={ing} onChangeText={setIng} multiline />
      <Field label="Steps, one per line" value={steps} onChangeText={setSteps} multiline />
      {canPost && (
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <T style={{ flex: 1 }}>Post to Recipes and my profile</T>
          <Switch value={post} onValueChange={setPost} trackColor={{ true: Colors.accent, false: Colors.line }} />
        </Row>
      )}
      <Button title={busy ? 'Saving…' : canPost && post ? 'Post' : 'Save'} kind="primary" disabled={!valid || busy} onPress={save} />
    </Screen>
  );
}
