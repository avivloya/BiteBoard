import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { RecipeArt } from '@/components/plate';
import { VideoThumb } from '@/components/video-thumb';
import { Option, Sheet } from '@/components/safety';
import { useAddStory } from '@/components/stories';
import { Row, Screen } from '@/components/screen';
import { Avatar, FollowCounts, refreshSocial, Verified } from '@/components/social';
import { TourTarget } from '@/components/tour';
import { LogToolsButton } from '@/components/log-tools';
import { Button, Chip, Field, Panel, T } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { activityNewCount, conversations, ensureSession, HANDLE_RULE, saveProfile, socialConfigured, typedHandle } from '@/lib/social';
import { newPost } from '@/lib/recorder';
import { useSocial } from '@/lib/social-store';
import { findRecipe, useStore } from '@/lib/store';
import { streakInfo } from '@/lib/streak';
import { useExtras } from '@/lib/extras';
import { loadStories, useStoryState } from '@/lib/stories';
import { isVideoPost, type Recipe } from '@/lib/types';
import { errText } from '@/lib/errors';

type Page = 0 | 1;

/** Your account: picture, name and bio, then Posts and Saved, which slide sideways. */
export default function Account() {
  const { userId, me, unread, activityNew } = useSocial();
  const profile = useStore((s) => s.profile);
  const mine = useStore((s) => s.mine);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(socialConfigured && !userId);
  const { width } = useWindowDimensions();
  const story = useStoryState(userId);
  const addStory = useAddStory();
  const [storyMenu, setStoryMenu] = useState(false);
  const pager = useRef<ScrollViewInstance>(null);
  const [page, setPage] = useState<Page>(0);
  const [heights, setHeights] = useState<[number, number]>([0, 0]);

  const load = useCallback(() => {
    if (!socialConfigured) return Promise.resolve();
    return ensureSession().then(async (id) => {
      await refreshSocial(id);
      loadStories().catch(() => {});
      const cs = await conversations(id).catch(() => []);
      useSocial.getState().set({ unread: cs.reduce((n, c) => n + c.unread, 0) });
      activityNewCount(id).then((n) => useSocial.getState().set({ activityNew: n })).catch(() => {});
    }).catch((e) => setError(errText(e))).finally(() => setLoading(false));
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const go = (p: Page) => { setPage(p); pager.current?.scrollTo({ x: p * width, animated: true }); };
  const measure = (p: Page, h: number) => setHeights((hs) => (hs[p] === h ? hs : (p ? [hs[0], h] : [h, hs[1]])));

  const name = me?.name || profile?.name || 'You';
  const bio = me?.bio || profile?.bio || '';
  const posts = [...mine].sort((a, b) => Number(isVideoPost(b)) - Number(isVideoPost(a)));

  return (
    <Screen onRefresh={load}>
      <Row style={{ justifyContent: me ? 'space-between' : 'flex-end', marginTop: -Spacing.sm }}>
        {me && (
          <Pressable onPress={() => router.push('/inbox')} accessibilityRole="button" accessibilityLabel={unread ? `Inbox, ${unread} new` : 'Inbox'} hitSlop={12}>
            <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={Colors.ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M4 13l2.5-8h11L20 13v6H4z" /><Path d="M4 13h4.5l1 2h5l1-2H20" />
            </Svg>
            {unread > 0 && <View style={styles.badge}><T style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{unread}</T></View>}
          </Pressable>
        )}
        {me && (
          <Pressable onPress={() => router.push('/activity')} accessibilityRole="button" accessibilityLabel={activityNew ? `Activity, ${activityNew} new` : 'Activity'} hitSlop={12} style={{ marginLeft: 14 }}>
            <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={Colors.ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><Path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
            </Svg>
            {activityNew > 0 && <View style={styles.badge}><T style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{activityNew > 99 ? '99+' : activityNew}</T></View>}
          </Pressable>
        )}
        {/* Logging tools moved here from Today (Aviv 2026-12-11): a small icon next to Activity. */}
        <TourTarget id="tools" style={{ marginLeft: 14, marginRight: 'auto' }}><LogToolsButton plain /></TourTarget>
        <TourTarget id="settings"><Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Settings" hitSlop={12}>
          <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={Colors.ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <Circle cx={12} cy={12} r={3} />
            <Path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </Svg>
        </Pressable></TourTarget>
      </Row>

      <View style={{ alignItems: 'center', gap: 6 }}>
        {/* Tapping your picture adds to your story (Instagram style). Changing the picture is in Edit profile. */}
        <Pressable onPress={() => (!me ? router.push('/edit-profile') : story ? setStoryMenu(true) : addStory())}
          accessibilityRole="button" accessibilityLabel={!me ? 'Change profile picture' : story ? 'Your story' : 'Add to your story'}>
          <View style={[styles.ring, story && { borderWidth: 4, padding: 4, borderColor: story === 'new' ? Colors.accent : Colors.line }]}><Avatar p={me ?? { name, photo: profile?.photo }} size={92} /></View>
          <View style={styles.camera}><T style={{ color: Colors.bg, fontSize: me ? 18 : 13, fontWeight: '800', lineHeight: me ? 20 : undefined }}>{me ? '+' : '✎'}</T></View>
        </Pressable>
        {storyMenu && userId && (
          <Sheet title="Your story" onClose={() => setStoryMenu(false)}>
            <Option label="Add to your story" onPress={() => { setStoryMenu(false); addStory(); }} />
            <Option label="See your story" onPress={() => { setStoryMenu(false); router.push({ pathname: '/story/[id]', params: { id: userId } }); }} />
            <Option label="Change profile picture" onPress={() => { setStoryMenu(false); router.push('/edit-profile'); }} />
          </Sheet>
        )}
        <Row style={{ marginTop: 6, gap: 6 }}><T variant="h2">{name}</T><Verified on={me?.verified} size={22} /></Row>
        {!!(me?.handle || profile?.handle) && <T variant="muted">@{me?.handle ?? profile?.handle}</T>}
        {me && userId && <FollowCounts id={userId} />}
        {bio ? <T style={{ textAlign: 'center', maxWidth: 320 }}>{bio}</T> : (
          <Pressable onPress={() => router.push('/edit-profile')} hitSlop={8}><T variant="muted" style={{ fontWeight: '600' }}>+ Add a bio</T></Pressable>
        )}
        <Row style={{ marginTop: 8 }}>
          <Button title="Edit profile" onPress={() => router.push('/edit-profile')} />
          {me && <Button title="Find people" onPress={() => router.push('/people')} />}
        </Row>
      </View>

      {socialConfigured && loading && <ActivityIndicator color={Colors.accent} />}
      {socialConfigured && !loading && !me && <CreateProfile userId={userId} defaultName={profile?.name ?? ''} error={error} />}

      <View>
        <Row style={{ flexWrap: 'nowrap', gap: 0, borderBottomWidth: 1, borderBottomColor: Colors.line }}>
          {(['Posts', 'Saved'] as const).map((label, i) => (
            <Pressable key={label} onPress={() => go(i as Page)} accessibilityRole="tab" accessibilityState={{ selected: page === i }}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: page === i ? Colors.ink : 'transparent', marginBottom: -1 }}>
              <T style={{ fontWeight: '700', color: page === i ? Colors.ink : Colors.muted }}>{label}</T>
            </Pressable>
          ))}
        </Row>
        <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, height: Math.max(heights[page], 120) }}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width) as Page)}>
          <View style={{ width, padding: 16, paddingBottom: 0, alignSelf: 'flex-start' }} onLayout={(e) => measure(0, e.nativeEvent.layout.height)}>
            <Posts recipes={posts} />
          </View>
          <View style={{ width, padding: 16, paddingBottom: 0, alignSelf: 'flex-start' }} onLayout={(e) => measure(1, e.nativeEvent.layout.height)}>
            <Saved />
          </View>
        </ScrollView>
      </View>
    </Screen>
  );
}

/** Three-across tiles, like a video profile. The first tile starts a new post. */
function Posts({ recipes }: { recipes: Recipe[] }) {
  // A video opens in the player (like For You); a recipe opens its recipe page.
  const videos = recipes.filter(isVideoPost);
  const open = (r: Recipe) => {
    if (!isVideoPost(r)) return router.push({ pathname: '/recipe/[id]', params: { id: r.id } });
    useSocial.getState().set({ watch: { posts: videos, index: Math.max(0, videos.indexOf(r)) } });
    router.push('/watch');
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <Pressable onPress={newPost} accessibilityRole="button" accessibilityLabel="New post" style={[styles.tile, { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surface2, borderStyle: 'dashed' }]}>
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
          <T style={{ fontSize: 28, lineHeight: 30, color: Colors.accentInk, fontWeight: '700' }}>+</T>
        </View>
        <T style={{ fontSize: 13, fontWeight: '700', color: Colors.ink }}>New post</T>
      </Pressable>
      {recipes.map((r) => (
        <Pressable key={r.id} onPress={() => open(r)} style={styles.tile} accessibilityLabel={`${r.caption || r.title}${isVideoPost(r) ? ', video' : ', recipe'}`}>
          {isVideoPost(r) ? <VideoThumb r={r} style={StyleSheet.absoluteFill} /> : r.cover ? <Image source={{ uri: r.cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <RecipeArt recipe={r} style={StyleSheet.absoluteFill} />}
          {isVideoPost(r) && <View style={styles.mark}><T style={{ color: '#fff', fontSize: 12 }}>▶</T></View>}
          {r.shared && !isVideoPost(r) && <View style={styles.mark}><T style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>Posted</T></View>}
        </Pressable>
      ))}
    </View>
  );
}

/** Everything you've saved, as a plain list. Filter by board at the top. */
function Saved() {
  const boards = useStore((s) => s.boards);
  const feed = useSocial((s) => s.feed);
  const forYou = useSocial((s) => s.forYou);
  const recipePostsAll = useSocial((s) => s.recipePosts);
  const [board, setBoard] = useState<string | null>(null);
  const ids = [...new Set((board ? boards.filter((b) => b.id === board) : boards).flatMap((b) => b.ids))];
  const items = ids.map((id) => findRecipe(id, [...feed, ...recipePostsAll, ...forYou])).filter((r): r is Recipe => !!r);
  const where = (id: string) => boards.filter((b) => b.ids.includes(id)).map((b) => b.name).join(', ');
  const videos = useExtras((x) => x.savedVideos);
  const showVideos = board === null || board === 'videos';
  const watch = (i: number) => { useSocial.getState().set({ watch: { posts: videos, index: i } }); router.push('/watch'); };

  return (
    <View style={{ gap: 12 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip label="All" selected={!board} onPress={() => setBoard(null)} />
        {videos.length > 0 && <Chip label="Videos" selected={board === 'videos'} onPress={() => setBoard('videos')} />}
        {boards.map((b) => <Chip key={b.id} label={b.name} selected={board === b.id} onPress={() => setBoard(b.id)} />)}
        <Chip label="Manage" onPress={() => router.push('/boards')} />
      </ScrollView>
      {showVideos && videos.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {videos.map((r, i) => (
            <Pressable key={r.id} onPress={() => watch(i)} style={styles.tile} accessibilityLabel={`${r.title || 'Cooking video'}, video`}>
              {/* Chompo's own videos show the recipe photo; their video cover is a text card. */}
              {r.official ? <RecipeArt recipe={r} style={StyleSheet.absoluteFill} /> : <VideoThumb r={r} style={StyleSheet.absoluteFill} />}
              <View style={styles.mark}><T style={{ color: '#fff', fontSize: 12 }}>▶</T></View>
            </Pressable>
          ))}
        </View>
      )}
      {board === 'videos' ? null : items.length ? items.map((r) => (
        <Pressable key={r.id} onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: r.id } })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 60, height: 60, borderRadius: 12, overflow: 'hidden', backgroundColor: Colors.tile }}>
            <RecipeArt recipe={r} style={StyleSheet.absoluteFill} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T style={{ fontWeight: '700' }} numberOfLines={1}>{r.title}</T>
            <T variant="muted" style={{ fontSize: 13 }} numberOfLines={1}>{Math.round(r.kcal)} kcal · {r.min} min{board ? '' : ` · ${where(r.id)}`}</T>
          </View>
          <T variant="muted">›</T>
        </Pressable>
      )) : !videos.length && <T variant="muted">Tap the bookmark on any recipe or video to save it here.</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  // Thin brown circle around the profile picture, with a small gap.
  ring: { padding: 3, borderRadius: 52, borderWidth: 2, borderColor: Colors.accent },
  camera: { position: 'absolute', right: 0, bottom: 0, width: 28, height: 28, borderRadius: 14, backgroundColor: Colors.ink, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Colors.bg },
  badge: { position: 'absolute', top: -4, right: -8, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: '#E0533F', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  // Each post and saved video sits in its own rounded brown frame.
  // 9:16, the shape of a phone video (Aviv 2026-12-11).
  tile: { width: '31.6%', aspectRatio: 9 / 16, backgroundColor: Colors.tile, borderRadius: 14, borderWidth: 2.5, borderColor: '#6B4026', overflow: 'hidden' },
  mark: { position: 'absolute', left: 6, bottom: 6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.45)' },
});

function CreateProfile({ userId, defaultName, error: initialError }: { userId: string | null; defaultName: string; error: string }) {
  const days = useStore((s) => s.days);
  const [handle, setHandle] = useState(defaultName.toLowerCase().replace(/[^a-z0-9_.]/g, ''));
  const [name, setName] = useState(defaultName);
  const [bio, setBio] = useState('');
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!HANDLE_RULE.test(handle)) return setError('Handles are 3 to 20 lowercase letters, numbers, dots or underscores.');
    setBusy(true); setError('');
    try {
      const id = userId ?? (await ensureSession());
      await saveProfile(id, { handle, name: name.trim() || handle, bio: bio.trim(), streak: streakInfo(days).current });
      await refreshSocial(id);
    } catch (e) { setError(errText(e, 'Try again.')); }
    setBusy(false);
  };
  return (
    <Panel>
      <T variant="h3">Create your recipe page</T>
      <T variant="muted">People find you by your handle. Only recipes you post appear on it. Your weight and food log stay private on your phone.</T>
      <Field label="Name" value={name} onChangeText={setName} />
      <Field label="Username" value={handle} onChangeText={(h) => setHandle(typedHandle(h))} autoCapitalize="none" placeholder="john.doe" />
      <Field label="Bio" value={bio} onChangeText={setBio} maxLength={120} placeholder="Cooking my way to my goal weight" />
      {!!error && <T style={{ color: Colors.warn }}>{error}</T>}
      <Button title={busy ? 'Saving…' : 'Create profile'} kind="primary" disabled={busy} onPress={save} />
    </Panel>
  );
}
