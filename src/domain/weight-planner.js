// Zdroj: Gymme/Services/WeightPlanner.swift
import { addDays } from '../core/dates.js';
import { lastPerformance, readinessAdvice, suggestedWeight } from './load-advisor.js';
import { nextLoad, roundLoad } from './load-grid.js';
import { isBodyweight, leadingNumber, resolvedSetPlan, workingPlan } from './plan.js';
import { activeTarget, targetForSet } from './weight-targets.js';
import { isWarmup } from './workout.js';

// Okno pro odhad maxima; když je prázdné, zkusí se delší.
const WINDOWS_DAYS = [56, 365];
const MAX_REPS_FOR_ESTIMATE = 10;
const DELOAD_FACTOR = 0.9;
const DROP_FACTOR = 0.75;

const epley = (weight, reps) => weight * (1 + reps / 30);
const isWorking = (set) => !isWarmup(set) && (set.setType === 'T' || set.setType === 'L');
const maxBy = (items, isLess) => items.reduce((best, item) => (best === null || isLess(best, item) ? item : best), null);

/**
 * Série pro odhad maxima: T a L s 1–10 opakováními. Záznam bez T/L (pracovní série zapsané jako R)
 * → jeho nejtěžší R série. Drop série a výdrže nikdy.
 */
export function candidateSets(entry) {
  const usable = entry.sets.filter((set) => (
    set.durationSeconds == null && set.weight > 0 && set.reps >= 1 && set.reps <= MAX_REPS_FOR_ESTIMATE));
  if (entry.sets.some((set) => isWorking(set) && set.durationSeconds == null)) return usable.filter(isWorking);
  const heaviest = maxBy(usable.filter(isWarmup), (a, b) => a.weight < b.weight || (a.weight === b.weight && a.reps < b.reps));
  return heaviest ? [heaviest] : [];
}

const isDeload = (entry) => entry.phase === 'deload';

function bestEstimate(exerciseName, day, sessions, include) {
  for (const days of WINDOWS_DAYS) {
    const from = addDays(day, -days);
    const estimates = sessions
      .filter((session) => session.date >= from && session.date < day)
      .flatMap((session) => session.entries
        .filter((entry) => entry.exerciseName === exerciseName && include(entry))
        .flatMap(candidateSets)
        .map(({ weight, reps }) => ({ value: epley(weight, reps), date: session.date, weight, reps })));
    const best = maxBy(estimates, (a, b) => a.value < b.value);
    if (best) return best;
  }
  return null;
}

/** Nejlepší odhad maxima před daným dnem i s původem, jen přesně tento cvik. Deload se počítá, jen když nic jiného není. */
export const estimate = (exerciseName, day, sessions) => (
  bestEstimate(exerciseName, day, sessions, (entry) => !isDeload(entry)) ?? bestEstimate(exerciseName, day, sessions, isDeload));

/** Ručně zadané maximum má přednost před odhadem. */
export function estimated1RM(exerciseName, { date, sessions, manualMaxes }) {
  const manual = manualMaxes[exerciseName];
  return manual > 0 ? manual : estimate(exerciseName, date, sessions)?.value ?? null;
}

const roundFor = (weight, exercise) => roundLoad(weight, exercise.name);

/** Poslední výkon mimo deload. Deload jen tehdy, když byl těžší nebo nic jiného není. */
function lastRegular(exerciseName, { date, sessions }) {
  const latest = lastPerformance(exerciseName, date, sessions);
  const regular = lastPerformance(exerciseName, date, sessions, (entry) => !isDeload(entry));
  return regular && regular.weight >= latest.weight ? regular : latest;
}

/** Poslední běžný výkon × 0,9, dolů na krok. */
function deloadTarget(exercise, context) {
  const last = lastRegular(exercise.name, context);
  return last ? roundFor(last.weight * DELOAD_FACTOR, exercise) : null;
}

function percentTarget(set, exercise, phase, context) {
  const max = estimated1RM(set.percentOf ?? exercise.name, context);
  if (max === null) return null;
  const weight = roundFor(max * ((set.percent1RM[0] + set.percent1RM[1]) / 2), exercise);
  const cap = phase === 'deload' ? deloadTarget(exercise, context) : null;
  return cap === null ? weight : Math.min(weight, cap);
}

/** Plánovaná opakování pracovních sérií; null u sérií bez čísla (AMRAP). */
const strengthTargets = (exercise) => workingPlan(exercise).filter((set) => set.holdSeconds == null).map((set) => leadingNumber(set.reps));

/** Stejná fáze → postup podle splněných opakování (a připravenosti); jiná fáze → jen minulá váha (raději ne z deloadu), bez zvyšování. */
function progression(exercise, phase, { date, sessions, readiness }) {
  const samePhase = phase && lastPerformance(exercise.name, date, sessions, (entry) => entry.phase === phase);
  const last = samePhase || lastRegular(exercise.name, { date, sessions });
  const canAdvance = Boolean(samePhase || !phase) && !isBodyweight(exercise);
  const advice = readinessAdvice(last, {
    readiness, repsTargets: strengthTargets(exercise), next: canAdvance && last ? nextLoad(last.weight, exercise.name) : null });
  return { advice, target: suggestedWeight(advice, last) };
}

/** Cílová váha série; null = neznámá, výdrž, rozehřátí nebo volba uživatele (lehká/drop bez %). */
export function setTarget(set, exercise, phase, context) {
  if (set.holdSeconds != null || set.type === 'R') return null;
  if (set.percent1RM) return percentTarget(set, exercise, phase, context);
  if (phase === 'deload') return deloadTarget(exercise, context);
  if (set.type === 'L' || set.type === 'D') return null;
  return progression(exercise, phase, context).target;
}

export function targetWeights(exercise, phase, context) {
  const target = activeTarget(exercise.name, phase, context);
  const weightFor = (set, index) => {
    if (!target) return setTarget(set, exercise, phase, context);
    return set.holdSeconds != null ? null : targetForSet(target, index);
  };
  const plan = workingPlan(exercise);
  const weights = plan.map((set, index) => (set.type === 'D' ? null : weightFor(set, index)));
  // drop série je o čtvrtinu lehčí než poslední pracovní před ní
  return plan.map((set, index) => {
    if (set.type !== 'D') return weights[index];
    const working = weights.slice(0, index).findLast((weight) => weight !== null);
    return working ? roundFor(working * DROP_FACTOR, exercise) : null;
  });
}

/** Doporučení pod cvikem z plánu. */
export function planAdvice(exercise, phase, context) {
  const working = resolvedSetPlan(exercise).filter((set) => set.type !== 'R');
  if (working.every((set) => set.holdSeconds != null)) return { kind: 'noLoad' };
  const unknown = { kind: isBodyweight(exercise) ? 'noLoad' : 'newExercise' };

  const target = activeTarget(exercise.name, phase, context);
  if (target) return { kind: 'target', weight: targetForSet(target, 0) };
  const percentSet = working.find((set) => set.percent1RM);
  if (percentSet) {
    const weight = percentTarget(percentSet, exercise, phase, context);
    return weight === null ? { kind: 'newExercise' } : { kind: 'percentTarget', weight, percent: percentSet.percent1RM };
  }
  if (phase === 'deload') {
    const weight = deloadTarget(exercise, context);
    return weight === null ? unknown : { kind: 'deload', weight };
  }
  const { advice } = progression(exercise, phase, context);
  return advice.kind === 'newExercise' ? unknown : advice;
}
