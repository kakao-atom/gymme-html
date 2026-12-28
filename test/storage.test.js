import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAutosave, createStorage, MIRROR_KEY } from '../src/core/storage.js';
import { createStore } from '../src/core/store.js';
import { makeState } from './support/state.js';

function memoryDb({ broken = false } = {}) {
  const data = { state: new Map(), backups: new Map() };
  const guard = () => { if (broken) throw new Error('IDB nejde'); };
  return {
    data,
    get: async (store, key) => { guard(); return data[store].get(key); },
    put: async (store, key, value) => { guard(); data[store].set(key, structuredClone(value)); },
    remove: async (store, key) => { guard(); data[store].delete(key); },
    keys: async (store) => { guard(); return [...data[store].keys()].sort(); },
  };
}
function memoryLocal({ full = false } = {}) {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { if (full) throw new Error('QuotaExceeded'); map.set(key, value); },
  };
}
const at = (iso) => () => new Date(iso);
const older = makeState('2026-12-20T10:00:00.000Z');
const newer = makeState('2026-12-27T10:00:00.000Z');

test('po uložení se stejný stav načte', async () => {
  const storage = createStorage({ db: memoryDb(), local: memoryLocal() });
  assert.deepEqual(await storage.save(newer), { db: true, mirror: true });
  assert.deepEqual(await storage.load(), { state: newer, source: 'db', problems: [] });
});

test('při startu vyhraje nejnovější kopie', async () => {
  const db = memoryDb();
  const local = memoryLocal();
  db.data.state.set('current', older);
  local.setItem(MIRROR_KEY, JSON.stringify(newer));
  assert.equal((await createStorage({ db, local }).load()).source, 'mirror');
  const embedded = JSON.stringify(makeState('2026-12-28T10:00:00.000Z'));
  assert.equal((await createStorage({ db, local }).load(embedded)).source, 'embedded');
});

test('prázdný prohlížeč nemá stav ani chybu', async () => {
  const result = await createStorage({ db: memoryDb(), local: memoryLocal() }).load('');
  assert.deepEqual(result, { state: null, source: null, problems: [] });
});

test('když IndexedDB nejde, data drží zrcadlo', async () => {
  const storage = createStorage({ db: memoryDb({ broken: true }), local: memoryLocal() });
  assert.deepEqual(await storage.save(newer), { db: false, mirror: true });
  const { state, problems } = await storage.load();
  assert.deepEqual(state, newer);
  assert.equal(problems.length, 1);
});

test('plné zrcadlo nezabrání uložení do IndexedDB', async () => {
  const storage = createStorage({ db: memoryDb(), local: memoryLocal({ full: true }) });
  assert.deepEqual(await storage.save(newer), { db: true, mirror: false });
});

test('poškozená kopie se nahlásí a odloží do záloh', async () => {
  const db = memoryDb();
  db.data.state.set('current', { ...newer, sessions: null });
  const local = memoryLocal();
  local.setItem(MIRROR_KEY, JSON.stringify(older));
  const { state, problems } = await createStorage({ db, local, now: at('2026-12-28T10:00:00.000Z') }).load();
  assert.deepEqual(state, older);
  assert.match(problems[0], /sessions/);
  assert.deepEqual([...db.data.backups.keys()], ['damaged-2026-12-28T10:00:00.000Z-db']);
});

test('denní záloha vznikne jednou za den a drží se jich 14', async () => {
  const db = memoryDb();
  for (let day = 1; day <= 16; day += 1) {
    const now = () => new Date(2026, 11, day, 12);
    const storage = createStorage({ db, local: memoryLocal(), now });
    await storage.save(older);
    await storage.save(newer);
  }
  const keys = [...db.data.backups.keys()].sort();
  assert.equal(keys.length, 14);
  assert.equal(keys[0], 'day-2026-12-03');
  assert.deepEqual(db.data.backups.get('day-2026-12-16'), older);
});

test('automatické ukládání sloučí rychlé změny a zapíše poslední', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = createStore(older);
  const saved = [];
  const autosave = createAutosave({ store, storage: { save: async (state) => { saved.push(state); return { db: true, mirror: true }; } } });
  store.replace(newer);
  store.update((state) => ({ ...state, flags: { a: true } }));
  t.mock.timers.tick(299);
  assert.equal(saved.length, 0);
  t.mock.timers.tick(1);
  await autosave.flush();
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].flags, { a: true });
});

test('flush uloží hned a bez změny nezapisuje', async () => {
  const store = createStore(older);
  const saved = [];
  const statuses = [];
  const autosave = createAutosave({
    store, storage: { save: async (state) => { saved.push(state); return { db: false, mirror: false }; } }, onStatus: (s) => statuses.push(s),
  });
  await autosave.flush();
  assert.equal(saved.length, 0);
  store.replace(newer);
  await autosave.flush();
  assert.equal(saved.length, 1);
  assert.deepEqual(statuses, [{ db: false, mirror: false }]);
});

test('záloha před nahrazením dat zůstane i po promazání denních záloh', async () => {
  const db = memoryDb();
  const storage = createStorage({ db, local: memoryLocal(), now: at('2026-12-28T10:00:00.000Z') });
  await storage.backup(older);
  await storage.save(newer);
  assert.deepEqual(db.data.backups.get('replace-2026-12-28T10:00:00.000Z'), older);
});

test('neúspěšná záloha skončí chybou, aby se data nenahradila', async () => {
  const storage = createStorage({ db: memoryDb({ broken: true }), local: memoryLocal() });
  await assert.rejects(storage.backup(older), /IDB nejde/);
});
