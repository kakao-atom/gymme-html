// Cílové váhy zadané předem: { [personId]: { [cvik]: { [fáze]: { weights: [kg po sériích], setOn: den } } } }.
// Jsou to návrhy, ne odcvičené série. Vlastníkovi se předvyplní, ostatní je vidí jen jako doporučení.
import { lastPerformance } from './load-advisor.js';

const find = (targets, exerciseName, phase) => targets?.[exerciseName]?.[phase] ?? null;

/** Cíl platí, dokud člověk cvik ve stejné fázi neodcvičí. Pak rozhoduje skutečný výkon. */
export function activeTarget(exerciseName, phase, { date, sessions, weightTargets }) {
  const target = find(weightTargets, exerciseName, phase);
  if (!target) return null;
  const done = lastPerformance(exerciseName, date, sessions, (entry) => entry.phase === phase);
  return done && done.date >= target.setOn ? null : target;
}

/** Poslední váha platí i pro další série. */
export const targetForSet = (target, index) => target.weights[index] ?? target.weights.at(-1);

/** Váha někoho jiného k orientaci, jen dokud člověk nemá u cviku vlastní výkon. */
export function weightTip(exerciseName, phase, { date, sessions, weightTips = [] }) {
  if (lastPerformance(exerciseName, date, sessions)) return null;
  const target = weightTips.map((targets) => find(targets, exerciseName, phase)).find(Boolean);
  return target ? targetForSet(target, 0) : null;
}
