// Nastavení → Lidé: kdo appku používá a komu patří tohle zařízení.
import { activePeople, addPerson, archivePerson, COLOR_COUNT, DEFAULT_NAME, deviceOf, personColor, recolorPerson, renamePerson, setDevice, SHARED } from '../../domain/people.js';
import { button, card, field, iconButton, muted, row, select } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { ask, askText, openSheet, toast } from '../../ui/sheet.js';
import { personDot } from '../person-switch.js';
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

async function add(app) {
  const name = await askText('Nový člověk', { label: 'Jméno', confirmLabel: 'Přidat' });
  if (!name || !change(app, (state) => addPerson(state, name))) return;
  const unnamed = app.state().people.find((person) => person.name === DEFAULT_NAME);
  if (unnamed) await rename(app, unnamed, `Jak se jmenuje „${DEFAULT_NAME}“?`);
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
      row(personDot(person), el('strong', { className: 'grow', textContent: person.name }), button('Přejmenovat', () => rename(app, person), { kind: 'text' })),
      el('div', { className: 'chips', role: 'group', 'aria-label': 'Barva' }, Array.from({ length: COLOR_COUNT }, (_, index) => index + 1).map((color) => el('button', {
        type: 'button', className: 'color-pick', 'aria-label': `Barva ${color}`, 'aria-pressed': String(color === person.color), style: { '--person': personColor({ color }) },
        onclick: () => change(app, (state) => recolorPerson(state, personId, color)) }))),
      phoneButton(app, data, person),
      button(person.isArchived ? 'Vrátit do výběru' : 'Archivovat', archive, { kind: 'outline' })] };
  } });
}

export function deviceField(app) {
  const { isShared, personId } = deviceOf(app.state());
  const options = [...activePeople(app.state()).map((person) => [person.id, person.name]), [SHARED, 'Všichni (společný tablet)']];
  return field('Tohle zařízení používá', select('device-owner', options, isShared ? SHARED : personId, (value) => {
    app.setPerson(null);
    app.store.update((state) => setDevice(state, value));
  }), isShared ? 'Před každým tréninkem se zaklikne, kdo cvičí.' : 'Na Tréninku i v grafech je předvybraný.');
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
    return { body: [
      activePeople(app.state()).map((person) => button([personDot(person), person.name], () => choose(person.id), { kind: 'secondary' })),
      button('Někdo nový', addMe, { kind: 'outline', iconName: 'plus' }),
      button('Všichni (společný tablet)', () => choose(SHARED), { kind: 'text' }),
      muted('Změnit to jde kdykoli v Nastavení → Lidé.')] };
  } });
}

export function peopleSection(app, data) {
  const { people } = app.state();
  return card({}, el('h2', { textContent: 'Lidé' }),
    people.map((person) => row(personDot(person), el('span', { className: person.isArchived ? 'grow muted' : 'grow', textContent: person.isArchived ? `${person.name} (archiv)` : person.name }),
      iconButton('pencil', `Upravit ${person.name}`, () => openPerson(app, data, person.id)))),
    button('Přidat člověka', () => add(app), { kind: 'outline', iconName: 'plus' }),
    activePeople(app.state()).length > 1 ? deviceField(app) : null,
    muted('Program a cviky jsou společné, historii, váhy a maxima má každý svoje.'));
}
