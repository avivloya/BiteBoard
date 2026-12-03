import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { type ReactNode, useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, Share, Switch, View } from 'react-native';

import { LangPicker } from '@/components/lang-picker';
import { Screen } from '@/components/screen';
import { Segmented, T } from '@/components/ui';
import { PRIVACY_URL, SHARE_URL, SUPPORT_EMAIL, TERMS_URL } from '@/constants/app';
import { biometricName, canFaceLock, unlock } from '@/components/face-lock';
import { Colors, Radius, themePref } from '@/constants/theme';
import { useExtras } from '@/lib/extras';
import { setThemePref } from '@/lib/theme-pref';
import { widgetsSupported } from '@/lib/widgets';
import { connectHealth, disconnectHealth, healthName, healthSupported, openHealthSettings, useHealth } from '@/lib/health';
import { type SignedIn, signedIn } from '@/lib/auth';
import { proConfigured, restore, usePro } from '@/lib/pro';
import { pushOn, setPushOn } from '@/lib/push';
import { askPermission, learnedMealTimes, syncReminders } from '@/lib/reminders';
import { deleteAccount, socialConfigured } from '@/lib/social';
import { useSocial } from '@/lib/social-store';
import { dayKey } from '@/lib/dates';
import { aiLeft, useStore } from '@/lib/store';
import type { Reminders } from '@/lib/types';

const REMINDERS: { key: keyof Reminders; title: string; sub: string }[] = [
  { key: 'meals', title: 'Meal reminders', sub: 'Breakfast 8:30, lunch 12:30, dinner 6:30' },
  { key: 'streak', title: 'Streak saver', sub: "8pm, only on days you haven't logged" },
  { key: 'weighIn', title: 'Weekly weigh-in', sub: 'Mondays at 8:00' },
];

// Shows the learned times once Chompo knows when you usually eat.
const mealSub = () => {
  const t = learnedMealTimes();
  const fmt = (m: (typeof t)[number]) => `${m.hour}:${String(m.minute).padStart(2, '0')}`;
  return `Breakfast ${fmt(t[0])}, lunch ${fmt(t[1])}, dinner ${fmt(t[2])}${t.some((m) => m.learned) ? ' · learned from when you eat' : ''}`;
};

const soon = (what: string) => Alert.alert(`${what} is coming soon`, 'This will be added before Chompo is in the App Store.');
const openUrl = (url: string, what: string) => (url ? WebBrowser.openBrowserAsync(url) : soon(what));

/** Everything an account needs, grouped like a phone's own Settings. */
export default function Settings() {
  const profile = useStore((s) => s.profile);
  const reminders = useStore((s) => s.reminders);
  const { setReminders, setUnits, resetAll } = useStore();
  const isPro = usePro((s) => s.isPro);
  const { userId, me, blocked } = useSocial();
  const [push, setPush] = useState(true);
  useEffect(() => { pushOn().then(setPush); }, []);
  const { faceLock, liveActivity, set: setExtras } = useExtras();
  const [lockName, setLockName] = useState<string | null>(null);
  useEffect(() => { canFaceLock().then(async (ok) => setLockName(ok ? await biometricName() : null)).catch(() => {}); }, []);
  const health = useHealth();
  const [signin, setSignin] = useState<SignedIn | null>(null);
  useEffect(() => { signedIn().then(setSignin).catch(() => {}); }, [userId]);

  const toggle = async (key: keyof Reminders, on: boolean) => {
    if (on && !(await askPermission())) {
      return Alert.alert('Notifications are off', 'Turn on notifications for Chompo in your phone settings to get reminders.');
    }
    setReminders({ ...reminders, [key]: on });
    await syncReminders();
  };

  const toggleHealth = async (on: boolean) => {
    if (!on) return disconnectHealth();
    const r = await connectHealth().catch(() => 'unavailable' as const);
    if (r === 'needs-app') {
      Alert.alert('Get Health Connect', 'Your phone needs the free Health Connect app from Google first.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Get it', onPress: () => openHealthSettings() },
      ]);
    } else if (r === 'denied') {
      Alert.alert(`${healthName} is off`, `Allow Chompo in ${healthName} to sync your steps, meals and weight.`);
    } else if (r === 'unavailable') {
      Alert.alert(`${healthName} isn't available`, 'This phone or this version of Chompo can’t connect to it.');
    }
  };
  const healthToday = health.on && health.today && health.today.day === dayKey()
    ? `Today: ${health.today.steps.toLocaleString()} steps · ${health.today.activeKcal} kcal burned`
    : 'Sync steps, calories burned, meals and weight';

  const exportData = () => {
    const { profile: p, targets, boards, mine, days, weights } = useStore.getState();
    Share.share({ title: 'My Chompo data', message: JSON.stringify({ profile: p, targets, boards, recipes: mine, foodLog: days, weights }, null, 2) });
  };

  const clearPhone = () => Alert.alert('Clear everything on this phone?', 'Your food log, weight, boards and recipes on this phone are erased. Posts on your recipe page stay up.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Clear', style: 'destructive', onPress: () => { resetAll(); router.replace('/onboarding'); } },
  ]);

  const removeAccount = () => Alert.alert('Delete your account?', 'This removes your recipe page, posts, videos, followers and everything on this phone. It cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete account', style: 'destructive', onPress: async () => {
      try {
        if (userId) await deleteAccount(userId);
        useSocial.getState().set({ userId: null, me: null, friendIds: [], people: {}, feed: [], forYou: [] });
        resetAll();
        router.replace('/onboarding');
      } catch (e) {
        Alert.alert('Could not delete your account', e instanceof Error ? e.message : 'Check your connection and try again.');
      }
    } },
  ]);

  const version = Constants.expoConfig?.version ?? '';

  return (
    <Screen edges={[]} bg={Colors.surface} style={{ gap: 22 }}>
      <T variant="h2">Settings</T>

      <Section title="Account">
        {socialConfigured && <Item title={signin?.provider ? `Signed in with ${signin.provider === 'apple' ? 'Apple' : 'Google'}` : 'Save your account'} sub={signin?.provider ? signin.email ?? 'Sign out' : 'Sign in with Apple or Google so you never lose it'} onPress={() => router.push('/sign-in')} />}
        <Item title="Edit profile" sub={me ? 'Picture, name, handle and bio' : 'Name and bio'} onPress={() => router.push('/edit-profile')} />
        <Item title="Personal info and goals" sub={profile ? `${profile.name}${profile.email ? ` · ${profile.email}` : ''}` : undefined} onPress={() => router.push({ pathname: '/onboarding', params: { edit: '1' } })} />
        <Item title="Weight" sub="Log and see your trend" onPress={() => router.push('/weight')} />
        <View style={{ padding: 14, gap: 8 }}>
          <T style={{ fontWeight: '600' }}>Language</T>
          <LangPicker />
        </View>
        <View style={{ padding: 14, gap: 8 }}>
          <T style={{ fontWeight: '600' }}>Units</T>
          <Segmented value={profile?.units ?? 'metric'} onChange={setUnits} options={[{ value: 'metric', label: 'kg, cm' }, { value: 'imperial', label: 'lb, ft' }]} />
        </View>
      </Section>

      <Section title="Look and feel">
        <View style={{ padding: 14, gap: 8 }}>
          <T style={{ fontWeight: '600' }}>Appearance</T>
          <Segmented value={themePref} onChange={(v) => v !== themePref && setThemePref(v)}
            options={[{ value: 'auto', label: 'Auto' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
          <T variant="muted" style={{ fontSize: 12 }}>Chompo restarts to change its colors.</T>
        </View>
      </Section>

      <Section title="Privacy lock">
        {lockName ? (
          <Item title={`Lock with ${lockName}`} sub="Ask when Chompo opens"
            right={<Switch value={faceLock} onValueChange={async (v) => { if (await unlock().catch(() => false)) setExtras({ faceLock: v }); }} trackColor={{ true: Colors.accent, false: Colors.line }} />} />
        ) : <Item title="App lock" sub="Set up Face ID, Touch ID or a fingerprint on your phone to use this" />}
      </Section>

      <Section title="Health">
        {healthSupported() ? (
          <>
            <Item title={healthName} sub={healthToday}
              right={<Switch value={health.on} onValueChange={toggleHealth} trackColor={{ true: Colors.accent, false: Colors.line }} />} />
            {health.on && <Item title={`Choose what Chompo can see`} sub={`Open ${healthName}`} onPress={() => openHealthSettings()} />}
          </>
        ) : (
          <Item title={Platform.OS === 'web' ? 'Apple Health and Health Connect' : healthName}
            sub={Platform.OS === 'web' ? 'Open Chompo on your phone to connect' : 'Works in the App Store and Google Play version of Chompo'} />
        )}
      </Section>

      <Section title="Widgets and shortcuts">
        {widgetsSupported() && <Item title="Lock Screen and Dynamic Island" sub="Show calories left live while you track today"
          right={<Switch value={liveActivity} onValueChange={(v) => setExtras({ liveActivity: v })} trackColor={{ true: Colors.accent, false: Colors.line }} />} />}
        <Item title="Home Screen widgets" sub={Platform.OS === 'ios' ? 'Touch and hold your Home Screen, tap Edit, then Add Widget and pick Chompo' : 'Coming to Android soon'} />
        <Item title={Platform.OS === 'ios' ? 'Siri shortcuts' : 'Assistant shortcuts'} sub="Log a meal or check calories by voice" onPress={() => router.push('/shortcuts')} />
      </Section>

      <Section title="Subscription">
        <Item title={isPro ? 'Chompo Pro' : 'Free plan'} sub={isPro ? 'Unlimited photo scans and AI recipes' : `${aiLeft('scans')} photo scans and ${aiLeft('recipes')} AI recipes left this week`}
          onPress={isPro ? undefined : () => router.push('/pro')} action={isPro ? undefined : 'Upgrade'} />
        {proConfigured && <Item title="Restore purchases" onPress={async () => {
          const ok = await restore().catch(() => false);
          Alert.alert(ok ? 'Pro restored' : 'Nothing to restore', ok ? 'Welcome back to Chompo Pro.' : 'We couldn’t find a Pro subscription on this account.');
        }} />}
      </Section>

      <Section title="Verification">
        <Item title="Verification rules" sub={me?.verified ? 'Your account is verified' : 'Who can get the badge and how'} onPress={() => router.push('/verification')} />
      </Section>

      <Section title="Notifications">
        <Item title="Likes, comments and follows" sub="Also replies and messages"
          right={<Switch value={push} onValueChange={(v) => { setPush(v); setPushOn(userId, v); }} trackColor={{ true: Colors.accent, false: Colors.line }} />} />
        {REMINDERS.map((it) => (
          <Item key={it.key} title={it.title} sub={it.key === 'meals' ? mealSub() : it.sub}
            right={<Switch value={reminders[it.key]} onValueChange={(v) => toggle(it.key, v)} trackColor={{ true: Colors.accent, false: Colors.line }} />} />
        ))}
      </Section>

      <Section title="Safety">
        <Item title="Blocked accounts" sub={blocked.length ? `${blocked.length} blocked` : 'No one'} onPress={() => router.push('/blocked')} />
      </Section>

      <Section title="Privacy">
        <View style={{ padding: 14 }}>
          <T variant="muted">Your recipe page, posts, videos and who you follow are public. Your weight, food log and goals stay private on this phone{health.on ? `, and in ${healthName} because you connected it` : ''}.</T>
        </View>
        <Item title="Privacy policy" onPress={() => openUrl(PRIVACY_URL, 'The privacy policy')} />
        <Item title="Terms of use" onPress={() => openUrl(TERMS_URL, 'The terms of use')} />
      </Section>

      <Section title="Help">
        <Item title="Contact support" onPress={() => (SUPPORT_EMAIL ? Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=Chompo help`) : soon('Support email'))} />
        <Item title="Share Chompo" onPress={() => Share.share({ message: `I'm using Chompo to cook healthy and track calories.${SHARE_URL ? ` ${SHARE_URL}` : ''}` })} />
      </Section>

      <Section title="Your data">
        <Item title="Export my data" sub="Your food log, weight, recipes and boards" onPress={exportData} />
        <Item title="Clear data on this phone" onPress={clearPhone} danger />
        <Item title="Delete account" onPress={removeAccount} danger />
      </Section>

      <T variant="muted" style={{ textAlign: 'center', fontSize: 12 }}>Chompo {version}</T>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <T variant="label" style={{ marginLeft: 4 }}>{title}</T>
      <View style={{ backgroundColor: Colors.bg, borderRadius: Radius.lg, overflow: 'hidden' }}>{children}</View>
    </View>
  );
}

function Item({ title, sub, onPress, right, action, danger }: { title: string; sub?: string; onPress?: () => void; right?: ReactNode; action?: string; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: Colors.divider, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: '600', color: danger ? Colors.warn : Colors.ink }}>{title}</T>
        {!!sub && <T variant="muted" style={{ fontSize: 13 }} numberOfLines={2}>{sub}</T>}
      </View>
      {right ?? (onPress && <T variant="muted" style={{ fontWeight: action ? '700' : '400', color: action ? Colors.accent : Colors.muted }}>{action ?? '›'}</T>)}
    </Pressable>
  );
}
