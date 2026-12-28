// Zdroj: Gymme/Services/ScoreService.swift, Gymme/Services/StreakService.swift
import { addDays, mondayOf } from '../core/dates.js';
import { seasonOf } from './rank.js';

const POINTS = { workout_completed: 10, pr_achieved: 25, perfect_week: 50, streak_milestone: 100 };
const STREAK_LOOKBACK_DAYS = 365;
// iOS počítá bez omezení; plán bez jediného tréninku by se zacyklil.
const STREAK_LOOKBACK_WEEKS = 520;

const trainedDays = (sessions) => new Set(sessions.map((session) => session.date));
const range = (count) => Array.from({ length: count }, (_, index) => index);

/** První vynechaný trénink je zdarma, druhý za sebou −5, každý další −10. */
export function missedPenalty({ sessions, resolver, since, today }) {
  const trained = trainedDays(sessions);
  let penalty = 0;
  let missed = 0;
  for (let day = since; day < today; day = addDays(day, 1)) {
    if (!resolver.isPlanned(day)) continue;
    missed = trained.has(day) ? 0 : missed + 1;
    if (missed === 2) penalty += 5;
    if (missed > 2) penalty += 10;
  }
  return penalty ? -penalty : 0;
}

export function currentScore({ events, sessions, resolver, today }) {
  const { start, end } = seasonOf(today);
  const earned = events.filter((event) => event.date >= start && event.date < end)
    .reduce((sum, event) => sum + (POINTS[event.type] ?? 0), 0);
  return Math.max(0, earned + missedPenalty({ sessions, resolver, since: start, today }));
}

/** Všechny plánované dny týdne (do dneška) jsou odcvičené. */
export function isWeekPerfect({ day, sessions, resolver, today }) {
  const trained = trainedDays(sessions);
  const monday = mondayOf(day);
  return range(7).map((index) => addDays(monday, index))
    .every((date) => date > today || !resolver.isPlanned(date) || trained.has(date));
}

/** Počet plánovaných tréninků odcvičených za sebou; neodcvičený dnešek sérii neruší. */
export function dayStreak({ sessions, resolver, today }) {
  const trained = trainedDays(sessions);
  let streak = 0;
  for (const offset of range(STREAK_LOOKBACK_DAYS)) {
    const day = addDays(today, -offset);
    if (!resolver.isPlanned(day)) continue;
    if (trained.has(day)) streak += 1;
    else if (day !== today) break;
  }
  return streak;
}

/** Počet týdnů za sebou bez vynechaného tréninku. */
export function currentStreak({ sessions, resolver, today }) {
  const firstMissed = range(STREAK_LOOKBACK_WEEKS)
    .findIndex((offset) => !isWeekPerfect({ day: addDays(today, -7 * offset), sessions, resolver, today }));
  return firstMissed === -1 ? STREAK_LOOKBACK_WEEKS : firstMissed;
}

export function missedDayPenalty(consecutiveMissed) {
  if (consecutiveMissed < 2) return 0;
  return consecutiveMissed === 2 ? -5 : -10 * (consecutiveMissed - 1);
}
