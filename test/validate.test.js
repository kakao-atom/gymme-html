import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateState } from '../src/core/validate.js';

const valid = () => ({
  meta: { schemaVersion: 2, createdAt: '2026-12-28T10:00:00.000Z', updatedAt: '2026-12-28T10:00:00.000Z' },
  people: [{ id: 'P1', name: 'Já', color: 1, isArchived: false }],
  settings: {}, catalog: { categories: [], subgroups: [], modifiers: [] }, exercises: [], aliases: {},
  program: { anchorMonday: '2026-10-26', weeks: [] }, dayOverrides: [],
  sessions: [{ id: 'w1', personId: 'P1', date: '2026-12-01', entries: [{ id: 'e1', exerciseName: 'Dřepy', sets: [{ id: 's1', reps: 5, weight: 100, setType: 'T' }] }] }],
  bodyStats: [], scoreEvents: [], readiness: [], healthBaseline: {}, oneRepMax: {}, flags: {},
});

test('platný stav nemá chyby', () => assert.deepEqual(validateState(valid()), []));

test('prázdný vstup je chyba', () => assert.equal(validateState(null).length, 1));

test('najde chybějící část, neplatné datum, typ série i duplicitní ID', () => {
  const state = valid();
  delete state.bodyStats;
  state.sessions[0].date = '2026-13-01';
  state.sessions[0].entries[0].sets.push({ id: 's1', reps: -1, weight: 100, setType: 'X' });
  const errors = validateState(state).join('\n');
  for (const part of ['bodyStats', '2026-13-01', 'setType', 'reps', 'duplicitní']) assert.match(errors, new RegExp(part));
});

test('kotva programu musí být pondělí', () => {
  const state = valid();
  state.program.anchorMonday = '2026-10-27';
  assert.match(validateState(state).join(), /pondělí/);
});
