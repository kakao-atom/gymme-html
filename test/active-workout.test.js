import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addWarmupRow, addWorkingRow, cardEstimate, cardFromEntry, cardFromPlan, cardFromPick, completeRow, exerciseHint, hasEnteredValues,
  insertCard, isFilled, missingPlanned, moveCard, prefillRow, replaceExercise, rowPlaceholders, updateRow,
} from '../src/domain/active-workout.js';
import { applySetPlan, newExercise, newSet } from '../src/domain/plan.js';
import { history, makeEntry, makeSet } from './support/builders.js';

const BENCH = 'Tlaky · Obouruč · Rovná lavice';
const context = { date: '2026-12-28', sessions: [history('2026-12-21', BENCH, [['T', 90, 5], ['T', 92.5, 4]])], readiness: null, manualMaxes: {} };
const plan = (sets, over = {}) => applySetPlan(newExercise({ name: BENCH, muscleGroup: 'Prsa', defaultRestSeconds: 180, ...over }), sets);
const cardOf = (planned, phase = null) => cardFromPlan(planned, { phase, hint: exerciseHint({ name: planned.name, planned, phase, context }) });

test('karta z plánu má typy, cíle a pauzy', () => {
  const card = cardOf(plan([newSet('R'), newSet('T', { reps: '8-10' }), newSet('T', { reps: '6', restSeconds: 90 })]));
  assert.deepEqual(card.sets.map((r) => [r.setType, r.targetReps, r.targetWeight, r.restSeconds]), [
    ['R', null, null, 180], ['T', 8, 92.5, 180], ['T', 6, 92.5, 90]]);
  assert.equal(card.hint.lastText, 'Minule (21. 12.): 90 × 5, 92,5 × 4');
});

test('předvyplnění: cíl, jinak minulá série, jinak nula', () => {
  const card = cardFromPick({ name: BENCH, muscleGroup: 'Prsa', combo: null }, exerciseHint({ name: BENCH, muscleGroup: 'Prsa', planned: null, phase: null, context }));
  const two = addWorkingRow(card);
  assert.deepEqual(two.sets.map((row) => rowPlaceholders(two, row)), [{ weight: '90', reps: '5' }, { weight: '92,5', reps: '4' }]);
  const unknown = cardFromPick({ name: 'Y', muscleGroup: 'Prsa', combo: null }, exerciseHint({ name: 'Y', muscleGroup: 'Prsa', planned: null, phase: null, context }));
  assert.deepEqual(rowPlaceholders(unknown, unknown.sets[0]), { weight: '0', reps: '0' });
  const side = cardOf(plan([newSet('T', { reps: '8' })], { name: 'Výpady', muscleGroup: 'Nohy', perSide: true }));
  assert.equal(rowPlaceholders(side, side.sets[0]).reps, '8/noha');
});

test('odkliknutí prázdné série ji doplní z předvyplnění', () => {
  const card = cardOf(plan([newSet('T', { reps: '5' })]));
  const { card: done, isNew, row } = completeRow(card, card.sets[0].id, new Date('2026-12-28T10:00:00Z'));
  assert.deepEqual([row.weight, row.reps, row.completedAt, isNew], ['92,5', '5', '2026-12-28T10:00:00.000Z', true]);
  const again = completeRow(updateRow(done, row.id, { reps: '6' }), row.id, new Date('2026-12-28T11:00:00Z'));
  assert.equal(again.isNew, false);
  assert.equal(again.row.completedAt, '2026-12-28T10:00:00.000Z');
});

test('co se dá uložit', () => {
  const row = (over) => ({ ...cardOf(plan([newSet('T')])).sets[0], targetWeight: null, ...over });
  assert.equal(isFilled(row({ weight: '82,5', reps: '5' })), true);
  assert.equal(isFilled(row({ weight: '', reps: '5' })), false);
  assert.equal(isFilled(row({ weight: '', reps: '5', isWeightOptional: true })), true);
  assert.equal(isFilled(row({ holdSeconds: 30, duration: '30' })), true);
  assert.equal(isFilled(row({ holdSeconds: 30 })), false);
  assert.equal(completeRow({ ...cardOf(plan([newSet('T')])), hint: null, sets: [row({ id: 'A' })] }, 'A', new Date()), null);
  assert.equal(prefillRow(row({ holdSeconds: 45 }), { weight: '–', reps: '45 s' }).duration, '45');
});

test('rozehřátí patří před pracovní série', () => {
  const card = addWarmupRow(addWarmupRow(cardOf(plan([newSet('T')]))));
  assert.deepEqual(card.sets.map((row) => row.setType), ['R', 'R', 'T']);
  assert.equal(addWorkingRow(card).sets.at(-1).restSeconds, 180);
});

test('výměna cviku smaže jen váhy', () => {
  const card = updateRow(cardOf(plan([newSet('T', { reps: '5' })])), undefined, {});
  const filled = { ...card, legacyName: 'Bench press', sets: [{ ...card.sets[0], weight: '90', reps: '5' }] };
  assert.equal(hasEnteredValues(filled), true);
  const swapped = replaceExercise(filled, { name: 'Y', muscleGroup: 'Záda', combo: null }, null);
  assert.deepEqual([swapped.name, swapped.legacyName, swapped.sets[0].weight, swapped.sets[0].reps], ['Y', null, '', '5']);
});

test('uložený záznam jde načíst zpět beze ztráty přesnosti', () => {
  const entry = makeEntry(BENCH, [makeSet('T', 82.25, 5, { completedAt: '2026-12-01T10:00:00.000Z' }), makeSet('R', 40, 8), makeSet('L', 0, 0, { durationSeconds: 30 })], { phase: 'volume', legacyName: 'Bench press' });
  const card = cardFromEntry(entry, { date: '2026-12-01', hint: null, note: 'pozn.' });
  assert.deepEqual(card.sets.map((row) => [row.setType, row.weight, row.reps, row.duration]), [['R', '40', '8', ''], ['T', '82,25', '5', ''], ['L', '', '', '30']]);
  assert.deepEqual(card.sets.map((row) => row.isCompletedAtBackfilled), [true, false, true]);
  assert.deepEqual([card.id, card.phase, card.legacyName, card.note], [entry.id, 'volume', 'Bench press', 'pozn.']);
});

test('odhad maxima karty bere i desetinnou čárku a vynechá rozehřátí', () => {
  const card = cardOf(plan([newSet('R'), newSet('T')]));
  const sets = [{ ...card.sets[0], weight: '200', reps: '5' }, { ...card.sets[1], weight: '82,5', reps: '1' }];
  assert.equal(cardEstimate({ ...card, sets }), 82);
});

test('pořadí karet a chybějící cviky z plánu', () => {
  const [a, b, c] = ['A', 'B', 'C'].map((name) => ({ name }));
  assert.deepEqual(insertCard([a, b], c, 'end'), [a, b, c]);
  assert.deepEqual(insertCard([a, b], c, 'start'), [c, a, b]);
  assert.deepEqual(moveCard([a, b, c], 2, 0), [c, a, b]);
  assert.deepEqual(moveCard([a, b, c], 0, 5), [a, b, c]);
  assert.deepEqual(missingPlanned([a], [{ name: 'A' }, { name: 'B' }]), [{ name: 'B' }]);
});

test('po sérii s nepoužitelnou dvojicí 25 kg appka navrhne jinou váhu, minulý výkon ukáže beze změny', () => {
  const name = 'Tlaky · Jednoruč · Na ramena, V sedě';
  const sessions = [history('2026-12-21', name, [['T', 25, 8], ['T', 25, 6]])];
  const planned = plan([newSet('T', { reps: '8' }), newSet('T', { reps: '8' })], { name, muscleGroup: 'Ramena' });
  const hint = exerciseHint({ name, planned, phase: null, context: { ...context, sessions } });
  assert.match(hint.lastText, /25 × 8/);
  assert.deepEqual([hint.placeholderWeight, hint.targetWeights, hint.advice.weight], [22.5, [22.5, 22.5], 22.5]);
  const picked = cardFromPick({ name, muscleGroup: 'Ramena', combo: null }, exerciseHint({ name, planned: null, phase: null, context: { ...context, sessions } }));
  assert.equal(rowPlaceholders(picked, picked.sets[0]).weight, '22,5');
});
