import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STEPS } from '../src/views/onboarding/steps.js';

test('průvodce projde všechny záložky a nezmiňuje Apple Health ani skryté části', () => {
  assert.equal(STEPS.length, 10);
  assert.deepEqual(STEPS.flatMap((step) => step.tab ?? []), ['training', 'charts', 'calendar', 'history']);
  assert.ok(STEPS.every((step) => !/Apple Health|Readiness|body/.test(`${step.title} ${step.text}`)));
});
