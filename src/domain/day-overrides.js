// Zdroj: Gymme/Views/CalendarTab/DayDetailView.swift (saveOverride, saveNote, toggleSickDay, toggleDayOff)
import { planFor } from './plan.js';
import { seasonOf } from './rank.js';

const EXCLUSIVE = { isSickDay: 'isDayOff', isDayOff: 'isSickDay' };

function currentOverride(state, day) {
  const existing = state.dayOverrides.find((item) => item.dateString === day);
  if (existing) return existing;
  const { name, primaryMuscle, secondaryMuscle, isRest } = planFor(state.program, day);
  return { dateString: day, name, primaryMuscle, secondaryMuscle, isRest, note: '', isSickDay: false, isDayOff: false };
}

export const removeOverride = (state, day) => (
  { ...state, dayOverrides: state.dayOverrides.filter((item) => item.dateString !== day) });

const patch = (state, day, change) => (
  { ...state, dayOverrides: [...removeOverride(state, day).dayOverrides, { ...currentOverride(state, day), ...change }] });

export const saveDayPlan = (state, day, { name, primaryMuscle, secondaryMuscle, isRest }) => (
  patch(state, day, { name, primaryMuscle, secondaryMuscle, isRest }));
export const saveDayNote = (state, day, note) => patch(state, day, { note });
/** flag: isSickDay | isDayOff; oba najednou být nemůžou */
export const toggleDayFlag = (state, day, flag) => (
  patch(state, day, { [flag]: !currentOverride(state, day)[flag], [EXCLUSIVE[flag]]: false }));

/** Kolik dnů nemoci a volna je v aktuálním čtvrtletí. */
export function overrideCounts({ dayOverrides }, today) {
  const { start, end } = seasonOf(today);
  const current = dayOverrides.filter((item) => item.dateString >= start && item.dateString < end);
  return { sick: current.filter((item) => item.isSickDay).length, off: current.filter((item) => item.isDayOff).length };
}
