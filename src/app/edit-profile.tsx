import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Avatar, refreshSocial } from '@/components/social';
import { Button, Field, T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { pickRecipePhoto } from '@/lib/photos';
import { handleProblem, nameChangeLimits, saveProfile, setProfilePhoto, typedHandle } from '@/lib/social';
import { useSocial } from '@/lib/social-store';
import { useStore } from '@/lib/store';
import { useHandleCheck } from '@/lib/use-handle-check';

const DAY = 86400000;
const when = (d: Date) => d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
/** The date a change is allowed again, or null if it's allowed now. */
const nextAfter = (at: number | undefined, days: number) => (at && at + days * DAY > Date.now() ? new Date(at + days * DAY) : null);

/** Change your picture, name, handle and bio. Name: once every 5 days. Username: once every 30 days. */
export default function EditProfile() {
  const { userId, me } = useSocial();
  const profile = useStore((s) => s.profile);
  const setAbout = useStore((s) => s.setAbout);
  const oldName = me?.name ?? profile?.name ?? '';
  const oldHandle = me?.handle ?? profile?.handle ?? '';
  const [name, setName] = useState(oldName);
  const [handle, setHandle] = useState(oldHandle);
  const [bio, setBio] = useState(me?.bio ?? profile?.bio ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const check = useHandleCheck(handle, userId, oldHandle);

  // With a recipe page the database keeps the dates; without one they're kept on this phone.
  const [limits, setLimits] = useState({ nameNext: nextAfter(profile?.nameChangedAt, 5), handleNext: nextAfter(profile?.handleChangedAt, 30) });
  useEffect(() => {
    if (userId && me) nameChangeLimits(userId).then(setLimits).catch(() => {});
  }, [userId, me?.id]);
  const nameLocked = !!limits.nameNext && name.trim() !== oldName;
  const handleLocked = !!limits.handleNext && handle !== oldHandle;

  const changePhoto = async () => {
    // Before there's a recipe page, the picture is kept on this phone.
    if (!userId || !me) {
      const local = await pickRecipePhoto({ aspect: [1, 1] });
      if (local) setAbout({ name: profile?.name ?? '', bio: profile?.bio ?? '', photo: local });
      return;
    }
    const uri = await pickRecipePhoto({ aspect: [1, 1], keep: false });
    if (!uri) return;
    try {
      await setProfilePhoto(userId, uri);
      await refreshSocial(userId);
    } catch (e) {
      Alert.alert('Could not update your picture', e instanceof Error ? e.message : 'Try again.');
    }
  };

  const save = async () => {
    if (handleLocked) return setError(`You can change your username once every 30 days. Next change: ${when(limits.handleNext!)}.`);
    if (nameLocked) return setError(`You can change your name once every 5 days. Next change: ${when(limits.nameNext!)}.`);
    setBusy(true); setError('');
    const bad = handle === oldHandle ? '' : await handleProblem(handle, userId).catch(() => '');
    if (bad) { setBusy(false); return setError(bad); }
    const newName = name.trim() || profile?.name || '';
    // The username picked at sign-up doesn't count, so the first change is free (same as the database).
    const stamp = (changed: boolean, had: boolean | undefined) => (changed && had ? Date.now() : undefined);
    setAbout({
      name: newName, bio: bio.trim(), handle,
      nameChangedAt: stamp(newName !== oldName, !!oldName) ?? profile?.nameChangedAt,
      handleChangedAt: stamp(handle !== oldHandle, !!oldHandle) ?? profile?.handleChangedAt,
    });
    if (!userId || !me) return router.back();
    try {
      await saveProfile(userId, { handle, name: name.trim() || handle, bio: bio.trim(), streak: me.streak, photo: me.photo });
      await refreshSocial(userId);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    }
    setBusy(false);
  };

  const note = { fontSize: 12, marginTop: -8 } as const;
  return (
    <Screen edges={[]} bg={Colors.surface}>
      <T variant="h2">Edit profile</T>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Pressable onPress={changePhoto} accessibilityRole="button" accessibilityLabel="Change profile picture"><Avatar p={me ?? { name, photo: profile?.photo }} size={96} /></Pressable>
        <Pressable onPress={changePhoto} hitSlop={8}><T style={{ fontWeight: '700' }}>Change picture</T></Pressable>
      </View>
      <Field label="Name" value={name} onChangeText={setName} editable={!limits.nameNext} />
      <T variant="muted" style={note}>
        {limits.nameNext ? `You can change your name again on ${when(limits.nameNext)}.` : 'You can change your name once every 5 days.'}
      </T>
      <Field label="Username" value={handle} onChangeText={(h) => setHandle(typedHandle(h))} autoCapitalize="none" autoCorrect={false} placeholder="john.doe" editable={!limits.handleNext} />
      <T variant="muted" style={[note, check && { color: check.tone === 'bad' ? Colors.warn : check.tone === 'ok' ? Colors.accent : Colors.muted, fontWeight: check.tone === 'wait' ? '400' : '600' }]}>
        {limits.handleNext
          ? `You can change your username again on ${when(limits.handleNext)}.`
          : check?.text ?? 'Lowercase letters, numbers, dots or underscores. You can change it once every 30 days.'}
      </T>
      <Field label="Bio" value={bio} onChangeText={setBio} maxLength={120} multiline placeholder="Cooking my way to my goal weight" />
      <T variant="muted" style={{ fontSize: 12, textAlign: 'right' }}>{bio.length}/120</T>
      {!!error && <T style={{ color: Colors.warn }}>{error}</T>}
      <Button title={busy ? 'Saving…' : 'Save'} kind="primary" disabled={busy || check?.tone === 'bad'} onPress={save} />
    </Screen>
  );
}
