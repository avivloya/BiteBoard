import { useState } from 'react';
import { Pressable, type GestureResponderEvent, type PressableProps, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Quick in, soft settle out: feels like pressing a real button.
const DOWN = { damping: 20, stiffness: 420, mass: 0.6 };
const UP = { damping: 13, stiffness: 260, mass: 0.7 };

export type PressProps = PressableProps & {
  /** How small it gets while held. 1 turns the squish off. */
  scale?: number;
  /** Which little vibration to play on tap. 'none' for silent. */
  feel?: 'tap' | 'select' | 'success' | 'none';
};

/**
 * A Pressable that gently shrinks while your finger is on it and springs back when you let go,
 * with a light vibration on tap. Drop-in for Pressable: style can still be a function of { pressed }.
 * With Reduce Motion on, it skips the squish and only dims a touch.
 */
export function Press({ scale = 0.96, feel = 'tap', style, onPressIn, onPressOut, onPress, disabled, ...rest }: PressProps) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));

  const userStyle = typeof style === 'function' ? style({ pressed, hovered: false } as PressableStateCallbackType) : style;
  return (
    <AnimatedPressable
      disabled={disabled}
      accessibilityRole="button"
      {...rest}
      onPressIn={(e: GestureResponderEvent) => {
        setPressed(true);
        if (!reduce && scale !== 1) s.value = withSpring(scale, DOWN);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        setPressed(false);
        s.value = reduce ? 1 : withSpring(1, UP);
        onPressOut?.(e);
      }}
      onPress={onPress && ((e: GestureResponderEvent) => { if (feel !== 'none') haptic[feel](); onPress(e); })}
      style={[userStyle as StyleProp<ViewStyle>, anim, reduce && pressed ? { opacity: 0.8 } : null]}
    />
  );
}
