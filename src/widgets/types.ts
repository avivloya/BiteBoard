// Data the app hands to the Home Screen widgets. Plain values only: widgets run outside the app.
export type CaloriesProps = { left: number; eaten: number; goal: number; streak: number; protein: number };

export type WeightProps = {
  /** false until there is a weigh-in and a goal weight */
  ready: boolean;
  unit: string;
  /** amount lost (or gained) so far, already rounded, e.g. "12.4" */
  done: string;
  /** amount still to go, e.g. "8" */
  left: string;
  start: string;
  now: string;
  goal: string;
  /** 0..1 of the way to the goal */
  pct: number;
  /** how full the glass is: 1 at the start weight, 0 at the goal */
  fill: number;
  losing: boolean;
  reached: boolean;
};

export type StreakProps = { current: number; best: number; today: boolean; freezes: number };

export const emptyCalories: CaloriesProps = { left: 0, eaten: 0, goal: 0, streak: 0, protein: 0 };
export const emptyWeight: WeightProps = { ready: false, unit: 'lb', done: '0', left: '0', start: '0', now: '0', goal: '0', pct: 0, fill: 1, losing: true, reached: false };
export const emptyStreak: StreakProps = { current: 0, best: 0, today: false, freezes: 0 };
