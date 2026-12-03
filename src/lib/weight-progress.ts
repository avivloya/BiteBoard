/**
 * How far you are from your start weight to your goal weight.
 * Reads the weigh-ins map (day -> kg). Any weigh-ins added by health sync land in the same map,
 * so the Progress page picks them up on its own.
 */
export type WeightProgress = {
  startKg: number;
  nowKg: number;
  goalKg: number;
  /** kg toward the goal so far (lost when losing, gained when gaining) */
  doneKg: number;
  /** kg still to go, never below 0 */
  leftKg: number;
  /** 0..1 of the way from start to goal */
  pct: number;
  /** how full the circle is: 1 at the start weight, 0 at the goal weight */
  fill: number;
  losing: boolean;
  reached: boolean;
  startDay?: string;
  count: number;
};

export function weightProgress(weights: Record<string, number>, goalKg: number, fallbackKg?: number): WeightProgress | null {
  const days = Object.keys(weights).filter((d) => weights[d] > 0).sort();
  const startKg = days.length ? weights[days[0]] : fallbackKg;
  const nowKg = days.length ? weights[days[days.length - 1]] : fallbackKg;
  if (!startKg || !nowKg || !goalKg) return null;
  const losing = goalKg <= startKg;
  const span = Math.abs(startKg - goalKg);
  const doneKg = losing ? startKg - nowKg : nowKg - startKg;
  const leftKg = Math.max(0, losing ? nowKg - goalKg : goalKg - nowKg);
  const pct = span < 0.05 ? 1 : Math.min(1, Math.max(0, doneKg / span));
  return { startKg, nowKg, goalKg, doneKg, leftKg, pct, fill: 1 - pct, losing, reached: leftKg < 0.05, startDay: days[0], count: days.length };
}
