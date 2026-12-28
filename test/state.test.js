import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyState, parseState, summarize } from '../src/core/state.js';
import { createStore } from '../src/core/store.js';
import { validateState } from '../src/core/validate.js';
import { makeState } from './support/state.js';

test('prázdný stav je platný a starší než jakákoli uložená data', () => {
  const state = createEmptyState(new Date(2026, 11, 30, 12));
  assert.deepEqual(validateState(state), []);
  assert.equal(state.program.anchorMonday, '2026-12-28');
  assert.equal(state.meta.updatedAt, null);
});

test('platný JSON se načte', () => assert.deepEqual(parseState(JSON.stringify(makeState())), makeState()));

test('stav z novější verze appky se odmítne, aby se nepoškodil', () => {
  const state = makeState();
  const newer = { ...state, meta: { ...state.meta, schemaVersion: 99 } };
  assert.throws(() => parseState(JSON.stringify(newer)), /novější verze/);
});

test('soubor, který není zálohou Gymme, skončí srozumitelnou chybou', () => {
  assert.throws(() => parseState('nesmysl'), /není platný JSON/);
  assert.throws(() => parseState('{"a":1}'), /není záloha Gymme/);
  assert.throws(() => parseState(JSON.stringify({ ...makeState(), sessions: null })), /sessions/);
});

test('změna vytvoří nový stav, posune updatedAt a upozorní odběratele', () => {
  const initial = makeState();
  const store = createStore(initial, { now: () => new Date('2026-12-29T08:00:00.000Z') });
  const seen = [];
  const unsubscribe = store.subscribe((state) => seen.push(state));
  store.update((state) => ({ ...state, oneRepMax: { Dřepy: 140 } }));
  assert.equal(store.get().meta.updatedAt, '2026-12-29T08:00:00.000Z');
  assert.deepEqual(initial, makeState());
  unsubscribe();
  store.update((state) => state);
  assert.equal(seen.length, 1);
});

test('nahrazení celým stavem zachová jeho původní updatedAt', () => {
  const store = createStore(createEmptyState(new Date()));
  store.replace(makeState('2026-12-20T10:00:00.000Z'));
  assert.equal(store.get().meta.updatedAt, '2026-12-20T10:00:00.000Z');
});

test('souhrn spočítá záznamy a období tréninků bez ohledu na pořadí', () => {
  const session = (date, sets) => ({ id: date, date, entries: [{ id: `e-${date}`, sets }] });
  const summary = summarize(makeState(undefined, { sessions: [session('2026-12-18', [{}, {}]), session('2025-12-01', [{}])] }));
  assert.equal(summary.sessions, 2);
  assert.equal(summary.sets, 3);
  assert.deepEqual([summary.firstDay, summary.lastDay], ['2025-12-01', '2026-12-18']);
  assert.equal(summarize(makeState()).firstDay, null);
});
