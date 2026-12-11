import { Redirect, router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { NativeTabs } from 'expo-router/native-tabs';
import { AppState, Platform, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BiteyAvatar } from '@/components/bitey-avatar';
import { FirstRunAsk, maybeAskSetup } from '@/components/first-run-ask';
import { Tour } from '@/components/tour';
import { Colors } from '@/constants/theme';
import { useTr } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { Press } from '@/components/press';

/** Three tabs (simplify pass 2026-12-06): Today (calories left + snap + food log), Recipes (with cooking videos), Account. */
export default function TabsLayout() {
  const profile = useStore((s) => s.profile);
  const t = useTr();
  useTabTick();
  useHomeOnReturn();
  const signedUp = !!profile;
  // First time in the app: ask about the Dynamic Island and Face ID, then show the tutorial, once the opening screen has faded.
  useEffect(() => {
    if (!signedUp) return;
    const timer = setTimeout(() => { maybeAskSetup(); }, 1900);
    return () => clearTimeout(timer);
  }, [signedUp]);
  if (!profile) return <Redirect href="/onboarding" />;

  return (
    <View style={{ flex: 1 }}>
      <NativeTabs backgroundColor={Colors.surface} indicatorColor={Colors.surface2} labelStyle={{ selected: { color: Colors.ink } }} tintColor={Colors.accent}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>{t('Today')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'chart.pie', selected: 'chart.pie.fill' }} md="donut_large" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="explore">
          <NativeTabs.Trigger.Label>{t('Recipes')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'fork.knife', selected: 'fork.knife' }} md="restaurant" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="account">
          <NativeTabs.Trigger.Label>{t('Account')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
        </NativeTabs.Trigger>
      </NativeTabs>
      <BiteyBubble label={t('Bitey')} />
      <Tour />
      <FirstRunAsk />
    </View>
  );
}

/**
 * Coming back to Chompo after a while opens Today, like a fresh start (Aviv 2026-12-11).
 * A cold start already opens Today. Screens where you're in the middle of something are left alone.
 */
const AWAY_MS = 10 * 60_000;
const KEEP = ['/record-video', '/write-recipe', '/onboarding', '/cook', '/chat', '/gallery', '/story'];
function useHomeOnReturn() {
  const path = usePathname();
  const pathRef = useRef(path);
  pathRef.current = path;
  useEffect(() => {
    let away = 0;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') away = Date.now();
      if (st !== 'active' || !away) return;
      const long = Date.now() - away > AWAY_MS;
      away = 0;
      if (!long || KEEP.some((k) => pathRef.current.startsWith(k)) || pathRef.current === '/') return;
      if (router.canDismiss()) router.dismissAll();
      router.navigate('/');
    });
    return () => sub.remove();
  }, []);
}

/** A soft selection tick each time you switch tabs, like the built-in iPhone apps. */
function useTabTick() {
  const path = usePathname();
  const last = useRef(path);
  useEffect(() => {
    if (last.current !== path) haptic.select();
    last.current = path;
  }, [path]);
}

/** Bitey in a small circle, floating just over the Account tab. Tap to ask Bitey. */
function BiteyBubble({ label }: { label: string }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const size = 40;
  // The native tab bar is about 49pt tall on iPhone and 80dp on Android, above the home indicator.
  const bar = Platform.OS === 'ios' ? 49 : 80;
  return (
    <Press
      scale={0.88}
      onPress={() => router.push('/bitey')}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={{
        position: 'absolute',
        end: width / 6 - size / 2,
        bottom: insets.bottom + bar + 8,
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: Colors.bg,
        backgroundColor: Colors.accent,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#3c2314',
        shadowOpacity: 0.25,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        elevation: 4,
      }}>
      <BiteyAvatar size={size - 4} />
    </Press>
  );
}
