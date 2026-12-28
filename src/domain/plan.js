// Zdroj: Gymme/Models/PlanModels.swift, Gymme/Views/WorkoutTab/PlanDayHeader.swift (titulek, čip, sekce)
import { weekdayIndex } from '../core/dates.js';
import { newId } from '../core/ids.js';
import { formatWeight } from './format.js';
import { weekIndex } from './plan-calendar.js';
import { holdLabel, REST_SECONDS } from './rest.js';
import { formatPercent, formatRange, PHASES, ROLES } from './training.js';

export const MAX_WEEKS = 8;
export const WEEKDAYS = ['Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota', 'Neděle'];
const LEG_MUSCLES = new Set(['Nohy', 'Zadní stehna', 'Přední stehna', 'Hýždě', 'Lýtka']);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// --- Série a cvik v plánu ---

export const newSet = (type, over = {}) => ({
  id: newId(), type, reps: null, weight: null, restSeconds: null, rir: null, percent1RM: null, percentOf: null,
  holdSeconds: null, techniques: [], ...over,
});

export const newExercise = (over) => ({
  id: newId(), name: '', muscleGroup: '', sets: null, reps: null, note: '', setPlan: null, combo: null,
  defaultRestSeconds: null, role: null, supersetID: null, perSide: false, ...over,
});

export const isBodyweight = (exercise) => exercise.name.includes('Vlastní váha');
/** „noha“ u nohou, jinak „ruka“ */
export const sideLabel = (muscleGroup) => (LEG_MUSCLES.has(muscleGroup) ? 'noha' : 'ruka');
export const restAfter = (exercise, set) => set.restSeconds ?? exercise.defaultRestSeconds ?? REST_SECONDS;

/** Číslo na začátku textu: „8-10“ → 8, „AMRAP“ → null */
export function leadingNumber(text) {
  const match = /^\d+/.exec(text ?? '');
  return match ? Number(match[0]) : null;
}

export function minReps({ reps }) {
  const first = (reps ?? '').split(/[-–]/).find((part) => part !== '')?.trim() ?? '';
  return /^\d+$/.test(first) ? Number(first) : null;
}

/** Série k odcvičení; starší plán bez rozpisu se převede na těžké série. */
export function resolvedSetPlan(exercise) {
  if (exercise.setPlan?.length) return exercise.setPlan;
  const targets = (exercise.reps ?? '').split('/').map((part) => part.trim()).filter(Boolean);
  return Array.from({ length: Math.max(1, exercise.sets ?? 1) }, (_, index) => (
    newSet('T', { id: `${exercise.id}-${index}`, reps: targets[index] ?? targets.at(-1) ?? null })));
}

export const workingPlan = (exercise) => resolvedSetPlan(exercise).filter((set) => set.type !== 'R');
export const workingRepsTargets = (exercise) => workingPlan(exercise).map((set) => set.reps);

/** Uloží série a dopočítá z nich souhrnné `sets` a `reps`. */
export function applySetPlan(exercise, setPlan) {
  const targets = setPlan.filter((set) => set.type !== 'R').map((set) => set.reps ?? 'selh.');
  const reps = new Set(targets).size <= 1 ? (targets[0] ?? null) : targets.join(' / ');
  return { ...exercise, setPlan, sets: targets.length, reps };
}

export function uniqueTechniques(exercise) {
  const all = resolvedSetPlan(exercise).flatMap((set) => set.techniques);
  return all.filter((technique, index) => all.findIndex((other) => same(other, technique)) === index);
}

const SUMMARY_KEYS = ['type', 'reps', 'weight', 'rir', 'percent1RM', 'holdSeconds'];
const summarizesAlike = (a, b) => SUMMARY_KEYS.every((key) => same(a[key], b[key]));

function setText(exercise, set) {
  const side = exercise.perSide ? `/${sideLabel(exercise.muscleGroup)}` : '';
  return [
    set.type,
    set.reps != null ? ` ${set.reps}${side}` : '',
    set.holdSeconds != null ? ` ${holdLabel(set.holdSeconds)}` : '',
    set.weight != null ? ` × ${formatWeight(set.weight)} kg` : '',
    set.rir ? ` @R${formatRange(set.rir)}` : '',
    set.percent1RM ? ` ${formatPercent(set.percent1RM)}` : '',
  ].join('');
}

function legacySummary({ sets, reps }) {
  if (sets != null) return reps ? `${sets} × ${reps}` : `${sets} sérií`;
  return reps ? `× ${reps}` : '';
}

/** „3× R · 4× T 5 @R3“; starší plán „3 × 8-10“ */
export function summary(exercise) {
  if (!exercise.setPlan?.length) return legacySummary(exercise);
  const groups = exercise.setPlan.reduce((all, set) => {
    const last = all.at(-1);
    if (last && summarizesAlike(last.set, set)) return [...all.slice(0, -1), { set: last.set, count: last.count + 1 }];
    return [...all, { set, count: 1 }];
  }, []);
  return groups.map(({ set, count }) => `${count > 1 ? `${count}× ` : ''}${setText(exercise, set)}`).join(' · ');
}

// --- Supersérie ---

/** Spojí cvik s následujícím do supersérie (první bez pauzy), nebo ji rozpojí. */
export function linkSuperset(exercises, index, linked) {
  const current = exercises[index];
  const next = exercises[index + 1];
  if (!current || !next) return exercises;
  const replace = (first, second) => exercises.with(index, first).with(index + 1, second);
  if (linked) {
    const supersetID = current.supersetID ?? next.supersetID ?? newId();
    return replace({ ...current, supersetID, defaultRestSeconds: 0 }, { ...next, supersetID });
  }
  const rest = ROLES[current.role]?.rest ?? next.defaultRestSeconds ?? REST_SECONDS;
  const isPair = current.supersetID !== null && next.supersetID === current.supersetID;
  return replace({ ...current, supersetID: null, defaultRestSeconds: rest }, isPair ? { ...next, supersetID: null } : next);
}

export const isLinkedToNext = (exercises, index) => (
  Boolean(exercises[index]?.supersetID) && exercises[index + 1]?.supersetID === exercises[index].supersetID);

const appendToLast = (list, item) => [...list.slice(0, -1), [...list.at(-1), item]];

/** Sekce podle role; supersérie = jeden řádek s více cviky. */
export function roleSections(exercises) {
  const rows = exercises.reduce((all, exercise) => {
    const previous = all.at(-1)?.at(-1);
    const isSuperset = exercise.supersetID && previous?.supersetID === exercise.supersetID;
    return isSuperset ? appendToLast(all, exercise) : [...all, [exercise]];
  }, []);
  return rows.reduce((sections, row) => {
    const { role } = row[0];
    const last = sections.at(-1);
    if (last && last.role === role) return [...sections.slice(0, -1), { role, rows: [...last.rows, row] }];
    return [...sections, { role, rows: [row] }];
  }, []);
}

// --- Den, týden, program ---

export const restDay = (weekday) => ({
  weekday, name: 'Volno', primaryMuscle: '', secondaryMuscle: '', isRest: true, focusTitle: '', phase: null, exercises: [],
});
export const dayOfWeek = (week, weekday) => week.days.find((day) => day.weekday === weekday) ?? restDay(weekday);
export const normalizeDays = (days) => WEEKDAYS.map((_, weekday) => dayOfWeek({ days }, weekday));

export function planFor(program, day) {
  const week = program.weeks[weekIndex(program, day)];
  return week ? dayOfWeek(week, weekdayIndex(day)) : restDay(weekdayIndex(day));
}

const isTraining = ({ isRest, isSickDay, isDayOff }) => !isRest && !isSickDay && !isDayOff;

/** Plán dne: program + ruční úpravy dnů. Zaměření a fáze jsou vždy z programu. */
export function createResolver({ program, dayOverrides }) {
  const overrides = new Map(dayOverrides.map((override) => [override.dateString, override]));
  return {
    day(date) {
      const base = planFor(program, date);
      const override = overrides.get(date);
      const index = weekIndex(program, date);
      const source = override ?? { ...base, isSickDay: false, isDayOff: false, note: '' };
      const { name, primaryMuscle, secondaryMuscle, isRest, isSickDay, isDayOff, note } = source;
      return {
        date, name, primaryMuscle, secondaryMuscle, isRest, isSickDay, isDayOff, note,
        exercises: !override && base.isRest ? [] : base.exercises,
        weekIndex: index, weekLabel: program.weeks[index]?.label ?? '', weekFocus: program.weeks[index]?.focus ?? '',
        cycleLength: Math.max(1, program.weeks.length), focusTitle: base.focusTitle, phase: base.phase,
        basePlan: base, hasOverride: Boolean(override), isPlannedTraining: isTraining(source),
      };
    },
    isPlanned: (date) => isTraining(overrides.get(date) ?? planFor(program, date)),
  };
}

/** „Pondělí – Síla tlaku“; starší plán bez zaměření → jméno dne */
export const titleText = (day) => (day.focusTitle ? `${WEEKDAYS[weekdayIndex(day.date)]} – ${day.focusTitle}` : day.name);

/** „TÝDEN 1 / 4 · TECHNIKA“ */
export function chipText(day) {
  const week = `TÝDEN ${day.weekIndex + 1} / ${day.cycleLength}`;
  if (day.phase) return `${week} · ${PHASES[day.phase].title}`;
  return day.cycleLength > 1 ? week : null;
}
