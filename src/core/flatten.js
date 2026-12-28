// Převod stavu appky na řádky čitelných listů v Google tabulce (sloupce viz apps-script/Code.gs).
import { FIRST_PERSON_ID } from '../domain/people.js';
import { strengthSets, volumeOf, workingSets } from '../domain/workout.js';

const SECONDS_PER_HOUR = 3600;

// Listy mají jeden řádek na člověka a den. Další záznam ve stejném dni dostane pořadové číslo.
// První člověk má ID bez přípony, aby seděly řádky z doby, kdy appka lidi neznala.
function withDayIds(rows, prefix) {
  const counts = new Map();
  return rows.map(({ personId = FIRST_PERSON_ID, ...row }) => {
    const key = `${prefix}-${row.date}${personId === FIRST_PERSON_ID ? '' : `-${personId}`}`;
    const order = (counts.get(key) ?? 0) + 1;
    counts.set(key, order);
    return { ...row, id: `${key}${order > 1 ? `-${order}` : ''}` };
  });
}

function sessionRow(session, person, fallback) {
  return {
    id: session.id, date: session.date, note: session.note, finishedAt: session.finishedAt,
    healthWorkoutSavedBy: session.healthWorkoutSavedBy,
    exerciseCount: session.entries.length,
    setCount: session.entries.flatMap(workingSets).length,
    volumeKg: volumeOf(session.entries.flatMap(strengthSets)), person,
    updatedAt: session.finishedAt ?? fallback,
  };
}

function setRows(session, person, fallback) {
  return session.entries.flatMap((entry) => entry.sets.map((set, setOrder) => ({
    id: set.id, sessionId: session.id, entryId: entry.id, date: session.date,
    exerciseName: entry.exerciseName, muscleGroup: entry.muscleGroup, entryOrder: entry.orderIndex,
    phase: entry.phase, setOrder, setType: set.setType, reps: set.reps, weight: set.weight,
    durationSeconds: set.durationSeconds, targetReps: set.targetReps, targetWeight: set.targetWeight,
    restSeconds: set.restSeconds, completedAt: set.completedAt, source: set.source, isImported: set.isImported, person,
    updatedAt: set.updatedAt ?? session.finishedAt ?? fallback,
  })));
}

function readinessRow({ personId, date, score, band, inputs, tipText, createdAt }) {
  return {
    personId, date, score, band, hrv: inputs.hrvValue, restingHR: inputs.restingHR,
    sleepHours: inputs.sleepDuration == null ? null : inputs.sleepDuration / SECONDS_PER_HOUR,
    steps: inputs.stepCount, symptoms: inputs.activeSymptoms.join(', '), tip: tipText, updatedAt: createdAt,
  };
}

export function flatten(state) {
  const fallback = state.meta.createdAt;
  const names = new Map(state.people.map((person) => [person.id, person.name]));
  const named = (item) => ({ person: names.get(item.personId) ?? '' });
  const body = state.bodyStats.map(({ personId, date, weight, waist, note, isImported, createdAt }) => (
    { personId, ...named({ personId }), date, weight, waist, note, isImported, updatedAt: createdAt }));
  const days = state.dayOverrides.map(({ dateString, ...rest }) => ({ ...rest, date: dateString, updatedAt: fallback }));
  return {
    sessions: state.sessions.map((session) => sessionRow(session, named(session).person, fallback)),
    sets: state.sessions.flatMap((session) => setRows(session, named(session).person, fallback)),
    body: withDayIds(body, 'body'),
    days: withDayIds(days, 'day'),
    readiness: withDayIds(state.readiness.map((item) => ({ ...readinessRow(item), ...named(item) })), 'ready'),
    score: state.scoreEvents.map(({ personId, ...event }) => ({ ...event, ...named({ personId }), updatedAt: fallback })),
  };
}
