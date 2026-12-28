import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createResolver, normalizeDays, restDay } from '../src/domain/plan.js';
import { rankFor, rankName, rankProgress, seasonOf } from '../src/domain/rank.js';
import { currentScore, currentStreak, dayStreak, isWeekPerfect, missedDayPenalty, missedPenalty } from '../src/domain/score.js';
import { makeSession } from './support/builders.js';

// Trénink pondělí a středa, týden 30. 11. – 6. 12. 2026
const days = normalizeDays([0, 2].map((weekday) => ({ ...restDay(weekday), name: 'Trénink', isRest: false })));
const plan = { program: { anchorMonday: '2026-11-30', weeks: [{ id: 'W', label: '', focus: '', days }] }, dayOverrides: [] };
const resolver = createResolver(plan);
const done = (...dates) => dates.map((date) => makeSession(date));
const event = (type, date) => ({ id: `${type}${date}`, type, date, metadata: null });

test('ranky a jejich hranice', () => {
  assert.equal(rankFor(0).key, 'couchPotato');
  assert.equal(rankFor(299).key, 'couchPotato');
  assert.equal(rankFor(300).key, 'mortal');
  assert.equal(rankFor(9999).key, 'god');
  assert.equal(rankName(rankFor(700), 'default'), 'Adept');
  assert.equal(rankName(rankFor(700), 'starwars'), 'Han Solo');
  assert.equal(rankName(rankFor(0), 'knight'), 'Panoš');
  assert.deepEqual(rankProgress(500), { ratio: 0.5, missing: 200 });
  assert.deepEqual(rankProgress(4000), { ratio: 1, missing: null });
});

test('sezóna je kalendářní čtvrtletí', () => {
  assert.deepEqual(seasonOf('2026-12-28'), { name: 'Q4 2026', start: '2026-10-01', end: '2027-01-01' });
  assert.deepEqual(seasonOf('2027-01-01'), { name: 'Q1 2027', start: '2027-01-01', end: '2027-04-01' });
});

test('penalizace za vynechané dny za sebou', () => {
  const missed = (sessions, today) => missedPenalty({ sessions, resolver, since: '2026-11-30', today });
  assert.equal(missed([], '2026-12-02'), 0);
  assert.equal(missed([], '2026-12-03'), -5);
  assert.equal(missed([], '2026-12-08'), -15);
  assert.equal(missed(done('2026-12-02'), '2026-12-08'), 0);
  assert.deepEqual([0, 1, 2, 3].map(missedDayPenalty), [0, 0, -5, -20].map((n) => n || 0));
});

test('skóre sčítá jen události sezóny a neklesne pod nulu', () => {
  const events = [event('workout_completed', '2026-12-30'), event('pr_achieved', '2026-12-30'), event('perfect_week', '2026-12-30'),
    event('streak_milestone', '2026-12-30'), event('sick_day', '2026-12-30'), event('workout_completed', '2026-09-30')];
  const all = Array.from({ length: 92 }, (_, i) => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10));
  assert.equal(currentScore({ events, sessions: done(...all), resolver, today: '2026-12-31' }), 185);
  assert.equal(currentScore({ events: [], sessions: [], resolver, today: '2026-12-31' }), 0);
});

test('perfektní týden počítá jen dny do dneška', () => {
  const check = (sessions, today) => isWeekPerfect({ day: '2026-11-30', sessions, resolver, today });
  assert.equal(check(done('2026-11-30'), '2026-12-01'), true);
  assert.equal(check(done('2026-11-30'), '2026-12-02'), false);
  assert.equal(check(done('2026-11-30', '2026-12-02'), '2026-12-06'), true);
});

test('série plánovaných dnů, dnešek ji neruší', () => {
  const sessions = done('2026-12-02', '2026-12-07');
  assert.equal(dayStreak({ sessions, resolver, today: '2026-12-09' }), 2);
  assert.equal(dayStreak({ sessions, resolver, today: '2026-12-10' }), 0);
  assert.equal(currentStreak({ sessions: done('2026-11-30', '2026-12-02', '2026-12-07'), resolver, today: '2026-12-08' }), 2);
});

test('série skončí i u plánu bez tréninků', () => {
  const empty = createResolver({ program: { anchorMonday: '2026-11-30', weeks: [] }, dayOverrides: [] });
  assert.equal(dayStreak({ sessions: [], resolver: empty, today: '2026-12-08' }), 0);
  assert.ok(Number.isFinite(currentStreak({ sessions: [], resolver: empty, today: '2026-12-08' })));
});
