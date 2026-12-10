import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { PRIVACY_URL } from '@/constants/app';
import { ensureSession, supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from './social';
import type { Meal } from './types';

// Calls the Chompo backend (supabase/functions/ai). The Anthropic API key lives only on the server.
const API_URL = process.env.EXPO_PUBLIC_AI_URL || `${SUPABASE_URL}/functions/v1/ai`;

export type MealItem = { name: string; grams: number; kcal: number; protein: number; carbs: number; fat: number; fiber?: number };
export type MealEstimate = { meal_name: string; items: MealItem[]; confidence: 'low' | 'medium' | 'high'; notes: string };
export type RecipeDraft = {
  title: string; cat: Meal; min: number; serv: number; kcal: number; p: number; c: number; f: number;
  tags: string[]; ing: string[]; steps: string[];
};

export const aiConfigured = !!API_URL;

/** The server said this week's free uses are gone. Screens send people to the Pro page when they see it. */
export class AiLimitError extends Error {}

/** The signed-in account's token. The AI only answers signed-in accounts (guests count), so nobody can use it for free from outside the app. */
async function authHeaders(): Promise<Record<string, string>> {
  if (!supabase) return {};
  await ensureSession();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY } : {};
}

/** The person said no to sending things to the AI. */
export class AiConsentError extends Error {}

// App Store rule 5.1.2(i): say plainly that photos and text go to a third-party AI (Anthropic's Claude)
// and get a clear yes before the first time. Asked once; the answer is kept on the phone.
const AI_OK_KEY = 'chompo:ai-ok';
let aiOk: boolean | null = null;
let asking: Promise<boolean> | null = null;
function askAiConsent(): Promise<boolean> {
  return new Promise((resolve) => {
    const show = () => Alert.alert(
      'Use Chompo AI?',
      'To estimate calories and write recipes, Chompo sends the photo or text you choose to Anthropic (the maker of the Claude AI) through our server. It is used only to answer you and is not used to train AI. Your name, email and weight are not sent.',
      [
        { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Privacy policy', onPress: () => { WebBrowser.openBrowserAsync(PRIVACY_URL).catch(() => {}).finally(show); } },
        { text: 'Allow', onPress: () => resolve(true) },
      ],
      { cancelable: false },
    );
    show();
  });
}
export async function ensureAiConsent(): Promise<boolean> {
  if (aiOk) return true;
  if (aiOk === null) aiOk = (await AsyncStorage.getItem(AI_OK_KEY).catch(() => null)) === '1';
  if (aiOk) return true;
  asking ??= askAiConsent().then(async (yes) => {
    asking = null;
    if (yes) { aiOk = true; await AsyncStorage.setItem(AI_OK_KEY, '1').catch(() => {}); }
    return yes;
  });
  return asking;
}
/** Settings can turn the AI off again. */
export async function revokeAiConsent() {
  aiOk = false;
  await AsyncStorage.removeItem(AI_OK_KEY).catch(() => {});
}

async function call<T>(body: object): Promise<T> {
  if (!API_URL) throw new Error('The AI backend is not set up yet. Add EXPO_PUBLIC_AI_URL to your .env file.');
  if (!(await ensureAiConsent())) throw new AiConsentError('Chompo AI is off. Tap Allow when asked to turn it on.');
  const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await authHeaders()) }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (res.status === 402 && data?.limit) throw new AiLimitError(data.error ?? 'You used your free AI this week.');
  if (!res.ok || !data) throw new Error(data?.error ?? `The AI request failed (${res.status}). Try again.`);
  return data as T;
}

export const estimateMeal = (imageBase64: string, mediaType: string) =>
  call<MealEstimate>({ mode: 'meal', imageBase64, mediaType });

/** Redoes an estimate from a correction like "it was 2 eggs, not 3". */
export const fixEstimate = (estimate: MealEstimate, correction: string) => call<MealEstimate>({ mode: 'fix', estimate, correction });

export const draftRecipe = (prompt: string) => call<RecipeDraft>({ mode: 'recipe', prompt });

export const askBitey = (messages: { role: 'user' | 'assistant'; content: string }[]) => call<{ text: string }>({ mode: 'bitey', messages });

// Newer AI features (server side: supabase/functions/ai/extra.ts).
export type LiveGuess = { name: string; kcal: number };
export type CoachIdea = { title: string; kcal: number; protein: number; why: string };
export type CoachReply = { tip: string; ideas: CoachIdea[] };
export type FridgeReply = { ingredients: string[]; recipes: RecipeDraft[] };

export const liveGuess = (imageBase64: string) => call<LiveGuess>({ mode: 'live', imageBase64, mediaType: 'image/jpeg' });
export const estimateText = (text: string) => call<MealEstimate>({ mode: 'text', text });
export const askCoach = (b: { left: { kcal: number; p: number; c: number; f: number }; eaten: string[]; meal: string; prefs?: string }) =>
  call<CoachReply>({ mode: 'coach', ...b });
export const scanFridge = (imageBase64: string, mediaType: string) => call<FridgeReply>({ mode: 'fridge', imageBase64, mediaType });

// Second batch: menus, recipe links, weekly plans, lighter versions.
export type MenuDish = { name: string; kcal: number; protein: number; fit: 'great' | 'ok' | 'heavy'; tip: string };
export type MealPlanDay = { day: string; meals: { meal: Meal; title: string; kcal: number; protein: number }[] };
export type MealPlan = { days: MealPlanDay[]; grocery: { aisle: string; items: string[] }[]; made: string; kcal: number };
export type Lighter = RecipeDraft & { swaps: string[] };

export const scanMenu = (imageBase64: string, mediaType: string, kcalLeft: number) => call<{ dishes: MenuDish[] }>({ mode: 'menu', imageBase64, mediaType, kcalLeft });
export const importRecipe = (source: string) => call<RecipeDraft>({ mode: 'import', source });
export const planWeek = (b: { kcal: number; protein: number; prefs?: string }) => call<Omit<MealPlan, 'made' | 'kcal'>>({ mode: 'plan', ...b });
export const lightenRecipe = (recipe: object) => call<Lighter>({ mode: 'lighten', recipe });
