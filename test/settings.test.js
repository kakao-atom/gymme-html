import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyState } from '../src/core/state.js';
import { estimateText, setOneRepMax } from '../src/views/nastaveni/settings-sheet.js';

test('odhad maxima ukazuje, odkud je', () => {
  assert.equal(estimateText({ value: 114.6, date: '2026-11-04', weight: 90, reps: 8 }), 'Odhad z historie: 114 kg (4. 11., 90×8)');
  assert.equal(estimateText(null), 'Odhad z historie: zatím žádný');
});

test('vlastní maximum: čárka, překlep, smazání', () => {
  const saved = setOneRepMax(createEmptyState(), 'Dřep', '142,5');
  assert.deepEqual(saved.oneRepMax, { Dřep: 142.5 });
  assert.equal(setOneRepMax(saved, 'Dřep', 'abc'), saved);
  assert.deepEqual(setOneRepMax(saved, 'Dřep', '').oneRepMax, {});
  assert.deepEqual(setOneRepMax(saved, 'Dřep', '0').oneRepMax, {});
});
