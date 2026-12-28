// Zdroj: Gymme/Services/ExerciseMigrationService.swift, Gymme/Services/DataFixups.swift
import { ENGLISH_NAMES, KNOWN_NAMES } from '../seed/known-names.js';
import {
  addCategory, addModifier, addSubgroup, comboFor, comboMuscle, comboName, comboOf, folded, itemsOf, libraryExercise, mapEntries,
  mapPlannedExercises, newLibraryExercise, NO_COMBO, renameReferences, resolveAlias, resolveSpec, setHidden, sortedCategories, specOf,
} from './catalog.js';
import { CATEGORY_KEYWORDS, SUBGROUP_KEYWORDS } from './exercise-keywords.js';
import { workingSets } from './workout.js';

const PLAN_BACKUP = 'gymme_migration_plan_backup';
const DELETED_LIBRARY = 'gymme_migration_deleted_library';
const STEM_LENGTH = 4;

// --- Odhad zařazení ---

export function czechName(name) {
  const key = Object.keys(ENGLISH_NAMES).find((english) => english.toLowerCase() === name.toLowerCase());
  return key ? ENGLISH_NAMES[key] : name;
}

/**
 * Kmen modifikátoru: začátek nejdelšího slova („V sedě“ → „sede“). Slovo „lavice“ se vynechá, jinak by se
 * šikmá, rovná i negativní lavice trefily najednou (iOS verze to takhle zamýšlela, ale nedělala).
 */
function stem(name) {
  const longest = folded(name).split(' ').filter((word) => word !== 'lavice').reduce((best, word) => (word.length > best.length ? word : best), '');
  return longest.slice(0, STEM_LENGTH);
}

/** Odhad podle klíčových slov, null = nic nesedí. */
export function guessSpec(name, catalog) {
  const text = folded(name);
  const hasKey = ([keys]) => keys.some((key) => text.includes(key));
  const categories = sortedCategories(catalog, true);
  const category = categories.find((item) => text.includes(folded(item.name)))
    ?? categories.find((item) => item.name === CATEGORY_KEYWORDS.find(hasKey)?.[1]);
  if (!category) return null;
  const subgroups = itemsOf(catalog, 'subgroups', category.id, true).map((item) => item.name);
  const subgroup = subgroups.find((item) => text.includes(folded(item)))
    ?? SUBGROUP_KEYWORDS.find((entry) => hasKey(entry) && subgroups.includes(entry[1]))?.[1] ?? null;
  const modifiers = itemsOf(catalog, 'modifiers', category.id, true).map((item) => item.name).filter((item) => text.includes(stem(item)));
  return { category: category.name, subgroup, modifiers };
}

// --- Sběr starých názvů a návrhy ---

const plannedExercises = (program) => program.weeks.flatMap((week) => week.days.flatMap((day) => day.exercises));

/** Nezařazené cviky z historie, knihovny a plánu, nejčastější první. */
export function collectLegacy(state) {
  const history = state.sessions.toSorted((a, b) => b.date.localeCompare(a.date))
    .flatMap((session) => session.entries).filter((entry) => !entry.categoryID);
  const library = state.exercises.filter((exercise) => !exercise.categoryID);
  const planned = plannedExercises(state.program).filter((exercise) => !exercise.combo);
  const names = new Set([...history.map((entry) => entry.exerciseName), ...library.map((e) => e.name), ...planned.map((e) => e.name)]);
  return [...names].map((name) => {
    const entries = history.filter((entry) => entry.exerciseName === name);
    const lastSets = entries.map(workingSets).find((sets) => sets.length);
    const source = entries[0] ?? library.find((e) => e.name === name) ?? planned.find((e) => e.name === name);
    return {
      name, count: entries.length, lastWeight: lastSets ? Math.max(...lastSets.map((set) => set.weight)) : null,
      muscleGroup: source.muscleGroup, usedInPlan: planned.some((exercise) => exercise.name === name),
    };
  }).sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1));
}

function knownSpec(name) {
  const czech = czechName(name);
  const key = Object.keys(KNOWN_NAMES).find((known) => folded(known) === folded(czech));
  if (!key) return null;
  const [category, subgroup, modifiers] = KNOWN_NAMES[key];
  return { category, subgroup, modifiers };
}

export function proposeMigration(state) {
  return collectLegacy(state).map((legacy) => {
    const target = resolveAlias(state.aliases, legacy.name);
    const known = state.exercises.find((exercise) => exercise.name === target && exercise.categoryID);
    const certain = knownSpec(legacy.name) ?? (known ? specOf(state.catalog, comboOf(known)) : null);
    if (certain) return { legacy, spec: certain, confidence: 'certain' };
    const spec = guessSpec(legacy.name, state.catalog);
    return { legacy, spec, confidence: spec ? 'guess' : 'none' };
  });
}

export const isApplicable = ({ spec }) => Boolean(spec?.category && spec.subgroup);

// --- Převod a vrácení ---

function createCategory(catalog, { name, muscleGroup = '', subgroups = [], modifiers = [] }) {
  const { catalog: base, item } = addCategory(catalog, name, muscleGroup);
  const withSubgroups = subgroups.reduce((current, sub) => addSubgroup(current, item.id, sub).catalog, base);
  return modifiers.reduce((current, modifier) => addModifier(current, item.id, modifier).catalog, withSubgroups);
}

function resolveProposals(catalog, proposals) {
  return proposals.filter(isApplicable).reduce((result, { legacy, spec }) => {
    const { catalog: next, combo } = resolveSpec(result.catalog, spec);
    return { catalog: next, combos: { ...result.combos, [legacy.name]: combo } };
  }, { catalog, combos: {} });
}

/** Knihovna: dva staré názvy téhož cviku se sloučí do jednoho. */
function convertLibrary(exercises, catalog, combos) {
  return exercises.reduce(({ library, deleted }, exercise) => {
    const combo = exercise.categoryID ? null : combos[exercise.name];
    if (!combo) return { library, deleted };
    const name = comboName(catalog, combo);
    if (library.some((other) => other.id !== exercise.id && other.name === name && other.categoryID)) {
      return { library: library.filter((other) => other.id !== exercise.id), deleted: { ...deleted, [exercise.name]: exercise.muscleGroup } };
    }
    const converted = { ...exercise, legacyName: exercise.name, name, muscleGroup: comboMuscle(catalog, combo), ...combo };
    return { library: library.map((other) => (other.id === exercise.id ? converted : other)), deleted };
  }, { library: exercises, deleted: {} });
}

const convertPlan = (program, catalog, combos) => mapPlannedExercises(program, (exercise) => {
  const combo = exercise.combo ? null : combos[exercise.name];
  return combo ? { ...exercise, name: comboName(catalog, combo), muscleGroup: comboMuscle(catalog, combo), combo } : exercise;
});

function convertEntry(entry, catalog, combo) {
  return {
    ...entry, legacyName: entry.legacyName ?? entry.exerciseName, legacyMuscleGroup: entry.legacyMuscleGroup ?? entry.muscleGroup,
    exerciseName: comboName(catalog, combo), muscleGroup: comboMuscle(catalog, combo), ...combo,
  };
}

/** Převede staré názvy do katalogu. Série, váhy ani data se nemění. */
export function applyMigration(state, proposals, newCategories = []) {
  const { catalog, combos } = resolveProposals(newCategories.reduce(createCategory, state.catalog), proposals);
  const isLegacy = (entry) => !entry.categoryID && combos[entry.exerciseName];
  const converted = state.sessions.flatMap((session) => session.entries).filter(isLegacy).length;
  const { library, deleted } = convertLibrary(state.exercises, catalog, combos);
  const aliases = Object.entries(combos).map(([old, combo]) => [old, comboName(catalog, combo)]).filter(([old, name]) => old !== name);
  const next = {
    ...state, catalog, exercises: library,
    sessions: mapEntries(state.sessions, (entry) => (isLegacy(entry) ? convertEntry(entry, catalog, combos[entry.exerciseName]) : entry)),
    program: convertPlan(state.program, catalog, combos),
    aliases: { ...state.aliases, ...Object.fromEntries(aliases) },
    flags: {
      ...state.flags, [PLAN_BACKUP]: state.flags[PLAN_BACKUP] ?? state.program,
      [DELETED_LIBRARY]: { ...state.flags[DELETED_LIBRARY], ...deleted },
    },
  };
  const complete = Object.values(combos).reduce((current, combo) => libraryExercise(current, combo).state, next);
  return { state: complete, converted, mergedLibrary: Object.keys(deleted).length };
}

export const canUndoMigration = (state) => Boolean(state.flags[PLAN_BACKUP]);

export function undoMigration(state) {
  const { [PLAN_BACKUP]: program, [DELETED_LIBRARY]: deleted = {}, ...flags } = state.flags;
  const sessions = mapEntries(state.sessions, (entry) => (entry.legacyName ? {
    ...entry, exerciseName: entry.legacyName, muscleGroup: entry.legacyMuscleGroup ?? entry.muscleGroup,
    ...NO_COMBO, legacyName: null, legacyMuscleGroup: null } : entry));
  const library = state.exercises.map((exercise) => (
    exercise.legacyName ? { ...exercise, name: exercise.legacyName, ...NO_COMBO, legacyName: null } : exercise));
  const revived = Object.entries(deleted).map(([name, muscleGroup]) => newLibraryExercise({ name, muscleGroup }));
  const restored = new Set([
    ...state.sessions.flatMap((session) => session.entries.map((entry) => entry.legacyName)),
    ...state.exercises.map((exercise) => exercise.legacyName), ...Object.keys(deleted),
  ]);
  const aliases = Object.fromEntries(Object.entries(state.aliases).filter(([old]) => !restored.has(old)));
  return { ...state, sessions, exercises: [...library, ...revived], program: program ?? state.program, aliases, flags };
}

// --- Export názvů a import párování ---

export function exportNames(state, now = new Date()) {
  const { catalog } = state;
  const names = (kind, id) => itemsOf(catalog, kind, id).map((item) => item.name);
  return {
    version: 1, exportedAt: now.toISOString(),
    catalog: sortedCategories(catalog).map(({ id, name, muscleGroup }) => (
      { name, muscleGroup, subgroups: names('subgroups', id), modifiers: names('modifiers', id) })),
    legacyNames: proposeMigration(state).map(({ legacy: { usedInPlan, ...legacy }, spec, confidence }) => ({ ...legacy, proposal: spec, confidence })),
  };
}

const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isTextList = (value) => value == null || (Array.isArray(value) && value.every(isText));

export function parseMapping(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Text není platný JSON.');
  }
  if (!Array.isArray(raw?.mappings)) throw new Error('V souboru chybí seznam „mappings“.');
  const mappings = raw.mappings.map((item, index) => {
    const isValid = isText(item?.legacyName) && isText(item.category) && (item.subgroup == null || isText(item.subgroup)) && isTextList(item.modifiers);
    if (!isValid) throw new Error(`Párování č. ${index + 1} nemá správný tvar.`);
    return { legacyName: item.legacyName, category: item.category, subgroup: item.subgroup ?? null, modifiers: item.modifiers ?? [] };
  });
  const newCategories = raw.newCategories ?? [];
  const areValid = Array.isArray(newCategories)
    && newCategories.every((item) => isText(item?.name) && isTextList(item.subgroups) && isTextList(item.modifiers));
  if (!areValid) throw new Error('Nové kategorie nemají správný tvar.');
  return { mappings, newCategories: newCategories.map(({ name, muscleGroup, subgroups, modifiers }) => (
    { name, muscleGroup: muscleGroup ?? '', subgroups: subgroups ?? [], modifiers: modifiers ?? [] })) };
}

// --- Sloučení „Tlaky na ramena · X · Y“ do „Tlaky · X · Na ramena, Y“ ---

const DUPLICATE = 'Tlaky na ramena';
const SHOULDER_MODIFIER = 'Na ramena';

function shoulderSpec(item, name, catalog) {
  const combo = comboOf(item);
  const [, subgroup, modifiers] = name.split(' · ');
  const source = combo ? specOf(catalog, combo) : { subgroup, modifiers: modifiers?.split(', ') ?? [] };
  if (!combo && !subgroup) return null;
  const others = source.modifiers.filter((modifier) => folded(modifier) !== folded(SHOULDER_MODIFIER));
  return { category: 'Tlaky', subgroup: source.subgroup, modifiers: [SHOULDER_MODIFIER, ...others] };
}

export function mergeDuplicateShoulderPress(state) {
  const duplicates = state.catalog.categories.filter((category) => folded(category.name) === folded(DUPLICATE)).map((c) => c.id);
  const isDuplicate = (item, name) => (item.categoryID ? duplicates.includes(item.categoryID) : name.startsWith(`${DUPLICATE} · `));
  const affected = [
    ...state.sessions.flatMap((session) => session.entries).map((entry) => [entry, entry.exerciseName]),
    ...state.exercises.map((exercise) => [exercise, exercise.name]),
  ].filter(([item, name]) => isDuplicate(item, name));
  const specs = new Map(affected.map(([item, name]) => [name, shoulderSpec(item, name, state.catalog)]).filter(([, spec]) => spec));
  const resolved = [...specs.values()].reduce((current, spec) => resolveSpec(current, spec).catalog, state.catalog);
  const catalog = duplicates.reduce((current, id) => setHidden(current, 'categories', id, true), resolved);
  const targetOf = (item, name) => (isDuplicate(item, name) && specs.has(name) ? comboFor(catalog, specs.get(name)) : null);

  const sessions = mapEntries(state.sessions, (entry) => {
    const combo = targetOf(entry, entry.exerciseName);
    return combo ? convertEntry(entry, catalog, combo) : entry;
  });
  const exercises = state.exercises.flatMap((exercise) => {
    const combo = targetOf(exercise, exercise.name);
    if (!combo) return [exercise];
    const name = comboName(catalog, combo);
    if (state.exercises.some((other) => other.id !== exercise.id && other.name === name)) return [];
    return [{ ...exercise, legacyName: exercise.legacyName ?? exercise.name, name, muscleGroup: comboMuscle(catalog, combo), ...combo }];
  });
  const renames = Object.fromEntries([...specs].map(([name, spec]) => [name, comboName(catalog, comboFor(catalog, spec))]));
  return renameReferences({ ...state, catalog, sessions, exercises }, renames);
}
