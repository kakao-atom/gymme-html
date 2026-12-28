import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setCurrentWeek, weekIndex } from '../src/domain/plan-calendar.js';

const program = { anchorMonday: '2026-10-26', weeks: [{}, {}, {}, {}] };

test('týden plánu se opakuje po délce cyklu, i před kotvou', () => {
  assert.equal(weekIndex(program, '2026-10-26'), 0);
  assert.equal(weekIndex(program, '2026-11-08'), 1);
  assert.equal(weekIndex(program, '2026-11-23'), 0);
  assert.equal(weekIndex(program, '2026-10-25'), 3);
});

test('nastavení aktuálního týdne posune kotvu a původní program nezmění', () => {
  const moved = setCurrentWeek(program, 2, '2026-12-30');
  assert.equal(moved.anchorMonday, '2026-12-14');
  assert.equal(weekIndex(moved, '2026-12-30'), 2);
  assert.equal(program.anchorMonday, '2026-10-26');
});

test('program bez týdnů má index 0', () => assert.equal(weekIndex({ ...program, weeks: [] }, '2026-12-30'), 0));
