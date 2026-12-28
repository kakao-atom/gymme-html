import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flatten } from '../src/core/flatten.js';
import { history } from './support/builders.js';
import { loadBackend } from './support/sheet.js';
import { makeState } from './support/state.js';

const state = makeState('2026-12-28T10:00:00.000Z', { sessions: [history('2026-12-20', 'Dřep', [['T', 100, 5], ['T', 100, 4]])] });
const rebuild = (backend, base = null) => backend.call({ action: 'rebuild', base, tables: flatten(state), state });

test('ping se správným tokenem vrátí ok a uvolní zámek', () => {
  const { send, lock } = loadBackend();
  assert.equal(send(JSON.stringify({ token: 'test-token', action: 'ping' })).ok, true);
  assert.equal(lock.held, false);
});

test('špatný token vrátí unauthorized', () => {
  assert.deepEqual(loadBackend().send(JSON.stringify({ token: 'jiny', action: 'ping' })), { ok: false, error: 'unauthorized' });
});

test('nenastavený TOKEN ve skriptu odmítne všechny požadavky', () => {
  assert.equal(loadBackend(null).send(JSON.stringify({ action: 'ping' })).error, 'unauthorized');
});

test('neplatný JSON vrátí bad_json a neznámá akce unknown_action', () => {
  const { send, call } = loadBackend();
  assert.equal(send('{').error, 'bad_json');
  assert.equal(call({ action: 'x' }).error, 'unknown_action');
});

test('samostatný skript otevře tabulku podle SHEET_ID, jinak tu, ke které patří', () => {
  const standalone = loadBackend('test-token', { sheetId: 'test-sheet' });
  assert.deepEqual(standalone.call({ action: 'pull' }), { ok: true, api: 2, state: null });
  assert.deepEqual([...new Set(standalone.opened)], ['test-sheet']);
  const bound = loadBackend();
  bound.call({ action: 'pull' });
  assert.deepEqual([...new Set(bound.opened)], ['active']);
});

test('přestavění zapíše řádky i stav a stažení ho vrátí', () => {
  const backend = loadBackend();
  assert.equal(rebuild(backend).ok, true);
  assert.deepEqual(backend.call({ action: 'pull' }).state, state);
  assert.equal(backend.rows('Série').length, 2);
  assert.equal(backend.rows('Tréninky')[0].person, 'Já');
});

test('známou verzi znovu neposílá', () => {
  const backend = loadBackend();
  rebuild(backend);
  assert.deepEqual(backend.call({ action: 'pull', known: state.meta.updatedAt }), { ok: true, api: 2, unchanged: true });
});

test('zápis, který nevychází z aktuální verze, se odmítne a nic nezmění', () => {
  const backend = loadBackend();
  rebuild(backend);
  const ops = [{ table: 'body', row: { id: 'body-1', weight: 80 } }];
  assert.equal(backend.call({ action: 'push', base: 'jiná', ops, state: { meta: {} } }).error, 'conflict');
  assert.equal(rebuild(backend).error, 'conflict');
  assert.equal(backend.rows('Tělo').length, 0);
  assert.equal(backend.call({ action: 'push', base: state.meta.updatedAt, ops }).ok, true);
  assert.equal(backend.rows('Tělo').length, 1);
});

test('starší verze appky bez údaje o verzi zapisovat nesmí', () => {
  assert.equal(loadBackend().call({ action: 'push', ops: [] }).error, 'old_client');
});

test('změny řádků: úprava na místě, přidání na konec, smazání se označí', () => {
  const backend = loadBackend();
  const push = (...rows) => backend.call({ action: 'push', base: null, ops: rows.map((row) => ({ table: 'body', row })) });
  push({ id: 'a', weight: 80 }, { id: 'b', weight: 90 });
  push({ id: 'b', weight: 91 }, { id: 'c', weight: 70 }, { id: 'c', weight: 71 }, { id: 'a', deleted: true });
  assert.deepEqual(backend.rows('Tělo').map((row) => [row.id, row.weight]), [['b', 91], ['c', 71]]);
  assert.equal(backend.sheets.get('Tělo').grid().length, 4);
});

test('starému listu se doplní hlavička člověka, text se nikdy nevezme jako vzorec', () => {
  const backend = loadBackend();
  const old = backend.spreadsheet.insertSheet('Tělo');
  old.appendRow(['id', 'date', 'weight', 'waist', 'note', 'isImported', 'updatedAt', 'deleted']);
  old.appendRow(['a', '2026-12-01', 80, '', '', false, '', false]);
  backend.call({ action: 'push', base: null, ops: [{ table: 'body', row: { id: 'b', note: '=1+1', person: 'B' } }] });
  assert.deepEqual(backend.rows('Tělo').map((row) => [row.id, row.weight, row.note, row.person]), [['a', 80, '', undefined], ['b', '', "'=1+1", 'B']]);
});
