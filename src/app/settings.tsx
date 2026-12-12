import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { type ReactNode, useEffect, useState } from 'react';
import { Alert, Linking, Platform, Share, Switch, View } from 'react-native';

import { biometricName, canFaceLock, unlock } from '@/components/face-lock';
import { LangPicker } from '@/components/lang-picker';
import { Screen } from '@/components/screen';
import { type IconName, SettingsIcon, TINTS } from '@/components/settings-icon';
import { Avatar, refreshSocial, Verified } from '@/components/social';
import { replayTour } from '@/components/tour';
import { Segmented, T } from '@/components/ui';
import { DELETE_URL, INSTAGRAM_URL, isImperial, LEGAL_URL, PRIVACY_URL, REFUND_URL, SHARE_URL, SUPPORT_EMAIL, TERMS_URL, TIKTOK_URL } from '@/constants/app';
import { Colors, Radius, themePref } from '@/constants/theme';
import { type SignedIn, signedIn, signOut } from '@/lib/auth';
import { ensureAiConsent, revokeAiConsent } from '@/lib/ai';
import { dayKey } from '@/lib/dates';
import { useExtras } from '@/lib/extras';
import { connectHealth, disconnectHealth, healthName, healthSupported, openHealthSettings, useHealth } from '@/lib/health';
import { kgToLb } from '@/lib/plan';
import { freeProText, proConfigured, restore, usePro } from '@/lib/pro';
import { pushOn, setPushOn } from '@/lib/push';
import { askPermission, learnedMealTimes, syncReminders } from '@/lib/reminders';
import { deleteAccount, socialConfigured } from '@/lib/social';
import { useSocial } from '@/lib/social-store';
import { aiLeft, useStore } from '@/lib/store';
import type { Reminders } from '@/lib/types';
import { setThemePref } from '@/lib/theme-pref';
import { liveActivitySupported } from '@/lib/widgets';
import { Press } from '@/components/press';
import { useShallow } from 'zustand/react/shallow';
import { errText } from '@/lib/errors';

const REMINDERS: { key: keyof Reminders; title: string; sub: string; icon: IconName }[] = [
  { key: 'meals', title: 'Meal reminders', sub: 'Breakfast 8:30, lunch 12:30, dinner 6:30', icon: 'clock' },
  { key: 'streak', title: 'Streak saver', sub: "8pm, only on days you haven't logged", icon: 'flame' },
  { key: 'weighIn', title: 'Weekly weigh-in', sub: 'Mondays at 8:00', icon: 'calendar' },
];

// Shows the learned times once Chompo knows when you usually eat.
const mealSub = () => {
  const t = learnedMealTimes();
  const fmt = (m: (typeof t)[number]) => `${m.hour}:${String(m.minute).padStart(2, '0')}`;
  return `Breakfast ${fmt(t[0])}, lunch ${fmt(t[1])}, dinner ${fmt(t[2])}${t.some((m) => m.learned) ? ' · learned from when you eat' : ''}`;
};

const soon = (what: string) => Alert.alert(`${what} is coming soon`, 'This will be added before Chompo is in the App Store.');
const openUrl = (url: string, what: string) => (url ? WebBrowser.openBrowserAsync(url) : soon(what));
/** Opens TikTok / Instagram in their own app when installed (https links hand off to the app), else the browser. */
const openSocial = (url: string) => Linking.openURL(url).catch(() => WebBrowser.openBrowserAsync(url));
const SUBSCRIPTIONS_URL = Platform.OS === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions';

const ftIn = (cm: number) => { const inches = Math.round(cm / 2.54); return `${Math.floor(inches / 12)}′ ${inches % 12}″`; };

/** Everything an account needs, grouped like a phone's own Settings. */
export default function Settings() {
  const profile = useStore((s) => s.profile);
  const targets = useStore((s) => s.targets);
  const reminders = useStore((s) => s.reminders);
  const { setReminders, setUnits, resetAll } = useStore(useShallow((s) => ({ setReminders: s.setReminders, setUnits: s.setUnits, resetAll: s.resetAll })));
  const isPro = usePro((s) => s.isPro);
  const freePro = usePro((s) => s.free);
  const { userId, me, blocked } = useSocial();
  const [push, setPush] = useState(true);
  useEffect(() => { pushOn().then(setPush); }, []);
  const { faceLock, liveActivity, set: setExtras } = useExtras();
  const [lockName, setLockName] = useState<string | null>(null);
  useEffect(() => { canFaceLock().then(async (ok) => setLockName(ok ? await biometricName() : null)).catch(() => {}); }, []);
  const health = useHealth();
  const [signin, setSignin] = useState<SignedIn | null>(null);
  useEffect(() => { signedIn().then(setSignin).catch(() => {}); }, [userId]);

  const imp = isImperial(profile);
  const kg = (v?: number) => (v ? (imp ? `${Math.round(kgToLb(v))} lb` : `${Math.round(v * 10) / 10} kg`) : '');
  const provider = signin?.provider ? (signin.provider === 'apple' ? 'Apple' : 'Google') : '';
  const editInfo = () => router.push({ pathname: '/onboarding', params: { edit: '1' } });

  const toggle = async (key: keyof Reminders, on: boolean) => {
    if (on && !(await askPermission())) {
      return Alert.alert('Notifications are off', 'Turn on notifications for Chompo in your phone settings to get reminders.', [
        { text: 'Not now', style: 'cancel' }, { text: 'Open Settings', onPress: () => Linking.openSettings() },
      ]);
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
    const { profile: p, targets: t, boards, mine, days, weights } = useStore.getState();
    Share.share({ title: 'My Chompo data', message: JSON.stringify({ profile: p, targets: t, boards, recipes: mine, foodLog: days, weights }, null, 2) });
  };

  const clearPhone = () => Alert.alert('Clear everything on this phone?', 'Your food log, weight, boards and recipes on this phone are erased. Posts on your recipe page stay up.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Clear', style: 'destructive', onPress: () => { resetAll(); router.replace('/onboarding'); } },
  ]);

  const logOut = () => Alert.alert('Sign out?', `Your food log stays on this phone. Sign in with ${provider || 'your account'} again to get back to your posts and followers.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Sign out', style: 'destructive', onPress: async () => {
      try { const id = await signOut(); await refreshSocial(id); setSignin(await signedIn()); } catch (e) { Alert.alert('Could not sign out', errText(e, 'Try again.')); }
    } },
  ]);

  const removeAccount = () => Alert.alert('Delete your account?', 'This permanently deletes your account, recipe page, recipes, stories, comments, messages, food log and weigh-ins from Chompo and this phone. It cannot be undone. A Pro subscription is not cancelled by this: cancel it in your App Store or Google Play settings.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete account', style: 'destructive', onPress: async () => {
      try {
        if (userId) await deleteAccount(userId);
        useSocial.getState().set({ userId: null, me: null, friendIds: [], people: {}, feed: [], recipePosts: [] });
        resetAll();
        router.replace('/onboarding');
      } catch (e) {
        Alert.alert('Could not delete your account', errText(e, 'Check your connection and try again.'));
      }
    } },
  ]);

  const version = Constants.expoConfig?.version ?? '1.0.0';
  const build = Platform.OS === 'ios' ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode;
  const versionText = `${version}${build ? ` (${build})` : ''}`;

  const mailSupport = (subject: string, body = '') => (SUPPORT_EMAIL
    ? Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`).catch(() => Alert.alert('No email app', `Write to us at ${SUPPORT_EMAIL}`))
    : soon('Support email'));
  const deviceInfo = `Chompo ${versionText} · ${Device.modelName ?? Platform.OS} · ${Device.osName ?? Platform.OS} ${Device.osVersion ?? Platform.Version}${userId ? ` · ${userId.slice(0, 8)}` : ''}`;
  const contactSupport = () => mailSupport('Chompo support', `How can we help?\n\n\n---\n${deviceInfo}`);
  const reportProblem = () => mailSupport('Problem in Chompo', `What happened?\n\n\nWhat did you expect?\n\n\n---\n${deviceInfo}`);

  const sw = (value: boolean, onChange: (v: boolean) => void) => (
    <Switch value={value} onValueChange={onChange} trackColor={{ true: Colors.accent, false: Colors.line }} thumbColor={Platform.OS === 'android' ? Colors.surface : undefined} />
  );
  const name = me?.name || profile?.name || 'Your profile';

  return (
    <Screen edges={[]} bg={Colors.surface} style={{ gap: 24 }}>
      <T variant="h2">Settings</T>

      {/* Profile card */}
      <Press scale={0.98} onPress={() => router.push('/edit-profile')} accessibilityRole="button" accessibilityLabel="Edit profile"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, backgroundColor: Colors.bg, borderRadius: Radius.lg, opacity: pressed ? 0.8 : 1 })}>
        <Avatar p={me ?? { name, photo: profile?.photo }} size={60} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <T style={{ fontWeight: '800', fontSize: 19 }} numberOfLines={1}>{name}</T>
            {me?.verified && <Verified on size={16} />}
          </View>
          <T variant="muted" numberOfLines={1}>{[me?.handle || profile?.handle ? `@${me?.handle || profile?.handle}` : '', isPro ? 'Chompo Pro' : 'Free plan'].filter(Boolean).join(' · ')}</T>
          <T style={{ color: Colors.accent, fontWeight: '700', fontSize: 13, marginTop: 2 }}>Edit profile</T>
        </View>
        <Chevron />
      </Press>

      {/* Aviv 2026-12-10: buying Pro is right at the top of Settings. Price and renewal terms are on the Pro page. */}
      {!isPro && (
        <Press scale={0.98} onPress={() => router.push('/pro')} accessibilityRole="button" accessibilityLabel="Get Chompo Pro"
          style={({ pressed }) => ({ backgroundColor: Colors.accent, borderRadius: Radius.lg, padding: 18, gap: 4, opacity: pressed ? 0.85 : 1 })}>
          <T style={{ color: Colors.accentInk, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, opacity: 0.85 }}>CHOMPO PRO</T>
          <T style={{ color: Colors.accentInk, fontSize: 20, fontWeight: '800' }}>Get Chompo Pro</T>
          <T style={{ color: Colors.accentInk, fontSize: 13, opacity: 0.9 }}>Unlimited photo scans and AI recipes, Bitey and every logging tool. See plans and prices ›</T>
        </Press>
      )}

      <Section title="Subscription">
        <Item icon="star" tint={TINTS.caramel} title={isPro ? 'Chompo Pro' : 'Free plan'} sub={freePro ? `${freeProText(freePro).body} Nothing is charged when it ends.` : isPro ? 'Unlimited scans, AI recipes, Bitey and every logging tool' : `${aiLeft('scans')} photo scans and ${aiLeft('recipes')} AI recipes left this week`}
          onPress={() => router.push('/pro')} action={isPro ? undefined : 'Upgrade'} />
        {isPro && !freePro && <Item icon="card" tint={TINTS.slate} title="Manage subscription" sub={Platform.OS === 'ios' ? 'Change or cancel in the App Store' : 'Change or cancel in Google Play'} onPress={() => Linking.openURL(SUBSCRIPTIONS_URL)} />}
        {proConfigured && <Item icon="restore" tint={TINTS.olive} title="Restore purchases" onPress={async () => {
          const ok = await restore().catch(() => false);
          Alert.alert(ok ? 'Pro restored' : 'Nothing to restore', ok ? 'Welcome back to Chompo Pro.' : 'We couldn’t find a Pro subscription on this account.');
        }} />}
      </Section>

      <Section title="Account">
        {socialConfigured && <Item icon="login" tint={TINTS.brown} title={provider ? 'Sign-in' : 'Save your account'} value={provider || undefined}
          sub={provider ? undefined : 'Sign in with Apple or Google so you never lose it'} onPress={() => router.push('/sign-in')} />}
        <Item icon="mail" tint={TINTS.slate} title="Email" value={signin?.email || profile?.email || 'Add'} onPress={editInfo} />
        <Item icon="user" tint={TINTS.caramel} title="Personal info" sub="Name, age, sex and activity" onPress={editInfo} />
        {!!provider && <Item icon="logout" tint={TINTS.rose} title="Sign out" onPress={logOut} last />}
      </Section>

      <Section title="Goals and body">
        <Item icon="flame" tint={TINTS.terracotta} title="Daily calories" value={`${targets.kcal.toLocaleString()} kcal`} onPress={() => router.push('/goals')} />
        <Item icon="pie" tint={TINTS.caramel} title="Macros" value={`${targets.p}P · ${targets.c}C · ${targets.f}F`} onPress={() => router.push('/goals')} />
        <Item icon="scale" tint={TINTS.brown} title="Current weight" value={kg(profile?.weightKg)} onPress={() => router.push('/weight')} />
        <Item icon="flag" tint={TINTS.olive} title="Goal weight" value={kg(profile?.goalKg)} onPress={editInfo} />
        <Item icon="ruler" tint={TINTS.slate} title="Height" value={profile?.heightCm ? (imp ? ftIn(profile.heightCm) : `${Math.round(profile.heightCm)} cm`) : ''} onPress={editInfo} />
        <Item icon="globe" tint={TINTS.plum} title="Units" last
          right={<View style={{ width: 150 }}><Segmented value={imp ? 'imperial' : 'metric'} onChange={setUnits} options={[{ value: 'imperial', label: 'lb, ft' }, { value: 'metric', label: 'kg, cm' }]} /></View>} />
      </Section>

      <Section title="Connected apps" footer="Chompo only reads what you allow, and never sells your health data.">
        {healthSupported() ? (
          <>
            <Item icon="heart" tint={TINTS.red} title={healthName} sub={healthToday} last={!health.on} right={sw(health.on, toggleHealth)} />
            {health.on && <Item icon="eye" tint={TINTS.slate} title="Choose what Chompo can see" sub={`Open ${healthName}`} onPress={() => openHealthSettings()} last />}
          </>
        ) : (
          <Item icon="heart" tint={TINTS.red} title={Platform.OS === 'web' ? 'Apple Health and Health Connect' : healthName} last
            sub={Platform.OS === 'web' ? 'Open Chompo on your phone to connect' : 'Works in the App Store and Google Play version of Chompo'} />
        )}
      </Section>

      <Section title="Notifications">
        <Item icon="chat" tint={TINTS.slate} title="Likes, comments and follows" sub="Also replies and messages" right={sw(push, (v) => { setPush(v); setPushOn(userId, v); })} />
        {REMINDERS.map((it) => (
          <Item key={it.key} icon={it.icon} tint={it.key === 'streak' ? TINTS.terracotta : it.key === 'meals' ? TINTS.caramel : TINTS.olive}
            title={it.title} sub={it.key === 'meals' ? mealSub() : it.sub} right={sw(reminders[it.key], (v) => toggle(it.key, v))} />
        ))}
        <Item icon="bell" tint={TINTS.brown} title="Phone notification settings" onPress={() => Linking.openSettings()} last />
      </Section>

      <Section title="Privacy and security" footer={`Your recipe page, recipes, stories and who you follow are public. Your weight, food log and goals stay private to you${health.on ? `, and in ${healthName} because you connected it` : ''}.`}>
        {lockName
          ? <Item icon="lock" tint={TINTS.slate} title={`Lock with ${lockName}`} sub="Ask when Chompo opens" right={sw(faceLock, async (v) => { if (await unlock().catch(() => false)) setExtras({ faceLock: v }); })} />
          : <Item icon="lock" tint={TINTS.slate} title="App lock" sub="Set up Face ID, Touch ID or a fingerprint on your phone to use this" />}
        <Item icon="block" tint={TINTS.rose} title="Blocked accounts" value={blocked.length ? String(blocked.length) : 'None'} onPress={() => router.push('/blocked')} />
        <Item icon="badge" tint={TINTS.olive} title="Verification" value={me?.verified ? 'Verified' : undefined} sub={me?.verified ? undefined : 'Get the badge for $10 a month, or apply for free'} onPress={() => router.push('/verification')} last />
      </Section>

      <Section title="Appearance">
        <Item icon="moon" tint={TINTS.plum} title="Theme"
          right={<View style={{ width: 170 }}><Segmented value={themePref} onChange={(v) => v !== themePref && setThemePref(v)}
            options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'auto', label: 'Auto' }]} /></View>} />
        <View style={{ padding: 14, gap: 10, borderBottomWidth: 1, borderBottomColor: Colors.divider }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <SettingsIcon name="globe" tint={TINTS.slate} />
            <T style={{ fontWeight: '600', fontSize: 16 }}>Language</T>
          </View>
          <LangPicker />
        </View>
        {liveActivitySupported() && <Item icon="grid" tint={TINTS.brown} title="Lock Screen and Dynamic Island" sub="Show calories left live while you track today" right={sw(liveActivity, (v) => setExtras({ liveActivity: v }))} />}
        <Item icon="grid" tint={TINTS.caramel} title="Home Screen widgets" sub={Platform.OS === 'ios' ? 'Calories left, goal weight and streak. Touch and hold your Home Screen, tap Edit, then Add Widget and pick Chompo' : 'Calories left, goal weight and streak. Touch and hold your Home Screen, tap Widgets, then pick Chompo'} />
        <Item icon="mic" tint={TINTS.olive} title={Platform.OS === 'ios' ? 'Siri' : 'Google Assistant'} sub="Log a meal or check calories by voice" onPress={() => router.push('/shortcuts')} last />
      </Section>

      <Section title="Help and support">
        <Item icon="bubble" tint={TINTS.brown} title="Help center" sub="Ask Bitey anything about Chompo" onPress={() => router.push('/bitey')} />
        <Item icon="help" tint={TINTS.caramel} title="Replay tutorial" sub="A quick tour of Chompo" onPress={replayTour} />
        <Item icon="mail" tint={TINTS.slate} title="Contact support" sub={SUPPORT_EMAIL || undefined} onPress={contactSupport} />
        <Item icon="alert" tint={TINTS.terracotta} title="Report a problem" onPress={reportProblem} />
        <Item icon="share" tint={TINTS.olive} title="Share Chompo" last={!SHARE_URL}
          onPress={() => Share.share({ message: `I'm using Chompo to cook healthy and track calories.${SHARE_URL ? ` ${SHARE_URL}` : ''}` })} />
        {!!SHARE_URL && <Item icon="star" tint={TINTS.caramel} title="Rate Chompo" onPress={() => Linking.openURL(SHARE_URL)} last />}
      </Section>

      <Section title="Legal">
        <Item icon="doc" tint={TINTS.brown} title="Terms of use" onPress={() => openUrl(TERMS_URL, 'The terms of use')} />
        <Item icon="shield" tint={TINTS.slate} title="Privacy policy" onPress={() => openUrl(PRIVACY_URL, 'The privacy policy')} />
        <Item icon="doc" tint={TINTS.caramel} title="Refund policy" onPress={() => openUrl(REFUND_URL, 'The refund policy')} />
        <Item icon="doc" tint={TINTS.olive} title="Business details and licenses" onPress={() => openUrl(LEGAL_URL, 'This page')} last />
      </Section>

      <Section title="Your data">
        <Item icon="shield" tint={TINTS.slate} title="Chompo AI" sub="Photos and text you choose go to Anthropic's Claude AI" onPress={() => Alert.alert('Chompo AI', 'When you snap a meal, describe food, ask Bitey or make an AI recipe, Chompo sends that photo or text to Anthropic (the maker of Claude) to get the answer. It is not used to train AI.', [
          { text: 'Close', style: 'cancel' },
          { text: 'Turn off', style: 'destructive', onPress: () => { revokeAiConsent(); } },
          { text: 'Turn on', onPress: () => { ensureAiConsent(); } },
        ])} />
        <Item icon="download" tint={TINTS.olive} title="Export my data" sub="Your food log, weight, recipes and boards" onPress={exportData} />
        <Item icon="erase" tint={TINTS.terracotta} title="Clear data on this phone" onPress={clearPhone} danger />
        <Item icon="trash" tint={TINTS.red} title="Delete account" sub={DELETE_URL ? 'You can also do this on our website' : undefined} onPress={removeAccount} danger last />
      </Section>

      <Section title="Follow us">
        <Item icon="tiktok" tint={TINTS.brown} title="TikTok" sub="@chompoapp" onPress={() => openSocial(TIKTOK_URL)} />
        <Item icon="instagram" tint={TINTS.brown} title="Instagram" sub="@chompoapp" onPress={() => openSocial(INSTAGRAM_URL)} last />
      </Section>

      <View style={{ alignItems: 'center', gap: 2 }}>
        <T style={{ fontWeight: '800', color: Colors.muted }}>Chompo</T>
        <T variant="muted" style={{ fontSize: 12 }}>Version {versionText}</T>
      </View>
    </Screen>
  );
}

function Chevron() {
  return <T style={{ color: Colors.muted, fontSize: 22, lineHeight: 24, marginLeft: 2 }}>›</T>;
}

function Section({ title, footer, children }: { title: string; footer?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <T variant="label" style={{ marginLeft: 6 }}>{title}</T>
      <View style={{ backgroundColor: Colors.bg, borderRadius: Radius.lg, overflow: 'hidden' }}>{children}</View>
      {!!footer && <T variant="muted" style={{ fontSize: 12, marginHorizontal: 6 }}>{footer}</T>}
    </View>
  );
}

function Item({ icon, tint, title, sub, value, onPress, right, action, danger, last }: {
  icon: IconName; tint: string; title: string; sub?: string; value?: string; onPress?: () => void; right?: ReactNode; action?: string; danger?: boolean; last?: boolean;
}) {
  return (
    <Press scale={0.98} feel="select" onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 56,
        borderBottomWidth: last ? 0 : 1, borderBottomColor: Colors.divider, backgroundColor: pressed ? Colors.tile2 + '55' : 'transparent' })}>
      <SettingsIcon name={icon} tint={tint} />
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: '600', fontSize: 16, color: danger ? Colors.warn : Colors.ink }}>{title}</T>
        {!!sub && <T variant="muted" style={{ fontSize: 13 }} numberOfLines={2}>{sub}</T>}
      </View>
      {right ?? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '50%' }}>
          {!!value && <T variant="muted" numberOfLines={1} style={{ fontSize: 15 }}>{value}</T>}
          {action ? <T style={{ fontWeight: '700', color: Colors.accent }}>{action}</T> : onPress ? <Chevron /> : null}
        </View>
      )}
    </Press>
  );
}
