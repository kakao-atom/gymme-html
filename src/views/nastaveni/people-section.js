// Nastavení → Lidé: kdo appku používá a komu patří tohle zařízení.
import { activePeople, addPeople, addPerson, archivePerson, COLOR_COUNT, DEFAULT_NAME, deviceOf, personColor, recolorPerson, renamePerson, setDevice, SHARED } from '../../domain/people.js';
import { button, muted, row } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { ask, askText, openSheet, toast } from '../../ui/sheet.js';
import { personAvatar } from '../person-switch.js';
import { section } from './section.js';
import { openPersonQr } from './person-qr.js';

/** Změna lidí; špatné jméno se jen ohlásí. */
function change(app, action) {
  try {
    const next = action(app.state());
    app.store.update(() => next);
    return true;
  } catch (error) {
    toast(error.message, true);
    return false;
  }
}

async function rename(app, person, title = 'Přejmenovat') {
  const name = await askText(title, { value: person.name === DEFAULT_NAME ? '' : person.name, label: 'Jméno' });
  if (name) change(app, (state) => renamePerson(state, person.id, name));
}

/** Bezejmenný první člověk se napřed pojmenuje, aby se nepřidal podruhé pod svým jménem. */
async function add(app) {
  const unnamed = app.state().people.find((person) => person.name === DEFAULT_NAME);
  if (unnamed) await rename(app, unnamed, 'Nejdřív: jak se jmenuješ ty?');
  const names = await askText('Přidat lidi', { label: 'Jméno, víc lidí odděl čárkou', confirmLabel: 'Přidat' });
  if (names) change(app, (state) => addPeople(state, names));
}

function phoneButton(app, data, person) {
  if (person.isArchived) return null;
  if (!app.state().settings.sync.enabled) return muted('Nejdřív připoj Google tabulku, potom tu půjde ukázat QR kód.');
  return button('Ukázat QR kód', () => openPersonQr(app, data, person.id));
}

function openPerson(app, data, personId) {
  openSheet({ title: 'Člověk', render: (sheet) => {
    const person = app.state().people.find((item) => item.id === personId);
    const archive = async () => {
      if (!person.isArchived && !(await ask(`Archivovat ${person.name}? Z výběru zmizí, historie zůstane.`, 'Archivovat'))) return;
      if (change(app, (state) => archivePerson(state, personId, !person.isArchived))) sheet.close();
    };
    return { body: [
      row(personAvatar(person, app.state().people, 'large'), el('strong', { className: 'grow person-title', textContent: person.name }), button('Přejmenovat', () => rename(app, person), { kind: 'text' })),
      el('div', { className: 'chips', role: 'group', 'aria-label': 'Barva' }, Array.from({ length: COLOR_COUNT }, (_, index) => index + 1).map((color) => el('button', {
        type: 'button', className: 'color-pick', 'aria-label': `Barva ${color}`, 'aria-pressed': String(color === person.color), style: { '--person': personColor({ color }) },
        onclick: () => change(app, (state) => recolorPerson(state, personId, color)) }))),
      phoneButton(app, data, person),
      button(person.isArchived ? 'Vrátit do výběru' : 'Archivovat', archive, { kind: 'outline' })] };
  } });
}

/** Výběr majitele zařízení: dlaždice s lidmi a společný tablet. `selected` = ID, SHARED nebo null. */
function ownerTiles(app, selected, onSelect) {
  const people = activePeople(app.state());
  const tile = (value, mark, label, color) => el('button', {
    type: 'button', 'aria-pressed': String(value === selected), 'data-key': `owner-${value}`, style: { '--person': color }, onclick: () => onSelect(value) },
  mark, el('span', { textContent: label }));
  return el('div', { className: 'person-tiles', role: 'group', 'aria-label': 'Kdo používá tohle zařízení' },
    people.map((person) => tile(person.id, personAvatar(person, people, 'large'), person.name, personColor(person))),
    tile(SHARED, el('span', { className: 'avatar large', 'aria-hidden': 'true' }, icon('people', 22)), 'Všichni', 'var(--text-muted)'));
}

function deviceOwner(app) {
  const { isShared, personId } = deviceOf(app.state());
  const choose = (value) => {
    app.setPerson(null);
    app.store.update((state) => setDevice(state, value));
  };
  return [el('h3', { textContent: 'Tohle zařízení používá' }), ownerTiles(app, isShared ? SHARED : personId, choose),
    muted(isShared ? 'Společný tablet: před každým tréninkem se zaklikne, kdo cvičí.' : 'Na Tréninku i v grafech je předvybraný.')];
}

/** Po připojení tabulky: kdo z lidí v ní používá tohle zařízení. */
export function openDeviceOwner(app) {
  openSheet({ title: 'Kdo používá tohle zařízení?', render: (sheet) => {
    const choose = (value) => {
      app.store.update((state) => setDevice(state, value));
      sheet.close();
    };
    const addMe = async () => {
      const name = await askText('Nový člověk', { label: 'Jméno', confirmLabel: 'Přidat' });
      if (name && change(app, (state) => addPerson(state, name))) choose(app.state().people.at(-1).id);
    };
    return { body: [ownerTiles(app, null, choose), button('Někdo nový', addMe, { kind: 'outline', iconName: 'plus' }),
      muted('„Všichni“ je pro společný tablet. Změnit to jde kdykoli v Nastavení → Lidé.')] };
  } });
}

export function peopleSection(app, data) {
  const { people } = app.state();
  const active = activePeople(app.state());
  return section('people', 'Lidé', { summary: active.map((person) => person.name).join(', ') },
    active.length > 1 ? [deviceOwner(app), el('h3', { textContent: 'Upravit' })] : null,
    el('div', { className: 'person-list' }, people.map((person) => el('button', {
      type: 'button', className: person.isArchived ? 'muted' : '', 'aria-label': `Upravit ${person.name}`, onclick: () => openPerson(app, data, person.id) },
    personAvatar(person, people), el('span', { className: 'grow', textContent: person.isArchived ? `${person.name} (archiv)` : person.name }), icon('right', 16)))),
    button('Přidat lidi', () => add(app), { kind: 'outline', iconName: 'plus' }),
    muted('Program a cviky jsou společné, historii, váhy a maxima má každý svoje.'));
}
