import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeState } from '../src/core/state.js';
import { history } from './support/builders.js';
import { makeState } from './support/state.js';
import { mergePhone, upload } from '../tools/ios-export/upload.mjs';

const state = {
  meta: { schemaVersion: 1, createdAt: '2026-12-28T10:00:00.000Z', updatedAt: '2026-12-28T10:00:00.000Z' },
  settings: {}, catalog: {}, exercises: [], aliases: {}, program: { anchorMonday: '2026-10-26', weeks: [] }, dayOverrides: [],
  sessions: [], bodyStats: [], readiness: [], healthBaseline: null, oneRepMax: {}, flags: {},
  scoreEvents: [{ id: 'p1', type: 'workout_completed', date: '2026-12-01', metadata: '' }],
};

// Tabulka v paměti: odpovídá stejně jako Apps Script.
function fakeSheet(stored = null, { corrupt = false } = {}) {
  const calls = [];
  let current = stored;
  const fetch = async (_url, { body }) => {
    const request = JSON.parse(body);
    calls.push(request);
    if (request.token !== 'test-token') return Response.json({ ok: false, error: 'unauthorized' });
    if (request.action === 'pull') return Response.json({ ok: true, state: current });
    current = corrupt ? {} : request.state;
    return Response.json({ ok: true });
  };
  return { fetch, calls };
}
const options = { state, url: 'https://sheet.test/exec', token: 'test-token' };

test('nahraje řádky i stav a zpětně je ověří', async () => {
  const { fetch, calls } = fakeSheet();
  await upload({ ...options, fetch });
  assert.deepEqual(calls.map((c) => c.action), ['pull', 'rebuild', 'pull']);
  assert.equal(calls[1].tables.score.length, 1);
  assert.deepEqual(calls[1].state, normalizeState(state));
});

test('existující data nepřepíše bez výslovného pokynu', async () => {
  const { fetch, calls } = fakeSheet(makeState('2026-12-29T10:00:00.000Z'));
  await assert.rejects(upload({ ...options, fetch }), /--replace/);
  assert.deepEqual(calls.map((c) => c.action), ['pull']);
  await upload({ ...options, fetch, replace: true });
  assert.equal(calls.at(-2).base, '2026-12-29T10:00:00.000Z');
});

test('neplatný stav se vůbec neodešle', async () => {
  const { fetch, calls } = fakeSheet();
  await assert.rejects(upload({ ...options, state: { ...state, sessions: null }, fetch }), /sessions/);
  assert.equal(calls.length, 0);
});

test('chyba backendu i rozdíl po nahrání skončí chybou', async () => {
  await assert.rejects(upload({ ...options, token: 'jiny', fetch: fakeSheet().fetch }), /unauthorized/);
  await assert.rejects(upload({ ...options, fetch: fakeSheet(null, { corrupt: true }).fetch }), /neshoduje/);
});

test('záloha z telefonu nesmaže ostatní lidi ani dny zapsané jen na webu', () => {
  const people = ['P1', 'P2'].map((id, index) => ({ id, name: id, color: index + 1, isArchived: false }));
  const session = (personId, date, weight) => ({ ...history(date, 'Dřep', [['T', weight, 5]]), personId });
  const phone = makeState('2026-12-28T10:00:00.000Z', { sessions: [session('P1', '2026-12-20', 100)], oneRepMax: { P1: { Dřep: 130 } } });
  const table = makeState('2026-12-29T10:00:00.000Z', { people, oneRepMax: { P1: { Dřep: 1 }, P2: { Dřep: 60 } },
    sessions: [session('P1', '2026-12-20', 90), session('P1', '2026-12-29', 101), session('P2', '2026-12-20', 40)] });
  const merged = normalizeState(mergePhone(phone, table));
  assert.deepEqual(merged.sessions.map((item) => [item.personId, item.date, item.entries[0].sets[0].weight]),
    [['P1', '2026-12-20', 100], ['P1', '2026-12-29', 101], ['P2', '2026-12-20', 40]]);
  assert.deepEqual(merged.oneRepMax, { P1: { Dřep: 130 }, P2: { Dřep: 60 } });
  assert.ok(merged.meta.updatedAt > table.meta.updatedAt);
});
