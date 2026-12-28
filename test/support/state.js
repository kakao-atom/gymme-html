// Nejmenší platný stav appky pro testy.
export function makeState(updatedAt = '2026-12-28T10:00:00.000Z', over = {}) {
  return {
    meta: { schemaVersion: 1, createdAt: '2026-12-01T10:00:00.000Z', updatedAt, lastExportAt: null, migratedFrom: null },
    settings: { sync: { enabled: false, url: '', token: '', lastPushAt: null, lastPullAt: null, includeSecretsInExport: false } },
    catalog: { categories: [], subgroups: [], modifiers: [] }, exercises: [], aliases: {},
    program: { anchorMonday: '2026-10-26', weeks: [] }, dayOverrides: [], sessions: [], bodyStats: [], scoreEvents: [],
    readiness: [], healthBaseline: null, oneRepMax: {}, flags: {}, ...over,
  };
}
