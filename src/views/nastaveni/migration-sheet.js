// Zdroj: Gymme/Views/Exercises/ExerciseMigrationView.swift
import { comboFor, folded, specName, specOf } from '../../domain/catalog.js';
import { formatWeight } from '../../domain/format.js';
import { applyMigration, canUndoMigration, exportNames, isApplicable, parseMapping, proposeMigration, undoMigration } from '../../domain/migrations.js';
import { button, card, field, iconButton, muted, row } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { plural } from '../../ui/format.js';
import { saveFile } from '../../ui/save-file.js';
import { ask, openSheet, toast } from '../../ui/sheet.js';
import { openExercisePicker } from '../exercise-picker.js';

const SYMBOLS = { certain: '✅', guess: '🟡', none: '⚪️' };
const recordCount = (count) => `${count} ${plural(count, ['záznam', 'záznamy', 'záznamů'])}`;

export function openMigration(app, { backup }) {
  let edits = {}; // starý název → zařazení vybrané ručně
  let choices = {}; // starý název → potvrzeno / zrušeno
  let newCategories = [];
  let sheet = null;

  const proposals = () => proposeMigration(app.state()).map((item) => (edits[item.legacy.name] ? { ...item, spec: edits[item.legacy.name], confidence: 'certain' } : item));
  const isConfirmed = (item) => isApplicable(item) && (choices[item.legacy.name] ?? item.confidence === 'certain');
  const assign = (name, spec) => {
    edits = { ...edits, [name]: spec };
    choices = { ...choices, [name]: true };
  };

  /** Kombinace pro předvyplnění výběru; bez podskupiny aspoň kategorie. */
  function initialCombo(spec) {
    const { catalog } = app.state();
    const category = spec && catalog.categories.find((item) => folded(item.name) === folded(spec.category));
    return category ? comboFor(catalog, spec) ?? { categoryID: category.id, subgroupID: null, modifierIDs: [] } : null;
  }
  const edit = (item) => openExercisePicker(app, { title: item.legacy.name, mode: 'mapping', combo: initialCombo(item.spec), onPick: ({ combo }) => {
    assign(item.legacy.name, specOf(app.state().catalog, combo));
    sheet.refresh();
  } });

  async function convert(confirmed) {
    if (!(await ask(`Převést ${confirmed.length} ${plural(confirmed.length, ['cvik', 'cviky', 'cviků'])}? Předtím se uloží záloha a převod jde vrátit.`, 'Převést'))) return;
    await backup();
    const { state, converted, mergedLibrary } = applyMigration(app.state(), confirmed, newCategories);
    newCategories = [];
    app.store.update(() => state);
    toast(`Převedeno: ${recordCount(converted)} z historie.${mergedLibrary ? ` Sloučeno duplicit v knihovně: ${mergedLibrary}.` : ''}`);
  }
  async function undo() {
    if (!(await ask('Vrátit převod? Názvy cviků budou zpět v původní podobě.', 'Vrátit', { isDanger: true }))) return;
    await backup();
    [edits, choices] = [{}, {}];
    app.store.update(undoMigration);
  }
  async function importMapping(file) {
    try {
      const mapping = parseMapping(await file.text());
      const known = new Map(proposals().map(({ legacy }) => [folded(legacy.name), legacy.name]));
      const matched = mapping.mappings.filter((item) => known.has(folded(item.legacyName)));
      newCategories = mapping.newCategories;
      matched.forEach(({ legacyName, ...spec }) => assign(known.get(folded(legacyName)), spec));
      toast(`Načteno ${matched.length} z ${mapping.mappings.length} párování. Zkontroluj je a dej Převést.`);
      sheet.refresh();
    } catch (error) {
      toast(error.message, true);
    }
  }

  function proposalRow(item, all) {
    const { legacy, spec, confidence } = item;
    const isOn = isConfirmed(item);
    const target = spec ? specName(spec) : null;
    const merged = isOn ? all.filter((other) => other !== item && isConfirmed(other) && specName(other.spec) === target).map((other) => other.legacy.name) : [];
    const details = [`${legacy.count}× v historii`, legacy.lastWeight ? `naposledy ${formatWeight(legacy.lastWeight)} kg` : null, legacy.usedInPlan ? 'v plánu' : null].filter(Boolean).join(' · ');
    return row(el('span', { textContent: SYMBOLS[confidence] }), el('button', { type: 'button', className: 'link grow migration', onclick: () => edit(item) },
      el('strong', { textContent: legacy.name }), el('small', { textContent: details }), el('small', { className: spec ? 'accent' : '', textContent: `↳ ${target ?? 'Nezařazeno – klepni a vyber'}` }),
      spec && !isApplicable(item) ? el('small', { className: 'warning', textContent: 'Chybí podskupina' }) : null,
      merged.length ? el('small', { className: 'note', textContent: `Sloučí se s: ${merged.join(', ')}` }) : null),
    iconButton('check', isOn ? `Nepřevádět ${legacy.name}` : `Potvrdit ${legacy.name}`, () => {
      choices = { ...choices, [legacy.name]: !isOn };
      sheet.refresh();
    }, { className: isOn ? 'done' : 'todo', disabled: !isApplicable(item), 'aria-pressed': String(isOn) }));
  }

  sheet = openSheet({ title: 'Převod cviků', className: 'tall', render: () => {
    const all = proposals();
    const confirmed = all.filter(isConfirmed);
    const count = (kind) => all.filter((item) => item.confidence === kind).length;
    return { body: [
      card({}, muted('Staré názvy z historie, knihovny a plánu se převedou na Kategorie · Podskupina · Modifikátory. Série, váhy ani data se nemění.'),
        row(`✅ ${count('certain')}`, `🟡 ${count('guess')}`, `⚪️ ${count('none')}`, el('span', { className: 'accent', textContent: `potvrzeno ${confirmed.length}` }))),
      all.length ? [card({}, all.map((item) => proposalRow(item, all))), muted('✅ jistá shoda · 🟡 odhad podle slov · ⚪️ nezařazeno. Převedou se jen potvrzené řádky s podskupinou.')]
        : card({}, el('p', { textContent: '✅ Všechny cviky jsou zařazené v katalogu.' })),
      card({}, button('Exportovat názvy (JSON)', () => saveFile('gymme-nazvy-cviku.json', 'application/json', JSON.stringify(exportNames(app.state(), app.now()), null, 1)), { kind: 'outline' }),
        field('Importovat převod (JSON)', el('input', { type: 'file', accept: '.json,application/json', onchange: (event) => event.target.files[0] && importMapping(event.target.files[0]) })),
        canUndoMigration(app.state()) ? button('Vrátit převod', undo, { kind: 'outline danger' }) : null)],
    footer: button(confirmed.length ? `Převést potvrzené (${confirmed.length})` : 'Nic k převodu', () => convert(confirmed), { disabled: !confirmed.length }) };
  } });
}
