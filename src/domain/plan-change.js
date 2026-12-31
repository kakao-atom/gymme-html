// Změny plánu: výměna, přidání a odebrání cviku podle místa v plánu a kontrola výsledku.
// Používá je appka (plan-updates.js) i nástroj tools/plan.mjs. Na webu navíc, iOS verze tohle nemá.
import { validateState } from '../core/validate.js';
import * as catalogTools from './catalog.js';
import * as planTools from './plan.js';
import * as programTools from './program-edit.js';
import { PHASES, ROLES } from './training.js';

const { applySetPlan, newExercise } = planTools;
const SET_TYPES = new Set(['R', 'T', 'L', 'D']);

/** Všechny cviky plánu i s místem. Týdny a dny se počítají od 1, pondělí = 1. */
const placed = (program) => program.weeks.flatMap((week, index) => week.days.flatMap((day) => (
  day.exercises.map((exercise) => ({ exercise, day, week: index + 1, weekday: day.weekday + 1 })))));

/**
 * Změní cviky podle místa: where = { name, week, weekday, phase }, co chybí, na tom nezáleží.
 * change(cvik) vrátí upravený cvik, pole cviků (přidání), nebo [] (odebrání).
 */
export function changePlan(state, where, change) {
  let count = 0;
  const fits = (value, wanted) => wanted === undefined || value === wanted;
  const weeks = state.program.weeks.map((week, index) => ({ ...week, days: week.days.map((day) => {
    if (!fits(index + 1, where.week) || !fits(day.weekday + 1, where.weekday) || !fits(day.phase, where.phase)) return day;
    return { ...day, exercises: day.exercises.flatMap((exercise) => {
      if (!fits(exercise.name, where.name)) return [exercise];
      count += 1;
      return change(exercise);
    }) };
  }) }));
  if (!count) throw new Error(`V plánu není nic, co by odpovídalo: ${JSON.stringify(where)}`);
  return { ...state, program: { ...state.program, weeks } };
}

/** Cvik podle částí názvu, v katalogu i knihovně se případně založí. replace() ponechá série, create() dá výchozí. */
export function planNew(state, spec) {
  const { catalog, combo } = catalogTools.resolveSpec(state.catalog, spec);
  const result = catalogTools.libraryExercise({ ...state, catalog }, combo);
  const fields = { name: result.exercise.name, muscleGroup: result.exercise.muscleGroup, combo };
  return {
    state: result.state, name: fields.name,
    replace: (exercise) => ({ ...exercise, ...fields }),
    create: (setPlan, over = {}) => (
      setPlan ? applySetPlan(newExercise({ ...fields, ...over }), setPlan) : { ...programTools.plannedFromPick(fields), ...over }),
  };
}

const hasRepeatedId = (day) => {
  const ids = day.exercises.flatMap((exercise) => [exercise.id, ...(exercise.setPlan ?? []).map((set) => set.id)]);
  return new Set(ids).size !== ids.length;
};

/** Chyby plánu, které validateState nehlídá. */
export function checkPlan(state) {
  const items = placed(state.program);
  const library = new Set(state.exercises.map((exercise) => exercise.name));
  const planned = new Set(items.map(({ exercise }) => exercise.name));
  // cvik ze svého zařazení v katalogu dostane název; bez zařazení musí být v knihovně
  const isKnown = ({ name, combo }) => (combo ? catalogTools.comboName(state.catalog, combo) === name : library.has(name));
  const problems = items.flatMap(({ exercise, week, weekday }) => {
    const where = `týden ${week}, den ${weekday}, ${exercise.name}`;
    return [
      ...(isKnown(exercise) ? [] : [`${where}: název neodpovídá katalogu ani knihovně`]),
      ...(exercise.role === null || ROLES[exercise.role] ? [] : [`${where}: neznámá role ${exercise.role}`]),
      ...(exercise.setPlan ?? []).flatMap((set) => [
        ...(SET_TYPES.has(set.type) ? [] : [`${where}: neznámý typ série ${set.type}`]),
        ...(set.reps === null || typeof set.reps === 'string' ? [] : [`${where}: opakování musí být text, třeba "8-10"`]),
        ...(set.restSeconds === null || set.restSeconds >= 0 ? [] : [`${where}: neplatná pauza`])])];
  });
  const days = state.program.weeks.flatMap((week) => week.days);
  return [
    ...validateState(state), ...problems,
    ...days.filter(hasRepeatedId).map((day) => `plán: ${day.name} má dvakrát stejné ID cviku nebo série`),
    ...days.filter((day) => day.phase !== null && !PHASES[day.phase]).map((day) => `plán: neznámá fáze ${day.phase}`),
    ...Object.values(state.weightTargets ?? {}).flatMap((targets) => Object.keys(targets))
      .filter((name) => !planned.has(name) && !library.has(name)).map((name) => `cílová váha: ${name} není v plánu ani v knihovně`)];
}
