import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createStore } from '../src/core/store.js';
import { createSyncEngine } from '../src/core/sync-engine.js';
import { buildIndex, chunk, diffRows } from '../src/core/sync-index.js';
import { flatten } from '../src/core/flatten.js';
import { adoptRemote } from '../src/core/sync.js';
import { history } from './support/builders.js';
import { loadBackend } from './support/sheet.js';
import { makeState } from './support/state.js';

const URL_ = 'https://script.google.com/macros/s/test/exec';
const TOKEN = 'test-token';
const START = Date.parse('2026-12-28T12:00:00.000Z');
const connected = (state, token = TOKEN) => adoptRemote(state, state, { url: URL_, token });
const PEOPLE = ['P1', 'P2'].map((id, index) => ({ id, name: id, color: index + 1, isArchived: false }));
const BASE = makeState('2026-12-28T10:00:00.000Z', { people: PEOPLE, sessions: [history('2026-12-20', 'Dřep', [['T', 100, 5]])] });
const base = () => structuredClone(BASE);

/** Skutečný skript tabulky nad pamětí. `isOld` = skript z doby před sdílením. */
function createTable(state = null, { isOld = false } = {}) {
  const backend = loadBackend(TOKEN);
  if (state) backend.call({ action: 'rebuild', base: null, tables: flatten(state), state });
  const table = { ...backend, calls: [], isOffline: false, losesReply: false, isOld };
  table.state = () => backend.call({ action: 'pull' }).state;
  table.fetch = async (_url, { body }) => {
    if (table.isOffline) throw new TypeError('Failed to fetch');
    const request = JSON.parse(body);
    table.calls.push(request);
    const { known, ...rest } = request;
    const reply = table.isOld
      ? backend.send(JSON.stringify('base' in rest ? { ...rest, base: table.state()?.meta.updatedAt ?? null } : rest)) : backend.send(body);
    if (table.losesReply) throw new TypeError('Connection lost');
    const { api, ...oldReply } = reply;
    return Response.json(table.isOld ? oldReply : reply);
  };
  table.writes = () => table.calls.filter((call) => call.action !== 'pull');
  return table;
}

function fakeDb() {
  const data = new Map();
  return { data, get: async (store, key) => data.get(`${store}/${key}`), put: async (store, key, value) => { data.set(`${store}/${key}`, structuredClone(value)); } };
}

const clock = { time: START };
beforeEach(() => { clock.time = START; });

/** Jedno zařízení připojené k tabulce. */
function device(table, { local = base(), db = fakeDb(), token = TOKEN } = {}) {
  const now = () => new Date(clock.time += 1);
  const store = createStore(connected(local, token), { now });
  const timers = [];
  const saved = [];
  const backups = [];
  const engine = createSyncEngine({
    store, db, now, fetch: (...args) => table.fetch(...args), backup: async (state) => { backups.push(state); },
    persist: async () => { saved.push(store.get()); },
    delay: (action, ms) => { const timer = { action, ms }; timers.push(timer); return timer; }, cancel: (timer) => { if (timer) timer.isCancelled = true; } });
  const change = (update) => store.update(update);
  return { store, engine, timers, db, saved, backups, change, nextTimer: () => timers.findLast((item) => !item.isCancelled) };
}
const stat = (id, weight, personId = 'P1') => ({ id, personId, date: '2026-12-28', weight, waist: null, note: null, isImported: false, createdAt: '2026-12-28T12:00:00.000Z' });
const weigh = (...stats) => (state) => ({ ...state, bodyStats: [...state.bodyStats, ...stats] });
const train = (personId, weight) => (state) => ({ ...state, sessions: [...state.sessions, { ...history('2026-12-28', 'Dřep', [['T', weight, 5]]), personId }] });
const minutes = (count) => { clock.time += count * 60_000; };
const weights = (state) => state.sessions.filter((session) => session.date === '2026-12-28').map((session) => [session.personId, session.entries[0].sets[0].weight]).sort();
/** Řádky listů musí vždy odpovídat uloženému stavu. */
function assertRows(table) {
  const expected = flatten(table.state());
  for (const [name, key] of [['Tréninky', 'sessions'], ['Série', 'sets'], ['Tělo', 'body'], ['Skóre', 'score']]) {
    assert.deepEqual(table.rows(name).map((row) => row.id).sort(), expected[key].map((row) => row.id).sort(), name);
  }
}

test('rozdíl najde nové, změněné i smazané řádky', () => {
  const index = buildIndex({ body: [{ id: 'a', weight: 1 }, { id: 'b', weight: 2 }, { id: 'c', weight: 3 }] });
  const ops = diffRows({ body: [{ id: 'a', weight: 1 }, { id: 'b', weight: 9 }, { id: 'd', weight: 4 }] }, index, 'NOW');
  assert.deepEqual(ops.map(({ row }) => [row.id, row.deleted ?? false, row.updatedAt]), [['b', false, 'NOW'], ['d', false, 'NOW'], ['c', true, 'NOW']]);
});

test('změna samotného času řádku se neposílá', () => {
  const index = buildIndex({ body: [{ id: 'a', weight: 1, updatedAt: 'x' }] });
  assert.deepEqual(diffRows({ body: [{ id: 'a', weight: 1, updatedAt: 'y' }] }, index, 'NOW'), []);
});

test('dávky', () => assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]));

test('po startu beze změn se nic neposílá', async () => {
  const table = createTable(base());
  const { engine } = device(table);
  await engine.start();
  assert.equal(table.writes().length, 0);
  assert.equal(engine.status().kind, 'synced');
});

test('první změna odejde po pěti sekundách, stav je bez tokenu a řádky sedí', async () => {
  const table = createTable(base());
  const { engine, change, nextTimer } = device(table);
  await engine.start();
  change(weigh(stat('B1', 82)));
  assert.equal(engine.status().kind, 'pending');
  assert.equal(nextTimer().ms, 5000);
  await nextTimer().action();
  assert.equal(table.rows('Tělo')[0].weight, 82);
  assert.equal(table.state().settings.sync.token, '');
  assert.equal(engine.status().kind, 'synced');
  assertRows(table);
});

test('další změny čekají tři minuty, dokončený trénink odejde hned', async () => {
  const table = createTable(base());
  const { engine, change, nextTimer } = device(table);
  await engine.start();
  change(weigh(stat('B1', 82)));
  await engine.run();
  change((state) => ({ ...state, bodyStats: [] }));
  await engine.run();
  assert.equal(table.writes().length, 1);
  assert.ok(nextTimer().ms > 170_000);
  change(train('P1', 105));
  assert.equal(nextTimer().ms, 5000);
  await engine.run();
  assert.equal(table.writes().length, 2);
  assert.equal(table.rows('Tělo').length, 0);
  assertRows(table);
});

test('offline nic nezmizí: změny počkají a odejdou po připojení', async () => {
  const table = createTable(base());
  const { engine, change } = device(table);
  await engine.start();
  table.isOffline = true;
  change(weigh(stat('B1', 82)));
  await engine.run();
  assert.equal(engine.status().kind, 'error');
  assert.equal(engine.status().pending, 1);
  table.isOffline = false;
  await engine.run();
  assert.equal(table.rows('Tělo').length, 1);
  assert.equal(engine.status().pending, 0);
});

test('neplatný token je vidět ve stavu', async () => {
  const { engine } = device(createTable(base()), { token: 'spatny' });
  await engine.start();
  assert.match(engine.status().text, /Neplatný token/);
});

test('mnoho změn odejde po dávkách a stav až s poslední, ještě víc jako celé listy', async () => {
  const table = createTable(base());
  const { engine, change } = device(table);
  await engine.start();
  await engine.rebuild();
  const many = (count, date) => (state) => ({ ...state, sessions: [...state.sessions, { ...history(date, 'Dřep', Array.from({ length: count }, () => ['T', 50, 5])), personId: 'P1' }] });
  change(many(450, '2026-12-27'));
  await engine.run();
  assert.deepEqual(table.writes().slice(1).map((call) => [call.ops.length, Boolean(call.state)]), [[200, false], [200, false], [51, true]]);
  change(many(1200, '2026-12-28'));
  await engine.run();
  assert.equal(table.writes().at(-1).action, 'rebuild');
  assertRows(table);
});

test('dva lidé na dvou telefonech cvičí zároveň: nikdo o nic nepřijde', async () => {
  const table = createTable(base());
  const [a, b] = [device(table), device(table)];
  await a.engine.start();
  await b.engine.start();
  a.change(train('P1', 105));
  b.change(train('P2', 40));
  await a.engine.run();
  await b.engine.run(); // tabulka se mezitím změnila: sloučí a zkusí znovu
  minutes(5);
  await a.engine.resume();
  for (const state of [a.store.get(), b.store.get(), table.state()]) assert.deepEqual(weights(state), [['P1', 105], ['P2', 40]]);
  assertRows(table);
  assert.equal(a.engine.status().kind, 'synced');
});

test('dlouho odpojený telefon svoje i cizí změny spojí a smazání platí', async () => {
  const table = createTable(base());
  const [a, b] = [device(table), device(table)];
  await a.engine.start();
  await b.engine.start();
  a.change((state) => ({ ...state, sessions: [] }));
  await a.engine.run();
  minutes(600);
  b.change(train('P2', 42));
  await b.engine.resume();
  assert.deepEqual(table.state().sessions.map((session) => session.personId), ['P2']);
  assertRows(table);
});

test('nastavení zůstává na svém zařízení', async () => {
  const table = createTable(base());
  const [a, b] = [device(table), device(table)];
  await a.engine.start();
  await b.engine.start();
  a.change((state) => ({ ...weigh(stat('B1', 82))(state), settings: { ...state.settings, colorScheme: 'light' } }));
  await a.engine.run();
  minutes(5);
  await b.engine.resume();
  assert.equal(b.store.get().bodyStats.length, 1);
  assert.equal(b.store.get().settings.colorScheme, undefined);
  assert.equal(b.store.get().settings.sync.token, TOKEN);
  assert.equal(table.writes().length, 1);
});

test('změna provedená během odesílání se neztratí', async () => {
  const table = createTable(base());
  const { engine, change, store } = device(table);
  await engine.start();
  change(train('P1', 105));
  const original = table.fetch;
  table.fetch = async (...args) => {
    const reply = await original(...args);
    table.fetch = original;
    change(weigh(stat('B1', 82)));
    return reply;
  };
  await engine.run();
  assert.equal(store.get().bodyStats.length, 1);
  assert.equal(engine.status().pending, 1);
  await engine.run({ isForced: true });
  assertRows(table);
  assert.equal(table.state().bodyStats.length, 1);
});

test('ztracená odpověď: smazání po odeslání se nevrátí zpátky', async () => {
  const table = createTable(base());
  const db = fakeDb();
  const first = device(table, { db });
  await first.engine.start();
  first.change(weigh(stat('B1', 82)));
  table.losesReply = true;
  await first.engine.run();
  assert.equal(first.engine.status().kind, 'error');
  table.losesReply = false;
  const second = device(table, { db, local: first.store.get() });
  second.change((state) => ({ ...state, bodyStats: [] }));
  await second.engine.start();
  assert.equal(second.store.get().bodyStats.length, 0);
  assert.equal(table.state().bodyStats.length, 0);
  assertRows(table);
});

test('když zdejší uložení zaostalo, chybějící záznamy se nepovažují za smazané', async () => {
  const table = createTable(base());
  const db = fakeDb();
  const first = device(table, { db });
  await first.engine.start();
  first.change(train('P1', 105));
  await first.engine.run();
  const second = device(table, { db, local: base() });
  await second.engine.start();
  assert.deepEqual(weights(second.store.get()), [['P1', 105]]);
  assert.deepEqual(weights(table.state()), [['P1', 105]]);
});

test('společná verze se zapíše až po uložení zdejších dat', async () => {
  const table = createTable(base());
  const phone = device(table);
  await phone.engine.start();
  phone.change(train('P1', 105));
  await phone.engine.run();
  assert.equal(phone.saved.at(-1), phone.store.get());
});

test('záznam synchronizace z předchozí verze appky: nic se nezdvojí ani neposílá', async () => {
  const table = createTable(base());
  const db = fakeDb();
  await db.put('state', 'sync', { index: {}, remoteAt: BASE.meta.updatedAt, attemptAt: null });
  const phone = device(table, { db, local: { ...weigh(stat('B1', 82))(base()), meta: { ...BASE.meta, updatedAt: '2026-12-28T11:00:00.000Z' } } });
  await phone.engine.start();
  assert.equal(table.state().bodyStats.length, 1);
  assert.equal(phone.backups.length, 0);
  assertRows(table);
});

test('první spojení bez společné verze uloží zálohu a záznamy spojí', async () => {
  const table = createTable(base());
  const local = { ...weigh(stat('B1', 70, 'P2'))(base()), sessions: [], meta: { ...BASE.meta, updatedAt: '2026-12-28T11:00:00.000Z' } };
  const phone = device(table, { local });
  await phone.engine.start();
  assert.equal(phone.backups.length, 1);
  assert.equal(phone.store.get().sessions.length, 1);
  assert.equal(table.state().bodyStats.length, 1);
});

test('starý skript v tabulce: funguje dál, ale hlásí se', async () => {
  const table = createTable(base(), { isOld: true });
  const [a, b] = [device(table), device(table)];
  await a.engine.start();
  assert.equal(a.engine.status().isOldScript, true);
  await b.engine.start();
  a.change(train('P1', 105));
  await a.engine.run();
  minutes(5);
  b.change(train('P2', 40));
  await b.engine.run();
  minutes(5);
  a.change(weigh(stat('B1', 82)));
  await a.engine.run();
  assert.deepEqual(weights(table.state()), [['P1', 105], ['P2', 40]]);
  table.isOld = false;
  minutes(5);
  a.change(weigh(stat('B2', 60, 'P2')));
  await a.engine.run();
  assert.equal(table.writes().at(-1).action, 'rebuild'); // doplní sloupec s člověkem do starých řádků
  assert.equal(a.engine.status().isOldScript, false);
});

test('prázdná tabulka se naplní celá', async () => {
  const table = createTable();
  const { engine } = device(table);
  await engine.start();
  assert.equal(table.writes()[0].action, 'rebuild');
  assertRows(table);
});

test('při skrytí stránky odejdou čekající změny hned', async () => {
  const table = createTable(base());
  const { engine, change } = device(table);
  await engine.start();
  change(weigh(stat('B1', 82)));
  await engine.run();
  change(weigh(stat('B2', 60, 'P2')));
  await engine.flushOnHide();
  assert.equal(table.state().bodyStats.length, 2);
});

test('nahrazení dat souborem nic z tabulky nesmaže', async () => {
  const table = createTable(base());
  const { engine, store } = device(table);
  await engine.start();
  store.replace(connected({ ...base(), sessions: [], meta: { ...BASE.meta, updatedAt: '2026-12-01T10:00:00.000Z' } }));
  await engine.reset();
  await engine.run();
  assert.equal(table.state().sessions.length, 1);
  assert.equal(store.get().sessions.length, 1);
});

test('rychlé přepnutí tam a zpět tabulku znovu nestahuje, bez změny nepřijdou žádná data', async () => {
  const table = createTable(base());
  const { engine } = device(table);
  await engine.start();
  await engine.resume();
  assert.equal(table.calls.length, 1);
  minutes(5);
  await engine.resume();
  assert.equal(table.calls.at(-1).known, BASE.meta.updatedAt);
});

test('bez zapnuté synchronizace se nikam nevolá', async () => {
  const table = createTable(base());
  const phone = device(table);
  phone.store.replace(base());
  await phone.engine.start();
  phone.change(weigh(stat('B1', 82)));
  await phone.engine.run();
  assert.equal(table.calls.length, 0);
  assert.equal(phone.engine.status().kind, 'off');
});
