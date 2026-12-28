import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectStates, mergeStates } from '../src/core/merge.js';
import { validateState } from '../src/core/validate.js';
import { history, makeEntry, makeSet } from './support/builders.js';
import { makeState } from './support/state.js';

const PEOPLE = ['P1', 'P2'].map((id, index) => ({ id, name: id, color: index + 1, isArchived: false }));
const of = (personId, item) => ({ ...item, personId });
const at = (time, over) => makeState(`2026-12-28T${time}:00.000Z`, { people: PEOPLE, ...over });
const old = of('P1', history('2026-12-20', 'Dřep', [['T', 100, 5]]));
const base = at('10:00', { sessions: [old], bodyStats: [{ id: 'B', date: '2026-12-20', weight: 80 }], oneRepMax: { P1: { Dřep: 120 } } });
const change = (time, over) => ({ ...base, meta: { ...base.meta, updatedAt: `2026-12-28T${time}:00.000Z` }, ...over });
const merge = (local, remote) => {
  const merged = mergeStates(base, local, remote);
  assert.deepEqual(validateState(merged), []);
  return merged;
};
const ids = (items) => items.map((item) => item.id).sort();

test('dva lidé na dvou telefonech se nepřepíšou', () => {
  const mine = of('P1', history('2026-12-28', 'Dřep', [['T', 105, 5]]));
  const theirs = of('P2', history('2026-12-28', 'Dřep', [['T', 40, 5]]));
  const merged = merge(change('11:00', { sessions: [old, mine] }), change('12:00', { sessions: [old, theirs] }));
  assert.deepEqual(ids(merged.sessions), ids([old, mine, theirs]));
});

test('smazání na jedné straně platí, úprava na druhé má přednost před smazáním', () => {
  assert.deepEqual(merge(change('11:00', { sessions: [] }), change('12:00')).sessions, []);
  assert.deepEqual(merge(change('11:00'), change('12:00', { bodyStats: [] })).bodyStats, []);
  const edited = { ...old, note: 'x' };
  assert.equal(merge(change('11:00', { sessions: [] }), change('12:00', { sessions: [edited] })).sessions[0].note, 'x');
});

test('stejný záznam změněný na obou stranách: platí novější', () => {
  const weigh = (weight) => ({ bodyStats: [{ ...base.bodyStats[0], weight }] });
  assert.equal(merge(change('11:00', weigh(81)), change('12:00', weigh(82))).bodyStats[0].weight, 82);
  assert.equal(merge(change('13:00', weigh(81)), change('12:00', weigh(82))).bodyStats[0].weight, 81);
});

test('série stejného tréninku se spojí a u stejné série platí novější úprava', () => {
  const entry = old.entries[0];
  const withSets = (sets) => ({ sessions: [{ ...old, entries: [{ ...entry, sets }] }] });
  const [set] = entry.sets;
  const mine = makeSet('T', 101, 5);
  const theirs = makeSet('T', 102, 5);
  const merged = merge(
    change('13:00', withSets([{ ...set, reps: 6, updatedAt: '2026-12-28T10:30:00.000Z' }, mine])),
    change('12:00', withSets([{ ...set, reps: 7, updatedAt: '2026-12-28T11:30:00.000Z' }, theirs])));
  const { sets } = merged.sessions[0].entries[0];
  assert.deepEqual(ids(sets), ids([set, mine, theirs]));
  assert.equal(sets.find((item) => item.id === set.id).reps, 7);
});

test('dva nové tréninky téhož člověka ve stejném dni se spojí do jednoho, na obou stranách stejně', () => {
  const mine = of('P1', { ...history('2026-12-28', 'Dřep', [['T', 105, 5]]), id: 'B', finishedAt: null });
  const theirs = of('P1', { ...history('2026-12-28', 'Tlaky', [['T', 60, 5]]), id: 'A' });
  const [local, remote] = [change('11:00', { sessions: [old, mine] }), change('12:00', { sessions: [old, theirs] })];
  const merged = merge(local, remote).sessions.filter((session) => session.date === '2026-12-28');
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'A');
  assert.ok(merged[0].finishedAt);
  assert.deepEqual(merged[0].entries.map((entry) => entry.exerciseName).sort(), ['Dřep', 'Tlaky']);
  assert.deepEqual(merged[0].entries.map((entry) => entry.orderIndex), [0, 1]);
  const other = merge(remote, local).sessions.find((session) => session.date === '2026-12-28');
  assert.deepEqual(ids(other.entries), ids(merged[0].entries));
});

test('dvě nová měření téhož dne se spojí, stejná událost se neboduje dvakrát', () => {
  const stat = (id, over) => ({ id, personId: 'P2', date: '2026-12-28', weight: null, waist: null, note: null, createdAt: `2026-12-28T0${id}:00:00.000Z`, ...over });
  const event = (id) => ({ id, personId: 'P2', type: 'workout_completed', date: '2026-12-28', metadata: null });
  const merged = merge(
    change('11:00', { bodyStats: [...base.bodyStats, stat('1', { weight: 70 })], scoreEvents: [event('X')] }),
    change('12:00', { bodyStats: [...base.bodyStats, stat('2', { waist: 90 })], scoreEvents: [event('Y')] }));
  const added = merged.bodyStats.filter((item) => item.personId === 'P2');
  assert.equal(added.length, 1);
  assert.deepEqual([added[0].weight, added[0].waist], [70, 90]);
  assert.equal(merged.scoreEvents.length, 1);
});

test('maxima, lidé, dny a cviky se slučují po záznamech', () => {
  const exercise = (id, name) => ({ id, name });
  const merged = merge(
    change('11:00', { oneRepMax: { P1: { Dřep: 120, Tlaky: 90 } }, exercises: [exercise('1', 'Nový')], dayOverrides: [{ dateString: '2026-12-29' }] }),
    change('12:00', { oneRepMax: { P1: { Dřep: 125 }, P2: { Dřep: 60 } }, exercises: [exercise('2', 'Nový'), exercise('3', 'Jiný')], people: [...PEOPLE, { id: 'P3', name: 'C', color: 3, isArchived: false }] }));
  assert.deepEqual(merged.oneRepMax, { P1: { Dřep: 125, Tlaky: 90 }, P2: { Dřep: 60 } });
  assert.deepEqual(merged.exercises.map((item) => item.name).sort(), ['Jiný', 'Nový']);
  assert.equal(merged.people.length, 3);
  assert.equal(merged.dayOverrides.length, 1);
});

test('změna programu na jedné straně platí, na obou novější', () => {
  const program = (label) => ({ program: { anchorMonday: '2026-10-26', weeks: [{ id: 'W', label }] } });
  assert.equal(merge(change('11:00', program('A')), change('12:00')).program.weeks[0].label, 'A');
  assert.equal(merge(change('13:00', program('A')), change('12:00', program('B'))).program.weeks[0].label, 'A');
});

test('nastavení zůstane z tohoto zařízení a bez rozdílu se vrátí verze z tabulky', () => {
  const local = change('11:00', { settings: { colorScheme: 'light' } });
  const merged = merge(local, change('12:00', { settings: { colorScheme: 'dark' } }));
  assert.equal(merged.settings.colorScheme, 'light');
  assert.equal(merged.meta.updatedAt, '2026-12-28T12:00:00.000Z');
  const ahead = merge(change('11:00', { flags: { a: true } }), change('12:00'));
  assert.ok(ahead.meta.updatedAt > '2026-12-28T12:00:00.000Z');
});

test('první připojení: společné věci z tabulky, zdejší záznamy se přidají', () => {
  const mine = of('MŮJ', history('2026-12-28', 'Vlastní', [['T', 50, 5]]));
  const fresh = at('13:00', { people: [{ id: 'MŮJ', name: 'Já', color: 1, isArchived: false }], sessions: [mine], exercises: [{ id: 'z', name: 'Vlastní' }], flags: { x: 1 } });
  const joined = connectStates(fresh, base);
  assert.deepEqual(validateState(joined), []);
  assert.deepEqual(ids(joined.sessions), ids([old, mine]));
  assert.deepEqual(joined.people.map((person) => person.id), ['P1', 'P2', 'MŮJ']);
  assert.equal(joined.exercises.at(-1).name, 'Vlastní');
  assert.deepEqual(joined.program, base.program);
  const empty = connectStates({ ...fresh, sessions: [] }, base);
  assert.deepEqual(empty.people, PEOPLE);
  assert.equal(empty.meta.updatedAt, base.meta.updatedAt);
});

test('jméno, které v tabulce už je, se při připojení odliší', () => {
  const mine = of('MŮJ', history('2026-12-28', 'Dřep', [['T', 50, 5]]));
  const joined = connectStates(at('13:00', { people: [{ id: 'MŮJ', name: 'P1', color: 1, isArchived: false }], sessions: [mine] }), base);
  assert.deepEqual(joined.people.map((person) => person.name), ['P1', 'P2', 'P1 (2)']);
});

test('spojený trénink se po další úpravě jinde nezdvojí', () => {
  const entry = makeEntry('Dřep', [makeSet('T', 100, 5)]);
  const second = of('P1', { ...history('2026-12-28', 'Dřep', []), id: 'B', entries: [entry] });
  const start = change('10:30', { sessions: [old, second] });
  const folded = change('12:00', { sessions: [old, { ...second, id: 'A', entries: [entry, makeEntry('Tlaky', [makeSet('T', 60, 5)])] }] });
  const local = change('13:00', { sessions: [old, { ...second, entries: [{ ...entry, sets: [...entry.sets, makeSet('T', 101, 5)] }] }] });
  const merged = mergeStates(start, local, folded);
  assert.deepEqual(validateState(merged), []);
  const day = merged.sessions.filter((session) => session.date === '2026-12-28');
  assert.equal(day.length, 1);
  assert.equal(day[0].entries.find((item) => item.id === entry.id).sets.length, 2);
});

test('dvě měření z jednoho dne, která už v tabulce jsou, zůstanou dvě', () => {
  const stats = ['1', '2'].map((id) => ({ id, date: '2026-12-01', weight: 80, waist: null, note: null, createdAt: `2026-12-01T0${id}:00:00.000Z` }));
  const remote = at('12:00', { bodyStats: stats });
  assert.equal(connectStates(at('11:00', { bodyStats: stats }), remote).bodyStats.length, 2);
  assert.equal(mergeStates(remote, change('13:00', { bodyStats: remote.bodyStats }), remote).bodyStats.length, 2);
});
