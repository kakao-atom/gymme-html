// Zdroj: Gymme/Views/WorkoutTab/WorkoutView+Actions.swift (startWorkout, completeSet, saveWorkout, endWorkout)
// Rozpracovaný trénink. Drží se v localStorage, aby přežil znovunačtení stránky.
import { completeRow, insertCard, isFilled, missingPlanned, moveCard, replaceExercise, updateRow } from '../../domain/active-workout.js';
import { dayTools } from '../../domain/context.js';
import { finishWorkout, persistCards } from '../../domain/persistence.js';
import { extendRest } from '../../domain/rest.js';
import { isFinished, sessionOn } from '../../domain/workout.js';

export const DRAFT_KEY = 'gymme-draft';

function readDraft(local) {
  try {
    const draft = JSON.parse(local.getItem(DRAFT_KEY));
    return draft && Array.isArray(draft.cards) && draft.day ? draft : null;
  } catch (error) {
    console.warn('Rozpracovaný trénink nešel načíst', error);
    return null;
  }
}

export function createWorkout({ store, local, now, today }) {
  let draft = readDraft(local);
  let listeners = [];

  function set(next, { isSilent = false } = {}) {
    draft = next;
    try {
      if (draft) local.setItem(DRAFT_KEY, JSON.stringify(draft));
      else local.removeItem(DRAFT_KEY);
    } catch (error) {
      console.warn('Rozpracovaný trénink se neuložil', error);
    }
    if (!isSilent) listeners.forEach((listener) => listener());
  }
  const patch = (change, options) => set({ ...draft, ...change }, options);
  const tools = (day) => dayTools(store.get(), day, today());
  const changeCard = (cardId, change, options) => (
    patch({ cards: draft.cards.map((card) => (card.id === cardId ? change(card) : card)) }, options));
  const canFinish = () => Boolean(draft?.cards.some((card) => card.sets.some(isFilled)));

  function open(day, cards) {
    const session = sessionOn(store.get().sessions, day);
    set({ day, cards, restEndsAt: null, isEditing: Boolean(session && isFinished(session)) });
  }

  return {
    get: () => draft,
    canFinish, changeCard,
    subscribe(listener) { listeners = [...listeners, listener]; },
    start: (day) => open(day, []),
    resume: (day) => open(day, tools(day).savedCards()),
    /** Začne podle plánu, nebo do rozpracovaného tréninku doplní chybějící cviky. */
    startFromPlan(day) {
      const { plan, planCard } = tools(day);
      const cards = [...(draft?.cards ?? []), ...missingPlanned(draft?.cards ?? [], plan.exercises).map(planCard)];
      if (draft) patch({ cards });
      else open(day, cards);
    },
    /** Zápis z pole; obrazovku nepřekresluje. */
    edit: (cardId, rowId, change) => changeCard(cardId, (card) => updateRow(card, rowId, change), { isSilent: true }),
    /** position: 'start' | 'end' */
    addExercise: (pick, position = 'end') => patch({ cards: insertCard(draft.cards, tools(draft.day).pickCard(pick), position) }),
    swapExercise: (cardId, pick) => changeCard(cardId, (card) => replaceExercise(card, pick, tools(draft.day).hintFor(pick))),
    removeCard: (cardId) => patch({ cards: draft.cards.filter((card) => card.id !== cardId) }),
    move: (from, to) => patch({ cards: moveCard(draft.cards, from, to) }),
    /** ✓ u série: hned ji uloží a spustí pauzu. Vrátí false, když není co uložit. */
    complete(cardId, rowId) {
      const done = completeRow(draft.cards.find((card) => card.id === cardId), rowId, now());
      if (!done) return false;
      const cards = draft.cards.map((card) => (card.id === cardId ? done.card : card));
      const { day } = draft;
      const hasOpenSets = cards.some((card) => card.sets.some((row) => !row.completedAt));
      const nextRest = hasOpenSets && done.row.restSeconds > 0 ? now().getTime() + done.row.restSeconds * 1000 : null;
      patch({ cards, restEndsAt: done.isNew ? nextRest : draft.restEndsAt });
      store.update((state) => persistCards(state, { day, cards, now: now() }));
      return true;
    },
    extendRest: () => patch({ restEndsAt: extendRest(draft.restEndsAt, now().getTime()) }),
    skipRest: () => patch({ restEndsAt: null }),
    /** Uloží celý trénink. Karty na obrazovce zůstanou, zavírá je až `end`. */
    finish() {
      if (!canFinish()) return false;
      const { day, cards, isEditing } = draft;
      store.update((state) => finishWorkout(state, { day, today: today(), cards, now: now(), isEditing }));
      patch({ restEndsAt: null, isEditing: true });
      return true;
    },
    end: () => set(null),
  };
}
