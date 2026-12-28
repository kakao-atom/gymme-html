import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectStates, mergeStates } from '../src/core/merge.js';
import { createEmptyState } from '../src/core/state.js';
import { createStore } from '../src/core/store.js';
import { validateState } from '../src/core/validate.js';
import { addWorkingRow } from '../src/domain/active-workout.js';
import { renameReferences } from '../src/domain/catalog.js';
import { newExercise, newSet, restDay } from '../src/domain/plan.js';
import { isCardDone, lastEffort, needsFeedback, ratingList, ratingOf, setRating, showsEffort, showsRating } from '../src/domain/ratings.js';
import { createWorkout } from '../src/views/trenink/workout.js';
import { mergePhone } from '../tools/ios-export/upload.mjs';
import { describePlan } from '../tools/plan.mjs';
import { makeState } from './support/state.js';

const DAY = '2026-12-28'; // pondělí
const RATING = { stars: 2, note: 'bolí rameno' };
const SAVED = { ...RATING, ratedOn: DAY };

test('hodnocení se uloží, upraví a prázdné smaže', () => {
  const rated = setRating(makeState(), 'P1', 'Tlaky', { stars: 2, note: ' bolí rameno ' }, DAY);
  assert.deepEqual(ratingOf(rated, 'P1', 'Tlaky'), SAVED);
  assert.equal(ratingOf(rated, 'P2', 'Tlaky'), null);
  assert.equal(ratingOf(setRating(rated, 'P1', 'Tlaky', {}, DAY), 'P1', 'Tlaky'), null);
  const plain = makeState();
  assert.equal(setRating(plain, 'P1', 'Tlaky', {}, DAY), plain);
});

test('přehled je od nejhorších, jen s poznámkou na konci', () => {
  const add = (state, [name, stars]) => setRating(state, 'P1', name, { stars, note: 'x' }, DAY);
  const state = [['B', 5], ['C', null], ['A', 1]].reduce(add, makeState());
  assert.deepEqual(ratingList(state, 'P1').map(({ name }) => name), ['A', 'B', 'C']);
});

test('kontrola dat odmítne neplatné hodnocení i náročnost', () => {
  const errors = (exerciseRatings) => validateState(makeState(undefined, { exerciseRatings })).length;
  assert.deepEqual([errors({ P1: { A: SAVED } }), errors({ P1: { A: { ...SAVED, stars: 6 } } }), errors({ P9: {} }), errors([])], [0, 1, 1, 1]);
  const session = (effort) => makeState(undefined, { sessions: [{ id: 'S', date: DAY, entries: [{ id: 'E', effort, sets: [] }] }] });
  assert.deepEqual([undefined, null, 3, 0, 9].map((effort) => validateState(session(effort)).length), [0, 0, 0, 1, 1]);
});

test('hodnocení přežije sloučení, připojení, přejmenování i nahrání z telefonu', () => {
  const plain = makeState();
  const mine = setRating(plain, 'P1', 'A', RATING, DAY);
  const theirs = setRating(plain, 'P1', 'B', RATING, DAY);
  assert.deepEqual(Object.keys(mergeStates(plain, mine, theirs).exerciseRatings.P1).sort(), ['A', 'B']);
  assert.deepEqual(connectStates(mine, plain).exerciseRatings, mine.exerciseRatings);
  assert.equal('exerciseRatings' in mergeStates(plain, plain, plain), false);
  assert.deepEqual(mergePhone(plain, mine).exerciseRatings, mine.exerciseRatings);
  assert.deepEqual(Object.keys(renameReferences(mine, { A: 'Nový' }).exerciseRatings.P1), ['Nový']);
});

function setup({ people = ['P1'] } = {}) {
  const exercise = newExercise({ name: 'Tlaky', muscleGroup: 'Prsa', setPlan: [1, 2].map(() => newSet('T', { reps: '5', weight: 80 })) });
  const days = [{ ...restDay(0), name: 'Tlak', isRest: false, exercises: [exercise] }, ...[1, 2, 3, 4, 5, 6].map(restDay)];
  const now = () => new Date('2026-12-28T10:00:00Z');
  const store = createStore({ ...createEmptyState(now()), people: people.map((id, index) => ({ id, name: id, color: index + 1, isArchived: false })),
    program: { anchorMonday: DAY, weeks: [{ id: 'W', label: '', focus: '', days }] } }, { now });
  const local = { getItem: () => null, setItem() {}, removeItem() {} };
  const workout = createWorkout({ store, local, now, today: () => DAY });
  workout.startFromPlan(DAY, people);
  const card = (personId = 'P1') => workout.cards(personId)[0];
  const shows = (personId = 'P1') => showsRating(card(personId), ratingOf(store.get(), personId, 'Tlaky'));
  const complete = (index, personId = 'P1') => workout.complete(card(personId).id, card(personId).sets[index].id);
  return { store, workout, card, shows, complete };
}
const entryOf = (store) => store.get().sessions[0].entries[0];

test('hvězdičky se nabídnou po poslední sérii a po potvrzení už ne, ani příště', () => {
  const { store, workout, card, shows, complete } = setup();
  complete(0);
  assert.equal(shows(), false);
  complete(1);
  assert.equal(shows(), true);
  workout.editRating(card().id, { stars: 2 });
  workout.editRating(card().id, { note: 'bolí rameno' });
  assert.equal(ratingOf(store.get(), 'P1', 'Tlaky'), null);
  workout.confirmRating(card().id);
  assert.equal(shows(), false);
  assert.deepEqual(ratingOf(store.get(), 'P1', 'Tlaky'), SAVED);
  workout.end();
  workout.resume(DAY);
  assert.equal(shows(), false);
  workout.toggleRating(card().id);
  assert.equal(shows(), true);
  assert.deepEqual(workout.rating(card().id), RATING);
});

test('náročnost se ukáže až po celém cviku a po přidání série zase zmizí', () => {
  const { workout, card, complete } = setup();
  complete(0);
  assert.equal(isCardDone(card()), false);
  complete(1);
  assert.equal(isCardDone(card()), true);
  workout.changeCard(card().id, addWorkingRow);
  assert.equal(isCardDone(card()), false);
});

test('u cviku jen s rozehřátím se náročnost neukáže a na nic se nečeká', () => {
  const done = (setType, over = {}) => ({ setType, tag: 'normal', completedAt: '2026-12-28T10:00:00Z', isSkipped: false, ...over });
  const card = (...sets) => ({ sets, effort: null, isRatingClosed: true });
  assert.equal(showsEffort(card(done('R'), done('R'))), false);
  assert.equal(needsFeedback(card(done('R')), null), false);
  assert.equal(showsRating({ ...card(done('R')), isRatingClosed: false }, null), true);
  assert.equal(showsEffort(card(done('R'), done('T', { completedAt: null, isSkipped: true }))), false);
  assert.deepEqual(['T', 'L', 'D'].map((type) => showsEffort(card(done('R'), done(type)))), [true, true, true]);
  assert.equal(showsEffort(card(done('R'), done('T', { completedAt: null }))), false);
});

test('potvrzení bez hvězdiček řádek schová jen pro tenhle trénink', () => {
  const { store, workout, card, shows, complete } = setup();
  [0, 1].forEach((index) => complete(index));
  workout.confirmRating(card().id);
  assert.equal(shows(), false);
  assert.equal(store.get().exerciseRatings, undefined);
  workout.end();
  workout.resume(DAY);
  assert.equal(shows(), true);
});

test('náročnost se uloží hned k cviku s vahami a jde načíst i zrušit', () => {
  const { store, workout, card, complete } = setup();
  [0, 1].forEach((index) => complete(index));
  assert.equal('effort' in entryOf(store), false);
  workout.setEffort(card().id, 4);
  assert.equal(entryOf(store).effort, 4);
  assert.deepEqual(validateState(store.get()), []);
  workout.end();
  workout.resume(DAY);
  assert.equal(card().effort, 4);
  assert.deepEqual(lastEffort(store.get().sessions, 'Tlaky').sets.map((set) => set.weight), [80, 80]);
  workout.setEffort(card().id, null);
  assert.equal('effort' in entryOf(store), false);
});

test('Uložit trénink uloží i nepotvrzené hodnocení', () => {
  const { store, workout, card, complete } = setup();
  [0, 1].forEach((index) => complete(index));
  workout.editRating(card().id, { stars: 5 });
  workout.finish();
  assert.equal(ratingOf(store.get(), 'P1', 'Tlaky').stars, 5);
  assert.ok(store.get().sessions[0].finishedAt);
});

test('po docvičení se karta postupně nabídne každému, kdo ještě nehodnotil', () => {
  const { workout, card, complete } = setup({ people: ['P1', 'P2'] });
  [0, 1].forEach((index) => { complete(index, 'P1'); complete(index, 'P2'); });
  assert.equal(workout.shown(0), 'P1');
  workout.setEffort(card('P1').id, 3);
  assert.equal(workout.shown(0), 'P1');
  workout.confirmRating(card('P1').id);
  assert.equal(workout.shown(0), 'P2');
  assert.equal(needsFeedback(card('P2'), null), true);
});

test('výpis plánu ukáže hodnocení i náročnost s vahami', () => {
  const { store, workout, card, complete } = setup();
  [0, 1].forEach((index) => complete(index));
  workout.setEffort(card().id, 4);
  const text = describePlan(setRating(store.get(), 'P1', 'Tlaky', RATING, DAY));
  assert.match(text, /★ 2\/5 „bolí rameno“/);
  assert.match(text, /náročnost 4\/5 těžké \(2026-12-28: 80×5, 80×5\)/);
});
