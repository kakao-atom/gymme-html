// Zdroj: Gymme/Views/WorkoutTab/ExerciseCardView.swift, WorkoutView+Panels.swift (activeWorkoutPanel)
import { formatDay } from '../../core/dates.js';
import {
  addWarmupRow, addWorkingRow, cardEstimate, doneSets, hasEnteredValues, isCardOfHolds, isFilled, removeRow, rowPlaceholders, updateRow,
} from '../../domain/active-workout.js';
import { closedCount, hasOpenRows } from '../../domain/group-workout.js';
import { personName } from '../../domain/people.js';
import { EFFORT_LABELS, ratingOf, showsEffort, showsRating } from '../../domain/ratings.js';
import { sideLabel } from '../../domain/plan.js';
import { techniqueLabel } from '../../domain/training.js';
import { SET_TYPES, weightLabel } from '../../domain/workout.js';
import { button, iconButton, muscleBadge, row as line, spacer } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { setCountLabel, setsSummary } from '../../ui/format.js';
import { makeSortable } from '../../ui/gestures.js';
import { holdToSort, scrollPage } from '../../ui/hold-sort.js';
import { icon, muscleIcon } from '../../ui/icons.js';
import { unlockSound } from '../../ui/rest-alarm.js';
import { ask, toast } from '../../ui/sheet.js';
import { openExercisePicker } from '../exercise-picker.js';
import { loadHint, planDayHeader } from '../plan-parts.js';
import { effortPicker, openRatingNote, starPicker } from '../rating-parts.js';
import { openOrder } from './order-sheet.js';
import { createRestBar } from './rest-bar.js';

const SAVED_MS = 1500;

export function createActivePanel(app) {
  const { workout } = app;
  let isReordering = false;
  let isSaved = false;
  const restBar = createRestBar(app);

  const estimateText = (card) => (cardEstimate(card) > 0 ? `Odh. 1RM: ${cardEstimate(card)} kg` : '');
  const setReordering = (next) => {
    document.activeElement?.blur();
    isReordering = next;
    app.render();
  };

  // --- Série ---

  /** Po psaní se upraví jen barva typu, odhad maxima a tlačítko Uložit. */
  function afterTyping(cardId, rowId) {
    const card = workout.get().people.flatMap(workout.cards).find((item) => item.id === cardId);
    const isRowFilled = isFilled(card.sets.find((item) => item.id === rowId));
    document.getElementById(`type-${rowId}`)?.classList.toggle('filled', isRowFilled);
    const estimate = document.getElementById(`estimate-${cardId}`);
    if (estimate) estimate.textContent = estimateText(card);
    const save = document.getElementById('save-workout');
    if (save) save.disabled = !workout.canFinish();
  }

  function setInput(card, set, key, placeholder) {
    const label = { weight: weightLabel(card.name), reps: 'Opakování', duration: 'Čas (s)' }[key];
    return el('input', {
      type: 'text', className: 'set-input', inputMode: key === 'weight' ? 'decimal' : 'numeric', enterKeyHint: 'next', autocomplete: 'off',
      'aria-label': label, 'data-key': `${key}-${set.id}`, placeholder, value: set[key],
      oninput: (event) => {
        workout.edit(card.id, set.id, { [key]: event.target.value.trim() });
        afterTyping(card.id, set.id);
      } });
  }

  const complete = (card, set) => {
    unlockSound();
    if (!workout.complete(card.id, set.id)) toast('Doplň váhu a opakování.', true);
  };

  function setRow(card, set) {
    const type = SET_TYPES[set.setType];
    const placeholders = rowPlaceholders(card, set);
    const isHold = set.holdSeconds != null;
    return el('div', { className: 'set' },
      el('div', { className: 'set-row' },
        el('button', { type: 'button', id: `type-${set.id}`, className: `set-type ${isFilled(set) ? 'filled' : ''}`, textContent: set.setType,
          'aria-label': `Typ série: ${type.name}`, title: type.name, style: { '--type': type.color },
          onclick: () => workout.changeCard(card.id, (item) => updateRow(item, set.id, { setType: type.next })) }),
        setInput(card, set, 'weight', placeholders.weight),
        setInput(card, set, isHold ? 'duration' : 'reps', placeholders.reps),
        iconButton('check', set.completedAt ? 'Uložit opravu série' : 'Uložit sérii', () => complete(card, set), { className: set.completedAt ? 'done' : 'todo', size: 20 }),
        iconButton('close', 'Odebrat sérii', () => workout.changeCard(card.id, (item) => removeRow(item, set.id)), { className: 'quiet', size: 14 })),
      set.isSkipped ? el('small', { className: 'note', textContent: 'Vynecháno' }) : null,
      set.techniques.length ? el('small', { className: 'note', textContent: set.techniques.map(techniqueLabel).join(' · ') }) : null);
  }

  // --- Karta cviku ---

  const isGroup = () => workout.get().people.length > 1;

  async function swap(card, index) {
    if (workout.lanes(index).some((lane) => hasEnteredValues(lane.card)) && !(await ask('Vyměnit cvik? Zadané hodnoty se smažou.', 'Vyměnit', { isDanger: true }))) return;
    openExercisePicker(app, { title: 'Vyměnit cvik', categoryID: card.combo?.categoryID ?? null, excludedNames: [card.name],
      onPick: (pick) => workout.swapExercise(index, pick) });
  }

  /** Lidé v pořadí cvičení; zvýrazněný je ten, čí série jsou vidět. */
  const turnTabs = (index, shown) => el('div', { className: 'turns', role: 'group', 'aria-label': 'Kdo je na řadě' }, workout.lanes(index).map(({ personId, card }, order) => (
    el('button', { type: 'button', 'aria-pressed': String(personId === shown), 'data-key': `turn-${card.slot}-${personId}`, onclick: () => workout.show(index, personId) },
      el('span', { textContent: `${order + 1} ${personName(app.state(), personId)}` }), el('small', { textContent: `${closedCount(card)}/${card.sets.length}` })))));

  /** Oblíbenost cviku, ptá se jen jednou. */
  function ratingRow(card) {
    const { stars, note } = workout.rating(card.id);
    return el('div', { className: 'set-row rating-row' },
      el('button', { type: 'button', className: `set-type rating-note ${note ? 'filled' : ''}`, 'aria-label': note ? 'Upravit poznámku ke cviku' : 'Přidat poznámku ke cviku',
        onclick: () => openRatingNote({ name: card.name, note, onSave: (next) => workout.editRating(card.id, { note: next }) }) }, icon('pencil', 18)),
      starPicker(card.id, stars, (next) => workout.editRating(card.id, { stars: next })),
      iconButton('check', 'Potvrdit hodnocení cviku', () => workout.confirmRating(card.id), { className: 'todo', size: 20 }));
  }
  /** Náročnost dnešního výkonu, po docvičení je vidět pořád. U cviku jen s rozehřátím se neukáže. */
  const effortRow = (card) => el('div', { className: 'effort-row' },
    line(el('small', { textContent: 'Jak těžké to bylo' }), spacer(), el('small', { className: 'strong', textContent: EFFORT_LABELS[card.effort ?? 0] })),
    effortPicker(card.id, card.effort, (effort) => workout.setEffort(card.id, effort)));

  /** Název sbalí a rozbalí kartu; podržením se karta pořád přesouvá. */
  const title = (card, isCollapsed) => el('h3', {}, el('button', { type: 'button', className: 'exercise-title', 'data-hold': '', 'data-key': `title-${card.slot}`,
    'aria-expanded': String(!isCollapsed), onclick: () => workout.toggleCollapsed(card.slot) }, el('span', { textContent: card.name }), icon(isCollapsed ? 'right' : 'down', 16)));

  /** Sbalená karta: kolik sérií je hotovo a co se odcvičilo, u víc lidí stav každého. */
  function collapsedCard(card, index) {
    const progress = (item) => `${closedCount(item)}/${item.sets.length}`;
    const isDone = workout.lanes(index).every((lane) => !hasOpenRows(lane.card));
    const text = isGroup() ? workout.lanes(index).map((lane) => `${personName(app.state(), lane.personId)} ${progress(lane.card)}`).join(' · ')
      : [`${progress(card)} sérií`, setsSummary(doneSets(card))].filter(Boolean).join(' · ');
    return el('section', { id: `card-${card.slot}`, className: 'card exercise collapsed', 'aria-label': card.name },
      el('header', { className: 'exercise-header' }, muscleIcon(card.muscleGroup), el('div', { className: 'grow' }, title(card, true),
        el('small', { className: `exercise-summary ${isDone ? 'accent' : ''}`, textContent: `${isDone ? '✓ ' : ''}${text}` }))));
  }

  function exerciseCard(_, index) {
    const shown = workout.shown(index);
    const { card } = workout.lanes(index).find(({ personId }) => personId === shown);
    if (workout.isCollapsed(card.slot)) return collapsedCard(card, index);
    const saved = ratingOf(app.state(), shown, card.name);
    const header = el('header', { className: 'exercise-header' }, muscleIcon(card.muscleGroup),
      el('div', { className: 'grow' }, title(card, false),
        el('div', { className: 'badges' }, muscleBadge(card.muscleGroup), card.supersetID ? el('small', { className: 'accent strong', textContent: 'Supersérie' }) : null,
          saved ? el('button', { type: 'button', className: 'rating-badge', 'aria-label': 'Upravit hodnocení cviku', 'aria-expanded': String(Boolean(card.isRatingOpen)),
            onclick: () => workout.toggleRating(card.id), textContent: `★ ${saved.stars ?? '–'}` }) : null)),
      iconButton('swap', 'Vyměnit cvik', () => swap(card, index)), iconButton('close', 'Odebrat cvik', () => workout.removeCard(index)));
    const repsLabel = isCardOfHolds(card) ? 'Čas (s)' : card.perSide ? `Opak./${sideLabel(card.muscleGroup)}` : 'Opak.';
    return el('section', { id: `card-${card.slot}`, className: 'card exercise', 'aria-label': card.name }, header,
      isGroup() ? turnTabs(index, shown) : null, loadHint(card.hint, card.note),
      el('div', { className: 'set-row set-head', 'aria-hidden': 'true' }, ['Typ', weightLabel(card.name), repsLabel, '', ''].map((textContent) => el('small', { textContent }))),
      card.sets.map((set) => setRow(card, set)),
      showsRating(card, saved) ? ratingRow(card) : null, showsEffort(card) ? effortRow(card) : null,
      el('small', { id: `estimate-${card.id}`, className: 'estimate', textContent: estimateText(card) }),
      el('div', { className: 'add-row' },
        button('Rozehřátí', () => workout.changeCard(card.id, addWarmupRow), { kind: 'text warmup', iconName: 'plus' }),
        button('Série', () => workout.changeCard(card.id, addWorkingRow), { kind: 'text', iconName: 'plus' }),
        isGroup() && hasOpenRows(card) ? button('Vynechat', () => workout.skipSet(card.id), { kind: 'text quiet' }) : null));
  }

  /** Karta puštěná po přetažení zůstane na obrazovce tam, kde byla pod prstem. */
  function drop(cards, { from, to, top }) {
    if (to !== from) workout.move(from, to);
    queueMicrotask(() => {
      const node = document.getElementById(`card-${cards[from].slot}`);
      if (node) scrollPage(node.getBoundingClientRect().top - top);
    });
  }

  function exerciseList(cards) {
    const list = el('div', { className: 'exercise-list' }, cards.map(exerciseCard));
    if (cards.length > 1) holdToSort(list, { handle: '.exercise-header', onDrop: (result) => drop(cards, result) });
    return list;
  }

  // --- Celý panel ---

  async function cancel() {
    const question = 'Zrušit trénink? Neuložené hodnoty se ztratí, uložené série zůstanou.';
    const needsAsk = workout.get().people.flatMap(workout.cards).some(hasEnteredValues);
    if (needsAsk && !(await ask(question, 'Zrušit trénink', { cancelLabel: 'Pokračovat', isDanger: true }))) return;
    isReordering = false;
    workout.end();
  }

  function header(plan, day, canReorder) {
    return el('section', { className: 'card' }, line(
      plan.isPlannedTraining && plan.primaryMuscle ? muscleIcon(plan.primaryMuscle, 24) : null,
      el('div', {}, plan.isPlannedTraining ? planDayHeader(plan, { isCompact: true }) : el('h2', { className: 'accent', textContent: 'Vlastní trénink' }),
        el('small', { textContent: formatDay(day) })),
      spacer(), isGroup() ? button('Pořadí', () => openOrder(app), { kind: 'text' }) : null, canReorder ? iconButton('grip', 'Seřadit cviky', () => setReordering(!isReordering)) : null, button('Zrušit', cancel, { kind: 'text quiet' })));
  }

  function reorderList(cards) {
    const list = el('ol', { className: 'card sortable', 'data-no-swipe': '' }, cards.map((card, index) => el('li', {}, muscleIcon(card.muscleGroup, 18),
      el('span', { className: 'grow', textContent: card.name }), el('small', { textContent: setCountLabel(card.sets.length) }),
      iconButton('up', `Posunout ${card.name} nahoru`, () => workout.move(index, index - 1), { disabled: index === 0 }),
      iconButton('down', `Posunout ${card.name} dolů`, () => workout.move(index, index + 1), { disabled: index === cards.length - 1 }),
      el('span', { className: 'drag', 'data-drag': '' }, icon('grip', 20)))));
    makeSortable(list, (from, to) => workout.move(from, to));
    return [button('Hotovo', () => setReordering(false)), list];
  }

  const addExercise = (cards, label, position) => el('button', { type: 'button', className: 'card search-button', onclick: () => openExercisePicker(app, {
    title: label, excludedNames: cards.map((card) => card.name), onPick: (pick) => workout.addExercise(pick, position) }) },
  icon('search', 18), el('span', { textContent: label }), spacer(), icon('plus', 18));

  // --- Uložení ---

  function finish() {
    if (isSaved || !workout.finish()) return;
    isSaved = true;
    app.render();
    setTimeout(() => {
      isSaved = false;
      isReordering = false;
      workout.end();
      window.scrollTo(0, 0);
    }, SAVED_MS);
  }

  const saveButton = () => button(isSaved ? 'Uloženo!' : 'Uložit trénink', finish,
    { id: 'save-workout', className: 'save', disabled: !workout.canFinish(), iconName: isSaved ? 'check' : undefined });

  return {
    render(tools) {
      const { people, day } = workout.get();
      const cards = workout.cards(people[0]);
      const top = header(tools.plan, day, cards.length > 1);
      const missing = workout.hasMissing()
        ? button('Doplnit zbytek z plánu', () => workout.startFromPlan(day), { kind: 'outline', iconName: 'download' }) : null;
      if (!cards.length) return [top, addExercise(cards, 'Přidat cvik', 'end'), missing];
      if (isReordering && cards.length > 1) return [top, reorderList(cards)];
      return [top, addExercise(cards, 'Přidat cvik nahoru', 'start'), exerciseList(cards), missing,
        addExercise(cards, 'Přidat cvik dolů', 'end'), saveButton()];
    },
    footer: restBar,
  };
}
