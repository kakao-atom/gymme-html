import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergePhone } from '../tools/ios-export/upload.mjs';
import { connectStates, mergeStates } from '../src/core/merge.js';
import { validateState } from '../src/core/validate.js';
import { cardFromPlan, completeRow, exerciseHint, rowPlaceholders } from '../src/domain/active-workout.js';
import { renameReferences } from '../src/domain/catalog.js';
import { planningContext } from '../src/domain/context.js';
import { nextLoad, roundLoad } from '../src/domain/load-grid.js';
import { adviceText } from '../src/domain/load-advisor.js';
import { changeAs, personView } from '../src/domain/people.js';
import { applySetPlan, newExercise, newSet } from '../src/domain/plan.js';
import { estimated1RM, planAdvice, targetWeights } from '../src/domain/weight-planner.js';
import { history, repeat } from './support/builders.js';
import { makeState } from './support/state.js';

const ROW = 'Přítahy · Kladky · V sedě';
const DEADLIFT = 'Mrtvé tahy · Obouruč';
const SET_ON = '2026-12-28';
const PEOPLE = ['P1', 'P2'].map((id, index) => ({ id, name: id, color: index + 1, isArchived: false }));
const TARGETS = { P1: { [ROW]: { strength: { weights: [75], setOn: SET_ON }, volume: { weights: [65, 65, 60], setOn: SET_ON } } } };
const makeTargets = (over = {}) => makeState(undefined, { people: PEOPLE, weightTargets: TARGETS, ...over });
const planned = (name, sets) => applySetPlan(newExercise({ name, muscleGroup: 'Záda' }), sets);
const exercise = planned(ROW, repeat(4, newSet('T', { reps: '8' })));
const contextOf = (state, personId, day = '2027-01-08') => planningContext(personView(state, personId), day, SET_ON);
const of = (personId, session) => ({ ...session, personId });
const hintOf = (state, personId, phase = 'strength') => exerciseHint({ name: ROW, planned: exercise, phase, context: contextOf(state, personId) });

test('vlastní cílová váha se předvyplní, poslední hodnota platí i pro další série', () => {
  const context = contextOf(makeTargets(), 'P1');
  assert.deepEqual(targetWeights(exercise, 'volume', context), [65, 65, 60, 60]);
  assert.deepEqual(planAdvice(exercise, 'strength', context), { kind: 'target', weight: 75 });
  assert.equal(adviceText({ kind: 'target', weight: 75 }), 'Cíl 75 kg');
  assert.deepEqual(targetWeights(exercise, 'technique', context), [null, null, null, null]);
});

test('cílová váha má přednost před procenty i deloadem, drop série je o čtvrtinu lehčí', () => {
  const state = makeTargets({ weightTargets: { P1: { [DEADLIFT]: { deload: { weights: [100], setOn: SET_ON } } } },
    sessions: [history('2026-11-06', DEADLIFT, [['T', 150, 3]])] });
  const lift = planned(DEADLIFT, [newSet('R'), newSet('L', { reps: '3', percent1RM: [0.6, 0.6] }), newSet('D')]);
  assert.deepEqual(targetWeights(lift, 'deload', contextOf(state, 'P1')), [100, 75]);
});

test('po odcvičení ve stejné fázi cílová váha končí a platí skutečný výkon', () => {
  const done = (date, phase) => makeTargets({ sessions: [of('P1', history(date, ROW, repeat(4, ['T', 70, 8]), { phase }))] });
  assert.equal(targetWeights(exercise, 'strength', contextOf(done('2027-01-07', 'strength'), 'P1'))[0], 75);
  assert.deepEqual(planAdvice(exercise, 'strength', contextOf(done('2027-01-07', 'strength'), 'P1')), { kind: 'pushUp', weight: 75 });
  assert.equal(planAdvice(exercise, 'strength', contextOf(done('2027-01-07', 'volume'), 'P1')).kind, 'target');
  assert.equal(planAdvice(exercise, 'strength', contextOf(done('2026-12-10', 'strength'), 'P1')).kind, 'target');
});

test('ostatní vidí váhu jen jako doporučení a nic se jim nepředvyplní', () => {
  const hint = hintOf(makeTargets(), 'P2');
  assert.equal(hint.tipText, 'Doporučení: 75 kg');
  assert.deepEqual(hint.targetWeights, [null, null, null, null]);
  assert.equal(hint.placeholderWeight, null);
  const card = cardFromPlan(exercise, { phase: 'strength', hint });
  assert.equal(card.sets[0].targetWeight, null);
  assert.equal(rowPlaceholders(card, card.sets[0]).weight, '0');
  assert.equal(completeRow(card, card.sets[0].id, new Date()), null);
  assert.equal(hintOf(makeTargets(), 'P1').tipText, null);
  assert.equal(hintOf(makeTargets(), 'P2', 'technique').tipText, null);
});

test('doporučení zmizí, jakmile má člověk u cviku vlastní výkon', () => {
  const state = makeTargets({ sessions: [of('P2', history('2027-01-01', ROW, [['T', 30, 10]]))] });
  assert.equal(hintOf(state, 'P2').tipText, null);
});

test('změna dat jednoho člověka cílové váhy nezmění a nepřidá do stavu nic navíc', () => {
  const state = makeTargets();
  assert.deepEqual(changeAs(state, 'P2', (view) => ({ ...view, bodyStats: [] })), state);
  const plain = makeState(undefined, { people: PEOPLE });
  assert.deepEqual(changeAs(plain, 'P1', (view) => ({ ...view })), plain);
});

test('kontrola dat odmítne nesmyslnou váhu a neznámého člověka', () => {
  const errors = (weightTargets) => validateState(makeState(undefined, { weightTargets }));
  assert.deepEqual(validateState(makeTargets()), []);
  assert.equal(errors({ P1: { [ROW]: { strength: { weights: [-5], setOn: SET_ON } } } }).length, 1);
  assert.equal(errors({ P1: { [ROW]: { strength: { weights: [], setOn: SET_ON } } } }).length, 1);
  assert.equal(errors({ P1: { [ROW]: { strength: { weights: [5], setOn: 'x' } } } }).length, 1);
  assert.equal(errors({ P9: {} }).length, 1);
  assert.equal(errors([]).length, 1);
});

test('cílové váhy přežijí sloučení, připojení, přejmenování i nahrání z telefonu', () => {
  const [plain, full] = [makeState(undefined, { people: PEOPLE }), makeTargets()];
  assert.deepEqual(mergeStates(plain, plain, full).weightTargets, TARGETS);
  assert.deepEqual(mergeStates(plain, full, plain).weightTargets, TARGETS);
  assert.deepEqual(connectStates(plain, full).weightTargets, TARGETS);
  assert.equal('weightTargets' in mergeStates(plain, plain, plain), false);
  assert.deepEqual(mergePhone(plain, full).weightTargets, TARGETS);
  assert.deepEqual(Object.keys(renameReferences(full, { [ROW]: 'Nový' }).weightTargets.P1), ['Nový']);
});

test('lehký trénink nesráží odhad maxima ani návrh pro těžký den', () => {
  const sessions = [history('2026-10-23', DEADLIFT, [['T', 160, 3]]), history('2026-12-18', DEADLIFT, [['L', 105, 5]], { phase: 'deload' })];
  const context = contextOf(makeState(undefined, { sessions }), 'P1');
  assert.equal(Math.round(estimated1RM(DEADLIFT, context)), 176);
  assert.deepEqual(planAdvice(planned(DEADLIFT, [newSet('T', { reps: '3' })]), 'strength', context), { kind: 'lastOnly', weight: 160 });
  const onlyLight = contextOf(makeState(undefined, { sessions: sessions.slice(1) }), 'P1');
  assert.equal(estimated1RM(DEADLIFT, onlyLight).toFixed(1), '122.5');
});

const SKULL = 'Triceps · Obouruč · Skullcrusher';
const LUNGE = 'Výpady · Jednoruč · Dozadu';
const plain = (sessions) => contextOf(makeState(undefined, { sessions }), 'P1');

test('deload těžší než starší trénink se z návrhu nevynechá', () => {
  const context = plain([history('2026-11-06', ROW, [['T', 35, 15]]), history('2026-12-18', ROW, [['L', 80, 15]], { phase: 'deload' })]);
  assert.equal(targetWeights(planned(ROW, [newSet('T', { reps: '12' })]), 'volume', context)[0], 80);
  assert.equal(targetWeights(planned(ROW, [newSet('L', { reps: '12' })]), 'deload', context)[0], 70);
});

test('přidává se, jen když všechny série drží nejvyšší váhu', () => {
  const advice = (...weights) => planAdvice(planned(ROW, repeat(3, newSet('T', { reps: '10' }))), 'volume',
    plain([history('2026-12-20', ROW, weights.map((weight) => ['T', weight, 10]), { phase: 'volume' })]));
  assert.equal(advice(60, 60, 60).kind, 'pushUp');
  assert.deepEqual(advice(60, 60, 50), { kind: 'holdFinishReps', weight: 60 });
  assert.deepEqual(advice(50, 60, 60), { kind: 'holdFinishReps', weight: 60 });
});

test('drop série je lehčí než pracovní i bez zadaného cíle', () => {
  const context = plain([history('2026-12-20', ROW, [['T', 60, 10], ['D', 60, 10]], { phase: 'volume' })]);
  const drop = planned(ROW, [newSet('T', { reps: '10' }), newSet('D')]);
  assert.deepEqual(targetWeights(drop, 'volume', context), [65, 47.5]);
  assert.deepEqual(targetWeights(drop, 'volume', plain([])), [null, null]);
});

test('váhy jdou naložit na EZ osu i na dvě jednoručky', () => {
  assert.deepEqual([nextLoad(43, SKULL), roundLoad(45, SKULL)], [46, 43]);
  assert.deepEqual([nextLoad(60, LUNGE), roundLoad(52.5, LUNGE)], [65, 50]);
  assert.equal(nextLoad(70, 'Tlaky · Jednoruč · Šikmá lavice'), 75);
});
