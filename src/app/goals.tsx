import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Row, Screen } from '@/components/screen';
import { Button, Field, Panel, T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { calcPlan, fiberGoal, KCAL_FLOOR } from '@/lib/plan';
import { useStore } from '@/lib/store';

/** Daily calorie and macro goals, opened from Settings. */
export default function Goals() {
  const profile = useStore((s) => s.profile);
  const targets = useStore((s) => s.targets);
  const setTargets = useStore((s) => s.setTargets);
  const rec = profile ? calcPlan(profile) : null;
  const [v, setV] = useState({ kcal: String(targets.kcal), p: String(targets.p), c: String(targets.c), f: String(targets.f) });
  const [err, setErr] = useState('');

  const num = (k: keyof typeof v) => Math.max(0, Math.round(Number(v[k]) || 0));
  const fromMacros = num('p') * 4 + num('c') * 4 + num('f') * 9;
  const kcal = num('kcal');
  const off = kcal > 0 && Math.abs(fromMacros - kcal) > kcal * 0.1;

  const save = () => {
    if (kcal < KCAL_FLOOR) return setErr(`Eating less than ${KCAL_FLOOR} kcal a day isn't safe without a doctor, so the lowest goal is ${KCAL_FLOOR}.`);
    if (kcal > 6000) return setErr('That goal looks too high. Try a number under 6,000 kcal.');
    setTargets({ kcal, p: num('p'), c: num('c'), f: num('f') });
    router.back();
  };

  return (
    <Screen edges={[]} bg={Colors.surface}>
      <T variant="h2">Calorie and macro goals</T>
      <T variant="muted">Your daily targets on the Tracker. Protein and carbs have 4 kcal per gram, fat has 9.</T>

      <Field label="Daily calories (kcal)" value={v.kcal} onChangeText={(x) => { setErr(''); setV({ ...v, kcal: x }); }} keyboardType="number-pad" />
      <Row style={{ flexWrap: 'nowrap' }}>
        {(['p', 'c', 'f'] as const).map((k) => (
          <View key={k} style={{ flex: 1 }}>
            <Field label={{ p: 'Protein (g)', c: 'Carbs (g)', f: 'Fat (g)' }[k]} value={v[k]} onChangeText={(x) => setV({ ...v, [k]: x })} keyboardType="number-pad" />
          </View>
        ))}
      </Row>
      <T variant="muted" style={{ color: off ? Colors.warn : Colors.muted }}>
        Your macros add up to {fromMacros.toLocaleString()} kcal{off ? `, which is far from your ${kcal.toLocaleString()} kcal goal.` : '.'}
      </T>
      <T variant="muted">Fiber goal: {fiberGoal(Number(v.kcal) || targets.kcal)} g a day (14 g for every 1,000 kcal).</T>
      {!!err && <T style={{ color: Colors.warn }}>{err}</T>}

      {rec && (
        <Panel style={{ gap: 6 }}>
          <T variant="label">Recommended for you</T>
          <T style={{ fontWeight: '700' }}>{rec.kcal.toLocaleString()} kcal · {rec.p}P · {rec.c}C · {rec.f}F</T>
          <T variant="muted" style={{ fontSize: 13 }}>Worked out from your height, weight, age, activity and goal.</T>
          <Button title="Use recommended" kind="ghost" onPress={() => { setErr(''); setV({ kcal: String(rec.kcal), p: String(rec.p), c: String(rec.c), f: String(rec.f) }); }} />
        </Panel>
      )}

      <Button title="Save goals" kind="primary" onPress={save} />
    </Screen>
  );
}
