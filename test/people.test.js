import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyState, normalizeState, summarize } from '../src/core/state.js';
import { validateState } from '../src/core/validate.js';
import { dayTools } from '../src/domain/context.js';
import {
  activePeople, addPeople, addPerson, archivePerson, changeAs, deviceOf, FIRST_PERSON_ID, personInitials, personView, renamePerson, viewedPersonId,
} from '../src/domain/people.js';
import { finishWorkout } from '../src/domain/persistence.js';
import { cardFromPick } from '../src/domain/active-workout.js';
import { newExercise, restDay } from '../src/domain/plan.js';
import { history } from './support/builders.js';
import { makeState, makeV1State } from './support/state.js';

const DAY = '2026-12-28';
const of = (personId, item) => ({ ...item, personId });
const two = (over = {}) => makeState(undefined, {
  people: [{ id: 'P1', name: 'A', color: 1, isArchived: false }, { id: 'P2', name: 'B', color: 2, isArchived: false }], ...over });

test('převod z verze 1: všechno patří prvnímu člověku a počty sedí', () => {
  const old = makeV1State({
    sessions: [history('2026-12-20', 'Dřep', [['T', 100, 5], ['T', 100, 4]])], oneRepMax: { Dřep: 140 }, healthBaseline: { rhr: 55 },
    bodyStats: [{ id: 'B', date: DAY, weight: 80 }], readiness: [{ id: 'R', date: DAY, score: 1 }], scoreEvents: [{ id: 'S', type: 'workout_completed', date: DAY }] });
  const next = normalizeState(old);
  assert.equal(next.meta.schemaVersion, 2);
  assert.deepEqual(next.people.map((person) => person.id), [FIRST_PERSON_ID]);
  for (const key of ['sessions', 'bodyStats', 'readiness', 'scoreEvents']) assert.ok(next[key].every((item) => item.personId === FIRST_PERSON_ID), key);
  assert.deepEqual(next.oneRepMax, { P1: { Dřep: 140 } });
  assert.deepEqual(next.healthBaseline, { P1: { rhr: 55 } });
  assert.deepEqual(summarize(next), summarize(old));
  assert.equal(old.meta.schemaVersion, 1);
  assert.deepEqual(normalizeState(next), next);
});

test('nový prohlížeč má jednoho člověka s vlastním ID', () => {
  const [a, b] = [createEmptyState(), createEmptyState()];
  assert.equal(a.people.length, 1);
  assert.notEqual(a.people[0].id, b.people[0].id);
  assert.deepEqual(validateState(a), []);
});

test('záznam neznámého člověka je chyba', () => {
  assert.match(validateState(two({ sessions: [of('P9', history(DAY, 'Dřep', [['T', 1, 1]]))] })).join(), /neznámý člověk/);
});

test('výřez ukáže jen data vybraného člověka', () => {
  const state = two({ sessions: [of('P1', history(DAY, 'Dřep', [['T', 100, 5]])), of('P2', history(DAY, 'Dřep', [['T', 40, 5]]))], oneRepMax: { P2: { Dřep: 50 } } });
  assert.equal(personView(state, 'P2').sessions[0].entries[0].sets[0].weight, 40);
  assert.deepEqual(personView(state, 'P1').oneRepMax, {});
  assert.equal(personView(state, 'P1').healthBaseline, null);
});

test('změna za jednoho člověka ostatním nic nezmění', () => {
  const state = two({ sessions: [of('P1', history(DAY, 'Dřep', [['T', 100, 5]]))], oneRepMax: { P1: { Dřep: 120 } } });
  const next = changeAs(state, 'P2', (view) => ({
    ...view, sessions: [...view.sessions, history(DAY, 'Dřep', [['T', 40, 5]])], oneRepMax: { Dřep: 50 }, flags: { x: true } }));
  assert.deepEqual(next.sessions.map((session) => session.personId), ['P1', 'P2']);
  assert.equal(next.sessions[0], state.sessions[0]);
  assert.deepEqual(next.oneRepMax, { P1: { Dřep: 120 }, P2: { Dřep: 50 } });
  assert.deepEqual(next.flags, { x: true });
  assert.equal(next.bodyStats, state.bodyStats);
  assert.deepEqual(changeAs(next, 'P2', (view) => ({ ...view, sessions: [] })).sessions, state.sessions);
});

test('nápověda, maximum a rekord počítají jen s vlastní historií', () => {
  const squat = newExercise({ name: 'Dřep', muscleGroup: 'Nohy' });
  const program = { anchorMonday: DAY, weeks: [{ id: 'W', label: '', focus: '', days: [{ ...restDay(0), isRest: false, exercises: [squat] }] }] };
  const state = two({ program, sessions: [of('P1', history('2026-12-21', 'Dřep', [['T', 100, 5]])), of('P2', history('2026-12-21', 'Dřep', [['T', 40, 5]]))] });
  assert.match(dayTools(personView(state, 'P1'), DAY, DAY).hintFor(squat).lastText, /100/);
  assert.match(dayTools(personView(state, 'P2'), DAY, DAY).hintFor(squat).lastText, /40/);
  const base = cardFromPick(squat, null);
  const cards = [{ ...base, sets: [{ ...base.sets[0], weight: '50', reps: '5' }] }];
  const next = changeAs(state, 'P2', (view) => finishWorkout(view, { day: DAY, today: DAY, now: new Date(), cards, isEditing: false }));
  assert.ok(next.scoreEvents.some((event) => event.type === 'pr_achieved'));
  assert.ok(next.scoreEvents.every((event) => event.personId === 'P2'));
});

test('přidání, přejmenování a archivace; jména se neopakují', () => {
  const added = addPerson(makeState(), ' Nový ');
  assert.equal(added.people[1].name, 'Nový');
  assert.notEqual(added.people[1].color, added.people[0].color);
  assert.throws(() => addPerson(added, 'nový'), /už tu je/);
  assert.throws(() => addPerson(added, '  '), /Zadej jméno/);
  assert.equal(renamePerson(added, 'P1', 'X').people[0].name, 'X');
  assert.equal(renamePerson(added, 'P1', added.people[0].name).people[0].name, added.people[0].name);
  const archived = archivePerson(added, 'P1', true);
  assert.deepEqual(activePeople(archived).map((person) => person.name), ['Nový']);
  assert.throws(() => archivePerson(archived, added.people[1].id, true), /aspoň jeden/);
});

test('telefon má svého člověka, společné zařízení nikoho', () => {
  const device = (value) => two({ settings: { device: value } });
  assert.equal(deviceOf(two()).personId, 'P1');
  assert.equal(deviceOf(device({ personId: 'P2' })).personId, 'P2');
  assert.equal(deviceOf(device({ personId: 'pryč' })).personId, 'P1');
  assert.deepEqual(deviceOf(device({ isShared: true, personId: 'P2' })), { isShared: true, personId: null });
  assert.equal(deviceOf(makeState(undefined, { settings: { device: { isShared: true } } })).personId, 'P1');
  assert.equal(viewedPersonId(device({ personId: 'P2' }), null), 'P2');
  assert.equal(viewedPersonId(device({ personId: 'P2' }), 'P1'), 'P1');
  assert.equal(viewedPersonId(device({ isShared: true, viewId: 'P2' }), null), 'P2');
});

test('víc lidí najednou: čárky, prázdná místa, už známá jména', () => {
  const added = addPeople(makeState(), 'Karel, Karla,, já ,karel');
  assert.deepEqual(added.people.map((person) => person.name), ['Já', 'Karel', 'Karla']);
  assert.equal(new Set(added.people.map((person) => person.color)).size, 3);
  assert.equal(new Set(added.people.map((person) => person.id)).size, 3);
  assert.equal(addPeople(makeState(), 'Karel').people.length, 2);
  assert.throws(() => addPeople(added, 'Karel, Karla'), /Všichni už tu jsou/);
  assert.throws(() => addPeople(added, 'Karel'), /už tu je/);
  assert.throws(() => addPeople(added, ' , '), /Zadej jméno/);
});

test('iniciály rozliší jména se stejným začátkem', () => {
  const initials = (...names) => {
    const people = names.map((name, index) => ({ id: String(index), name, isArchived: false }));
    return people.map((person) => personInitials(person, people));
  };
  assert.deepEqual(initials('Eva', 'karel', 'Karla'), ['E', 'Ke', 'Kl']);
  assert.deepEqual(initials('Jan', 'Jana'), ['J', 'Ja']);
  const archived = [{ id: '1', name: 'Karel', isArchived: false }, { id: '2', name: 'Karla', isArchived: true }];
  assert.equal(personInitials(archived[0], archived), 'K');
});
