// Spojení s Google tabulkou přes Apps Script (apps-script/Code.gs). Průběh synchronizace řídí sync-engine.js.
import { EMPTY_SYNC, normalizeState } from './state.js';

const TIMEOUT_MS = 60_000;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const ERRORS = {
  unauthorized: 'Neplatný token.', conflict: 'Tabulku mezitím změnilo jiné zařízení. Zkus to znovu.',
  old_client: 'Appka je ve staré verzi. Obnov stránku.',
};

/** Token smí odejít jen na nasazený Apps Script, nebo na vlastní počítač při vývoji. */
export function isBackendUrl(text) {
  if (!URL.canParse(text)) return false;
  const url = new URL(text);
  if (LOCAL_HOSTS.has(url.hostname)) return true;
  return url.protocol === 'https:' && url.hostname === 'script.google.com' && url.pathname.endsWith('/exec');
}

const changedAt = ({ meta }) => (meta.updatedAt ? Date.parse(meta.updatedAt) : 0);
export const isNewer = (state, other) => changedAt(state) > changedAt(other);

/** Jedno volání skriptu v tabulce. Vrátí odpověď, nebo vyhodí srozumitelnou chybu. */
export async function callBackend({ url, token, fetch = globalThis.fetch }, request) {
  if (!isBackendUrl(url)) throw new Error('Adresa musí začínat https://script.google.com a končit /exec.');
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // bez CORS preflightu, který Apps Script neumí
      body: JSON.stringify({ token, ...request }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error('S tabulkou se nepodařilo spojit. Zkontroluj připojení a adresu.', { cause: error });
  }
  const result = await response.json().catch(() => null);
  if (!result) throw new Error('Tabulka nevrátila platnou odpověď. Zkontroluj adresu a nasazení skriptu.');
  if (!result.ok) throw Object.assign(new Error(ERRORS[result.error] ?? `Tabulka vrátila chybu: ${result.error}`), { code: result.error });
  return result;
}

/** known = verze, kterou zařízení už má. api 1 = skript v tabulce ještě neumí hlídat souběh víc zařízení. */
export async function pullChanges(connection, known = null) {
  const { state, unchanged = false, api = 1 } = await callBackend(connection, { action: 'pull', ...(known ? { known } : {}) });
  return { api, isUnchanged: unchanged, state: state ? normalizeState(state) : null };
}
export const pullState = async (connection) => (await pullChanges(connection)).state;

const withSync = (state, sync) => ({ ...state, settings: { ...state.settings, sync } });

/** Data z tabulky + nastavení a přihlašovací údaje tohoto prohlížeče. */
export function adoptRemote(state, current, { url, token, now = new Date() }) {
  return withSync({ ...state, settings: current.settings }, { ...EMPTY_SYNC, enabled: true, url, token, lastPullAt: now.toISOString() });
}

/** Stav ze souboru: spojení s tabulkou zůstane takové, jaké v prohlížeči je. */
export const adoptFile = (state, current) => withSync(state, current.settings.sync);

export const stripSecrets = (state) => withSync(state, { ...state.settings.sync, enabled: false, url: '', token: '' });
