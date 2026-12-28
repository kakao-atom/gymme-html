// Zdroj: Gymme/Design/Components.swift (gymmeFormatted, gymmeHistoryFormatted), Gymme/Views/WorkoutTab/WorkoutView+Panels.swift (setCountLabel)
import { formatWeight } from '../domain/format.js';
import { isHold } from '../domain/workout.js';

const formatter = (options) => new Intl.DateTimeFormat('cs-CZ', { timeZone: 'UTC', ...options });
const LONG = formatter({ weekday: 'long', day: 'numeric', month: 'long' });
const SHORT = formatter({ weekday: 'short', day: 'numeric', month: 'long' });
const MONTH = formatter({ month: 'long', year: 'numeric' });
const AXIS = formatter({ day: 'numeric', month: 'short' });
const toDate = (day) => new Date(`${day}T00:00:00Z`);

export const longDay = (day, today) => (day === today ? 'Dnes' : LONG.format(toDate(day)));
export const shortDay = (day, today) => (day === today ? 'Dnes' : SHORT.format(toDate(day)));
export const monthName = (day) => MONTH.format(toDate(day));
export const axisDay = (day) => AXIS.format(toDate(day));
export const formatTime = (iso) => new Date(iso).toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' });
export const formatDateTime = (iso) => new Date(iso).toLocaleString('cs-CZ', { dateStyle: 'medium', timeStyle: 'short' });

/** České skloňování: plural(3, ['den', 'dny', 'dní']) → „dny“ */
export function plural(count, [one, few, many]) {
  if (count === 1) return one;
  return count >= 2 && count <= 4 ? few : many;
}
export const setCountLabel = (count) => `${count} ${plural(count, ['série', 'série', 'sérií'])}`;
export const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** „100×8“, výdrž „30 s“, výdrž se závažím „10 kg · 30 s“ */
export function setText(set) {
  if (set.durationSeconds == null) return `${formatWeight(set.weight)}×${set.reps}`;
  return set.weight > 0 ? `${formatWeight(set.weight)} kg · ${set.durationSeconds} s` : `${set.durationSeconds} s`;
}

function repSummary(sets) {
  const sorted = sets.toSorted((a, b) => b.weight - a.weight || b.reps - a.reps);
  const [first] = sorted;
  const areSame = sorted.every((set) => set.weight === first.weight && set.reps === first.reps);
  if (areSame) return `${sorted.length} × ${first.reps} · ${formatWeight(first.weight)} kg`;
  return sorted.map((set) => `${formatWeight(set.weight)}×${set.reps}`).join(', ');
}

/** „3 × 8 · 100 kg“, když jsou série stejné, jinak „100×8, 90×10“; výdrže nakonec. */
export function setsSummary(sets) {
  const holds = sets.filter(isHold).map((set) => `${set.durationSeconds} s`).join(', ');
  const reps = sets.filter((set) => !isHold(set));
  return [reps.length ? repSummary(reps) : '', holds].filter(Boolean).join(' · ');
}
