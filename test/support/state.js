const PEOPLE = [{ id: 'P1', name: 'Já', color: 1, isArchived: false }];
const PERSONAL = ['sessions', 'bodyStats', 'scoreEvents', 'readiness'];

/** Stav ze starší verze appky, kdy ještě lidé nebyli. */
export function makeV1State(over = {}) {
  const { people, ...state } = makeState();
  return { ...state, meta: { ...state.meta, schemaVersion: 1 }, healthBaseline: null, ...over };
}

// Nejmenší platný stav appky pro testy. Záznamy bez člověka dostanou P1.
export function makeState(updatedAt = '2026-12-28T10:00:00.000Z', over = {}) {
  const tagged = Object.fromEntries(PERSONAL.filter((key) => Array.isArray(over[key]))
    .map((key) => [key, over[key].map((item) => ({ personId: 'P1', ...item }))]));
  return {
    people: PEOPLE,
    meta: { schemaVersion: 2, createdAt: '2026-12-01T10:00:00.000Z', updatedAt, lastExportAt: null, migratedFrom: null },
    settings: { sync: { enabled: false, url: '', token: '', lastPushAt: null, lastPullAt: null, includeSecretsInExport: false } },
    catalog: { categories: [], subgroups: [], modifiers: [] }, exercises: [], aliases: {},
    program: { anchorMonday: '2026-10-26', weeks: [] }, dayOverrides: [], sessions: [], bodyStats: [], scoreEvents: [],
    readiness: [], healthBaseline: {}, oneRepMax: {}, flags: {}, ...over, ...tagged,
  };
}
