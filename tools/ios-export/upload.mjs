// Nahraje převedenou historii do Google tabulky a zpětným stažením ověří, že je celá.
// Použití: node --env-file=.env.local tools/ios-export/upload.mjs [--replace]
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { flatten } from '../../src/core/flatten.js';
import { normalizeState } from '../../src/core/state.js';
import { FIRST_PERSON_ID } from '../../src/domain/people.js';

const STATE_FILE = fileURLToPath(new URL('./out/gymme-state.json', import.meta.url));
const TIMEOUT_MS = 60_000;

async function call({ url, token, fetch }, payload) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token, ...payload }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    throw new Error(`Backend nevrátil JSON (HTTP ${response.status})`);
  }
  if (!result.ok) throw new Error(`Backend odmítl ${payload.action}: ${result.error}`);
  return result;
}

/**
 * Záloha z telefonu nahradí společné věci a historii prvního člověka. Co je jen v tabulce, zůstane:
 * data ostatních lidí a dny prvního člověka, které telefon nemá (zapsané už na webu).
 */
export function mergePhone(phone, table) {
  if (!table) return phone;
  const keep = (key, keyOf) => {
    const known = new Set(phone[key].map(keyOf));
    const ids = new Set(phone[key].map((item) => item.id));
    return [...phone[key], ...table[key].filter((item) => !ids.has(item.id) && (item.personId !== FIRST_PERSON_ID || !known.has(keyOf(item))))];
  };
  const names = new Set(phone.exercises.map((exercise) => exercise.name));
  const { [FIRST_PERSON_ID]: maxes, ...otherMaxes } = table.oneRepMax;
  const { [FIRST_PERSON_ID]: baseline, ...otherBaselines } = table.healthBaseline;
  return {
    ...phone, people: table.people, settings: table.settings,
    sessions: keep('sessions', (item) => item.date), bodyStats: keep('bodyStats', (item) => item.date), readiness: keep('readiness', (item) => item.date),
    scoreEvents: keep('scoreEvents', (item) => `${item.date}|${item.type}|${item.metadata ?? ''}`),
    exercises: [...phone.exercises, ...table.exercises.filter((exercise) => !names.has(exercise.name) && !phone.exercises.some((other) => other.id === exercise.id))],
    oneRepMax: { ...phone.oneRepMax, ...otherMaxes }, healthBaseline: { ...phone.healthBaseline, ...otherBaselines },
    ...(table.weightTargets ? { weightTargets: table.weightTargets } : {}),
    ...(table.exerciseRatings ? { exerciseRatings: table.exerciseRatings } : {}),
    meta: { ...phone.meta, updatedAt: new Date(Math.max(Date.parse(phone.meta.updatedAt), Date.parse(table.meta.updatedAt) + 1)).toISOString() },
  };
}

export async function upload({ state: raw, url, token, replace = false, fetch = globalThis.fetch }) {
  const phone = normalizeState(raw);

  const backend = { url, token, fetch };
  const existing = (await call(backend, { action: 'pull' })).state;
  if (existing && !replace) {
    throw new Error(`V tabulce už jsou data z ${existing.meta?.updatedAt}. Doplnit do nich telefon jde jen s --replace.`);
  }
  const state = normalizeState(mergePhone(phone, existing && normalizeState(existing)));
  const tables = flatten(state);
  await call(backend, { action: 'rebuild', base: existing?.meta?.updatedAt ?? null, tables, state });

  const stored = (await call(backend, { action: 'pull' })).state;
  if (!isDeepStrictEqual(stored, state)) throw new Error('Stav v tabulce se neshoduje s odeslaným.');
  return Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { GYMME_SYNC_URL: url, GYMME_SYNC_TOKEN: token } = process.env;
  if (!url || !token) throw new Error('V .env.local chybí GYMME_SYNC_URL nebo GYMME_SYNC_TOKEN');
  const state = JSON.parse(await readFile(STATE_FILE, 'utf8'));
  console.log('Nahráno a ověřeno, řádky:', await upload({ state, url, token, replace: process.argv.includes('--replace') }));
}
