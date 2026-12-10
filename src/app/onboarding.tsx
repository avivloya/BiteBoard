import { router, useLocalSearchParams } from 'expo-router';
import { proAfterSignup } from '@/components/pro-nudge';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { LangPicker } from '@/components/lang-picker';
import { Logo } from '@/components/logo';
import { Row, Screen } from '@/components/screen';
import { Button, Check, Field, Panel, Segmented, T } from '@/components/ui';
import * as WebBrowser from 'expo-web-browser';
import { Colors, Radius } from '@/constants/theme';
import { DEFAULT_UNITS, PRIVACY_URL, TERMS_URL } from '@/constants/app';
import { ACTIVITY, PACE, calcPlan, kgToLb, lbToKg, minHealthyKg } from '@/lib/plan';
import { ensureSession, handleProblem, saveProfile, socialConfigured, typedHandle } from '@/lib/social';
import { useHandleCheck } from '@/lib/use-handle-check';
import { refreshSocial } from '@/components/social';
import { useSocial } from '@/lib/social-store';
import { useStore } from '@/lib/store';
import type { Profile, Sex } from '@/lib/types';
import { errText } from '@/lib/errors';

type Draft = Partial<Profile> & { units: 'metric' | 'imperial' };
const fmt = (n?: number) => (n ? String(Math.round(n * 10) / 10) : '');

export default function Onboarding() {
  const editing = useLocalSearchParams<{ edit?: string }>().edit === '1';
  const saved = useStore((s) => s.profile);
  const finish = useStore((s) => s.finishOnboarding);
  const [step, setStep] = useState(editing ? 1 : 0);
  const [d, setD] = useState<Draft>(saved ? { ...saved } : { units: DEFAULT_UNITS, activity: 1.375, pace: 0.5 });
  // Signed back in to an old account: fill in its name and username.
  const me = useSocial((s) => s.me);
  useEffect(() => { if (me && !editing) setD((x) => ({ ...x, name: x.name || me.name, handle: me.handle })); }, [me?.id]);
  const [error, setError] = useState('');
  // Consents (never pre-ticked). Editing an existing plan already agreed to them.
  const [agree, setAgree] = useState(editing);
  const [healthOk, setHealthOk] = useState(editing);
  const [checking, setChecking] = useState(false);
  const imp = d.units === 'imperial';
  const handleCheck = useHandleCheck(d.handle ?? '', me?.id, me?.handle);

  // Raw text for numeric inputs, so typing "5." or switching units doesn't fight the user.
  const [age, setAge] = useState(fmt(d.age));
  const [cm, setCm] = useState(fmt(d.heightCm));
  const [ft, setFt] = useState(d.heightCm ? String(Math.floor(d.heightCm / 2.54 / 12)) : '');
  const [inch, setInch] = useState(d.heightCm ? String(Math.round(d.heightCm / 2.54 - Math.floor(d.heightCm / 2.54 / 12) * 12)) : '');
  const [w, setW] = useState(d.weightKg ? fmt(imp ? kgToLb(d.weightKg) : d.weightKg) : '');
  const [goal, setGoal] = useState(d.goalKg ? fmt(imp ? kgToLb(d.goalKg) : d.goalKg) : '');

  const next = () => { setError(''); setStep((s) => s + 1); };
  const back = () => { setError(''); if (editing && step === 1) router.back(); else setStep((s) => s - 1); };
  const switchUnits = (u: 'metric' | 'imperial') => {
    const kg = Number(w) ? (imp ? lbToKg(Number(w)) : Number(w)) : undefined;
    const g = Number(goal) ? (imp ? lbToKg(Number(goal)) : Number(goal)) : undefined;
    setW(kg ? fmt(u === 'imperial' ? kgToLb(kg) : kg) : '');
    setGoal(g ? fmt(u === 'imperial' ? kgToLb(g) : g) : '');
    setD({ ...d, units: u });
  };

  const total = editing ? 3 : 4;
  const shown = editing ? step - 1 : step;
  const progress = (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 4, borderRadius: 99, backgroundColor: i <= shown ? Colors.accent : Colors.line }} />
      ))}
    </View>
  );
  const nav = (label: string, onPress: () => void) => (
    <Row style={{ flexWrap: 'nowrap' }}>
      {(step > 0) && <Button title="Back" onPress={back} />}
      <Button title={label} kind="primary" onPress={onPress} style={{ flex: 1 }} />
    </Row>
  );
  const err = error ? <T style={{ color: Colors.warn }}>{error}</T> : null;

  if (step === 0) {
    return (
      <Screen refreshable={false} style={{ gap: 22, paddingTop: 24 }}>
        <Logo size={44} />
        <LangPicker />
        {progress}
        <View style={{ gap: 8 }}>
          <T variant="title">Lose weight, one plate at a time.</T>
          <T variant="muted" style={{ fontSize: 16 }}>Create your account to get a calorie plan built around your body and your goal.</T>
        </View>
        <Field label="First name" value={d.name ?? ''} onChangeText={(name) => setD({ ...d, name })} autoComplete="given-name" placeholder="John" />
        <Field label="Username" value={d.handle ?? ''} onChangeText={(handle) => setD({ ...d, handle: typedHandle(handle) })} autoCapitalize="none" autoCorrect={false} autoComplete="username" placeholder="john.doe" />
        <T variant="muted" style={{ fontSize: 12, marginTop: -14, ...(handleCheck && { color: handleCheck.tone === 'bad' ? Colors.warn : handleCheck.tone === 'ok' ? Colors.accent : Colors.muted, fontWeight: handleCheck.tone === 'wait' ? '400' : '600' }) }}>
          {handleCheck?.text ?? '3 to 20 lowercase letters, numbers, dots or underscores. No one else can have it.'}
        </T>
        <Field label="Email (optional)" value={d.email ?? ''} onChangeText={(email) => setD({ ...d, email })} autoComplete="email" keyboardType="email-address" autoCapitalize="none" placeholder="you@example.com" />
        <Check on={agree} onChange={setAgree} label="I'm 13 or older and agree to the Terms of use and Privacy policy">
          <T style={{ fontSize: 14 }}>
            {"I'm 13 or older and agree to the "}
            <T style={{ fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' }} onPress={() => WebBrowser.openBrowserAsync(TERMS_URL)}>Terms of use</T>
            {' and '}
            <T style={{ fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' }} onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL)}>Privacy policy</T>
            {'.'}
          </T>
        </Check>
        {err}
        {socialConfigured && !editing && !me && <Button title="Already have an account? Sign in" kind="ghost" onPress={() => router.push('/sign-in')} />}
        {nav(checking ? 'Checking…' : 'Continue', async () => {
          if (!d.name?.trim()) return setError('Enter your first name.');
          setChecking(true);
          const bad = await handleProblem(d.handle ?? '', me?.id).catch(() => '');
          setChecking(false);
          if (bad) return setError(bad);
          if (d.email?.trim() && !/^\S+@\S+\.\S+$/.test(d.email)) return setError('Enter a valid email address, or leave it empty.');
          if (!agree) return setError('Tick the box to confirm you are 13 or older and agree to the terms.');
          next();
        })}
      </Screen>
    );
  }

  if (step === 1) {
    return (
      <Screen refreshable={false} style={{ gap: 18, paddingTop: 24 }}>
        {progress}
        <View style={{ gap: 8 }}>
          <T variant="title">About you</T>
          <T variant="muted" style={{ fontSize: 16 }}>This sets how many calories your body burns each day.</T>
        </View>
        <View style={{ gap: 6 }}>
          <T style={{ fontSize: 13, fontWeight: '600' }}>Gender</T>
          <Segmented<Sex> value={d.sex} onChange={(sex) => setD({ ...d, sex })} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'other', label: 'Other' }]} />
        </View>
        <Field label="Age" value={age} onChangeText={setAge} keyboardType="number-pad" placeholder="28" />
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ fontSize: 13, fontWeight: '600' }}>Height and weight</T>
          <View style={{ width: 170 }}>
            <Segmented value={d.units} onChange={switchUnits} options={[{ value: 'imperial', label: 'lb / ft' }, { value: 'metric', label: 'kg / cm' }]} />
          </View>
        </Row>
        {imp ? (
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}><Field label="Height (ft)" value={ft} onChangeText={setFt} keyboardType="number-pad" placeholder="5" /></View>
            <View style={{ flex: 1 }}><Field label="Height (in)" value={inch} onChangeText={setInch} keyboardType="number-pad" placeholder="7" /></View>
          </Row>
        ) : (
          <Field label="Height (cm)" value={cm} onChangeText={setCm} keyboardType="number-pad" placeholder="170" />
        )}
        <Field label={`Current weight (${imp ? 'lb' : 'kg'})`} value={w} onChangeText={setW} keyboardType="decimal-pad" placeholder={imp ? '180' : '82'} />
        {!editing && (
          <Check on={healthOk} onChange={setHealthOk} label="Chompo can use my age, gender, height, weight and food log to make my plan">
            <T style={{ fontSize: 14 }}>Chompo can use my age, gender, height, weight and food log to make my calorie plan. They stay private to me, and I can delete them any time in Settings.</T>
          </Check>
        )}
        {err}
        {nav('Continue', () => {
          const a = Number(age);
          const h = imp ? (Number(ft) * 12 + (Number(inch) || 0)) * 2.54 : Number(cm);
          const kg = imp ? lbToKg(Number(w)) : Number(w);
          if (!d.sex) return setError('Choose a gender.');
          if (a > 0 && a < 13) return setError('Sorry, Chompo is only for people 13 and older.');
          if (!(a >= 13 && a <= 100)) return setError('Enter an age between 13 and 100.');
          if (!(h >= 120 && h <= 230)) return setError('Enter your height.');
          if (!(kg >= 30 && kg <= 300)) return setError('Enter your current weight.');
          if (!healthOk) return setError('Tick the box so Chompo can use these to make your plan.');
          setD({ ...d, age: a, heightCm: h, weightKg: kg });
          next();
        })}
      </Screen>
    );
  }

  if (step === 2) {
    return (
      <Screen refreshable={false} style={{ gap: 18, paddingTop: 24 }}>
        {progress}
        <View style={{ gap: 8 }}>
          <T variant="title">Your goal</T>
          <T variant="muted" style={{ fontSize: 16 }}>Where you want to get to, and how fast.</T>
        </View>
        <Field label={`Goal weight (${imp ? 'lb' : 'kg'})`} value={goal} onChangeText={setGoal} keyboardType="decimal-pad" placeholder={imp ? '160' : '72'} />
        <View style={{ gap: 8 }}>
          <T style={{ fontSize: 13, fontWeight: '600' }}>How active are you?</T>
          {ACTIVITY.map((a) => (
            <Pressable key={a.value} onPress={() => setD({ ...d, activity: a.value })} accessibilityState={{ selected: d.activity === a.value }}
              style={{ borderWidth: 1.5, borderColor: d.activity === a.value ? Colors.accent : Colors.line, backgroundColor: Colors.surface, borderRadius: Radius.md, padding: 14 }}>
              <T style={{ fontWeight: '700' }}>{a.title}</T>
              <T variant="muted">{a.sub}</T>
            </Pressable>
          ))}
        </View>
        <View style={{ gap: 6 }}>
          <T style={{ fontSize: 13, fontWeight: '600' }}>Pace</T>
          <Segmented value={d.pace} onChange={(pace) => setD({ ...d, pace })} options={PACE.map((p) => ({ value: p.value, label: p.title }))} />
          <T variant="muted">{(() => { const p = PACE.find((x) => x.value === d.pace); return imp ? p?.subLb : p?.sub; })()}</T>
        </View>
        {err}
        {nav('See my plan', () => {
          const g = imp ? lbToKg(Number(goal)) : Number(goal);
          if (!(g >= 30 && g <= 300)) return setError('Enter your goal weight.');
          const low = minHealthyKg(d.heightCm ?? 0);
          if (g < low) return setError(`That's below a healthy weight for your height. Pick ${imp ? `${Math.ceil(kgToLb(low))} lb` : `${low} kg`} or more.`);
          setD({ ...d, goalKg: g });
          next();
        })}
      </Screen>
    );
  }

  const profile = d as Profile;
  const plan = calcPlan(profile);
  const u = (kg: number) => (imp ? `${Math.round(kgToLb(kg))} lb` : `${Math.round(kg * 10) / 10} kg`);
  const when = plan.weeks ? new Date(Date.now() + plan.weeks * 7 * 864e5).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : '';
  return (
    <Screen refreshable={false} style={{ gap: 18, paddingTop: 24 }}>
      {progress}
      <View style={{ gap: 8 }}>
        <T variant="title">{d.name ? `${d.name}, here's your plan` : 'Your plan'}</T>
        <T variant="muted" style={{ fontSize: 16 }}>
          {plan.teen ? "Because you're under 18 and still growing, Chompo won't set a calorie cut. This plan keeps you steady and healthy. Talk to a doctor or your parents before trying to lose weight." : plan.losing ? `From ${u(profile.weightKg)} to ${u(profile.goalKg)}, reaching your goal around ${when} (${plan.weeks} weeks).` : 'Your goal is at or above your current weight, so this plan keeps you steady.'}
        </T>
      </View>
      <View style={{ backgroundColor: Colors.accent, borderRadius: 24, padding: 24, gap: 4 }}>
        <T style={{ color: Colors.accentInk, fontSize: 13 }}>Daily calorie target</T>
        <T style={{ color: Colors.accentInk, fontSize: 64, fontWeight: '800', letterSpacing: -2 }}>{plan.kcal}</T>
        <T style={{ color: Colors.accentInk, fontSize: 13 }}>You burn about {plan.tdee} kcal a day{plan.losing ? `, so this is a ${plan.tdee - plan.kcal} kcal daily deficit` : ''}.</T>
      </View>
      <Row style={{ flexWrap: 'nowrap' }}>
        {[['Protein', plan.p], ['Carbs', plan.c], ['Fat', plan.f]].map(([l, v]) => (
          <Panel key={l} style={{ flex: 1, padding: 12, gap: 2 }}>
            <T variant="num" style={{ fontSize: 20 }}>{v}g</T>
            <T variant="muted">{l}</T>
          </Panel>
        ))}
      </Row>
      <T variant="muted">BMI {plan.bmi.toFixed(1)}. Estimates use the Mifflin-St Jeor formula. You can change your targets any time in Settings. This isn't medical advice, so check with a doctor before a big change in diet.</T>
      {nav(editing ? 'Save my plan' : 'Start using Chompo', async () => {
        // New accounts get their public recipe page with the username they picked.
        if (!editing && socialConfigured && profile.handle) {
          try {
            const id = await ensureSession();
            await saveProfile(id, { handle: profile.handle, name: profile.name, bio: '', streak: 0 });
            await refreshSocial(id);
          } catch (e) {
            setStep(0);
            return setError(errText(e, 'Could not save your username. Try again.'));
          }
        }
        finish(profile);
        if (!editing) proAfterSignup();
        router.replace('/');
      })}
    </Screen>
  );
}
