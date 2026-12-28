import { button, field, iconButton, textInput } from './components.js';
import { el, replaceContent } from './dom.js';

let sheets = [];
const TOAST_MS = 3500;

/**
 * Panel přes obrazovku. `render(sheet)` vrací { body, footer }, volá se znovu při každé změně stavu.
 * Vrací { refresh, close }.
 */
export function openSheet({ title, render, onClose = () => {}, className = '', closeLabel = 'Zavřít' }) {
  const heading = el('h2', { textContent: title });
  const body = el('div', { className: 'sheet-body' });
  const footer = el('div', { className: 'sheet-footer' });
  const dialog = el('dialog', { className: `sheet ${className}`.trim(), 'aria-label': title },
    el('header', { className: 'sheet-header' }, heading, iconButton('close', closeLabel, () => dialog.close())), body, footer);
  const sheet = {
    close: () => dialog.close(),
    refresh() {
      const content = render(sheet);
      replaceContent(body, content.body);
      replaceContent(footer, content.footer ?? []);
    },
  };
  dialog.addEventListener('close', () => {
    sheets = sheets.filter((other) => other !== sheet);
    dialog.remove();
    onClose();
  });
  sheets = [...sheets, sheet];
  sheet.refresh();
  document.body.append(dialog);
  dialog.showModal();
  return sheet;
}

export const refreshSheets = () => sheets.forEach((sheet) => sheet.refresh());
export const hasOpenSheet = () => sheets.length > 0;

function openPrompt(content, resolveWith) {
  return new Promise((resolve) => {
    let result = resolveWith;
    const dialog = el('dialog', { className: 'prompt' });
    const answer = (value) => {
      result = value;
      dialog.close();
    };
    dialog.append(content(answer));
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** Dotaz s potvrzením; vrátí true jen po souhlasu. */
export const ask = (text, confirmLabel, { cancelLabel = 'Zrušit', isDanger = false } = {}) => openPrompt((answer) => el('div', { className: 'prompt-body' },
  el('p', { textContent: text }),
  button(confirmLabel, () => answer(true), { kind: isDanger ? 'danger' : 'primary' }),
  button(cancelLabel, () => answer(false), { kind: 'secondary' })), false);

/** Dotaz na krátký text; null = zrušeno nebo prázdné. */
export const askText = (title, { value = '', confirmLabel = 'Uložit', label = 'Název' } = {}) => openPrompt((answer) => {
  let text = value;
  const form = el('form', { className: 'prompt-body' }, el('h2', { textContent: title }),
    field(label, textInput('prompt', value, (next) => { text = next; }, { enterKeyHint: 'done' })),
    el('button', { type: 'submit', className: 'button primary', textContent: confirmLabel }),
    button('Zrušit', () => answer(null), { kind: 'secondary' }));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    answer(text.trim() || null);
  });
  return form;
}, null);

let toastTimer = null;
/** Krátká zpráva nad vším ostatním, i nad otevřeným panelem. */
export function toast(text, isError = false) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const node = el('div', { className: `toast ${isError ? 'error' : ''}`.trim(), role: isError ? 'alert' : 'status', popover: 'manual', textContent: text });
  document.body.append(node);
  node.showPopover();
  toastTimer = setTimeout(() => node.remove(), isError ? TOAST_MS * 2 : TOAST_MS);
}
