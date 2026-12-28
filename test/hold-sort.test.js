import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edgeSpeed, sortTarget } from '../src/ui/hold-sort.js';

// Sbalené karty: třetí má dvouřádkový název.
const boxes = [{ top: 0, height: 50 }, { top: 60, height: 50 }, { top: 120, height: 80 }, { top: 210, height: 50 }];

test('karta se zařadí podle toho, přes čí polovinu ji uživatel přetáhl', () => {
  assert.equal(sortTarget(boxes, 1, 60), 1);
  assert.equal(sortTarget(boxes, 1, 105), 1);
  assert.equal(sortTarget(boxes, 1, 115), 2);
  assert.equal(sortTarget(boxes, 1, 20), 0);
});

test('přetažení mimo seznam skončí na jeho kraji', () => {
  assert.equal(sortTarget(boxes, 1, 5000), 3);
  assert.equal(sortTarget(boxes, 2, -5000), 0);
});

test('stránka se posouvá jen u okrajů, blíž ke kraji rychleji', () => {
  const speed = (y) => edgeSpeed(y, { startY: 400, screenHeight: 800 });
  assert.equal(speed(500), 0);
  assert.ok(speed(60) < 0);
  assert.ok(speed(10) < speed(60));
  assert.ok(speed(740) > 0);
  assert.equal(speed(-200), speed(0));
});

test('karta zvednutá u okraje stránku neposune, dokud k němu prst nezamíří', () => {
  const speed = (y) => edgeSpeed(y, { startY: 720, screenHeight: 800 });
  assert.equal(speed(720), 0);
  assert.equal(speed(700), 0);
  assert.ok(speed(740) > 0);
});
