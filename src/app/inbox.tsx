import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Screen } from '@/components/screen';
import { BiteyAvatar } from '@/components/bitey-avatar';
import { Avatar } from '@/components/social';
import { T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { conversations, followsSince, type Message, onMessages, type PublicProfile, profilesByIds, socialConfigured } from '@/lib/social';
import { ago } from '@/lib/ago';
import { useSocial } from '@/lib/social-store';


/** A chat row. People you follow get a row right away, before anyone has sent a message (last is null). */
type Convo = { other: string; last: Message | null; unread: number; at: string };

const BiteyRow = () => (
  <Pressable onPress={() => router.push('/bitey')} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.45)' }}>
    <BiteyAvatar size={48} />
    <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>Bitey</T><T variant="muted" numberOfLines={1}>Your Chompo helper. Ask me anything about the app.</T></View>
  </Pressable>
);

/** Your messages: one row per person, newest first. People you follow show up as soon as you follow them. */
export default function Inbox() {
  const { userId, people } = useSocial();
  const [list, setList] = useState<Convo[] | null>(null);
  const [who, setWho] = useState<Record<string, PublicProfile>>({});

  const load = useCallback(async () => {
    if (!userId) return;
    const [cs, fs] = await Promise.all([conversations(userId), followsSince(userId).catch(() => [])]);
    const blocked = new Set(useSocial.getState().blocked);
    const rows: Convo[] = cs.map((c) => ({ ...c, at: c.last.created_at }));
    for (const f of fs) if (!blocked.has(f.id) && !rows.some((c) => c.other === f.id)) rows.push({ other: f.id, last: null, unread: 0, at: f.at });
    rows.sort((a, b) => b.at.localeCompare(a.at));
    const missing = rows.map((c) => c.other).filter((id) => !people[id]);
    const found = missing.length ? await profilesByIds(missing) : [];
    setWho((w) => ({ ...w, ...Object.fromEntries(found.map((p) => [p.id, p])) }));
    setList(rows);
    useSocial.getState().set({ unread: cs.reduce((n, c) => n + c.unread, 0) });
  }, [userId, people]);
  useFocusEffect(useCallback(() => { load().catch(() => setList([])); }, [load]));
  useEffect(() => (userId ? onMessages(userId, () => { load().catch(() => {}); }) : undefined), [userId, load]);

  if (!socialConfigured || !userId) {
    return (
      <Screen>
        <T variant="h2">Inbox</T>
        <BiteyRow />
        <T variant="muted">Make your recipe page on Account first, then you can message people you follow.</T>
      </Screen>
    );
  }
  const person = (id: string) => people[id] ?? who[id];
  return (
    <Screen>
      <T variant="h2">Inbox</T>
      <BiteyRow />
      {!list ? <ActivityIndicator color={Colors.accent} /> : list.length ? (
        <View style={{ gap: 4 }}>
          {list.filter((c) => person(c.other)).map((c) => (
            <Pressable key={c.other} onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.other } })} accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <Avatar p={person(c.other)!} size={48} />
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: c.unread ? '800' : '600' }}>{person(c.other)!.name || person(c.other)!.handle}</T>
                {c.last
                  ? <T variant="muted" numberOfLines={1}>{c.last.sender === userId ? 'You: ' : ''}{c.last.body || 'Shared a post'} · {ago(c.last.created_at)}</T>
                  : <T variant="muted" numberOfLines={1}>Say hi 👋 · Following</T>}
              </View>
              {c.unread > 0 && <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#E0533F', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}><T style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{c.unread}</T></View>}
            </Pressable>
          ))}
        </View>
      ) : <T variant="muted">No messages yet. Follow people and they show up here, so you can message them.</T>}
    </Screen>
  );
}
