import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCollecting, readinessTip, saveReadiness } from '../src/domain/readiness.js';
import { history, repeat } from './support/builders.js';
import { makeState } from './support/state.js';

const TODAY = '2026-12-28';
const NOW = new Date('2026-12-28T07:00:00Z');
const baseline = { hrv: 60, rhr: 55, sleepDuration: 8 * 3600, deepPct: 0.2, steps: 8000, dataPointCount: 20, lastUpdated: '2026-12-27T07:00:00.000Z' };
const stateWith = (over = {}) => makeState(undefined, { healthBaseline: baseline, ...over });
const input = { hrv: 60, restingHR: 55, sleepHours: 8, steps: null, symptoms: [] };
const compute = (over, state = stateWith()) => saveReadiness(state, { ...input, ...over }, { day: TODAY, now: NOW });

test('hodnoty na úrovni normálu', () => {
  // HRV 50 · 35, tep 100 · 25, spánek 80 · 15, zátěž 100 · 15 → 77
  const [score] = compute({}).readiness;
  assert.equal(score.score, 77);
  assert.equal(score.band, 'high');
  assert.equal(score.inputs.hrvDeltaPercent, 0);
  assert.equal(score.inputs.sleepDuration, 28800);
  assert.match(score.tipText, /výborně zotavené/);
});

test('bez HRV se váhy přerozdělí', () => {
  // tep 100 · 40, spánek 80 · 35, zátěž 100 · 25 → 93
  assert.equal(compute({ hrv: null }).readiness[0].score, 93);
});

// jen zátěž 100 · 15 z 90 → 16
test('špatná noc a vysoký tep', () => {
  const [score] = compute({ hrv: 42, restingHR: 65, sleepHours: 4.8 }).readiness;
  assert.equal(score.score, 16);
  assert.equal(score.band, 'low');
  assert.equal(Math.round(score.inputs.hrvDeltaPercent), -30);
  assert.equal(score.inputs.restingHRDelta, 10);
});

test('zátěž posledních tří dnů snižuje skóre', () => {
  const heavy = stateWith({ sessions: [history('2026-12-26', 'X', repeat(50, ['T', 50, 8])), history('2026-12-20', 'X', repeat(50, ['T', 50, 8]))] });
  const [score] = compute({}, heavy).readiness;
  assert.equal(score.inputs.workloadSeries, 50);
  assert.equal(score.score, 70);
});

test('normál se klouzavě posouvá a oprava téhož dne ho neposune dvakrát', () => {
  const first = compute({ hrv: 70 });
  assert.equal(Math.round(first.healthBaseline.hrv * 10) / 10, 61);
  assert.equal(first.healthBaseline.dataPointCount, 21);
  const second = compute({ hrv: 50 }, first);
  assert.equal(Math.round(second.healthBaseline.hrv * 10) / 10, 59);
  assert.equal(second.healthBaseline.dataPointCount, 21);
  assert.equal(second.readiness.length, 1);
  assert.equal(second.readiness[0].id, first.readiness[0].id);
});

test('prvních sedm dní se sbírá normál', () => {
  const [score] = compute({}, stateWith({ healthBaseline: null })).readiness;
  assert.equal(isCollecting(score), true);
  assert.equal(score.band, 'medium');
  const enough = compute({}, stateWith({ healthBaseline: { ...baseline, dataPointCount: 6 } })).readiness[0];
  assert.equal(isCollecting(enough), false);
});

test('tipy podle příznaků a kroků', () => {
  const tip = (over) => readinessTip({ band: 'medium', symptoms: [], steps: null, stepsBaseline: null, ...over });
  assert.match(tip({ symptoms: ['Únava', 'Bolest zad'] }), /únava, bolest zad – zvažte vynechání mrtvého tahu/);
  assert.match(tip({ symptoms: ['Únava'] }), /i při dobrém HRV/);
  assert.match(tip({ steps: 16000, stepsBaseline: 8000 }), /Možná volnější trénink/);
  assert.match(tip({ steps: 16000, stepsBaseline: 8000, band: 'high' }), /jdi na to/);
  assert.match(tip({ band: 'low' }), /Tělo potřebuje pauzu/);
});
