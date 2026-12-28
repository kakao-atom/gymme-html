import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCatalog } from '../src/domain/catalog.js';
import { importEntries, parseImport, previewImport } from '../src/domain/import.js';
import { createSeedState } from '../src/seed/seed-state.js';
import { history } from './support/builders.js';
import { makeState } from './support/state.js';

const BENCH = 'Tlaky · Obouruč · Rovná lavice';
const seed = createSeedState(new Date('2026-12-28T10:00:00Z'));
const NOW = new Date('2026-12-28T10:00:00Z');
const run = (state, entries, strategy = 'skip') => importEntries(state, entries, { strategy, now: NOW });

test('přijme obálku, pole i text ze schránky', () => {
  const entry = { date: '2026-12-01', bodyStats: { weight: 80 } };
  for (const text of [JSON.stringify({ entries: [entry] }), JSON.stringify([entry]), `\`\`\`json\n${JSON.stringify([entry])}\n\`\`\``]) {
    assert.equal(parseImport(text)[0].date, '2026-12-01');
  }
  assert.throws(() => parseImport('  '), /prázdn/);
  assert.throws(() => parseImport('ahoj'), /platný JSON/);
  assert.throws(() => parseImport('[{"lifts":[]}]'), /#1/);
  assert.throws(() => parseImport('[{"date":"2026-13-01"}]'), /datum/);
  assert.throws(() => parseImport('[{"date":"2026-12-01","lifts":[{"exercise":"A","sets":[{"weight":"x"}]}]}]'), /#1.*lifts/);
});

test('náhled pozná cviky a kolize', () => {
  const state = { ...seed, sessions: [history('2026-12-01', 'A', [['T', 50, 5]])] };
  const preview = previewImport(state, parseImport(JSON.stringify([
    { date: '2026-12-01', lifts: [{ exercise: 'Bench Press', sets: [{ weight: 80 }] }, { exercise: 'Neznámý', sets: [{ weight: 10 }] }] },
    { date: '2026-12-02', bodyStats: { weight: 80 } }])));
  assert.deepEqual(preview, {
    bodyStats: 1, sessions: 1, conflicts: ['2026-12-01'],
    exercises: [{ name: 'Bench Press', matchedName: BENCH }, { name: 'Neznámý', matchedName: null }] });
});

test('import založí trénink, měření i neznámý cvik', () => {
  const { state, result } = run(seed, [{
    date: '2026-12-01', bodyStats: { weight: 80.5, waist: 85 }, note: 'ráno',
    lifts: [{ exercise: 'Bench press', sets: [{ weight: 80, reps: 5, count: 3 }, { weight: 40, reps: 8, type: 'r' }, { reps: 5 }] },
      { exercise: 'Podivný cvik', sets: [{ weight: 10 }] }],
  }]);
  const [session] = state.sessions;
  assert.deepEqual(session.entries.map((e) => [e.exerciseName, e.orderIndex, e.sets.length]), [[BENCH, 0, 4], ['Podivný cvik', 1, 1]]);
  assert.deepEqual(session.entries[0].sets.map((s) => s.setType), ['T', 'T', 'T', 'R']);
  assert.ok(session.entries[0].categoryID);
  assert.equal(session.entries[1].sets[0].reps, 1);
  assert.equal(state.bodyStats[0].note, 'ráno');
  assert.ok(state.exercises.some((e) => e.name === 'Podivný cvik' && !e.categoryID));
  assert.deepEqual(result, { bodyStats: 1, sessions: 1, sets: 5, skipped: 0, unmatched: ['Podivný cvik'] });
});

test('kolize se přeskočí nebo přepíše', () => {
  const state = makeState(undefined, { catalog: createCatalog(), sessions: [history('2026-12-01', 'A', [['T', 50, 5]])],
    bodyStats: [{ id: 'B', date: '2026-12-01', weight: 79, waist: null, note: null, isImported: false, createdAt: NOW.toISOString() }] });
  const entries = [{ date: '2026-12-01', bodyStats: { weight: 80 }, lifts: [{ exercise: 'A', sets: [{ weight: 60, reps: 5 }] }] }];
  const skipped = run(state, entries);
  assert.equal(skipped.result.skipped, 2);
  assert.deepEqual(skipped.state.sessions, state.sessions);
  const overwritten = run(state, entries, 'overwrite').state;
  assert.equal(overwritten.sessions[0].id, state.sessions[0].id);
  assert.equal(overwritten.sessions[0].entries[0].sets[0].weight, 60);
  assert.deepEqual([overwritten.bodyStats[0].id, overwritten.bodyStats[0].weight], ['B', 80]);
});
