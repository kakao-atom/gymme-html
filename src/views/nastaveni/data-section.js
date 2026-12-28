// Nastavení → Data a Synchronizace: export, import, uložená kopie appky a spojení s Google tabulkou.
import { formatDay } from '../../core/dates.js';
import { FEATURES } from '../../core/features.js';
import { exportJson, offlineCopy } from '../../core/export.js';
import { summarize } from '../../core/state.js';
import { button, card, field, muted, row, spacer, textInput } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { formatDateTime, formatTime } from '../../ui/format.js';
import { saveFile } from '../../ui/save-file.js';
import { ask, openSheet, toast } from '../../ui/sheet.js';

const ROWS = [['sessions', 'Tréninky'], ['sets', 'Série'], ['bodyStats', 'Tělesné záznamy'], ...(FEATURES.readiness ? [['readiness', 'Připravenost']] : []), ['exercises', 'Cviky v knihovně']];

/** Akce s hlášením chyby přímo uživateli. */
const guarded = (action) => async (...args) => {
  try {
    await action(...args);
  } catch (error) {
    console.error(error);
    toast(error.message, true);
  }
};

export function dataSection(app, data) {
  const state = app.state();
  const summary = summarize(state);
  const markExported = () => app.store.replace({ ...app.state(), meta: { ...app.state().meta, lastExportAt: app.now().toISOString() } });
  const save = (extension, type, text) => guarded(async () => {
    if (await saveFile(`gymme-${app.today()}.${extension}`, type, text())) markExported();
  });
  return card({}, el('h2', { textContent: 'Data' }),
    ROWS.map(([key, label]) => row(el('span', { textContent: label }), spacer(), el('strong', { textContent: summary[key] }))),
    summary.firstDay ? muted(`Tréninky od ${formatDay(summary.firstDay)} do ${formatDay(summary.lastDay)}`) : null,
    muted(data.storageText()), muted(state.meta.lastExportAt ? `Poslední export: ${formatDateTime(state.meta.lastExportAt)}` : 'Zatím bez exportu.'),
    button('Exportovat data (JSON)', save('json', 'application/json', () => exportJson(app.state())), { kind: 'outline', iconName: 'download' }),
    button('Uložit appku s daty', save('html', 'text/html', () => offlineCopy(document, app.state())), { kind: 'outline', iconName: 'download' }),
    field('Načíst data ze souboru', el('input', { type: 'file', accept: '.json,application/json', onchange: guarded(async (event) => {
      const [file] = event.target.files;
      if (file) await data.importFile(file);
    }) }), 'Nahradí všechna data v prohlížeči. Předtím se uloží záloha.'));
}

const engineError = ({ engine }) => (engine.status().kind === 'error' ? engine.status().text : '');

function openConnect(data) {
  let form = { url: '', token: '' };
  openSheet({ title: 'Připojit tabulku', render: (sheet) => ({
    body: [muted('Adresa nasazeného skriptu a token zůstanou jen v tomhle prohlížeči. Nedostanou se do exportu ani do uložené kopie appky.'),
      field('Adresa skriptu', textInput('sync-url', form.url, (url) => { form = { ...form, url: url.trim() }; }, { type: 'url', placeholder: 'https://script.google.com/…/exec', autocapitalize: 'off' })),
      field('Token', textInput('sync-token', form.token, (token) => { form = { ...form, token: token.trim() }; }, { type: 'password' }))],
    footer: button('Připojit', guarded(async () => {
      if (!form.url || !form.token) throw new Error('Vyplň adresu i token.');
      const isDone = await data.connect(form);
      if (isDone) sheet.close();
      else if (engineError(data)) throw new Error(engineError(data));
    })) }) });
}

export function syncSection(app, data) {
  const { engine } = data;
  const status = engine.status();
  const isRunning = status.kind === 'running';
  if (status.kind === 'off') {
    return card({}, el('h2', { textContent: 'Google tabulka' }), muted('Synchronizace je vypnutá. Data jsou jen v tomhle prohlížeči.'), button('Připojit tabulku', () => openConnect(data)));
  }
  const text = status.kind === 'synced' && status.syncedAt ? `Synchronizováno ${formatTime(status.syncedAt)}` : status.text;
  const secondary = { kind: 'outline', disabled: isRunning };
  const syncNow = guarded(async () => {
    if (await engine.syncNow()) toast('Všechno je v tabulce.');
  });
  const rebuild = guarded(async () => {
    if (!(await ask('Přestavět listy? Napřed se převezmou změny z ostatních zařízení, pak se všechny listy zapíšou znovu.', 'Přestavět', { isDanger: true }))) return;
    if (await engine.rebuild()) toast('Listy jsou přestavěné.');
  });
  const disconnect = async () => {
    if (await ask('Odpojit tabulku? Adresa a token se z prohlížeče smažou, data v tabulce zůstanou.', 'Odpojit', { isDanger: true })) data.disconnect();
  };
  return card({}, el('h2', { textContent: 'Google tabulka' }),
    el('p', { className: { error: 'error', synced: 'accent' }[status.kind] ?? '', role: 'status', textContent: text }),
    status.isOldScript ? el('p', { className: 'warning', textContent: 'Skript v tabulce je starší verze. Dokud ho nevyměníš, zapisuj jen z jednoho zařízení.' }) : null,
    button('Synchronizovat teď', syncNow, { disabled: isRunning }), el('div', { className: 'two' },
      button('Otestovat', guarded(async () => { await data.ping(); toast('Spojení funguje.'); }), secondary), button('Obnovit z tabulky', guarded(data.restore), secondary)),
    button('Přestavět listy', rebuild, secondary), button('Odpojit tabulku', disconnect, { kind: 'text danger', disabled: isRunning }));
}
