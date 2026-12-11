import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { G, Path, Rect } from 'react-native-svg';

import { Sheet } from '@/components/safety';
import { T } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';
import { Press } from '@/components/press';
import { usePro } from '@/lib/pro';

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

// Since 2026-12-10 (Aviv) the extra tools are Chompo Pro. The AI coach moved here from Today the same day. Snap, Barcode and Quick add stay free so everyone can log a meal.
// Free users still see the Pro tools, with a PRO tag; tapping one opens the Pro page. Owner accounts count as Pro (lib/pro).
type Tool = { emoji: string; name: string; sub: string; href?: Href; quickAdd?: true; pro?: true };
const TOOLS: Tool[] = [
  { emoji: '📸', name: 'Snap a meal', sub: 'Photo, then AI counts it', href: '/snap' },
  { emoji: '📷', name: 'Live camera', sub: 'Point at food and see calories', href: '/live-snap', pro: true },
  { emoji: '🎙️', name: 'Say it', sub: 'Tell Chompo what you ate', href: '/voice-log', pro: true },
  { emoji: '🏷️', name: 'Barcode', sub: 'Scan a packet', href: '/scan' },
  { emoji: '✍️', name: 'Quick add', sub: 'Type the food or calories', quickAdd: true },
  { emoji: '🤖', name: 'AI coach', sub: 'Meal ideas for the calories you have left', href: '/coach', pro: true },
  { emoji: '🍽️', name: 'Menu scan', sub: 'What fits when eating out', href: '/menu', pro: true },
  { emoji: '🥣', name: 'Portion guide', sub: 'See what a portion looks like', href: '/portions', pro: true },
  { emoji: '✨', name: 'All tools', sub: 'Everything else Chompo can do', href: '/more', pro: true },
];

/**
 * The brown screwdriver button at the top of the meal logging screens. Tapping it lists every way to log a meal.
 * `onQuickAdd` shows Quick add on screens that have it. `current` hides the screen you're already on.
 * `replace` swaps the current screen instead of stacking a new one (used from the Snap screen).
 */
export function LogToolsButton({ onQuickAdd, current, replace, plain }: { onQuickAdd?: () => void; current?: string; replace?: boolean; plain?: boolean }) {
  const [open, setOpen] = useState(false);
  const isPro = usePro((s) => s.isPro);
  const tools = TOOLS.filter((t) => (t.quickAdd ? !!onQuickAdd : t.href !== current));
  const go = (t: Tool) => {
    setOpen(false);
    if (t.pro && !isPro) router.push('/pro');
    else if (t.quickAdd) onQuickAdd?.();
    else if (t.href) (replace ? router.replace : router.push)(t.href);
  };
  return (
    <>
      {/* `plain`: a small line icon that sits with the Inbox and Activity icons on Account (Aviv 2026-12-11). */}
      <Press scale={0.9} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Logging tools" hitSlop={plain ? 12 : 8}
        style={plain ? { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' } : { width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' }}>
        <ScrewdriverIcon size={plain ? 22 : 24} color={plain ? Colors.ink : Colors.accentInk} />
      </Press>
      {open && (
        <Sheet title="Log a meal" onClose={() => setOpen(false)}>
          <View style={{ gap: 8 }}>
            {tools.map((t) => (
              <Press scale={0.97} feel="select" key={t.name} onPress={() => go(t)} accessibilityRole="button" accessibilityLabel={`${t.name}. ${t.sub}${t.pro && !isPro ? '. Chompo Pro' : ''}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14, borderRadius: Radius.md, backgroundColor: pressed ? Colors.tile2 : Colors.surface2 })}>
                <T style={{ fontSize: 24, width: 32, textAlign: 'center' }}>{t.emoji}</T>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <T style={{ fontWeight: '700' }}>{t.name}</T>
                    {t.pro && !isPro && (
                      <View style={{ backgroundColor: Colors.accent, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>
                        <T style={{ color: Colors.accentInk, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 }}>PRO</T>
                      </View>
                    )}
                  </View>
                  <T variant="muted" style={{ fontSize: 13 }}>{t.sub}</T>
                </View>
                <T variant="muted">›</T>
              </Press>
            ))}
          </View>
        </Sheet>
      )}
    </>
  );
}
