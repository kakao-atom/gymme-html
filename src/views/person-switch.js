// Přepínač „čí data se ukazují“. Dokud je v appce jeden člověk, neukáže se.
import { activePeople, personColor } from '../domain/people.js';
import { chip } from '../ui/components.js';
import { el } from '../ui/dom.js';

export const personDot = (person) => el('i', { className: 'person-dot', 'aria-hidden': 'true', style: { '--person': personColor(person) } });

export function personSwitch(app) {
  const people = activePeople(app.state());
  if (people.length < 2) return null;
  return el('div', { className: 'chips people', role: 'group', 'aria-label': 'Člověk' }, people.map((person) => (
    chip([personDot(person), person.name], person.id === app.person(), () => app.setPerson(person.id), { color: 'color-mix(in srgb, var(--text) 16%, transparent)' }))));
}
