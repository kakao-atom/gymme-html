import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runPlace } from '../src/core/run-place.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/604.1';
const place = (navigator, isStandalone = false) => runPlace({
  navigator: { userAgent: '', platform: '', maxTouchPoints: 0, ...navigator },
  matchMedia: (query) => ({ matches: isStandalone && query === '(display-mode: standalone)' }) });

test('appka z plochy se pozná na iPhonu i jinde', () => {
  assert.equal(place({ userAgent: IPHONE, standalone: true }), 'homescreen');
  assert.equal(place({ userAgent: 'Android' }, true), 'homescreen');
});

test('prohlížeč na iPhonu a iPadu se odliší od Macu a Androidu', () => {
  assert.equal(place({ userAgent: IPHONE, standalone: false }), 'apple-browser');
  assert.equal(place({ platform: 'MacIntel', maxTouchPoints: 5 }), 'apple-browser');
  assert.equal(place({ platform: 'MacIntel' }), 'browser');
  assert.equal(place({ userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/140', maxTouchPoints: 5 }), 'browser');
});
