import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createSetupLink, openSetupLink } from '../src/core/setup-link.js';
import { createStore } from '../src/core/store.js';
import { createDataActions } from '../src/data-actions.js';
import { deviceOf, needsOwner, setDevice } from '../src/domain/people.js';
import { history } from './support/builders.js';
import { loadBackend } from './support/sheet.js';
import { makeState } from './support/state.js';

const CONNECTION = { url: 'https://script.google.com/macros/s/ABC/exec', token: 'test-token', personId: 'P2' };
const PEOPLE = [{ id: 'P1', name: 'A', color: 1, isArchived: false }, { id: 'P2', name: 'B', color: 2, isArchived: false }];
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function setup({ over = {}, runs = true, remote = null, answer = true } = {}) {
  const backend = loadBackend('test-token');
  if (remote) assert.equal(backend.call({ action: 'rebuild', base: null, state: remote }).ok, true);
  globalThis.fetch = async (_, { body }) => ({ json: async () => backend.send(body) });
  const store = createStore(makeState(undefined, { people: PEOPLE, ...over }));
  const actions = createDataActions({
    store, storage: { backup: async () => {} }, autosave: { flush: async () => {} }, workout: { get: () => null },
    dialogs: { ask: async () => answer, toast() {} } });
  const seen = [];
  const engine = { reset: async () => {}, run: async () => { seen.push(store.get().settings.device?.personId); return runs; } };
  return { store, actions, engine, seen };
}

test('kdy se zeptat, komu zařízení patří', () => {
  const state = makeState(undefined, { people: PEOPLE });
  const archived = { ...state, people: [PEOPLE[0], { ...PEOPLE[1], isArchived: true }] };
  assert.equal(needsOwner(state, 'P2'), false);
  assert.equal(needsOwner(state, 'P9'), true);
  assert.equal(needsOwner(state), true);
  assert.equal(needsOwner(archived), false);
  assert.equal(needsOwner(archived, 'P2'), true, 'odkaz archivovaného člověka nesmí tiše připadnout prvnímu');
});

test('odkaz nastaví majitele ještě před první synchronizací', async () => {
  const { store, actions, engine, seen } = setup();
  assert.equal(await actions.connect(engine, CONNECTION), true);
  assert.equal(deviceOf(store.get()).personId, 'P2');
  assert.deepEqual(seen, ['P2']);
});

test('majitel zůstane, i když první synchronizace selže', async () => {
  const { store, actions, engine } = setup({ runs: false });
  assert.equal(await actions.connect(engine, CONNECTION), false);
  assert.equal(store.get().settings.sync.enabled, true);
  assert.equal(store.get().settings.device.personId, 'P2');
});

test('připojení bez člověka a odmítnuté připojení majitele nemění', async () => {
  const plain = setup();
  await plain.actions.connect(plain.engine, { ...CONNECTION, personId: undefined });
  assert.equal(plain.store.get().settings.device, undefined);
  const refused = setup({ over: { sessions: [history('2026-12-20', 'Dřep', [['T', 100, 5]])] }, remote: makeState(), answer: false });
  assert.equal(await refused.actions.connect(refused.engine, CONNECTION), false);
  assert.equal(refused.store.get().settings.device, undefined);
  assert.equal(refused.store.get().settings.sync.enabled, false);
});

test('odpojení si zapamatuje, že se odkaz z ikony nemá použít; ruční připojení to zruší', async () => {
  const { store, actions, engine } = setup();
  await actions.connect(engine, CONNECTION);
  actions.disconnect();
  assert.deepEqual([store.get().settings.sync.enabled, store.get().settings.sync.token, store.get().settings.sync.isLinkIgnored], [false, '', true]);
  await actions.connect(engine, CONNECTION);
  assert.notEqual(store.get().settings.sync.isLinkIgnored, true);
});

test('další spuštění z ikony nepřepíše ručně změněného majitele', async () => {
  const { store, actions, engine } = setup();
  const start = () => openSetupLink({
    hash: new URL(createSetupLink('https://example.github.io/gymme-html/', CONNECTION)).hash, sync: store.get().settings.sync, place: 'homescreen',
    connect: (connection) => actions.connect(engine, connection), clear() {}, notify() {}, guide() {} });
  await start();
  store.update((state) => setDevice(state, 'P1'));
  await start();
  assert.equal(deviceOf(store.get()).personId, 'P1');
});
