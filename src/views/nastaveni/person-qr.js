// QR kód, kterým si člověk připojí Gymme na svém telefonu. Připojí tabulku a rovnou určí, komu telefon patří.
import { personLink } from '../../core/setup-link.js';
import { personName } from '../../domain/people.js';
import { button, muted } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { qrCode } from '../../ui/qr.js';
import { openSheet, toast } from '../../ui/sheet.js';

async function send(link) {
  try {
    if (navigator.share) {
      await navigator.share({ url: link });
      return;
    }
    await navigator.clipboard.writeText(link);
    toast('Odkaz je zkopírovaný.');
  } catch (error) {
    if (error.name !== 'AbortError') toast('Odkaz se nepodařilo poslat. Použij QR kód.', true);
  }
}

/** Nejdřív se synchronizuje, aby nového člověka tabulka už znala. */
export async function openPersonQr(app, { engine }, personId) {
  try {
    const link = personLink(window.location.href, app.state().settings.sync, personId);
    if (!(await engine.syncNow())) throw new Error(engine.status().text);
    openSheet({ title: `Gymme pro: ${personName(app.state(), personId)}`, render: () => ({ body: [
      qrCode(link), el('p', { textContent: 'Naskenuj fotoaparátem telefonu.' }),
      muted('Kód obsahuje token. Kdo ho získá, vidí a může měnit data všech.'),
      button('Poslat odkaz', () => send(link), { kind: 'outline' })] }) });
  } catch (error) {
    toast(error.message, true);
  }
}
