import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, View } from 'react-native';

import { SUPPORT_EMAIL } from '@/constants/app';

import { Row, Screen } from '@/components/screen';
import { Verified } from '@/components/social';
import { Button, T } from '@/components/ui';
import { Colors, Radius } from '@/constants/theme';
import { buy, usePro } from '@/lib/pro';
import { PolicyLinks } from './pro';
import { useSocial } from '@/lib/social-store';
import { VERIFIED_PRICE, VERIFY_RULES } from '@/lib/verification';
import { errText } from '@/lib/errors';
import { latestRequest, sendIdForReview, type VerifyRequest } from '@/lib/verify-request';


/** Settings › Verification rules: who can get the badge, how to apply, and how it's kept or lost. */
export default function Verification() {
  const verified = !!useSocial((s) => s.me?.verified);
  const { verifiedPlan, verifiedPackage } = usePro();
  const [busy, setBusy] = useState(false);
  const [req, setReq] = useState<VerifyRequest | null | undefined>(undefined);
  useEffect(() => { latestRequest().then(setReq).catch(() => setReq(null)); }, [verifiedPlan]);
  const price = verifiedPackage ? `${verifiedPackage.product.priceString}/month` : VERIFIED_PRICE;
  // Paying starts the ID check; the badge turns on only after Chompo checks it (Aviv 2026-12-10: buy it here).
  const subscribe = async () => {
    if (!verifiedPackage) return;
    setBusy(true);
    try {
      if (await buy(verifiedPackage)) Alert.alert("You're subscribed", 'Next, send a photo of your ID below so we can check it’s really you.');
    } catch (e) {
      Alert.alert("That didn't go through", errText(e, 'Try again in a moment.'));
    } finally { setBusy(false); }
  };
  const sendId = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Allow photo access', 'Allow Chompo to use your photos in your phone settings, then try again.');
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    try {
      await sendIdForReview(res.assets[0].uri);
      setReq(await latestRequest());
      Alert.alert('Sent for review', 'We’ll check it within 7 days and answer in your Inbox. Your ID photo is private and deleted after the check.');
    } catch (e) {
      Alert.alert('Could not send it', errText(e, 'Try again in a moment.'));
    } finally { setBusy(false); }
  };
  const waiting = req?.status === 'pending';
  return (
    <Screen edges={[]} bg={Colors.surface} back={false}>
      <T variant="h2">{verified ? 'Verification' : 'Get verified'}</T>
      <T>{VERIFY_RULES.means}</T>
      {verified && (
        <Row style={{ gap: 8, padding: 12, borderRadius: Radius.md, backgroundColor: Colors.bg }}>
          <Verified on size={18} /><T style={{ fontWeight: '700' }}>Your account is verified.</T>
        </Row>
      )}
      {VERIFY_RULES.sections.map((sec) => (
        <View key={sec.title} style={{ gap: 6 }}>
          <T variant="label">{sec.title}</T>
          {sec.items.map((x) => (
            <Row key={x} style={{ alignItems: 'flex-start', flexWrap: 'nowrap', gap: 8 }}><T>•</T><T style={{ flex: 1 }}>{x}</T></Row>
          ))}
        </View>
      ))}
      <T variant="muted">{VERIFY_RULES.appeal}</T>
      {!verified && verifiedPlan && (
        <View style={{ gap: 10, padding: 14, borderRadius: Radius.md, backgroundColor: Colors.bg }}>
          <T style={{ fontWeight: '700' }}>You're on the Verified plan</T>
          {req === undefined ? <ActivityIndicator color={Colors.accent} /> : waiting ? (
            <T variant="muted">Your ID is being checked. We'll answer in your Inbox within 7 days, and the badge turns on once you pass.</T>
          ) : (
            <>
              <T variant="muted">{req?.status === 'rejected' ? 'We couldn’t verify the last photo. Send a clear photo of a government ID with the same name as your profile.' : 'Last step: send a photo of a government ID (passport, driver’s license or ID card) with the same name as your profile. Only Chompo can see it, and it’s deleted after the check.'}</T>
              <Button title={busy ? 'Sending…' : 'Send a photo of my ID'} kind="primary" onPress={sendId} disabled={busy} />
            </>
          )}
        </View>
      )}
      {!verified && !verifiedPlan && !!verifiedPackage && <Button title={`Get Verified · ${price}`} kind="primary" onPress={subscribe} disabled={busy} />}
      {!verified && <Button title="Apply for free" kind="secondary" onPress={() => (SUPPORT_EMAIL ? Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Chompo verification request')}&body=${encodeURIComponent('My username: @\nWhy I should be verified:\n')}`) : undefined)} />}
      {!verified && !verifiedPlan && !!verifiedPackage && <T variant="muted" style={{ fontSize: 11 }}>The Verified plan renews every month until cancelled. Cancel any time in your App Store or Google Play account settings.</T>}
      <PolicyLinks />
    </Screen>
  );
}
