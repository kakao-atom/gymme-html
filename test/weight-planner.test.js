import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adviceText, formatWeight } from '../src/domain/load-advisor.js';
import { applySetPlan, newExercise, newSet } from '../src/domain/plan.js';
import { estimate, estimated1RM, planAdvice, setTarget, targetWeights } from '../src/domain/weight-planner.js';
import { history, repeat } from './support/builders.js';

const BENCH = 'Tlaky · Obouruč · Rovná lavice';
const SQUAT = 'Dřepy · Obouruč';
const DEADLIFT = 'Mrtvé tahy · Obouruč';
const OHP = 'Tlaky · Obouruč · Na ramena';
const PUSH_PRESS = 'Tlaky · Obouruč · Na ramena, Push press';
const TODAY = '2026-12-01';

const planned = (name, sets, muscleGroup = 'Prsa') => applySetPlan(newExercise({ name, muscleGroup }), sets);
const pct = (range, over = {}) => newSet('T', { reps: '2', percent1RM: range, ...over });
const context = (sessions, over = {}) => ({ date: TODAY, sessions, readiness: null, manualMaxes: {}, ...over });
const ready = (band, score) => ({ readiness: { band, score } });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} ≠ ${expected}`);
const benchHistory = [history('2026-11-20', BENCH, [['T', 100, 5]])];

test('odhad maxima podle Epleyho', () => {
  near(estimated1RM(BENCH, context(benchHistory)), 116.67);
});

test('cíl z procent maxima', () => {
  const volume = pct([0.65, 0.7]);
  assert.equal(setTarget(volume, planned(BENCH, [volume]), 'volume', context(benchHistory)), 78);
  const deload = newSet('L', { reps: '5', percent1RM: [0.6, 0.6] });
  assert.equal(setTarget(deload, planned(BENCH, [deload]), 'deload', context(benchHistory)), 70);
  assert.equal(setTarget(volume, planned(BENCH, [volume]), 'volume', context([])), null);
  const advice = planAdvice(planned(BENCH, [volume]), 'volume', context([]));
  assert.deepEqual(advice, { kind: 'newExercise' });
  assert.equal(adviceText(advice), 'Nová váha – začni lehčeji');
});

test('push press se počítá z tlaku nad hlavu', () => {
  const sessions = [history('2026-11-20', OHP, [['T', 60, 3]])];
  const set = pct([0.65, 0.7], { percentOf: OHP });
  const exercise = planned(PUSH_PRESS, [set], 'Ramena');
  assert.equal(setTarget(set, exercise, 'volume', context(sessions)), 43);
  const advice = planAdvice(exercise, 'volume', context(sessions));
  assert.deepEqual(advice, { kind: 'percentTarget', weight: 43, percent: [0.65, 0.7] });
  assert.equal(adviceText(advice), 'Cíl 43 kg · 65–70 % z 1RM');
});

test('přidává se jen podle stejné fáze', () => {
  const sessions = [
    history('2026-11-23', BENCH, repeat(4, ['T', 90, 5]), { phase: 'technique' }),
    history('2026-11-30', BENCH, repeat(8, ['T', 77.5, 2]), { phase: 'volume' }),
  ];
  const set = newSet('T', { reps: '5', rir: [3, 3] });
  const c = context(sessions, ready('high', 85));
  assert.equal(setTarget(set, planned(BENCH, [set]), 'technique', c), 93);
  assert.deepEqual(planAdvice(planned(BENCH, [set]), 'technique', c), { kind: 'pushUp', weight: 93 });
  const heavy = newSet('T', { reps: '3', rir: [1, 2] });
  assert.deepEqual(planAdvice(planned(BENCH, [heavy]), 'strength', c), { kind: 'lastOnly', weight: 77.5 });
});

test('doporučení podle připravenosti', () => {
  const sessions = [history('2026-11-23', BENCH, [['T', 90, 5], ['T', 90, 4]], { phase: 'technique' })];
  const set = newSet('T', { reps: '5' });
  const exercise = planned(BENCH, [set, set]);
  const advice = (band, score) => planAdvice(exercise, 'technique', context(sessions, ready(band, score)));
  assert.deepEqual(advice('high', 85), { kind: 'holdFinishReps', weight: 90 });
  assert.deepEqual(advice('medium', 60), { kind: 'hold', weight: 90 });
  assert.deepEqual(advice('low', 20), { kind: 'easeOff' });
  assert.deepEqual(advice('medium', -1), { kind: 'holdFinishReps', weight: 90 });
  assert.equal(setTarget(set, exercise, 'technique', context(sessions, ready('medium', 60))), 90);
  assert.equal(adviceText(advice('high', 85)), 'Drž 90 kg, dodělej opakování');
});

test('deload nikdy nezvyšuje', () => {
  const sessions = [
    history('2026-11-23', BENCH, [['T', 100, 5]], { phase: 'strength' }),
    history('2026-11-26', BENCH, [['L', 60, 5]], { phase: 'deload' }),
  ];
  const set = newSet('L', { reps: '8' });
  const c = context(sessions, ready('high', 95));
  assert.equal(setTarget(set, planned(BENCH, [set]), 'deload', c), 90);
  assert.deepEqual(planAdvice(planned(BENCH, [set]), 'deload', c), { kind: 'deload', weight: 90 });
  assert.equal(adviceText({ kind: 'deload', weight: 90 }), 'Deload – lehce 90 kg');
  const capped = newSet('L', { reps: '5', percent1RM: [0.6, 0.6] });
  const manual = context([history('2026-11-20', BENCH, [['T', 80, 5]], { phase: 'strength' })], { manualMaxes: { [BENCH]: 150 } });
  assert.equal(setTarget(capped, planned(BENCH, [capped]), 'deload', manual), 70);
  assert.equal(setTarget(capped, planned(BENCH, [capped]), 'volume', manual), 90);
});

test('výdrž a rozehřátí bez cílové váhy, drop série lehčí než pracovní', () => {
  const hold = newSet('T', { holdSeconds: 30 });
  const name = 'Vis · Vlastní váha';
  const c = context([history('2026-11-23', name, [['T', 10, 5]])]);
  assert.equal(setTarget(hold, planned(name, [hold], 'Záda'), 'volume', c), null);
  assert.deepEqual(planAdvice(planned(name, [hold], 'Záda'), 'volume', c), { kind: 'noLoad' });
  assert.equal(setTarget(newSet('R'), planned(name, [hold], 'Záda'), 'volume', c), null);
  const technique = context([history('2026-11-23', BENCH, [['T', 90, 5]], { phase: 'technique' })]);
  assert.deepEqual(targetWeights(planned(BENCH, [newSet('T', { reps: '5' }), newSet('D')]), 'technique', technique), [90, 65]);
});

test('historie bez fáze', () => {
  const set = newSet('T', { reps: '5', rir: [3, 3] });
  const exercise = planned(BENCH, [set]);
  const c = context([history('2026-11-04', BENCH, [['T', 90, 8]])], ready('high', 90));
  assert.deepEqual(planAdvice(exercise, 'technique', c), { kind: 'lastOnly', weight: 90 });
  assert.equal(setTarget(set, exercise, 'technique', c), 90);
  assert.deepEqual(planAdvice(exercise, null, c), { kind: 'pushUp', weight: 93 });
});

test('které série se počítají do odhadu', () => {
  const oneRm = (name, ...sessions) => estimated1RM(name, context(sessions));
  near(oneRm(DEADLIFT, history('2026-11-05', DEADLIFT, [['R', 150, 3], ['R', 130, 3]])), 165);
  near(oneRm(DEADLIFT, history('2026-10-22', DEADLIFT, [['T', 160, 3], ['R', 140, 8]])), 176);
  assert.equal(oneRm(BENCH, history('2026-11-20', BENCH, [['D', 100, 8], ['T', 60, 15]])), null);
  assert.equal(oneRm(BENCH, history(TODAY, BENCH, [['T', 100, 5]])), null);
  const old = [history('2026-06-16', SQUAT, [['T', 130, 3]]), history('2025-06-01', SQUAT, [['T', 200, 3]])];
  near(oneRm(SQUAT, ...old), 143);
  near(oneRm(SQUAT, ...old, history('2026-11-20', SQUAT, [['T', 100, 3]])), 110);
  near(oneRm(SQUAT, ...old, history('2026-11-02', 'Dřepy · Obouruč · Dosed na bednu', [['T', 140, 8]])), 143);
});

test('ruční maximum má přednost', () => {
  const set = pct([0.65, 0.7]);
  assert.equal(setTarget(set, planned(BENCH, [set]), 'volume', context(benchHistory, { manualMaxes: { [BENCH]: 120 } })), 80);
  const push = pct([0.65, 0.7], { percentOf: OHP });
  assert.equal(setTarget(push, planned(PUSH_PRESS, [push], 'Ramena'), 'volume', context([], { manualMaxes: { [OHP]: 70 } })), 45);
});

test('odhad zná svůj původ', () => {
  assert.deepEqual(estimate(BENCH, TODAY, [history('2026-11-04', BENCH, [['T', 90, 8]])]), { value: 114, date: '2026-11-04', weight: 90, reps: 8 });
});

test('zápis váhy s čárkou, stejně jako v iOS', () => {
  assert.deepEqual([80, 82.5, 82.25, 42.75, 0].map(formatWeight), ['80', '82,5', '82,2', '42,8', '0']);
});

test('bez připravenosti rozhodují splněná opakování', () => {
  const exercise = planned(BENCH, repeat(3, newSet('T', { reps: '5' })));
  const advice = (sets, phase = 'technique') => planAdvice(exercise, phase, context([history('2026-11-23', BENCH, sets, { phase: 'technique' })]));
  assert.deepEqual(advice(repeat(3, ['T', 60, 5])), { kind: 'pushUp', weight: 63 });
  assert.deepEqual(advice([['T', 60, 5], ['T', 60, 5], ['T', 60, 4]]), { kind: 'holdFinishReps', weight: 60 });
  assert.deepEqual(advice(repeat(2, ['T', 60, 5])), { kind: 'holdFinishReps', weight: 60 });
  assert.deepEqual(advice(repeat(3, ['T', 60, 5]), 'strength'), { kind: 'lastOnly', weight: 60 });
});

test('série do vyčerpání a cvik s vlastní vahou zvýšení nenabízejí', () => {
  const amrap = planned(BENCH, [newSet('T', { reps: 'AMRAP' })]);
  assert.deepEqual(planAdvice(amrap, null, context(benchHistory)), { kind: 'lastOnly', weight: 100 });
  const dips = 'Tlaky · Vlastní váha · Bradla';
  const c = context([history('2026-11-20', dips, [['T', 10, 8]])]);
  assert.deepEqual(planAdvice(planned(dips, [newSet('T', { reps: '8' })]), null, c), { kind: 'lastOnly', weight: 10 });
});

test('každá série se měří svým cílem', () => {
  const exercise = planned(BENCH, ['8', '6', '4'].map((reps) => newSet('T', { reps })));
  const advice = (...reps) => planAdvice(exercise, null, context([history('2026-11-20', BENCH, reps.map((count) => ['T', 60, count]))]));
  assert.deepEqual(advice(8, 6, 4), { kind: 'pushUp', weight: 63 });
  assert.deepEqual(advice(8, 5, 4), { kind: 'holdFinishReps', weight: 60 });
});
