// Trénink víc lidí najednou: každý má vlastní seznam karet, stejný cvik má u všech stejný `slot`.
import { newId } from '../core/ids.js';

export const isClosed = (row) => Boolean(row.completedAt || row.isSkipped);
export const hasOpenRows = (card) => card.sets.some((row) => !isClosed(row));
export const closedCount = (card) => card.sets.filter(isClosed).length;

/** lanes = [{ personId, card }] v pořadí cvičení. null = všichni mají hotovo. */
export function whoseTurn(lanes) {
  const waiting = lanes.filter(({ card }) => hasOpenRows(card));
  const fewest = Math.min(...waiting.map(({ card }) => closedCount(card)));
  return waiting.find(({ card }) => closedCount(card) === fewest)?.personId ?? null;
}

/** Čí série karta ukazuje: ručně vybraný člověk, ten, kdo je na řadě, a po docvičení ten, kdo ještě nehodnotil. */
export const shownPerson = (lanes, chosen, isWaiting = () => false) => (
  lanes.some(({ personId }) => personId === chosen) ? chosen : whoseTurn(lanes) ?? (lanes.find(isWaiting) ?? lanes[0]).personId);

/** Vynechá první nehotovou sérii, aby se na člověka nečekalo. */
export function skipRow(card) {
  const index = card.sets.findIndex((row) => !isClosed(row));
  return index === -1 ? card : { ...card, sets: card.sets.with(index, { ...card.sets[index], weight: '', reps: '', duration: '', isSkipped: true }) };
}

const withKeys = (cards) => cards.map((card, index) => (
  { card, key: `${card.name}#${cards.slice(0, index).filter((other) => other.name === card.name).length}` }));

/** Srovná uložené karty lidí pod sebe. Kdo cvik nemá, dostane novou kartu z `makeCard(personId, vzor)`. */
export function alignCards(lists, people, makeCard) {
  const keyed = Object.fromEntries(people.map((personId) => [personId, withKeys(lists[personId])]));
  const slots = new Map(people.flatMap((personId) => keyed[personId]).toReversed().map(({ key, card }) => [key, card]));
  const keys = [...new Set(people.flatMap((personId) => keyed[personId].map(({ key }) => key)))].map((key) => ({ key, slot: newId() }));
  return Object.fromEntries(people.map((personId) => [personId, keys.map(({ key, slot }) => (
    { ...(keyed[personId].find((item) => item.key === key)?.card ?? makeCard(personId, slots.get(key))), slot }))]));
}
