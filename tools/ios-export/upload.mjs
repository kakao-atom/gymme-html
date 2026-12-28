// Nahraje převedenou historii do Google tabulky a zpětným stažením ověří, že je celá.
// Použití: node --env-file=.env.local tools/ios-export/upload.mjs [--replace]
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { flatten } from '../../src/core/flatten.js';
import { validateState } from '../../src/core/validate.js';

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

export async function upload({ state, url, token, replace = false, fetch = globalThis.fetch }) {
  const errors = validateState(state);
  if (errors.length) throw new Error(`Stav není platný:\n${errors.join('\n')}`);

  const backend = { url, token, fetch };
  const existing = (await call(backend, { action: 'pull' })).state;
  if (existing && !replace) {
    throw new Error(`V tabulce už jsou data z ${existing.meta?.updatedAt}. Přepsat je jde jen s --replace.`);
  }
  const tables = flatten(state);
  await call(backend, { action: 'rebuild', tables, state });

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
