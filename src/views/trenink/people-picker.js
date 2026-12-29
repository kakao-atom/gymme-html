// Kdo dnes cvičí: pořadí klepnutí je pořadí cvičení.
import { activePeople, deviceOf, personView } from '../../domain/people.js';
import { sessionOn } from '../../domain/workout.js';
import { card, muted } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { personAvatar } from '../person-switch.js';

/** Vybraní lidé bez těch, kdo mezitím z appky zmizeli. */
export const keepActive = (state, chosen) => chosen.filter((id) => activePeople(state).some((person) => person.id === id));
export const togglePerson = (chosen, personId) => (chosen.includes(personId) ? chosen.filter((id) => id !== personId) : [...chosen, personId]);
export const hasTrained = (state, personId, day) => Boolean(sessionOn(personView(state, personId).sessions, day)?.entries.length);

export function createPeoplePicker(app) {
  let chosen = null; // null = výchozí: majitel telefonu, na společném zařízení nikdo
  const selected = () => {
    const { personId } = deviceOf(app.state());
    return keepActive(app.state(), chosen ?? (personId ? [personId] : []));
  };
  return {
    selected,
    reset() { chosen = null; },
    render(day) {
      const people = activePeople(app.state());
      if (people.length < 2) return null;
      const current = selected();
      return card({ id: 'people-card' }, el('h2', { textContent: 'Kdo dnes cvičí' }),
        el('div', { className: 'pick-people' }, people.map((person) => {
          const order = current.indexOf(person.id);
          return el('button', { type: 'button', 'aria-pressed': String(order >= 0), 'data-person': person.id, onclick: () => {
            chosen = togglePerson(current, person.id);
            app.render();
          } },
          el('span', { className: 'order', textContent: order >= 0 ? order + 1 : '' }), personAvatar(person, people), el('span', { className: 'grow' }, person.name,
            hasTrained(app.state(), person.id, day) ? el('small', { className: 'accent', textContent: '✓ odcvičeno' }) : null));
        })), muted('Pořadí klepnutí je pořadí cvičení.'));
    },
  };
}
