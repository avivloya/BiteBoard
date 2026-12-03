import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedProps, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Path } from 'react-native-svg';

import { Colors, isDark } from '@/constants/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** A wavy liquid surface from x=0 to x=w at height y, closed down to the bottom. */
function wave(w: number, h: number, y: number, amp: number, len: number, phase: number) {
  'worklet';
  let d = `M 0 ${h} L 0 ${y + amp * Math.sin(phase)}`;
  for (let x = 4; x <= w + 4; x += 4) d += ` L ${x} ${y + amp * Math.sin((x / len) * Math.PI * 2 + phase)}`;
  return `${d} L ${w + 4} ${h} Z`;
}

/**
 * A round glass filled with gently moving liquid. `fill` is 0..1 (1 = full).
 * When the screen opens the glass starts full and the liquid slowly drains down to `fill`.
 */
export function FluidCircle({ fill, size = 260, children }: { fill: number; size?: number; children?: React.ReactNode }) {
  const level = useSharedValue(1);
  const phase = useSharedValue(0);
  const target = Math.min(1, Math.max(0, fill));

  useEffect(() => {
    level.value = withDelay(350, withTiming(target, { duration: 1800 + (1 - target) * 2200, easing: Easing.inOut(Easing.cubic) }));
  }, [target, level]);
  useEffect(() => {
    phase.value = withRepeat(withTiming(Math.PI * 2, { duration: 3200, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(phase);
  }, [phase]);

  const inner = size - 16;
  const amp = size * 0.022;
  // Keep a sliver of wave visible at the very top and bottom so it never looks frozen.
  const yFor = (l: number) => {
    'worklet';
    return 8 + (1 - l) * inner + (l > 0.98 ? -amp : 0);
  };
  const back = useAnimatedProps(() => ({ d: wave(size, size, yFor(level.value) - amp * 0.4, amp, size * 0.9, -phase.value + 1.2) }));
  const front = useAnimatedProps(() => ({ d: wave(size, size, yFor(level.value), amp, size * 0.75, phase.value) }));

  const liquid = isDark ? '#A9825E' : '#C9A27C';
  const liquidBack = isDark ? '#6E4F35' : '#DCBE98';
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="image">
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Defs>
          <ClipPath id="fluidGlass">
            <Circle cx={size / 2} cy={size / 2} r={size / 2 - 8} />
          </ClipPath>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2 - 8} fill={Colors.surface} />
        <AnimatedPath animatedProps={back} fill={liquidBack} clipPath="url(#fluidGlass)" />
        <AnimatedPath animatedProps={front} fill={liquid} clipPath="url(#fluidGlass)" />
        <Circle cx={size / 2} cy={size / 2} r={size / 2 - 4} stroke={Colors.accent} strokeWidth={5} fill="none" />
        <Path d={`M ${size * 0.25} ${size * 0.3} A ${size * 0.33} ${size * 0.33} 0 0 1 ${size * 0.42} ${size * 0.17}`} stroke="rgba(255,255,255,0.55)" strokeWidth={6} strokeLinecap="round" fill="none" />
      </Svg>
      {children}
    </View>
  );
}
