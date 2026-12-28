import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flatten } from '../src/core/flatten.js';
import { exerciseSeries } from '../src/domain/chart-data.js';
import { nextLoad } from '../src/domain/load-grid.js';
import { calc1RM, volumeOf, weightLabel } from '../src/domain/workout.js';
import { history, makeEntry, makeSession, makeSet } from './support/builders.js';
import { makeState } from './support/state.js';

const PRESS = 'Tlaky · Jednoruč · Šikmá lavice';
const BENCH = 'Tlaky · Obouruč · Rovná lavice';
const entry = (name, ...sets) => makeEntry(name, sets.map((set) => makeSet(...set)));

test('nazvedaná váha: Jednoruč se počítá dvakrát, ostatní jednou', () => {
  assert.equal(volumeOf([entry(PRESS, ['T', 40, 10])]), 800);
  assert.equal(volumeOf([entry('Výpady · Jednoruč · Dozadu', ['T', 30, 8])]), 480);
  assert.equal(volumeOf([entry(BENCH, ['T', 100, 5])]), 500);
  assert.equal(volumeOf([entry('Triceps · Kladky · Lano', ['T', 70, 10])]), 700);
  assert.equal(volumeOf([entry(PRESS, ['R', 20, 10], ['T', 40, 10], ['D', 30, 10]), entry(BENCH, ['T', 100, 5])]), 1900);
  assert.equal(volumeOf([]), 0);
});

test('stejně to počítá tabulka i graf, maximum zůstává na jednu činku', () => {
  const sessions = [makeSession('2026-12-28', [entry(PRESS, ['T', 40, 10]), entry(BENCH, ['T', 100, 5])])];
  assert.equal(flatten(makeState(undefined, { sessions })).sessions[0].volumeKg, 1300);
  const value = (mode) => exerciseSeries([history('2026-12-28', PRESS, [['T', 40, 10]])], PRESS, { mode, days: null, today: '2026-12-28' })[0].value;
  assert.deepEqual([value('volume'), value('maxWeight'), value('oneRM')], [800, 40, calc1RM(40, 10)]);
});

test('popisek řekne, že se píše jedna činka, a krok je 2,5 kg', () => {
  assert.equal(weightLabel(PRESS), 'Kg / činka');
  assert.equal(weightLabel(BENCH), 'Váha (kg)');
  assert.equal(nextLoad(30, PRESS), 32.5);
});
