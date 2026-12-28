// Zdroj: Gymme/Models/PlanModels.swift (PlanCalendar)
// Den je text YYYY-MM-DD. Počítá se v UTC, takže ho neposune letní čas ani časové pásmo.
const MS_PER_DAY = 86_400_000;
const DAYS_PER_WEEK = 7;

const toTime = (day) => Date.parse(`${day}T00:00:00Z`);
const fromTime = (time) => new Date(time).toISOString().slice(0, 10);

/** Místní den daného okamžiku. */
export function dayOf(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Po=0 … Ne=6 */
export const weekdayIndex = (day) => (new Date(toTime(day)).getUTCDay() + 6) % DAYS_PER_WEEK;
export const addDays = (day, count) => fromTime(toTime(day) + count * MS_PER_DAY);
export const mondayOf = (day) => addDays(day, -weekdayIndex(day));
export const weeksBetween = (from, to) => (
  (toTime(mondayOf(to)) - toTime(mondayOf(from))) / (MS_PER_DAY * DAYS_PER_WEEK));

/** 2026-12-01 → 1. 12. 2026 */
export function formatDay(day) {
  const [year, month, date] = day.split('-').map(Number);
  return `${date}. ${month}. ${year}`;
}
