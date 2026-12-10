import { Platform } from 'react-native';
import Purchases, { type CustomerInfo, type PurchasesPackage } from 'react-native-purchases';
import { create } from 'zustand';

import { supabase } from './social';

// RevenueCat handles App Store and Google Play subscriptions. "pro" is the entitlement id set up in RevenueCat.
const ENTITLEMENT = 'pro';
// The Verified plan ($10/month) is its own entitlement and offering, both named "verified" in RevenueCat.
const VERIFIED = 'verified';
const apiKey = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
export const proConfigured = !!apiKey;

/** Free Pro from the launch offers (migration 0024): 'first50' = first 50 accounts, 3 months; 'opening' = Grand Opening, first month. */
export type FreePro = { until: string; kind: 'first50' | 'opening' };
type ProState = { isPro: boolean; packages: PurchasesPackage[]; ready: boolean; verifiedPlan: boolean; verifiedPackage: PurchasesPackage | null; free: FreePro | null };
export const usePro = create<ProState>()(() => ({ isPro: false, packages: [], ready: false, verifiedPlan: false, verifiedPackage: null, free: null }));

// Chompo's owner accounts always have Pro, with no purchase (Aviv, 2026-12-05). The AI server checks the same list
// (supabase/functions/ai), so nobody else can give themselves Pro by changing the app.
export const OWNER_IDS = new Set(['33217767-61eb-4acd-a939-7a09b9226e0a']);
let owner = false;
let storePro = false;
let freeUntil = 0;
const sync = () => usePro.setState({ isPro: owner || storePro || freeUntil > Date.now() });

/** Claims the launch offer for this account if it can get one (server decides), then remembers when it ends. Nothing is ever charged. */
async function checkFree(id?: string | null) {
  if (!supabase || !id) { freeUntil = 0; usePro.setState({ free: null }); return sync(); }
  try {
    const { data: until } = await supabase.rpc('early_pro');
    freeUntil = 0;
    if (!until) usePro.setState({ free: null });
    else {
      const { data: row } = await supabase.from('early_pro').select('until, kind').eq('user_id', id).maybeSingle();
      freeUntil = new Date(String(until)).getTime();
      if (freeUntil > Date.now()) usePro.setState({ free: { until: String(until), kind: row?.kind === 'opening' ? 'opening' : 'first50' } });
      // it ends on its own: drop Pro at that moment if the app is still open (timers over ~24 days aren't reliable, so cap it)
      const left = freeUntil - Date.now();
      if (left > 0 && left < 2 ** 31 - 1) setTimeout(() => { if (Date.now() >= freeUntil) { usePro.setState({ free: null }); sync(); } }, left + 1000);
    }
  } catch { /* offer not set up yet (migration 0024) */ }
  sync();
}

const apply = (info: CustomerInfo) => {
  storePro = !!info.entitlements.active[ENTITLEMENT];
  usePro.setState({ verifiedPlan: !!info.entitlements.active[VERIFIED] });
  sync();
};

let watching = false;
function watchOwner() {
  if (watching || !supabase) return;
  watching = true;
  const check = (id?: string | null) => { owner = !!id && OWNER_IDS.has(id); sync(); checkFree(id); };
  supabase.auth.getSession().then(({ data }) => check(data.session?.user.id)).catch(() => {});
  supabase.auth.onAuthStateChange((_event, s) => check(s?.user.id));
}

let started = false;
export async function initPro() {
  watchOwner();
  if (!apiKey || started) return;
  started = true;
  // RevenueCat knows each buyer by their Chompo account id, so Pro follows the account to a new phone
  // and the AI server can check it (supabase/functions/ai).
  const session = supabase ? (await supabase.auth.getSession()).data.session : null;
  Purchases.configure({ apiKey, appUserID: session?.user.id ?? null });
  Purchases.addCustomerInfoUpdateListener(apply);
  let current = session?.user.id;
  supabase?.auth.onAuthStateChange((_event, s) => {
    const id = s?.user.id;
    if (!id || id === current) return;
    current = id;
    Purchases.logIn(id).then(({ customerInfo }) => apply(customerInfo)).catch(() => {});
  });
  try {
    const [info, offerings] = await Promise.all([Purchases.getCustomerInfo(), Purchases.getOfferings()]);
    apply(info);
    usePro.setState({ packages: offerings.current?.availablePackages ?? [], verifiedPackage: offerings.all[VERIFIED]?.monthly ?? offerings.all[VERIFIED]?.availablePackages[0] ?? null });
  } finally {
    usePro.setState({ ready: true });
  }
}

/** Returns true when the purchase went through; false when the user cancelled. */
export async function buy(pkg: PurchasesPackage) {
  try {
    const { customerInfo } = await Purchases.purchasePackage(pkg);
    apply(customerInfo);
    return true;
  } catch (e) {
    if ((e as { userCancelled?: boolean }).userCancelled) return false;
    throw e;
  }
}

export async function restore() {
  const info = await Purchases.restorePurchases();
  apply(info);
  return owner || freeUntil > Date.now() || !!info.entitlements.active[ENTITLEMENT];
}

/** Long date like "March 10, 2027". */
export const longDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });

/** What the free launch Pro says, used here and in Settings / the Pro page. Nothing is charged when it ends (no card is taken). */
export function freeProText(f: FreePro) {
  return f.kind === 'first50'
    ? { title: "You're one of Chompo's first 50!", body: `As a thank-you, Chompo Pro is free for you for 3 months, until ${longDate(f.until)}.` }
    : { title: 'Chompo Grand Opening 🎉', body: `To celebrate our launch, Chompo Pro is free for your first month, until ${longDate(f.until)}.` };
}
