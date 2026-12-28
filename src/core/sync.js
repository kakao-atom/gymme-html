// Spojení s Google tabulkou přes Apps Script (apps-script/Code.gs). Zatím jen stažení stavu.
import { EMPTY_SYNC, normalizeState } from './state.js';

const TIMEOUT_MS = 60_000;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const ERRORS = { unauthorized: 'Neplatný token.' };

/** Token smí odejít jen na nasazený Apps Script, nebo na vlastní počítač při vývoji. */
export function isBackendUrl(text) {
  if (!URL.canParse(text)) return false;
  const url = new URL(text);
  if (LOCAL_HOSTS.has(url.hostname)) return true;
  return url.protocol === 'https:' && url.hostname === 'script.google.com' && url.pathname.endsWith('/exec');
}

const changedAt = ({ meta }) => (meta.updatedAt ? Date.parse(meta.updatedAt) : 0);
export const isNewer = (state, other) => changedAt(state) > changedAt(other);

export async function pullState({ url, token, fetch = globalThis.fetch }) {
  if (!isBackendUrl(url)) throw new Error('Adresa musí začínat https://script.google.com a končit /exec.');
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // bez CORS preflightu, který Apps Script neumí
      body: JSON.stringify({ token, action: 'pull' }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error('S tabulkou se nepodařilo spojit. Zkontroluj připojení a adresu.', { cause: error });
  }
  const result = await response.json().catch(() => null);
  if (!result) throw new Error('Tabulka nevrátila platnou odpověď. Zkontroluj adresu a nasazení skriptu.');
  if (!result.ok) throw new Error(ERRORS[result.error] ?? `Tabulka vrátila chybu: ${result.error}`);
  return result.state ? normalizeState(result.state) : null;
}

const withSync = (state, sync) => ({ ...state, settings: { ...state.settings, sync } });

/** Stav z tabulky + přihlašovací údaje, které zná jen tento prohlížeč. */
export function adoptRemote(state, { url, token, now = new Date() }) {
  return withSync(state, { ...EMPTY_SYNC, enabled: true, url, token, lastPullAt: now.toISOString() });
}

/** Stav ze souboru: spojení s tabulkou zůstane takové, jaké v prohlížeči je. */
export const adoptFile = (state, current) => withSync(state, current.settings.sync);

export const stripSecrets = (state) => withSync(state, { ...state.settings.sync, enabled: false, url: '', token: '' });
