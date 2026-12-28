// Export dat do souboru. Adresa tabulky a token se do něj nikdy nedostanou.
import { stripSecrets } from './sync.js';

export const exportJson = (state) => JSON.stringify(stripSecrets(state), null, 1);
/** JSON do značky <script>: znak < by ji mohl předčasně ukončit. */
export const toScriptJson = (state) => JSON.stringify(stripSecrets(state)).replaceAll('<', '\\u003c');

/** Celá appka s daty uvnitř jako jeden HTML soubor. */
export function offlineCopy(doc, state) {
  const page = doc.documentElement.cloneNode(true);
  page.querySelector('#root').replaceChildren();
  page.querySelectorAll('dialog, .toast').forEach((node) => node.remove());
  ['class', 'style', 'data-theme'].forEach((name) => page.removeAttribute(name));
  page.querySelector('#gymme-data').textContent = toScriptJson(state);
  return `<!doctype html>\n${page.outerHTML}\n`;
}
