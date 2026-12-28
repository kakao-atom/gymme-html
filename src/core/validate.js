// Kontrola tvaru stavu appky (schemaVersion 2). Vrací seznam chyb, prázdný seznam = v pořádku.
export const SCHEMA_VERSION = 2;
const SET_TYPES = new Set(['R', 'T', 'L', 'D']);
const PERSONAL = ['sessions', 'bodyStats', 'scoreEvents', 'readiness'];
const ARRAYS = ['people', 'exercises', 'dayOverrides', 'sessions', 'bodyStats', 'scoreEvents', 'readiness'];
const OBJECTS = ['meta', 'settings', 'catalog', 'aliases', 'program', 'oneRepMax', 'healthBaseline', 'flags'];

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isAmount = (value) => Number.isFinite(value) && value >= 0;

export function isDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function checkUnique(items, label) {
  const seen = new Set();
  return items.flatMap(({ id }) => {
    if (!id) return [`${label}: záznam bez ID`];
    if (seen.has(id)) return [`${label}: duplicitní ID ${id}`];
    seen.add(id);
    return [];
  });
}

function checkDays(items, label, key = 'date') {
  return items.filter((item) => !isDay(item[key])).map((item) => `${label}: neplatné datum ${item[key]}`);
}

function checkSet(set) {
  return [
    ...(SET_TYPES.has(set.setType) ? [] : [`série ${set.id}: neplatný setType ${set.setType}`]),
    ...['reps', 'weight'].filter((key) => !isAmount(set[key])).map((key) => `série ${set.id}: neplatné ${key} ${set[key]}`),
  ];
}

function checkPeople(people, state) {
  const known = new Set(people.map((person) => person.id));
  const isUnknown = (id) => !known.has(id);
  const unknown = [
    ...PERSONAL.flatMap((key) => (Array.isArray(state[key]) ? state[key] : []).map((item) => item.personId)),
    ...['oneRepMax', 'healthBaseline', 'weightTargets', 'exerciseRatings'].flatMap((key) => Object.keys(state[key] ?? {}))].filter(isUnknown);
  return [
    ...(people.some((person) => !person.isArchived) ? [] : ['lidé: chybí aspoň jeden člověk']),
    ...people.filter((person) => typeof person.name !== 'string' || !person.name).map((person) => `lidé: ${person.id} nemá jméno`),
    ...[...new Set(unknown)].map((id) => `neznámý člověk ${id}`)];
}

/** Nepovinná část: { člověk: { cvik: { fáze: { weights, setOn } } } } */
function checkTargets(targets) {
  if (targets === undefined) return [];
  if (!isObject(targets)) return ['cílové váhy nejsou objekt'];
  const isValid = (target) => isDay(target?.setOn) && Array.isArray(target.weights) && target.weights.length > 0
    && target.weights.every((weight) => Number.isFinite(weight) && weight > 0);
  return Object.values(targets).flatMap((exercises) => Object.entries(exercises ?? {})).flatMap(([name, phases]) => (
    Object.entries(phases ?? {}).filter(([, target]) => !isValid(target)).map(([phase]) => `cílová váha ${name} (${phase}) je neplatná`)));
}

const isStep = (value) => Number.isInteger(value) && value >= 1 && value <= 5;

/** Nepovinná část: { člověk: { cvik: { stars, note, ratedOn } } } */
function checkRatings(ratings) {
  if (ratings === undefined) return [];
  if (!isObject(ratings)) return ['hodnocení cviků není objekt'];
  const isValid = (rating) => isDay(rating?.ratedOn) && (rating.stars === null || isStep(rating.stars)) && typeof rating.note === 'string';
  return Object.values(ratings).flatMap((exercises) => Object.entries(exercises ?? {}))
    .filter(([, rating]) => !isValid(rating)).map(([name]) => `hodnocení cviku ${name} je neplatné`);
}

function checkProgram(program) {
  if (!Array.isArray(program.weeks)) return ['program: chybí weeks'];
  if (!isDay(program.anchorMonday)) return [`program: neplatné datum ${program.anchorMonday}`];
  const isMonday = new Date(`${program.anchorMonday}T00:00:00Z`).getUTCDay() === 1;
  return isMonday ? [] : [`program: anchorMonday ${program.anchorMonday} není pondělí`];
}

export function validateState(state) {
  if (!isObject(state)) return ['stav není objekt'];
  const missing = [
    ...ARRAYS.filter((key) => !Array.isArray(state[key])),
    ...OBJECTS.filter((key) => !isObject(state[key])),
  ].map((key) => `chybí část ${key}`);

  const list = (key) => (Array.isArray(state[key]) ? state[key] : []);
  const sessions = list('sessions');
  const entries = sessions.flatMap((session) => session.entries ?? []);
  const sets = entries.flatMap((entry) => entry.sets ?? []);
  return [
    ...missing,
    ...(state.meta?.schemaVersion === SCHEMA_VERSION ? [] : [`neznámá verze ${state.meta?.schemaVersion}`]),
    ...(isObject(state.program) ? checkProgram(state.program) : []),
    ...(Array.isArray(state.people) ? [...checkUnique(state.people, 'lidé'), ...checkPeople(state.people, state)] : []),
    ...checkTargets(state.weightTargets),
    ...checkRatings(state.exerciseRatings),
    ...entries.filter((entry) => entry.effort != null && !isStep(entry.effort)).map((entry) => `cvik ${entry.id}: neplatná náročnost ${entry.effort}`),
    ...checkUnique(sessions, 'tréninky'),
    ...checkUnique(entries, 'cviky v trénincích'),
    ...checkUnique(sets, 'série'),
    ...['exercises', 'bodyStats', 'scoreEvents', 'readiness'].flatMap((key) => checkUnique(list(key), key)),
    ...['sessions', 'bodyStats', 'scoreEvents', 'readiness'].flatMap((key) => checkDays(list(key), key)),
    ...checkDays(list('dayOverrides'), 'dayOverrides', 'dateString'),
    ...sets.flatMap(checkSet),
  ];
}
