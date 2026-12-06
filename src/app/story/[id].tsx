import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RecipeVideo, type VideoFilter } from '@/components/recipe-video';
import { Option, Sheet } from '@/components/safety';
import { Avatar, Verified } from '@/components/social';
import { T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { ago } from '@/lib/ago';
import { haptic } from '@/lib/haptics';
import { report } from '@/lib/social';
import { useSocial } from '@/lib/social-store';
import { deleteStory, markSeen, type Story, useStories, useStoryPeople } from '@/lib/stories';

/** Full-screen story player. Tap the right side for next, the left side for back, hold to pause. */
export default function StoryViewer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId, me, people, blocked } = useSocial();
  const all = useStories((s) => s.list);
  const row = useStoryPeople();
  // Watching someone from the Today row carries on to the next person, like Instagram.
  const [who] = useState(() => (id === userId || !row.includes(id) ? [id] : row.slice(row.indexOf(id))));
  const [wi, setWi] = useState(0);
  const [i, setI] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pos, setPos] = useState(0);
  const dur = useRef(0);
  const last = useRef(0);

  const owner = who[wi];
  const list: Story[] = all.filter((s) => s.owner === owner && s.at + 864e5 > Date.now() && !blocked.includes(s.owner));
  // Start at the first story you haven't watched.
  useEffect(() => {
    const seen = useStories.getState().seen;
    const first = list.findIndex((s) => !seen.includes(s.id));
    setI(first < 0 ? 0 : first);
  }, [owner]); // eslint-disable-line react-hooks/exhaustive-deps
  const story = i === null ? undefined : list[Math.min(i, list.length - 1)];
  useEffect(() => { if (story) { markSeen(story.id); setPos(0); dur.current = 0; last.current = 0; } }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (i !== null && !list.length) router.back(); }, [list.length, i]);

  const go = (d: number) => {
    if (i === null) return;
    const n = i + d;
    if (n >= 0 && n < list.length) return setI(n);
    if (n < 0) { if (wi > 0) { setWi(wi - 1); setI(null); } else { setI(0); last.current = 0; } return; }
    if (wi < who.length - 1) { setWi(wi + 1); setI(null); return; }
    router.back();
  };
  if (!story) return <View style={{ flex: 1, backgroundColor: '#1d140d' }} />;

  const mine = story.owner === userId;
  const p = mine ? me : people[story.owner];
  const m = story.meta;
  const onTime = (t: number) => {
    // The player loops; going back to the start means this story finished.
    if (dur.current && t + 0.4 < last.current && !held) { last.current = 0; go(1); return; }
    last.current = t;
    if (dur.current) setPos(Math.min(1, t / dur.current));
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#1d140d' }}>
      <RecipeVideo key={story.id} uri={story.video} style={StyleSheet.absoluteFill} autoPlay active={!held && !menu} controls={false}
        speed={m.speed ?? 1} cuts={m.cuts} filter={m.filter as VideoFilter | undefined} music={m.music} mvol={m.mvol} ovol={m.ovol} texts={m.texts}
        onDuration={(d) => { dur.current = d; }} onTime={onTime} />
      <Pressable style={StyleSheet.absoluteFill} onPress={(e) => go(e.nativeEvent.locationX < 130 ? -1 : 1)} delayLongPress={220}
        onLongPress={() => setHeld(true)} onPressOut={() => held && setHeld(false)} accessibilityLabel="Next story" />
      {/* A soft dark fade behind the top so the name and bars show on light videos. */}
      <View pointerEvents="none" style={[s.fade, held && { opacity: 0 }]}>
        {FADE.map((o, k) => <View key={k} style={{ flex: 1, backgroundColor: `rgba(29,20,13,${o})` }} />)}
      </View>
      <SafeAreaView edges={['top']} style={[s.top, held && { opacity: 0 }]} pointerEvents="box-none">
        <View style={s.bars}>
          {list.map((x, j) => (
            <View key={x.id} style={s.bar}><View style={[s.fill, { width: `${(j < (i ?? 0) ? 1 : j === i ? pos : 0) * 100}%` }]} /></View>
          ))}
        </View>
        <View style={s.head}>
          <Avatar p={p ?? {}} size={32} />
          <T style={[s.shadow, { color: '#fff', fontWeight: '700' }]}>{p?.handle ?? p?.name ?? ''}</T>
          <Verified on={p?.verified} size={14} />
          <T style={[s.shadow, { color: 'rgba(255,255,255,0.85)', fontSize: 13 }]}>{ago(story.at)}</T>
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => setMenu(true)} hitSlop={8} style={s.btn} accessibilityRole="button" accessibilityLabel="More"><T style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>⋯</T></Pressable>
          <Pressable onPress={() => router.back()} hitSlop={8} style={s.btn} accessibilityRole="button" accessibilityLabel="Close"><T style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>✕</T></Pressable>
        </View>
      </SafeAreaView>
      {menu && (
        <Sheet title={mine ? 'Your story' : `@${p?.handle ?? ''}`} onClose={() => setMenu(false)}>
          {mine
            ? <Option label="Delete this story" danger onPress={() => { setMenu(false); deleteStory(story.id).then(() => haptic.success()).catch(() => Alert.alert("Couldn't delete it", 'Try again.')); }} />
            : <Option label="Report this story" danger onPress={() => { setMenu(false); report(userId!, 'user', `story:${story.id}`, 'Story', story.owner).catch(() => {}); Alert.alert('Thanks', 'Chompo will take a look.'); }} />}
        </Sheet>
      )}
    </View>
  );
}

const FADE = Array.from({ length: 30 }, (_, k) => (0.5 * (1 - k / 30) ** 2).toFixed(3));

const s = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0, top: 0, height: 150 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 10, paddingTop: 8 },
  bars: { flexDirection: 'row', gap: 4, marginTop: 6 },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: '#fff' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  btn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
});
