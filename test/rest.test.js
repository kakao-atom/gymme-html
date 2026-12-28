import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restCue } from '../src/domain/rest.js';

test('poslední tři vteřiny pauzy se odpočítávají', () => {
  assert.deepEqual([11_000, 10_000, 4000, 3000, 2500, 2000, 1000, 1, 0].map(restCue),
    [null, 'warning', 'warning', 'count3', 'count3', 'count2', 'count1', 'count1', 'end']);
});
