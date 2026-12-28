import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');

// Náhrada za služby Googlu: jen tolik, aby šel zavolat doPost bez tabulky.
function loadBackend(storedToken, { sheetId = null } = {}) {
  const properties = { TOKEN: storedToken, SHEET_ID: sheetId };
  const emptySpreadsheet = { getSheetByName: () => null };
  const opened = [];
  const lock = { held: false };
  const context = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (name) => properties[name] }) },
    SpreadsheetApp: {
      openById: (id) => { opened.push(id); return emptySpreadsheet; },
      getActiveSpreadsheet: () => { opened.push('active'); return emptySpreadsheet; },
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => { lock.held = true; },
        releaseLock: () => { lock.held = false; },
      }),
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ setMimeType: () => text }),
    },
  });
  vm.runInContext(source, context);
  const send = (contents) => JSON.parse(context.doPost({ postData: { contents } }));
  return { send, lock, opened };
}

test('ping se správným tokenem vrátí ok a uvolní zámek', () => {
  const { send, lock } = loadBackend('test-token');
  assert.equal(send(JSON.stringify({ token: 'test-token', action: 'ping' })).ok, true);
  assert.equal(lock.held, false);
});

test('špatný token vrátí unauthorized', () => {
  const { send } = loadBackend('test-token');
  assert.deepEqual(send(JSON.stringify({ token: 'jiny', action: 'ping' })), { ok: false, error: 'unauthorized' });
});

test('nenastavený TOKEN ve skriptu odmítne všechny požadavky', () => {
  const { send } = loadBackend(null);
  assert.equal(send(JSON.stringify({ action: 'ping' })).error, 'unauthorized');
});

test('neplatný JSON vrátí bad_json', () => {
  const { send } = loadBackend('test-token');
  assert.equal(send('{').error, 'bad_json');
});

test('neznámá akce vrátí unknown_action', () => {
  const { send } = loadBackend('test-token');
  assert.equal(send(JSON.stringify({ token: 'test-token', action: 'x' })).error, 'unknown_action');
});

test('samostatný skript otevře tabulku podle vlastnosti SHEET_ID', () => {
  const { send, opened } = loadBackend('test-token', { sheetId: 'test-sheet' });
  assert.deepEqual(send(JSON.stringify({ token: 'test-token', action: 'pull' })), { ok: true, state: null });
  assert.deepEqual(opened, ['test-sheet']);
});

test('bez SHEET_ID se použije tabulka, ke které skript patří', () => {
  const { send, opened } = loadBackend('test-token');
  send(JSON.stringify({ token: 'test-token', action: 'pull' }));
  assert.deepEqual(opened, ['active']);
});
