import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { G, Path, Rect } from 'react-native-svg';

import { Sheet } from '@/components/safety';
import { T } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';

/** A screwdriver drawn on a slant: handle up top right, tip down bottom left. */
export function ScrewdriverIcon({ size = 24, color = Colors.accentInk }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeLinecap="round">
      <G transform="rotate(45 12 12)">
        <Rect x={9.2} y={1} width={5.6} height={9.5} rx={2.2} fill={color} strokeWidth={1.9} />
        <Path d="M8.8 11.3h6.4" strokeWidth={2.4} />
        <Path d="M12 11.5v8.6" strokeWidth={2.6} />
        <Path d="M10.6 21.6h2.8" strokeWidth={2} />
      </G>
    </Svg>
  );
}

type Tool = { emoji: string; name: string; sub: string; href?: Href; quickAdd?: true };
const TOOLS: Tool[] = [
  { emoji: '📸', name: 'Snap a meal', sub: 'Photo, then AI counts it', href: '/snap' },
  { emoji: '📷', name: 'Live camera', sub: 'Point at food and see calories', href: '/live-snap' },
  { emoji: '🎙️', name: 'Say it', sub: 'Tell Chompo what you ate', href: '/voice-log' },
  { emoji: '🏷️', name: 'Barcode', sub: 'Scan a packet', href: '/scan' },
  { emoji: '✍️', name: 'Quick add', sub: 'Type the food or calories', quickAdd: true },
  { emoji: '🍽️', name: 'Menu scan', sub: 'What fits when eating out', href: '/menu' },
  { emoji: '🥣', name: 'Portion guide', sub: 'See what a portion looks like', href: '/portions' },
  { emoji: '✨', name: 'All tools', sub: 'Everything else Chompo can do', href: '/more' },
];

/**
 * The brown screwdriver button at the top of the meal logging screens. Tapping it lists every way to log a meal.
 * `onQuickAdd` shows Quick add on screens that have it. `current` hides the screen you're already on.
 * `replace` swaps the current screen instead of stacking a new one (used from the Snap screen).
 */
export function LogToolsButton({ onQuickAdd, current, replace }: { onQuickAdd?: () => void; current?: string; replace?: boolean }) {
  const [open, setOpen] = useState(false);
  const tools = TOOLS.filter((t) => (t.quickAdd ? !!onQuickAdd : t.href !== current));
  const go = (t: Tool) => {
    setOpen(false);
    if (t.quickAdd) onQuickAdd?.();
    else if (t.href) (replace ? router.replace : router.push)(t.href);
  };
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Logging tools" hitSlop={8}
        style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
        <ScrewdriverIcon />
      </Pressable>
      {open && (
        <Sheet title="Log a meal" onClose={() => setOpen(false)}>
          <View style={{ gap: 8 }}>
            {tools.map((t) => (
              <Pressable key={t.name} onPress={() => go(t)} accessibilityRole="button" accessibilityLabel={`${t.name}. ${t.sub}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14, borderRadius: Radius.md, backgroundColor: pressed ? Colors.tile2 : Colors.surface2 })}>
                <T style={{ fontSize: 24, width: 32, textAlign: 'center' }}>{t.emoji}</T>
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '700' }}>{t.name}</T>
                  <T variant="muted" style={{ fontSize: 13 }}>{t.sub}</T>
                </View>
                <T variant="muted">›</T>
              </Pressable>
            ))}
          </View>
        </Sheet>
      )}
    </>
  );
}
