import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSetupLink, openSetupLink, parseSetupText, readSetupLink } from '../src/core/setup-link.js';

const PAGE = 'https://example.github.io/gymme-html/';
const CONNECTION = { url: 'https://script.google.com/macros/s/ABC/exec', token: 'test-token' };
const hashOf = (link) => new URL(link).hash;
const OFF = { enabled: false, url: '', token: '' };

function run(hash, { sync = OFF, connect = async () => true } = {}) {
  const calls = [];
  const log = (name, result) => (...args) => { calls.push([name, ...args]); return result?.(...args); };
  const done = openSetupLink({ hash, sync, connect: log('connect', connect), clear: log('clear'), notify: log('notify') });
  return done.then(() => calls);
}

test('odkaz se přečte zpátky a tajné údaje jsou jen za mřížkou', () => {
  const link = createSetupLink(PAGE, CONNECTION);
  assert.deepEqual(readSetupLink(hashOf(link)), CONNECTION);
  assert.equal(link.split('#')[0], PAGE);
});

test('cizí nebo neúplný odkaz se nepoužije', () => {
  assert.equal(readSetupLink(''), null);
  assert.equal(readSetupLink('#neco'), null);
  assert.equal(readSetupLink(hashOf(createSetupLink(PAGE, { ...CONNECTION, token: '' }))), null);
  assert.equal(readSetupLink(hashOf(createSetupLink(PAGE, { ...CONNECTION, url: 'https://evil.example/exec' }))), null);
});

test('připojí appku a potom odkaz smaže z adresy', async () => {
  const calls = await run(hashOf(createSetupLink(PAGE, CONNECTION)));
  assert.deepEqual(calls, [['connect', CONNECTION], ['clear']]);
  assert.deepEqual(await run(''), []);
});

test('bez signálu odkaz zůstane, aby stačilo stránku obnovit', async () => {
  const calls = await run(hashOf(createSetupLink(PAGE, CONNECTION)), { connect: async () => { throw new Error('Offline'); } });
  assert.deepEqual(calls.map(([name]) => name), ['connect', 'notify']);
  assert.match(calls[1][1], /Offline/);
  const failed = await run(hashOf(createSetupLink(PAGE, CONNECTION)), { connect: async () => false });
  assert.deepEqual(failed.map(([name]) => name), ['connect', 'clear']);
});

test('už připojenou appku odkaz nepřepojí', async () => {
  const hash = hashOf(createSetupLink(PAGE, CONNECTION));
  assert.deepEqual(await run(hash, { sync: { enabled: true, ...CONNECTION } }), [['clear']]);
  const other = await run(hash, { sync: { enabled: true, url: CONNECTION.url, token: 'jiny' } });
  assert.deepEqual(other.map(([name]) => name), ['clear', 'notify']);
});

test('připojení jde vložit jako celý odkaz ze schránky nebo ze souboru', () => {
  const link = createSetupLink(PAGE, CONNECTION);
  assert.deepEqual(parseSetupText(link), CONNECTION);
  assert.deepEqual(parseSetupText(`  ${link}\n`), CONNECTION);
  assert.equal(parseSetupText(''), null);
  assert.equal(parseSetupText(CONNECTION.url), null);
  assert.equal(parseSetupText(createSetupLink(PAGE, { ...CONNECTION, url: 'https://evil.example/exec' })), null);
});
