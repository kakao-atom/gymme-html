import assert from 'node:assert/strict';
import { test } from 'node:test';
import { comboFor, comboName, createCatalog, libraryExercise, resolveSpec } from '../src/domain/catalog.js';
import {
  applyMigration, canUndoMigration, collectLegacy, exportNames, guessSpec, mergeDuplicateShoulderPress, parseMapping, proposeMigration, undoMigration,
} from '../src/domain/migrations.js';
import { newExercise, restDay } from '../src/domain/plan.js';
import { ensureProgramCatalog } from '../src/seed/four-week-program.js';
import { history, id, makeSession } from './support/builders.js';
import { makeState } from './support/state.js';

const catalog = createCatalog();
const BENCH = 'Tlaky · Obouruč · Rovná lavice';
const library = (name, muscleGroup) => ({ id: id('EX'), name, muscleGroup, isCustom: false, categoryID: null, subgroupID: null, modifierIDs: [], legacyName: null });
const week = (exercises) => ({ id: 'W', label: 'Týden 1', focus: '', days: [{ ...restDay(0), isRest: false, exercises }] });

function legacyState() {
  return makeState(undefined, {
    catalog,
    sessions: [history('2026-11-04', 'Bench press', [['T', 90, 8]]), history('2026-11-10', 'Bench press', [['R', 100, 5], ['T', 80, 8]]),
      history('2026-11-11', 'Tlaky s jednoručkami šikmo', [['T', 30, 10]])],
    exercises: [library('Bench press', 'Prsa'), library('Něco divného', 'Prsa')],
    program: { anchorMonday: '2026-11-23', weeks: [week([newExercise({ name: 'Bench press', muscleGroup: 'Prsa' })])] },
  });
}

test('odhad zařazení podle klíčových slov', () => {
  assert.deepEqual(guessSpec('Tlaky s jednoručkami šikmo', catalog), { category: 'Tlaky', subgroup: 'Jednoruč', modifiers: ['Šikmá lavice'] });
  assert.equal(guessSpec('Smith squat', catalog).category, 'Dřepy');
  assert.equal(guessSpec('Smith squat', catalog).subgroup, 'Multipres');
  assert.equal(guessSpec('Něco divného', catalog), null);
});

test('sběr starých názvů a návrhy', () => {
  const legacy = collectLegacy(legacyState());
  assert.deepEqual(legacy[0], { name: 'Bench press', count: 2, lastWeight: 80, muscleGroup: 'Prsa', usedInPlan: true });
  const proposals = proposeMigration(legacyState());
  assert.deepEqual(proposals.map((p) => [p.legacy.name, p.confidence]), [
    ['Bench press', 'certain'], ['Tlaky s jednoručkami šikmo', 'guess'], ['Něco divného', 'none']]);
});

test('převod a jeho vrácení', () => {
  const before = legacyState();
  const { state, converted } = applyMigration(before, proposeMigration(before));
  assert.equal(converted, 3);
  assert.equal(state.sessions[0].entries[0].exerciseName, BENCH);
  assert.equal(state.sessions[0].entries[0].legacyName, 'Bench press');
  assert.equal(state.program.weeks[0].days[0].exercises[0].name, BENCH);
  assert.equal(state.aliases['Bench press'], BENCH);
  assert.ok(state.exercises.some((e) => e.name === BENCH && e.legacyName === 'Bench press'));
  assert.ok(state.exercises.some((e) => e.name === 'Něco divného' && e.categoryID === null));
  assert.deepEqual(state.sessions.map((s) => s.entries[0].sets), before.sessions.map((s) => s.entries[0].sets));
  assert.equal(canUndoMigration(state), true);

  const undone = undoMigration(state);
  assert.deepEqual(undone.sessions, before.sessions);
  assert.deepEqual(undone.program, before.program);
  assert.deepEqual(undone.aliases, {});
  assert.equal(canUndoMigration(undone), false);
});

test('dva staré názvy na stejný cvik se v knihovně sloučí', () => {
  const state = makeState(undefined, { catalog, exercises: [library('Shyby', 'Záda'), library('shyby', 'Záda')] });
  const { state: next, mergedLibrary } = applyMigration(state, proposeMigration(state));
  assert.equal(mergedLibrary, 1);
  assert.deepEqual(next.exercises.map((e) => e.name), ['Stahování · Vlastní váha']);
  assert.deepEqual(undoMigration(next).exercises.map((e) => e.name).sort(), ['Shyby', 'shyby']);
});

test('export názvů a import párování', () => {
  const exported = exportNames(legacyState(), new Date('2026-12-28T10:00:00Z'));
  assert.equal(exported.legacyNames[0].name, 'Bench press');
  assert.equal(exported.catalog[0].name, 'Tlaky');
  const text = JSON.stringify({ mappings: [{ legacyName: 'Něco divného', category: 'Tlaky', subgroup: 'Stroj' }] });
  assert.deepEqual(parseMapping(text).mappings[0], { legacyName: 'Něco divného', category: 'Tlaky', subgroup: 'Stroj', modifiers: [] });
  assert.throws(() => parseMapping('{}'), /mappings/);
  assert.throws(() => parseMapping('x'), /JSON/);
});

test('sloučení duplicitní kategorie „Tlaky na ramena“ zachová historii', () => {
  const OLD = 'Tlaky na ramena · Jednoruč · V sedě';
  const NEW = 'Tlaky · Jednoruč · Na ramena, V sedě';
  const spec = { category: 'Tlaky na ramena', subgroup: 'Jednoruč', modifiers: ['V sedě'], muscleGroup: 'Ramena' };
  const resolved = resolveSpec(ensureProgramCatalog(catalog), spec);
  assert.equal(comboName(resolved.catalog, resolved.combo), OLD);
  const { state } = libraryExercise(makeState(undefined, {
    catalog: resolved.catalog,
    sessions: [makeSession('2026-11-01', [...history('2026-11-01', OLD, [['R', 20, 12]]).entries, ...history('2026-11-01', NEW, [['T', 30, 8]], comboFor(resolved.catalog, { ...spec, category: 'Tlaky', modifiers: ['Na ramena', 'V sedě'] })).entries])],
  }), resolved.combo);
  const merged = mergeDuplicateShoulderPress(state);
  assert.deepEqual(merged.sessions[0].entries.map((e) => e.exerciseName), [NEW, NEW]);
  assert.equal(merged.sessions[0].entries[0].legacyName, OLD);
  assert.deepEqual(merged.sessions[0].entries.map((e) => e.sets), state.sessions[0].entries.map((e) => e.sets));
  assert.deepEqual(merged.exercises.map((e) => e.name), [NEW]);
  assert.equal(merged.catalog.categories.find((c) => c.name === 'Tlaky na ramena').isHidden, true);
  assert.deepEqual(mergeDuplicateShoulderPress(merged).sessions, merged.sessions);
});
