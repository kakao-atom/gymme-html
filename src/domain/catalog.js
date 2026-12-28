// Zdroj: Gymme/Models/ExerciseCatalog.swift, Gymme/Services/CatalogService.swift
import { newId } from '../core/ids.js';
import { DEFAULT_CATALOG } from '../seed/default-catalog.js';

export const MUSCLES = [
  'Prsa', 'Záda', 'Nohy', 'Ramena', 'Biceps', 'Triceps', 'Zadní stehna', 'Přední stehna', 'Lýtka', 'Střed těla', 'Hýždě',
];

/** Porovnání bez diakritiky a velikosti písmen. */
export const folded = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const byId = (items, id) => items.find((item) => item.id === id) ?? null;
const sameName = (items, name) => items.find((item) => folded(item.name) === folded(name));
const bySortOrder = (a, b) => a.sortOrder - b.sortOrder;
const visible = (items, includeHidden) => items.filter((item) => includeHidden || !item.isHidden).sort(bySortOrder);
const nextOrder = (items) => Math.max(-1, ...items.map((item) => item.sortOrder)) + 1;
const siblings = (catalog, kind, categoryID) => (
  kind === 'categories' ? catalog.categories : catalog[kind].filter((item) => item.categoryID === categoryID));

export const sortedCategories = (catalog, includeHidden = false) => visible(catalog.categories, includeHidden);
/** Podskupiny nebo modifikátory kategorie. */
export const itemsOf = (catalog, kind, categoryID, includeHidden = false) => (
  visible(siblings(catalog, kind, categoryID), includeHidden));

export function createCatalog() {
  const categories = DEFAULT_CATALOG.map(([name, muscleGroup], sortOrder) => ({ id: newId(), name, muscleGroup, sortOrder, isHidden: false }));
  return {
    categories,
    subgroups: DEFAULT_CATALOG.flatMap(([, , names], index) => names.map((name, sortOrder) => ({
      id: newId(), name, categoryID: categories[index].id, sortOrder, isHidden: false }))),
    modifiers: DEFAULT_CATALOG.flatMap(([, , , items], index) => items.map((item, sortOrder) => {
      const [name, muscleGroup] = Array.isArray(item) ? item : [item, null];
      return { id: newId(), name, categoryID: categories[index].id, muscleGroup, sortOrder, isHidden: false };
    })),
  };
}

// --- Kombinace (jeden konkrétní cvik) ---

/** Kombinace cviku z knihovny nebo ze záznamu; null = nezařazený. */
export const comboOf = ({ categoryID, subgroupID, modifierIDs }) => (
  categoryID ? { categoryID, subgroupID: subgroupID ?? null, modifierIDs: modifierIDs ?? [] } : null);
export const NO_COMBO = { categoryID: null, subgroupID: null, modifierIDs: [] };

/** Stejná sada modifikátorů = stejný cvik, proto mají pořadí z katalogu. */
export function normalizeCombo(catalog, combo) {
  const order = (id) => byId(catalog.modifiers, id)?.sortOrder ?? 0;
  const modifierIDs = [...new Set(combo.modifierIDs)].sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1));
  return { categoryID: combo.categoryID, subgroupID: combo.subgroupID ?? null, modifierIDs };
}

const comboModifiers = (catalog, combo) => (
  normalizeCombo(catalog, combo).modifierIDs.map((id) => byId(catalog.modifiers, id)).filter(Boolean));

export function specOf(catalog, combo) {
  return {
    category: byId(catalog.categories, combo.categoryID)?.name ?? '',
    subgroup: byId(catalog.subgroups, combo.subgroupID)?.name ?? null,
    modifiers: comboModifiers(catalog, combo).map((modifier) => modifier.name),
  };
}

/** „Tlaky · Jednoruč · Na ramena, V sedě“ */
export const specName = ({ category, subgroup, modifiers = [] }) => (
  [category || '?', subgroup, modifiers.join(', ')].filter(Boolean).join(' · '));
export const comboName = (catalog, combo) => specName(specOf(catalog, combo));

/** Partie kategorie, pokud ji neurčuje některý modifikátor. */
export const comboMuscle = (catalog, combo) => (
  comboModifiers(catalog, combo).find((modifier) => modifier.muscleGroup)?.muscleGroup
  ?? byId(catalog.categories, combo.categoryID)?.muscleGroup ?? '');

/** Kombinace podle jmen, nic nezakládá; null = něco v katalogu chybí. */
export function comboFor(catalog, { category, subgroup, modifiers = [] }) {
  const found = sameName(catalog.categories, category);
  if (!found) return null;
  const sub = subgroup ? sameName(siblings(catalog, 'subgroups', found.id), subgroup) : null;
  const mods = modifiers.map((name) => sameName(siblings(catalog, 'modifiers', found.id), name));
  if ((subgroup && !sub) || mods.some((modifier) => !modifier)) return null;
  return normalizeCombo(catalog, { categoryID: found.id, subgroupID: sub?.id ?? null, modifierIDs: mods.map((m) => m.id) });
}

// --- Úpravy katalogu (vrací nový katalog) ---

const patchItem = (catalog, kind, id, patch) => (
  { ...catalog, [kind]: catalog[kind].map((item) => (item.id === id ? { ...item, ...patch } : item)) });

/** Přidá položku; když jméno už existuje, vrátí tu stávající (a zviditelní ji). */
function addItem(catalog, kind, fields) {
  const group = siblings(catalog, kind, fields.categoryID);
  const existing = sameName(group, fields.name);
  if (existing) {
    const item = { ...existing, isHidden: false };
    return { catalog: existing.isHidden ? patchItem(catalog, kind, item.id, item) : catalog, item };
  }
  const item = { id: newId(), ...fields, sortOrder: nextOrder(group), isHidden: false };
  return { catalog: { ...catalog, [kind]: [...catalog[kind], item] }, item };
}

export const addCategory = (catalog, name, muscleGroup) => addItem(catalog, 'categories', { name, muscleGroup });
export const addSubgroup = (catalog, categoryID, name) => addItem(catalog, 'subgroups', { name, categoryID });
export const addModifier = (catalog, categoryID, name, muscleGroup = null) => (
  addItem(catalog, 'modifiers', { name, categoryID, muscleGroup }));
export const setHidden = (catalog, kind, id, isHidden) => patchItem(catalog, kind, id, { isHidden });
export const renameItem = (catalog, kind, id, name) => patchItem(catalog, kind, id, { name });
export const setItemMuscle = (catalog, kind, id, muscleGroup) => patchItem(catalog, kind, id, { muscleGroup });

/** Posune položku o jedno místo nahoru (-1) nebo dolů (1). */
export function moveItem(catalog, kind, id, direction) {
  const items = itemsOf(catalog, kind, byId(catalog[kind], id).categoryID, true);
  const from = items.findIndex((item) => item.id === id);
  const to = from + direction;
  if (to < 0 || to >= items.length) return catalog;
  const reordered = items.with(from, items[to]).with(to, items[from]);
  const order = new Map(reordered.map((item, index) => [item.id, index]));
  return { ...catalog, [kind]: catalog[kind].map((item) => (order.has(item.id) ? { ...item, sortOrder: order.get(item.id) } : item)) };
}

/** Jména → kombinace; chybějící položky katalogu založí. */
export function resolveSpec(catalog, { category, subgroup, modifiers = [], muscleGroup = '' }) {
  if (!category) return { catalog, combo: null };
  const main = addCategory(catalog, category, muscleGroup);
  const sub = subgroup ? addSubgroup(main.catalog, main.item.id, subgroup) : { catalog: main.catalog, item: null };
  const mods = modifiers.reduce(({ catalog: current, ids }, name) => {
    const added = addModifier(current, main.item.id, name);
    return { catalog: added.catalog, ids: [...ids, added.item.id] };
  }, { catalog: sub.catalog, ids: [] });
  const combo = normalizeCombo(mods.catalog, { categoryID: main.item.id, subgroupID: sub.item?.id ?? null, modifierIDs: mods.ids });
  return { catalog: mods.catalog, combo };
}

// --- Knihovna cviků ---

export const newLibraryExercise = (over) => ({
  id: newId(), name: '', muscleGroup: '', isCustom: false, ...NO_COMBO, legacyName: null, ...over });

/** Cvik pro kombinaci z knihovny, případně ho založí. */
export function libraryExercise(state, combo) {
  const fields = normalizeCombo(state.catalog, combo);
  const name = comboName(state.catalog, fields);
  const existing = state.exercises.find((exercise) => exercise.name === name);
  if (existing?.categoryID) return { state, exercise: existing };
  if (existing) {
    const exercise = { ...existing, ...fields };
    return { state: { ...state, exercises: state.exercises.map((item) => (item === existing ? exercise : item)) }, exercise };
  }
  const exercise = newLibraryExercise({ name, muscleGroup: comboMuscle(state.catalog, fields), isCustom: true, ...fields });
  return { state: { ...state, exercises: [...state.exercises, exercise] }, exercise };
}

// --- Názvy napříč stavem ---

/** Starý název → dnešní název, nebo null. */
export function resolveAlias(aliases, name) {
  if (Object.hasOwn(aliases, name)) return aliases[name];
  return Object.entries(aliases).find(([old]) => folded(old) === folded(name))?.[1] ?? null;
}

export const mapPlannedExercises = (program, change) => ({
  ...program,
  weeks: program.weeks.map((week) => ({
    ...week, days: week.days.map((day) => ({ ...day, exercises: day.exercises.map(change) })) })),
});

export const mapEntries = (sessions, change) => (
  sessions.map((session) => ({ ...session, entries: session.entries.map(change) })));

/** Posune cíle aliasů, ruční maxima a cílové váhy a hodnocení na nové názvy. */
export function renameReferences(state, renames) {
  const target = (name) => renames[name] ?? name;
  const renamed = (byPerson) => Object.fromEntries(Object.entries(byPerson).map(([personId, values]) => (
    [personId, Object.fromEntries(Object.entries(values).map(([name, value]) => [target(name), value]))])));
  return {
    ...state,
    aliases: Object.fromEntries(Object.entries(state.aliases).map(([old, name]) => [old, target(name)])),
    oneRepMax: renamed(state.oneRepMax),
    ...(state.weightTargets ? { weightTargets: renamed(state.weightTargets) } : {}),
    ...(state.exerciseRatings ? { exerciseRatings: renamed(state.exerciseRatings) } : {}),
  };
}

/** Po úpravě katalogu přepíše názvy a partie v knihovně, historii i plánu. */
export function regenerateNames(state) {
  const { catalog } = state;
  const naming = (combo) => ({ name: comboName(catalog, combo), muscleGroup: comboMuscle(catalog, combo) });
  const refresh = (item) => (comboOf(item) ? { ...item, ...naming(comboOf(item)) } : item);
  const exercises = state.exercises.map(refresh);
  const renames = Object.fromEntries(state.exercises.map((old, index) => [old.name, exercises[index].name]));
  const sessions = mapEntries(state.sessions, (entry) => {
    if (!comboOf(entry)) return entry;
    const { name, muscleGroup } = naming(comboOf(entry));
    return { ...entry, exerciseName: name, muscleGroup };
  });
  // procenta z maxima jiného cviku (percentOf) musí sledovat přejmenování také
  const rename = (set) => (set.percentOf ? { ...set, percentOf: renames[set.percentOf] ?? set.percentOf } : set);
  const program = mapPlannedExercises(state.program, (planned) => ({
    ...planned, ...(planned.combo ? naming(planned.combo) : {}), setPlan: planned.setPlan?.map(rename) ?? planned.setPlan }));
  return renameReferences({ ...state, exercises, sessions, program }, renames);
}
