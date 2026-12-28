// Zdroj: Gymme/Views/WorkoutTab/WorkoutView+Actions.swift (plannerContext, addExercise)
import { FEATURES } from '../core/features.js';
import { cardFromEntry, cardFromPick, cardFromPlan, exerciseHint } from './active-workout.js';
import { createResolver } from './plan.js';
import { sessionOn, sortedEntries } from './workout.js';

export const readinessOn = (state, day) => state.readiness.find((item) => item.date === day) ?? null;

/** Vstupy pro doporučení vah. Připravenost platí jen pro dnešek a jen když není skrytá. */
export function planningContext(state, day, today) {
  return {
    date: day, sessions: state.sessions, manualMaxes: state.oneRepMax, weightTargets: state.weightTargets, weightTips: state.weightTips,
    readiness: FEATURES.readiness && day === today ? readinessOn(state, today) : null };
}

/** Rozpracovaný trénink skládaný nad stavem appky: plán dne, doporučení a karty. */
export function dayTools(state, day, today) {
  const plan = createResolver(state).day(day);
  const context = planningContext(state, day, today);
  const plannedFor = (name) => plan.exercises.find((exercise) => exercise.name === name) ?? null;
  const hintFor = ({ name, muscleGroup }, planned = plannedFor(name)) => (
    exerciseHint({ name, muscleGroup, planned, phase: plan.phase, context }));
  const planCard = (planned) => cardFromPlan(planned, { phase: plan.phase, hint: hintFor(planned, planned) });
  return {
    plan, hintFor, planCard,
    pickCard(pick) {
      const planned = plannedFor(pick.name);
      return planned ? { ...planCard(planned), combo: pick.combo } : cardFromPick(pick, hintFor(pick));
    },
    savedCards: () => sortedEntries(sessionOn(state.sessions, day) ?? { entries: [] }).map((entry) => cardFromEntry(entry, {
      date: day, note: plannedFor(entry.exerciseName)?.note ?? '',
      hint: hintFor({ name: entry.exerciseName, muscleGroup: entry.muscleGroup }) })),
  };
}
