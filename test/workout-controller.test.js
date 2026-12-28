import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyState } from '../src/core/state.js';
import { createStore } from '../src/core/store.js';
import { newExercise, newSet, restDay } from '../src/domain/plan.js';
import { createWorkout, DRAFT_KEY } from '../src/views/trenink/workout.js';

const DAY = '2026-12-28'; // pondělí
const START = new Date('2026-12-28T10:00:00Z');

function memory() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) };
}

const bench = newExercise({ name: 'Tlaky', muscleGroup: 'Prsa', defaultRestSeconds: 90,
  setPlan: [newSet('T', { reps: '5', weight: 80 }), newSet('T', { reps: '5', weight: 80 })] });
const squat = newExercise({ name: 'Dřep', muscleGroup: 'Nohy', setPlan: [newSet('T', { reps: '5', weight: 100 })] });

function setup({ local = memory(), exercises = [bench], state } = {}) {
  let time = START;
  const days = [{ ...restDay(0), name: 'Tlak', isRest: false, exercises }, ...[1, 2, 3, 4, 5, 6].map(restDay)];
  const initial = state ?? { ...createEmptyState(START), program: { anchorMonday: DAY, weeks: [{ id: 'W', label: '', focus: '', days }] } };
  const store = createStore(initial, { now: () => time });
  const workout = createWorkout({ store, local, now: () => time, today: () => DAY });
  return { store, workout, local, tick: (ms) => { time = new Date(time.getTime() + ms); } };
}
const rowsOf = (workout) => workout.get().cards.flatMap((card) => card.sets);
const complete = (workout, index = 0) => {
  const [card] = workout.get().cards;
  return workout.complete(card.id, card.sets[index].id);
};

test('trénink podle plánu založí karty s cíli z plánu', () => {
  const { workout } = setup();
  workout.startFromPlan(DAY);
  assert.deepEqual(workout.get().cards.map((card) => card.name), ['Tlaky']);
  assert.deepEqual(rowsOf(workout).map((row) => row.targetWeight), [80, 80]);
});

test('odkliknutá série se hned uloží a spustí pauzu', () => {
  const { workout, store } = setup();
  workout.startFromPlan(DAY);
  assert.equal(complete(workout), true);
  assert.equal(store.get().sessions[0].entries[0].sets[0].weight, 80);
  assert.equal(store.get().sessions[0].finishedAt, null);
  assert.equal(workout.get().restEndsAt, START.getTime() + 90_000);
});

test('po poslední sérii se pauza nespustí', () => {
  const { workout } = setup();
  workout.startFromPlan(DAY);
  complete(workout, 0);
  complete(workout, 1);
  assert.equal(workout.get().restEndsAt, null);
});

test('oprava uložené série se uloží a běžící pauzu nechá být', () => {
  const { workout, store, tick } = setup();
  workout.startFromPlan(DAY);
  complete(workout);
  tick(30_000);
  const [card] = workout.get().cards;
  workout.edit(card.id, card.sets[0].id, { weight: '82,5' });
  complete(workout);
  assert.equal(store.get().sessions[0].entries[0].sets[0].weight, 82.5);
  assert.equal(workout.get().restEndsAt, START.getTime() + 90_000);
});

test('rozpracovaný trénink přežije znovunačtení stránky', () => {
  const first = setup();
  first.workout.startFromPlan(DAY);
  const [card] = first.workout.get().cards;
  first.workout.edit(card.id, card.sets[1].id, { weight: '77' });
  const second = setup({ local: first.local, state: first.store.get() });
  assert.equal(rowsOf(second.workout)[1].weight, '77');
});

test('poškozený rozpracovaný trénink se přeskočí', () => {
  const local = memory();
  local.setItem(DRAFT_KEY, '{"cards":');
  assert.equal(setup({ local }).workout.get(), null);
});

test('zrušení nechá uložené série a zahodí rozpracované karty', () => {
  const { workout, store, local } = setup();
  workout.startFromPlan(DAY);
  complete(workout);
  workout.end();
  assert.equal(workout.get(), null);
  assert.equal(local.getItem(DRAFT_KEY), null);
  assert.equal(store.get().sessions[0].entries[0].sets.length, 1);
});

test('uložení dokončí trénink a připíše body jen poprvé', () => {
  const { workout, store } = setup();
  workout.startFromPlan(DAY);
  complete(workout);
  workout.finish();
  workout.end();
  workout.resume(DAY);
  assert.equal(workout.get().isEditing, true);
  workout.finish();
  const done = store.get().scoreEvents.filter((event) => event.type === 'workout_completed');
  assert.equal(done.length, 1);
  assert.ok(store.get().sessions[0].finishedAt);
});

test('prázdný trénink uložit nejde, aby nesmazal uložený záznam', () => {
  const { workout, store } = setup();
  workout.start(DAY);
  assert.equal(workout.canFinish(), false);
  assert.equal(workout.finish(), false);
  assert.equal(store.get().sessions.length, 0);
});

test('doplnění z plánu přidá jen chybějící cviky', () => {
  const { workout } = setup({ exercises: [bench, squat] });
  workout.start(DAY);
  workout.addExercise({ name: 'Dřep', muscleGroup: 'Nohy', combo: null });
  assert.equal(workout.get().cards[0].sets[0].targetWeight, 100);
  workout.startFromPlan(DAY);
  assert.deepEqual(workout.get().cards.map((card) => card.name), ['Dřep', 'Tlaky']);
});

test('nový cvik se vloží na zvolený konec, uložená pozice z editoru programu nerozhoduje', () => {
  const { workout, store } = setup();
  store.update((state) => ({ ...state, settings: { ...state.settings, exerciseInsertPosition: 'start' } }));
  workout.startFromPlan(DAY);
  workout.addExercise({ name: 'Dřep', muscleGroup: 'Nohy', combo: null }, 'end');
  workout.addExercise({ name: 'Lýtka', muscleGroup: 'Lýtka', combo: null }, 'start');
  assert.deepEqual(workout.get().cards.map((card) => card.name), ['Lýtka', 'Tlaky', 'Dřep']);
});

test('psaní do pole je tiché, ostatní změny obrazovku překreslí', () => {
  const { workout } = setup();
  let renders = 0;
  workout.subscribe(() => { renders += 1; });
  workout.startFromPlan(DAY);
  const [card] = workout.get().cards;
  workout.edit(card.id, card.sets[0].id, { weight: '60' });
  assert.equal(renders, 1);
});
