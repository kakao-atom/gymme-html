// Zdroj: Gymme/Services/FourWeekProgram.swift (program, specs, ensureCatalog, stretchingDay)
import { newId } from '../core/ids.js';
import { comboFor, comboMuscle, comboName, resolveSpec, specName } from '../domain/catalog.js';
import { applySetPlan, newExercise, newSet, normalizeDays } from '../domain/plan.js';
import { PROGRAM_EXERCISES } from './program-exercises.js';
import { PROGRAM_ROWS } from './program-rows.js';

/** Pondělí týdne 1. */
export const PROGRAM_ANCHOR = '2026-11-23';
/** Hlavní cviky, jejichž maxima jdou zadat v Nastavení. */
export const MAIN_LIFTS = ['bench', 'backSquat', 'deadlift', 'ohp'];

const STRETCHING_WEEKDAY = 2;
const STRETCHING_SECONDS = 20 * 60;
const STRETCHING_NOTE = 'Obecně podle potřeby – partie, které jsou ztuhlé (kyčle, hrudník, ramena, zadní stehna)';

const WEEK_FOCUS = [
  'Bench + mrtvý tah = technika · dřep + tlak nad hlavu = síla',
  'Bench + mrtvý tah = objem · dřep + tlak nad hlavu = deload',
  'Bench + mrtvý tah = síla · dřep + tlak nad hlavu = technika',
  'Bench + mrtvý tah = deload · dřep + tlak nad hlavu = objem',
];
const BENCH_DEADLIFT = ['technique', 'volume', 'strength', 'deload'];
const SQUAT_PRESS = ['strength', 'deload', 'technique', 'volume'];
const DAYS = [
  { weekday: 0, name: 'Po – hrudník', focusTitle: 'Síla tlaku a tvar hrudníku', primaryMuscle: 'Prsa', secondaryMuscle: 'Ramena', phases: BENCH_DEADLIFT },
  { weekday: 1, name: 'Út – nohy', focusTitle: 'Síla dřepu a mobilita kyčlí', primaryMuscle: 'Nohy', secondaryMuscle: 'Zadní stehna', phases: SQUAT_PRESS },
  { weekday: 3, name: 'Čt – ramena', focusTitle: 'Síla nad hlavou a hrudník v protažení', primaryMuscle: 'Ramena', secondaryMuscle: 'Prsa', phases: SQUAT_PRESS },
  { weekday: 4, name: 'Pá – záda', focusTitle: 'Síla tahu, šířka a hloubka zad', primaryMuscle: 'Záda', secondaryMuscle: 'Nohy', phases: BENCH_DEADLIFT },
];

function specFor(key) {
  const [category, subgroup, modifiers, muscleGroup] = PROGRAM_EXERCISES[key];
  return { category, subgroup, modifiers, muscleGroup };
}

/** Založí chybějící položky katalogu, stávající (i vlastní) znovu použije. */
export const ensureProgramCatalog = (catalog) => (
  Object.keys(PROGRAM_EXERCISES).sort().reduce((current, key) => resolveSpec(current, specFor(key)).catalog, catalog));

export function programExerciseName(key, catalog) {
  const combo = comboFor(catalog, specFor(key));
  return combo ? comboName(catalog, combo) : specName(specFor(key));
}

function plannedExercise(key, catalog, sets, over) {
  const combo = comboFor(catalog, specFor(key));
  const muscleGroup = combo ? comboMuscle(catalog, combo) : specFor(key).muscleGroup ?? '';
  return applySetPlan(newExercise({ name: programExerciseName(key, catalog), muscleGroup, combo, ...over }), sets);
}

function buildSets(rows, catalog) {
  return rows.flatMap(([count, type, reps = null, { percentOf, techniques = [], ...goals } = {}]) => (
    Array.from({ length: count }, () => newSet(type, {
      reps, ...goals, techniques, percentOf: percentOf ? programExerciseName(percentOf, catalog) : null }))));
}

function buildRow(row, catalog) {
  const supersetID = row.length > 1 ? newId() : null;
  return row.map(({ ex, sets, rest, ...over }) => (
    plannedExercise(ex, catalog, buildSets(sets, catalog), { ...over, defaultRestSeconds: rest, supersetID })));
}

export function stretchingDay(catalog) {
  const stretch = plannedExercise('stretch', catalog, [newSet('L', { holdSeconds: STRETCHING_SECONDS })], {
    note: STRETCHING_NOTE, defaultRestSeconds: 0 });
  return {
    weekday: STRETCHING_WEEKDAY, name: 'St – stretching', primaryMuscle: 'Celé tělo', secondaryMuscle: '', isRest: false,
    focusTitle: 'Protažení podle potřeby', phase: null, exercises: [stretch],
  };
}

/** Čtyřtýdenní program Síla / Technika / Objem / Deload. */
export function createProgram(catalog) {
  const weeks = PROGRAM_ROWS.map((rows, index) => ({
    id: newId(), label: `Týden ${index + 1}`, focus: WEEK_FOCUS[index],
    days: normalizeDays([
      ...DAYS.map(({ phases, ...day }) => ({
        ...day, isRest: false, phase: phases[index], exercises: rows[day.weekday].flatMap((row) => buildRow(row, catalog)) })),
      stretchingDay(catalog),
    ]),
  }));
  return { anchorMonday: PROGRAM_ANCHOR, weeks };
}
