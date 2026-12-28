// Zdroj: Gymme/Views/WorkoutTab/ImportView.swift
import { importEntries, parseImport, previewImport } from '../../domain/import.js';
import { button, card, field, muted, row, segmented, spacer, textArea } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { openSheet } from '../../ui/sheet.js';
import { personSwitch } from '../person-switch.js';

const EXAMPLE = `{
  "entries": [
    {
      "date": "2026-11-03",
      "bodyStats": { "weight": 82.4, "waist": 84 },
      "lifts": [
        { "exercise": "Tlaky · Obouruč · Rovná lavice",
          "sets": [
            { "weight": 60, "reps": 8, "type": "R" },
            { "weight": 100, "reps": 5, "count": 2 }
          ] }
      ]
    }
  ]
}`;
const EMPTY = { entries: null, preview: null, result: null, error: '', source: '' };

const stat = (value, label) => el('div', { className: 'stat' }, el('strong', { textContent: value }), el('small', { textContent: label }));
const resultRow = (label, value) => row(el('span', { className: 'muted', textContent: label }), spacer(), el('strong', { textContent: value }));

function previewCard({ bodyStats, sessions, exercises }) {
  return card({}, el('h3', { textContent: 'Náhled importu' }),
    el('div', { className: 'stats' }, stat(bodyStats, 'Tělesné záznamy'), stat(sessions, 'Tréninky')),
    exercises.map(({ name, matchedName }) => el('p', { className: 'import-exercise' }, matchedName ? '✅ ' : '🆕 ', name,
      matchedName && matchedName !== name ? el('small', { className: 'accent', textContent: `→ ${matchedName}` }) : null,
      matchedName ? null : el('small', { className: 'warning', textContent: 'nový cvik – zařadíš ho v Nastavení › Převod starých názvů' }))));
}

const resultCard = (result, onClose) => card({}, row(icon('check', 20), el('h3', { textContent: 'Import dokončen' })),
  resultRow('Tělesné záznamy', result.bodyStats), resultRow('Tréninky', result.sessions), resultRow('Série celkem', result.sets), resultRow('Přeskočeno', result.skipped),
  result.unmatched.length ? [muted('Nové cviky (zařaď je v Nastavení › Převod starých názvů):'), result.unmatched.map((name) => el('small', { className: 'warning', textContent: `• ${name}` }))] : null,
  button('Zavřít', onClose));

export function openImport(app) {
  let text = '';
  let strategy = 'skip';
  let current = EMPTY;
  openSheet({ title: 'Importovat data', className: 'tall', render: (sheet) => {
    const load = (content, source) => {
      try {
        const entries = parseImport(content);
        if (!entries.length) throw new Error('V JSON nejsou žádné záznamy (entries).');
        current = { ...EMPTY, entries, source, preview: previewImport(app.personal(), entries) };
      } catch (error) {
        current = { ...EMPTY, error: error.message };
      }
      sheet.refresh();
    };
    const file = el('input', { type: 'file', accept: '.json,application/json', onchange: async (event) => {
      const [chosen] = event.target.files;
      if (chosen) load(await chosen.text(), `ze souboru ${chosen.name}`);
    } });
    const paste = async () => {
      try {
        const content = await navigator.clipboard.readText();
        if (!content) throw new Error('empty');
        load(content, 'ze schránky');
      } catch {
        current = { ...EMPTY, error: 'Ve schránce není žádný text, nebo k ní prohlížeč nepustil. Vlož JSON ručně níže.' };
        sheet.refresh();
      }
    };
    const run = () => {
      app.updatePersonal((view) => {
        const { state, result } = importEntries(view, current.entries, { strategy, now: app.now() });
        current = { ...current, result };
        return state;
      });
    };
    const { preview, result, error, source } = current;
    return { body: [
      personSwitch(app), muted('Tělesná váha, pas i cviky se sériemi a váhami v jednom JSON.'),
      field('Vybrat JSON soubor', file), button('Vložit ze schránky', paste, { kind: 'outline' }),
      field('Nebo vlož text', textArea('import-text', text, (next) => { text = next; }, { spellcheck: false })),
      button('Načíst text', () => load(text, 'z textu'), { kind: 'outline' }),
      source ? el('p', { className: 'accent', textContent: `Načteno ${source}` }) : null,
      error ? el('p', { className: 'error', role: 'alert', textContent: error }) : null,
      el('details', { className: 'card' }, el('summary', { textContent: 'Formát JSON' }), el('pre', { textContent: EXAMPLE }),
        muted('bodyStats i lifts jsou volitelné. type: R rozehřátí, T těžká, L lehká, D drop. count = počet stejných sérií.')),
      preview && !result ? [previewCard(preview), preview.conflicts.length ? card({ className: 'question' },
        el('h3', { textContent: `Kolize dat (${preview.conflicts.length})` }), muted('Pro tato data již existují záznamy.'),
        segmented('Strategie', [['skip', 'Přeskočit'], ['overwrite', 'Přepsat']], strategy, (next) => {
          strategy = next;
          sheet.refresh();
        })) : null] : null,
      result ? resultCard(result, sheet.close) : null],
    footer: preview && !result ? button('Importovat', run) : null };
  } });
}
