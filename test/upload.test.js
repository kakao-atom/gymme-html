import assert from 'node:assert/strict';
import { test } from 'node:test';
import { upload } from '../tools/ios-export/upload.mjs';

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
  assert.deepEqual(calls[1].state, state);
});

test('existující data nepřepíše bez výslovného pokynu', async () => {
  const { fetch, calls } = fakeSheet({ meta: { updatedAt: '2026-12-29T10:00:00.000Z' } });
  await assert.rejects(upload({ ...options, fetch }), /--replace/);
  assert.deepEqual(calls.map((c) => c.action), ['pull']);
  await upload({ ...options, fetch, replace: true });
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
