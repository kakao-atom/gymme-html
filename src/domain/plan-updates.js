// Změny společného plánu dodané s novou verzí appky (src/seed/plan-updates.js). Každá se použije jednou,
// pak si ji stav pamatuje ve `flags`. Na webu navíc, iOS verze tohle nemá.
import { PLAN_UPDATES } from '../seed/plan-updates.js';
import { deviceOf, FIRST_PERSON_ID } from './people.js';
import { applySetPlan, newSet } from './plan.js';
import { changePlan, checkPlan, planNew } from './plan-change.js';

const flagOf = ({ id }) => `planUpdate:${id}`;
export const pendingUpdates = (state, updates = PLAN_UPDATES) => updates.filter((update) => !state.flags[flagOf(update)]);

/** Plán je společný, mění ho proto jen zařízení vlastníka s připojenou tabulkou. */
export const canUpdatePlan = (state, updates = PLAN_UPDATES) => (
  state.settings.sync.enabled && deviceOf(state).personId === FIRST_PERSON_ID && pendingUpdates(state, updates).length > 0);

const hasPlace = (state, { week, day, name }) => Boolean(
  state.program.weeks[week - 1]?.days.find((item) => item.weekday === day - 1)?.exercises.some((exercise) => exercise.name === name));
const buildSets = (rows) => rows.flatMap(([count, type, over]) => Array.from({ length: count }, () => newSet(type, over)));
const specOfStep = ([category, subgroup = null, modifiers = [], muscleGroup = '']) => ({ category, subgroup, modifiers, muscleGroup });

function applyStep(state, step) {
  const where = { week: step.week, weekday: step.day, name: step.name };
  if (step.remove) return changePlan(state, where, () => []);
  const over = step.over ?? {};
  const withSets = (exercise) => (step.sets ? applySetPlan(exercise, buildSets(step.sets)) : exercise);
  if (!step.to && !step.add) return changePlan(state, where, (exercise) => withSets({ ...exercise, ...over }));
  const target = planNew(state, specOfStep(step.to ?? step.add));
  if (step.add) {
    const added = target.create(buildSets(step.sets), over);
    return changePlan(target.state, where, (exercise) => (step.before ? [added, exercise] : [exercise, added]));
  }
  return changePlan(target.state, where, (exercise) => withSets({ ...target.replace(exercise), ...over }));
}

/** Provede čekající změny. Krok, jehož cvik už v plánu není (někdo ho mezitím vyměnil), se vynechá. */
export function applyPlanUpdates(state, updates = PLAN_UPDATES) {
  const pending = pendingUpdates(state, updates);
  const skipped = [];
  const changed = pending.flatMap((update) => update.steps).reduce((current, step) => {
    if (hasPlace(current, step)) return applyStep(current, step);
    skipped.push(step);
    return current;
  }, state);
  const next = { ...changed, flags: { ...changed.flags, ...Object.fromEntries(pending.map((update) => [flagOf(update), true])) } };
  const problems = checkPlan(next);
  if (problems.length) throw new Error(`Plán po změně není v pořádku: ${problems.slice(0, 3).join('; ')}`);
  return { state: next, titles: pending.map((update) => update.title), skipped };
}
