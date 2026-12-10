import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Button, T } from '@/components/ui';
import { PRIVACY_URL, REFUND_URL, TERMS_URL } from '@/constants/app';
import { Colors, Radius } from '@/constants/theme';
import { buy, freeProText, proConfigured, restore, usePro } from '@/lib/pro';
import { FREE_LIMITS } from '@/lib/store';
import { errText } from '@/lib/errors';

const PERKS = [
  ['Unlimited photo scans', `Free plan: ${FREE_LIMITS.scans} a week`],
  ['Unlimited AI recipes', `Free plan: ${FREE_LIMITS.recipes} a week`],
  ['Every logging tool', 'Live camera, Say it, Menu scan, Portion guide and All tools'],
  ['Chat with Bitey', 'Your AI helper and "What to eat" meal coach'],
  ['Weight trends', 'Full history and goal chart'],
  ['Support an indie app', 'Helps keep Chompo growing'],
];

/** How often it renews, shown next to every price (Apple 3.1.2: price and length must be clear). */
const PER: Record<string, string> = { ANNUAL: ' a year', SIX_MONTH: ' every 6 months', THREE_MONTH: ' every 3 months', TWO_MONTH: ' every 2 months', MONTHLY: ' a month', WEEKLY: ' a week', LIFETIME: ' once' };
const per = (p: { packageType: string }) => PER[p.packageType] ?? '';

export default function Pro() {
  const { isPro, packages, ready, free } = usePro();
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);

  const purchase = async () => {
    const pkg = packages[selected];
    if (!pkg) return;
    setBusy(true);
    try {
      if (await buy(pkg)) router.back();
    } catch (e) {
      Alert.alert('Purchase failed', errText(e, 'Try again.'));
    }
    setBusy(false);
  };

  return (
    <Screen edges={[]} bg={Colors.surface}>
      <View style={{ backgroundColor: Colors.accent, borderRadius: 24, padding: 24, gap: 6 }}>
        <T style={{ color: Colors.accentInk, fontSize: 13, fontWeight: '700', letterSpacing: 1 }}>CHOMPO PRO</T>
        <T style={{ color: Colors.accentInk, fontSize: 30, fontWeight: '800', letterSpacing: -1 }}>{isPro ? "You're Pro. Thank you!" : 'Get more from Chompo'}</T>
      </View>
      {free && <T style={{ fontWeight: '700' }}>{`${freeProText(free).body} No card needed and nothing is charged when it ends.`}</T>}
      <View style={{ gap: 12 }}>
        {PERKS.map(([title, sub]) => (
          <View key={title}>
            <T style={{ fontWeight: '700' }}>✓ {title}</T>
            <T variant="muted">{sub}</T>
          </View>
        ))}
      </View>

      {!proConfigured ? (
        <T variant="muted">Chompo Pro isn't available on this phone yet. Your free photo scans and AI recipes come back every week.</T>
      ) : !ready ? (
        <ActivityIndicator color={Colors.accent} />
      ) : isPro ? null : packages.length === 0 ? (
        <T variant="muted">No plans are available right now. Try again later.</T>
      ) : (
        <View style={{ gap: 10 }}>
          {packages.map((p, i) => (
            <Pressable key={p.identifier} onPress={() => setSelected(i)} accessibilityRole="radio" accessibilityState={{ selected: i === selected }} accessibilityLabel={`${p.product.title || p.packageType}, ${p.product.priceString}`}
              style={{ borderWidth: 1.5, borderColor: i === selected ? Colors.accent : Colors.line, borderRadius: Radius.md, padding: 14, backgroundColor: Colors.bg }}>
              <T style={{ fontWeight: '700' }}>{p.product.title || p.packageType}</T>
              <T variant="muted">{p.product.priceString}{per(p)}</T>
            </Pressable>
          ))}
          <Button title={busy ? 'Processing…' : packages[selected] ? `Subscribe · ${packages[selected].product.priceString}${per(packages[selected])}` : 'Subscribe'} kind="primary" disabled={busy} onPress={purchase} />
        </View>
      )}
      {proConfigured && (
        <Button title="Restore purchases" kind="ghost" onPress={async () => {
          try { Alert.alert((await restore()) ? 'Pro restored' : 'No Pro subscription found on this account'); } catch (e) { Alert.alert('Restore failed', errText(e, '')); }
        }} />
      )}
      {proConfigured && <T variant="muted" style={{ fontSize: 11 }}>You pay the price shown, charged to your App Store or Google Play account. It renews automatically at the same price unless you cancel at least 24 hours before the period ends. Cancel any time in your store account settings. No hidden fees. Refunds are handled by Apple or Google, see our refund policy.</T>}
      <PolicyLinks />
    </Screen>
  );
}

/** Apple and Google want the terms and privacy policy linked right where people subscribe. */
export function PolicyLinks() {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18 }}>
      <Pressable onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)} accessibilityRole="link" hitSlop={8}>
        <T variant="muted" style={{ fontSize: 12, textDecorationLine: 'underline' }}>Terms of use</T>
      </Pressable>
      <Pressable onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)} accessibilityRole="link" hitSlop={8}>
        <T variant="muted" style={{ fontSize: 12, textDecorationLine: 'underline' }}>Privacy policy</T>
      </Pressable>
      <Pressable onPress={() => WebBrowser.openBrowserAsync(REFUND_URL)} accessibilityRole="link" hitSlop={8}>
        <T variant="muted" style={{ fontSize: 12, textDecorationLine: 'underline' }}>Refunds</T>
      </Pressable>
    </View>
  );
}
