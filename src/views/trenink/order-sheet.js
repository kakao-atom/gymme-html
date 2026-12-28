// Pořadí lidí během tréninku.
import { personName } from '../../domain/people.js';
import { button, iconButton, muted } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { makeSortable } from '../../ui/gestures.js';
import { icon } from '../../ui/icons.js';
import { openSheet } from '../../ui/sheet.js';

export function openOrder(app) {
  const { workout } = app;
  openSheet({ title: 'Pořadí cvičení', render: (sheet) => {
    const { people } = workout.get();
    const move = (from, to) => {
      workout.setOrder(people.toSpliced(from, 1).toSpliced(to, 0, people[from]));
      sheet.refresh();
    };
    const list = el('ol', { className: 'card sortable', 'data-no-swipe': '' }, people.map((personId, index) => {
      const name = personName(app.state(), personId);
      return el('li', {}, el('strong', { textContent: `${index + 1}.` }), el('span', { className: 'grow', textContent: name }),
        iconButton('up', `Posunout ${name} nahoru`, () => move(index, index - 1), { disabled: index === 0 }),
        iconButton('down', `Posunout ${name} dolů`, () => move(index, index + 1), { disabled: index === people.length - 1 }),
        el('span', { className: 'drag', 'data-drag': '' }, icon('grip', 20)));
    }));
    makeSortable(list, move);
    return { body: [muted('Přetáhni za úchyt nebo použij šipky.'), list], footer: button('Hotovo', sheet.close) };
  } });
}
