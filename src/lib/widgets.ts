import { AppState, Platform } from 'react-native';

import { isImperial } from '@/constants/app';
import type { CaloriesProps, StreakProps, WeightProps } from '@/widgets/types';
import { dayKey } from './dates';
import { useExtras } from './extras';
import { kgToLb } from './plan';
import { totals, useStore } from './store';
import { streakInfo } from './streak';
import { weightProgress } from './weight-progress';

// Keeps the Home Screen widgets (calories left, goal weight, streak) and the iPhone Live Activity
// in step with the app. Widgets need a development or store build; in Expo Go and on the web this quietly does nothing.
type Snap<P> = { updateSnapshot: (p: P) => void };
type Live = typeof import('@/widgets/calories')['CaloriesActivity'];
type Mods = { calories: Snap<CaloriesProps>; weight: Snap<WeightProps>; streak: Snap<StreakProps>; live: Live | null };

let mods: Mods | null | undefined;
const widgets = (): Mods | null => {
  if (mods !== undefined) return mods;
  try {
    if (Platform.OS === 'ios') {
      const c = require('@/widgets/calories') as typeof import('@/widgets/calories');
      const g = require('@/widgets/goals') as typeof import('@/widgets/goals');
      mods = { calories: c.CaloriesWidget, weight: g.WeightWidget, streak: g.StreakWidget, live: c.CaloriesActivity };
    } else if (Platform.OS === 'android') {
      const a = require('@/widgets/android') as typeof import('@/widgets/android');
      mods = { calories: a.CaloriesWidget, weight: a.WeightWidget, streak: a.StreakWidget, live: null };
    } else mods = null;
  } catch {
    mods = null;
  }
  return mods;
};

const round1 = (n: number) => String(Math.round(n * 10) / 10);

function weightProps(): WeightProps {
  const { weights, profile } = useStore.getState();
  const imp = isImperial(profile);
  const unit = imp ? 'lb' : 'kg';
  const show = (kg: number) => round1(imp ? kgToLb(kg) : kg);
  const p = weightProgress(weights, profile?.goalKg ?? 0, profile?.weightKg);
  if (!p) return { ready: false, unit, done: '0', left: '0', start: '0', now: '0', goal: '0', pct: 0, fill: 1, losing: true, reached: false };
  return {
    ready: true, unit, done: show(Math.max(0, p.doneKg)), left: show(p.leftKg), start: show(p.startKg), now: show(p.nowKg), goal: show(p.goalKg),
    pct: p.pct, fill: p.fill, losing: p.losing, reached: p.reached,
  };
}

function push() {
  const w = widgets();
  if (!w) return;
  const s = useStore.getState();
  const t = totals(s.days[dayKey()] ?? []);
  const st = streakInfo(s.days);
  const cal: CaloriesProps = { left: s.targets.kcal - t.kcal, eaten: t.kcal, goal: s.targets.kcal, protein: t.p, streak: st.current };
  try { w.calories.updateSnapshot(cal); } catch {}
  try { w.weight.updateSnapshot(weightProps()); } catch {}
  try { w.streak.updateSnapshot({ current: st.current, best: st.best, today: st.today, freezes: useExtras.getState().freezes }); } catch {}
  if (!w.live) return;
  try {
    const live = w.live.getInstances();
    if (useExtras.getState().liveActivity) {
      if (live.length) live.forEach((a) => a.update(cal).catch(() => {}));
      else w.live.start(cal, 'chompo://today');
    } else live.forEach((a) => a.end('immediate').catch(() => {}));
  } catch {}
}

export const widgetsSupported = () => !!widgets();
/** The Lock Screen / Dynamic Island Live Activity is iPhone only. */
export const liveActivitySupported = () => !!widgets()?.live;

/** Starts syncing. Returns a function that stops it. */
export function syncWidgets() {
  if (!widgets()) return () => {};
  push();
  let timer: ReturnType<typeof setTimeout>;
  const later = () => { clearTimeout(timer); timer = setTimeout(push, 400); };
  const a = useStore.subscribe((s, prev) => {
    if (s.days !== prev.days || s.targets !== prev.targets || s.weights !== prev.weights || s.profile !== prev.profile) later();
  });
  const b = useExtras.subscribe((s, prev) => {
    if (s.liveActivity !== prev.liveActivity || s.freezes !== prev.freezes || s.frozenDays !== prev.frozenDays) later();
  });
  // The streak and "today" roll over at midnight, so refresh whenever the app comes back.
  const c = AppState.addEventListener('change', (st) => { if (st === 'active') later(); });
  return () => { a(); b(); c.remove(); clearTimeout(timer); };
}
