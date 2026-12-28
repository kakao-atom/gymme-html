// Zdroj: Gymme/Views/Exercises/CatalogManagerView.swift
import {
  addCategory, addModifier, addSubgroup, itemsOf, moveItem, MUSCLES, regenerateNames, renameItem, setHidden, setItemMuscle, sortedCategories,
} from '../../domain/catalog.js';
import { addChip, button, card, field, iconButton, muted, row, select, toggle } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { icon, muscleIcon } from '../../ui/icons.js';
import { askText, openSheet, toast } from '../../ui/sheet.js';

const muscleOptions = MUSCLES.map((muscle) => [muscle, muscle]);
const isTaken = (items, name, id) => items.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase());

/** `isRenaming` = změna se propíše do názvů cviků v historii, plánu i knihovně. */
const updateCatalog = (app, change, { isRenaming = false } = {}) => app.store.update((state) => {
  const next = { ...state, catalog: change(state.catalog) };
  return isRenaming ? regenerateNames(next) : next;
});

async function rename(app, kind, item, siblings) {
  const name = await askText('Přejmenovat', { value: item.name });
  if (!name || name === item.name) return;
  if (isTaken(siblings, name, item.id)) toast(`„${name}“ už existuje.`, true);
  else updateCatalog(app, (catalog) => renameItem(catalog, kind, item.id, name), { isRenaming: true });
}

function itemRow(app, kind, item, index, siblings) {
  const move = (direction) => updateCatalog(app, (catalog) => moveItem(catalog, kind, item.id, direction));
  return el('div', { className: 'catalog-item' }, row(
    el('button', { type: 'button', className: `link grow ${item.isHidden ? 'muted' : ''}`, textContent: item.name, title: 'Přejmenovat', onclick: () => rename(app, kind, item, siblings) }),
    iconButton('up', `Posunout ${item.name} nahoru`, () => move(-1), { disabled: index === 0, size: 16 }),
    iconButton('down', `Posunout ${item.name} dolů`, () => move(1), { disabled: index === siblings.length - 1, size: 16 }),
    button(item.isHidden ? 'Zobrazit' : 'Skrýt', () => updateCatalog(app, (catalog) => setHidden(catalog, kind, item.id, !item.isHidden)), { kind: 'text' })),
  kind === 'modifiers' ? field('Partie', select(`muscle-${item.id}`, [[null, 'Podle kategorie'], ...muscleOptions], item.muscleGroup ?? null,
    (muscle) => updateCatalog(app, (catalog) => setItemMuscle(catalog, 'modifiers', item.id, muscle), { isRenaming: true }))) : null);
}

function openCategory(app, id) {
  openSheet({ title: 'Kategorie', className: 'tall', render: () => {
    const { catalog } = app.state();
    const category = catalog.categories.find((item) => item.id === id);
    const list = (kind, title, addLabel, create) => {
      const items = itemsOf(catalog, kind, id, true);
      const add = async () => {
        const name = await askText(addLabel, { confirmLabel: 'Přidat' });
        if (name) updateCatalog(app, (current) => create(current, id, name).catalog);
      };
      return card({}, el('h2', { textContent: title }), items.map((item, index) => itemRow(app, kind, item, index, items)), addChip(add, addLabel));
    };
    return { body: [
      card({}, row(el('h2', { className: 'grow', textContent: category.name }), iconButton('pencil', 'Přejmenovat kategorii', () => rename(app, 'categories', category, catalog.categories))),
        field('Partie', select('category-muscle', muscleOptions, category.muscleGroup, (muscle) => updateCatalog(app, (current) => setItemMuscle(current, 'categories', id, muscle), { isRenaming: true }))),
        toggle('category-hidden', 'Skrýt kategorii', category.isHidden, (isHidden) => updateCatalog(app, (current) => setHidden(current, 'categories', id, isHidden)))),
      list('subgroups', 'Podskupiny', 'Přidat podskupinu', addSubgroup), list('modifiers', 'Modifikátory', 'Přidat modifikátor', addModifier),
      muted('Přejmenování se propíše do názvů cviků v historii, plánu i grafech.')] };
  } });
}

export function openCatalog(app) {
  openSheet({ title: 'Kategorie cviků', className: 'tall', render: () => {
    const categories = sortedCategories(app.state().catalog, true);
    const move = (item, direction) => updateCatalog(app, (catalog) => moveItem(catalog, 'categories', item.id, direction));
    const add = async () => {
      const name = await askText('Nová kategorie', { confirmLabel: 'Přidat' });
      if (!name) return;
      const { catalog, item } = addCategory(app.state().catalog, name, MUSCLES[0]);
      updateCatalog(app, () => catalog);
      openCategory(app, item.id);
    };
    return { body: [card({}, categories.map((item, index) => row(
      el('button', { type: 'button', className: `link grow ${item.isHidden ? 'muted' : ''}`, onclick: () => openCategory(app, item.id) },
        muscleIcon(item.muscleGroup, 18), el('span', { className: 'grow', textContent: item.name }), item.isHidden ? el('small', { textContent: 'skrytá' }) : null, icon('right', 14)),
      iconButton('up', `Posunout ${item.name} nahoru`, () => move(item, -1), { disabled: index === 0, size: 16 }),
      iconButton('down', `Posunout ${item.name} dolů`, () => move(item, 1), { disabled: index === categories.length - 1, size: 16 })))),
    muted('Skrytá kategorie se nenabízí při výběru, ale historie zůstává.')],
    footer: button('Přidat kategorii', add, { iconName: 'plus' }) };
  } });
}
