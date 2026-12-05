import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { MealResult } from '@/components/meal-result';
import { Screen } from '@/components/screen';
import { Button, Field, T } from '@/components/ui';
import { Colors } from '@/constants/theme';
import * as Speech from 'expo-speech';

import { type MealEstimate, aiConfigured, estimateText } from '@/lib/ai';
import { assistantMeal } from '@/lib/assistant';
import { dayKey, guessMeal } from '@/lib/dates';
import { totals, useStore } from '@/lib/store';
import { useVoice } from '@/lib/voice';
import { errText } from '@/lib/errors';

type Logged = { day: string; id: string; name: string; kcal: number; left: number };

/**
 * "I had a turkey sandwich and an apple": say it (or type it) and AI splits it into foods with calories.
 * Siri and Google Assistant open this with ?log=banana: it is estimated and logged straight away, with Undo.
 */
export default function VoiceLog() {
  const { say, log, meal } = useLocalSearchParams<{ say?: string; log?: string; meal?: string }>();
  const addEntry = useStore((s) => s.addEntry);
  const removeEntry = useStore((s) => s.removeEntry);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<MealEstimate | null>(null);
  const [logged, setLogged] = useState<Logged | null>(null);

  const estimate = async (what: string, auto = false) => {
    if (!what.trim()) return;
    setBusy(true); setError(''); setLogged(null);
    try {
      const r = await estimateText(what);
      if (auto && r.items.length) logNow(r); else setResult(r);
    } catch (e) { setError(errText(e, 'That did not work. Try again.')); }
    setBusy(false);
  };

  // Logged from Siri / Google Assistant: add it, say it out loud, and offer Undo.
  const logNow = (r: MealEstimate) => {
    const sum = r.items.reduce((a, i) => ({ kcal: a.kcal + i.kcal, p: a.p + i.protein, c: a.c + i.carbs, f: a.f + i.fat, fb: a.fb + (i.fiber ?? 0) }), { kcal: 0, p: 0, c: 0, f: 0, fb: 0 });
    const name = r.meal_name || r.items.map((i) => i.name).join(', ') || 'Meal';
    const day = dayKey();
    addEntry({ name, ...sum, meal: assistantMeal(meal) ?? guessMeal(), src: 'manual' });
    const s = useStore.getState();
    const today = s.days[day] ?? [];
    const left = Math.round(s.targets.kcal - totals(today).kcal);
    const kcal = Math.round(sum.kcal);
    setLogged({ day, id: today[today.length - 1]?.id ?? '', name, kcal, left });
    Speech.speak(`Logged ${name}, ${kcal} calories. ${left >= 0 ? `${left} left today.` : `${-left} over today.`}`, { rate: 0.95 });
  };

  const voice = useVoice({ onFinal: (t) => estimate(t) });
  useEffect(() => {
    const what = log || say;
    if (what) { voice.setText(what); estimate(what, !!log && aiConfigured); }
  }, [say, log]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { Speech.stop(); }, []);

  const pulse = useSharedValue(1);
  useEffect(() => { pulse.value = voice.listening ? withRepeat(withTiming(1.15, { duration: 600 }), -1, true) : withTiming(1); }, [voice.listening, pulse]);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  return (
    <Screen edges={[]} bg={Colors.surface}>
      <T variant="h2">Log by voice</T>
      {logged && (
        <View style={{ gap: 12, paddingVertical: 8 }}>
          <T style={{ fontSize: 44, textAlign: 'center' }}>✅</T>
          <T variant="h3" style={{ textAlign: 'center' }}>Logged {logged.name}</T>
          <T variant="num" style={{ fontSize: 22, textAlign: 'center' }}>{logged.kcal} kcal</T>
          <T variant="muted" style={{ textAlign: 'center' }}>{logged.left >= 0 ? `${logged.left} calories left today` : `${-logged.left} calories over today`}</T>
          <Button title="Done" kind="primary" onPress={() => router.back()} />
          <Button title="Undo" kind="ghost" onPress={() => { Speech.stop(); if (logged.id) removeEntry(logged.day, logged.id); setLogged(null); voice.setText(logged.name); }} />
        </View>
      )}
      {!result && !logged && (
        <>
          <T variant="muted">Tap the mic and say what you ate, like “two eggs on toast and a latte”.</T>
          <View style={{ alignItems: 'center', paddingVertical: 12 }}>
            <Pressable onPress={voice.listening ? voice.stop : voice.start} accessibilityLabel={voice.listening ? 'Stop listening' : 'Start listening'}>
              <Animated.View style={[{ width: 120, height: 120, borderRadius: 60, backgroundColor: voice.listening ? Colors.warn : Colors.accent, alignItems: 'center', justifyContent: 'center' }, ring]}>
                <T style={{ fontSize: 44 }}>🎙️</T>
              </Animated.View>
            </Pressable>
            <T variant="muted" style={{ marginTop: 10 }}>{voice.listening ? 'Listening… tap to stop' : 'Tap to talk'}</T>
          </View>
          <Field label="Or type it" value={voice.text} onChangeText={voice.setText} placeholder="Chicken salad and a diet coke" multiline />
          <Button title={busy ? 'Working it out…' : 'Estimate calories'} kind="primary" disabled={busy || !voice.text.trim() || !aiConfigured} onPress={() => estimate(voice.text)}
            icon={busy ? <ActivityIndicator color={Colors.accentInk} /> : undefined} />
        </>
      )}
      {!!(error || voice.error) && <T style={{ color: Colors.warn }}>{error || voice.error}</T>}
      {result && (
        <MealResult result={result} onChange={setResult} onReset={() => { setResult(null); voice.setText(''); }}
          onAdd={(name, sum, meal) => { addEntry({ name, ...sum, meal, src: 'manual' }); router.back(); }} />
      )}
    </Screen>
  );
}
