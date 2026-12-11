import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, SlideInDown, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import type { PurchasesPackage } from 'react-native-purchases';
import { create } from 'zustand';

import { PolicyLinks } from '@/app/pro';
import { Button, T, CloseIcon } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';
import { celebrate } from '@/lib/celebrate';
import { haptic } from '@/lib/haptics';
import { buy, freeProText, proConfigured, restore, usePro } from '@/lib/pro';
import { FREE_LIMITS, useStore } from '@/lib/store';
import { errText } from '@/lib/errors';

// The Chompo Pro pop-up. Since 2026-12-06 (simplify pass) it shows once, right after sign-up (after the tutorial),
// never to Pro members. Running out of free AI opens the full Pro page instead (snap.tsx, ai-recipe.tsx).
// It no longer shows every 3rd open. Since 2026-12-10 (compliance pass) the close X works right away (no countdown,
// which app stores and consumer law treat as a dark pattern), and there is a plain "Not now" button too.
/** Seconds before the close X can be tapped. Keep at 0. */
export const CLOSE_AFTER = 0;
const KEY = 'chompo:pro-intro';

/** Other screens (like the first-time tutorial) can set `hold: true` while they're up, and the pop-up waits. */
export const useProNudge = create<{ due: boolean; hold: boolean }>()(() => ({ due: false, hold: false }));

/** Call once sign-up finishes. Shows the pop-up a single time, after the tutorial (which holds it while it's up). */
export async function proAfterSignup() {
  try {
    if (await AsyncStorage.getItem(KEY)) return;
    await AsyncStorage.setItem(KEY, '1');
  } catch { return; }
  useProNudge.setState({ due: true, hold: true });
}

const PERKS = [
  ['📸', 'Unlimited photo scans', `Free plan: ${FREE_LIMITS.scans} a week`],
  ['✨', 'Unlimited AI recipes', `Free plan: ${FREE_LIMITS.recipes} a week`],
  ['🪛', 'Every logging tool', 'Live camera, voice, menu scan and more'],
  ['🍳', 'Chat with Bitey', 'Your AI helper and meal coach'],
  ['📈', 'Full weight trends', 'Your whole history and goal chart'],
  ['💛', 'Support an indie app', 'Helps keep Chompo growing'],
] as const;

const per = (p: PurchasesPackage) => (p.packageType === 'ANNUAL' ? 'a year' : p.packageType === 'MONTHLY' ? 'a month' : p.packageType === 'WEEKLY' ? 'a week' : '');

export function ProNudge() {
  const due = useProNudge((s) => s.due);
  const hold = useProNudge((s) => s.hold);
  const { isPro, ready } = usePro();
  const signedUp = useStore((s) => !!s.profile);
  const onTabs = useSegments()[0] === '(tabs)';
  const [open, setOpen] = useState(false);

  // Pro members never see it. Wait until we know whether they're Pro and they're on a main tab.
  const waitForPro = proConfigured && !ready;
  useEffect(() => {
    if (!due || hold || isPro || waitForPro || !signedUp || !onTabs || open) return;
    const t = setTimeout(() => { useProNudge.setState({ due: false }); setOpen(true); }, 1800);
    return () => clearTimeout(t);
  }, [due, hold, isPro, waitForPro, signedUp, onTabs, open]);

  useEffect(() => { if (isPro) setOpen(false); }, [isPro]);

  if (!open) return <FreeProWelcome />;
  return <ProSheet onClose={() => setOpen(false)} />;
}

/**
 * Shown once when an account gets free Pro from a launch offer (first 50 = 3 months, Grand Opening = first month).
 * Waits for the tutorial (hold) and for the main tabs, like the Pro pop-up.
 */
function FreeProWelcome() {
  const free = usePro((s) => s.free);
  const hold = useProNudge((s) => s.hold);
  const signedUp = useStore((s) => !!s.profile);
  const onTabs = useSegments()[0] === '(tabs)';
  const [show, setShow] = useState(false);
  const insets = useSafeAreaInsets();
  const key = free ? `chompo:free-pro-seen:${free.kind}` : '';

  useEffect(() => {
    if (!free || hold || !signedUp || !onTabs || show) return;
    let off = false;
    const t = setTimeout(async () => {
      try { if (await AsyncStorage.getItem(key)) return; await AsyncStorage.setItem(key, '1'); } catch { return; }
      if (!off) { haptic.success(); setShow(true); }
    }, 1500);
    return () => { off = true; clearTimeout(t); };
  }, [free, hold, signedUp, onTabs, show, key]);

  if (!show || !free) return null;
  const { title, body } = freeProText(free);
  const close = () => setShow(false);
  return (
    <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)} style={[StyleSheet.absoluteFill, s.dim]} accessibilityViewIsModal>
      <Animated.View entering={SlideInDown.duration(380).easing(Easing.out(Easing.cubic))} style={[s.sheet, { paddingBottom: insets.bottom + 18 }]}>
        <View style={s.hero}>
          <T style={s.eyebrow}>{free.kind === 'first50' ? 'EARLY MEMBER GIFT' : 'GRAND OPENING'}</T>
          <T style={s.title}>{title}</T>
          <T style={s.heroSub}>{body}</T>
        </View>
        <View style={{ gap: 12, paddingHorizontal: 4 }}>
          {PERKS.slice(0, 4).map(([icon, t, sub]) => (
            <View key={t} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={s.perkIcon}><T style={{ fontSize: 18 }}>{icon}</T></View>
              <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{t}</T><T variant="muted" style={{ fontSize: 13 }}>{sub}</T></View>
            </View>
          ))}
        </View>
        <Button title="Start using Pro" kind="primary" onPress={close} />
        <T variant="muted" style={{ fontSize: 11, textAlign: 'center' }}>No card needed and nothing is charged. When it ends you go back to the free plan, and you can subscribe if you want to keep Pro.</T>
      </Animated.View>
    </Animated.View>
  );
}

function ProSheet({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { packages, ready } = usePro();
  const [left, setLeft] = useState(CLOSE_AFTER);
  const [busy, setBusy] = useState(false);
  const yearly = packages.find((p) => p.packageType === 'ANNUAL');
  const monthly = packages.find((p) => p.packageType === 'MONTHLY');
  const plans = [yearly, monthly].filter(Boolean) as PurchasesPackage[];
  const shown = plans.length ? plans : packages;
  const [pick, setPick] = useState(0);
  const pkg = shown[pick];
  const save = yearly && monthly && monthly.product.price > 0 ? Math.round((1 - yearly.product.price / (monthly.product.price * 12)) * 100) : 0;

  useEffect(() => {
    const t = setInterval(() => setLeft((s) => (s <= 1 ? (clearInterval(t), 0) : s - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  // Android's back button closes it too.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [left, onClose]);

  const purchase = async () => {
    if (!pkg) { onClose(); router.push('/pro'); return; }
    setBusy(true);
    try {
      if (await buy(pkg)) {
        haptic.success();
        onClose();
        celebrate("You're Pro!", 'Thank you for supporting Chompo');
      }
    } catch (e) {
      Alert.alert('Purchase failed', errText(e, 'Try again.'));
    }
    setBusy(false);
  };

  return (
    <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)} style={[StyleSheet.absoluteFill, s.dim]} accessibilityViewIsModal>
      <Animated.View entering={SlideInDown.duration(380).easing(Easing.out(Easing.cubic))} style={[s.sheet, { paddingBottom: insets.bottom + 18 }]}>
        <View style={s.hero}>
          <View style={s.close}><CloseTimer left={left} onPress={onClose} /></View>
          <T style={s.eyebrow}>CHOMPO PRO</T>
          <T style={s.title}>Get more from Chompo</T>
          <T style={s.heroSub}>Snap every meal, get every recipe, no weekly limits.</T>
        </View>

        <View style={{ gap: 12, paddingHorizontal: 4 }}>
          {PERKS.map(([icon, title, sub]) => (
            <View key={title} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={s.perkIcon}><T style={{ fontSize: 18 }}>{icon}</T></View>
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: '700' }}>{title}</T>
                <T variant="muted" style={{ fontSize: 13 }}>{sub}</T>
              </View>
            </View>
          ))}
        </View>

        {proConfigured && !ready ? <ActivityIndicator color={Colors.accent} /> : shown.length > 0 && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {shown.map((p, i) => {
              const on = i === pick;
              return (
                <Pressable key={p.identifier} onPress={() => { haptic.select(); setPick(i); }} accessibilityRole="radio" accessibilityState={{ selected: on }}
                  style={[s.plan, on && { borderColor: Colors.accent, backgroundColor: Colors.surface2 }]}>
                  {p === yearly && save > 0 && <View style={s.badge}><T style={s.badgeText}>{`Save ${save}%`}</T></View>}
                  <T style={{ fontWeight: '800' }}>{p === yearly ? 'Yearly' : p === monthly ? 'Monthly' : p.product.title || p.packageType}</T>
                  <T style={{ fontSize: 18, fontWeight: '800', marginTop: 2 }}>{p.product.priceString}</T>
                  <T variant="muted" style={{ fontSize: 12 }}>{per(p)}</T>
                </Pressable>
              );
            })}
          </View>
        )}

        <Button title={busy ? 'Processing…' : pkg ? `Subscribe · ${pkg.product.priceString} ${per(pkg)}` : 'See Chompo Pro'} kind="primary" disabled={busy} onPress={purchase} />
        <Button title="Not now" kind="ghost" onPress={onClose} />
        {pkg ? (
          <>
            <T variant="muted" style={{ fontSize: 11, textAlign: 'center' }}>{`${pkg.product.priceString} ${per(pkg)}, charged to your App Store or Google Play account. Renews automatically at the same price unless you cancel at least 24 hours before the period ends. Cancel any time in your store settings. No other fees.`}</T>
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 18 }}>
              <Pressable hitSlop={8} accessibilityRole="button" onPress={async () => {
                try { const ok = await restore(); Alert.alert(ok ? 'Pro restored' : 'No Pro subscription found on this account'); if (ok) onClose(); } catch (e) { Alert.alert('Restore failed', errText(e, '')); }
              }}>
                <T variant="muted" style={{ fontSize: 12, textDecorationLine: 'underline' }}>Restore purchases</T>
              </Pressable>
            </View>
            <PolicyLinks />
          </>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

/** The close button: a brown ring that empties as the seconds count down, then turns into an X. */
function CloseTimer({ left, onPress }: { left: number; onPress: () => void }) {
  const size = 34, stroke = 3, r = (size - stroke) / 2, C = 2 * Math.PI * r;
  const p = useSharedValue(1);
  useEffect(() => { p.value = withTiming(0, { duration: CLOSE_AFTER * 1000, easing: Easing.linear }); }, [p]);
  const arc = useAnimatedProps(() => ({ strokeDashoffset: C * (1 - p.value) }));
  const done = left === 0;
  return (
    <Pressable onPress={done ? onPress : undefined} disabled={!done} hitSlop={12} accessibilityRole="button"
      accessibilityLabel={done ? 'Close' : `You can close this in ${left} seconds`}
      style={[s.x, done && { backgroundColor: 'rgba(0,0,0,0.18)' }]}>
      {!done && (
        <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,248,238,0.25)" strokeWidth={stroke} fill="none" />
          <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={Colors.accentInk} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${C} ${C}`} animatedProps={arc} />
        </Svg>
      )}
      {done ? <CloseIcon size={13} color={Colors.accentInk} weight={2.4} /> : <T style={{ color: Colors.accentInk, fontWeight: '800', fontSize: 13, lineHeight: 16 }}>{String(left)}</T>}
    </Pressable>
  );
}
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const s = StyleSheet.create({
  dim: { backgroundColor: 'rgba(30,20,13,0.55)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 16, gap: 16 },
  hero: { backgroundColor: Colors.accent, borderRadius: 22, padding: 22, paddingTop: 20, gap: 6 },
  close: { position: 'absolute', top: 12, right: 12, zIndex: 2 },
  x: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: Colors.accentInk, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, opacity: 0.85 },
  title: { color: Colors.accentInk, fontSize: 28, fontWeight: '800', letterSpacing: -0.8, paddingRight: 36 },
  heroSub: { color: Colors.accentInk, fontSize: 14, opacity: 0.9 },
  perkIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: Colors.surface2, alignItems: 'center', justifyContent: 'center' },
  plan: { flex: 1, borderWidth: 1.5, borderColor: Colors.line, borderRadius: Radius.md, padding: 14, backgroundColor: Colors.bg },
  badge: { position: 'absolute', top: -10, right: 10, backgroundColor: Colors.accent, borderRadius: Radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: Colors.accentInk, fontSize: 11, fontWeight: '800' },
});
