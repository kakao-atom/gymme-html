// Dočasná obrazovka jádra: počty dat, spojení s tabulkou a načtení ze souboru. Později přejde do Nastavení → Data.
import { formatDay } from '../core/dates.js';
import { summarize } from '../core/state.js';
import { el } from '../ui/dom.js';

const ROWS = [
  ['sessions', 'Tréninky'], ['entries', 'Cviky v trénincích'], ['sets', 'Série'], ['bodyStats', 'Měření těla'],
  ['readiness', 'Připravenost'], ['scoreEvents', 'Události skóre'], ['exercises', 'Knihovna cviků'], ['weeks', 'Týdny programu'],
];

function counts(state) {
  const summary = summarize(state);
  const rows = ROWS.flatMap(([key, label]) => [el('dt', { textContent: label }), el('dd', { textContent: summary[key] })]);
  const period = summary.firstDay && `${formatDay(summary.firstDay)} – ${formatDay(summary.lastDay)}`;
  return el('section', { className: 'card' },
    el('h2', { textContent: 'Data v tomto prohlížeči' }),
    period ? el('p', { textContent: period }) : null,
    el('dl', {}, ...rows));
}

function connectForm(sync, onConnect) {
  const url = el('input', { type: 'url', required: true, value: sync.url, autocomplete: 'off', placeholder: 'https://script.google.com/…/exec' });
  const token = el('input', { type: 'password', required: true, value: sync.token, autocomplete: 'off' });
  const form = el('form', { className: 'card' },
    el('h2', { textContent: 'Google tabulka' }),
    el('label', {}, 'Adresa', url), el('label', {}, 'Token', token),
    el('button', { type: 'submit', textContent: 'Načíst z tabulky' }));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    onConnect({ url: url.value.trim(), token: token.value.trim() });
  });
  return form;
}

function fileCard(onFile) {
  const input = el('input', { type: 'file', accept: '.json,application/json' });
  input.addEventListener('change', () => {
    if (input.files[0]) onFile(input.files[0]);
    input.value = '';
  });
  return el('section', { className: 'card' },
    el('h2', { textContent: 'Záloha ze souboru' }), el('label', {}, 'Soubor JSON', input));
}

export function createDataView(root, { onConnect, onFile }) {
  const message = el('p', { className: 'message' });
  message.setAttribute('role', 'status');
  const question = el('div');
  const summary = el('div');
  const connection = el('div');
  root.replaceChildren(el('main', {}, el('h1', { textContent: 'Gymme' }), message, question, summary, connection, fileCard(onFile)));

  return {
    showState(state) {
      summary.replaceChildren(counts(state));
    },
    showConnection: (sync) => connection.replaceChildren(connectForm(sync, onConnect)),
    showMessage(text, isError = false) {
      message.textContent = text;
      message.classList.toggle('error', isError);
    },
    /** Dotaz přímo na stránce; vrátí true po souhlasu. */
    ask(text, confirmLabel) {
      return new Promise((resolve) => {
        const answer = (value) => () => {
          question.replaceChildren();
          resolve(value);
        };
        question.replaceChildren(el('section', { className: 'card question' }, el('p', { textContent: text }),
          el('button', { type: 'button', textContent: confirmLabel, onclick: answer(true) }),
          el('button', { type: 'button', className: 'secondary', textContent: 'Ponechat současná', onclick: answer(false) })));
      });
    },
  };
}
