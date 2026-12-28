// Zdroj: Gymme/Models/WorkoutModels.swift, Gymme/Design/Components.swift (calc1RM)
export const SET_TYPES = {
  R: { name: 'Rozehřátí', color: '#facc15', next: 'T' },
  T: { name: 'Těžká', color: '#ef4444', next: 'L' },
  L: { name: 'Lehká', color: '#34c759', next: 'D' },
  D: { name: 'Drop', color: '#a855f7', next: 'R' },
};

/** Rozehřátí: typ R, nebo starší tag „warmup“ z importu. */
export const isWarmup = (set) => set.setType === 'R' || (set.tag ?? '').toLowerCase().includes('warm');
/** Výdrž bez opakování – nepočítá se do objemu, maxima ani rekordů. */
export const isHold = (set) => set.durationSeconds != null && set.reps === 0;
export const workingSets = (entry) => entry.sets.filter((set) => !isWarmup(set));
export const strengthSets = (entry) => workingSets(entry).filter((set) => set.reps > 0 && set.weight > 0);
/** Rozehřátí vždy před pracovními sériemi. */
export const displaySets = (entry) => [...entry.sets.filter(isWarmup), ...workingSets(entry)];

/** U cviků Jednoruč se zapisuje váha jedné činky, zvedají se dvě. Ostatní se zapisují celou vahou. */
const isDumbbell = (exerciseName) => /Jednoruč/.test(exerciseName);
const DUMBBELL_COUNT = 2;
export const weightLabel = (exerciseName) => (isDumbbell(exerciseName) ? 'Kg / činka' : 'Váha (kg)');
/** Nazvedaná váha pracovních sérií všech daných cviků. */
export const volumeOf = (entries) => entries.reduce((total, entry) => (
  total + (isDumbbell(entry.exerciseName) ? DUMBBELL_COUNT : 1) * strengthSets(entry).reduce((sum, set) => sum + set.reps * set.weight, 0)), 0);

/** Dokončený trénink, nebo starší záznam bez průběžně ukládaných sérií. */
export function isFinished(session) {
  if (session.finishedAt) return true;
  if (!session.entries.length) return false;
  return !session.entries.some((entry) => entry.sets.some((set) => set.completedAt));
}

export function calc1RM(weight, reps) {
  if (!(weight > 0) || !(reps > 0)) return 0;
  return Math.trunc(reps === 1 ? weight : weight * (1 + reps / 30));
}

export const best1RM = (sets) => Math.max(0, ...sets.map((set) => calc1RM(set.weight, set.reps)));
export const sortedEntries = (session) => session.entries.toSorted((a, b) => a.orderIndex - b.orderIndex);
export const sessionOn = (sessions, day) => sessions.find((session) => session.date === day) ?? null;
