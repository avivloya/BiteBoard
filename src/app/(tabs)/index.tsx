import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { BiteyAvatar } from '@/components/bitey-avatar';
import { Press } from '@/components/press';
import { RecipeCard } from '@/components/recipe-card';
import { refreshSocial } from '@/components/social';
import { StoriesRow, useAddStory } from '@/components/stories';
import { loadStories } from '@/lib/stories';
import { LIBRARY } from '@/data/recipes';
import { ensureSession, forYouPosts, socialConfigured } from '@/lib/social';
import { useSocial } from '@/lib/social-store';
import { Fold } from '@/components/fold';
import { LogToolsButton } from '@/components/log-tools';
import { MealResult } from '@/components/meal-result';
import { MacroBar, Ring } from '@/components/ring';
import { Row, Screen } from '@/components/screen';
import { Button, Field, Panel, Segmented, T } from '@/components/ui';
import { TourTarget } from '@/components/tour';
import { WeightChart } from '@/components/weight-chart';
import { Colors } from '@/constants/theme';
import { isImperial } from '@/constants/app';
import { type MealEstimate, aiConfigured, estimateText } from '@/lib/ai';
import { goalDate, niceDate } from '@/lib/goal-date';
import { fiberGoal, kgToLb } from '@/lib/plan';
import { dayKey, guessMeal, shiftDay } from '@/lib/dates';
import { totals, useStore } from '@/lib/store';
import { streakInfo } from '@/lib/streak';
import { useVoice } from '@/lib/voice';
import { myXp } from '@/lib/xp';
import { MEALS, type Meal } from '@/lib/types';
import { useShallow } from 'zustand/react/shallow';
import { errText } from '@/lib/errors';

/**
 * Today (simplify pass 2026-12-06): the first screen. Calories left with one big Snap a meal button,
 * then the food log and meals that fit what's left. Home and the old Tracker tab are merged into this.
 */
export default function Today() {
  const { targets, days, addEntry, removeEntry, weights, profile, water, addWater } = useStore(useShallow((s) => ({ targets: s.targets, days: s.days, addEntry: s.addEntry, removeEntry: s.removeEntry, weights: s.weights, profile: s.profile, water: s.water, addWater: s.addWater })));
  const [day, setDay] = useState(dayKey());
  const [adding, setAdding] = useState(false);
  const entries = days[day] ?? [];
  const t = totals(entries);
  const over = t.kcal > targets.kcal;
  const streak = streakInfo(days);
  const label = day === dayKey() ? 'Today' : day === shiftDay(dayKey(), -1) ? 'Yesterday' : day;
  const isToday = day === dayKey();
  const left = Math.round(targets.kcal - t.kcal);
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  // Posts from people you follow (when signed in), then library ideas that fit what's left today.
  const forYou = useSocial((s) => s.forYou);
  const addStory = useAddStory();
  const load = useCallback(() => {
    if (!socialConfigured) return Promise.resolve();
    return ensureSession()
      .then(async (id) => {
        useSocial.getState().set({ userId: id, forYou: await forYouPosts(id, 12) });
        // People you follow (for the stories row) and everyone's live stories.
        if (!useSocial.getState().me) await refreshSocial(id).catch(() => {});
        await loadStories().catch(() => {});
      })
      .catch(() => {});
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const meal = guessMeal();
  const ideas = useMemo(() => {
    const fits = (k: number) => k > 0 && k <= Math.max(250, left);
    return [
      ...forYou.filter((r) => fits(r.kcal)).slice(0, 4),
      ...LIBRARY.filter((r) => fits(r.kcal) && (r.cat === meal || r.cat === 'Snack')),
    ].slice(0, 8);
  }, [forYou, left, meal]);

  return (
    <Screen onRefresh={load}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flexShrink: 1 }}>
          <T variant="muted" style={{ fontWeight: '600' }}>{hello}{profile?.name ? `, ${profile.name}` : ''}</T>
          <Row style={{ flexWrap: 'nowrap' }}>
            <T variant="title">{label}</T>
            <TourTarget id="tools"><LogToolsButton onQuickAdd={() => setAdding(true)} /></TourTarget>
          </Row>
          <Pressable onPress={() => router.push('/badges')} hitSlop={6}>
            <T variant="muted">🔥 {streak.current} day streak{streak.best > streak.current ? ` · best ${streak.best}` : ''} · Level {myXp().level} ›</T>
          </Pressable>
        </View>
        <Row>
          <Button title="‹" onPress={() => setDay(shiftDay(day, -1))} />
          <Button title="›" disabled={day >= dayKey()} onPress={() => setDay(shiftDay(day, 1))} />
        </Row>
      </Row>

      {isToday && <StoriesRow onAdd={addStory} />}

      <Panel style={{ alignItems: 'center' }}>
        <Ring value={t.kcal} max={targets.kcal}>
          <T variant="num" style={{ fontSize: 32 }}>{Math.round(Math.abs(targets.kcal - t.kcal))}</T>
          <T variant="muted">{over ? 'kcal over' : 'kcal left'}</T>
          <T variant="num" style={{ fontSize: 11, color: Colors.muted }}>{Math.round(t.kcal)} of {targets.kcal}</T>
        </Ring>
        <TourTarget id="snap" style={{ alignSelf: 'stretch' }}><SnapButton /></TourTarget>
        <Pressable onPress={() => setAdding((v) => !v)} accessibilityRole="button" hitSlop={6} style={{ paddingVertical: 4, paddingHorizontal: 12 }}>
          <T variant="muted" style={{ fontWeight: '700' }}>{adding ? 'Close quick add' : '+ Quick add calories'}</T>
        </Pressable>
        {adding && <View style={{ alignSelf: 'stretch' }}><QuickAdd onAdd={(e) => { addEntry({ ...e, src: 'manual' }, day); setAdding(false); }} /></View>}
        <View style={{ alignSelf: 'stretch', gap: 10 }}>
          <MacroBar label="Protein" value={t.p} goal={targets.p} color={Colors.protein} />
          <MacroBar label="Carbs" value={t.c} goal={targets.c} color={Colors.carbs} />
          <MacroBar label="Fat" value={t.f} goal={targets.f} color={Colors.fat} />
          <MacroBar label="Fiber" value={t.fb} goal={fiberGoal(targets.kcal)} color={Colors.fiber} />
        </View>
      </Panel>

      <Fold id="foodlog" title="Food log" meta={entries.length ? `${entries.length} item${entries.length === 1 ? '' : 's'} · ${Math.round(t.kcal)} kcal` : 'Nothing logged'}>
        {entries.length ? MEALS.map((m) => {
          const xs = entries.filter((e) => e.meal === m);
          if (!xs.length) return null;
          return (
            <View key={m} style={{ gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="muted" style={{ fontWeight: '700' }}>{m}</T>
                <T variant="num">{Math.round(xs.reduce((a, e) => a + e.kcal, 0))} kcal</T>
              </Row>
              {xs.map((e) => (
                <Row key={e.id} style={{ backgroundColor: Colors.surface2, borderRadius: 12, padding: 12, flexWrap: 'nowrap' }}>
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '600' }} numberOfLines={1}>{e.name}</T>
                    <T variant="num" style={{ fontSize: 12, color: Colors.muted }}>{Math.round(e.kcal)} kcal · {Math.round(e.p)}P {Math.round(e.c)}C {Math.round(e.f)}F</T>
                  </View>
                  <Pressable onPress={() => removeEntry(day, e.id)} hitSlop={10} accessibilityLabel={`Remove ${e.name}`}><T variant="muted">Remove</T></Pressable>
                </Row>
              ))}
            </View>
          );
        }) : <T variant="muted">Nothing logged yet. Snap a photo of your meal, log a recipe from Recipes, or quick-add calories.</T>}
      </Fold>

      {isToday && ideas.length > 0 && (
        <View style={{ gap: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="h3" style={{ fontSize: 19 }}>Meals that fit today</T>
            <Pressable onPress={() => router.navigate('/explore')} hitSlop={8}><T variant="muted" style={{ fontWeight: '600' }}>See all</T></Pressable>
          </Row>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 16 }} style={{ marginHorizontal: -16, paddingHorizontal: 16 }}>
            {ideas.map((r, i) => <View key={r.id} style={{ width: 160 }}><RecipeCard recipe={r} index={i} height={190} /></View>)}
          </ScrollView>
        </View>
      )}

      {isToday && (
        <Fold id="coach" title="AI coach" meta={`${Math.round(Math.max(0, targets.kcal - t.kcal))} kcal left`}>
          <Pressable onPress={() => router.push('/coach')} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <BiteyAvatar size={40} />
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700' }}>What should I eat next?</T>
              <T variant="muted">Ideas that fit your {Math.round(Math.max(0, targets.kcal - t.kcal))} kcal left</T>
            </View>
            <T variant="muted">›</T>
          </Pressable>
        </Fold>
      )}

      <WaterPanel glasses={water?.[day] ?? 0} onAdd={(n) => addWater(n, day)} />

      <WeekPanel days={days} weights={weights} target={targets.kcal} imperial={isImperial(profile)} />

      <WeightPanel weights={weights} goalKg={profile?.goalKg ?? 0} imperial={isImperial(profile)} />

    </Screen>
  );
}

/** The big brown Snap a meal button under calories left: the main thing Chompo does. */
function SnapButton() {
  return (
    <Press onPress={() => router.push('/snap')} accessibilityRole="button" accessibilityLabel="Snap a meal"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 18, borderRadius: 22, backgroundColor: Colors.accent,
        shadowColor: '#4a2e1c', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 4 }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: 'rgba(255,248,238,0.55)', backgroundColor: 'rgba(255,248,238,0.16)', alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke={Colors.accentInk} strokeWidth={2} strokeLinejoin="round">
          <Path d="M4 8h3l2-3h6l2 3h3v11H4z" /><Circle cx={12} cy={13} r={3.6} />
        </Svg>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontSize: 19, fontWeight: '800', color: Colors.accentInk }}>Snap a meal</T>
        <T style={{ fontSize: 13, color: Colors.accentInk, opacity: 0.85 }}>AI counts the calories for you</T>
      </View>
    </Press>
  );
}

/** Quick add: the mic opens straight away. Say what you ate and AI turns it into foods with calories; or type the numbers. */
function QuickAdd({ onAdd }: { onAdd: (e: { name: string; kcal: number; p: number; c: number; f: number; fb?: number; meal: Meal }) => void }) {
  const [name, setName] = useState('');
  const [v, setV] = useState({ kcal: '', p: '', c: '', f: '' });
  const [meal, setMeal] = useState<Meal>(guessMeal());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<MealEstimate | null>(null);
  const estimate = async (what: string) => {
    if (!what.trim() || !aiConfigured) return;
    setBusy(true); setError('');
    try { setResult(await estimateText(what)); } catch (e) { setError(errText(e, 'That did not work. Try again.')); }
    setBusy(false);
  };
  const voice = useVoice({ onFinal: estimate });
  useEffect(() => { if (aiConfigured) voice.start(); return () => voice.stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (result) {
    return (
      <MealResult result={result} onChange={setResult} onReset={() => { setResult(null); voice.setText(''); }}
        onAdd={(n, sum, m) => onAdd({ name: n, kcal: Math.round(sum.kcal), p: Math.round(sum.p), c: Math.round(sum.c), f: Math.round(sum.f), fb: Math.round(sum.fb), meal: m })} />
    );
  }
  return (
    <View style={{ gap: 10 }}>
      {aiConfigured && (
        <View style={{ gap: 8 }}>
          <Row style={{ flexWrap: 'nowrap' }}>
            <Pressable onPress={voice.listening ? voice.stop : voice.start} accessibilityRole="button" accessibilityLabel={voice.listening ? 'Stop listening' : 'Talk to log a meal'}
              style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: voice.listening ? Colors.warn : Colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <T style={{ fontSize: 24 }}>🎙️</T>
            </Pressable>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700' }}>{busy ? 'Working it out…' : voice.listening ? 'Listening… say what you ate' : 'Tap the mic and say what you ate'}</T>
              <T variant="muted" numberOfLines={3}>{voice.text || 'Like “two eggs on toast and a latte”'}</T>
            </View>
            {busy && <ActivityIndicator color={Colors.accent} />}
          </Row>
          {!!(error || voice.error) && <T style={{ color: Colors.warn }}>{error || voice.error}</T>}
          <T variant="label">Or type the numbers</T>
        </View>
      )}
      <Field label="What did you eat?" value={name} onChangeText={setName} placeholder="Coffee with oat milk" />
      <Row style={{ flexWrap: 'nowrap' }}>
        {(['kcal', 'p', 'c', 'f'] as const).map((k) => (
          <View key={k} style={{ flex: 1 }}><Field label={{ kcal: 'kcal', p: 'Protein', c: 'Carbs', f: 'Fat' }[k]} value={v[k]} onChangeText={(x) => setV({ ...v, [k]: x })} keyboardType="number-pad" /></View>
        ))}
      </Row>
      <Segmented value={meal} onChange={setMeal} options={MEALS.map((m) => ({ value: m, label: m }))} />
      <Button title="Add" kind="primary" disabled={!name.trim() || !Number(v.kcal)} onPress={() => onAdd({ name: name.trim(), kcal: Number(v.kcal), p: Number(v.p) || 0, c: Number(v.c) || 0, f: Number(v.f) || 0, meal })} />
    </View>
  );
}

const WATER_GOAL = 8;

/** Glasses of water today (250 ml each), with a goal of 8. */
function WaterPanel({ glasses, onAdd }: { glasses: number; onAdd: (n: number) => void }) {
  return (
    <Fold id="water" title="💧 Water" meta={`${glasses} of ${WATER_GOAL} glasses`}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontSize: 22, fontWeight: '800' }}>{glasses} <T variant="muted">of {WATER_GOAL} glasses</T></T>
        </View>
        <Button title="−" onPress={() => onAdd(-1)} disabled={glasses <= 0} />
        <Button title="+ Glass" kind="primary" onPress={() => onAdd(1)} />
      </Row>
      <Row style={{ gap: 4, flexWrap: 'nowrap' }}>
        {Array.from({ length: WATER_GOAL }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i < glasses ? Colors.ink : Colors.surface2 }} />
        ))}
      </Row>
    </Fold>
  );
}

/** The last 7 days at a glance: average calories, days on target and weight change. */
function WeekPanel({ days, weights, target, imperial }: { days: Record<string, { kcal: number }[]>; weights: Record<string, number>; target: number; imperial: boolean }) {
  const week = Array.from({ length: 7 }, (_, i) => shiftDay(dayKey(), -i));
  const logged = week.map((d) => (days[d] ?? []).reduce((a, e) => a + e.kcal, 0)).filter((k) => k > 0);
  if (!logged.length) return null;
  const avg = Math.round(logged.reduce((a, k) => a + k, 0) / logged.length);
  const onTarget = logged.filter((k) => k <= target).length;
  const inWeek = Object.keys(weights).filter((d) => d >= week[6]).sort();
  const before = Object.keys(weights).filter((d) => d < week[6]).sort().pop();
  const first = before ?? inWeek[0];
  const last = inWeek[inWeek.length - 1];
  const change = first && last && first !== last ? (weights[last] - weights[first]) * (imperial ? 2.20462 : 1) : null;
  const unit = imperial ? 'lb' : 'kg';
  return (
    <Fold id="week" title="Your week" meta={`${avg} avg kcal`}>
      <Row style={{ flexWrap: 'nowrap' }}>
        {[
          [`${avg}`, 'avg kcal a day'],
          [`${onTarget} of ${logged.length}`, 'days on target'],
          [change === null ? '–' : `${change > 0 ? '+' : ''}${Math.round(change * 10) / 10} ${unit}`, 'weight change'],
        ].map(([v, l]) => (
          <View key={l} style={{ flex: 1 }}>
            <T variant="num" style={{ fontSize: 18 }}>{v}</T>
            <T variant="muted" style={{ fontSize: 12 }}>{l}</T>
          </View>
        ))}
      </Row>
    </Fold>
  );
}

function WeightPanel({ weights, goalKg, imperial }: { weights: Record<string, number>; goalKg: number; imperial: boolean }) {
  const show = (kg: number) => Math.round((imperial ? kgToLb(kg) : kg) * 10) / 10;
  const days = Object.keys(weights).sort();
  const latest = days.length ? show(weights[days[days.length - 1]]) : null;
  const pace = goalDate(weights, goalKg);
  return (
    <Fold id="weight" title="Weight" meta={latest === null ? '' : `${latest} ${imperial ? 'lb' : 'kg'}`}>
      <Pressable onPress={() => router.push('/weight')} style={{ gap: 12 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ fontSize: 28, fontWeight: '800' }}>{latest ?? '–'} <T variant="muted">{imperial ? 'lb' : 'kg'}</T></T>
          <T variant="muted">Log weight ›</T>
        </Row>
        <WeightChart points={days.slice(-30).map((d) => ({ day: d, v: show(weights[d]) }))} goal={show(goalKg)} height={100} />
        {pace && <T variant="muted">{pace.reached ? 'You reached your goal weight 🎉' : `At this pace (${Math.abs(Math.round(show(pace.perWeek) * 10) / 10)} ${imperial ? 'lb' : 'kg'} a week) you'll reach your goal by ${niceDate(pace.date)}.`}</T>}
      </Pressable>
    </Fold>
  );
}
