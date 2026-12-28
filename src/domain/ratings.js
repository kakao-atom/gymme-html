// Dvě různá hodnocení. Obě jsou zatím jen záznam, plán ani doporučené váhy podle nich appka nemění.
// - Oblíbenost cviku: jednou pro člověka a cvik, { [personId]: { [cvik]: { stars, note, ratedOn } } } ve `state.exerciseRatings`.
// - Náročnost: pokaždé, u cviku v tréninku (`entry.effort`), tedy vedle vah, se kterými se cvičilo.
import { isClosed } from './group-workout.js';
import { isWarmup } from './workout.js';

export const MAX_STARS = 5;
export const STAR_LABELS = ['', 'Špatný, vyměnit', 'Spíš ne', 'V pohodě', 'Dobrý', 'Oblíbený, nechat'];
export const EFFORT_LABELS = ['', 'Velmi lehké', 'Lehké', 'Akorát', 'Těžké', 'Na maximum'];
export const MAX_EFFORT = EFFORT_LABELS.length - 1;

export const ratingOf = (state, personId, name) => state.exerciseRatings?.[personId]?.[name] ?? null;

/** Bez hvězdiček i poznámky se hodnocení smaže. */
export function setRating(state, personId, name, { stars = null, note = '' }, day) {
  const { [name]: previous, ...others } = state.exerciseRatings?.[personId] ?? {};
  const text = note.trim();
  if (!stars && !text && !previous) return state;
  const own = stars || text ? { ...others, [name]: { stars, note: text, ratedOn: day } } : others;
  return { ...state, exerciseRatings: { ...state.exerciseRatings, [personId]: own } };
}

/** Hodnocení člověka od nejhoršího; cviky jen s poznámkou na konci. */
export const ratingList = (state, personId) => Object.entries(state.exerciseRatings?.[personId] ?? {})
  .map(([name, rating]) => ({ name, ...rating }))
  .toSorted((a, b) => (a.stars ?? MAX_STARS + 1) - (b.stars ?? MAX_STARS + 1) || a.name.localeCompare(b.name, 'cs'));

/** Všechny série jsou odkliknuté nebo vynechané a aspoň jedna se opravdu odcvičila. */
export const isCardDone = (card) => card.sets.every(isClosed) && card.sets.some((row) => row.completedAt);

/** Náročnost se hodnotí až po celém cviku a jen když se odcvičila i jiná než rozehřívací série. */
export const showsEffort = (card) => isCardDone(card) && card.sets.some((row) => row.completedAt && !isWarmup(row));

/** Řádek s hvězdičkami: sám jen u hotového a ještě neohodnoceného cviku, jinak na vyžádání. */
export const showsRating = (card, saved) => Boolean(card.isRatingOpen || (isCardDone(card) && !saved?.stars && !card.isRatingClosed));

export const needsFeedback = (card, saved) => isCardDone(card) && ((showsEffort(card) && !card.effort) || showsRating(card, saved));

/** Naposledy zapsaná náročnost cviku: { date, effort, sets }. */
export function lastEffort(sessions, name) {
  const [last] = sessions.flatMap(({ date, entries }) => entries.filter((entry) => entry.exerciseName === name && entry.effort)
    .map(({ effort, sets }) => ({ date, effort, sets }))).toSorted((a, b) => b.date.localeCompare(a.date));
  return last ?? null;
}
