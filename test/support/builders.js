// Stavebnice testovacích dat (obdoba HistoryBuilder a TestSupport z iOS testů).
let counter = 0;
export const id = (prefix = 'ID') => `${prefix}-${++counter}`;

export const makeSet = (setType, weight, reps, over = {}) => ({
  id: id('SET'), reps, weight, tag: 'normal', isImported: false, setType, targetReps: null, targetWeight: null,
  restSeconds: null, completedAt: null, source: null, updatedAt: null, durationSeconds: null, ...over,
});

export const makeEntry = (exerciseName, sets, over = {}) => ({
  id: id('ENTRY'), exerciseName, muscleGroup: 'Prsa', orderIndex: 0, categoryID: null, subgroupID: null, modifierIDs: [],
  legacyName: null, legacyMuscleGroup: null, phase: null, sets, ...over,
});

export const makeSession = (date, entries = [], over = {}) => ({
  id: id('SESSION'), date, note: '', finishedAt: `${date}T18:00:00.000Z`, healthWorkoutSavedBy: null, entries, ...over,
});

/** Trénink s jedním cvikem: sets = [[typ, váha, opakování], …] */
export const history = (date, exercise, sets, over = {}) => (
  makeSession(date, [makeEntry(exercise, sets.map((set) => makeSet(...set)), over)]));

export const repeat = (count, item) => Array.from({ length: count }, () => item);
