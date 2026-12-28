// Zdroj: Gymme/Views/Exercises/ExerciseComboPicker.swift
import {
  addCategory, addModifier, addSubgroup, comboMuscle, comboName, comboOf, folded, itemsOf, libraryExercise, MUSCLES, normalizeCombo, sortedCategories,
} from '../domain/catalog.js';
import { addChip, button, chip, field, muted, segmented, select, textInput } from '../ui/components.js';
import { el } from '../ui/dom.js';
import { muscleColor, muscleIcon } from '../ui/icons.js';
import { askText, openSheet } from '../ui/sheet.js';

const section = (title, hint, ...content) => el('section', { className: 'picker-section' },
  el('h3', {}, title, hint ? el('small', { textContent: hint }) : null), ...content);

function openNewCategory(app, onCreate) {
  let name = '';
  let muscle = MUSCLES[0];
  openSheet({ title: 'Nová kategorie', render: (sheet) => ({
    body: [field('Název kategorie', textInput('category-name', name, (text) => { name = text; }, { placeholder: 'např. Tlaky' })),
      field('Partie (doplní se automaticky)', select('category-muscle', MUSCLES.map((item) => [item, item]), muscle, (next) => { muscle = next; }))],
    footer: button('Přidat', () => {
      if (!name.trim()) return;
      const { catalog, item } = addCategory(app.state().catalog, name.trim(), muscle);
      sheet.close();
      onCreate(item.id);
      app.store.update((state) => ({ ...state, catalog }));
    }) }) });
}

/**
 * Výběr cviku: kategorie → podskupina → modifikátory, nebo hledání.
 * mode 'mapping' jen určí zařazení a knihovnu nemění.
 */
export function openExercisePicker(app, { title = 'Vybrat cvik', mode = 'exercise', categoryID = null, combo = null, excludedNames = [], hasPosition = false, onPick }) {
  let search = '';
  let isUncategorized = false;
  let choice = combo ? { ...combo } : { categoryID, subgroupID: null, modifierIDs: [] };
  const excluded = new Set(excludedNames);
  const isMapping = mode === 'mapping';

  let sheet = null;
  sheet = openSheet({ title, className: 'tall', render: () => {
    const { catalog, exercises, settings } = app.state();
    const library = exercises.filter((item) => !excluded.has(item.name)).toSorted((a, b) => a.name.localeCompare(b.name, 'cs'));
    const uncategorized = library.filter((item) => !item.categoryID);
    const refresh = () => sheet.refresh();
    const selectCategory = (id) => {
      isUncategorized = false;
      choice = { categoryID: id, subgroupID: null, modifierIDs: [] };
      refresh();
    };
    const change = (patch) => {
      choice = { ...choice, ...patch };
      refresh();
    };
    const pick = (exercise) => {
      sheet.close();
      onPick({ name: exercise.name, muscleGroup: exercise.muscleGroup, combo: comboOf(exercise) });
    };
    const pickCombo = (selected) => {
      if (isMapping) {
        sheet.close();
        onPick({ name: comboName(catalog, selected), muscleGroup: comboMuscle(catalog, selected), combo: selected });
        return;
      }
      const { state: next, exercise } = libraryExercise(app.state(), selected);
      if (next !== app.state()) app.store.update(() => next);
      pick(exercise);
    };
    const add = async (kind) => {
      const name = await askText(kind === 'subgroups' ? 'Nová podskupina' : 'Nový modifikátor', { confirmLabel: 'Přidat' });
      if (!name) return;
      const create = kind === 'subgroups' ? addSubgroup : addModifier;
      const { catalog: next, item } = create(app.state().catalog, choice.categoryID, name);
      choice = kind === 'subgroups' ? { ...choice, subgroupID: item.id } : { ...choice, modifierIDs: [...new Set([...choice.modifierIDs, item.id])] };
      app.store.update((state) => ({ ...state, catalog: next }));
    };
    const toggleModifier = (id) => change({
      modifierIDs: choice.modifierIDs.includes(id) ? choice.modifierIDs.filter((other) => other !== id) : [...choice.modifierIDs, id] });

    const list = (items, heading) => (items.length ? section(heading, null, el('ul', { className: 'card picker-list' }, items.map((item) => el('li', {},
      el('button', { type: 'button', onclick: () => pick(item) }, muscleIcon(item.muscleGroup, 16), el('span', { className: 'grow', textContent: item.name }),
        el('small', { textContent: item.muscleGroup })))))) : null);
    const words = folded(search).split(' ').filter(Boolean);
    const found = library.filter((item) => words.every((word) => folded(item.name).includes(word)) && (!isMapping || item.categoryID));
    const inCategory = library.filter((item) => item.categoryID === choice.categoryID && (!choice.subgroupID || item.subgroupID === choice.subgroupID)
      && choice.modifierIDs.every((id) => (item.modifierIDs ?? []).includes(id)));
    const selected = choice.categoryID && choice.subgroupID ? normalizeCombo(catalog, choice) : null;
    const isKnown = selected && exercises.some((item) => item.name === comboName(catalog, selected));

    const chips = [
      section('Kategorie', null, el('div', { className: 'chips' },
        sortedCategories(catalog).map((item) => chip(item.name, choice.categoryID === item.id && !isUncategorized,
          () => selectCategory(choice.categoryID === item.id ? null : item.id), { color: muscleColor(item.muscleGroup) })),
        !isMapping && uncategorized.length ? chip(`Nezařazené (${uncategorized.length})`, isUncategorized, () => {
          isUncategorized = !isUncategorized;
          change({ categoryID: null });
        }, { color: '#9ca3af' }) : null,
        addChip(() => openNewCategory(app, selectCategory)))),
      choice.categoryID ? [
        section('Podskupina', 'volitelně, pro nový cvik povinná', el('div', { className: 'chips' }, itemsOf(catalog, 'subgroups', choice.categoryID)
          .map((item) => chip(item.name, choice.subgroupID === item.id, () => change({ subgroupID: choice.subgroupID === item.id ? null : item.id }))), addChip(() => add('subgroups')))),
        section('Modifikátory', 'volitelně, i víc najednou', el('div', { className: 'chips' }, itemsOf(catalog, 'modifiers', choice.categoryID)
          .map((item) => chip(item.name, choice.modifierIDs.includes(item.id), () => toggleModifier(item.id), { color: '#06b6d4' })), addChip(() => add('modifiers')))),
        list(inCategory, 'Cviky v kategorii') ?? muted('V této kategorii zatím žádný cvik neodpovídá filtru – vyber podskupinu a přidej nový.')] : null,
      isUncategorized ? list(uncategorized, 'Nezařazené cviky') : null];

    return {
      body: [
        hasPosition ? segmented('Pozice', [['start', 'Na začátek'], ['end', 'Na konec']], settings.exerciseInsertPosition,
          (exerciseInsertPosition) => app.updateSettings({ exerciseInsertPosition })) : null,
        textInput('picker-search', search, (text) => {
          search = text;
          refresh();
        }, { type: 'search', placeholder: 'Hledat (např. tlaky šikmá)', 'aria-label': 'Hledat cvik' }),
        search.trim() ? list(found, 'Nalezené cviky') ?? muted('Nic jsem nenašel.') : chips],
      footer: search.trim() || !choice.categoryID ? null
        : selected ? button(el('span', {}, el('small', { textContent: isKnown || isMapping ? 'Použít' : 'Přidat nový cvik' }), el('br'), comboName(catalog, selected)), () => pickCombo(selected))
          : muted('Pro nový cvik vyber podskupinu', { className: 'center' }) };
  } });
}
