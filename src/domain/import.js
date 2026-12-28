// Zdroj: Gymme/Services/ImportService.swift
import { newId } from '../core/ids.js';
import { isDay } from '../core/validate.js';
import { comboOf, newLibraryExercise, NO_COMBO, resolveAlias, sortedCategories } from './catalog.js';
import { czechName, guessSpec } from './migrations.js';
import { sessionOn } from './workout.js';

const MAX_REPEAT = 100;
const isOptional = (value, type) => value == null || typeof value === type;
const isOptionalAmount = (value) => value == null || (Number.isFinite(value) && value >= 0);

function fail(index, message) {
  throw new Error(`Záznam #${index + 1}: ${message}`);
}

function checkLifts(lifts, index) {
  if (!Array.isArray(lifts)) fail(index, 'lifts není seznam');
  lifts.forEach((lift, order) => {
    const where = `lifts #${order + 1}`;
    if (typeof lift?.exercise !== 'string' || !lift.exercise.trim()) fail(index, `${where} nemá název cviku`);
    if (!Array.isArray(lift.sets)) fail(index, `${where} nemá seznam sérií`);
    const isValid = lift.sets.every((set) => (
      set && [set.weight, set.reps, set.count].every(isOptionalAmount) && isOptional(set.type, 'string')));
    if (!isValid) fail(index, `${where} má v sérii špatnou hodnotu`);
  });
}

function checkEntry(entry, index) {
  if (!entry || typeof entry !== 'object') fail(index, 'není objekt');
  if (!isDay(entry.date)) fail(index, `chybí nebo nesedí datum (${entry.date ?? 'prázdné'})`);
  if (!isOptional(entry.note, 'string')) fail(index, 'poznámka není text');
  if (entry.bodyStats && ![entry.bodyStats.weight, entry.bodyStats.waist].every(isOptionalAmount)) fail(index, 'bodyStats má špatnou hodnotu');
  if (entry.lifts != null) checkLifts(entry.lifts, index);
  return entry;
}

/** Přijme `{ "entries": [...] }`, samotné pole i text obalený ```json. */
export function parseImport(text) {
  const cleaned = text.trim().replace(/^```[^\n]*\n/, '').replace(/\n```\s*$/, '');
  if (!cleaned) throw new Error('Text je prázdný.');
  let raw;
  try {
    raw = JSON.parse(cleaned);
  } catch {
    throw new Error('Text není platný JSON.');
  }
  const entries = Array.isArray(raw) ? raw : raw?.entries;
  if (!Array.isArray(entries)) throw new Error('Chybí seznam „entries“.');
  return entries.map(checkEntry);
}

function findExercise({ exercises, aliases }, name) {
  const czech = czechName(name.trim());
  const exact = exercises.find((exercise) => exercise.name.toLowerCase() === czech.toLowerCase());
  const target = exact ? null : resolveAlias(aliases, czech) ?? resolveAlias(aliases, name);
  return exact ?? exercises.find((exercise) => exercise.name === target) ?? null;
}

const hasLifts = (entry) => Boolean(entry.lifts?.length);

export function previewImport(state, entries) {
  const names = [...new Set(entries.flatMap((entry) => (entry.lifts ?? []).map((lift) => lift.exercise)))].sort();
  const taken = new Set([...state.sessions, ...state.bodyStats].map((item) => item.date));
  return {
    bodyStats: entries.filter((entry) => entry.bodyStats).length, sessions: entries.filter(hasLifts).length,
    exercises: names.map((name) => ({ name, matchedName: findExercise(state, name)?.name ?? null })),
    conflicts: [...new Set(entries.map((entry) => entry.date).filter((date) => taken.has(date)))],
  };
}

function addBodyStat(state, entry, { strategy, now }) {
  const { weight = null, waist = null } = entry.bodyStats;
  const fields = { weight, waist, note: entry.note ?? null, isImported: true };
  const existing = state.bodyStats.find((stat) => stat.date === entry.date);
  if (existing && strategy !== 'overwrite') return null;
  if (existing) return { ...state, bodyStats: state.bodyStats.map((stat) => (stat === existing ? { ...stat, ...fields } : stat)) };
  return { ...state, bodyStats: [...state.bodyStats, { id: newId(), date: entry.date, ...fields, createdAt: now.toISOString() }] };
}

/** Neznámý cvik se založí jako nezařazený; do katalogu ho zařadí Převod cviků. */
function ensureExercise(state, name) {
  const existing = findExercise(state, name);
  if (existing) return { state, exercise: existing, isNew: false };
  const category = guessSpec(name, state.catalog)?.category;
  const muscleGroup = sortedCategories(state.catalog, true).find((item) => item.name === category)?.muscleGroup ?? '';
  const exercise = newLibraryExercise({ name: name.trim(), muscleGroup, isCustom: true });
  return { state: { ...state, exercises: [...state.exercises, exercise] }, exercise, isNew: true };
}

function toSets(sets) {
  return sets.filter((set) => set.weight > 0).flatMap(({ weight, reps, type, count }) => {
    const setType = ['R', 'T', 'L', 'D'].includes(type?.toUpperCase()) ? type.toUpperCase() : 'T';
    return Array.from({ length: Math.min(MAX_REPEAT, Math.max(1, Math.trunc(count ?? 1))) }, () => ({
      id: newId(), reps: Math.trunc(reps ?? 1), weight, tag: 'normal', isImported: true, setType, targetReps: null, targetWeight: null,
      restSeconds: null, completedAt: null, source: null, updatedAt: null, durationSeconds: null }));
  });
}

function addSession(state, entry, { strategy }) {
  const existing = sessionOn(state.sessions, entry.date);
  if (existing && strategy !== 'overwrite') return null;
  const base = existing ?? { id: newId(), date: entry.date, note: '', finishedAt: null, healthWorkoutSavedBy: null };
  const filled = entry.lifts.reduce((current, lift) => {
    const { state: next, exercise, isNew } = ensureExercise(current.state, lift.exercise);
    const unmatched = isNew ? [...current.unmatched, exercise.name] : current.unmatched;
    const sets = toSets(lift.sets);
    if (!sets.length) return { ...current, state: next, unmatched };
    const added = {
      id: newId(), exerciseName: exercise.name, muscleGroup: exercise.muscleGroup, orderIndex: current.entries.length,
      ...NO_COMBO, ...comboOf(exercise), legacyName: null, legacyMuscleGroup: null, phase: null, sets };
    return { state: next, unmatched, entries: [...current.entries, added] };
  }, { state, entries: [], unmatched: [] });
  const session = { ...base, entries: filled.entries };
  const sessions = existing ? state.sessions.map((other) => (other === existing ? session : other)) : [...state.sessions, session];
  const setCount = filled.entries.reduce((sum, item) => sum + item.sets.length, 0);
  return { state: { ...filled.state, sessions }, unmatched: filled.unmatched, setCount };
}

/** strategy: skip = den, který už data má, se vynechá; overwrite = přepíše se. */
export function importEntries(initial, entries, options) {
  const start = { state: initial, result: { bodyStats: 0, sessions: 0, sets: 0, skipped: 0, unmatched: [] } };
  return entries.reduce(({ state, result }, entry) => {
    const withBody = entry.bodyStats ? addBodyStat(state, entry, options) : state;
    const body = {
      ...result, bodyStats: result.bodyStats + (entry.bodyStats && withBody ? 1 : 0), skipped: result.skipped + (withBody ? 0 : 1) };
    const current = withBody ?? state;
    if (!hasLifts(entry)) return { state: current, result: body };
    const added = addSession(current, entry, options);
    if (!added) return { state: current, result: { ...body, skipped: body.skipped + 1 } };
    return {
      state: added.state,
      result: { ...body, sessions: body.sessions + 1, sets: body.sets + added.setCount, unmatched: [...body.unmatched, ...added.unmatched] },
    };
  }, start);
}
