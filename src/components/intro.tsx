import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo } from '@/components/logo';
import { Colors, Fonts } from '@/constants/theme';

// Anyone can ask for the splash again (pull-to-refresh does). It stays up until the work is done.
let replay: ((work: Promise<unknown>) => void) | null = null;
/** Show the Chompo splash while `work` runs, with the small spoon spinning at the top. Resolves when the splash is gone. */
export function showSplash(work: Promise<unknown>): Promise<void> {
  if (!replay) return work.then(() => {}, () => {});
  return new Promise((done) => replay?.(work.finally(done)));
}

/** Opening screen: the logo with the name under it, then the app fades in. Also shown again on reload. */
export function Intro() {
  const [shown, setShown] = useState(true);
  const [reloading, setReloading] = useState(false);
  const top = useSafeAreaInsets().top;
  const fade = useRef(new Animated.Value(1)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const reduce = useRef(false);

  useEffect(() => {
    let off = false;
    AccessibilityInfo.isReduceMotionEnabled().then((r) => {
      if (off) return;
      reduce.current = r;
      Animated.sequence([
        Animated.timing(pop, { toValue: 1, duration: r ? 0 : 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.delay(r ? 300 : 650),
        Animated.timing(fade, { toValue: 0, duration: 400, useNativeDriver: true }),
      ]).start(() => setShown(false));
    });
    return () => { off = true; };
  }, [fade, pop]);

  useEffect(() => {
    replay = (work) => {
      setShown(true);
      setReloading(true);
      pop.setValue(1);
      spin.setValue(0);
      const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: true }));
      if (!reduce.current) loop.start();
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      // Keep it up long enough to see, even when the reload is instant.
      const minTime = new Promise((r) => setTimeout(r, 1100));
      Promise.allSettled([work, minTime]).then(() => {
        Animated.timing(fade, { toValue: 0, duration: 350, useNativeDriver: true }).start(() => {
          loop.stop();
          spin.setValue(0);
          setShown(false);
          setReloading(false);
        });
      });
    };
    return () => { replay = null; };
  }, [fade, pop, spin]);

  if (!shown) return null;
  const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] });
  const rise = pop.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.wrap, { opacity: fade }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* On reload the big logo stays still; only the small spoon at the top spins. */}
      {reloading && (
        <Animated.View style={[s.spoon, { top: top + 14, transform: [{ rotate }] }]}><Logo size={30} ring={Colors.surface} /></Animated.View>
      )}
      <Animated.View style={{ opacity: pop, transform: [{ scale }] }}><Logo size={96} /></Animated.View>
      <Animated.Text style={[s.name, { opacity: pop, transform: [{ translateY: rise }] }]}>Chompo</Animated.Text>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center', gap: 14, zIndex: 100 },
  spoon: { position: 'absolute', alignSelf: 'center', width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: Fonts.body, fontSize: 34, fontWeight: '800', letterSpacing: -1.2, color: Colors.ink },
});
