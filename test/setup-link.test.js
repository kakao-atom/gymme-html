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

const MINE = { ...CONNECTION, personId: 'P2' };
const mineHash = hashOf(createSetupLink(PAGE, MINE));
function runAt(place, hash, sync = OFF) {
  const calls = [];
  const log = (name) => (...args) => { calls.push([name, ...args]); return true; };
  return openSetupLink({ hash, sync, place, connect: log('connect'), clear: log('clear'), notify: log('notify'), guide: log('guide') }).then(() => calls);
}

test('odkaz pro konkrétního člověka se přečte zpátky', () => {
  assert.deepEqual(readSetupLink(mineHash), MINE);
  assert.deepEqual(parseSetupText(createSetupLink(PAGE, MINE)), MINE);
  assert.equal('personId' in readSetupLink(hashOf(createSetupLink(PAGE, CONNECTION))), false);
  assert.equal(readSetupLink(hashOf(createSetupLink(PAGE, { ...MINE, url: 'https://evil.example/exec' }))), null);
});

test('v Safari na iPhonu se osobní odkaz nespotřebuje, aby se dostal do ikony', async () => {
  assert.deepEqual(await runAt('apple-browser', mineHash), [['guide', MINE]]);
  assert.deepEqual(await runAt('apple-browser', hashOf(createSetupLink(PAGE, CONNECTION))), [['connect', CONNECTION], ['clear']]);
  assert.deepEqual(await runAt('apple-browser', mineHash, { enabled: true, ...CONNECTION }), [['guide', MINE]], 'po připojení a obnovení stránky musí jít pořád přidat na plochu');
  assert.deepEqual((await runAt('apple-browser', mineHash, { enabled: true, url: CONNECTION.url, token: 'jiny' })).map(([name]) => name), ['clear', 'notify']);
});

test('z plochy a v ostatních prohlížečích osobní odkaz připojí rovnou', async () => {
  for (const place of ['homescreen', 'browser']) assert.deepEqual(await runAt(place, mineHash), [['connect', MINE], ['clear']]);
});

test('ikona předává odkaz při každém spuštění, připojenou appku to neruší', async () => {
  const other = { enabled: true, url: CONNECTION.url, token: 'novy' };
  assert.deepEqual(await runAt('homescreen', mineHash, other), [['clear']]);
  assert.deepEqual((await runAt('browser', mineHash, other)).map(([name]) => name), ['clear', 'notify']);
  assert.deepEqual(await runAt('browser', mineHash, { enabled: true, ...CONNECTION }), [['clear']]);
});

test('po odpojení se appka z ikony sama nepřipojí, nově naskenovaný odkaz v prohlížeči ano', async () => {
  const off = { ...OFF, isLinkIgnored: true };
  assert.deepEqual(await runAt('homescreen', mineHash, off), [['clear']]);
  assert.deepEqual(await runAt('browser', mineHash, off), [['connect', MINE], ['clear']]);
});

test('bez signálu poradí v ikoně znovu otevřít appku, obnovit stránku tam nejde', async () => {
  const texts = [];
  for (const place of ['homescreen', 'browser']) {
    await openSetupLink({ hash: mineHash, sync: OFF, place, connect: async () => { throw new Error('Offline.'); }, clear() {}, notify: (text) => texts.push(text) });
  }
  assert.match(texts[0], /Offline\. Potom appku zavři a otevři znovu\.$/);
  assert.match(texts[1], /Offline\. Potom stránku obnov\.$/);
});
