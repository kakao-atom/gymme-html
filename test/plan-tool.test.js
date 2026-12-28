import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flatten } from '../src/core/flatten.js';
import { normalizeState } from '../src/core/state.js';
import { createSeedState } from '../src/seed/seed-state.js';
import { applyChange, changePlan, checkPlan, describePlan, planNew, saveChange, setWorkingSets } from '../tools/plan.mjs';
import { loadBackend } from './support/sheet.js';

const seed = () => normalizeState({ ...createSeedState(), meta: { ...createSeedState().meta, updatedAt: '2026-01-01T10:00:00.000Z' } });
const allExercises = (state) => state.program.weeks.flatMap((week) => week.days.flatMap((day) => day.exercises));
const working = (exercise) => exercise.setPlan.filter((set) => set.type === 'T' || set.type === 'L').length;
const firstMain = (state) => allExercises(state).find((exercise) => exercise.setPlan?.some((set) => set.type === 'T'));

test('výchozí plán projde kontrolou a vypíše se po dnech', () => {
  const state = seed();
  assert.deepEqual(checkPlan(state), []);
  const text = describePlan(state, { week: 1 });
  assert.match(text, /Týden 1/);
  assert.ok(text.includes(firstMain(state).name));
  assert.doesNotMatch(text, /Týden 2/);
});

test('počet pracovních sérií se změní jen u vybraného cviku a dopočítá se souhrn', () => {
  const state = seed();
  const { name } = firstMain(state);
  const next = changePlan(state, { name, week: 1 }, (exercise) => setWorkingSets(exercise, 2));
  const changed = next.program.weeks[0].days.flatMap((day) => day.exercises).filter((exercise) => exercise.name === name);
  assert.ok(changed.length > 0 && changed.every((exercise) => working(exercise) === 2));
  assert.deepEqual(next.program.weeks[1], state.program.weeks[1]);
  const more = setWorkingSets(changed[0], 5);
  assert.equal(working(more), 5);
  assert.equal(new Set(more.setPlan.map((set) => set.id)).size, more.setPlan.length);
  assert.deepEqual(checkPlan(next), []);
});

test('cvik jde vyměnit za nový, odebrat i přidat za jiný', () => {
  const state = seed();
  const { name } = firstMain(state);
  const added = planNew(state, { category: 'Tlaky', subgroup: 'Jednoruč', modifiers: ['Zkušební lavice'], muscleGroup: 'Prsa' });
  const swapped = changePlan(added.state, { name }, (exercise) => added.replace(exercise));
  assert.ok(!allExercises(swapped).some((exercise) => exercise.name === name));
  assert.deepEqual(checkPlan(swapped), []);
  const removed = changePlan(state, { name }, () => []);
  assert.equal(allExercises(removed).length, allExercises(state).filter((exercise) => exercise.name !== name).length);
  assert.deepEqual(checkPlan(changePlan(added.state, { name }, (exercise) => [exercise, added.create()])), []);
});

test('překlep v názvu a poškozený plán se ohlásí', () => {
  const state = seed();
  assert.throws(() => changePlan(state, { name: 'Neexistuje' }, (exercise) => exercise), /Neexistuje/);
  const { name } = firstMain(state);
  const wrong = changePlan(state, { name }, (exercise) => ({ ...exercise, name: 'Mimo knihovnu' }));
  assert.match(checkPlan(wrong).join(), /Mimo knihovnu/);
  const badSet = changePlan(state, { name }, (exercise) => ({ ...exercise, setPlan: [{ ...exercise.setPlan[0], type: 'X' }] }));
  assert.match(checkPlan(badSet).join(), /typ série/);
});

test('změna nesmí sáhnout na historii a bez rozdílu se nezapisuje', () => {
  const state = seed();
  assert.throws(() => applyChange(state, (old) => ({ ...old, bodyStats: [{ id: 'x' }] })), /bodyStats/);
  assert.throws(() => applyChange(state, (old) => old), /nic/i);
});

test('zápis uloží zálohu, novou verzi a ověří ji', async () => {
  const backend = loadBackend();
  const state = seed();
  backend.call({ action: 'rebuild', base: null, tables: flatten(state), state });
  const call = async (request) => {
    const result = backend.call(request);
    if (!result.ok) throw new Error(result.error);
    return result;
  };
  const { name } = firstMain(state);
  const change = (old) => changePlan(old, { name }, (exercise) => setWorkingSets(exercise, 2));
  const backups = [];
  await saveChange({ call, change, backup: async (old) => backups.push(old) });
  const stored = backend.call({ action: 'pull' }).state;
  assert.ok(allExercises(stored).filter((exercise) => exercise.name === name).every((exercise) => working(exercise) === 2));
  assert.ok(stored.meta.updatedAt > state.meta.updatedAt);
  assert.equal(backups[0].meta.updatedAt, state.meta.updatedAt);

  const racing = async (request) => {
    if (request.action === 'push') return call({ ...request, base: 'jina-verze' });
    return call(request);
  };
  await assert.rejects(saveChange({ call: racing, change: (old) => changePlan(old, { name }, () => []), backup: async () => {} }), /conflict/);
});
