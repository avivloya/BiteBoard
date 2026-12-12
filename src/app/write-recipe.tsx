import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';

import { RecipeVideo } from '@/components/recipe-video';
import { Row, Screen } from '@/components/screen';
import { Slideshow } from '@/components/slideshow';
import { Button, Chip, Field, Segmented, T } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';
import { tr } from '@/lib/i18n';
import { openGallery, slidesFromParam } from '@/lib/gallery';
import { deleteRecipePhoto, keepVideo, pickRecipePhoto } from '@/lib/photos';
import { videoFrame } from '@/components/video-thumb';
import { SOUNDS } from '@/lib/sounds';
import { cutsFromParam, type Filmed, filmVideo, textsFromParam } from '@/lib/recorder';
import { setShared } from '@/lib/social';
import { useSocial } from '@/lib/social-store';
import { useStore } from '@/lib/store';
import { MEALS, type Meal } from '@/lib/types';
import { blockedReason } from '@/lib/moderation';
import { useShallow } from 'zustand/react/shallow';
import { errText } from '@/lib/errors';

/**
 * The New post screen. Videos and recipes are separate posts (Aviv 2026-12-11):
 * - A video (after filming or the camera roll): caption + video only. It goes to For You and your profile, never to Recipes.
 * - A recipe (Add a recipe): name, photo, numbers, ingredients, steps. It goes to the Recipes page. No video.
 */
export default function WriteRecipe() {
  const params = useLocalSearchParams<{ mode?: 'video' | 'recipe'; video?: string; speed?: string; start?: string; end?: string; filter?: Filmed['filter']; cuts?: string; music?: string; mvol?: string; ovol?: string; texts?: string; cover?: string; slides?: string }>();
  const { addRecipe, setPhoto } = useStore(useShallow((s) => ({ addRecipe: s.addRecipe, setPhoto: s.setPhoto })));
  const [photo, setPhotoUri] = useState<string | null>(null);
  const [video, setVideo] = useState<Filmed | null>(params.video ? { uri: params.video, speed: Number(params.speed) || 1, trim: params.end ? [Number(params.start) || 0, Number(params.end)] : undefined, filter: params.filter, cuts: cutsFromParam(params.cuts),
    music: params.music || undefined, mvol: params.mvol ? Number(params.mvol) : undefined, ovol: params.ovol ? Number(params.ovol) : undefined, texts: textsFromParam(params.texts), cover: params.cover || undefined } : null);
  // A photo slideshow plays its photos with a Chompo sound.
  const [slides, setSlides] = useState<string[] | null>(slidesFromParam(params.slides) ?? null);
  const [slideMusic, setSlideMusic] = useState<string | undefined>(params.slides ? params.music || 'sunny' : undefined);
  const hasMedia = !!video || !!slides;
  const [mode] = useState<'video' | 'recipe'>(params.video || params.slides || params.mode === 'video' ? 'video' : 'recipe');
  const isVideo = mode === 'video';
  const { userId, me } = useSocial();
  const canPost = !!(userId && me);
  const [post, setPost] = useState(true);
  const [caption, setCaption] = useState('');
  const [title, setTitle] = useState('');
  const [cat, setCat] = useState<Meal>('Dinner');
  const [n, setN] = useState({ min: params.video || params.slides ? '' : '20', serv: '2', kcal: '', p: '', c: '', f: '' });
  const [ing, setIng] = useState('');
  const [steps, setSteps] = useState('');
  const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  // A video post only needs the video. A recipe needs the basics.
  const valid = isVideo ? hasMedia : title.trim() && Number(n.kcal) > 0 && lines(ing).length && lines(steps).length;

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
    const name = isVideo ? caption.trim().split('\n')[0].slice(0, 40) || (slides ? 'Photo slideshow' : 'Video') : title.trim();
    const tags = [kcal > 0 && kcal < 400 && 'Under 400', p >= 25 && 'High protein'].filter((x): x is string => !!x);
    const shared = canPost && post;
    const why = shared && blockedReason([name, caption, ing, steps, ...(video?.texts ?? []).map((t) => t.text)].join('\n'));
    if (why) return Alert.alert('Change a few words', why);
    // No cover picked: a frame from the video is the cover (Aviv 2026-12-11), so tiles are never blank.
    let cover = video?.cover;
    if (isVideo && video && !cover) {
      const frame = await videoFrame(video.uri, video.trim?.[0] ?? 0).catch(() => null);
      cover = frame ? await keepVideo(frame).catch(() => frame) : undefined;
    }
    const id = addRecipe(isVideo ? {
      kind: 'video', own: true, shared, posted: shared ? Date.now() : undefined, title: name, caption: caption.trim() || undefined, cat,
      min: 0, serv: 1, kcal: 0, p: 0, c: 0, f: 0, tags: [], ing: [], steps: [],
      video: video?.uri, speed: video?.speed, trim: video?.trim, cuts: video?.cuts, filter: video?.filter,
      slides: slides ?? undefined, music: video ? video.music : slideMusic, mvol: video ? video.mvol : slideMusic ? 0.8 : undefined, ovol: video?.ovol, texts: video?.texts, cover,
    } : {
      kind: 'recipe', own: true, shared, posted: shared ? Date.now() : undefined, title: name, caption: caption.trim() || undefined, cat,
      min: Number(n.min) || 20, serv: Number(n.serv) || 1, kcal, p, c: Number(n.c) || 0, f: Number(n.f) || 0, tags, ing: lines(ing), steps: lines(steps),
    });
    if (photo && !isVideo) setPhoto(id, photo);
    const saved = useStore.getState().mine.find((r) => r.id === id);
    if (shared && userId && saved) {
      // Posting runs on after this screen closes, so a failure must never throw: it only says so, gently, once the next screen is up.
      setShared(userId, saved, true, photo ?? undefined).catch((e) => {
        try { useStore.getState().updateRecipe(id, { shared: false, posted: undefined }); } catch { /* the post may be gone */ }
        setTimeout(() => Alert.alert('Saved, but not posted',
          errText(e, isVideo ? "We couldn't post your video. It's saved on your profile: open it, tap ⋯ and Post again." : "We couldn't post your recipe. It's saved: open it and tap Post to Recipes.")), 600);
      });
    }
    if (isVideo && saved) {
      // A video opens in the player, like it will look in For You.
      useSocial.getState().set({ watch: { posts: [saved], index: 0 } });
      router.replace('/watch');
    } else router.replace({ pathname: '/recipe/[id]', params: { id } });
  };

  const num = (k: keyof typeof n, label: string) => (
    <View style={{ flex: 1 }}><Field label={label} value={n[k]} onChangeText={(v) => setN({ ...n, [k]: v })} keyboardType="number-pad" /></View>
  );
  const choosePhoto = async () => { const uri = await pickRecipePhoto(); if (uri) setPhotoUri(uri); };

  return (
    <Screen edges={[]} bg={Colors.surface}>
      <T variant="h2">{isVideo ? 'New video' : 'New recipe'}</T>

      <Row style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 12 }}>
        <View style={{ flex: 1, minHeight: 190, backgroundColor: Colors.bg, borderRadius: Radius.md, padding: 12 }}>
          <TextInput value={caption} onChangeText={setCaption} placeholder={tr(isVideo ? 'Write a caption…' : 'Say something about it (optional)')} placeholderTextColor={Colors.muted} multiline maxLength={300}
            style={{ flex: 1, fontSize: 16, color: Colors.ink, textAlignVertical: 'top' }} />
        </View>
        {video ? (
          <View style={{ width: 112, height: 190, borderRadius: Radius.md, overflow: 'hidden' }}>
            <RecipeVideo uri={video.uri} speed={video.speed} trim={video.trim} cuts={video.cuts} filter={video.filter} texts={video.texts} autoPlay muted controls={false} style={{ flex: 1 }} />
            <Pressable onPress={() => { deleteRecipePhoto(video.uri); setVideo(null); }} style={{ position: 'absolute', bottom: 6, left: 6, right: 6, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center' }}>
              <T style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Remove</T>
            </Pressable>
          </View>
        ) : slides ? (
          <View style={{ width: 112, height: 190, borderRadius: Radius.md, overflow: 'hidden' }}>
            <Slideshow slides={slides} autoPlay music={slideMusic} dots={false} style={{ flex: 1 }} />
            <Pressable onPress={() => { slides.forEach((u) => deleteRecipePhoto(u)); setSlides(null); }} style={{ position: 'absolute', bottom: 6, left: 6, right: 6, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center' }}>
              <T style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Remove</T>
            </Pressable>
          </View>
        ) : isVideo ? (
          <View style={{ width: 112, height: 190, borderRadius: Radius.md, backgroundColor: Colors.surface2, alignItems: 'center', justifyContent: 'center', padding: 8 }}>
            <T variant="muted" style={{ textAlign: 'center' }}>Pick a video below</T>
          </View>
        ) : (
          <Pressable onPress={choosePhoto} accessibilityLabel={photo ? 'Change photo' : 'Add a photo'}
            style={{ width: 112, height: 190, borderRadius: Radius.md, overflow: 'hidden', backgroundColor: Colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
            {photo ? <Image accessibilityLabel="Recipe photo" source={{ uri: photo }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <T variant="muted" style={{ textAlign: 'center' }}>+ Cover photo</T>}
          </Pressable>
        )}
      </Row>
      {slides && (
        <View style={{ gap: 8 }}>
          <T variant="label">Sound</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip label="No sound" selected={!slideMusic} onPress={() => setSlideMusic(undefined)} />
            {SOUNDS.map((x) => <Chip key={x.id} label={`♪ ${x.name}`} selected={slideMusic === x.id} onPress={() => setSlideMusic(x.id)} />)}
          </ScrollView>
        </View>
      )}
      {isVideo && !hasMedia && (
        <Row>
          <Button title="Film a video" kind="primary" onPress={async () => { const v = await filmVideo(); if (v) setVideo(v); }} />
          <Button title="Camera roll" onPress={async () => {
            const g = await openGallery({ photos: true });
            if (g?.kind === 'video') setVideo({ uri: g.uri, speed: 1 });
            else if (g) { setSlides(g.uris); setSlideMusic('sunny'); }
          }} />
        </Row>
      )}
      {!isVideo && <>
      <T variant="label">Recipe</T>
      <Field label="Recipe name" value={title} onChangeText={setTitle} placeholder={tr("Mom's lentil salad")} />
      <Segmented value={cat} onChange={setCat} options={MEALS.map((m) => ({ value: m, label: m }))} />
      <Row style={{ flexWrap: 'nowrap' }}>{num('min', 'Minutes')}{num('serv', 'Servings')}{num('kcal', 'kcal / serving')}</Row>
      <Row style={{ flexWrap: 'nowrap' }}>{num('p', 'Protein g')}{num('c', 'Carbs g')}{num('f', 'Fat g')}</Row>
      <Field label="Ingredients, one per line" value={ing} onChangeText={setIng} multiline />
      <Field label="Steps, one per line" value={steps} onChangeText={setSteps} multiline />
      </>}
      {canPost && (
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <T style={{ flex: 1 }}>{isVideo ? 'Post to For You and my profile' : 'Post to Recipes and my profile'}</T>
          <Switch value={post} onValueChange={setPost} trackColor={{ true: Colors.accent, false: Colors.line }} />
        </Row>
      )}
      <Button title={busy ? 'Saving…' : canPost && post ? 'Post' : 'Save'} kind="primary" disabled={!valid || busy} onPress={save} />
    </Screen>
  );
}
