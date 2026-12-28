// Po naskenování QR kódu na iPhonu: Gymme patří na plochu, tam má vlastní úložiště a připojí se samo.
import { button } from '../ui/components.js';
import { el } from '../ui/dom.js';
import { openSheet } from '../ui/sheet.js';

const STEPS = ['Klepni na Sdílet.', 'Vyber Přidat na plochu.', 'Otevři Gymme z plochy.'];

/** `onContinue` připojí appku tady v prohlížeči a vrátí true, když se to povedlo. */
export function openInstallGuide({ onContinue }) {
  let isBusy = false;
  return openSheet({ title: 'Přidej si Gymme na plochu', render: (sheet) => ({
    body: el('ol', { className: 'install-steps' }, STEPS.map((text) => el('li', { textContent: text }))),
    footer: button('Pokračovat v Safari', async () => {
      if (isBusy) return;
      isBusy = true;
      if (await onContinue()) sheet.close();
      isBusy = false;
    }, { kind: 'outline' }) }) });
}
