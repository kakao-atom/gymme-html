import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addCategory, addModifier, addSubgroup, comboFor, comboMuscle, comboName, createCatalog, folded, itemsOf, libraryExercise,
  moveItem, regenerateNames, renameItem, resolveSpec, setHidden, sortedCategories, specOf,
} from '../src/domain/catalog.js';
import { newExercise, restDay } from '../src/domain/plan.js';
import { makeEntry, makeSession } from './support/builders.js';
import { makeState } from './support/state.js';

const SPEC = { category: 'Tlaky', subgroup: 'Jednoruč', modifiers: ['V sedě', 'Na ramena'] };
const base = createCatalog();
const byName = (items, name) => items.find((item) => item.name === name);

test('porovnání bez diakritiky a velikosti písmen', () => {
  assert.equal(folded('Šikmá LAVICE'), 'sikma lavice');
});

test('výchozí katalog má 21 kategorií ve stálém pořadí', () => {
  assert.equal(base.categories.length, 21);
  assert.equal(sortedCategories(base)[0].name, 'Tlaky');
  assert.equal(sortedCategories(base).at(-1).name, 'Střed těla');
});

test('název a partie kombinace', () => {
  const combo = comboFor(base, SPEC);
  assert.equal(comboName(base, combo), 'Tlaky · Jednoruč · Na ramena, V sedě');
  assert.equal(comboMuscle(base, combo), 'Ramena');
  assert.deepEqual(specOf(base, combo), { category: 'Tlaky', subgroup: 'Jednoruč', modifiers: ['Na ramena', 'V sedě'] });
  assert.equal(comboFor(base, { category: 'Tlaky', subgroup: 'EZ', modifiers: [] }), null);
});

test('chybějící položky se založí, existující znovu použijí', () => {
  const first = resolveSpec(base, { category: 'kliky', subgroup: 'Vlastní váha', modifiers: ['Lopatkové'], muscleGroup: 'Prsa' });
  assert.equal(first.catalog.categories.length, 22);
  assert.equal(comboMuscle(first.catalog, first.combo), 'Prsa');
  const again = resolveSpec(first.catalog, { category: 'Kliky', subgroup: 'vlastni vaha', modifiers: ['Lopatkove'] });
  assert.deepEqual(again.combo, first.combo);
  assert.equal(again.catalog.modifiers.length, first.catalog.modifiers.length);
  assert.equal(base.categories.length, 21);
});

test('přidání skryté položky ji znovu zobrazí', () => {
  const tlaky = byName(base.categories, 'Tlaky');
  const hidden = setHidden(base, 'categories', tlaky.id, true);
  assert.equal(sortedCategories(hidden).length, 20);
  assert.equal(sortedCategories(hidden, true).length, 21);
  const { catalog, item } = addCategory(hidden, 'tlaky', 'Prsa');
  assert.equal(item.id, tlaky.id);
  assert.equal(sortedCategories(catalog).length, 21);
  const sub = addSubgroup(catalog, tlaky.id, 'EZ');
  assert.equal(itemsOf(sub.catalog, 'subgroups', tlaky.id).at(-1).name, 'EZ');
  assert.equal(addModifier(sub.catalog, tlaky.id, 'Z-press').item.muscleGroup, null);
});

test('řazení položek', () => {
  const tlaky = byName(base.categories, 'Tlaky');
  const [first, second] = itemsOf(base, 'subgroups', tlaky.id);
  const moved = moveItem(base, 'subgroups', second.id, -1);
  assert.deepEqual(itemsOf(moved, 'subgroups', tlaky.id).slice(0, 2).map((item) => item.id), [second.id, first.id]);
  assert.deepEqual(itemsOf(moveItem(base, 'subgroups', first.id, -1), 'subgroups', tlaky.id)[0].id, first.id);
});

test('cvik v knihovně se založí jen jednou', () => {
  const state = makeState(undefined, { catalog: base });
  const combo = comboFor(base, SPEC);
  const first = libraryExercise(state, combo);
  assert.equal(first.exercise.isCustom, true);
  assert.equal(first.exercise.muscleGroup, 'Ramena');
  const second = libraryExercise(first.state, combo);
  assert.equal(second.exercise.id, first.exercise.id);
  assert.equal(second.state.exercises.length, 1);
});

test('přejmenování v katalogu změní názvy všude', () => {
  const combo = comboFor(base, SPEC);
  const name = comboName(base, combo);
  const { state } = libraryExercise(makeState(undefined, { catalog: base }), combo);
  const full = {
    ...state,
    aliases: { 'Tlaky na ramena v sedě': name },
    oneRepMax: { P1: { [name]: 50 } },
    sessions: [makeSession('2026-12-01', [makeEntry(name, [], combo)])],
    program: { ...state.program, weeks: [{ id: 'W', label: '', focus: '', days: [{ ...restDay(0), exercises: [newExercise({ name, combo })] }] }] },
  };
  const tlaky = byName(base.categories, 'Tlaky');
  const next = regenerateNames({ ...full, catalog: renameItem(base, 'categories', tlaky.id, 'Presy') });
  const expected = 'Presy · Jednoruč · Na ramena, V sedě';
  assert.equal(next.exercises[0].name, expected);
  assert.equal(next.sessions[0].entries[0].exerciseName, expected);
  assert.equal(next.program.weeks[0].days[0].exercises[0].name, expected);
  assert.equal(next.aliases['Tlaky na ramena v sedě'], expected);
  assert.deepEqual(next.oneRepMax, { P1: { [expected]: 50 } });
});
