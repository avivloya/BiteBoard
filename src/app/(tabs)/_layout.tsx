import { Redirect, router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useEffect } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BiteyAvatar } from '@/components/bitey-avatar';
import { maybeStartTour, Tour } from '@/components/tour';
import { Colors } from '@/constants/theme';
import { useTr } from '@/lib/i18n';
import { useStore } from '@/lib/store';

/** Four tabs: home, Watch (videos, or recipes), track calories, your account. */
export default function TabsLayout() {
  const profile = useStore((s) => s.profile);
  const t = useTr();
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

/** Bitey in a small circle, floating just over the Account tab. Tap to ask Bitey. */
function BiteyBubble({ label }: { label: string }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const size = 40;
  // The native tab bar is about 49pt tall on iPhone and 80dp on Android, above the home indicator.
  const bar = Platform.OS === 'ios' ? 49 : 80;
  return (
    <Pressable
      onPress={() => router.push('/bitey')}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => ({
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
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}>
      <BiteyAvatar size={size - 4} />
    </Pressable>
  );
}
