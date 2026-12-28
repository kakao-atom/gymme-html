import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, dayOf, formatDay, mondayOf, weekdayIndex, weeksBetween } from '../src/core/dates.js';

test('pondělí má index 0 a neděle 6', () => {
  assert.equal(weekdayIndex('2026-11-30'), 0);
  assert.equal(weekdayIndex('2026-12-01'), 1);
  assert.equal(weekdayIndex('2026-12-06'), 6);
});

test('pondělí týdne se najde i přes přelom roku', () => {
  assert.equal(mondayOf('2026-10-26'), '2026-10-26');
  assert.equal(mondayOf('2027-01-03'), '2026-12-28');
});

test('přičítání dnů zvládne konec měsíce, přestupný rok i změnu času', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-10-26', -1), '2026-10-25');
});

test('počet týdnů nerozhodí letní čas a do minulosti je záporný', () => {
  assert.equal(weeksBetween('2026-10-19', '2026-10-26'), 1);
  assert.equal(weeksBetween('2026-03-23', '2026-04-05'), 1);
  assert.equal(weeksBetween('2026-10-26', '2026-10-25'), -1);
  assert.equal(weeksBetween('2026-10-26', '2026-11-01'), 0);
});

test('den se bere z místního času', () => {
  assert.equal(dayOf(new Date(2026, 11, 28, 0, 5)), '2026-12-28');
  assert.equal(dayOf(new Date(2026, 11, 28, 23, 55)), '2026-12-28');
});

test('datum se vypíše česky', () => assert.equal(formatDay('2026-12-01'), '1. 12. 2026'));
