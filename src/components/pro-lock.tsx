import { router } from 'expo-router';
import { Linking, View } from 'react-native';

import { BiteyAvatar } from '@/components/bitey-avatar';
import { Screen } from '@/components/screen';
import { Button, T } from '@/components/ui';
import { SUPPORT_EMAIL } from '@/constants/app';
import { Colors } from '@/constants/theme';

/**
 * Shown instead of a Pro-only screen to free users (Bitey and the "What to eat" coach since 2026-12-10, Aviv).
 * Support by email always stays free, so people can still get help.
 */
export function BiteyProLock({ what = 'Bitey' }: { what?: string }) {
  return (
    <Screen edges={['top']} back bg={Colors.surface}>
      <View style={{ alignItems: 'center', gap: 12, paddingTop: 30 }}>
        <BiteyAvatar size={72} />
        <T style={{ color: Colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1.2 }}>CHOMPO PRO</T>
        <T variant="h2" style={{ textAlign: 'center' }}>{what} is part of Chompo Pro</T>
        <T variant="muted" style={{ textAlign: 'center' }}>Chat with Bitey for help with Chompo, meal ideas that fit your calories, and answers about food.</T>
      </View>
      <Button title="See Chompo Pro" kind="primary" onPress={() => router.replace('/pro')} />
      <Button title={`Email support: ${SUPPORT_EMAIL}`} kind="ghost" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
    </Screen>
  );
}
