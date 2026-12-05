import { requireOptionalNativeModule } from 'expo';
import { router } from 'expo-router';
import { AppState, Platform } from 'react-native';

import { dayKey } from './dates';
import { totals, useStore } from './store';
import { MEALS, type Meal } from './types';

// Siri (iPhone) and Google Assistant (Android) for Chompo.
// iPhone: Siri phrases live in plugins/voice-assistant/ChompoIntents.swift. Siri leaves the screen to open
// (like "/voice-log?log=banana") with the ChompoAssistant module (modules/chompo-assistant), and we open it here.
// We also hand Siri today's calories so "how many calories do I have left" is answered without opening the app.
// Android: Google Assistant opens chompo:// links straight away (plugins/with-app-shortcuts.js), so nothing to do here.
// Both need a real app build; Expo Go and the website quietly skip this.
type Mod = {
  takePending(): string | null;
  setToday(eaten: number, goal: number, at: number): void;
  addListener(event: 'onRequest', fn: () => void): { remove(): void };
};
const Assistant = Platform.OS === 'ios' ? requireOptionalNativeModule<Mod>('ChompoAssistant') : null;

export const assistantSupported = Platform.OS === 'android' || !!Assistant;

function openPending() {
  let path: string | null = null;
  try { path = Assistant?.takePending() ?? null; } catch {}
  if (!path || !path.startsWith('/')) return;
  // Onboarding first: a brand-new user has no goal to log against yet.
  if (!useStore.getState().profile) return;
  router.push(path as never);
}

function saveToday() {
  const s = useStore.getState();
  const t = totals(s.days[dayKey()] ?? []);
  try { Assistant?.setToday(t.kcal, s.targets.kcal, Date.now()); } catch {}
}

/** Starts listening for Siri. Returns a function that stops it. */
export function syncAssistant() {
  if (!Assistant) return () => {};
  saveToday();
  // Give the screens a moment to mount when Siri opened the app from cold.
  const first = setTimeout(openPending, 500);
  let sub: { remove(): void } | undefined;
  try { sub = Assistant.addListener('onRequest', () => setTimeout(openPending, 150)); } catch {}
  const app = AppState.addEventListener('change', (st) => { if (st === 'active') { openPending(); saveToday(); } });
  const unsub = useStore.subscribe((s, prev) => { if (s.days !== prev.days || s.targets !== prev.targets) saveToday(); });
  return () => { clearTimeout(first); sub?.remove(); app.remove(); unsub(); };
}

/** Google Assistant sends meals as schema.org links, like "http://schema.googleapis.com/MealTypeLunch". */
export function assistantMeal(v?: string): Meal | undefined {
  const m = (v?.match(/MealType(\w+)/i)?.[1] ?? v ?? '').toLowerCase();
  return MEALS.find((x) => x.toLowerCase() === m);
}
