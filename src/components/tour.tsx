import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, I18nManager, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { create } from 'zustand';

import { BiteyAvatar } from '@/components/bitey-avatar';
import { useProNudge } from '@/components/pro-nudge';
import { Colors } from '@/constants/theme';
import { haptic } from '@/lib/haptics';
import { useTr } from '@/lib/i18n';

/**
 * The first-run tutorial. It walks through the real app: it opens each tab and puts a rounded
 * square around the real button, with the rest of the screen dimmed, and a small card explaining it.
 * Shown once after sign-up; Settings > Help and support > Replay tutorial shows it again.
 */

type Rect = { x: number; y: number; w: number; h: number };
type Where = { tab: number } | { target: string } | { bitey: true } | null;
type Step = { route?: string; where: Where; title: string; body: string };

const STEPS: Step[] = [
  { route: '/', where: null, title: 'Welcome to Chompo', body: "Snap your food, see your calories, hit your goal. Here's a quick tour." },
  { route: '/', where: { target: 'snap' }, title: 'Snap a meal', body: 'Take a photo of your plate and Chompo counts the calories and macros for you.' },
  { route: '/', where: { tab: 0 }, title: 'Today', body: 'Calories left, your food log and your streak, all on one page.' },
  { route: '/explore', where: { tab: 1 }, title: 'Recipes', body: 'Healthy meals that fit your calories, with cooking videos at the top. Save the ones you love.' },
  { route: '/account', where: { tab: 2 }, title: 'Account', body: 'Your profile, friends, boards and messages live here.' },
  { route: '/account', where: { target: 'tools' }, title: 'Logging tools', body: 'Tap the screwdriver for every way to log a meal. Snap, barcode and quick add are free. Live camera, voice and more come with Chompo Pro.' },
  { route: '/account', where: { target: 'settings' }, title: 'Settings', body: 'Change your goals, units and language. You can replay this tour from Help and support.' },
  { route: '/account', where: { bitey: true }, title: 'Meet Bitey', body: 'Bitey, your AI helper, answers anything about food, recipes or Chompo. Bitey comes with Chompo Pro.' },
  { route: '/', where: null, title: "You're all set!", body: 'Start by snapping your next meal. Every day you log keeps your streak going.' },
];

const SEEN = 'chompo:tour-seen';
/** Today, Recipes, Account. */
const TAB_COUNT = 3;

type TourState = { step: number | null; rects: Record<string, () => Promise<Rect | null>>; start: () => void; stop: () => void };
export const useTour = create<TourState>()((set) => ({
  step: null,
  rects: {},
  start: () => { useProNudge.setState({ hold: true }); set({ step: 0 }); },
  stop: () => {
    set({ step: null });
    useProNudge.setState({ hold: false });
    AsyncStorage.setItem(SEEN, '1').catch(() => {});
  },
}));

/** Show the tutorial if this phone hasn't seen it yet. */
export async function maybeStartTour() {
  try {
    // Already seen: let a waiting Pro pop-up show (sign-up sets hold until the tour has run).
    if (await AsyncStorage.getItem(SEEN)) { useProNudge.setState({ hold: false }); return; }
  } catch {}
  if (useTour.getState().step === null) useTour.getState().start();
}

/** Start the tutorial again, from Settings. Closes the settings sheet first. */
export function replayTour() {
  if (router.canGoBack()) router.dismissAll();
  router.navigate('/');
  setTimeout(() => useTour.getState().start(), 450);
}

/** Wrap a real button so the tutorial can find it on screen. */
export function TourTarget({ id, children, style }: { id: string; children: ReactNode; style?: ViewStyle }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const measure = () => new Promise<Rect | null>((done) => {
      const v = ref.current;
      if (!v) return done(null);
      v.measureInWindow((x: number, y: number, w: number, h: number) => done(w || h ? { x, y, w, h } : null));
    });
    useTour.setState((s) => ({ rects: { ...s.rects, [id]: measure } }));
    return () => useTour.setState((s) => { const { [id]: _, ...rest } = s.rects; return { rects: rest }; });
  }, [id]);
  return <View ref={ref} collapsable={false} style={style}>{children}</View>;
}

/** The dimmed screen with the highlighted square and the explanation card. Lives over the tabs. */
export function Tour() {
  const step = useTour((s) => s.step);
  const stop = useTour((s) => s.stop);
  const t = useTr();
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [hole, setHole] = useState<Rect | null>(null);
  const [ready, setReady] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const reduce = useRef(false);
  // Where the overlay itself sits on screen, so measured buttons line up exactly even if it isn't at 0,0.
  const root = useRef<ComponentRef<typeof View>>(null);
  const origin = () => new Promise<{ x: number; y: number }>((done) => {
    const v = root.current;
    if (!v) return done({ x: 0, y: 0 });
    v.measureInWindow((x: number, y: number) => done({ x: x || 0, y: y || 0 }));
  });

  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then((r) => { reduce.current = r; }).catch(() => {}); }, []);

  // The tab bar is drawn by the phone, so its buttons are worked out from the screen size.
  // iOS 26 draws a floating glass capsule: about 62pt tall, 22pt above the bottom edge, centered, with each
  // of our 3 tabs about 86pt apart (measured from an iPhone screenshot, 2026-12-11). Older iPhones and
  // Android use a full-width bar.
  const bar = Platform.OS === 'ios' ? 49 : 80;
  const floating = Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 26;
  const tabRect = (i: number): Rect => {
    const idx = I18nManager.isRTL ? TAB_COUNT - 1 - i : i;
    if (floating) {
      const cx = W / 2 + (idx - (TAB_COUNT - 1) / 2) * 86, cy = H - Math.max(12, insets.bottom - 12) - 31;
      return { x: cx - 44, y: cy - 26, w: 88, h: 52 };
    }
    const w = W / TAB_COUNT;
    return { x: idx * w + 4, y: H - insets.bottom - bar + 2, w: w - 8, h: bar - 4 };
  };
  const biteyRect = (): Rect => {
    const size = 40;
    const rtl = I18nManager.isRTL;
    const right = W / (TAB_COUNT * 2) - size / 2;
    return { x: rtl ? right : W - right - size, y: H - insets.bottom - bar - 8 - size, w: size, h: size };
  };

  useEffect(() => {
    if (step === null) { setReady(false); return; }
    const s = STEPS[step];
    let off = false;
    setReady(false);
    fade.setValue(0);
    if (s.route) router.navigate(s.route as never);
    // Give the tab a moment to open, then find the button.
    const timer = setTimeout(async () => {
      let r: Rect | null = null;
      const w = s.where;
      if (w && 'tab' in w) r = tabRect(w.tab);
      else if (w && 'bitey' in w) r = biteyRect();
      else if (w && 'target' in w) {
        // Measure until the button stops moving (the tab may still be sliding or laying out).
        const m = () => useTour.getState().rects[w.target]?.() ?? Promise.resolve(null);
        r = await m();
        for (let i = 0; i < 6 && !off; i++) {
          await new Promise((ok) => setTimeout(ok, 90));
          const n = await m();
          const same = !!r && !!n && Math.abs(n.x - r.x) < 0.5 && Math.abs(n.y - r.y) < 0.5 && Math.abs(n.w - r.w) < 0.5;
          r = n;
          if (same) break;
        }
        if (r) { const o = await origin(); r = { ...r, x: r.x - o.x, y: r.y - o.y }; }
      }
      if (off) return;
      setHole(r);
      setReady(true);
      Animated.timing(fade, { toValue: 1, duration: reduce.current ? 0 : 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }, s.route ? 380 : 60);
    return () => { off = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, W, H]);

  useEffect(() => {
    if (step === null || reduce.current) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [step, pulse]);

  if (step === null) return null;
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  const go = (n: number) => { haptic.select(); if (n >= STEPS.length) { haptic.success(); stop(); } else useTour.setState({ step: n }); };

  // A little breathing room around the real button, with rounded corners.
  const pad = s.where && 'tab' in s.where ? 0 : 8;
  // Kept fully on screen, so the tab bar's squares aren't cut off at the bottom.
  const box = hole && (() => {
    const x = Math.max(4, hole.x - pad), y = Math.max(4, hole.y - pad);
    return { x, y, w: Math.min(W - 4, hole.x + hole.w + pad) - x, h: Math.min(H - 4, hole.y + hole.h + pad) - y };
  })();
  const r = box ? Math.min(18, box.h / 2) : 0;
  const dim = box
    ? `M0 0H${W}V${H}H0Z M${box.x + r} ${box.y}H${box.x + box.w - r}Q${box.x + box.w} ${box.y} ${box.x + box.w} ${box.y + r}V${box.y + box.h - r}Q${box.x + box.w} ${box.y + box.h} ${box.x + box.w - r} ${box.y + box.h}H${box.x + r}Q${box.x} ${box.y + box.h} ${box.x} ${box.y + box.h - r}V${box.y + r}Q${box.x} ${box.y} ${box.x + r} ${box.y}Z`
    : `M0 0H${W}V${H}H0Z`;

  // Card goes on the other half of the screen from the highlighted button.
  const below = box ? box.y + box.h / 2 < H / 2 : false;
  const cardPos: ViewStyle = !box
    ? { top: H * 0.3 }
    : below ? { top: box.y + box.h + 14 } : { bottom: H - box.y + 14 };

  return (
    <View ref={root} collapsable={false} style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]} pointerEvents="none">
        <Svg width={W} height={H}><Path d={dim} fill="rgba(40,24,14,0.62)" fillRule="evenodd" /></Svg>
        {box && (
          <Animated.View style={{
            position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: r,
            borderWidth: 3, borderColor: '#F8EFE2',
            shadowColor: '#F8EFE2', shadowOpacity: 0.8, shadowRadius: 10, shadowOffset: { width: 0, height: 0 },
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.55] }),
          }} />
        )}
      </Animated.View>
      {/* Taps outside the card do nothing, so the tour can't be lost by accident. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={() => {}} accessible={false} />
      {ready && (
        <Animated.View style={[styles.card, cardPos, { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [below ? -8 : 8, 0] }) }] }]}>
          {!box && <View style={{ alignItems: 'center', marginBottom: 4 }}><BiteyAvatar size={64} /></View>}
          <Text style={[styles.title, !box && { textAlign: 'center' }]}>{t(s.title)}</Text>
          <Text style={[styles.body, !box && { textAlign: 'center' }]}>{t(s.body)}</Text>
          <View style={styles.dots}>
            {STEPS.map((_, i) => <View key={i} style={[styles.dot, i === step && styles.dotOn]} />)}
          </View>
          <View style={styles.row}>
            {!last ? (
              <Pressable onPress={() => { haptic.tap(); stop(); router.navigate('/'); }} hitSlop={8} accessibilityRole="button">
                <Text style={styles.skip}>{t('Skip')}</Text>
              </Pressable>
            ) : <View />}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {step > 0 && !last && (
                <Pressable onPress={() => go(step - 1)} style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                  <Text style={styles.btnText}>{t('Back')}</Text>
                </Pressable>
              )}
              <Pressable onPress={() => go(step + 1)} style={({ pressed }) => [styles.btn, styles.primary, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                <Text style={[styles.btnText, { color: Colors.accentInk }]}>{t(step === 0 ? 'Start tour' : last ? "Let's go" : 'Next')}</Text>
              </Pressable>
            </View>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute', left: 20, right: 20, padding: 18, gap: 6, borderRadius: 22,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.line,
    shadowColor: '#3c2314', shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10,
  },
  title: { fontSize: 20, fontWeight: '800', color: Colors.ink, letterSpacing: -0.3 },
  body: { fontSize: 15, lineHeight: 21, color: Colors.muted },
  dots: { flexDirection: 'row', gap: 5, justifyContent: 'center', marginTop: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.line },
  dotOn: { width: 18, backgroundColor: Colors.accent },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  skip: { color: Colors.muted, fontWeight: '600', fontSize: 15 },
  btn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 999, backgroundColor: Colors.surface2 },
  primary: { backgroundColor: Colors.accent },
  btnText: { fontWeight: '700', fontSize: 15, color: Colors.ink },
});
