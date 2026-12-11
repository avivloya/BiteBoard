import { Image } from 'expo-image';
import * as MediaLibrary from 'expo-media-library/legacy';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, Linking, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Logo } from '@/components/logo';
import { RecipeVideo } from '@/components/recipe-video';
import { T } from '@/components/ui';
import { cachePickedVideo, finishGallery, keepPickedVideo, keepSlide, MAX_SLIDES, pickVideoWithSystem } from '@/lib/gallery';
import { haptic } from '@/lib/haptics';

// Chompo's camera roll is always brown, like the camera.
const BG = '#1E140D';
const PANEL = '#2A1D13';
const CREAM = '#E2CEB1';
const INK = '#4A2E1C';
const SOFT = 'rgba(226,206,177,0.72)';

type Tab = 'video' | 'photo';
type Perm = 'checking' | 'ask' | 'denied' | 'limited' | 'all';
const PAGE = 60;
const COLS = 4;
const mmss = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;

/** Chompo's own camera roll: asks for access in Chompo's colors, then shows your videos and photos in a brown grid. */
export default function Gallery() {
  const { photos: photosParam } = useLocalSearchParams<{ photos?: string }>();
  const allowPhotos = photosParam !== '0';
  const { width, height } = useWindowDimensions();
  const [perm, setPerm] = useState<Perm>('checking');
  const [tab, setTab] = useState<Tab>('video');
  const [assets, setAssets] = useState<MediaLibrary.Asset[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [video, setVideo] = useState<{ id: string; uri: string | null } | null>(null);
  const [picked, setPicked] = useState<MediaLibrary.Asset[]>([]);
  const [busy, setBusy] = useState(false);
  const done = useRef(false);
  const loadId = useRef(0);

  // If the screen is swiped away, tell whoever opened it that nothing was picked.
  useEffect(() => () => { if (!done.current) finishGallery(null); }, []);

  const readPerm = useCallback(async (ask: boolean) => {
    const r = ask ? await MediaLibrary.requestPermissionsAsync(false, ['photo', 'video']) : await MediaLibrary.getPermissionsAsync(false, ['photo', 'video']);
    if (r.granted) setPerm(r.accessPrivileges === 'limited' ? 'limited' : 'all');
    else setPerm(r.canAskAgain ? 'ask' : 'denied');
  }, []);
  useEffect(() => { readPerm(false); }, [readPerm]);
  // Coming back from Settings: check again.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') readPerm(false); });
    return () => sub.remove();
  }, [readPerm]);

  const load = useCallback(async (reset: boolean) => {
    const id = reset ? ++loadId.current : loadId.current;
    setLoading(true);
    try {
      const page = await MediaLibrary.getAssetsAsync({
        first: PAGE, after: reset ? undefined : cursor, mediaType: tab === 'video' ? 'video' : 'photo', sortBy: [['creationTime', false]],
      });
      if (id !== loadId.current) return;
      setAssets((a) => (reset ? page.assets : [...a, ...page.assets]));
      setCursor(page.endCursor);
      setMore(page.hasNextPage);
    } catch {
      if (id === loadId.current) setMore(false);
    } finally {
      if (id === loadId.current) setLoading(false);
    }
  }, [cursor, tab]);

  const granted = perm === 'all' || perm === 'limited';
  useEffect(() => { if (granted) { setAssets([]); setCursor(undefined); setMore(true); load(true); } }, [granted, tab]);
  // New photos, or more shared after "limited" access: refresh the grid.
  useEffect(() => {
    if (!granted) return;
    const sub = MediaLibrary.addListener(() => load(true));
    return () => sub.remove();
  }, [granted, load]);

  const close = () => { done.current = true; finishGallery(null); router.back(); };

  const chooseVideo = async (a: MediaLibrary.Asset) => {
    haptic.select();
    setVideo({ id: a.id, uri: null });
    try {
      const info = await MediaLibrary.getAssetInfoAsync(a, { shouldDownloadFromNetwork: true });
      // Copy it into the app so the preview plays and Next can post it.
      const uri = info.localUri ? await cachePickedVideo(info.localUri) : null;
      if (uri) { setVideo((v) => (v?.id === a.id ? { id: a.id, uri } : v)); return; }
      throw new Error('unreadable');
    } catch {
      // Some videos (iCloud, shared from other apps) can't be read straight from the camera roll.
      // The phone's own picker always gives a readable copy, so open it for this one.
      setVideo(null);
      const picked = await pickVideoWithSystem();
      const uri = picked ? await cachePickedVideo(picked) ?? picked : null;
      if (uri) setVideo({ id: `system-${Date.now()}`, uri });
    }
  };
  const togglePhoto = (a: MediaLibrary.Asset) => {
    haptic.select();
    setPicked((p) => {
      if (p.some((x) => x.id === a.id)) return p.filter((x) => x.id !== a.id);
      if (p.length >= MAX_SLIDES) { Alert.alert(`Up to ${MAX_SLIDES} photos`, 'A slideshow can have up to 10 photos.'); return p; }
      return [...p, a];
    });
  };

  const next = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (tab === 'video') {
        if (!video?.uri) return;
        const uri = await keepPickedVideo(video.uri);
        if (!uri) return;
        done.current = true;
        finishGallery({ kind: 'video', uri });
      } else {
        if (!picked.length) return;
        const uris: string[] = [];
        for (const a of picked) {
          const info = await MediaLibrary.getAssetInfoAsync(a, { shouldDownloadFromNetwork: true });
          uris.push(await keepSlide(info.localUri ?? a.uri, a.width));
        }
        done.current = true;
        finishGallery({ kind: 'photos', uris });
      }
      router.back();
    } catch {
      Alert.alert('Could not add that', 'Try again, or pick something else.');
    } finally {
      setBusy(false);
    }
  };

  // ---------- asking for the camera roll ----------
  if (!granted) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: BG }}>
        <View style={{ paddingHorizontal: 14, paddingTop: 8 }}>
          <Pressable onPress={close} hitSlop={12} style={s.xInline} accessibilityRole="button" accessibilityLabel="Close"><XIcon /></Pressable>
        </View>
        <View style={s.ask}>
          {perm === 'checking' ? <ActivityIndicator color={CREAM} /> : <>
            <View style={s.askIcon}><Logo size={64} color={INK} ring={CREAM} /></View>
            <T style={s.askTitle}>{perm === 'denied' ? 'Chompo can’t see your camera roll yet' : 'Let Chompo see your camera roll'}</T>
            <T style={s.askText}>
              {perm === 'denied'
                ? 'Turn on Photos for Chompo in Settings, then come back here. Your videos and photos stay on your phone until you post one.'
                : 'Pick your cooking videos and photos right here in Chompo. Nothing is posted until you tap Post, and you can choose which photos Chompo sees.'}
            </T>
            {[['🎬', 'Post your cooking videos'], ['🖼️', 'Make photo slideshows with a sound'], ['🔒', 'Only you choose what gets posted']].map(([e, t]) => (
              <View key={t} style={s.askRow}><T style={{ fontSize: 20 }}>{e}</T><T style={s.askRowText}>{t}</T></View>
            ))}
            <Pressable onPress={() => (perm === 'denied' ? Linking.openSettings() : readPerm(true))} style={s.cta} accessibilityRole="button">
              <T style={s.ctaText}>{perm === 'denied' ? 'Open Settings' : 'Allow camera roll'}</T>
            </Pressable>
            <Pressable onPress={close} style={{ padding: 12 }} accessibilityRole="button"><T style={{ color: SOFT, fontWeight: '700' }}>Not now</T></Pressable>
          </>}
        </View>
      </SafeAreaView>
    );
  }

  // ---------- the camera roll ----------
  const tile = Math.floor((width - (COLS - 1) * 2) / COLS);
  const previewH = Math.round(height * 0.34);
  const ready = tab === 'video' ? !!video?.uri : picked.length > 0;
  const nextLabel = tab === 'photo' && picked.length ? `Next (${picked.length})` : 'Next';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: BG }} edges={['top', 'left', 'right']}>
      <View style={s.top}>
        <Pressable onPress={close} hitSlop={12} style={s.xInline} accessibilityRole="button" accessibilityLabel="Close"><XIcon /></Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Logo size={20} color={CREAM} ring={BG} /><T style={s.brand}>Camera roll</T></View>
        <Pressable onPress={next} disabled={!ready || busy} style={[s.next, (!ready || busy) && { opacity: 0.4 }]} accessibilityRole="button">
          {busy ? <ActivityIndicator color={INK} size="small" /> : <T style={s.nextText}>{nextLabel}</T>}
        </Pressable>
      </View>

      {/* What you picked, big, before you go on. */}
      <View style={[s.preview, { height: previewH }]}>
        {tab === 'video' && video?.uri ? (
          <RecipeVideo key={video.uri} uri={video.uri} autoPlay muted={false} controls={false} style={{ flex: 1 }} />
        ) : tab === 'video' && video ? (
          <ActivityIndicator color={CREAM} />
        ) : tab === 'photo' && picked.length ? (
          <FlatList horizontal data={picked} keyExtractor={(a) => a.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 10 }}
            renderItem={({ item: a, index }) => (
              <View style={{ height: previewH - 20, aspectRatio: 9 / 16, borderRadius: 14, overflow: 'hidden', backgroundColor: PANEL }}>
                <Image source={{ uri: a.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
                <View style={[s.badge, s.badgeOn, { top: 8, left: 8 }]}><T style={s.badgeText}>{index + 1}</T></View>
              </View>
            )} />
        ) : (
          <T style={{ color: SOFT, fontWeight: '600', textAlign: 'center', paddingHorizontal: 30 }}>
            {tab === 'video' ? 'Tap a video to see it here.' : `Tap up to ${MAX_SLIDES} photos. They play as a slideshow with a sound.`}
          </T>
        )}
      </View>

      {allowPhotos && (
        <View style={s.tabs}>
          {(['video', 'photo'] as Tab[]).map((t) => (
            <Pressable key={t} onPress={() => { haptic.select(); setTab(t); }} style={[s.tab, tab === t && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
              <T style={[s.tabText, tab === t && { color: INK }]}>{t === 'video' ? 'Videos' : 'Photo slideshow'}</T>
            </Pressable>
          ))}
        </View>
      )}

      {perm === 'limited' && (
        <Pressable onPress={() => MediaLibrary.presentPermissionsPickerAsync(['photo', 'video']).catch(() => Linking.openSettings())} style={s.limited} accessibilityRole="button">
          <T style={{ color: CREAM, flex: 1, fontSize: 13 }}>You let Chompo see only some photos.</T>
          <T style={{ color: CREAM, fontWeight: '800', fontSize: 13 }}>{Platform.OS === 'ios' ? 'Choose more' : 'Change'}</T>
        </Pressable>
      )}

      <FlatList
        data={assets} key={tab} numColumns={COLS} keyExtractor={(a) => a.id}
        columnWrapperStyle={{ gap: 2 }} contentContainerStyle={{ gap: 2, paddingBottom: 40 }}
        onEndReached={() => { if (more && !loading) load(false); }} onEndReachedThreshold={0.6}
        ListEmptyComponent={loading ? <ActivityIndicator color={CREAM} style={{ marginTop: 40 }} /> : (
          <T style={{ color: SOFT, textAlign: 'center', marginTop: 40, paddingHorizontal: 30 }}>{tab === 'video' ? 'No videos in your camera roll yet.' : 'No photos in your camera roll yet.'}</T>
        )}
        renderItem={({ item: a }) => {
          const n = picked.findIndex((x) => x.id === a.id);
          const on = tab === 'video' ? video?.id === a.id : n >= 0;
          return (
            <Pressable onPress={() => (tab === 'video' ? chooseVideo(a) : togglePhoto(a))} style={{ width: tile, height: tile * 1.25, backgroundColor: PANEL }}
              accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={tab === 'video' ? `Video, ${mmss(a.duration)}` : 'Photo'}>
              <Image source={{ uri: a.uri }} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={a.id} />
              {on && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderWidth: 3, borderColor: CREAM, backgroundColor: 'rgba(226,206,177,0.18)' }]} />}
              {tab === 'video' && <T style={s.dur}>{mmss(a.duration)}</T>}
              {tab === 'photo' && <View style={[s.badge, n >= 0 && s.badgeOn]}>{n >= 0 && <T style={s.badgeText}>{n + 1}</T>}</View>}
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const XIcon = () => (
  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={CREAM} strokeWidth={2.2} strokeLinecap="round"><Path d="M6 6l12 12M18 6L6 18" /></Svg>
);

const s = StyleSheet.create({
  xInline: { width: 42, height: 42, borderRadius: 21, backgroundColor: PANEL, alignItems: 'center', justifyContent: 'center' },
  ask: { flex: 1, padding: 28, justifyContent: 'center', gap: 14 },
  askIcon: { width: 96, height: 96, borderRadius: 28, backgroundColor: CREAM, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  askTitle: { color: CREAM, fontSize: 30, fontWeight: '800', letterSpacing: -0.6, lineHeight: 34 },
  askText: { color: SOFT, fontSize: 16, lineHeight: 22 },
  askRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: PANEL, borderRadius: 16, padding: 14 },
  askRowText: { color: CREAM, fontWeight: '700', fontSize: 15, flex: 1 },
  cta: { marginTop: 10, height: 56, borderRadius: 999, backgroundColor: CREAM, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: INK, fontSize: 17, fontWeight: '800' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 8 },
  brand: { color: CREAM, fontWeight: '800', fontSize: 17, letterSpacing: -0.3 },
  next: { minWidth: 84, height: 38, paddingHorizontal: 16, borderRadius: 999, backgroundColor: CREAM, alignItems: 'center', justifyContent: 'center' },
  nextText: { color: INK, fontWeight: '800', fontSize: 15 },
  preview: { marginHorizontal: 14, marginBottom: 10, borderRadius: 20, overflow: 'hidden', backgroundColor: PANEL, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', marginHorizontal: 14, marginBottom: 10, padding: 4, borderRadius: 999, backgroundColor: PANEL },
  tab: { flex: 1, paddingVertical: 9, borderRadius: 999, alignItems: 'center' },
  tabOn: { backgroundColor: CREAM },
  tabText: { color: CREAM, fontWeight: '800', fontSize: 14 },
  limited: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 14, marginBottom: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, backgroundColor: PANEL },
  dur: { position: 'absolute', right: 6, bottom: 4, color: '#fff', fontSize: 12, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
  badge: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#fff', backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' },
  badgeOn: { backgroundColor: CREAM, borderColor: CREAM },
  badgeText: { color: INK, fontSize: 12, fontWeight: '800' },
});
