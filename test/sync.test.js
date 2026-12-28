import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adoptFile, adoptRemote, isBackendUrl, isNewer, pullState, stripSecrets } from '../src/core/sync.js';
import { makeState } from './support/state.js';

const reply = (body) => async () => (typeof body === 'string' ? new Response(body) : Response.json(body));
const options = { url: 'https://script.google.com/macros/s/test/exec', token: 'test-token' };
const withSync = (state, sync) => ({ ...state, settings: { ...state.settings, sync: { ...state.settings.sync, ...sync } } });

test('stáhne stav a pošle ho bez CORS preflightu', async () => {
  let sent;
  const fetch = async (url, init) => { sent = { url, init }; return Response.json({ ok: true, state: makeState() }); };
  assert.deepEqual(await pullState({ ...options, fetch }), makeState());
  assert.equal(sent.init.headers['Content-Type'], 'text/plain;charset=utf-8');
  assert.deepEqual(JSON.parse(sent.init.body), { token: 'test-token', action: 'pull' });
});

test('prázdná tabulka vrátí null', async () => {
  assert.equal(await pullState({ ...options, fetch: reply({ ok: true, state: null }) }), null);
});

test('chyby mají srozumitelný text', async () => {
  await assert.rejects(pullState({ ...options, fetch: reply({ ok: false, error: 'unauthorized' }) }), /Neplatný token/);
  await assert.rejects(pullState({ ...options, fetch: reply('<html>') }), /nevrátila platnou odpověď/);
  await assert.rejects(pullState({ ...options, fetch: async () => { throw new TypeError('Failed to fetch'); } }), /nepodařilo spojit/);
  await assert.rejects(pullState({ ...options, fetch: reply({ ok: true, state: { ...makeState(), sessions: null } }) }), /sessions/);
});

test('token se smí poslat jen Apps Scriptu nebo na vlastní počítač', () => {
  assert.equal(isBackendUrl(options.url), true);
  assert.equal(isBackendUrl('http://localhost:8787/exec'), true);
  for (const url of ['https://example.com/exec', 'http://script.google.com/macros/s/a/exec', 'https://script.google.com/macros/s/a/dev', 'x', '']) {
    assert.equal(isBackendUrl(url), false, url);
  }
});

test('na neznámou adresu se token vůbec neodešle', async () => {
  let called = false;
  const fetch = async () => { called = true; return Response.json({ ok: true, state: null }); };
  await assert.rejects(pullState({ url: 'https://example.com/exec', token: 't', fetch }), /Adresa/);
  assert.equal(called, false);
});

test('převzatá data z tabulky nechají přihlašovací údaje v tomto prohlížeči', () => {
  const current = { ...makeState(), settings: { colorScheme: 'light', sync: {} } };
  const adopted = adoptRemote(makeState(), current, { ...options, now: new Date('2026-12-28T12:00:00.000Z') });
  assert.equal(adopted.settings.sync.token, 'test-token');
  assert.equal(adopted.settings.sync.enabled, true);
  assert.equal(adopted.settings.colorScheme, 'light');
  assert.equal(adopted.settings.sync.lastPullAt, '2026-12-28T12:00:00.000Z');
  assert.equal(adopted.meta.updatedAt, makeState().meta.updatedAt);
});

test('před odesláním nebo exportem se URL a token odstraní', () => {
  const { sync } = stripSecrets(withSync(makeState(), options)).settings;
  assert.deepEqual([sync.url, sync.token, sync.enabled], ['', '', false]);
});

test('novější je jen stav s pozdějším updatedAt', () => {
  const old = makeState('2026-12-20T10:00:00.000Z');
  assert.equal(isNewer(makeState(), old), true);
  assert.equal(isNewer(old, old), false);
  assert.equal(isNewer(old, makeState(null)), true);
  assert.equal(isNewer(makeState(null), old), false);
});

test('soubor nepřepíše spojení s tabulkou v tomto prohlížeči', () => {
  const foreign = withSync(makeState(), { url: 'https://script.google.com/macros/s/cizi/exec', token: 'cizi' });
  const current = withSync(makeState(), options);
  assert.equal(adoptFile(foreign, current).settings.sync.url, options.url);
});
