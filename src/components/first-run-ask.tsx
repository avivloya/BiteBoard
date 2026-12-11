import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, Switch, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { create } from 'zustand';

import { biometricName, canFaceLock, unlock } from '@/components/face-lock';
import { Logo } from '@/components/logo';
import { maybeStartTour } from '@/components/tour';
import { Button, T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { useExtras } from '@/lib/extras';
import { haptic } from '@/lib/haptics';
import { liveActivitySupported } from '@/lib/widgets';

/**
 * Asked once, the first time Chompo opens (Aviv 2026-12-11): show calories left in the Dynamic Island,
 * and lock Chompo with Face ID. Both start off; both can be changed later in Settings.
 * The tutorial runs after this card closes.
 */
const ASKED = 'chompo:setup-asked';

const useAsk = create<{ open: boolean; lockName: string | null }>()(() => ({ open: false, lockName: null }));

/** Show the setup card if this phone hasn't seen it, otherwise go straight to the tutorial check. */
export async function maybeAskSetup() {
  try {
    if (await AsyncStorage.getItem(ASKED)) return maybeStartTour();
  } catch {}
  const live = liveActivitySupported();
  const lockName = (await canFaceLock().catch(() => false)) ? await biometricName().catch(() => 'Face ID') : null;
  if (!live && !lockName) { AsyncStorage.setItem(ASKED, '1').catch(() => {}); return maybeStartTour(); }
  useAsk.setState({ open: true, lockName });
}

export function FirstRunAsk() {
  const open = useAsk((s) => s.open);
  const lockName = useAsk((s) => s.lockName);
  const { faceLock, liveActivity, set } = useExtras();
  const [live] = useState(liveActivitySupported);
  useEffect(() => { if (open) haptic.tap(); }, [open]);
  if (!open) return null;

  const done = () => {
    haptic.select();
    AsyncStorage.setItem(ASKED, '1').catch(() => {});
    useAsk.setState({ open: false });
    setTimeout(() => { maybeStartTour(); }, 350);
  };
  const sw = (value: boolean, onChange: (v: boolean) => void, label: string) => (
    <Switch value={value} onValueChange={(v) => { haptic.select(); onChange(v); }} accessibilityLabel={label}
      trackColor={{ true: Colors.accent, false: Colors.line }} thumbColor={Platform.OS === 'android' ? Colors.surface : undefined} />
  );

  return (
    <Modal transparent visible animationType="none" onRequestClose={done} statusBarTranslucent>
      <Animated.View entering={FadeIn.duration(220)} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(40,22,12,0.45)' }]} />
      <View style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
        <Animated.View entering={SlideInDown.springify().damping(20).stiffness(220)} style={st.card}>
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Logo size={52} />
            <T variant="h2" style={{ textAlign: 'center' }}>Set up Chompo</T>
            <T variant="muted" style={{ textAlign: 'center' }}>Two quick choices. You can change them any time in Settings.</T>
          </View>
          {live && (
            <View style={st.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <T style={{ fontWeight: '700' }}>Dynamic Island</T>
                <T variant="muted" style={{ fontSize: 13 }}>See calories left on your Lock Screen and in the Dynamic Island.</T>
              </View>
              {sw(liveActivity, (v) => set({ liveActivity: v }), 'Dynamic Island')}
            </View>
          )}
          {!!lockName && (
            <View style={st.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <T style={{ fontWeight: '700' }}>{`Open with ${lockName}`}</T>
                <T variant="muted" style={{ fontSize: 13 }}>Keep your food log and weight private. Chompo asks each time it opens.</T>
              </View>
              {sw(faceLock, async (v) => { if (!v || (await unlock().catch(() => false))) set({ faceLock: v }); }, `Open with ${lockName}`)}
            </View>
          )}
          <Button title="Continue" kind="primary" onPress={done} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  card: {
    padding: 20, gap: 14, borderRadius: 24, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line,
    shadowColor: '#3c2314', shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: Colors.surface2 },
});
