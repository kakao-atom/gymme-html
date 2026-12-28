import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alignCards, shownPerson, skipRow, whoseTurn } from '../src/domain/group-workout.js';
import { cardFromPick, completeRow, isFilled } from '../src/domain/active-workout.js';

const card = (name, states = '') => {
  const base = cardFromPick({ name, muscleGroup: '', combo: null }, null);
  return { ...base, sets: [...states].map((mark, index) => ({ ...base.sets[0], id: `${base.id}-${index}`, completedAt: mark === 'x' ? 'T' : null, isSkipped: mark === '-' })) };
};
const turn = (...states) => whoseTurn(states.map((mark, index) => ({ personId: `P${index + 1}`, card: card('A', mark) })));

test('na řadě je ten, kdo má nejmíň hotových sérií, při shodě podle pořadí', () => {
  assert.equal(turn('ooo', 'ooo', 'ooo'), 'P1');
  assert.equal(turn('xoo', 'ooo', 'ooo'), 'P2');
  assert.equal(turn('xoo', 'xoo', 'ooo'), 'P3');
  assert.equal(turn('xoo', 'xoo', 'xoo'), 'P1');
});
test('vynechaná série se počítá jako hotová a kdo má hotovo, na řadu nejde', () => {
  assert.equal(turn('-oo', 'ooo'), 'P2');
  assert.equal(turn('x', 'xxo'), 'P2');
  assert.equal(turn('x', 'x'), null);
});
test('ruční přepnutí má přednost, po dokončení zůstane první', () => {
  const lanes = [{ personId: 'P1', card: card('A', 'x') }, { personId: 'P2', card: card('A', 'x') }];
  assert.equal(shownPerson(lanes, 'P2'), 'P2');
  assert.equal(shownPerson(lanes, null), 'P1');
  assert.equal(shownPerson(lanes, 'pryč'), 'P1');
});
test('vynechání smaže rozepsané hodnoty a dá se vrátit odkliknutím', () => {
  const base = card('A', 'oo');
  const typed = { ...base, sets: base.sets.map((row) => ({ ...row, weight: '50', reps: '5' })) };
  const skipped = skipRow(typed);
  assert.deepEqual(skipped.sets.map((row) => [row.isSkipped, row.weight]), [[true, ''], [false, '50']]);
  assert.equal(isFilled({ ...skipped.sets[0], weight: '50', reps: '5' }), false);
  const back = { ...skipped, sets: [{ ...skipped.sets[0], weight: '50', reps: '5' }, skipped.sets[1]] };
  assert.equal(completeRow(back, back.sets[0].id, new Date()).row.isSkipped, false);
});
test('odkliknutí prázdné série doplní cíl té správné série', () => {
  const base = card('A', 'oo');
  const planned = { ...base, hint: { lastSets: [], repsTargets: [5, 3], targetWeights: [60, 65], placeholderWeight: null } };
  const { row } = completeRow(planned, planned.sets[1].id, new Date());
  assert.deepEqual([row.weight, row.reps], ['65', '3']);
});
test('karty lidí se srovnají podle cviku, chybějící se založí', () => {
  const lists = alignCards({ P1: [card('A'), card('B')], P2: [card('B'), card('C')] }, ['P1', 'P2'], (_, source) => card(source.name));
  assert.deepEqual(lists.P1.map((item) => item.name), ['A', 'B', 'C']);
  assert.deepEqual(lists.P2.map((item) => item.name), ['A', 'B', 'C']);
  assert.deepEqual(lists.P1.map((item) => item.slot), lists.P2.map((item) => item.slot));
});
