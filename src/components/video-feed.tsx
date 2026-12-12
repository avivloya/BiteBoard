import { setAudioModeAsync } from 'expo-audio';
import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Alert, Animated, Easing, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, Share, StyleSheet, TextInput, useWindowDimensions, View,
  type GestureResponderEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { RecipeVideo } from '@/components/recipe-video';
import { Slideshow, SLIDE_SECS } from '@/components/slideshow';
import { Row } from '@/components/screen';
import { confirmBlock, Option, ReportSheet, Sheet } from '@/components/safety';
import { Avatar, ChompoAvatar, Verified } from '@/components/social';
import { Button, T } from '@/components/ui';
// Videos are always on a dark background, so they keep the light-theme cream and brown.
import { LightColors as Colors } from '@/constants/theme';
import { tr } from '@/lib/i18n';
import { SHARE_URL } from '@/constants/app';
import {
  addComment, type Comment, commentCounts, commentsOn, deleteComment, hide, likesFor, postKey, report, sendMessage, setLike, setShared, sharedPost, socialConfigured,
} from '@/lib/social';
import { ago } from '@/lib/ago';
import { useSocial } from '@/lib/social-store';
import { soundName } from '@/lib/sounds';
import { startPost } from '@/lib/recorder';
import { useStore } from '@/lib/store';
import { toggleSavedVideo, useExtras } from '@/lib/extras';
import { track } from '@/lib/for-you';
import { type Recipe, videoHasRecipe } from '@/lib/types';
import { errText } from '@/lib/errors';

export const CREAM = '#F8EFE2';
export const HEART_BROWN = '#8B4A2B';
const HEART = 'M12 20.5s-7.3-4.5-9.3-9C1.3 8.2 3.3 4.6 6.8 4.6c2 0 3.7 1.1 5.2 3 1.5-1.9 3.2-3 5.2-3 3.5 0 5.5 3.6 4.1 6.9-2 4.5-9.3 9-9.3 9z';
const CHAT = 'M20 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.2A8 8 0 1 1 20 11.5z';
const SEND = 'M21 4 3 11l7 2.5M21 4l-5.5 16-5.5-6.5M21 4 10 13.5';
const SAVE = 'M6.5 4.5A1.5 1.5 0 0 1 8 3h8a1.5 1.5 0 0 1 1.5 1.5V21L12 17l-5.5 4z';
const DARK = '#120C07';

export const OUTLINE = '#4A2E1C';
/** A line icon. With `outline` it gets a thin brown edge so it reads on any video, light or dark. */
export function Icon({ d, fill = 'none', color = CREAM, size = 24, width = 1.9, outline }: { d: string; fill?: string; color?: string; size?: number; width?: number; outline?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={outline ? s.iconShadow : undefined}>
      {outline && <Path d={d} fill="none" stroke={OUTLINE} strokeWidth={width + 2.2} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.85} />}
      <Path d={d} fill={fill} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// The Chompo starter videos were made with these tracks, in this order.
const STARTER_TRACKS = ['sunny', 'lofi', 'upbeat', 'chill', 'bounce'];
/** The sound a video uses, so people can film their own post with it. */
export function soundOf(r: Recipe) {
  const id = r.music ?? (r.official ? STARTER_TRACKS[((Number(String(r.id).slice(1)) || 1) - 1) % 5] : undefined);
  const name = soundName(id);
  return id && name ? { id, name } : null;
}

/** A small record that spins while the video plays, with the poster's picture in the middle. Tap it for the sound. */
function Disc({ r, spinning, author, size = 46 }: { r: Recipe; spinning: boolean; author?: { name?: string; handle?: string; photo?: string | null }; size?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!spinning) { v.stopAnimation(); return; }
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }));
    v.setValue(0);
    loop.start();
    return () => loop.stop();
  }, [spinning, v]);
  const rotate = v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View style={[s.disc, { width: size, height: size, borderRadius: size / 2, transform: [{ rotate }] }]}>
      {[0.78, 0.62].map((k) => <View key={k} style={{ position: 'absolute', width: size * k, height: size * k, borderRadius: size, borderWidth: 1, borderColor: 'rgba(248,239,226,0.12)' }} />)}
      {r.official ? <ChompoAvatar size={size * 0.52} /> : <Avatar p={author ?? { handle: r.by ?? '?' }} size={size * 0.52} />}
    </Animated.View>
  );
}

let soundReady = false;

/**
 * Full-height cooking videos you swipe up and down (Watch tab and the full-screen player).
 * Sound is on. Tap pauses, double-tap likes with a brown heart, hold the left or right side to play at 2x.
 * `top` sits over the videos (tabs on Watch, a close button in the player).
 */
export function VideoFeed({ posts, initialIndex = 0, embedded = false, top, off = false, onRefresh, refreshing = false }: {
  posts: Recipe[]; initialIndex?: number; embedded?: boolean; top?: ReactNode; /** stop playing (Recipes page is showing) */ off?: boolean;
  /** pull down on the first video for a fresh For You order */ onRefresh?: () => void; refreshing?: boolean;
}) {
  const { userId, people, friendIds } = useSocial();
  const [{ width, height }, setBox] = useState({ width: 0, height: 0 });
  const focused = useIsFocused();
  const [current, setCurrent] = useState(initialIndex);
  const [paused, setPaused] = useState(false);
  const [fast, setFast] = useState(false);
  const [hearts, setHearts] = useState<{ id: number; i: number; x: number; y: number; rot: number }[]>([]);
  const [likes, setLikes] = useState<{ counts: Record<string, number>; mine: Set<string> }>({ counts: {}, mine: new Set() });
  const [comments, setComments] = useState<Record<string, number>>({});
  const [sheet, setSheet] = useState<'comments' | 'share' | 'more' | 'report' | 'sound' | null>(null);
  const savedVideos = useExtras((x) => x.savedVideos);
  const keys = posts.map((r) => postKey(r, userId));
  const signedIn = socialConfigured && !!userId;
  const lastTap = useRef<{ t: number; x: number; y: number }>({ t: 0, x: 0, y: 0 });
  const pop = useRef(new Animated.Value(1)).current;

  // Sound on by default, even with the ringer switch off, like other video apps.
  useEffect(() => {
    if (soundReady) return;
    soundReady = true;
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    likesFor(keys, userId!).then(setLikes).catch(() => {});
    commentCounts(keys).then(setComments).catch(() => {});
  }, [signedIn, keys.join()]);

  // For You signals: how long each video was watched, finished, rewatched or swiped away in under 2 seconds.
  const durations = useRef<Record<string, number>>({});
  const watched = useRef<{ key: string; r: Recipe; ms: number; since: number } | null>(null);
  const playingNow = !!posts[current] && !paused && !sheet && focused && !off;
  const stopClock = () => { const w = watched.current; if (w?.since) { w.ms += (Date.now() - w.since) * (w.r.speed ?? 1); w.since = 0; } };
  const finish = () => {
    stopClock();
    const w = watched.current;
    watched.current = null;
    if (!w) return;
    const dur = w.r.slides?.length ? w.r.slides.length * SLIDE_SECS : durations.current[w.key] || (w.r.trim ? w.r.trim[1] - w.r.trim[0] : 0);
    if (w.ms < 2000) { track(w.r, w.key, 'skip', w.ms); return; }
    track(w.r, w.key, 'watch', w.ms);
    if (dur > 0 && w.ms >= dur * 1800) track(w.r, w.key, 'rewatch');
    else if (dur > 0 ? w.ms >= dur * 900 : w.ms >= 15000) track(w.r, w.key, 'complete');
  };
  useEffect(() => {
    const r = posts[current];
    if (!r) return;
    const key = postKey(r, userId);
    if (watched.current?.key !== key) { finish(); watched.current = { key, r, ms: 0, since: 0 }; track(r, key, 'view'); }
  }, [current, posts[current]?.id]);
  useEffect(() => {
    if (playingNow && watched.current) watched.current.since = Date.now();
    return stopClock;
  }, [playingNow, current]);
  useEffect(() => finish, []);

  const onViewable = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const i = viewableItems[0]?.index;
    if (i != null) { setCurrent(i); setPaused(false); setFast(false); }
  }).current;

  const like = async (r: Recipe, only?: 'on') => {
    if (!signedIn) { if (!only) Alert.alert('Likes need an account', 'Make your recipe page on Account first.'); return; }
    const k = postKey(r, userId), on = !likes.mine.has(k);
    if (only && !on) return;
    if (on) Animated.sequence([
      Animated.timing(pop, { toValue: 1.22, duration: 140, useNativeDriver: true, easing: Easing.out(Easing.quad) }),
      Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();
    track(r, k, on ? 'like' : 'unlike');
    const mine = new Set(likes.mine);
    if (on) mine.add(k); else mine.delete(k);
    setLikes({ mine, counts: { ...likes.counts, [k]: Math.max(0, (likes.counts[k] ?? 0) + (on ? 1 : -1)) } });
    setLike(k, userId!, on).catch(() => likesFor(keys, userId!).then(setLikes));
  };

  // One tap pauses or plays. Two quick taps like the video and pop a brown heart where you tapped.
  const tap = (r: Recipe, i: number, x: number, y: number) => {
    const now = Date.now(), last = lastTap.current;
    if (now - last.t < 300 && Math.hypot(x - last.x, y - last.y) < 70) {
      setPaused((p) => !p);
      lastTap.current = { t: 0, x: 0, y: 0 };
      const id = now;
      setHearts((h) => [...h, { id, i, x, y, rot: Math.random() * 28 - 14 }]);
      setTimeout(() => setHearts((h) => h.filter((x) => x.id !== id)), 1000);
      like(r, 'on');
      return;
    }
    // Pause or play right away so it feels instant; a second quick tap undoes it and likes instead.
    lastTap.current = { t: now, x, y };
    setPaused((p) => !p);
  };
  // Holding the left or right third plays at 2x until you let go.
  const hold = (e: GestureResponderEvent) => {
    const x = e.nativeEvent.locationX;
    if (!paused && (x < width * 0.34 || x > width * 0.66)) setFast(true);
  };

  const railBottom = embedded ? 60 : 26;
  const Edge = embedded ? View : SafeAreaView;
  const item = useCallback(({ item: r, index: i }: { item: Recipe; index: number }) => {
    const k = postKey(r, userId), liked = likes.mine.has(k), n = likes.counts[k] ?? 0, c = comments[k] ?? 0;
    const saved = savedVideos.some((x) => x.id === r.id);
    const author = r.byId ? people[r.byId] : undefined;
    const playing = i === current && !paused && !sheet && focused && !off;
    const leave = (go: () => void) => { if (!embedded) router.back(); else setPaused(true); go(); };
    return (
      <View style={{ width, height, backgroundColor: DARK }}>
        {r.slides?.length ? (
          <Slideshow slides={r.slides} autoPlay active={playing} music={r.music} mvol={r.mvol} texts={r.texts} style={StyleSheet.absoluteFill} onPress={() => tap(r, i, width / 2, height / 2)} />
        ) : <>
          <RecipeVideo uri={r.video!} onDuration={(d) => { durations.current[k] = d; }} autoPlay active={playing} muted={false} controls={false} speed={(r.speed ?? 1) * (fast && i === current ? 2 : 1)} trim={r.trim} cuts={r.cuts} filter={r.filter} music={r.music} mvol={r.mvol} ovol={r.ovol} texts={r.texts} style={StyleSheet.absoluteFill} />
          <Pressable style={StyleSheet.absoluteFill} accessibilityLabel={paused ? 'Play' : 'Pause'} accessibilityHint="Double-tap to like. Hold the side to play at 2x."
            onPress={(e) => tap(r, i, e.nativeEvent.locationX, e.nativeEvent.locationY)} onLongPress={hold} delayLongPress={260} onPressOut={() => setFast(false)} />
        </>}
        {paused && i === current && <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.center]}><Icon d="M8 5v14l11-7z" fill="rgba(248,239,226,0.85)" color="rgba(248,239,226,0.85)" size={58} /></View>}
        {hearts.filter((h) => h.i === i).map((h) => <HeartPop key={h.id} x={h.x} y={h.y} rot={h.rot} />)}
        <View pointerEvents="none" style={s.shade} />

        <Edge edges={['bottom']} style={[s.info, { bottom: embedded ? 10 : 10 }, fast && i === current && s.hidden]} pointerEvents="box-none">
          {!!r.by && (
            <Pressable onPress={() => { if (r.byId) leave(() => router.push({ pathname: '/person/[id]', params: { id: r.byId! } })); }} accessibilityRole="link">
              <Row style={{ gap: 6 }}>{r.official ? <ChompoAvatar size={22} /> : author && <Avatar p={author} size={22} />}<T style={s.handle}>@{r.by}</T><Verified on={r.official || author?.verified} color={CREAM} /></Row>
            </Pressable>
          )}
          {r.kind !== 'video' && !!r.title && r.title !== r.caption && <T style={{ color: '#fff', fontWeight: '800', fontSize: 14.5 }} numberOfLines={1}>{r.title}</T>}
          {!!r.caption && <T style={{ color: '#fff', fontSize: 12.5, lineHeight: 16 }} numberOfLines={2}>{r.caption}</T>}
          {videoHasRecipe(r) && (
            <Pressable onPress={() => leave(() => router.push({ pathname: '/recipe/[id]', params: { id: r.id } }))} style={s.recipe} accessibilityRole="button">
              <T style={{ color: Colors.ink, fontWeight: '700', fontSize: 11.5 }}>View recipe · {Math.round(r.kcal)} kcal</T>
            </Pressable>
          )}
        </Edge>

        <Edge edges={['bottom']} style={[s.rail, { bottom: railBottom }, fast && i === current && s.hidden]} pointerEvents="box-none">
          <Pressable onPress={() => like(r)} style={s.btn} accessibilityRole="button" accessibilityLabel="Like" accessibilityState={{ selected: liked }}>
            <Animated.View style={{ transform: [{ scale: i === current ? pop : 1 }] }}>
              <Icon d={HEART} fill={liked ? HEART_BROWN : 'none'} size={34} outline />
            </Animated.View>
            <T style={s.btnText}>{n || 'Like'}</T>
          </Pressable>
          <Pressable onPress={() => setSheet('comments')} style={s.btn} accessibilityRole="button" accessibilityLabel="Comments">
            <Icon d={CHAT} size={31} outline /><T style={s.btnText}>{c || 'Comment'}</T>
          </Pressable>
          <Pressable onPress={() => { if (toggleSavedVideo(r)) track(r, k, 'save'); }} style={s.btn} accessibilityRole="button" accessibilityLabel="Save" accessibilityState={{ selected: saved }}>
            <Icon d={SAVE} fill={saved ? HEART_BROWN : 'none'} size={30} outline />
            <T style={s.btnText}>{saved ? 'Saved' : 'Save'}</T>
          </Pressable>
          <Pressable onPress={() => { track(r, k, 'share'); setSheet('share'); }} style={s.btn} accessibilityRole="button" accessibilityLabel="Share">
            <Icon d={SEND} size={30} outline /><T style={s.btnText}>Share</T>
          </Pressable>
          <Pressable onPress={() => setSheet('more')} style={s.btn} accessibilityRole="button" accessibilityLabel="More">
            <Icon d="M5 12h.01M12 12h.01M19 12h.01" size={30} width={3.4} outline />
          </Pressable>
          <Pressable onPress={() => setSheet('sound')} style={s.btn} accessibilityRole="button" accessibilityLabel={`Sound: ${soundOf(r)?.name ?? 'Original sound'}`}>
            <Disc r={r} author={author} spinning={playing} />
          </Pressable>
        </Edge>
      </View>
    );
  }, [width, height, current, paused, fast, sheet, focused, off, likes, comments, people, userId, savedVideos, hearts, embedded]);

  const post = posts[current];
  const sound = post ? soundOf(post) : null;
  return (
    <View style={{ flex: 1, backgroundColor: DARK }} onLayout={(e) => setBox({ width: Math.round(e.nativeEvent.layout.width), height: Math.round(e.nativeEvent.layout.height) })}>
      {height > 0 && (
        <FlatList data={posts} keyExtractor={(r, i) => `${r.official ? 'chompo' : r.byId ?? ''}:${r.id}:${i}`} renderItem={item} pagingEnabled showsVerticalScrollIndicator={false}
          initialScrollIndex={Math.min(initialIndex, Math.max(0, posts.length - 1))} getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
          onViewableItemsChanged={onViewable} viewabilityConfig={{ itemVisiblePercentThreshold: 60 }} windowSize={5} initialNumToRender={2} maxToRenderPerBatch={3} removeClippedSubviews
          decelerationRate="fast" contentInsetAdjustmentBehavior="never"
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={CREAM} colors={[Colors.accent]} /> : undefined} />
      )}
      <Edge edges={['top']} style={[s.top, fast && s.hidden]} pointerEvents="box-none">{top}</Edge>
      {fast && (
        <Edge edges={['top']} style={s.fastWrap} pointerEvents="none">
          <View style={s.fast}><T style={{ color: CREAM, fontWeight: '800', fontSize: 13 }}>2x</T><Icon d="M5 6l7 6-7 6zM12 6l7 6-7 6z" fill={CREAM} size={13} /></View>
        </Edge>
      )}

      {post && sheet === 'comments' && (
        <Comments postId={postKey(post, userId)} signedIn={signedIn} userId={userId} onClose={() => setSheet(null)}
          onCount={(n) => setComments((c) => ({ ...c, [postKey(post, userId)]: n }))} onPosted={() => track(post, postKey(post, userId), 'comment')} />
      )}
      {post && sheet === 'more' && (
        <Sheet onClose={() => setSheet(null)} title={!post.official && (!post.byId || post.byId === userId) ? 'Your video' : 'More'}>
          {post.official ? (
            <Option label="Not interested" onPress={() => { track(post, postKey(post, userId), 'not_interested'); hide(postKey(post, userId)); setSheet(null); Alert.alert('Got it', "You'll see fewer videos like this."); }} />
          ) : !post.byId || post.byId === userId ? (<>
            {userId && useSocial.getState().me && useStore.getState().mine.some((x) => x.id === post.id && !x.shared) && (
              <Option label="Post again" onPress={() => {
                const mine = useStore.getState().mine.find((x) => x.id === post.id);
                setSheet(null);
                if (!mine) return;
                useStore.getState().updateRecipe(mine.id, { shared: true, posted: Date.now() });
                setShared(userId, mine, true).then(() => Alert.alert(tr('Posted'), tr('Your video is on For You and your profile.')), (e) => {
                  useStore.getState().updateRecipe(mine.id, { shared: false, posted: undefined });
                  Alert.alert(tr('Not posted'), errText(e, "We couldn't post your video. Check your internet and try again."));
                });
              }} />
            )}
            <Option label="Delete video" danger onPress={() => Alert.alert(tr('Delete this video?'), tr('It will be removed from For You and your profile.'), [
              { text: tr('Keep it'), style: 'cancel' },
              { text: tr('Delete'), style: 'destructive', onPress: async () => {
                const mine = useStore.getState().mine.find((x) => x.id === post.id);
                if (userId && (mine?.shared || post.byId === userId)) await setShared(userId, post, false).catch(() => {});
                if (mine) useStore.getState().deleteRecipe(post.id);
                useSocial.getState().set({ forYou: useSocial.getState().forYou.filter((x) => !(x.id === post.id && x.byId === post.byId)) });
                setSheet(null);
                if (!embedded) router.back();
              } },
            ])} />
          </>) : (
            <>
              <Option label="Report video" onPress={() => setSheet('report')} />
              <Option label="Not interested" onPress={() => { track(post, postKey(post, userId), 'not_interested'); hide(postKey(post, userId)); setSheet(null); Alert.alert('Got it', "You'll see fewer videos like this."); }} />
              <Option label={`Block @${post.by ?? ''}`} danger onPress={() => confirmBlock(post.byId!, post.by, () => { setSheet(null); if (!embedded) router.back(); })} />
            </>
          )}
        </Sheet>
      )}
      {post && sheet === 'report' && (
        <ReportSheet onClose={() => setSheet(null)} title="Report video"
          onPick={(reason) => { if (!signedIn) return; report(userId!, 'post', postKey(post, userId), reason, post.byId).catch(() => {}); hide(postKey(post, userId)); }} blockId={post.byId} blockHandle={post.by} />
      )}
      {post && sheet === 'sound' && (
        <Sheet onClose={() => setSheet(null)} title="Sound">
          <Row style={{ flexWrap: 'nowrap', gap: 14, paddingVertical: 4 }}>
            <Disc r={post} author={post.byId ? people[post.byId] : undefined} spinning size={64} />
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '800', fontSize: 17 }}>{sound?.name ?? 'Original sound'}</T>
              <T variant="muted">{sound ? 'Chompo beats · free to use' : `@${post.official ? 'chompo' : post.by ?? ''}`}</T>
            </View>
          </Row>
          {!sound && <T variant="muted">This video uses its own sound, so it can't be reused.</T>}
          <Button title={sound ? '♪  Use this sound' : 'Film your own video'} kind="primary" onPress={() => {
            setSheet(null);
            if (embedded) setPaused(true); else router.back();
            startPost(sound?.id);
          }} />
        </Sheet>
      )}
      {post && sheet === 'share' && (
        <Sheet onClose={() => setSheet(null)} title="Send to">
          <SendTo post={post} userId={signedIn ? userId : null} friendIds={friendIds} people={people} />
          <Button title="Share outside Chompo" onPress={() => Share.share({ message: `${post.title || 'A cooking video'} on Chompo${SHARE_URL ? ` ${SHARE_URL}` : ''}` }).catch(() => {})} />
        </Sheet>
      )}
    </View>
  );
}

/** The brown heart that pops up where you double-tapped, then floats away. */
function HeartPop({ x, y, rot }: { x: number; y: number; rot: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 950, easing: Easing.linear, useNativeDriver: true }).start(); }, [v]);
  const scale = v.interpolate({ inputRange: [0, 0.15, 0.3, 0.45, 0.7, 1], outputRange: [0, 1.25, 0.92, 1.04, 1, 0.55] });
  const opacity = v.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] });
  const translateY = v.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0, 0, -110] });
  const size = 104;
  return (
    <Animated.View pointerEvents="none" style={[s.heart, { left: x - size / 2, top: y - size / 2, opacity, transform: [{ translateY }, { rotate: `${rot}deg` }, { scale }] }]}>
      <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={HEART} fill={HEART_BROWN} stroke={CREAM} strokeWidth={1.1} strokeLinejoin="round" /></Svg>
    </Animated.View>
  );
}

function Comments({ postId, signedIn, userId, onClose, onCount, onPosted }: { postId: string; signedIn: boolean; userId: string | null; onClose: () => void; onCount: (n: number) => void; onPosted?: () => void }) {
  const { height } = useWindowDimensions();
  const me = useStore((x) => x.profile);
  const [list, setList] = useState<Comment[] | null>(null);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; handle: string } | null>(null);
  const [reporting, setReporting] = useState<Comment | null>(null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const load = () => commentsOn(postId).then((l) => { setList(l); onCount(l.length); }).catch(() => setList([]));
  useEffect(() => { if (signedIn) load(); else setList([]); }, [postId]);
  const post = async () => {
    const t = text.trim();
    if (!t || !userId) return;
    setText('');
    const parent = replyTo?.id;
    setReplyTo(null);
    try { await addComment(postId, userId, t, parent); onPosted?.(); load(); } catch (e) { Alert.alert('Could not post your comment', errText(e, '')); }
  };
  // Replies sit under the comment they answer; a reply whose comment was deleted shows on its own.
  const ids = new Set((list ?? []).map((c) => c.id));
  const rows = (list ?? []).filter((c) => !c.parent_id || !ids.has(c.parent_id))
    .flatMap((c) => [{ c, reply: false }, ...(list ?? []).filter((x) => x.parent_id === c.id).map((x) => ({ c: x, reply: true }))]);
  if (reporting) return (
    <ReportSheet onClose={() => setReporting(null)} title="Report comment" blockId={reporting.user_id} blockHandle={reporting.author?.handle}
      onPick={(reason) => { if (userId) report(userId, 'comment', reporting.id, reason, reporting.user_id).catch(() => {}); hide(`c:${reporting.id}`).then(load); }} />
  );
  const title = list ? `${list.length} comment${list.length === 1 ? '' : 's'}` : 'Comments';
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close comments" />
        <SafeAreaView edges={['bottom']} style={[s.sheet, { height: height * 0.66 }]}>
          <View style={s.grab} />
          <View style={s.sheetHead}>
            <View style={{ width: 32 }} />
            <T style={{ fontWeight: '800', fontSize: 15.5, color: Colors.ink }}>{title}</T>
            <Pressable onPress={onClose} style={s.close} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}><Icon d="M6 6l12 12M18 6 6 18" color={Colors.ink} size={16} width={2.2} /></Pressable>
          </View>
          <FlatList style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 4, gap: 14, flexGrow: 1 }} data={rows} keyExtractor={(x) => x.c.id} keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={s.empty}>
                <View style={s.emptyIc}><Icon d={CHAT} color={Colors.accent} size={28} /></View>
                <T style={{ fontWeight: '800', fontSize: 16, color: Colors.ink }}>No comments yet</T>
                <T style={{ color: Colors.muted, textAlign: 'center' }}>{signedIn ? 'Say something nice.' : 'Comments need an account. Make your recipe page on Account first.'}</T>
              </View>
            }
            renderItem={({ item: { c, reply } }) => (
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginLeft: reply ? 48 : 0 }}>
                <Avatar p={c.author ?? { handle: '?' }} size={reply ? 28 : 36} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={{ fontSize: 13, color: Colors.muted }}><T style={{ fontWeight: '800', fontSize: 13.5, color: Colors.ink }}>{c.author?.name || `@${c.author?.handle ?? 'someone'}`}</T>  {ago(c.created_at)}</T>
                  <T style={{ fontSize: 15, lineHeight: 21, color: Colors.ink }}>{c.body}</T>
                  {signedIn && (
                    <Row style={{ gap: 16, marginTop: 3 }}>
                      <Pressable onPress={() => { setReplyTo({ id: reply ? c.parent_id! : c.id, handle: c.author?.handle ?? '' }); if (c.user_id !== userId && c.author?.handle) setText(`@${c.author.handle} `); input.current?.focus(); }} hitSlop={8}><T style={s.act}>Reply</T></Pressable>
                      {c.user_id === userId
                        ? <Pressable onPress={() => deleteComment(c.id).then(load)} hitSlop={8}><T style={s.act}>Delete</T></Pressable>
                        : <Pressable onPress={() => setReporting(c)} hitSlop={8}><T style={s.act}>Report</T></Pressable>}
                    </Row>
                  )}
                </View>
              </View>
            )} />
          {replyTo && (
            <Row style={s.replying}>
              <T style={{ fontSize: 13, color: Colors.muted }}>{tr('Replying to')} @{replyTo.handle}</T>
              <Pressable onPress={() => setReplyTo(null)} hitSlop={8} accessibilityLabel="Cancel reply"><Icon d="M6 6l12 12M18 6 6 18" color={Colors.muted} size={14} width={2.2} /></Pressable>
            </Row>
          )}
          {signedIn && (
            <View style={s.say}>
              {me && <Avatar p={me} size={34} />}
              <View style={s.sayBox}>
                <TextInput ref={input} value={text} onChangeText={setText} placeholder={tr('Add a comment…')} placeholderTextColor={Colors.muted} maxLength={300} onSubmitEditing={post} returnKeyType="send" style={s.input} />
                <Pressable onPress={post} disabled={!text.trim()} style={[s.send, !text.trim() && { opacity: 0.45 }]} accessibilityRole="button" accessibilityLabel="Post comment">
                  <Icon d="M12 19V5M5.5 11.5 12 5l6.5 6.5" color={Colors.bg} size={18} width={2.4} />
                </Pressable>
              </View>
            </View>
          )}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** People you follow, to send this video to. It lands in their Inbox. */
function SendTo({ post, userId, friendIds, people }: { post: Recipe; userId: string | null; friendIds: string[]; people: Record<string, { name: string; handle: string; photo?: string | null }> }) {
  const [sent, setSent] = useState<Set<string>>(new Set());
  if (!userId) return <T variant="muted">Sending to friends needs an account. Make your recipe page on Account first.</T>;
  const list = friendIds.filter((id) => people[id]);
  if (!list.length) return <T variant="muted">Follow people to send them videos.</T>;
  return (
    <FlatList horizontal data={list} keyExtractor={(id) => id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 4 }}
      renderItem={({ item: id }) => (
        <Pressable disabled={sent.has(id)} style={{ alignItems: 'center', gap: 6, width: 64, opacity: sent.has(id) ? 0.6 : 1 }} accessibilityRole="button" accessibilityLabel={`Send to ${people[id].name || people[id].handle}`}
          onPress={() => sendMessage(userId, id, '', sharedPost(post)).then(() => setSent(new Set(sent).add(id))).catch((e) => Alert.alert('Could not send', errText(e, '')))}>
          <Avatar p={people[id]} size={52} />
          <T style={{ fontSize: 12, fontWeight: '600' }} numberOfLines={1}>{sent.has(id) ? 'Sent ✓' : people[id].name || people[id].handle}</T>
        </Pressable>
      )} />
  );
}

const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '28%', backgroundColor: 'rgba(18,12,7,0.28)' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 14, paddingTop: 8 },
  fastWrap: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', paddingTop: 64 },
  fast: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: 'rgba(74,46,28,0.75)', borderWidth: 1.5, borderColor: '#6B4026' },
  // Small and low so more of the video shows.
  info: { position: 'absolute', left: 14, right: 84, gap: 3, alignItems: 'flex-start' },
  handle: { color: '#fff', fontWeight: '800', fontSize: 13 },
  recipe: { backgroundColor: Colors.bg, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5, marginTop: 2 },
  rail: { position: 'absolute', right: 2, width: 70, gap: 16, alignItems: 'center' },
  iconShadow: { shadowColor: '#28140a', shadowOpacity: 0.4, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  disc: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#2A1A10', borderWidth: 2, borderColor: '#6B4026', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  btn: { alignItems: 'center', gap: 2, width: 70 },
  btnText: { width: 70, textAlign: 'center', color: CREAM, fontSize: 12, fontWeight: '800', textShadowColor: OUTLINE, textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  heart: { position: 'absolute', shadowColor: '#28140a', shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  sheet: { backgroundColor: Colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 12, gap: 10,
    shadowColor: '#140a04', shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: -6 } },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: Colors.line, alignSelf: 'center' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.surface2, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 30 },
  emptyIc: { width: 60, height: 60, borderRadius: 30, backgroundColor: Colors.surface2, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  act: { fontSize: 12.5, fontWeight: '700', color: Colors.muted },
  replying: { justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, backgroundColor: Colors.surface2 },
  say: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.line },
  sayBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.bg, borderRadius: 999, paddingLeft: 16, paddingRight: 4, paddingVertical: 4 },
  input: { flex: 1, fontSize: 16, color: Colors.ink, paddingVertical: 8 },
  send: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
});
