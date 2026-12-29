// Přepínač „čí data se ukazují“ a značka člověka. Dokud je v appce jeden člověk, přepínač se neukáže.
import { activePeople, personColor, personInitials } from '../domain/people.js';
import { el } from '../ui/dom.js';

/** Kolečko s iniciálami v barvě člověka. `people` = všichni v appce, aby se iniciály nepletly. */
export const personAvatar = (person, people, size = '') => el('span', {
  className: `avatar ${size}`.trim(), 'aria-hidden': 'true', textContent: personInitials(person, people), style: { '--person': personColor(person) } });

export function personSwitch(app) {
  const people = activePeople(app.state());
  if (people.length < 2) return null;
  return el('div', { className: 'person-switch', role: 'group', 'aria-label': 'Člověk' }, people.map((person) => el('button', {
    type: 'button', 'aria-pressed': String(person.id === app.person()), 'data-key': `person-${person.id}`, style: { '--person': personColor(person) },
    onclick: () => app.setPerson(person.id) }, personAvatar(person, people), el('span', { textContent: person.name }))));
}
