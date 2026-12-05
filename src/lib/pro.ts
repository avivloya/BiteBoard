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

type ProState = { isPro: boolean; packages: PurchasesPackage[]; ready: boolean; verifiedPlan: boolean; verifiedPackage: PurchasesPackage | null };
export const usePro = create<ProState>()(() => ({ isPro: false, packages: [], ready: false, verifiedPlan: false, verifiedPackage: null }));

// Chompo's owner accounts always have Pro, with no purchase (Aviv, 2026-12-05). The AI server checks the same list
// (supabase/functions/ai), so nobody else can give themselves Pro by changing the app.
export const OWNER_IDS = new Set(['33217767-61eb-4acd-a939-7a09b9226e0a']);
let owner = false;
let storePro = false;
const sync = () => usePro.setState({ isPro: owner || storePro });

const apply = (info: CustomerInfo) => {
  storePro = !!info.entitlements.active[ENTITLEMENT];
  usePro.setState({ verifiedPlan: !!info.entitlements.active[VERIFIED] });
  sync();
};

let watching = false;
function watchOwner() {
  if (watching || !supabase) return;
  watching = true;
  const check = (id?: string | null) => { owner = !!id && OWNER_IDS.has(id); sync(); };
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
  return owner || !!info.entitlements.active[ENTITLEMENT];
}
