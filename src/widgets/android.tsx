import { Box, CircularProgressIndicator, Column, LinearProgressIndicator, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, paddingAll, size, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import { emptyCalories, emptyStreak, emptyWeight, type CaloriesProps, type StreakProps, type WeightProps } from './types';

// Android Home Screen widgets (Glance). Same three as on iPhone: calories left, goal weight, streak.
// These run outside the app, so they only use the values passed in and plain colors.

export const CaloriesWidget = createWidget<CaloriesProps>('ChompoToday', (p, env) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#F3E4CE' : '#4A2E1C';
  const bg = dark ? '#1E140D' : '#E2CEB1';
  const track = dark ? '#3A2A1E' : '#F3E7D6';
  const over = p.goal > 0 && p.eaten > p.goal;
  const accent = over ? '#8a3e1c' : dark ? '#D9AE7E' : '#6B4026';
  const left = Math.round(Math.abs(p.goal - p.eaten));
  const pct = p.goal > 0 ? Math.min(1, p.eaten / p.goal) : 0;
  return (
    <Column horizontalAlignment="center" modifiers={[fillMaxSize(), background(bg), cornerRadius(24), paddingAll(12)]}>
      <Row verticalAlignment="center" modifiers={[fillMaxWidth()]}>
        <Text color={ink} style={{ fontSize: 13, fontWeight: "bold" }}>Chompo</Text>
        <Spacer modifiers={[width(8)]} />
        <Text color={ink} style={{ fontSize: 13 }}>{`🔥 ${p.streak}`}</Text>
      </Row>
      <Spacer modifiers={[height(6)]} />
      <Box contentAlignment="center" modifiers={[size(96, 96)]}>
        <CircularProgressIndicator progress={pct} color={accent} trackColor={track} modifiers={[size(96, 96)]} />
        <Column horizontalAlignment="center">
          <Text color={accent} style={{ fontSize: 24, fontWeight: "bold" }}>{String(left)}</Text>
          <Text color={ink} style={{ fontSize: 11 }}>{over ? 'kcal over' : 'kcal left'}</Text>
        </Column>
      </Box>
      <Spacer modifiers={[height(6)]} />
      <Text color={ink} style={{ fontSize: 11 }}>{`${Math.round(p.eaten)} of ${Math.round(p.goal)} eaten`}</Text>
    </Column>
  );
}, emptyCalories);

export const WeightWidget = createWidget<WeightProps>('ChompoWeight', (p, env) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#F3E4CE' : '#4A2E1C';
  const bg = dark ? '#1E140D' : '#E2CEB1';
  const glass = dark ? '#3A2A1E' : '#F3E7D6';
  const liquid = dark ? '#D9AE7E' : '#A8714A';
  const D = 96;
  const fill = Math.max(0, Math.min(1, p.ready ? p.fill : 1));
  const sub = !p.ready ? 'Log your weight' : p.reached ? 'Goal reached 🎉' : `${p.left} ${p.unit} to go`;
  return (
    <Column horizontalAlignment="center" modifiers={[fillMaxSize(), background(bg), cornerRadius(24), paddingAll(12)]}>
      <Text color={ink} style={{ fontSize: 13, fontWeight: "bold" }}>Goal weight</Text>
      <Spacer modifiers={[height(6)]} />
      <Box contentAlignment="center" modifiers={[size(D, D)]}>
        <Box contentAlignment="bottomCenter" modifiers={[size(D, D), cornerRadius(D / 2), background(glass)]}>
          {fill > 0.01 ? <Box modifiers={[size(D, Math.round(D * fill)), background(liquid)]} /> : null}
        </Box>
        <Column horizontalAlignment="center">
          <Text color={ink} style={{ fontSize: 24, fontWeight: "bold" }}>{p.ready ? p.done : '–'}</Text>
          <Text color={ink} style={{ fontSize: 11 }}>{`${p.unit} ${p.losing ? 'lost' : 'gained'}`}</Text>
        </Column>
      </Box>
      <Spacer modifiers={[height(6)]} />
      <Text color={ink} style={{ fontSize: 12, fontWeight: "bold" }}>{sub}</Text>
    </Column>
  );
}, emptyWeight);

export const StreakWidget = createWidget<StreakProps>('ChompoStreak', (p, env) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const ink = dark ? '#F3E4CE' : '#4A2E1C';
  const bg = dark ? '#1E140D' : '#E2CEB1';
  const accent = dark ? '#E9A56B' : '#8a3e1c';
  const track = dark ? '#3A2A1E' : '#F3E7D6';
  const days = p.current === 1 ? 'day' : 'days';
  const nudge = p.today ? 'Logged today ✓' : p.current > 0 ? 'Log a meal to keep it' : 'Log a meal to start';
  return (
    <Column horizontalAlignment="center" modifiers={[fillMaxSize(), background(bg), cornerRadius(24), paddingAll(12)]}>
      <Text color={ink} style={{ fontSize: 13, fontWeight: "bold" }}>{`Streak · best ${p.best}`}</Text>
      <Spacer modifiers={[height(4)]} />
      <Text color={ink} style={{ fontSize: 28 }}>🔥</Text>
      <Text color={accent} style={{ fontSize: 36, fontWeight: "bold" }}>{String(p.current)}</Text>
      <Text color={ink} style={{ fontSize: 12 }}>{`${days} in a row`}</Text>
      <Spacer modifiers={[height(6)]} />
      <LinearProgressIndicator progress={p.best > 0 ? Math.min(1, p.current / p.best) : 0} color={accent} trackColor={track} modifiers={[fillMaxWidth()]} />
      <Spacer modifiers={[height(4)]} />
      <Text color={ink} style={{ fontSize: 11 }}>{nudge}</Text>
    </Column>
  );
}, emptyStreak);
