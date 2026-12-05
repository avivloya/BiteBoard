import { router } from 'expo-router';
import { View } from 'react-native';

import { FluidCircle } from '@/components/fluid-circle';
import { Row, Screen } from '@/components/screen';
import { Button, Panel, T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { isImperial } from '@/constants/app';
import { goalDate, niceDate } from '@/lib/goal-date';
import { kgToLb } from '@/lib/plan';
import { useStore } from '@/lib/store';
import { weightProgress } from '@/lib/weight-progress';
import { useShallow } from 'zustand/react/shallow';

/** Weight lost toward your goal, shown as a glass of liquid that drains as you get closer. */
export default function WeightProgressScreen() {
  const { weights, profile } = useStore(useShallow((s) => ({ weights: s.weights, profile: s.profile })));
  const imp = isImperial(profile);
  const unit = imp ? 'lb' : 'kg';
  const show = (kg: number) => Math.round((imp ? kgToLb(kg) : kg) * 10) / 10;
  const p = weightProgress(weights, profile?.goalKg ?? 0, profile?.weightKg);
  const pace = p && !p.reached ? goalDate(weights, p.goalKg) : null;

  if (!p) {
    return (
      <Screen edges={[]} bg={Colors.surface}>
        <T variant="h2">Your progress</T>
        <T variant="muted">Log your weight to see how far you have come.</T>
        <Button title="Log weight" kind="primary" onPress={() => router.push('/weight')} />
      </Screen>
    );
  }

  const done = Math.max(0, show(p.doneKg));
  const word = p.losing ? 'lost' : 'gained';
  return (
    <Screen edges={[]} bg={Colors.surface} style={{ alignItems: 'stretch' }}>
      <T variant="h2">Your progress</T>
      <T variant="muted">The glass empties as you get closer to your goal.</T>

      <View style={{ alignItems: 'center', paddingVertical: 8 }}>
        <FluidCircle fill={p.fill}>
          <View style={{ alignItems: 'center' }}>
            <T style={{ fontSize: 44, lineHeight: 52, fontWeight: '800', color: Colors.ink }}>{`${done}`}</T>
            <T style={{ fontSize: 16, fontWeight: '700', color: Colors.ink }}>{`${unit} ${word}`}</T>
            <T style={{ fontSize: 13, color: Colors.ink, marginTop: 4 }}>{p.reached ? 'Goal reached 🎉' : `${Math.round(p.pct * 100)}% of the way`}</T>
          </View>
        </FluidCircle>
      </View>

      <Row style={{ flexWrap: 'nowrap' }}>
        {([['Start', p.startKg], ['Now', p.nowKg], ['Goal', p.goalKg]] as const).map(([l, kg]) => (
          <Panel key={l} style={{ flex: 1, padding: 12, gap: 2, backgroundColor: Colors.bg, alignItems: 'center' }}>
            <T variant="num" style={{ fontSize: 20 }}>{`${show(kg)}`}</T>
            <T variant="muted">{`${l} (${unit})`}</T>
          </Panel>
        ))}
      </Row>

      <Panel style={{ backgroundColor: Colors.bg, gap: 4 }}>
        <T style={{ fontSize: 18, fontWeight: '700' }}>{p.reached ? 'You made it to your goal weight!' : `${show(p.leftKg)} ${unit} to go`}</T>
        {pace && !pace.reached && <T variant="muted">{`At your pace (${Math.abs(show(pace.perWeek))} ${unit} a week) you'll get there by ${niceDate(pace.date)}.`}</T>}
        {p.count < 2 && <T variant="muted">Log your weight every few days and watch the glass go down.</T>}
      </Panel>

      <Button title="Log weight" kind="primary" onPress={() => router.push('/weight')} />
    </Screen>
  );
}
