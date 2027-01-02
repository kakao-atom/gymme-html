// Soukromý odkaz (QR kód), který připojí tabulku bez zadávání. Údaje jsou za „#“, takže je prohlížeč neposílá na server.
// Odkaz nesmí do repozitáře: kdo ho má, vidí a může měnit data všech.
import { isBackendUrl } from './sync.js';

const [URL_KEY, TOKEN_KEY, PERSON_KEY] = ['tabulka', 'token', 'clovek'];

/** S `personId` odkaz rovnou určí, komu zařízení patří. */
export const createSetupLink = (page, { url, token, personId }) => (
  `${page}#${new URLSearchParams({ [URL_KEY]: url, [TOKEN_KEY]: token, ...(personId ? { [PERSON_KEY]: personId } : {}) })}`);

/** Odkaz pro konkrétního člověka na appku otevřenou na adrese `href`. */
export function personLink(href, { url, token }, personId) {
  if (href.startsWith('file:')) throw new Error('Otevři Gymme z webu, ne z uložené kopie.');
  return createSetupLink(href.split('#')[0], { url, token, personId });
}

/** Spojení z odkazu, nebo null. */
export function readSetupLink(hash) {
  const values = new URLSearchParams(hash.replace(/^#/, ''));
  const [url, token, personId] = [values.get(URL_KEY), values.get(TOKEN_KEY), values.get(PERSON_KEY)];
  return url && token && isBackendUrl(url) ? { url, token, ...(personId ? { personId } : {}) } : null;
}

/** Spojení z celého odkazu, ať přišel ze schránky, ze souboru nebo z pole pro adresu. Jinak null. */
export function parseSetupText(text) {
  const start = text.indexOf('#');
  return start < 0 ? null : readSetupLink(text.slice(start).trim());
}

/**
 * Připojí appku podle odkazu a smaže ho z adresy. Když se spojení nepovede, zůstane, aby stačilo stránku obnovit.
 * V prohlížeči na iPhonu osobní odkaz zůstává v adrese i po připojení a ukáže se návod (`guide`, ten appku i připojí):
 * přidáním na plochu se odkaz uloží do ikony. Ta ho pak předává při každém spuštění,
 * proto ho připojená nebo ručně odpojená appka z plochy tiše zahodí.
 */
export async function openSetupLink({ hash, sync, place = 'browser', connect, clear, notify, guide }) {
  const connection = readSetupLink(hash);
  if (!connection) return;
  const isIcon = place === 'homescreen';
  const isGuided = place === 'apple-browser' && Boolean(connection.personId);
  if (sync.enabled) {
    const isSame = sync.url === connection.url && sync.token === connection.token;
    if (isGuided && isSame) {
      guide(connection);
      return;
    }
    clear();
    if (!isSame && !isIcon) notify('Appka už je připojená k jiné tabulce. Nejdřív ji v Nastavení odpoj.');
    return;
  }
  if (isIcon && sync.isLinkIgnored) {
    clear();
    return;
  }
  if (isGuided) {
    guide(connection);
    return;
  }
  try {
    await connect(connection);
    clear();
  } catch (error) {
    notify(`Tabulka se nepřipojila. ${error.message} Potom ${isIcon ? 'appku zavři a otevři znovu' : 'stránku obnov'}.`);
  }
}
