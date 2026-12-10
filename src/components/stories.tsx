import { router } from 'expo-router';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { Press } from '@/components/press';
import { Avatar } from '@/components/social';
import { T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import type { PublicProfile } from '@/lib/social';
import { useSocial } from '@/lib/social-store';
import { useStore } from '@/lib/store';
import { errText } from '@/lib/errors';
import { haptic } from '@/lib/haptics';
import { addToStory, useStoryPeople, useStoryState } from '@/lib/stories';

type P = { name?: string; handle?: string; photo?: string | null };

/** A profile picture with a brown ring when the person has a story (grey once you've watched it all). */
export function StoryAvatar({ id, p, size = 44, onPress }: { id?: string | null; p: P; size?: number; onPress?: () => void }) {
  const state = useStoryState(id);
  const pad = Math.max(3, Math.round(size * 0.05));
  const pic = <Avatar p={p} size={size} />;
  if (!state) return onPress ? <Press onPress={onPress} accessibilityRole="button">{pic}</Press> : pic;
  return (
    <Press onPress={onPress ?? (() => router.push({ pathname: '/story/[id]', params: { id: id! } }))} accessibilityRole="button" accessibilityLabel={`See ${p.handle ? '@' + p.handle : p.name}'s story`}
      style={{ padding: pad, borderRadius: 999, borderWidth: pad, borderColor: state === 'new' ? Colors.accent : Colors.line }}>
      {pic}
    </Press>
  );
}

/** Circles at the top of Today: always your own (tap to add a story), then people you follow who have one. */
export function StoriesRow({ onAdd }: { onAdd: () => void }) {
  const ids = useStoryPeople();
  const { userId, me, people } = useSocial();
  const mine = useStoryState(userId);
  const profile = useStore((st) => st.profile);
  const mePic = me ?? { name: profile?.name, photo: profile?.photo };
  const bubble = (key: string, label: string, child: React.ReactNode) => (
    <View key={key} style={s.bub}>{child}<T numberOfLines={1} style={s.label}>{label}</T></View>
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 2 }} style={{ marginHorizontal: -16 }}>
      <View style={{ width: 2 }} />
      {bubble('me', 'Your story', mine
        ? <StoryAvatar id={userId} p={mePic} size={58} />
        : (
          <Press onPress={onAdd} accessibilityRole="button" accessibilityLabel="Add to your story" style={{ padding: 6 }}>
            <Avatar p={mePic} size={58} />
            <View style={s.plus}><T style={{ color: Colors.accentInk, fontWeight: '800', fontSize: 16, lineHeight: 18 }}>+</T></View>
          </Press>
        ))}
      {ids.map((id) => {
        const p: PublicProfile | undefined = people[id];
        return bubble(id, p?.handle ?? '', <StoryAvatar id={id} p={p ?? {}} size={58} />);
      })}
      <View style={{ width: 2 }} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  bub: { alignItems: 'center', width: 76, gap: 4 },
  label: { fontSize: 12, fontWeight: '600', color: Colors.ink, maxWidth: 76 },
  plus: { position: 'absolute', right: 2, bottom: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Colors.bg },
});

/** Films a story with Chompo's camera and shares it. Shows a message if something goes wrong. */
export function useAddStory() {
  const userId = useSocial((st) => st.userId);
  const me = useSocial((st) => st.me);
  return async () => {
    if (!userId || !me) { Alert.alert('Make your profile first', 'Stories show on your profile, so set up your name and username on Account first.'); return; }
    try { if (await addToStory(userId)) haptic.success(); }
    catch (e) { Alert.alert("Couldn't share your story", /allowed on Chompo/.test(String((e as Error)?.message)) ? (e as Error).message : errText(e, 'Check your connection and try again.')); }
  };
}
