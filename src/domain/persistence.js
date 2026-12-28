// Zdroj: Gymme/Services/WorkoutPersistence.swift, Gymme/Views/WorkoutTab/WorkoutView+Actions.swift (saveWorkout, award*)
import { mondayOf } from '../core/dates.js';
import { newId } from '../core/ids.js';
import { isFilled, rowDuration } from './active-workout.js';
import { NO_COMBO } from './catalog.js';
import { parseNumber } from './format.js';
import { createResolver } from './plan.js';
import { seasonOf } from './rank.js';
import { dayStreak, isWeekPerfect } from './score.js';
import { best1RM, sessionOn, strengthSets } from './workout.js';

const SOURCE = 'web';
const STREAK_MILESTONE_DAYS = 30;
const CHANGE_KEYS = ['reps', 'weight', 'setType', 'restSeconds', 'completedAt', 'durationSeconds'];

/** Série beze změny si nechá původní `updatedAt` a `source`. */
function toSet(row, existing, now) {
  const base = existing ?? { id: row.id, isImported: false, source: null, updatedAt: null, completedAt: null };
  const next = {
    ...base, reps: Number(row.reps) || 0, weight: parseNumber(row.weight) ?? 0, durationSeconds: rowDuration(row), tag: row.tag,
    setType: row.setType, targetReps: row.targetReps, targetWeight: row.targetWeight, restSeconds: row.restSeconds,
    completedAt: row.isCompletedAtBackfilled ? base.completedAt : row.completedAt ?? base.completedAt,
  };
  const isChanged = !base.updatedAt || CHANGE_KEYS.some((key) => next[key] !== base[key]);
  return isChanged ? { ...next, source: SOURCE, updatedAt: now.toISOString() } : next;
}

function toEntry(card, orderIndex, existing, now) {
  const sets = new Map((existing?.sets ?? []).map((set) => [set.id, set]));
  return {
    id: card.id, exerciseName: card.name, muscleGroup: card.muscleGroup, orderIndex, ...NO_COMBO, ...card.combo,
    legacyName: card.legacyName, legacyMuscleGroup: card.legacyMuscleGroup, phase: card.phase, ...(card.effort ? { effort: card.effort } : {}),
    sets: card.sets.filter(isFilled).map((row) => toSet(row, sets.get(row.id), now)),
  };
}

const newSession = (date, groupId) => ({ id: newId(), date, groupId, note: '', finishedAt: null, healthWorkoutSavedBy: null, entries: [] });

function putSession(state, session) {
  const isKnown = state.sessions.some((other) => other.id === session.id);
  return { ...state, sessions: isKnown ? state.sessions.map((other) => (other.id === session.id ? session : other)) : [...state.sessions, session] };
}

/** Cviky, o kterých obrazovka neví (přišly z jiného zařízení). Bez seznamu odebraných platí jen karty. */
function foreignEntries(entries, cards, removedIds) {
  if (!removedIds) return [];
  const known = new Set([...removedIds, ...cards.map((card) => card.id)]);
  return entries.filter((entry) => !known.has(entry.id));
}

/**
 * Srovná trénink dne s kartami na obrazovce. Prázdné karty se neukládají.
 * groupId = společný trénink víc lidí; removedIds = cviky, které uživatel z tréninku odebral.
 */
export function persistCards(state, { day, cards, now, groupId = null, removedIds = null }) {
  const session = sessionOn(state.sessions, day) ?? newSession(day, groupId);
  const existing = new Map(session.entries.map((entry) => [entry.id, entry]));
  const entries = cards.map((card, index) => toEntry(card, index, existing.get(card.id), now)).filter((entry) => entry.sets.length);
  const foreign = foreignEntries(session.entries, cards, removedIds).map((entry, index) => ({ ...entry, orderIndex: cards.length + index }));
  return putSession(state, { ...session, entries: [...entries, ...foreign] });
}

const addEvent = (state, type, date, metadata = null) => (
  { ...state, scoreEvents: [...state.scoreEvents, { id: newId(), type, date, metadata }] });

/** Nejlepší odhad maxima cviku před daným dnem. */
const previousBest = (sessions, name, day) => best1RM(sessions.filter((session) => session.date < day)
  .flatMap((session) => session.entries).filter((entry) => entry.exerciseName === name).flatMap(strengthSets));

function awardRecords(state, day) {
  return sessionOn(state.sessions, day).entries.reduce((current, entry) => {
    const previous = previousBest(state.sessions, entry.exerciseName, day);
    const metadata = JSON.stringify({ exercise: entry.exerciseName });
    const isAwarded = current.scoreEvents.some((event) => event.type === 'pr_achieved' && event.date === day && event.metadata === metadata);
    const isRecord = previous > 0 && best1RM(strengthSets(entry)) > previous;
    return isRecord && !isAwarded ? addEvent(current, 'pr_achieved', day, metadata) : current;
  }, state);
}

function awardPerfectWeek(state, day, today, resolver) {
  const isAwarded = state.scoreEvents.some((event) => event.type === 'perfect_week' && mondayOf(event.date) === mondayOf(day));
  if (isAwarded || !isWeekPerfect({ day, sessions: state.sessions, resolver, today })) return state;
  return addEvent(state, 'perfect_week', day);
}

function awardStreak(state, day, today, resolver) {
  const { start } = seasonOf(today);
  const isAwarded = state.scoreEvents.some((event) => event.type === 'streak_milestone' && event.date >= start);
  if (isAwarded || dayStreak({ sessions: state.sessions, resolver, today }) < STREAK_MILESTONE_DAYS) return state;
  return addEvent(state, 'streak_milestone', day, JSON.stringify({ days: STREAK_MILESTONE_DAYS }));
}

/** „Uložit trénink“: uloží karty, označí trénink za dokončený a připíše body (při úpravě hotového ne znovu). */
export function finishWorkout(state, { day, today, cards, now, isEditing, groupId, removedIds }) {
  const finished = cards.map((card) => ({
    ...card, sets: card.sets.map((row) => (isFilled(row) && !row.completedAt ? { ...row, completedAt: now.toISOString() } : row)) }));
  const saved = persistCards(state, { day, cards: finished, now, groupId, removedIds });
  const session = sessionOn(saved.sessions, day);
  const closed = putSession(saved, { ...session, finishedAt: session.finishedAt ?? now.toISOString() });
  const counted = isEditing ? closed : {
    ...addEvent(closed, 'workout_completed', day),
    settings: { ...closed.settings, workoutCount: (closed.settings.workoutCount ?? 0) + 1 } };
  const resolver = createResolver(state);
  return awardStreak(awardPerfectWeek(awardRecords(counted, day), day, today, resolver), day, today, resolver);
}
