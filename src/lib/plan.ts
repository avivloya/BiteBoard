import type { Profile, Targets } from './types';

export const ACTIVITY = [
  { value: 1.2, title: 'Mostly sitting', sub: 'Desk job, little exercise' },
  { value: 1.375, title: 'Lightly active', sub: 'Walks or workouts 1 to 3 days a week' },
  { value: 1.55, title: 'Active', sub: 'Exercise 3 to 5 days a week' },
  { value: 1.725, title: 'Very active', sub: 'Hard training 6 to 7 days a week' },
];

export const PACE = [
  { value: 0.25, title: 'Gentle', sub: '0.25 kg a week', subLb: 'About 0.5 lb a week' },
  { value: 0.5, title: 'Steady', sub: '0.5 kg a week, recommended', subLb: 'About 1 lb a week, recommended' },
  { value: 0.75, title: 'Fast', sub: '0.75 kg a week', subLb: 'About 1.5 lb a week' },
];

export type Plan = Targets & { tdee: number; weeks: number; bmi: number; losing: boolean; teen: boolean };

/** Lowest healthy weight for this height (BMI 18.5), in kg. Goals below it aren't allowed. */
export const minHealthyKg = (heightCm: number) => Math.ceil(18.5 * (heightCm / 100) ** 2 * 10) / 10;
/** Under 18 the app doesn't set a calorie cut: teens are still growing, so the plan keeps them steady. */
export const ADULT_AGE = 18;
/** No daily target goes below this, whatever someone types on Today. */
export const KCAL_FLOOR = 1200;

/** Mifflin-St Jeor BMR x activity, minus a deficit sized to the chosen pace (7700 kcal per kg). */
export function calcPlan(d: Profile): Plan {
  const sexAdj = d.sex === 'male' ? 5 : d.sex === 'female' ? -161 : -78;
  const bmr = 10 * d.weightKg + 6.25 * d.heightCm - 5 * d.age + sexAdj;
  const tdee = bmr * d.activity;
  const teen = d.age < ADULT_AGE;
  const losing = !teen && d.goalKg < d.weightKg;
  const floor = d.sex === 'male' ? 1500 : d.sex === 'female' ? 1200 : 1350;
  const raw = losing ? Math.max(floor, tdee - (d.pace * 7700) / 7) : tdee;
  const kcal = Math.round(raw / 10) * 10;
  const p = Math.round(1.6 * Math.min(d.weightKg, d.goalKg + 10));
  const f = Math.round((kcal * 0.28) / 9);
  const c = Math.max(50, Math.round((kcal - p * 4 - f * 9) / 4));
  const weeks = losing ? Math.ceil((d.weightKg - d.goalKg) / d.pace) : 0;
  const bmi = d.weightKg / (d.heightCm / 100) ** 2;
  return { kcal, p, c, f, tdee: Math.round(tdee), weeks, bmi, losing, teen };
}

/** Daily fiber goal: 14 g per 1,000 kcal (US Dietary Guidelines), kept between 21 and 38 g. */
export const fiberGoal = (kcal: number) => Math.min(38, Math.max(21, Math.round((kcal / 1000) * 14)));

export const kgToLb = (kg: number) => kg * 2.20462;
export const lbToKg = (lb: number) => lb / 2.20462;
