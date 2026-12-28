// Zdroj: Gymme/Views/WorkoutTab/WorkoutView+Actions.swift (startWorkout, completeSet, saveWorkout, endWorkout)
// Rozpracovaný trénink. Drží se v localStorage, aby přežil znovunačtení stránky.
import { newId } from '../../core/ids.js';
import { completeRow, fillFromPlan, insertCard, isFilled, isMissingSets, missingPlanned, moveCard, replaceExercise, updateRow } from '../../domain/active-workout.js';
import { dayTools } from '../../domain/context.js';
import { alignCards, hasOpenRows, shownPerson, skipRow } from '../../domain/group-workout.js';
import { changeAs, deviceOf, personView } from '../../domain/people.js';
import { finishWorkout, persistCards } from '../../domain/persistence.js';
import { isCardDone, needsFeedback, ratingOf, setRating } from '../../domain/ratings.js';
import { extendRest } from '../../domain/rest.js';
import { isFinished, sessionOn } from '../../domain/workout.js';

export const DRAFT_KEY = 'gymme-draft';

/*
 * draft = { day, groupId, people: [id v pořadí], cards: { id: [karta] }, rests: { id: konec pauzy }, editing: { id: bool },
 *           chosen: { slot: ručně vybraný člověk }, removedIds: [id odebraných cviků], isResumed: karty vznikly z uloženého tréninku,
 *           collapsed: { slot: sbalená karta } }
 * Seznamy karet jsou u všech stejně dlouhé a ve stejném pořadí.
 */
function readDraft(local, personId) {
  try {
    const draft = JSON.parse(local.getItem(DRAFT_KEY));
    if (!draft?.day) return null;
    if (Array.isArray(draft.people)) return draft;
    if (!Array.isArray(draft.cards)) return null;
    // starší verze: jeden člověk
    return {
      day: draft.day, groupId: null, people: [personId], cards: { [personId]: draft.cards.map((card) => ({ ...card, slot: newId() })) },
      rests: { [personId]: draft.restEndsAt }, editing: { [personId]: draft.isEditing }, chosen: {}, removedIds: [] };
  } catch (error) {
    console.warn('Rozpracovaný trénink nešel načíst', error);
    return null;
  }
}

export function createWorkout({ store, local, now, today }) {
  const owner = () => deviceOf(store.get()).personId ?? store.get().people[0].id;
  let draft = readDraft(local, owner());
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
  const tools = (personId, day) => dayTools(personView(store.get(), personId), day, today());
  const forPeople = (people, make) => Object.fromEntries(people.map((personId) => [personId, make(personId)]));
  /** Změní seznam karet každému člověku. */
  const patchCards = (change, more, options) => patch({ cards: forPeople(draft.people, (personId) => change(draft.cards[personId], personId)), ...more }, options);
  const changeCard = (cardId, change, options) => (
    patchCards((cards) => cards.map((card) => (card.id === cardId ? change(card) : card)), {}, options));
  const ownerOf = (cardId) => draft.people.find((personId) => draft.cards[personId].some((card) => card.id === cardId));
  const hasSets = (personId) => draft.cards[personId].some((card) => card.sets.some(isFilled));
  const canFinish = () => Boolean(draft?.people.some(hasSets));
  const lanes = (index) => draft.people.map((personId) => ({ personId, card: draft.cards[personId][index] }));
  const withoutChoice = (cardId) => {
    const { slot } = draft.cards[ownerOf(cardId)].find((card) => card.id === cardId);
    return { ...draft.chosen, [slot]: null };
  };

  function open(day, people, lists, { isResumed = false, isSilent = false } = {}) {
    const isEditing = (personId) => {
      const session = sessionOn(personView(store.get(), personId).sessions, day);
      return Boolean(session && isFinished(session));
    };
    set({ day, groupId: people.length > 1 ? newId() : null, people, cards: lists, rests: {}, editing: forPeople(people, isEditing), chosen: {}, removedIds: [], isResumed }, { isSilent });
  }
  /** Stejný cvik pro všechny, každý se svou nápovědou a vahami. */
  const newSlot = (makeCard) => {
    const slot = newId();
    return (personId) => ({ ...makeCard(personId), slot });
  };
  /** Karta plánu ke kartě z uloženého tréninku, null = cvik v plánu není. */
  const plannedCard = (personId, card) => {
    const dayTool = tools(personId, draft.day);
    const planned = dayTool.plan.exercises.find((exercise) => exercise.name === card.name);
    return planned ? dayTool.planCard(planned) : null;
  };
  const missingExercises = () => missingPlanned(draft.cards[draft.people[0]], tools(draft.people[0], draft.day).plan.exercises);
  // v novém tréninku chybí jen série, které uživatel sám odebral
  const isResumed = () => Boolean(draft.isResumed ?? Object.values(draft.editing).some(Boolean));
  /** Vrátí do tréninku neodcvičený zbytek plánu: chybějící cviky na konec, u načteného tréninku i chybějící série. */
  function fill() {
    const missing = missingExercises().map((planned) => newSlot((personId) => tools(personId, draft.day).planCard(planned)));
    const completed = (personId, card) => {
      const planned = isResumed() ? plannedCard(personId, card) : null;
      return planned ? fillFromPlan(card, planned) : card;
    };
    patchCards((cards, personId) => [...cards.map((card) => completed(personId, card)), ...missing.map((makeCard) => makeCard(personId))]);
  }
  const findCard = (cardId) => draft.cards[ownerOf(cardId)].find((card) => card.id === cardId);
  const isWaiting = ({ personId, card }) => needsFeedback(card, ratingOf(store.get(), personId, card.name));
  /** Kdo hodnotil, uvolní kartu dalšímu, až má vyplněné oboje. */
  function releaseCard(cardId) {
    if (draft.people.length > 1 && !isWaiting({ personId: ownerOf(cardId), card: findCard(cardId) })) patch({ chosen: withoutChoice(cardId) });
  }
  const saveOptions = () => ({ day: draft.day, now: now(), groupId: draft.groupId, removedIds: draft.removedIds });

  const persist = (personId) => {
    const options = { ...saveOptions(), cards: draft.cards[personId] };
    store.update((state) => changeAs(state, personId, (view) => persistCards(view, options)));
  };
  const draftRating = (personId, card) => {
    const { stars = null, note = '' } = card.rating ?? ratingOf(store.get(), personId, card.name) ?? {};
    return { stars, note };
  };
  const saveRatings = (state, people, cards) => people.flatMap((personId) => cards[personId].filter((card) => card.rating).map((card) => ({ personId, card })))
    .reduce((next, { personId, card }) => setRating(next, personId, card.name, card.rating, today()), state);

  return {
    get: () => draft,
    cards: (personId) => draft.cards[personId],
    lanes,
    /** Čí série ukazuje karta s daným pořadím. */
    shown: (index) => shownPerson(lanes(index), draft.chosen[draft.cards[draft.people[0]][index].slot], isWaiting),
    show: (index, personId) => patch({ chosen: { ...draft.chosen, [draft.cards[personId][index].slot]: personId } }),
    canFinish, changeCard,
    isCollapsed: (slot) => Boolean(draft.collapsed?.[slot]),
    toggleCollapsed: (slot) => patch({ collapsed: { ...draft.collapsed, [slot]: !draft.collapsed?.[slot] } }),
    subscribe(listener) { listeners = [...listeners, listener]; },
    start: (day, people = [owner()]) => open(day, people, forPeople(people, () => [])),
    resume(day, people = [owner()], options = {}) {
      const saved = forPeople(people, (personId) => tools(personId, day).savedCards());
      open(day, people, alignCards(saved, people, (personId, card) => tools(personId, day).pickCard(card)), { ...options, isResumed: true });
    },
    /** Pokračování nedokončeného tréninku, klidně začatého na jiném zařízení: hotové série a zbytek plánu. */
    continueWorkout(day, people = [owner()]) {
      this.resume(day, people, { isSilent: true });
      fill();
    },
    /** Začne podle plánu, nebo do rozpracovaného tréninku doplní, co z plánu chybí. */
    startFromPlan(day, people = [owner()]) {
      if (!draft) open(day, people, forPeople(people, () => []), { isSilent: true });
      fill();
    },
    /** Je v plánu něco, co na obrazovce chybí? */
    hasMissing: () => missingExercises().length > 0 || (isResumed() && draft.people.some((personId) => draft.cards[personId].some((card) => {
      const planned = plannedCard(personId, card);
      return Boolean(planned && isMissingSets(card, planned));
    }))),
    /** Zápis z pole; obrazovku nepřekresluje. */
    edit: (cardId, rowId, change) => changeCard(cardId, (card) => updateRow(card, rowId, { ...change, isSkipped: false }), { isSilent: true }),
    /** position: 'start' | 'end' */
    addExercise(pick, position = 'end') {
      const makeCard = newSlot((personId) => tools(personId, draft.day).pickCard(pick));
      patchCards((cards, personId) => insertCard(cards, makeCard(personId), position));
    },
    swapExercise: (index, pick) => patchCards((cards, personId) => (
      cards.with(index, replaceExercise(cards[index], pick, tools(personId, draft.day).hintFor(pick))))),
    removeCard: (index) => patchCards((cards) => cards.toSpliced(index, 1),
      { removedIds: [...draft.removedIds, ...lanes(index).map(({ card }) => card.id)] }),
    move: (from, to) => patchCards((cards) => moveCard(cards, from, to)),
    setOrder: (people) => patch({ people }),
    /** ✓ u série: hned ji uloží, spustí pauzu a pustí dalšího. Vrátí false, když není co uložit. */
    complete(cardId, rowId) {
      const personId = ownerOf(cardId);
      const done = completeRow(draft.cards[personId].find((card) => card.id === cardId), rowId, now());
      if (!done) return false;
      const cards = draft.cards[personId].map((card) => (card.id === cardId ? done.card : card));
      const nextRest = cards.some(hasOpenRows) && done.row.restSeconds > 0 ? now().getTime() + done.row.restSeconds * 1000 : null;
      patch({
        cards: { ...draft.cards, [personId]: cards }, chosen: withoutChoice(cardId),
        rests: { ...draft.rests, [personId]: done.isNew ? nextRest : draft.rests[personId] ?? null } });
      persist(personId);
      return true;
    },
    /** Náročnost cviku v tomhle tréninku. Ukládá se hned, stejně jako odkliknutá série. */
    setEffort(cardId, effort) {
      const personId = ownerOf(cardId);
      changeCard(cardId, (card) => ({ ...card, effort }));
      if (isCardDone(findCard(cardId))) persist(personId);
      releaseCard(cardId);
    },
    /** Rozepsané hodnocení cviku: { stars, note }, uloží ho až potvrzení nebo konec tréninku. */
    rating: (cardId) => draftRating(ownerOf(cardId), findCard(cardId)),
    editRating: (cardId, change) => changeCard(cardId, (card) => ({ ...card, rating: { ...draftRating(ownerOf(cardId), card), ...change } })),
    toggleRating: (cardId) => changeCard(cardId, (card) => ({ ...card, rating: null, isRatingOpen: !card.isRatingOpen })),
    confirmRating(cardId) {
      const personId = ownerOf(cardId);
      const card = findCard(cardId);
      if (card.rating) store.update((state) => setRating(state, personId, card.name, card.rating, today()));
      changeCard(cardId, (item) => ({ ...item, rating: null, isRatingOpen: false, isRatingClosed: true }));
      releaseCard(cardId);
    },
    /** Vynechá sérii, aby se na člověka nečekalo. */
    skipSet(cardId) {
      const chosen = withoutChoice(cardId);
      patchCards((cards) => cards.map((card) => (card.id === cardId ? skipRow(card) : card)), { chosen });
    },
    extendRest: (personId = draft.people[0]) => patch({ rests: { ...draft.rests, [personId]: extendRest(draft.rests[personId], now().getTime()) } }),
    skipRest: (personId = draft.people[0]) => patch({ rests: { ...draft.rests, [personId]: null } }),
    /** Uloží trénink všem najednou. Karty na obrazovce zůstanou, zavírá je až `end`. */
    finish() {
      if (!canFinish()) return false;
      const { people, cards, editing, day, groupId } = draft;
      const options = { ...saveOptions(), today: today() };
      // kdo nakonec nemá žádnou sérii, tomu po odkliknutém a odebraném zápisu nic nezůstane
      const dropEmpty = (view) => ({ ...view, sessions: view.sessions.filter((session) => (
        session.date !== day || session.finishedAt || !groupId || session.groupId !== groupId)) });
      const save = (personId) => (view) => (
        hasSets(personId) ? finishWorkout(view, { ...options, cards: cards[personId], isEditing: editing[personId] }) : dropEmpty(view));
      store.update((state) => people.reduce((next, personId) => changeAs(next, personId, save(personId)), saveRatings(state, people, cards)));
      patch({ rests: {}, editing: forPeople(people, () => true) });
      return true;
    },
    end: () => set(null),
  };
}
