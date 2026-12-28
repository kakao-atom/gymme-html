import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exportJson, toScriptJson } from '../src/core/export.js';
import { parseState } from '../src/core/state.js';
import { makeState } from './support/state.js';

const secret = { ...makeState(), settings: { sync: { ...makeState().settings.sync, enabled: true, url: 'https://script.google.com/x/exec', token: 'test-token' } } };

test('export neobsahuje adresu ani token a dá se načíst zpět', () => {
  const text = exportJson(secret);
  assert.doesNotMatch(text, /test-token|script\.google/);
  assert.equal(parseState(text).meta.updatedAt, secret.meta.updatedAt);
});

test('data vložená do stránky nemůžou ukončit značku script', () => {
  const text = toScriptJson({ ...secret, aliases: { '</script><b>': 'x' } });
  assert.doesNotMatch(text, /<|test-token/);
  assert.deepEqual(JSON.parse(text).aliases, { '</script><b>': 'x' });
});
