import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Platform, RefreshControl, View, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { showSplash } from '@/components/intro';
import { Logo } from '@/components/logo';
import { BackButton } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { haptic } from '@/lib/haptics';

const PULL = 80; // how far you pull before it reloads

/**
 * Scrollable page with the cream background and standard gutters.
 * Pull down at the top to reload: the Chompo spoon spins, then the splash shows while `onRefresh` runs.
 * Screens with nothing to fetch still get the reload, it just re-shows the splash.
 * Off by default for sheets (no top edge), since pulling down there closes the sheet.
 */
export function Screen({ children, style, edges = ['top'], bg = Colors.bg, onRefresh, refreshable = edges.length > 0, back = edges.length === 0 }: {
  children: ReactNode; style?: ViewStyle; edges?: ('top' | 'bottom')[]; bg?: string;
  onRefresh?: () => Promise<unknown> | void; refreshable?: boolean;
  /** Show the "← Back" link at the top. On by default for pages that open over another (no top edge). */
  back?: boolean;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const pull = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!refreshing) return;
    spin.setValue(0);
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 700, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [refreshing, spin]);

  const reload = useCallback(async () => {
    haptic.tap();
    setRefreshing(true);
    // Let the spoon spin for a moment, then cover the page with the splash while the data reloads.
    await new Promise((r) => setTimeout(r, 450));
    const work = Promise.resolve().then(() => onRefresh?.()).catch(() => {});
    await showSplash(work);
    setRefreshing(false);
  }, [onRefresh]);

  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { y: pull } } }], { useNativeDriver: true });
  // iOS lets the page stretch past the top, so the spoon turns as you pull. Android shows it once the reload starts.
  const pulled = pull.interpolate({ inputRange: [-PULL, -12, 0], outputRange: [1, 0, 0], extrapolate: 'clamp' });
  const opacity = refreshing ? 1 : pulled;
  const turn = Animated.add(
    pull.interpolate({ inputRange: [-PULL * 2, 0], outputRange: [-2, 0], extrapolate: 'clamp' }),
    spin,
  ).interpolate({ inputRange: [-2, 1], outputRange: ['-720deg', '360deg'] });
  const scale = refreshing ? 1 : pull.interpolate({ inputRange: [-PULL, 0], outputRange: [1, 0.5], extrapolate: 'clamp' });

  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Animated.ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
          contentContainerStyle={[{ padding: Spacing.lg, paddingBottom: 48, gap: Spacing.lg }, style]}
          onScroll={refreshable ? onScroll : undefined} scrollEventThrottle={16}
          refreshControl={refreshable && Platform.OS !== 'web' ? (
            // The phone's own spinner is hidden; our spoon takes its place.
            <RefreshControl refreshing={refreshing} onRefresh={reload} tintColor="transparent"
              colors={['transparent']} progressBackgroundColor="transparent" style={{ backgroundColor: 'transparent' }} />
          ) : undefined}>
          {back && <BackButton style={{ marginBottom: -Spacing.sm }} />}
          {children}
        </Animated.ScrollView>
        {refreshable && (
          <View pointerEvents="none" style={{ position: 'absolute', top: 14, left: 0, right: 0, alignItems: 'center' }}
            accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Animated.View style={{ opacity, transform: [{ scale }, { rotate: turn }], width: 40, height: 40, borderRadius: 20,
              backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center' }}>
              <Logo size={30} ring={Colors.surface} />
            </Animated.View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export const Row = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' }, style]}>{children}</View>
);
