import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardFromEntry, cardFromPick, updateRow } from '../src/domain/active-workout.js';
import { finishWorkout, persistCards } from '../src/domain/persistence.js';
import { history, id, makeSession } from './support/builders.js';
import { makeState } from './support/state.js';

const DAY = '2026-12-28';
const NOW = new Date('2026-12-28T17:00:00Z');
const LATER = new Date('2026-12-28T18:00:00Z');
const card = (name, weight, reps, over = {}) => {
  const base = cardFromPick({ name, muscleGroup: 'Prsa', combo: { categoryID: 'C', subgroupID: 'S', modifierIDs: [] } }, null);
  return { ...base, phase: 'strength', ...over, sets: [{ ...base.sets[0], id: id('ROW'), weight, reps, ...over.row }] };
};
const reopen = (entry) => cardFromEntry(entry, { date: DAY, hint: null });
const state = (over) => makeState(undefined, over);
const types = (s) => s.scoreEvents.map((event) => event.type);

test('průběžné uložení založí trénink a vynechá prázdné karty', () => {
  const next = persistCards(state(), { day: DAY, now: NOW, cards: [card('A', '', ''), card('B', '82,5', '5')] });
  const [session] = next.sessions;
  assert.equal(session.finishedAt, null);
  assert.equal(session.entries.length, 1);
  const [entry] = session.entries;
  assert.deepEqual([entry.exerciseName, entry.orderIndex, entry.phase, entry.categoryID], ['B', 1, 'strength', 'C']);
  assert.deepEqual([entry.sets[0].weight, entry.sets[0].reps, entry.sets[0].source, entry.sets[0].updatedAt], [82.5, 5, 'web', NOW.toISOString()]);
});

test('série beze změny si nechá čas i zdroj', () => {
  const first = persistCards(state(), { day: DAY, now: NOW, cards: [card('A', '80', '5')] });
  const reopened = reopen(first.sessions[0].entries[0]);
  const same = persistCards(first, { day: DAY, now: LATER, cards: [reopened] });
  assert.equal(same.sessions[0].entries[0].sets[0].updatedAt, NOW.toISOString());
  const edited = persistCards(first, { day: DAY, now: LATER, cards: [updateRow(reopened, reopened.sets[0].id, { reps: '6' })] });
  assert.equal(edited.sessions[0].entries[0].sets[0].updatedAt, LATER.toISOString());
  assert.equal(edited.sessions[0].id, first.sessions[0].id);
});

test('u starší série se dopočtený čas nezapíše', () => {
  const old = state({ sessions: [history(DAY, 'A', [['T', 80, 5]])] });
  const next = persistCards(old, { day: DAY, now: LATER, cards: [reopen(old.sessions[0].entries[0])] });
  assert.equal(next.sessions[0].entries[0].sets[0].completedAt, null);
});

test('smazaná karta zmizí, ostatní dny zůstanou', () => {
  const other = history('2026-12-20', 'A', [['T', 80, 5]]);
  const before = state({ sessions: [other] });
  const first = persistCards(before, { day: DAY, now: NOW, cards: [card('A', '80', '5'), card('B', '50', '5')] });
  const next = persistCards(first, { day: DAY, now: LATER, cards: [reopen(first.sessions[1].entries[1])] });
  assert.deepEqual(next.sessions[1].entries.map((e) => e.exerciseName), ['B']);
  assert.equal(next.sessions[0], before.sessions[0]);
});

test('dokončení přidá body a rekord', () => {
  const before = state({ sessions: [history('2026-12-20', 'A', [['T', 80, 5]])], settings: { ...state().settings, workoutCount: 3 } });
  const next = finishWorkout(before, { day: DAY, today: DAY, now: NOW, cards: [card('A', '82,5', '5'), card('B', '50', '5')], isEditing: false });
  assert.deepEqual(types(next).filter((type) => type !== 'perfect_week'), ['workout_completed', 'pr_achieved']);
  assert.equal(next.scoreEvents[1].metadata, '{"exercise":"A"}');
  assert.equal(next.settings.workoutCount, 4);
  assert.equal(next.sessions[1].finishedAt, NOW.toISOString());
  assert.equal(next.sessions[1].entries[0].sets[0].completedAt, NOW.toISOString());
  assert.deepEqual(before.scoreEvents, []);
});

test('úprava dokončeného tréninku znovu neboduje', () => {
  const once = finishWorkout(state({ sessions: [history('2026-12-20', 'A', [['T', 80, 5]])] }), { day: DAY, today: DAY, now: NOW, cards: [card('A', '90', '5')], isEditing: false });
  const again = finishWorkout(once, { day: DAY, today: DAY, now: LATER, cards: [reopen(once.sessions[1].entries[0])], isEditing: true });
  assert.deepEqual(types(again), types(once));
  assert.equal(again.settings.workoutCount, once.settings.workoutCount);
  assert.equal(again.sessions[1].finishedAt, NOW.toISOString());
});

test('perfektní týden jednou za týden, série 30 dnů jednou za sezónu', () => {
  const daily = Array.from({ length: 31 }, (_, i) => makeSession(new Date(Date.UTC(2026, 10, 27 + i)).toISOString().slice(0, 10)));
  const everyDay = { anchorMonday: '2026-11-23', weeks: [{ id: 'W', label: '', focus: '', days: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, name: 'T', primaryMuscle: '', secondaryMuscle: '', isRest: false, focusTitle: '', phase: null, exercises: [] })) }] };
  const once = finishWorkout(state({ sessions: daily, program: everyDay }), { day: DAY, today: DAY, now: NOW, cards: [card('A', '90', '5')], isEditing: false });
  assert.deepEqual(types(once), ['workout_completed', 'perfect_week', 'streak_milestone']);
  const again = finishWorkout(once, { day: DAY, today: DAY, now: LATER, cards: [reopen(once.sessions.at(-1).entries[0])], isEditing: true });
  assert.deepEqual(types(again), types(once));
});
