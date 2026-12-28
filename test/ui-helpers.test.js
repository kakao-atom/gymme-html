import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REST_EXTEND_SECONDS, extendRest, formatRest, holdLabel, remainingMs, restLabel } from '../src/domain/rest.js';
import { plural, setCountLabel, setsSummary, setText } from '../src/ui/format.js';
import { dropIndex, swipeDirection } from '../src/ui/gestures.js';

const set = (weight, reps, over = {}) => ({ weight, reps, durationSeconds: null, ...over });

test('pauza se zobrazuje zaokrouhlená nahoru', () => {
  assert.equal(formatRest(64_001), '1:05');
  assert.equal(formatRest(0), '0:00');
  assert.equal(remainingMs(1000, 5000), 0);
});

test('prodloužení přidá čas ke konci, doběhlou pauzu prodlouží od teď', () => {
  assert.equal(extendRest(10_000, 5000), 10_000 + REST_EXTEND_SECONDS * 1000);
  assert.equal(extendRest(1000, 5000), 5000 + REST_EXTEND_SECONDS * 1000);
});

test('popisky pauzy a výdrže', () => {
  assert.deepEqual([restLabel(30), restLabel(120)], ['30 s', '2:00']);
  assert.deepEqual([holdLabel(45), holdLabel(1200), holdLabel(90)], ['45 s', '20 min', '1:30']);
});

test('české skloňování počtu', () => {
  assert.deepEqual([1, 2, 5, 0].map((count) => plural(count, ['den', 'dny', 'dní'])), ['den', 'dny', 'dní', 'dní']);
  assert.equal(setCountLabel(3), '3 série');
});

test('souhrn sérií: stejné se sloučí, různé se vypíšou od nejtěžší', () => {
  assert.equal(setsSummary([set(100, 8), set(100, 8), set(100, 8)]), '3 × 8 · 100 kg');
  assert.equal(setsSummary([set(90, 10), set(100, 8)]), '100×8, 90×10');
});

test('výdrž se píše v sekundách', () => {
  assert.equal(setsSummary([set(0, 0, { durationSeconds: 30 })]), '30 s');
  assert.equal(setText(set(10, 0, { durationSeconds: 30 })), '10 kg · 30 s');
  assert.equal(setText(set(82.5, 5)), '82,5×5');
});

test('záložka se přepne jen jasným vodorovným přejetím', () => {
  assert.equal(swipeDirection(-120, 10), 1);
  assert.equal(swipeDirection(120, 10), -1);
  assert.equal(swipeDirection(-40, 0), 0);
  assert.equal(swipeDirection(-120, 100), 0);
});

test('přetažený řádek zůstane v mezích seznamu', () => {
  assert.equal(dropIndex(1, 60, 50, 4), 2);
  assert.equal(dropIndex(1, 900, 50, 4), 3);
  assert.equal(dropIndex(1, -900, 50, 4), 0);
});
