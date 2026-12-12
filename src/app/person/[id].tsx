import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { Masonry } from '@/components/recipe-card';
import { confirmBlock, Option, ReportSheet, Sheet } from '@/components/safety';
import { Row, Screen } from '@/components/screen';
import { FollowCounts, refreshSocial, Verified } from '@/components/social';
import { StoryAvatar } from '@/components/stories';
import { Button, T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { highFive } from '@/lib/community';
import { haptic } from '@/lib/haptics';
import { ensureSession, type PublicProfile, profilesByIds, recipesBy, report, setBlocked, setFriend } from '@/lib/social';
import { useSocial } from '@/lib/social-store';
import type { Recipe } from '@/lib/types';
import { errText } from '@/lib/errors';

export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId, friendIds, blocked } = useSocial();
  const [menu, setMenu] = useState<'more' | 'report' | null>(null);
  const [p, setP] = useState<PublicProfile | null>(null);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [busy, setBusy] = useState(false);

  // Opened straight from a link or a notification: load who you are first, so Follow shows up.
  useEffect(() => {
    if (!userId) ensureSession().then((me) => refreshSocial(me)).catch(() => {});
  }, [userId]);
  useEffect(() => {
    Promise.all([profilesByIds([id]), recipesBy([id])])
      .then(([[person], rs]) => {
        if (!person) return;
        const list = rs.map((r) => ({ ...r.recipe, by: person.handle, byId: id }));
        setP(person);
        setRecipes(list);
        // Make this person's recipes openable from the recipe screen.
        const feed = useSocial.getState().feed;
        const extra = list.filter((r) => !feed.some((f) => f.id === r.id));
        if (extra.length) useSocial.getState().set({ feed: [...feed, ...extra] });
      })
      .catch(() => {});
  }, [id]);
  if (!p) return null;

  const friend = friendIds.includes(id);
  const isBlocked = blocked.includes(id);
  const other = !!userId && userId !== id;
  // Follow / unfollow right away on screen, then save. If saving fails, put it back and say so.
  const toggleFollow = async () => {
    if (!userId || busy) return;
    if (!useSocial.getState().me) { Alert.alert('Create your recipe page first', 'Make your recipe page on Account first.'); return; }
    const on = !friend;
    setBusy(true);
    haptic.tap();
    const before = useSocial.getState().friendIds;
    useSocial.getState().set({ friendIds: on ? [...before.filter((x) => x !== id), id] : before.filter((x) => x !== id) });
    try {
      await setFriend(userId, id, on);
      await refreshSocial(userId).catch(() => {});
    } catch (e) {
      useSocial.getState().set({ friendIds: before });
      Alert.alert(on ? "Couldn't follow" : "Couldn't unfollow", errText(e, 'Check your connection and try again.'));
    } finally { setBusy(false); }
  };
  return (
    <Screen bg={Colors.bg} back>
      {/* A full page, like your own Account: picture, name, numbers, bio, then the buttons on their own row. */}
      <View style={{ alignItems: 'center', gap: 4 }}>
        <StoryAvatar id={blocked.includes(id) ? null : id} p={p} size={96} />
        <Row style={{ marginTop: 6, gap: 6, justifyContent: 'center' }}><T variant="h2">{p.name}</T><Verified on={p.verified} size={22} /></Row>
        <T variant="muted">@{p.handle}{p.streak ? ` · ${p.streak} day streak` : ''}</T>
        <FollowCounts id={id} />
        {isBlocked && <T variant="muted" style={{ textAlign: 'center' }}>You blocked @{p.handle}. You won't see their posts, comments or messages.</T>}
        {!!p.bio && <T style={{ textAlign: 'center', maxWidth: 320 }}>{p.bio}</T>}
        {other && (
          <Row style={{ marginTop: 8, flexWrap: 'nowrap', justifyContent: 'center' }}>
            {isBlocked
              ? <Button title="Unblock" onPress={() => setBlocked(userId!, id, false).then(() => refreshSocial(userId!)).catch(() => {})} />
              : <>
                  <Button title={friend ? 'Following' : 'Follow'} kind={friend ? 'secondary' : 'primary'} onPress={toggleFollow} style={{ minWidth: 128 }} />
                  <Button title="🙌 High five" onPress={() => highFive(id, p.streak || undefined).then(() => { haptic.success(); Alert.alert('High five sent', `@${p.handle} will see it in their messages.`); }).catch((e) => Alert.alert('Could not send', errText(e, 'Try again.')))} />
                </>}
            <Pressable onPress={() => setMenu('more')} hitSlop={10} accessibilityRole="button" accessibilityLabel="More" style={{ paddingHorizontal: 6 }}><T style={{ fontSize: 22, color: Colors.ink }}>⋯</T></Pressable>
          </Row>
        )}
      </View>
      {/* Everyone's page shows their recipes (Aviv 2026-12-12). */}
      {!isBlocked && <T variant="h3" style={{ fontSize: 19 }}>{recipes.length ? `Recipes · ${recipes.length}` : 'Recipes'}</T>}
      {menu === 'more' && (
        <Sheet title={`@${p.handle}`} onClose={() => setMenu(null)}>
          <Option label="Report account" onPress={() => setMenu('report')} />
          {isBlocked
            ? <Option label="Unblock" onPress={() => { setBlocked(userId!, id, false).catch(() => {}); setMenu(null); }} />
            : <Option label="Block" danger onPress={() => confirmBlock(id, p.handle, () => { setMenu(null); refreshSocial(userId!).catch(() => {}); })} />}
        </Sheet>
      )}
      {menu === 'report' && <ReportSheet title="Report account" onClose={() => setMenu(null)} onPick={(reason) => { report(userId!, 'user', id, reason, id).catch(() => {}); }} blockId={isBlocked ? undefined : id} blockHandle={p.handle} />}
      {isBlocked ? null : recipes.length ? <Masonry recipes={recipes} />
        : <T variant="muted">{userId === id ? 'Post a recipe with the + button, and it shows up here.' : `@${p.handle} hasn't posted a recipe yet.`}</T>}
    </Screen>
  );
}
