import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStore } from '../src/core/store.js';
import { createSyncEngine } from '../src/core/sync-engine.js';
import { buildIndex, chunk, diffRows, limitBytes } from '../src/core/sync-index.js';
import { flatten } from '../src/core/flatten.js';
import { adoptRemote } from '../src/core/sync.js';
import { history } from './support/builders.js';
import { makeState } from './support/state.js';

const URL_ = 'https://script.google.com/macros/s/test/exec';
const TOKEN = 'test-token';
const START = Date.parse('2026-12-28T12:00:00.000Z');
const connected = (state) => adoptRemote(state, { url: URL_, token: TOKEN });
const BASE = makeState('2026-12-28T10:00:00.000Z', { sessions: [history('2026-12-20', 'Dřep', [['T', 100, 5]])] });
const base = () => structuredClone(BASE);

/** Tabulka v paměti se stejnými odpověďmi jako Apps Script. */
function fakeSheet(state = null) {
  const sheet = { state, rows: new Map(), calls: [], isOffline: false, losesReply: false };
  sheet.fetch = async (_url, { body }) => {
    if (sheet.isOffline) throw new TypeError('Failed to fetch');
    const request = JSON.parse(body);
    sheet.calls.push(request);
    if (request.token !== TOKEN) return Response.json({ ok: false, error: 'unauthorized' });
    if (request.action === 'pull') return Response.json({ ok: true, state: sheet.state });
    (request.ops ?? []).forEach(({ table, row }) => sheet.rows.set(`${table}:${row.id}`, row));
    if (request.state) sheet.state = request.state;
    if (sheet.losesReply) throw new TypeError('Connection lost');
    return Response.json({ ok: true });
  };
  sheet.pushes = () => sheet.calls.filter((call) => call.action === 'push');
  return sheet;
}

function fakeDb() {
  const data = new Map();
  return { get: async (store, key) => data.get(`${store}/${key}`), put: async (store, key, value) => { data.set(`${store}/${key}`, structuredClone(value)); } };
}

function setup({ remote = base(), local = connected(base()), answer = false, db = fakeDb() } = {}) {
  const sheet = fakeSheet(remote);
  const clock = { time: START };
  const now = () => new Date(clock.time += 1);
  const store = createStore(local, { now });
  const timers = [];
  const asked = [];
  const engine = createSyncEngine({
    store, db, now, fetch: (...args) => sheet.fetch(...args),
    delay: (action, ms) => { const timer = { action, ms }; timers.push(timer); return timer; }, cancel: (timer) => { if (timer) timer.isCancelled = true; },
    onRemote: async (state) => {
      asked.push(state.meta.updatedAt);
      if (answer) store.replace(connected(state));
      return answer;
    },
  });
  return { sheet, store, engine, clock, timers, asked, db };
}
const addWeight = (state) => ({ ...state, bodyStats: [...state.bodyStats, { id: 'B1', date: '2026-12-28', weight: 82, waist: null, note: null, isImported: false, createdAt: '2026-12-28T12:00:00.000Z' }] });

test('rozdíl najde nové, změněné i smazané řádky', () => {
  const index = buildIndex({ body: [{ id: 'a', weight: 1 }, { id: 'b', weight: 2 }, { id: 'c', weight: 3 }] });
  const ops = diffRows({ body: [{ id: 'a', weight: 1 }, { id: 'b', weight: 9 }, { id: 'd', weight: 4 }] }, index, 'NOW');
  assert.deepEqual(ops.map(({ row }) => [row.id, row.deleted ?? false, row.updatedAt]), [['b', false, 'NOW'], ['d', false, 'NOW'], ['c', true, 'NOW']]);
});

test('změna samotného času řádku se neposílá', () => {
  const index = buildIndex({ body: [{ id: 'a', weight: 1, updatedAt: 'x' }] });
  assert.deepEqual(diffRows({ body: [{ id: 'a', weight: 1, updatedAt: 'y' }] }, index, 'NOW'), []);
});

test('dávky a limit velikosti', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(limitBytes([{ a: 'čččč' }, { a: 'x' }], 22).length, 1);
});

test('po startu beze změn se nic neposílá', async () => {
  const { engine, sheet, asked } = setup();
  await engine.start();
  assert.equal(sheet.pushes().length, 0);
  assert.deepEqual(asked, []);
  assert.equal(engine.status().kind, 'synced');
});

test('změna se pošle po pěti sekundách a bez tokenu ve stavu', async () => {
  const { engine, sheet, store, timers } = setup();
  await engine.start();
  store.update(addWeight);
  assert.equal(engine.status().kind, 'pending');
  const timer = timers.findLast((item) => !item.isCancelled);
  assert.equal(timer.ms, 5000);
  await timer.action();
  assert.equal(sheet.rows.get('body:body-2026-12-28').weight, 82);
  assert.equal(sheet.state.settings.sync.token, '');
  assert.equal(engine.status().kind, 'synced');
});

test('celý stav odchází nejvýš jednou za deset minut, dokončený trénink hned', async () => {
  const { engine, sheet, store, clock } = setup();
  await engine.start();
  store.update(addWeight);
  await engine.run();
  store.update((state) => ({ ...state, bodyStats: [] }));
  await engine.run();
  assert.deepEqual(sheet.pushes().map((call) => Boolean(call.state)), [true, false]);
  store.update((state) => ({ ...state, sessions: [...state.sessions, history('2026-12-28', 'Dřep', [['T', 105, 5]])] }));
  await engine.run();
  assert.ok(sheet.pushes().at(-1).state);
  store.update(addWeight);
  clock.time += 11 * 60_000;
  await engine.run();
  assert.ok(sheet.pushes().at(-1).state);
});

test('offline nic nezmizí: změny počkají a odejdou po připojení', async () => {
  const { engine, sheet, store } = setup();
  await engine.start();
  sheet.isOffline = true;
  store.update(addWeight);
  await engine.run();
  assert.equal(engine.status().kind, 'error');
  assert.equal(engine.status().pending, 1);
  sheet.isOffline = false;
  await engine.run();
  assert.equal(sheet.rows.size, 1);
  assert.equal(engine.status().pending, 0);
});

test('neplatný token je vidět ve stavu', async () => {
  const { engine } = setup({ local: adoptRemote(base(), { url: URL_, token: 'spatny' }) });
  await engine.start();
  assert.match(engine.status().text, /Neplatný token/);
});

test('víc než 200 změn odejde po dávkách a stav až s poslední', async () => {
  const { engine, sheet, store } = setup();
  await engine.start();
  store.update((state) => ({ ...state, sessions: [...state.sessions, history('2026-12-28', 'Dřep', Array.from({ length: 450 }, () => ['T', 50, 5]))] }));
  await engine.run();
  assert.deepEqual(sheet.pushes().map((call) => [call.ops.length, Boolean(call.state)]), [[200, false], [200, false], [51, true]]);
});

test('novější data z jiného zařízení se před odesláním nabídnou a při odmítnutí nepřepíšou', async () => {
  const newer = { ...base(), meta: { ...base().meta, updatedAt: '2026-12-28T11:00:00.000Z' } };
  const { engine, sheet, store, asked } = setup({ remote: newer });
  await engine.start();
  assert.deepEqual(asked, ['2026-12-28T11:00:00.000Z']);
  assert.equal(engine.status().kind, 'paused');
  store.update(addWeight);
  await engine.run();
  assert.equal(sheet.pushes().length, 0);
  await engine.run({ isForced: true });
  assert.ok(sheet.pushes().at(-1).state);
});

test('cizí změna se pozná, i když je zdejší stav novější', async () => {
  const db = fakeDb();
  const first = setup({ db });
  await first.engine.start();
  const remote = { ...base(), meta: { ...base().meta, updatedAt: '2026-12-28T11:00:00.000Z' } };
  const local = connected({ ...addWeight(base()), meta: { ...base().meta, updatedAt: '2026-12-28T11:30:00.000Z' } });
  const second = setup({ db, remote, local });
  await second.engine.start();
  assert.equal(second.asked.length, 1);
  assert.equal(second.sheet.pushes().length, 0);
});

test('přijatá data z tabulky se neposílají zpátky', async () => {
  const newer = { ...addWeight(base()), meta: { ...base().meta, updatedAt: '2026-12-28T11:00:00.000Z' } };
  const { engine, sheet, store } = setup({ remote: newer, answer: true });
  await engine.start();
  assert.equal(store.get().bodyStats.length, 1);
  assert.equal(sheet.pushes().length, 0);
  assert.equal(engine.status().kind, 'synced');
});

test('ztracená odpověď po zápisu se po restartu nehlásí jako cizí změna', async () => {
  const db = fakeDb();
  const first = setup({ db });
  await first.engine.start();
  first.store.update(addWeight);
  first.sheet.losesReply = true;
  await first.engine.run();
  const second = setup({ db, remote: first.sheet.state, local: first.store.get() });
  await second.engine.start();
  assert.equal(second.asked.length, 0);
  assert.equal(second.engine.status().kind, 'synced');
});

test('při skrytí stránky odejdou jen řádky s keepalive', async () => {
  const { engine, sheet, store } = setup();
  await engine.start();
  let init;
  const original = sheet.fetch;
  sheet.fetch = (url, options) => { init = options; return original(url, options); };
  store.update(addWeight);
  await engine.flushOnHide();
  assert.equal(init.keepalive, true);
  assert.equal(sheet.pushes().at(-1).state, undefined);
  assert.equal(sheet.rows.size, 1);
});

test('přestavění listů pošle všechny řádky i stav', async () => {
  const { engine, sheet, store } = setup();
  await engine.start();
  await engine.rebuild();
  const call = sheet.calls.at(-1);
  assert.equal(call.action, 'rebuild');
  assert.deepEqual(call.tables, JSON.parse(JSON.stringify(flatten(store.get()))));
  assert.equal(engine.status().pending, 0);
});

test('bez zapnuté synchronizace se nikam nevolá', async () => {
  const { engine, sheet, store } = setup({ local: base() });
  await engine.start();
  store.update(addWeight);
  await engine.run();
  assert.equal(sheet.calls.length, 0);
  assert.equal(engine.status().kind, 'off');
});

test('po návratu do appky se znovu ověří, jestli tabulku nezměnilo jiné zařízení', async () => {
  const { engine, sheet, store, asked, clock } = setup();
  await engine.start();
  sheet.state = { ...base(), meta: { ...base().meta, updatedAt: '2026-12-28T12:30:00.000Z' } };
  clock.time += 60 * 60_000;
  store.update(addWeight);
  await engine.resume();
  assert.deepEqual(asked, ['2026-12-28T12:30:00.000Z']);
  assert.equal(sheet.pushes().length, 0);
});

test('rychlé přepnutí tam a zpět tabulku znovu nestahuje', async () => {
  const { engine, sheet } = setup();
  await engine.start();
  await engine.resume();
  assert.equal(sheet.calls.filter((call) => call.action === 'pull').length, 1);
});
