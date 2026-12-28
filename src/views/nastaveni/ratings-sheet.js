// Nastavení → Trénink → Hodnocení cviků: přehled oblíbených a špatných cviků zobrazeného člověka.
import { ratingList, ratingOf, setRating } from '../../domain/ratings.js';
import { button, emptyState, field, muted, textArea } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { openSheet } from '../../ui/sheet.js';
import { personSwitch } from '../person-switch.js';
import { starPicker, starsText } from '../rating-parts.js';

function openRating(app, name) {
  const personId = app.person();
  let form = { stars: null, note: '', ...ratingOf(app.state(), personId, name) };
  const save = (rating) => app.store.update((state) => setRating(state, personId, name, rating, app.today()));
  openSheet({ title: 'Hodnocení cviku', render: (sheet) => ({
    body: [el('strong', { textContent: name }), starPicker('edit', form.stars, (stars) => {
      form = { ...form, stars };
      sheet.refresh();
    }), field('Poznámka', textArea('rating-edit-note', form.note, (note) => { form = { ...form, note }; }, { rows: 3 })),
    button('Smazat hodnocení', () => {
      sheet.close();
      save({});
    }, { kind: 'text danger' })],
    footer: button('Uložit', () => {
      sheet.close();
      save(form);
    }) }) });
}

export function openRatings(app) {
  openSheet({ title: 'Hodnocení cviků', className: 'tall', render: () => {
    const list = ratingList(app.state(), app.person());
    return { body: [personSwitch(app), list.length ? [muted('Od nejhorších. Klepnutím hodnocení upravíš.'), list.map(({ name, stars, note }) => (
      el('button', { type: 'button', className: 'link rated', onclick: () => openRating(app, name) }, el('strong', { textContent: name }),
        el('span', { className: 'accent', textContent: starsText(stars) }), note ? el('small', { textContent: note }) : null)))]
      : emptyState('list', 'Zatím žádné hodnocení', 'Cvik ohodnotíš v tréninku po poslední sérii.')] };
  } });
}
