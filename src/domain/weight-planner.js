// Zdroj: Gymme/Services/WeightPlanner.swift
import { addDays } from '../core/dates.js';
import { BIG_MUSCLES, lastPerformance, readinessAdvice, suggestedWeight } from './load-advisor.js';
import { isBodyweight, leadingNumber, minReps as exerciseMinReps, resolvedSetPlan, workingPlan } from './plan.js';
import { isWarmup } from './workout.js';

// Okno pro odhad maxima; když je prázdné, zkusí se delší.
const WINDOWS_DAYS = [56, 365];
const MAX_REPS_FOR_ESTIMATE = 10;
const DELOAD_FACTOR = 0.9;
const FLOAT_TOLERANCE = 1e-6;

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

/** Nejlepší odhad maxima před daným dnem i s původem, jen přesně tento cvik. */
export function estimate(exerciseName, day, sessions) {
  for (const days of WINDOWS_DAYS) {
    const from = addDays(day, -days);
    const estimates = sessions
      .filter((session) => session.date >= from && session.date < day)
      .flatMap((session) => session.entries
        .filter((entry) => entry.exerciseName === exerciseName)
        .flatMap(candidateSets)
        .map(({ weight, reps }) => ({ value: epley(weight, reps), date: session.date, weight, reps })));
    const best = maxBy(estimates, (a, b) => a.value < b.value);
    if (best) return best;
  }
  return null;
}

/** Ručně zadané maximum má přednost před odhadem. */
export function estimated1RM(exerciseName, { date, sessions, manualMaxes }) {
  const manual = manualMaxes[exerciseName];
  return manual > 0 ? manual : estimate(exerciseName, date, sessions)?.value ?? null;
}

/** Krok vah: 2,5 kg u velkých partií a obouručky na ramena, jinak 1 kg. */
export function weightStep(muscleGroup, exerciseName = '') {
  return BIG_MUSCLES.has(muscleGroup) || (muscleGroup === 'Ramena' && exerciseName.includes('Obouruč')) ? 2.5 : 1;
}

export function roundDown(weight, muscleGroup, exerciseName = '') {
  const step = weightStep(muscleGroup, exerciseName);
  return Math.floor(weight / step + FLOAT_TOLERANCE) * step;
}

const roundFor = (weight, exercise) => roundDown(weight, exercise.muscleGroup, exercise.name);

/** Poslední výkon mimo deload × 0,9, dolů na krok. */
function deloadTarget(exercise, { date, sessions }) {
  const last = lastPerformance(exercise.name, date, sessions, (entry) => entry.phase !== 'deload');
  return last ? roundFor(last.weight * DELOAD_FACTOR, exercise) : null;
}

function percentTarget(set, exercise, phase, context) {
  const max = estimated1RM(set.percentOf ?? exercise.name, context);
  if (max === null) return null;
  const weight = roundFor(max * ((set.percent1RM[0] + set.percent1RM[1]) / 2), exercise);
  const cap = phase === 'deload' ? deloadTarget(exercise, context) : null;
  return cap === null ? weight : Math.min(weight, cap);
}

/** Stejná fáze → postup podle připravenosti; jiná fáze → jen minulá váha, bez zvyšování. */
function progression(exercise, phase, minReps, { date, sessions, readiness }) {
  const step = weightStep(exercise.muscleGroup, exercise.name);
  const samePhase = phase && lastPerformance(exercise.name, date, sessions, (entry) => entry.phase === phase);
  const last = samePhase || lastPerformance(exercise.name, date, sessions);
  const canAdvance = samePhase || !phase;
  const advice = readinessAdvice(last, { readiness: canAdvance ? readiness : null, minReps, step });
  return { advice, target: suggestedWeight(advice, last) };
}

/** Cílová váha série; null = neznámá, výdrž, rozehřátí nebo volba uživatele (lehká/drop bez %). */
export function setTarget(set, exercise, phase, context) {
  if (set.holdSeconds != null || set.type === 'R') return null;
  if (set.percent1RM) return percentTarget(set, exercise, phase, context);
  if (phase === 'deload') return deloadTarget(exercise, context);
  if (set.type === 'L' || set.type === 'D') return null;
  return progression(exercise, phase, leadingNumber(set.reps), context).target;
}

export const targetWeights = (exercise, phase, context) => (
  workingPlan(exercise).map((set) => setTarget(set, exercise, phase, context)));

/** Doporučení pod cvikem z plánu. */
export function planAdvice(exercise, phase, context) {
  const working = resolvedSetPlan(exercise).filter((set) => set.type !== 'R');
  if (working.every((set) => set.holdSeconds != null)) return { kind: 'noLoad' };
  const unknown = { kind: isBodyweight(exercise) ? 'noLoad' : 'newExercise' };

  const percentSet = working.find((set) => set.percent1RM);
  if (percentSet) {
    const weight = percentTarget(percentSet, exercise, phase, context);
    return weight === null ? { kind: 'newExercise' } : { kind: 'percentTarget', weight, percent: percentSet.percent1RM };
  }
  if (phase === 'deload') {
    const weight = deloadTarget(exercise, context);
    return weight === null ? unknown : { kind: 'deload', weight };
  }
  const reps = leadingNumber(working.find((set) => set.type === 'T')?.reps) ?? exerciseMinReps(exercise);
  const { advice } = progression(exercise, phase, reps, context);
  return advice.kind === 'newExercise' ? unknown : advice;
}
