// Tvar stavu appky: prázdný stav, načtení z JSON, migrace mezi verzemi a souhrn.
import { dayOf, mondayOf } from './dates.js';
import { DEFAULT_NAME, FIRST_PERSON_ID, newPerson } from '../domain/people.js';
import { SCHEMA_VERSION, validateState } from './validate.js';

/** Verze 2: data po lidech. Celá dosavadní historie patří prvnímu člověku. */
function addPeople(state) {
  const own = (items) => (Array.isArray(items) ? items.map((item) => ({ ...item, personId: FIRST_PERSON_ID })) : items);
  return {
    ...state, meta: { ...state.meta, schemaVersion: 2 }, people: [newPerson(DEFAULT_NAME, 1, FIRST_PERSON_ID)],
    sessions: own(state.sessions), bodyStats: own(state.bodyStats), scoreEvents: own(state.scoreEvents), readiness: own(state.readiness),
    oneRepMax: { [FIRST_PERSON_ID]: state.oneRepMax ?? {} }, healthBaseline: { [FIRST_PERSON_ID]: state.healthBaseline ?? null },
  };
}

// Migrace podle původní verze: { 1: (state) => stav ve verzi 2 }.
const MIGRATIONS = { 1: addPeople };

export const EMPTY_SYNC = {
  enabled: false, url: '', token: '', lastPushAt: null, lastPullAt: null, includeSecretsInExport: false,
};

export function createEmptyState(now = new Date()) {
  return {
    // updatedAt null = nic uloženého, jakákoli skutečná data jsou novější
    meta: { schemaVersion: SCHEMA_VERSION, createdAt: now.toISOString(), updatedAt: null, lastExportAt: null, migratedFrom: null },
    settings: {
      colorScheme: 'dark', weightUnit: 'kg', medalTheme: 'default', showReadiness: true, showRank: true,
      exerciseInsertPosition: 'end', workoutReminder: { enabled: false, time: '15:00' },
      measurementReminder: { enabled: false, time: '07:30' }, hasSeenOnboarding: false, workoutCount: 0,
      sync: EMPTY_SYNC,
    },
    people: [newPerson(DEFAULT_NAME)],
    catalog: { categories: [], subgroups: [], modifiers: [] }, exercises: [], aliases: {},
    program: { anchorMonday: mondayOf(dayOf(now)), weeks: [] },
    dayOverrides: [], sessions: [], bodyStats: [], scoreEvents: [], readiness: [],
    healthBaseline: {}, oneRepMax: {}, flags: {},
  };
}

export function migrate(state) {
  const version = state.meta.schemaVersion;
  if (version > SCHEMA_VERSION) throw new Error('Data jsou z novější verze appky. Obnov stránku a zkus to znovu.');
  if (version === SCHEMA_VERSION) return state;
  if (!MIGRATIONS[version]) throw new Error(`Data mají neznámou verzi ${version}.`);
  return migrate(MIGRATIONS[version](state));
}

/** Zkontroluje a převede cizí data na platný stav, jinak vyhodí srozumitelnou chybu. */
export function normalizeState(raw) {
  if (!Number.isInteger(raw?.meta?.schemaVersion)) throw new Error('Tohle není záloha Gymme.');
  const state = migrate(raw);
  const errors = validateState(state);
  if (errors.length) throw new Error(`Data jsou poškozená: ${errors.slice(0, 3).join('; ')}`);
  return state;
}

export function parseState(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Soubor není platný JSON.');
  }
  return normalizeState(raw);
}

export function summarize(state) {
  const entries = state.sessions.flatMap((session) => session.entries);
  const days = state.sessions.map((session) => session.date).sort();
  return {
    sessions: state.sessions.length, entries: entries.length,
    sets: entries.reduce((count, entry) => count + entry.sets.length, 0),
    bodyStats: state.bodyStats.length, readiness: state.readiness.length, scoreEvents: state.scoreEvents.length,
    exercises: state.exercises.length, weeks: state.program.weeks.length,
    firstDay: days[0] ?? null, lastDay: days.at(-1) ?? null,
  };
}
