import { Circle, Gauge, HStack, Rectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { clipShape, containerBackground, font, foregroundStyle, frame, gaugeStyle, tint, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

import { emptyStreak, emptyWeight, type StreakProps, type WeightProps } from './types';

// iPhone Home Screen and Lock Screen widgets for goal weight and the daily streak.
// These run inside iOS, not in the app, so they only use the values passed in and plain colors.

/** Goal weight: a small glass of liquid that empties as you get closer, like the Progress page. */
export const WeightWidget = createWidget<WeightProps>('ChompoWeight', (p, env) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#F3E4CE' : '#4A2E1C';
  const bg = dark ? '#1E140D' : '#E2CEB1';
  const glass = dark ? '#3A2A1E' : '#F3E7D6';
  const liquid = dark ? '#D9AE7E' : '#A8714A';
  const word = p.losing ? 'lost' : 'gained';
  const sub = !p.ready ? 'Log your weight' : p.reached ? 'Goal reached 🎉' : `${p.left} ${p.unit} to go`;
  const url = widgetURL(p.ready ? 'chompo://weight-progress' : 'chompo://weight');
  const fam = env.widgetFamily;

  if (fam === 'accessoryInline') {
    return <Text modifiers={[url]}>{p.ready ? `${p.done} ${p.unit} ${word} · ${sub}` : 'Chompo: log your weight'}</Text>;
  }
  if (fam === 'accessoryCircular') {
    return (
      <Gauge value={p.pct} min={0} max={1} currentValueLabel={<Text>{p.ready ? p.done : '–'}</Text>} modifiers={[gaugeStyle('circularCapacity'), url]}>
        <Text>{p.unit}</Text>
      </Gauge>
    );
  }
  if (fam === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" modifiers={[url]}>
        <Text modifiers={[font({ weight: 'bold', size: 15 })]}>{p.ready ? `${p.done} ${p.unit} ${word}` : 'Goal weight'}</Text>
        <Text modifiers={[font({ size: 12 })]}>{p.ready ? `${sub} · goal ${p.goal}` : sub}</Text>
      </VStack>
    );
  }

  const D = fam === 'systemMedium' ? 112 : 96;
  const circle = (
    <ZStack modifiers={[frame({ width: D, height: D })]}>
      <ZStack alignment="bottom" modifiers={[frame({ width: D, height: D }), clipShape('circle')]}>
        <Circle modifiers={[foregroundStyle(glass)]} />
        <Rectangle modifiers={[foregroundStyle(liquid), frame({ width: D, height: Math.max(0, Math.min(1, p.ready ? p.fill : 1)) * D })]} />
      </ZStack>
      <VStack spacing={0}>
        <Text modifiers={[font({ weight: 'heavy', size: D > 100 ? 28 : 24, design: 'rounded' }), foregroundStyle(ink)]}>{p.ready ? p.done : '–'}</Text>
        <Text modifiers={[font({ weight: 'semibold', size: 11 }), foregroundStyle(ink)]}>{`${p.unit} ${word}`}</Text>
      </VStack>
    </ZStack>
  );

  if (fam === 'systemMedium') {
    return (
      <HStack spacing={16} modifiers={[containerBackground(bg, 'widget'), url]}>
        {circle}
        <VStack alignment="leading" spacing={4}>
          <Text modifiers={[font({ weight: 'semibold', size: 13 }), foregroundStyle(ink)]}>Goal weight</Text>
          <Text modifiers={[font({ weight: 'bold', size: 20, design: 'rounded' }), foregroundStyle(ink)]}>{sub}</Text>
          {p.ready ? <Text modifiers={[font({ size: 12 }), foregroundStyle(ink)]}>{`Start ${p.start} · Now ${p.now} · Goal ${p.goal} ${p.unit}`}</Text> : null}
          {p.ready ? <Text modifiers={[font({ size: 12 }), foregroundStyle(ink)]}>{`${Math.round(p.pct * 100)}% of the way`}</Text> : null}
        </VStack>
        <Spacer />
      </HStack>
    );
  }
  return (
    <VStack spacing={6} modifiers={[containerBackground(bg, 'widget'), url]}>
      {circle}
      <Text modifiers={[font({ weight: 'semibold', size: 12 }), foregroundStyle(ink)]}>{sub}</Text>
    </VStack>
  );
}, emptyWeight);

/** Daily streak: days in a row with a logged meal. */
export const StreakWidget = createWidget<StreakProps>('ChompoStreak', (p, env) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#F3E4CE' : '#4A2E1C';
  const bg = dark ? '#1E140D' : '#E2CEB1';
  const accent = dark ? '#E9A56B' : '#B5562C';
  const days = p.current === 1 ? 'day' : 'days';
  const nudge = p.today ? 'Logged today ✓' : p.current > 0 ? 'Log a meal to keep it' : 'Log a meal to start';
  const url = widgetURL('chompo://today');
  const fam = env.widgetFamily;

  if (fam === 'accessoryInline') return <Text modifiers={[url]}>{`🔥 ${p.current} ${days} streak`}</Text>;
  if (fam === 'accessoryCircular') {
    return (
      <VStack spacing={0} modifiers={[url]}>
        <Text modifiers={[font({ size: 14 })]}>🔥</Text>
        <Text modifiers={[font({ weight: 'bold', size: 20, design: 'rounded' })]}>{String(p.current)}</Text>
      </VStack>
    );
  }
  if (fam === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" modifiers={[url]}>
        <Text modifiers={[font({ weight: 'bold', size: 15 })]}>{`🔥 ${p.current} ${days} streak`}</Text>
        <Text modifiers={[font({ size: 12 })]}>{nudge}</Text>
      </VStack>
    );
  }
  return (
    <VStack spacing={2} modifiers={[containerBackground(bg, 'widget'), url]}>
      <HStack>
        <Text modifiers={[font({ weight: 'semibold', size: 13 }), foregroundStyle(ink)]}>Streak</Text>
        <Spacer />
        <Text modifiers={[font({ size: 12 }), foregroundStyle(ink)]}>{`Best ${p.best}`}</Text>
      </HStack>
      <Spacer />
      <Text modifiers={[font({ size: 30 })]}>🔥</Text>
      <Text modifiers={[font({ weight: 'heavy', size: 40, design: 'rounded' }), foregroundStyle(accent)]}>{String(p.current)}</Text>
      <Text modifiers={[font({ weight: 'semibold', size: 13 }), foregroundStyle(ink)]}>{`${days} in a row`}</Text>
      <Spacer />
      <Text modifiers={[font({ size: 11 }), foregroundStyle(ink)]}>{p.freezes > 0 ? `${nudge} · ❄️ ${p.freezes}` : nudge}</Text>
    </VStack>
  );
}, emptyStreak);
