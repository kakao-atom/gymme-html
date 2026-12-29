// Lidé v appce. Data každého člověka se čtou i zapisují jen přes `personView` a `changeAs`,
// aby se do návrhů vah, maxim a rekordů nemohly přimíchat hodnoty někoho jiného.
import { newId } from '../core/ids.js';

/** Člověk, kterému patří historie z doby, kdy appka lidi neznala. Musí být na všech zařízeních stejný. */
export const FIRST_PERSON_ID = 'P1';
export const DEFAULT_NAME = 'Já';
export const COLOR_COUNT = 8;
/** Volba „Všichni (společný tablet)“ místo jednoho člověka. */
export const SHARED = 'shared';
const MAX_NAME_LENGTH = 20;
const LISTS = ['sessions', 'bodyStats', 'scoreEvents', 'readiness'];

export const newPerson = (name, color = 1, id = newId()) => ({ id, name, color, isArchived: false });
export const activePeople = (state) => state.people.filter((person) => !person.isArchived);
export const personName = (state, personId) => state.people.find((person) => person.id === personId)?.name ?? '?';
/** Iniciála, při shodě s někým jiným doplněná o první písmeno, kterým se jména liší. */
export function personInitials(person, people) {
  const lettersOf = ({ name }) => [...name.toLowerCase()];
  const [letters, name] = [lettersOf(person), [...person.name]];
  const first = name[0].toUpperCase();
  const others = people.filter((other) => other.id !== person.id && !other.isArchived).map(lettersOf).filter((other) => other[0] === letters[0]);
  if (!others.length) return first;
  const index = letters.findIndex((letter, at) => at > 0 && letter !== ' ' && others.every((other) => other[at] !== letter));
  return index < 0 ? first : first + name[index];
}
export const personColor = (person) => `var(--series-${person.color})`;

/** Stav z pohledu jednoho člověka: jeho záznamy, maxima a normál, společný program a knihovna. */
export function personView(state, personId) {
  const { [personId]: weightTargets = {}, ...othersTargets } = state.weightTargets ?? {};
  const lists = LISTS.map((key) => [key, state[key].filter((item) => item.personId === personId)]);
  return {
    ...state, ...Object.fromEntries(lists),
    oneRepMax: state.oneRepMax[personId] ?? {}, healthBaseline: state.healthBaseline[personId] ?? null,
    weightTargets, weightTips: Object.values(othersTargets) };
}

/** Provede změnu nad pohledem jednoho člověka a vrátí ji do společného stavu. Cílové váhy se tudy nemění. */
export function changeAs(state, personId, change) {
  const view = personView(state, personId);
  const { weightTargets, weightTips, ...next } = change(view);
  const lists = LISTS.map((key) => [key, next[key] === view[key] ? state[key] : [
    ...state[key].filter((item) => item.personId !== personId),
    ...next[key].map((item) => (item.personId === personId ? item : { ...item, personId }))]]);
  return {
    ...next, ...(state.weightTargets ? { weightTargets: state.weightTargets } : {}), ...Object.fromEntries(lists),
    oneRepMax: next.oneRepMax === view.oneRepMax ? state.oneRepMax : { ...state.oneRepMax, [personId]: next.oneRepMax },
    healthBaseline: next.healthBaseline === view.healthBaseline ? state.healthBaseline : { ...state.healthBaseline, [personId]: next.healthBaseline } };
}

function checkName(state, text, exceptId = null) {
  const name = text.trim().slice(0, MAX_NAME_LENGTH);
  if (!name) throw new Error('Zadej jméno.');
  if (state.people.some((person) => person.id !== exceptId && person.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} už tu je.`);
  return name;
}

export function addPerson(state, text) {
  const used = new Set(state.people.map((person) => person.color));
  const free = Array.from({ length: COLOR_COUNT }, (_, index) => index + 1).find((color) => !used.has(color));
  return { ...state, people: [...state.people, newPerson(checkName(state, text), free ?? (state.people.length % COLOR_COUNT) + 1)] };
}

/** Víc jmen oddělených čárkou najednou. Koho už appka zná, toho vynechá. */
export function addPeople(state, text) {
  const names = text.split(',').map((name) => name.trim()).filter(Boolean);
  if (names.length < 2) return addPerson(state, names[0] ?? '');
  const isKnown = (current, name) => current.people.some((person) => person.name.toLowerCase() === name.slice(0, MAX_NAME_LENGTH).toLowerCase());
  const next = names.reduce((current, name) => (isKnown(current, name) ? current : addPerson(current, name)), state);
  if (next === state) throw new Error('Všichni už tu jsou.');
  return next;
}

const patchPerson = (state, personId, patch) => (
  { ...state, people: state.people.map((person) => (person.id === personId ? { ...person, ...patch } : person)) });
export const renamePerson = (state, personId, text) => patchPerson(state, personId, { name: checkName(state, text, personId) });
export const recolorPerson = (state, personId, color) => patchPerson(state, personId, { color });
export function archivePerson(state, personId, isArchived) {
  if (isArchived && activePeople(state).every((person) => person.id === personId)) throw new Error('V appce musí zůstat aspoň jeden člověk.');
  return patchPerson(state, personId, { isArchived });
}

/** Komu patří tohle zařízení. Na společném tabletu nikomu (null). */
export function deviceOf(state) {
  const { isShared = false, personId = null } = state.settings.device ?? {};
  const active = activePeople(state);
  if (isShared && active.length > 1) return { isShared, personId: null };
  return { isShared: false, personId: (active.find((person) => person.id === personId) ?? active[0]).id };
}

/** Určí, komu patří tohle zařízení: ID člověka, nebo SHARED. */
export function setDevice(state, value) {
  const { device } = state.settings;
  const next = value === SHARED ? { ...device, isShared: true, personId: null } : { ...device, isShared: false, personId: value };
  return { ...state, settings: { ...state.settings, device: next } };
}

/** Po připojení: musí se appka zeptat, komu zařízení patří? `personId` = člověk z odkazu, pokud v něm byl. */
export function needsOwner(state, personId) {
  const active = activePeople(state);
  return personId ? active.every((person) => person.id !== personId) : active.length > 1;
}

/** Čí data ukazují Grafy, Historie a ostatní obrazovky. `chosen` = přepnutí platné do zavření appky. */
export function viewedPersonId(state, chosen) {
  const { isShared, personId } = deviceOf(state);
  const active = activePeople(state);
  const wanted = isShared ? state.settings.device.viewId : chosen;
  return (active.find((person) => person.id === wanted) ?? active.find((person) => person.id === personId) ?? active[0]).id;
}
