import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyState } from '../src/core/state.js';
import { createStore } from '../src/core/store.js';
import { doneSets } from '../src/domain/active-workout.js';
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
const cardsOf = (workout, person = 0) => workout.cards(workout.get().people[person]);
const rowsOf = (workout) => cardsOf(workout).flatMap((card) => card.sets);
const restOf = (workout, person = 0) => workout.get().rests[workout.get().people[person]] ?? null;
const complete = (workout, index = 0) => {
  const [card] = cardsOf(workout);
  return workout.complete(card.id, card.sets[index].id);
};

test('trénink podle plánu založí karty s cíli z plánu', () => {
  const { workout } = setup();
  workout.startFromPlan(DAY);
  assert.deepEqual(cardsOf(workout).map((card) => card.name), ['Tlaky']);
  assert.deepEqual(rowsOf(workout).map((row) => row.targetWeight), [80, 80]);
});

test('odkliknutá série se hned uloží a spustí pauzu', () => {
  const { workout, store } = setup();
  workout.startFromPlan(DAY);
  assert.equal(complete(workout), true);
  assert.equal(store.get().sessions[0].entries[0].sets[0].weight, 80);
  assert.equal(store.get().sessions[0].finishedAt, null);
  assert.equal(restOf(workout), START.getTime() + 90_000);
});

test('po poslední sérii se pauza nespustí', () => {
  const { workout } = setup();
  workout.startFromPlan(DAY);
  complete(workout, 0);
  complete(workout, 1);
  assert.equal(restOf(workout), null);
});

test('oprava uložené série se uloží a běžící pauzu nechá být', () => {
  const { workout, store, tick } = setup();
  workout.startFromPlan(DAY);
  complete(workout);
  tick(30_000);
  const [card] = cardsOf(workout);
  workout.edit(card.id, card.sets[0].id, { weight: '82,5' });
  complete(workout);
  assert.equal(store.get().sessions[0].entries[0].sets[0].weight, 82.5);
  assert.equal(restOf(workout), START.getTime() + 90_000);
});

test('rozpracovaný trénink přežije znovunačtení stránky', () => {
  const first = setup();
  first.workout.startFromPlan(DAY);
  const [card] = cardsOf(first.workout);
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
  assert.equal(Object.values(workout.get().editing)[0], true);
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
  assert.equal(cardsOf(workout)[0].sets[0].targetWeight, 100);
  workout.startFromPlan(DAY);
  assert.deepEqual(cardsOf(workout).map((card) => card.name), ['Dřep', 'Tlaky']);
});

test('nový cvik se vloží na zvolený konec, uložená pozice z editoru programu nerozhoduje', () => {
  const { workout, store } = setup();
  store.update((state) => ({ ...state, settings: { ...state.settings, exerciseInsertPosition: 'start' } }));
  workout.startFromPlan(DAY);
  workout.addExercise({ name: 'Dřep', muscleGroup: 'Nohy', combo: null }, 'end');
  workout.addExercise({ name: 'Lýtka', muscleGroup: 'Lýtka', combo: null }, 'start');
  assert.deepEqual(cardsOf(workout).map((card) => card.name), ['Lýtka', 'Tlaky', 'Dřep']);
});

test('psaní do pole je tiché, ostatní změny obrazovku překreslí', () => {
  const { workout } = setup();
  let renders = 0;
  workout.subscribe(() => { renders += 1; });
  workout.startFromPlan(DAY);
  const [card] = cardsOf(workout);
  workout.edit(card.id, card.sets[0].id, { weight: '60' });
  assert.equal(renders, 1);
});

const full = newExercise({ name: 'Tlaky', muscleGroup: 'Prsa', note: 'Lokty u těla', defaultRestSeconds: 90, setPlan: [
  newSet('R', { reps: '10' }), newSet('T', { reps: '5', weight: 80 }), newSet('T', { reps: '4', weight: 85, restSeconds: 200 }), newSet('D', { reps: '12', weight: 50 })] });
const shape = (card) => card.sets.map((row) => `${row.setType}${row.completedAt ? '✓' : ''}${row.targetWeight ?? ''}/${row.targetReps}`);

test('pokračování na jiném zařízení vrátí hotové série i zbytek plánu na svém místě', () => {
  const first = setup({ exercises: [full, squat] });
  first.workout.startFromPlan(DAY);
  complete(first.workout, 1);
  const { workout, store } = setup({ state: first.store.get() });
  workout.continueWorkout(DAY);
  const [card, other] = cardsOf(workout);
  assert.deepEqual(shape(card), ['R/10', 'T✓80/5', 'T85/4', 'D50/12']);
  assert.equal(card.sets[2].restSeconds, 200);
  assert.equal(card.note, 'Lokty u těla');
  assert.equal(other.name, 'Dřep');
  assert.equal(workout.hasMissing(), false);
  complete(workout, 2);
  assert.deepEqual(store.get().sessions[0].entries[0].sets.map((set) => set.weight), [80, 85]);
});

test('uložený trénink jde doplnit zbytkem plánu, prázdné série se neuloží', () => {
  const { workout, store } = setup({ exercises: [full, squat] });
  workout.startFromPlan(DAY);
  complete(workout, 1);
  workout.finish();
  workout.end();
  workout.resume(DAY);
  assert.deepEqual(shape(cardsOf(workout)[0]), ['T✓80/5']);
  assert.equal(workout.hasMissing(), true);
  workout.startFromPlan(DAY);
  assert.deepEqual(shape(cardsOf(workout)[0]), ['R/10', 'T✓80/5', 'T85/4', 'D50/12']);
  workout.startFromPlan(DAY);
  assert.equal(rowsOf(workout).length, 5);
  workout.finish();
  assert.deepEqual(store.get().sessions[0].entries.map((entry) => entry.sets.length), [1]);
  assert.equal(store.get().scoreEvents.filter((event) => event.type === 'workout_completed').length, 1);
});

test('série navíc a změněný typ doplnění nezdvojí', () => {
  const { workout } = setup({ exercises: [full] });
  workout.startFromPlan(DAY);
  const { id, sets } = cardsOf(workout)[0];
  workout.changeCard(id, (card) => ({ ...card, sets: card.sets.map((row) => (row.id === sets[2].id ? { ...row, setType: 'L' } : row)) }));
  complete(workout, 1);
  complete(workout, 2);
  workout.end();
  workout.continueWorkout(DAY);
  assert.equal(rowsOf(workout).length, 4);
  assert.equal(rowsOf(workout).filter((row) => row.completedAt).length, 2);
});

test('v novém tréninku se odebraná série zpátky nenabízí', () => {
  const { workout } = setup({ exercises: [full] });
  workout.startFromPlan(DAY);
  const { id } = cardsOf(workout)[0];
  workout.changeCard(id, (card) => ({ ...card, sets: card.sets.slice(1) }));
  assert.equal(workout.hasMissing(), false);
});

test('karta se sbalí a rozbalí, sbalení přežije znovunačtení i přesun', () => {
  const { workout, local, store } = setup({ exercises: [bench, squat] });
  workout.startFromPlan(DAY);
  const { slot } = cardsOf(workout)[0];
  assert.equal(workout.isCollapsed(slot), false);
  workout.toggleCollapsed(slot);
  workout.move(0, 1);
  const again = setup({ local, state: store.get() }).workout;
  assert.deepEqual(cardsOf(again).map((card) => again.isCollapsed(card.slot)), [false, true]);
  again.toggleCollapsed(slot);
  assert.equal(again.isCollapsed(slot), false);
});

test('souhrn sbalené karty bere jen odcvičené pracovní série', () => {
  const { workout } = setup({ exercises: [full] });
  workout.startFromPlan(DAY);
  const [card] = cardsOf(workout);
  workout.edit(card.id, card.sets[0].id, { weight: '20' });
  complete(workout, 0);
  complete(workout, 1);
  assert.deepEqual(doneSets(cardsOf(workout)[0]), [{ weight: 80, reps: 5, durationSeconds: null }]);
});

// --- Víc lidí ---

function setupGroup(exercises = [bench, squat]) {
  const first = setup({ exercises });
  const people = ['A', 'B', 'C'].map((name, index) => ({ id: name, name, color: index + 1, isArchived: false }));
  const tools = setup({ exercises, state: { ...first.store.get(), people } });
  return { ...tools, check: (personId, slot = 0, row = 0) => {
    const card = tools.workout.cards(personId)[slot];
    return tools.workout.complete(card.id, card.sets[row].id);
  } };
}

test('pořadí výběru je pořadí cvičení a každý má svoje karty', () => {
  const { workout } = setupGroup();
  workout.startFromPlan(DAY, ['B', 'A']);
  assert.deepEqual(workout.get().people, ['B', 'A']);
  assert.equal(workout.shown(0), 'B');
  assert.equal(workout.cards('A')[0].slot, workout.cards('B')[0].slot);
  assert.notEqual(workout.cards('A')[0].id, workout.cards('B')[0].id);
});

test('po odkliknutí je na řadě další a po posledním zase první', () => {
  const { workout, check, store } = setupGroup();
  workout.startFromPlan(DAY, ['A', 'B', 'C']);
  const order = [];
  for (const [person, row] of [['A', 0], ['B', 0], ['C', 0]]) {
    order.push(workout.shown(0));
    check(person, 0, row);
  }
  assert.deepEqual([...order, workout.shown(0)], ['A', 'B', 'C', 'A']);
  assert.equal(workout.shown(1), 'A');
  assert.deepEqual(store.get().sessions.map((session) => session.personId), ['A', 'B', 'C']);
  assert.equal(new Set(store.get().sessions.map((session) => session.groupId)).size, 1);
  assert.ok(store.get().sessions[0].groupId);
});

test('každý má vlastní pauzu podle plánu', () => {
  const { workout, check, tick } = setupGroup();
  workout.startFromPlan(DAY, ['A', 'B']);
  check('A');
  tick(20_000);
  check('B');
  assert.deepEqual(workout.get().rests, { A: START.getTime() + 90_000, B: START.getTime() + 110_000 });
  workout.extendRest('A');
  workout.skipRest('B');
  assert.deepEqual(workout.get().rests, { A: START.getTime() + 120_000, B: null });
});

test('ruční přepnutí platí do odkliknutí, vynechání pustí dalšího', () => {
  const { workout, check } = setupGroup();
  workout.startFromPlan(DAY, ['A', 'B', 'C']);
  workout.show(0, 'C');
  assert.equal(workout.shown(0), 'C');
  check('C');
  assert.equal(workout.shown(0), 'A');
  workout.skipSet(workout.cards('A')[0].id);
  assert.equal(workout.shown(0), 'B');
});

test('přidání, výměna, pořadí a odebrání cviku platí pro všechny', () => {
  const { workout } = setupGroup();
  workout.startFromPlan(DAY, ['A', 'B']);
  workout.addExercise({ name: 'Lýtka', muscleGroup: 'Lýtka', combo: null }, 'start');
  workout.move(0, 2);
  workout.swapExercise(1, { name: 'Bicák', muscleGroup: 'Biceps', combo: null });
  workout.removeCard(0);
  for (const person of ['A', 'B']) assert.deepEqual(workout.cards(person).map((card) => card.name), ['Bicák', 'Lýtka']);
});

test('uložení uloží každého do jeho historie a prázdného vynechá', () => {
  const { workout, check, store } = setupGroup();
  workout.startFromPlan(DAY, ['A', 'B', 'C']);
  check('A');
  check('B');
  const empty = workout.cards('B')[0];
  workout.changeCard(empty.id, (card) => ({ ...card, sets: [] }));
  assert.equal(workout.finish(), true);
  assert.deepEqual(store.get().sessions.map((session) => [session.personId, Boolean(session.finishedAt)]), [['A', true]]);
  assert.deepEqual(store.get().scoreEvents.filter((event) => event.type === 'workout_completed').map((event) => event.personId), ['A']);
});

test('pořadí lidí jde změnit během tréninku', () => {
  const { workout, check } = setupGroup();
  workout.startFromPlan(DAY, ['A', 'B', 'C']);
  check('A');
  workout.setOrder(['C', 'A', 'B']);
  assert.equal(workout.shown(0), 'C');
});

test('společná úprava srovná cviky lidí pod sebe', () => {
  const { workout, check, store } = setupGroup();
  workout.startFromPlan(DAY, ['A', 'B']);
  check('A', 0);
  check('B', 1);
  workout.finish();
  workout.end();
  workout.resume(DAY, ['A', 'B']);
  for (const person of ['A', 'B']) assert.deepEqual(workout.cards(person).map((card) => card.name), ['Tlaky', 'Dřep']);
  workout.finish();
  assert.deepEqual(store.get().sessions.map((session) => session.entries.length), [1, 1]);
});

test('rozdělaný trénink ze starší verze se převede', () => {
  const local = memory();
  const old = setup();
  old.workout.startFromPlan(DAY);
  const cards = cardsOf(old.workout).map(({ slot, ...card }) => card);
  local.setItem(DRAFT_KEY, JSON.stringify({ day: DAY, cards, restEndsAt: 5, isEditing: false }));
  const { workout } = setup({ local, state: old.store.get() });
  assert.deepEqual(cardsOf(workout).map((card) => card.name), ['Tlaky']);
  assert.ok(cardsOf(workout)[0].slot);
  assert.equal(restOf(workout), 5);
  assert.equal(complete(workout), true);
});

test('série zapsaná mezitím na jiném zařízení se uložením nesmaže', () => {
  const { workout, store } = setup();
  workout.startFromPlan(DAY);
  complete(workout);
  store.update((state) => ({ ...state, sessions: state.sessions.map((session) => ({ ...session, entries: [...session.entries, { ...session.entries[0], id: 'JINDE', exerciseName: 'Jinde', sets: [{ ...session.entries[0].sets[0], id: 'S-JINDE' }] }] })) }));
  complete(workout, 1);
  assert.deepEqual(store.get().sessions[0].entries.map((entry) => entry.exerciseName), ['Tlaky', 'Jinde']);
  workout.addExercise({ name: 'Dřep', muscleGroup: 'Nohy', combo: null });
  workout.removeCard(0);
  const [card] = cardsOf(workout);
  workout.edit(card.id, card.sets[0].id, { weight: '50', reps: '5' });
  workout.finish();
  assert.deepEqual(store.get().sessions[0].entries.map((entry) => entry.exerciseName), ['Dřep', 'Jinde']);
});
