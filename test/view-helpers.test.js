import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyState } from '../src/core/state.js';
import { monthGrid, shiftMonth } from '../src/views/kalendar/calendar-view.js';
import { restOptions, toggleTechnique } from '../src/views/kalendar/exercise-editor.js';
import { parseReadinessForm } from '../src/views/trenink/readiness-card.js';
import { saveBodyStat } from '../src/views/trenink/widgets.js';

const NOW = new Date('2026-12-28T10:00:00Z');

test('měsíc začíná ve správném sloupci a má celé týdny', () => {
  const december = monthGrid('2026-12-28'); // 1. 12. 2026 je úterý
  assert.deepEqual(december.slice(0, 2), [null, '2026-12-01']);
  assert.equal(december.length, 35);
  assert.equal(december.filter(Boolean).length, 31);
  assert.equal(monthGrid('2027-02-10').length, 28);
});

test('listování měsíci přes konec roku', () => {
  assert.equal(shiftMonth('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftMonth('2027-01-15', -1).slice(0, 7), '2026-12');
});

test('nabídka pauz obsahuje i vlastní hodnotu z programu', () => {
  assert.ok(restOptions(75).some(([value]) => value === 75));
  assert.deepEqual(restOptions(null, 90)[0], [null, '1:30 (výchozí)']);
});

test('technika se zapne a stejným klepnutím vypne', () => {
  const on = toggleTechnique([{ kind: 'paused', seconds: 2, position: 'dole' }], { kind: 'dropSet' });
  assert.equal(on.length, 2);
  assert.deepEqual(toggleTechnique(on, { kind: 'paused', seconds: 2, position: 'dole' }), [{ kind: 'dropSet' }]);
});

test('ranní formulář přijme čárku i prázdná pole a odmítne překlep', () => {
  assert.deepEqual(parseReadinessForm({ sleepHours: '7,5' }).values, { sleepHours: 7.5, restingHR: null, hrv: null, steps: null });
  assert.equal(parseReadinessForm({ sleepHours: '75' }).invalid, 'sleepHours');
  assert.equal(parseReadinessForm({ restingHR: 'abc' }).invalid, 'restingHR');
});

test('druhé uložení téhož dne doplní chybějící míru a první nechá', () => {
  const first = saveBodyStat(createEmptyState(NOW), { weight: 82.4, waist: null }, { day: '2026-12-28', now: NOW });
  const second = saveBodyStat(first, { weight: null, waist: 84 }, { day: '2026-12-28', now: NOW });
  assert.equal(second.bodyStats.length, 1);
  assert.deepEqual([second.bodyStats[0].weight, second.bodyStats[0].waist], [82.4, 84]);
});
