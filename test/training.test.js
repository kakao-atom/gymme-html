import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  editPercent, editRange, formatPercent, formatRange, parseIntRange, parsePercentRange, PHASES, ROLES, roleByTitle, techniqueLabel,
} from '../src/domain/training.js';

test('štítky technik', () => {
  const labels = [
    [{ kind: 'paused', seconds: 2, position: 'na hrudi' }, 'pauza 2 s na hrudi'],
    [{ kind: 'paused', seconds: 2, position: '' }, 'pauza 2 s'],
    [{ kind: 'eccentric', seconds: 3 }, '3 s spouštění'],
    [{ kind: 'tempo', value: '3-2-1' }, 'tempo 3-2-1'],
    [{ kind: 'hold', seconds: 2, position: 'výdrž nahoře' }, '2 s výdrž nahoře'],
    [{ kind: 'hold', seconds: 2, position: '' }, 'výdrž 2 s'],
    [{ kind: 'explosive' }, 'výbušně'], [{ kind: 'twentyOne' }, '„21“'], [{ kind: 'oneAndHalf' }, '1,5 opak.'],
    [{ kind: 'restPause' }, 'rest-pause'], [{ kind: 'dropSet' }, 'drop set'],
  ];
  for (const [technique, label] of labels) assert.equal(techniqueLabel(technique), label);
});

test('názvy fází a rolí', () => {
  assert.equal(PHASES.deload.title, 'DELOAD');
  assert.equal(PHASES.deload.subtitle, 'lehce, cca −40 % sérií');
  assert.equal(PHASES.technique.subtitle, 'pauzy, pomalé tempo');
  assert.equal(ROLES.secondary.title, 'Sekundár – pomalu');
  assert.equal(roleByTitle('Primár – objem'), 'primaryVolume');
  assert.equal(roleByTitle('Nesmysl'), null);
  assert.deepEqual(Object.values(ROLES).map((role) => role.rest), [30, 180, 90, 75, 45]);
});

test('zápis rozsahů v editoru', () => {
  assert.deepEqual(parseIntRange('1-2'), [1, 2]);
  assert.deepEqual(parseIntRange('1–2'), [1, 2]);
  assert.deepEqual(parseIntRange(' 3 '), [3, 3]);
  assert.deepEqual(parseIntRange('3-1'), [1, 3]);
  for (const text of ['', 'abc', '1-2-3']) assert.equal(parseIntRange(text), null, text);
  assert.deepEqual(parsePercentRange('65-70'), [0.65, 0.7]);
  assert.deepEqual(parsePercentRange('60 %'), [0.6, 0.6]);
  assert.equal(parsePercentRange('0'), null);
  assert.equal(parsePercentRange('150'), null);
  assert.equal(editRange([1, 2]), '1-2');
  assert.equal(editRange([3, 3]), '3');
  assert.equal(editRange(null), '');
  assert.equal(editPercent([0.65, 0.7]), '65-70');
  assert.equal(formatRange([1, 2]), '1–2');
  assert.equal(formatPercent([0.65, 0.7]), '65–70 %');
  assert.equal(formatPercent([0.6, 0.6]), '60 %');
});
