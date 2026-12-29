// Rozbalovací část Nastavení. Co je otevřené, vydrží překreslení i zavření panelu, po novém spuštění je vše sbalené.
import { el } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';

const opened = new Set();

/** summary = krátký souhrn vidět i ve sbalené části; tone = třída souhrnu (třeba `error`). */
export function section(id, title, { summary = '', tone = '' } = {}, ...children) {
  return el('details', { className: 'card section', open: opened.has(id), ontoggle: (event) => (event.target.open ? opened.add(id) : opened.delete(id)) },
    el('summary', { 'data-key': `section-${id}` }, el('h2', { textContent: title }),
      el('span', { className: `section-summary ${tone}`.trim(), textContent: summary }), icon('down', 18)),
    el('div', { className: 'section-body' }, ...children));
}
