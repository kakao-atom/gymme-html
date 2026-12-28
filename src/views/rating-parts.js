// Hvězdičky, náročnost a poznámka ke cviku.
import { EFFORT_LABELS, MAX_EFFORT, MAX_STARS, STAR_LABELS } from '../domain/ratings.js';
import { button, field, muted, textArea } from '../ui/components.js';
import { el } from '../ui/dom.js';
import { openSheet } from '../ui/sheet.js';

const steps = (count) => Array.from({ length: count }, (_, index) => index + 1);

/** Klepnutí na vybranou hodnotu ji zruší. */
const scale = (className, label, key, labels, value, onChange, content) => el('div', { className, role: 'group', 'aria-label': label }, steps(labels.length - 1).map((step) => (
  el('button', { type: 'button', className: step <= (value ?? 0) ? 'on' : '', 'aria-pressed': String(step === value), 'aria-label': `${step} z ${labels.length - 1}: ${labels[step]}`,
    title: labels[step], 'data-key': `${key}-${step}`, onclick: () => onChange(step === value ? null : step) }, content))));

export const starPicker = (key, value, onChange) => scale('stars', 'Hodnocení cviku', `stars-${key}`, STAR_LABELS, value, onChange, '★');
export const effortPicker = (key, value, onChange) => scale('efforts', 'Náročnost', `effort-${key}`, EFFORT_LABELS, value, onChange, null);

export const starsText = (stars) => (stars ? `${'★'.repeat(stars)}${'☆'.repeat(MAX_STARS - stars)}` : 'bez hvězdiček');
export const effortText = (effort) => `Náročnost ${effort}/${MAX_EFFORT} · ${EFFORT_LABELS[effort].toLowerCase()}`;

export function openRatingNote({ name, note, onSave }) {
  let text = note;
  openSheet({ title: 'Poznámka ke cviku', render: (sheet) => ({
    body: [muted(name), field('Poznámka', textArea('rating-note', text, (next) => { text = next; }, { rows: 4, placeholder: 'bolí rameno, nesedí mi stroj, skvělý pocit…' }))],
    footer: button('Hotovo', () => {
      onSave(text.trim());
      sheet.close();
    }) }) });
}
