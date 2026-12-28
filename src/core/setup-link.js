// Soukromý odkaz (QR kód), který připojí tabulku bez zadávání. Údaje jsou za „#“, takže je prohlížeč neposílá na server.
// Odkaz nesmí do repozitáře: kdo ho má, vidí a může měnit data všech.
import { isBackendUrl } from './sync.js';

const [URL_KEY, TOKEN_KEY] = ['tabulka', 'token'];

export const createSetupLink = (page, { url, token }) => `${page}#${new URLSearchParams({ [URL_KEY]: url, [TOKEN_KEY]: token })}`;

/** Spojení z odkazu, nebo null. */
export function readSetupLink(hash) {
  const values = new URLSearchParams(hash.replace(/^#/, ''));
  const [url, token] = [values.get(URL_KEY), values.get(TOKEN_KEY)];
  return url && token && isBackendUrl(url) ? { url, token } : null;
}

/** Spojení z celého odkazu, ať přišel ze schránky, ze souboru nebo z pole pro adresu. Jinak null. */
export function parseSetupText(text) {
  const start = text.indexOf('#');
  return start < 0 ? null : readSetupLink(text.slice(start).trim());
}

/** Připojí appku podle odkazu a smaže ho z adresy. Když se spojení nepovede, zůstane, aby stačilo stránku obnovit. */
export async function openSetupLink({ hash, sync, connect, clear, notify }) {
  const connection = readSetupLink(hash);
  if (!connection) return;
  if (sync.enabled) {
    clear();
    const isSame = sync.url === connection.url && sync.token === connection.token;
    if (!isSame) notify('Appka už je připojená k jiné tabulce. Nejdřív ji v Nastavení odpoj.');
    return;
  }
  try {
    await connect(connection);
    clear();
  } catch (error) {
    notify(`Tabulka se nepřipojila. ${error.message} Potom stránku obnov.`);
  }
}
