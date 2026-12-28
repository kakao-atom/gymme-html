import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STEPS } from '../src/views/onboarding/steps.js';

test('průvodce má 11 kroků, projde všechny záložky a nezmiňuje Apple Health', () => {
  assert.equal(STEPS.length, 11);
  assert.deepEqual(STEPS.flatMap((step) => step.tab ?? []), ['training', 'charts', 'calendar', 'history']);
  assert.ok(STEPS.every((step) => !step.text.includes('Apple Health')));
});
