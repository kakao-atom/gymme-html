// Převod stavu appky na řádky čitelných listů v Google tabulce (sloupce viz apps-script/Code.gs).
const SECONDS_PER_HOUR = 3600;

// Zdroj: Gymme/Models/WorkoutModels.swift (isWarmup, workingSets, strengthSets)
const isWarmup = (set) => set.setType === 'R' || set.tag.toLowerCase().includes('warm');
const isStrength = (set) => !isWarmup(set) && set.reps > 0 && set.weight > 0;

// Listy mají jeden řádek na den. Další záznam ve stejném dni dostane pořadové číslo.
function withDayIds(rows, prefix) {
  return rows.map((row, index) => {
    const order = rows.slice(0, index).filter((other) => other.date === row.date).length + 1;
    return { ...row, id: `${prefix}-${row.date}${order > 1 ? `-${order}` : ''}` };
  });
}

function sessionRow(session, fallback) {
  const sets = session.entries.flatMap((entry) => entry.sets);
  return {
    id: session.id, date: session.date, note: session.note, finishedAt: session.finishedAt,
    healthWorkoutSavedBy: session.healthWorkoutSavedBy,
    exerciseCount: session.entries.length,
    setCount: sets.filter((set) => !isWarmup(set)).length,
    volumeKg: sets.filter(isStrength).reduce((sum, set) => sum + set.reps * set.weight, 0),
    updatedAt: session.finishedAt ?? fallback,
  };
}

function setRows(session, fallback) {
  return session.entries.flatMap((entry) => entry.sets.map((set, setOrder) => ({
    id: set.id, sessionId: session.id, entryId: entry.id, date: session.date,
    exerciseName: entry.exerciseName, muscleGroup: entry.muscleGroup, entryOrder: entry.orderIndex,
    phase: entry.phase, setOrder, setType: set.setType, reps: set.reps, weight: set.weight,
    durationSeconds: set.durationSeconds, targetReps: set.targetReps, targetWeight: set.targetWeight,
    restSeconds: set.restSeconds, completedAt: set.completedAt, source: set.source, isImported: set.isImported,
    updatedAt: set.updatedAt ?? session.finishedAt ?? fallback,
  })));
}

function readinessRow({ date, score, band, inputs, tipText, createdAt }) {
  return {
    date, score, band, hrv: inputs.hrvValue, restingHR: inputs.restingHR,
    sleepHours: inputs.sleepDuration == null ? null : inputs.sleepDuration / SECONDS_PER_HOUR,
    steps: inputs.stepCount, symptoms: inputs.activeSymptoms.join(', '), tip: tipText, updatedAt: createdAt,
  };
}

export function flatten(state) {
  const fallback = state.meta.createdAt;
  const body = state.bodyStats.map(({ date, weight, waist, note, isImported, createdAt }) => (
    { date, weight, waist, note, isImported, updatedAt: createdAt }));
  const days = state.dayOverrides.map(({ dateString, ...rest }) => ({ ...rest, date: dateString, updatedAt: fallback }));
  return {
    sessions: state.sessions.map((session) => sessionRow(session, fallback)),
    sets: state.sessions.flatMap((session) => setRows(session, fallback)),
    body: withDayIds(body, 'body'),
    days: withDayIds(days, 'day'),
    readiness: withDayIds(state.readiness.map(readinessRow), 'ready'),
    score: state.scoreEvents.map((event) => ({ ...event, updatedAt: fallback })),
  };
}
