import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeStates } from '../src/core/merge.js';
import { normalizeState } from '../src/core/state.js';
import { checkPlan } from '../src/domain/plan-change.js';
import { applyPlanUpdates, canUpdatePlan, pendingUpdates } from '../src/domain/plan-updates.js';
import { PLAN_UPDATES } from '../src/seed/plan-updates.js';
import { createSeedState } from '../src/seed/seed-state.js';
import { parseSaved } from '../tools/plan.mjs';

const seed = () => {
  const state = createSeedState();
  return normalizeState({ ...state, meta: { ...state.meta, updatedAt: '2026-01-01T10:00:00.000Z' } });
};
const namesOf = (state, week, day) => state.program.weeks[week - 1].days[day - 1].exercises.map((exercise) => exercise.name);
const connected = (state, device) => ({ ...state, settings: { ...state.settings, device, sync: { ...state.settings.sync, enabled: true } } });

test('dodané změny sednou na výchozí plán, použijí se jednou a historie zůstane', () => {
  const state = seed();
  const { state: next, skipped, titles } = applyPlanUpdates(state);
  assert.deepEqual(skipped, []);
  assert.equal(titles.length, PLAN_UPDATES.length);
  assert.deepEqual(checkPlan(next), []);
  assert.deepEqual(next.sessions, state.sessions);
  assert.ok(namesOf(next, 3, 4).includes('Tlaky · Obouruč · Na ramena, Ve výpadu, Z jištění'));
  assert.equal(namesOf(next, 2, 5).at(-1), 'Vlny s lanem · Střídavě');
  assert.deepEqual(pendingUpdates(next), []);
  assert.deepEqual(applyPlanUpdates(next).state.program, next.program);
});

test('hlavní cviky zůstanou beze změny', () => {
  const state = seed();
  const main = ({ program }) => program.weeks.flatMap((week) => week.days.flatMap((day) => (
    day.exercises.filter((exercise) => exercise.role === 'primaryStrength'))));
  assert.deepEqual(main(applyPlanUpdates(state).state), main(state));
});

test('krok pro cvik, který už v plánu není, se vynechá', () => {
  const updates = [{ id: 'x', title: 'x', steps: [{ week: 1, day: 1, name: 'Neexistuje', to: ['Biceps', 'Jednoruč'] }] }];
  const state = seed();
  const result = applyPlanUpdates(state, updates);
  assert.equal(result.skipped.length, 1);
  assert.deepEqual(result.state.program, state.program);
  assert.deepEqual(pendingUpdates(result.state, updates), []);
});

test('cvik jde přidat i před jiný a pořadí kroků zůstane', () => {
  const state = seed();
  const [first] = namesOf(state, 1, 5);
  const step = (exercise) => ({ week: 1, day: 5, name: first, before: true, add: ['Zkouška', 'Vlastní váha', [exercise], 'Záda'], sets: [[1, 'R', { reps: '5' }]] });
  const { state: next } = applyPlanUpdates(state, [{ id: 'z', title: 'z', steps: [step('A'), step('B')] }]);
  assert.deepEqual(namesOf(next, 1, 5).slice(0, 3), ['Zkouška · Vlastní váha · A', 'Zkouška · Vlastní váha · B', first]);
});

test('odebrání cviku a úprava bez výměny', () => {
  const state = seed();
  const [first, second] = namesOf(state, 1, 5).slice(1, 3);
  const { state: next } = applyPlanUpdates(state, [{ id: 'y', title: 'y', steps: [
    { week: 1, day: 5, name: first, remove: true },
    { week: 1, day: 5, name: second, over: { note: 'zkouška' }, sets: [[2, 'T', { reps: '6' }]] }] }]);
  assert.ok(!namesOf(next, 1, 5).includes(first));
  const edited = next.program.weeks[0].days[4].exercises.find((exercise) => exercise.name === second);
  assert.deepEqual([edited.note, edited.sets, edited.reps], ['zkouška', 2, '6']);
});

test('plán mění jen připojené zařízení vlastníka', () => {
  const state = seed();
  const people = ['P1', 'P2'].map((id) => ({ ...state.people[0], id, name: id }));
  assert.equal(canUpdatePlan(state), false);
  assert.equal(canUpdatePlan(connected({ ...state, people }, { isShared: false, personId: 'P1' })), true);
  assert.equal(canUpdatePlan(connected({ ...state, people }, { isShared: false, personId: 'P2' })), false);
  assert.equal(canUpdatePlan(connected({ ...state, people }, { isShared: true, personId: null })), false);
});

test('změna přežije sloučení se zařízením, které má starý plán', () => {
  const base = seed();
  const { state } = applyPlanUpdates(base);
  const local = { ...state, meta: { ...state.meta, updatedAt: '2026-01-02T10:00:00.000Z' } };
  const remote = { ...base, dayOverrides: [{ dateString: '2026-01-02', note: 'poznámka' }], meta: { ...base.meta, updatedAt: '2026-01-03T10:00:00.000Z' } };
  const merged = mergeStates(base, local, remote);
  assert.deepEqual(merged.program, state.program);
  assert.deepEqual(pendingUpdates(merged), []);
  assert.equal(merged.dayOverrides.length, 1);
});

test('uložený list Stav se složí zpátky', () => {
  const state = seed();
  const text = JSON.stringify(state);
  const values = [['part', 'json'], ['1', `~${text.slice(500)}`], ['0', `~${text.slice(0, 500)}`]];
  assert.deepEqual(parseSaved(JSON.stringify({ values })), state);
  assert.deepEqual(parseSaved(text), state);
});
