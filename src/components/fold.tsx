import AsyncStorage from '@react-native-async-storage/async-storage';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, LayoutAnimation, Platform, UIManager, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Panel, T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { Press } from '@/components/press';

if (Platform.OS === 'android') UIManager.setLayoutAnimationEnabledExperimental?.(true);

const KEY = 'chompo:folds';
let cache: Record<string, boolean> | null = null;
const load = async () => {
  if (!cache) cache = JSON.parse((await AsyncStorage.getItem(KEY).catch(() => null)) || '{}') ?? {};
  return cache!;
};

/** A Tracker section that opens when you tap its header. Starts closed; open or closed is remembered. */
export function Fold({ id, title, meta, children }: { id: string; title: string; meta?: string; children: ReactNode }) {
  const [open, setOpen] = useState(cache?.[id] ?? false);
  const turn = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => { load().then((m) => { if (m[id]) { setOpen(true); turn.setValue(1); } }); }, [id, turn]);

  const toggle = () => {
    const next = !open;
    LayoutAnimation.configureNext(LayoutAnimation.create(260, 'easeInEaseOut', 'opacity'));
    setOpen(next);
    Animated.timing(turn, { toValue: next ? 1 : 0, duration: 260, useNativeDriver: true }).start();
    load().then((m) => { m[id] = next; AsyncStorage.setItem(KEY, JSON.stringify(m)).catch(() => {}); });
  };

  return (
    <Panel style={{ gap: 0, paddingVertical: 0 }}>
      <Press scale={0.98} feel="select" onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={title}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 18 }}>
        <T variant="h3" style={{ flexShrink: 0 }}>{title}</T>
        <T variant="muted" numberOfLines={1} style={{ flex: 1, textAlign: 'right', fontSize: 14 }}>{meta ?? ''}</T>
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={Colors.muted} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M6 9l6 6 6-6" />
          </Svg>
        </Animated.View>
      </Press>
      {open && <View style={{ gap: 12, paddingBottom: 18 }}>{children}</View>}
    </Panel>
  );
}
