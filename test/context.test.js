import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyState } from '../src/core/state.js';
import { dayTools, planningContext, readinessOn } from '../src/domain/context.js';
import { newExercise, restDay } from '../src/domain/plan.js';
import { history } from './support/builders.js';

const TODAY = '2026-12-28';
const day = { ...restDay(0), isRest: false, exercises: [newExercise({ name: 'Dřep', muscleGroup: 'Nohy' })] };
const state = {
  ...createEmptyState(), program: { anchorMonday: TODAY, weeks: [{ id: 'W', label: 'T1', focus: '', days: [day] }] },
  readiness: [{ id: 'R', date: TODAY, score: 80, band: 'high' }], sessions: [history('2026-12-21', 'Dřep', [['T', 77.5, 5]]), history(TODAY, 'Dřep', [['T', 82.25, 5]])],
};

test('připravenost se hledá podle dne', () => {
  assert.equal(readinessOn(state, TODAY).score, 80);
  assert.equal(readinessOn(state, '2026-12-27') ?? null, null);
});

test('nástroje dne: plán, nápověda z minula a uložené karty s čárkou', () => {
  const tools = dayTools(state, TODAY, TODAY);
  assert.deepEqual(tools.plan.exercises.map((exercise) => exercise.name), ['Dřep']);
  assert.match(JSON.stringify(tools.hintFor(day.exercises[0])), /21\. 12\./);
  assert.equal(tools.savedCards()[0].sets[0].weight, '82,25');
});

test('skrytá připravenost do doporučení vah nemluví', () => {
  assert.equal(planningContext(state, TODAY, TODAY).readiness, null);
});
