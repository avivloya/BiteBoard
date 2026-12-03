import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Linking, Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { dayKey } from './dates';
import { useStore } from './store';
import type { Entry, Meal } from './types';

// Connects Chompo to Apple Health (iPhone) and Health Connect (Android).
// Chompo reads steps, active calories and weigh-ins, and writes the meals and weigh-ins you log.
// Both need a development or store build: in Expo Go and on the web this quietly does nothing.

type HK = typeof import('@kingstinct/react-native-healthkit');
type HC = typeof import('react-native-health-connect');

let hkMod: HK | null | undefined;
let hcMod: HC | null | undefined;
const hk = (): HK | null => {
  if (hkMod !== undefined) return hkMod;
  try { hkMod = Platform.OS === 'ios' ? (require('@kingstinct/react-native-healthkit') as HK) : null; } catch { hkMod = null; }
  return hkMod;
};
const hc = (): HC | null => {
  if (hcMod !== undefined) return hcMod;
  try { hcMod = Platform.OS === 'android' ? (require('react-native-health-connect') as HC) : null; } catch { hcMod = null; }
  return hcMod;
};

/** "Apple Health" on iPhone, "Health Connect" on Android. */
export const healthName = Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect';

type HealthState = {
  on: boolean;
  /** what Health said about today the last time we looked */
  today: { day: string; steps: number; activeKcal: number } | null;
  /** meals Chompo wrote to Health, by food log entry id, with Health's ids for them (iPhone) */
  written: Record<string, string[]>;
  /** the last weigh-in we wrote to or took from Health, by day, so we don't send it back and forth */
  weightSynced: Record<string, number>;
  set: (patch: Partial<Omit<HealthState, 'set'>>) => void;
};

export const useHealth = create<HealthState>()(
  persist(
    (set) => ({ on: false, today: null, written: {}, weightSynced: {}, set: (patch) => set(patch) }),
    { name: 'chompo:health', storage: createJSONStorage(() => AsyncStorage), partialize: ({ set: _s, ...rest }) => rest },
  ),
);

/** True when this phone and this build can talk to Health. */
export function healthSupported() {
  if (Platform.OS === 'ios') {
    const m = hk();
    try { return !!m && m.isHealthDataAvailable(); } catch { return false; }
  }
  return !!hc();
}

const IOS_READ = ['HKQuantityTypeIdentifierStepCount', 'HKQuantityTypeIdentifierActiveEnergyBurned', 'HKQuantityTypeIdentifierBodyMass'] as const;
const IOS_WRITE = [
  'HKQuantityTypeIdentifierDietaryEnergyConsumed',
  'HKQuantityTypeIdentifierDietaryProtein',
  'HKQuantityTypeIdentifierDietaryCarbohydrates',
  'HKQuantityTypeIdentifierDietaryFatTotal',
  'HKQuantityTypeIdentifierBodyMass',
] as const;
const ANDROID_PERMS = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read', recordType: 'Weight' },
  { accessType: 'write', recordType: 'Weight' },
  { accessType: 'write', recordType: 'Nutrition' },
] as const;

export type ConnectResult = 'on' | 'denied' | 'unavailable' | 'needs-app';

/** Shows the phone's permission screen and turns syncing on. */
export async function connectHealth(): Promise<ConnectResult> {
  if (Platform.OS === 'ios') {
    const m = hk();
    if (!m || !healthSupported()) return 'unavailable';
    await m.requestAuthorization({ toRead: [...IOS_READ], toShare: [...IOS_WRITE] });
    // iPhone never tells apps which kinds of data you allowed reading, so we just start.
  } else {
    const m = hc();
    if (!m) return 'unavailable';
    const status = await m.getSdkStatus();
    if (status === m.SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'needs-app';
    if (status !== m.SdkAvailabilityStatus.SDK_AVAILABLE) return 'unavailable';
    if (!(await m.initialize())) return 'unavailable';
    const granted = await m.requestPermission([...ANDROID_PERMS]);
    if (!granted.length) return 'denied';
  }
  // Start from now: meals already in the log aren't copied over.
  const written: Record<string, string[]> = {};
  Object.values(useStore.getState().days).forEach((list) => list.forEach((e) => { written[e.id] = []; }));
  // Weigh-ins already in Chompo count as sent, so only new ones go to Health.
  useHealth.getState().set({ on: true, written, weightSynced: { ...useStore.getState().weights } });
  await pullHealth().catch(() => {});
  return 'on';
}

export function disconnectHealth() {
  useHealth.getState().set({ on: false, today: null, written: {}, weightSynced: {} });
}

/** Opens the place to install Health Connect (older Android phones) or manage what Chompo can see. */
export function openHealthSettings() {
  if (Platform.OS === 'ios') return Linking.openURL('x-apple-health://').catch(() => Linking.openSettings());
  const m = hc();
  if (m) {
    return m.getSdkStatus().then((s) => {
      if (s === m.SdkAvailabilityStatus.SDK_AVAILABLE) m.openHealthConnectSettings();
      else Linking.openURL('market://details?id=com.google.android.apps.healthdata').catch(() => {});
    }).catch(() => {});
  }
}

const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

/** Reads today's steps, active calories and the newest weigh-in from Health. */
export async function pullHealth() {
  if (!useHealth.getState().on) return;
  const from = startOfToday();
  const to = new Date();
  let steps = 0;
  let activeKcal = 0;
  let weight: { kg: number; at: Date } | null = null;

  if (Platform.OS === 'ios') {
    const m = hk();
    if (!m) return;
    const filter = { date: { startDate: from, endDate: to } };
    const [s, a, w] = await Promise.all([
      m.queryStatisticsForQuantity('HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], { filter, unit: 'count' }).catch(() => null),
      m.queryStatisticsForQuantity('HKQuantityTypeIdentifierActiveEnergyBurned', ['cumulativeSum'], { filter, unit: 'kcal' }).catch(() => null),
      m.getMostRecentQuantitySample('HKQuantityTypeIdentifierBodyMass', 'kg').catch(() => null),
    ]);
    steps = s?.sumQuantity?.quantity ?? 0;
    activeKcal = a?.sumQuantity?.quantity ?? 0;
    if (w) weight = { kg: w.quantity, at: new Date(w.startDate) };
  } else {
    const m = hc();
    if (!m || !(await m.initialize())) return;
    const timeRangeFilter = { operator: 'between' as const, startTime: from.toISOString(), endTime: to.toISOString() };
    const [s, a, w] = await Promise.all([
      m.aggregateRecord({ recordType: 'Steps', timeRangeFilter }).catch(() => null),
      m.aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter }).catch(() => null),
      m.readRecords('Weight', {
        timeRangeFilter: { operator: 'after', startTime: new Date(Date.now() - 30 * 864e5).toISOString() },
        ascendingOrder: false, pageSize: 1,
      }).catch(() => null),
    ]);
    steps = s?.COUNT_TOTAL ?? 0;
    activeKcal = a?.ACTIVE_CALORIES_TOTAL?.inKilocalories ?? 0;
    const last = w?.records?.[0];
    if (last) weight = { kg: last.weight.inKilograms, at: new Date(last.time) };
  }

  const h = useHealth.getState();
  h.set({ today: { day: dayKey(), steps: Math.round(steps), activeKcal: Math.round(activeKcal) } });

  // A weigh-in from a smart scale or another app shows up in Chompo too.
  if (weight) {
    const day = dayKey(weight.at);
    const kg = Math.round(weight.kg * 10) / 10;
    const mine = useStore.getState().weights;
    const latest = Object.keys(mine).sort().pop() ?? '';
    if (day >= latest && Math.abs((mine[day] ?? 0) - kg) >= 0.05) {
      h.set({ weightSynced: { ...useHealth.getState().weightSynced, [day]: kg } });
      useStore.getState().logWeight(kg, day);
    }
  }
}

/** Middle of the day a meal was logged on, or now for today. */
const mealTime = (day: string, e: Entry) => {
  if (day === dayKey(new Date(e.t))) return new Date(e.t);
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

const HC_MEAL: Record<Meal, number> = { Breakfast: 1, Lunch: 2, Dinner: 3, Snack: 4 };

async function writeMeal(day: string, e: Entry) {
  const at = mealTime(day, e);
  if (Platform.OS === 'ios') {
    const m = hk();
    if (!m) return [];
    const meta = { HKFoodType: e.name, HKExternalUUID: e.id };
    const parts = [
      { quantityType: 'HKQuantityTypeIdentifierDietaryEnergyConsumed', unit: 'kcal', quantity: e.kcal },
      { quantityType: 'HKQuantityTypeIdentifierDietaryProtein', unit: 'g', quantity: e.p },
      { quantityType: 'HKQuantityTypeIdentifierDietaryCarbohydrates', unit: 'g', quantity: e.c },
      { quantityType: 'HKQuantityTypeIdentifierDietaryFatTotal', unit: 'g', quantity: e.f },
    ] as const;
    const saved = await m.saveCorrelationSample('HKCorrelationTypeIdentifierFood',
      parts.filter((p) => p.quantity > 0).map((p) => ({ ...p, startDate: at, endDate: at, metadata: meta })), at, at, meta);
    return saved ? [saved.uuid] : [];
  }
  const m = hc();
  if (!m || !(await m.initialize())) return [];
  const iso = at.toISOString();
  await m.insertRecords([{
    recordType: 'Nutrition', startTime: iso, endTime: new Date(at.getTime() + 60_000).toISOString(),
    name: e.name, mealType: HC_MEAL[e.meal] ?? 0,
    energy: { value: e.kcal, unit: 'kilocalories' },
    protein: { value: e.p, unit: 'grams' },
    totalCarbohydrate: { value: e.c, unit: 'grams' },
    totalFat: { value: e.f, unit: 'grams' },
    metadata: { clientRecordId: `chompo-meal-${e.id}` },
  }]);
  return [];
}

async function removeMeal(id: string, healthIds: string[]) {
  if (Platform.OS === 'ios') {
    const m = hk();
    if (!m) return;
    const byMeal = { metadata: { withMetadataKey: 'HKExternalUUID', value: id } };
    const kinds = ['HKQuantityTypeIdentifierDietaryEnergyConsumed', 'HKQuantityTypeIdentifierDietaryProtein',
      'HKQuantityTypeIdentifierDietaryCarbohydrates', 'HKQuantityTypeIdentifierDietaryFatTotal'] as const;
    await Promise.all(kinds.map((k) => m.deleteObjects(k, byMeal).catch(() => 0)));
    if (healthIds.length) await m.deleteObjects('HKCorrelationTypeIdentifierFood', { uuids: healthIds }).catch(() => 0);
    return;
  }
  const m = hc();
  if (!m || !(await m.initialize())) return;
  await m.deleteRecordsByUuids('Nutrition', [], [`chompo-meal-${id}`]);
}

async function writeWeight(day: string, kg: number) {
  const at = day === dayKey() ? new Date() : (() => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 8); })();
  if (Platform.OS === 'ios') {
    await hk()?.saveQuantitySample('HKQuantityTypeIdentifierBodyMass', 'kg', kg, at, at);
    return;
  }
  const m = hc();
  if (!m || !(await m.initialize())) return;
  await m.insertRecords([{
    recordType: 'Weight', time: at.toISOString(), weight: { value: kg, unit: 'kilograms' },
    // Same id for the same day, so changing today's weigh-in replaces it instead of adding another.
    metadata: { clientRecordId: `chompo-weight-${day}`, clientRecordVersion: Date.now() },
  }]);
}

/** Sends new or removed meals and new weigh-ins to Health. */
async function pushChanges(days: Record<string, Entry[]>, prevDays: Record<string, Entry[]>, weights: Record<string, number>) {
  const h = useHealth.getState();
  if (!h.on) return;
  const written = { ...h.written };
  let changed = false;

  for (const day of new Set([...Object.keys(days), ...Object.keys(prevDays)])) {
    if (days[day] === prevDays[day]) continue;
    const now = days[day] ?? [];
    const ids = new Set(now.map((e) => e.id));
    for (const e of now) {
      if (e.id in written) continue;
      written[e.id] = [];
      changed = true;
      try { written[e.id] = await writeMeal(day, e); } catch {}
    }
    for (const e of prevDays[day] ?? []) {
      if (ids.has(e.id) || !(e.id in written)) continue;
      const healthIds = written[e.id];
      delete written[e.id];
      changed = true;
      try { await removeMeal(e.id, healthIds); } catch {}
    }
  }
  if (changed) useHealth.getState().set({ written });

  // Only weigh-ins from the last week, so a big edit to old history doesn't flood Health.
  const weekAgo = dayKey(new Date(Date.now() - 7 * 864e5));
  const synced = { ...useHealth.getState().weightSynced };
  let wChanged = false;
  for (const [day, kg] of Object.entries(weights)) {
    if (day < weekAgo || synced[day] === kg) continue;
    synced[day] = kg;
    wChanged = true;
    try { await writeWeight(day, kg); } catch {}
  }
  if (wChanged) useHealth.getState().set({ weightSynced: synced });
}

/** Keeps Chompo and Health in step while the app runs. Returns a function that stops it. */
export function syncHealth() {
  if (!hk() && !hc()) return () => {};
  // The saved on/off switch loads a moment after launch.
  if (useHealth.persist.hasHydrated()) pullHealth().catch(() => {});
  const stopHydrate = useHealth.persist.onFinishHydration(() => { pullHealth().catch(() => {}); });
  let queue = Promise.resolve();
  const unsub = useStore.subscribe((s, prev) => {
    if (s.days === prev.days && s.weights === prev.weights) return;
    if (!useHealth.getState().on) return;
    queue = queue.then(() => pushChanges(s.days, prev.days, s.weights)).catch(() => {});
  });
  const app = AppState.addEventListener('change', (st) => { if (st === 'active') pullHealth().catch(() => {}); });
  return () => { unsub(); stopHydrate(); app.remove(); };
}
