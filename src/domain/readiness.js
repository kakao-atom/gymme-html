// Zdroj: Gymme/Services/ReadinessService.swift, Gymme/Models/ReadinessModels.swift
// Místo Apple Zdraví zadává hodnoty uživatel ručně.
import { addDays } from '../core/dates.js';
import { newId } from '../core/ids.js';
import { isHold, workingSets } from './workout.js';

export const MIN_BASELINE_DAYS = 7;
export const SYMPTOMS = ['Únava', 'Bolest zad', 'Bolest těla', 'Bolest hlavy', 'Svalové křeče'];
export const BANDS = {
  high: { name: 'Výborné', color: '#c8f542' }, medium: { name: 'Střední', color: '#f59e0b' }, low: { name: 'Nízké', color: '#ef4444' },
};
const SECONDS_PER_HOUR = 3600;
const SMOOTHING = 0.1;
const WORKLOAD_DAYS = 3;
const WORKLOAD_FREE_SETS = 30;
const MANY_STEPS_RATIO = 1.5;
const BASELINE_KEYS = ['hrv', 'rhr', 'sleepDuration', 'steps'];
const EMPTY_BASELINE = { hrv: null, rhr: null, sleepDuration: null, deepPct: null, steps: null, dataPointCount: 0, lastUpdated: null };

/** Skóre pod nulou = teprve se sbírá osobní normál. */
export const isCollecting = (readiness) => readiness.score < 0;

const clamp = (value) => Math.min(100, Math.max(0, value));

function partialScores({ hrv, rhr, sleepDuration, steps }, baseline, workload) {
  const tooManySteps = steps && baseline.steps > 0 ? Math.max(0, steps / baseline.steps - MANY_STEPS_RATIO) * 20 : 0;
  return {
    // 70 % normálu → 0 bodů, 130 % → 100
    hrv: hrv && baseline.hrv > 0 ? clamp(((hrv / baseline.hrv - 0.7) / 0.6) * 100) : null,
    // o 10 tepů víc než normál → 0
    rhr: rhr && baseline.rhr > 0 ? clamp((1 - (rhr - baseline.rhr) / 10) * 100) : null,
    // 60 % normálu → 0, 110 % → 100
    sleep: sleepDuration ? clamp(((sleepDuration / (baseline.sleepDuration ?? 7.5 * SECONDS_PER_HOUR) - 0.6) / 0.5) * 100) : null,
    workload: Math.max(0, 100 - Math.max(0, workload - WORKLOAD_FREE_SETS) * 2 - tooManySteps),
  };
}

function weightedScore(scores) {
  const weights = scores.hrv === null ? { rhr: 40, sleep: 35, workload: 25 } : { hrv: 35, rhr: 25, sleep: 15, workload: 15 };
  const used = Object.entries(weights).filter(([key]) => scores[key] !== null);
  const total = used.reduce((sum, [, weight]) => sum + weight, 0);
  return Math.trunc(used.reduce((sum, [key, weight]) => sum + scores[key] * weight, 0) / total);
}

const bandOf = (score) => (score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low');

export function readinessTip({ band, symptoms, steps, stepsBaseline }) {
  if (symptoms.length) {
    const text = symptoms.slice(0, 2).join(', ').toLowerCase();
    return symptoms.includes('Bolest zad')
      ? `Zaznamenal/a jsi ${text} – zvažte vynechání mrtvého tahu nebo dřepu.`
      : `Zaznamenal/a jsi ${text} – i při dobrém HRV může tělo potřebovat lehčí den.`;
  }
  if (steps && stepsBaseline > 0 && steps / stepsBaseline > MANY_STEPS_RATIO) {
    return band === 'high'
      ? 'Dnes jsi hodně chodil/a – přičti to k zátěži. Tělo to ale zvládne, jdi na to!'
      : 'Dnes jsi hodně chodil/a – přičti to k celkové zátěži. Možná volnější trénink.';
  }
  return {
    high: 'Tělo je výborně zotavené – dnes jdi naplno. Zkus o 5–10 % vyšší váhu nebo objem.',
    medium: 'Standardní trénink – drž plánovaný objem a vynech PR pokusy.',
    low: 'Tělo potřebuje pauzu – zvažte sick day nebo jen lehkou chůzi.',
  }[band];
}

/** Klouzavý normál (zhruba 30 dní). */
function updateBaseline(baseline, values, now) {
  const smooth = (key) => {
    if (values[key] == null) return baseline[key];
    return baseline[key] == null ? values[key] : baseline[key] * (1 - SMOOTHING) + values[key] * SMOOTHING;
  };
  return {
    ...baseline, ...Object.fromEntries(BASELINE_KEYS.map((key) => [key, smooth(key)])),
    dataPointCount: baseline.dataPointCount + 1, lastUpdated: now.toISOString(),
  };
}

const recentWorkload = (sessions, day) => sessions
  .filter((session) => session.date > addDays(day, -WORKLOAD_DAYS) && session.date <= day)
  .flatMap((session) => session.entries).flatMap(workingSets).filter((set) => !isHold(set)).length;

const percentDelta = (value, base) => (value != null && base > 0 ? ((value - base) / base) * 100 : null);

/**
 * Spočte a uloží připravenost dne. Oprava téhož dne vychází z normálu před prvním uložením
 * (`healthBaseline.before`), aby se hodnoty nezapočetly dvakrát.
 */
export function saveReadiness(state, { hrv, restingHR, sleepHours, steps, symptoms }, { day, now }) {
  const values = { hrv, rhr: restingHR, sleepDuration: sleepHours ? sleepHours * SECONDS_PER_HOUR : null, steps };
  const { before, day: baselineDay, ...current } = state.healthBaseline ?? EMPTY_BASELINE;
  const baseline = baselineDay === day && before ? before : current;
  const updated = updateBaseline(baseline, values, now);
  const workload = recentWorkload(state.sessions, day);
  const hasEnoughData = updated.dataPointCount >= MIN_BASELINE_DAYS;
  const score = hasEnoughData ? weightedScore(partialScores(values, baseline, workload)) : -1;
  const band = hasEnoughData ? bandOf(score) : 'medium';
  const existing = state.readiness.find((item) => item.date === day);
  const readiness = {
    id: existing?.id ?? newId(), date: day, score, band,
    inputs: {
      hrvValue: hrv, hrvDeltaPercent: percentDelta(hrv, baseline.hrv), restingHR,
      restingHRDelta: restingHR != null && baseline.rhr != null ? restingHR - baseline.rhr : null,
      sleepDuration: values.sleepDuration, sleepDeepPercent: null, vo2max: null, spo2: null, wristTempDelta: null,
      stepCount: steps, stepDeltaPercent: percentDelta(steps, baseline.steps), workloadSeries: workload,
      cyclePhase: null, cycleDayEstimate: null, activeSymptoms: symptoms, hasWatchData: false,
    },
    tipText: readinessTip({ band, symptoms, steps, stepsBaseline: baseline.steps }), createdAt: now.toISOString(),
  };
  return {
    ...state, healthBaseline: { ...updated, before: baseline, day },
    readiness: existing ? state.readiness.map((item) => (item === existing ? readiness : item)) : [...state.readiness, readiness],
  };
}
