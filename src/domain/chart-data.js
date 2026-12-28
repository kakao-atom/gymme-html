// Zdroj: Gymme/Views/ChartsTab/ChartsView.swift, Gymme/Views/HistoryTab/HistoryView.swift (mainLifts)
import { addDays } from '../core/dates.js';
import { sortedCategories } from './catalog.js';
import { best1RM, strengthSets, volumeOf } from './workout.js';

export const RANGES = [[30, '1M'], [60, '2M'], [90, '3M'], [null, 'Vše']];
export const MODES = [['oneRM', '1RM Max'], ['maxWeight', 'Max váha'], ['volume', 'Objem']];
export const UNCATEGORIZED = 'nezarazene';
export const MAX_SERIES = 8;
const MAIN_LIFT_COUNT = 3;

const VALUES = {
  oneRM: (entries) => best1RM(entries.flatMap(strengthSets)),
  maxWeight: (entries) => Math.max(...entries.flatMap(strengthSets).map((set) => set.weight)),
  volume: volumeOf,
};
const byDay = (a, b) => a.day.localeCompare(b.day);
const inRange = (day, { days, today }) => days === null || day >= addDays(today, -days);

/** Jeden bod za trénink. Trénink bez sérií s váhou (jen výdrže) bod nemá. */
export function exerciseSeries(sessions, name, { mode, days, today }) {
  return sessions.filter((session) => inRange(session.date, { days, today })).flatMap((session) => {
    const entries = session.entries.filter((entry) => entry.exerciseName === name && strengthSets(entry).length);
    return entries.length ? [{ day: session.date, value: VALUES[mode](entries) }] : [];
  }).toSorted(byDay);
}

/** Zařazení cviků z historie podle posledního záznamu. */
function combosByName(sessions) {
  const sorted = sessions.toSorted((a, b) => a.date.localeCompare(b.date));
  return new Map(sorted.flatMap((session) => session.entries).map((entry) => [entry.exerciseName, entry]));
}

export function categoriesWithData(sessions, catalog) {
  const entries = [...combosByName(sessions).values()];
  const ids = new Set(entries.map((entry) => entry.categoryID));
  const known = sortedCategories(catalog, true).filter((category) => ids.has(category.id)).map(({ id, name }) => ({ key: id, name }));
  return entries.some((entry) => !entry.categoryID) ? [...known, { key: UNCATEGORIZED, name: 'Nezařazené' }] : known;
}

export function exercisesFor(sessions, { categoryKey, subgroupID, modifierID }) {
  return [...combosByName(sessions)].filter(([, entry]) => {
    if (categoryKey === UNCATEGORIZED) return !entry.categoryID;
    return entry.categoryID === categoryKey && (!subgroupID || entry.subgroupID === subgroupID)
      && (!modifierID || (entry.modifierIDs ?? []).includes(modifierID));
  }).map(([name]) => name).toSorted((a, b) => a.localeCompare(b, 'cs'));
}

/** Víc než osm barev už by nešlo rozeznat: zůstanou řady s nejvíc body, v původním pořadí. */
export function limitSeries(series) {
  const kept = new Set(series.toSorted((a, b) => b.points.length - a.points.length).slice(0, MAX_SERIES));
  return series.filter((item) => kept.has(item));
}

export function trendOf(points) {
  if (!points.length) return null;
  const values = points.map((point) => point.value);
  return { current: values.at(-1), max: Math.max(...values), min: Math.min(...values), change: values.at(-1) - values[0] };
}

export const bodySeries = (stats, key, range) => stats.filter((stat) => stat[key] != null && inRange(stat.date, range))
  .map((stat) => ({ day: stat.date, value: stat[key] })).toSorted(byDay);

/** Tři nejčastěji cvičené cviky. */
export function mainLifts(sessions) {
  const counts = sessions.flatMap((session) => session.entries)
    .reduce((all, { exerciseName }) => all.set(exerciseName, (all.get(exerciseName) ?? 0) + 1), new Map());
  return [...counts].toSorted(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b, 'cs')).slice(0, MAIN_LIFT_COUNT).map(([name]) => name);
}
