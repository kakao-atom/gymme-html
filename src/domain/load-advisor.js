// Zdroj: Gymme/Models/PlanModels.swift (LastPerformance, LoadAdvice, LoadAdvisor)
import { formatWeight } from './format.js';
import { formatPercent } from './training.js';
import { strengthSets } from './workout.js';

export { formatWeight };
export const BIG_MUSCLES = new Set(['Nohy', 'Záda', 'Prsa', 'Zadní stehna', 'Hýždě']);

/** Poslední odcvičený výkon cviku před daným dnem; `include` může vybrat jen některé záznamy. */
export function lastPerformance(exerciseName, day, sessions, include = () => true) {
  const earlier = sessions.filter((session) => session.date < day).sort((a, b) => b.date.localeCompare(a.date));
  for (const session of earlier) {
    const sets = session.entries
      .filter((entry) => entry.exerciseName === exerciseName && include(entry))
      .flatMap(strengthSets)
      .map(({ weight, reps }) => ({ weight, reps }));
    if (sets.length) return { date: session.date, sets, weight: Math.max(...sets.map((set) => set.weight)) };
  }
  return null;
}

export const performanceSummary = ({ sets }) => sets.map((set) => `${formatWeight(set.weight)} × ${set.reps}`).join(', ');

/**
 * Doporučení podle dnešní připravenosti.
 * readiness: { band, score }, null = chybí, záporné skóre = teprve se sbírá normál.
 */
export function readinessAdvice(last, { readiness, minReps, step }) {
  if (!last || last.weight <= 0) return { kind: 'newExercise' };
  const { weight } = last;
  if (!readiness || readiness.score < 0) return { kind: 'lastOnly', weight };
  if (readiness.band === 'medium') return { kind: 'hold', weight };
  if (readiness.band === 'low') return { kind: 'easeOff' };
  const isAllDone = last.sets.every((set) => set.reps >= (minReps ?? 0));
  return isAllDone ? { kind: 'pushUp', weight: weight + step } : { kind: 'holdFinishReps', weight };
}

/** Váha k předvyplnění do pole série. */
export const suggestedWeight = (advice, last) => (advice.kind === 'easeOff' ? last?.weight : advice.weight) ?? null;

const TEXTS = {
  pushUp: (kg) => `Zkus ${kg} kg ↑`,
  holdFinishReps: (kg) => `Drž ${kg} kg, dodělej opakování`,
  hold: (kg) => `Drž ${kg} kg`,
  easeOff: () => 'Ber to zlehka, zbytečně se přepálíš',
  lastOnly: (kg) => `Minule ${kg} kg`,
  newExercise: () => 'Nová váha – začni lehčeji',
  percentTarget: (kg, percent) => `Cíl ${kg} kg · ${formatPercent(percent)} z 1RM`,
  deload: (kg) => `Deload – lehce ${kg} kg`,
  noLoad: () => '',
};
export const adviceText = ({ kind, weight, percent }) => TEXTS[kind](weight === undefined ? '' : formatWeight(weight), percent);
