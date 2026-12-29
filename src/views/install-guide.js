// Připojení z osobního odkazu nebo QR kódu. Dokud neskončí, je vidět průběh, aby prázdná appka nevypadala jako hotová.
import { button, muted } from '../ui/components.js';
import { el } from '../ui/dom.js';
import { openSheet } from '../ui/sheet.js';

const STEPS = ['Klepni na Sdílet.', 'Vyber Přidat na plochu. Je-li tam volba Otevřít jako webovou appku, nech ji zapnutou.', 'Otevři Gymme z plochy.'];

/**
 * connect() připojí tabulku a vrátí text pro uživatele, null = uživatel připojení odmítl; při chybě vyhodí výjimku.
 * hasSteps = iPhone v prohlížeči: panel zůstane otevřený s návodem na plochu, tam má Gymme vlastní úložiště.
 * Slib vrátí true, když je hotovo, false, když uživatel panel zavřel dřív.
 */
export function openLinkPanel({ connect, hasSteps = false, onContinue = () => {} }) {
  let status = { kind: 'running', text: 'Připojuji tabulku…' };
  let sheet = null;
  const promise = new Promise((resolve) => {
    const run = async () => {
      status = { kind: 'running', text: 'Připojuji tabulku…' };
      sheet?.refresh();
      try {
        const text = await connect();
        status = { kind: 'done', text };
        resolve(true);
        if (!hasSteps || text === null) sheet.close();
        else sheet.refresh();
      } catch (error) {
        status = { kind: 'error', text: `Tabulka se nepřipojila. ${error.message}` };
        sheet.refresh();
      }
    };
    sheet = openSheet({
      title: hasSteps ? 'Přidej si Gymme na plochu' : 'Připojení Gymme', onClose: () => resolve(false),
      render: () => ({
        body: [
          el('p', { role: 'status', className: { error: 'error', done: 'accent' }[status.kind] ?? '', textContent: status.text }),
          status.kind === 'running' ? muted('Trvá to pár vteřin, nezavírej to.') : null,
          status.kind === 'error' ? button('Zkusit znovu', run) : null,
          hasSteps ? el('ol', { className: 'install-steps' }, STEPS.map((text) => el('li', { textContent: text }))) : null],
        footer: hasSteps && status.kind === 'done' ? button('Pokračovat v Safari', () => {
          onContinue();
          sheet.close();
        }, { kind: 'outline' }) : null }) });
    run();
  });
  return { promise, close: () => sheet.close() };
}
