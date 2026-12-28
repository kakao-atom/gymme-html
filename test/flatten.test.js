import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flatten } from '../src/core/flatten.js';

const set = (over) => ({ id: 's1', reps: 5, weight: 100, tag: 'normal', isImported: false, setType: 'T', targetReps: null, targetWeight: null, restSeconds: null, completedAt: null, source: null, updatedAt: null, durationSeconds: null, ...over });
const state = {
  people: [{ id: 'P1', name: 'A' }, { id: 'P2', name: 'B' }],
  meta: { createdAt: '2026-12-28T10:00:00.000Z' },
  sessions: [{
    id: 'w1', date: '2026-12-01', note: '', finishedAt: '2026-12-01T18:00:00.000Z', healthWorkoutSavedBy: null,
    entries: [{ id: 'e1', exerciseName: 'Dřepy', muscleGroup: 'Nohy', orderIndex: 0, phase: 'strength', sets: [
      set({ id: 's1', updatedAt: '2026-12-01T17:00:00.000Z' }),
      set({ id: 's2', setType: 'R', weight: 40 }),
      set({ id: 's3', tag: 'warmup', weight: 60 }),
      set({ id: 's4', reps: 0, weight: 20, durationSeconds: 30 }),
    ] }],
  }],
  bodyStats: [
    { id: 'b1', date: '2026-12-01', weight: 80, waist: null, note: null, isImported: false, createdAt: '2026-12-01T06:00:00.000Z' },
    { id: 'b2', date: '2026-12-01', weight: 81, waist: null, note: null, isImported: false, createdAt: '2026-12-01T07:00:00.000Z' },
  ],
  dayOverrides: [{ dateString: '2026-12-03', name: 'Volno', primaryMuscle: '', secondaryMuscle: '', isRest: true, note: '', isSickDay: true, isDayOff: false }],
  readiness: [{ id: 'r1', date: '2026-12-01', score: 70, band: 'high', tipText: 'Tip', createdAt: '2026-12-01T06:00:00.000Z', inputs: { hrvValue: 45, restingHR: 55, sleepDuration: 27000, stepCount: 8000, activeSymptoms: ['a', 'b'] } }],
  scoreEvents: [{ id: 'p1', type: 'workout_completed', date: '2026-12-01', metadata: '' }],
};
const rows = flatten(state);

test('objem počítá jen pracovní série s opakováním i vahou', () => {
  const [row] = rows.sessions;
  assert.equal(row.volumeKg, 500);
  assert.equal(row.setCount, 2);
  assert.equal(row.exerciseCount, 1);
});

test('řádek série nese vazby na trénink a cvik', () => {
  const row = rows.sets[1];
  assert.deepEqual([row.sessionId, row.entryId, row.date, row.exerciseName, row.setOrder], ['w1', 'e1', '2026-12-01', 'Dřepy', 1]);
});

test('updatedAt série se vezme ze série, jinak z dokončení tréninku', () => {
  assert.equal(rows.sets[0].updatedAt, '2026-12-01T17:00:00.000Z');
  assert.equal(rows.sets[1].updatedAt, '2026-12-01T18:00:00.000Z');
});

test('dny, tělo a připravenost mají ID s předponou a dvě měření v jednom dni se nepřepíšou', () => {
  assert.deepEqual(rows.body.map((r) => r.id), ['body-2026-12-01', 'body-2026-12-01-2']);
  assert.equal(rows.days[0].id, 'day-2026-12-03');
  assert.equal(rows.readiness[0].id, 'ready-2026-12-01');
});

test('dva lidé ve stejném dni mají vlastní řádky a jméno ve sloupci', () => {
  const stat = (personId) => ({ ...state.bodyStats[0], personId });
  const { body } = flatten({ ...state, bodyStats: [stat('P1'), stat('P2'), stat('P2')] });
  assert.deepEqual(body.map((row) => [row.id, row.person]), [['body-2026-12-01', 'A'], ['body-2026-12-01-P2', 'B'], ['body-2026-12-01-P2-2', 'B']]);
  assert.equal(flatten({ ...state, sessions: [{ ...state.sessions[0], personId: 'P2' }] }).sets[0].person, 'B');
});

test('spánek se do tabulky zapisuje v hodinách a příznaky jako text', () => {
  assert.equal(rows.readiness[0].sleepHours, 7.5);
  assert.equal(rows.readiness[0].symptoms, 'a, b');
});
