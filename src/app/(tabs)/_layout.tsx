import { Redirect, router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { NativeTabs } from 'expo-router/native-tabs';
import { Platform, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BiteyAvatar } from '@/components/bitey-avatar';
import { maybeStartTour, Tour } from '@/components/tour';
import { Colors } from '@/constants/theme';
import { useTr } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { useStore } from '@/lib/store';
import { Press } from '@/components/press';

/** Four tabs: home, Watch (videos, or recipes), track calories, your account. */
export default function TabsLayout() {
  const profile = useStore((s) => s.profile);
  const t = useTr();
  useTabTick();
  const signedUp = !!profile;
  // First time in the app: show the tutorial once the opening screen has faded.
  useEffect(() => {
    if (!signedUp) return;
    const timer = setTimeout(() => { maybeStartTour(); }, 1900);
    return () => clearTimeout(timer);
  }, [signedUp]);
  if (!profile) return <Redirect href="/onboarding" />;

  return (
    <View style={{ flex: 1 }}>
      <NativeTabs backgroundColor={Colors.surface} indicatorColor={Colors.surface2} labelStyle={{ selected: { color: Colors.ink } }} tintColor={Colors.accent}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>{t('Home')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="explore">
          <NativeTabs.Trigger.Label>{t('Watch')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'play.rectangle', selected: 'play.rectangle.fill' }} md="smart_display" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="today">
          <NativeTabs.Trigger.Label>{t('Tracker')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'flame', selected: 'flame.fill' }} md="local_fire_department" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="account">
          <NativeTabs.Trigger.Label>{t('Account')}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
        </NativeTabs.Trigger>
      </NativeTabs>
      <BiteyBubble label={t('Bitey')} />
      <Tour />
    </View>
  );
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
        end: width / 8 - size / 2,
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
