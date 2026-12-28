// Zdroj: Gymme/Views/WorkoutTab/ExerciseCardView.swift, WorkoutView+Panels.swift (activeWorkoutPanel), RestTimerBanner.swift
import { formatDay } from '../../core/dates.js';
import {
  addWarmupRow, addWorkingRow, cardEstimate, hasEnteredValues, isCardOfHolds, isFilled, missingPlanned, removeRow, rowPlaceholders, updateRow,
} from '../../domain/active-workout.js';
import { sideLabel } from '../../domain/plan.js';
import { formatRest, remainingMs, REST_EXTEND_SECONDS, REST_WARNING_SECONDS } from '../../domain/rest.js';
import { techniqueLabel } from '../../domain/training.js';
import { SET_TYPES } from '../../domain/workout.js';
import { button, iconButton, muscleBadge, row as line, spacer } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { setCountLabel } from '../../ui/format.js';
import { makeSortable } from '../../ui/gestures.js';
import { holdToSort, scrollPage } from '../../ui/hold-sort.js';
import { icon, muscleIcon } from '../../ui/icons.js';
import { signal, unlockSound } from '../../ui/rest-alarm.js';
import { ask, toast } from '../../ui/sheet.js';
import { openExercisePicker } from '../exercise-picker.js';
import { loadHint, planDayHeader } from '../plan-parts.js';

const SAVED_MS = 1500;
const TICK_MS = 250;

export function createActivePanel(app) {
  const { workout } = app;
  let isReordering = false;
  let isSaved = false;
  let banner = null;
  let ticker = null;
  let signalled = { warning: null, end: null };

  const estimateText = (card) => (cardEstimate(card) > 0 ? `Odh. 1RM: ${cardEstimate(card)} kg` : '');
  const setReordering = (next) => {
    document.activeElement?.blur();
    isReordering = next;
    app.render();
  };

  // --- Série ---

  /** Po psaní se upraví jen barva typu, odhad maxima a tlačítko Uložit. */
  function afterTyping(cardId, rowId) {
    const card = workout.get().cards.find((item) => item.id === cardId);
    const isRowFilled = isFilled(card.sets.find((item) => item.id === rowId));
    document.getElementById(`type-${rowId}`)?.classList.toggle('filled', isRowFilled);
    const estimate = document.getElementById(`estimate-${cardId}`);
    if (estimate) estimate.textContent = estimateText(card);
    const save = document.getElementById('save-workout');
    if (save) save.disabled = !workout.canFinish();
  }

  function setInput(card, set, key, placeholder) {
    const label = { weight: 'Váha (kg)', reps: 'Opakování', duration: 'Čas (s)' }[key];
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
      set.techniques.length ? el('small', { className: 'note', textContent: set.techniques.map(techniqueLabel).join(' · ') }) : null);
  }

  // --- Karta cviku ---

  async function swap(card) {
    if (hasEnteredValues(card) && !(await ask('Vyměnit cvik? Zadané hodnoty se smažou.', 'Vyměnit', { isDanger: true }))) return;
    openExercisePicker(app, { title: 'Vyměnit cvik', categoryID: card.combo?.categoryID ?? null, excludedNames: [card.name],
      onPick: (pick) => workout.swapExercise(card.id, pick) });
  }

  function exerciseCard(card) {
    const header = el('header', { className: 'exercise-header' }, muscleIcon(card.muscleGroup),
      el('div', { className: 'grow' }, el('h3', { textContent: card.name }),
        el('div', { className: 'badges' }, muscleBadge(card.muscleGroup), card.supersetID ? el('small', { className: 'accent strong', textContent: 'Supersérie' }) : null)),
      iconButton('swap', 'Vyměnit cvik', () => swap(card)), iconButton('close', 'Odebrat cvik', () => workout.removeCard(card.id)));
    const repsLabel = isCardOfHolds(card) ? 'Čas (s)' : card.perSide ? `Opak./${sideLabel(card.muscleGroup)}` : 'Opak.';
    return el('section', { id: `card-${card.id}`, className: 'card exercise', 'aria-label': card.name }, header, loadHint(card.hint, card.note),
      el('div', { className: 'set-row set-head', 'aria-hidden': 'true' }, ['Typ', 'Váha (kg)', repsLabel, '', ''].map((textContent) => el('small', { textContent }))),
      card.sets.map((set) => setRow(card, set)),
      el('small', { id: `estimate-${card.id}`, className: 'estimate', textContent: estimateText(card) }),
      el('div', { className: 'add-row' },
        button('Rozehřátí', () => workout.changeCard(card.id, addWarmupRow), { kind: 'text warmup', iconName: 'plus' }),
        button('Série', () => workout.changeCard(card.id, addWorkingRow), { kind: 'text', iconName: 'plus' })));
  }

  /** Karta puštěná po přetažení zůstane na obrazovce tam, kde byla pod prstem. */
  function drop(cards, { from, to, top }) {
    if (to !== from) workout.move(from, to);
    queueMicrotask(() => {
      const node = document.getElementById(`card-${cards[from].id}`);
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
    const needsAsk = workout.get().cards.some(hasEnteredValues);
    if (needsAsk && !(await ask(question, 'Zrušit trénink', { cancelLabel: 'Pokračovat', isDanger: true }))) return;
    isReordering = false;
    workout.end();
  }

  function header(plan, day, canReorder) {
    return el('section', { className: 'card' }, line(
      plan.isPlannedTraining && plan.primaryMuscle ? muscleIcon(plan.primaryMuscle, 24) : null,
      el('div', {}, plan.isPlannedTraining ? planDayHeader(plan, { isCompact: true }) : el('h2', { className: 'accent', textContent: 'Vlastní trénink' }),
        el('small', { textContent: formatDay(day) })),
      spacer(), canReorder ? iconButton('grip', 'Seřadit cviky', () => setReordering(!isReordering)) : null, button('Zrušit', cancel, { kind: 'text quiet' })));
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

  // --- Pauza a uložení ---

  function tick() {
    const endsAt = workout.get()?.restEndsAt;
    if (!endsAt || !banner?.isConnected) {
      clearInterval(ticker);
      ticker = null;
      return;
    }
    const left = remainingMs(endsAt, Date.now());
    banner.classList.toggle('over', left === 0);
    banner.querySelector('.rest-time').textContent = left ? formatRest(left) : 'Jdeme na další sérii';
    banner.querySelector('.rest-label').textContent = left ? 'Pauza' : 'Pauza skončila';
    banner.querySelector('.rest-skip').textContent = left ? 'Přeskočit' : 'Zavřít';
    const kind = left === 0 ? 'end' : left <= REST_WARNING_SECONDS * 1000 ? 'warning' : null;
    if (kind && signalled[kind] !== endsAt) {
      signalled = { ...signalled, [kind]: endsAt };
      signal(kind);
    }
  }

  function restBanner(endsAt) {
    if (!endsAt) return null;
    // Pauza doběhlá ještě před načtením stránky už nepípá.
    if (!ticker && endsAt <= Date.now()) signalled = { warning: endsAt, end: endsAt };
    banner = el('div', { className: 'rest-banner', role: 'timer' }, icon('timer', 24),
      el('div', { className: 'grow' }, el('small', { className: 'rest-label' }), el('strong', { className: 'rest-time' })),
      button(`+${REST_EXTEND_SECONDS} s`, () => workout.extendRest(), { kind: 'secondary small' }),
      button('Přeskočit', () => workout.skipRest(), { kind: 'secondary small rest-skip' }));
    ticker ??= setInterval(tick, TICK_MS);
    queueMicrotask(tick);
    return banner;
  }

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
      const { cards, day } = workout.get();
      const top = header(tools.plan, day, cards.length > 1);
      const missing = missingPlanned(cards, tools.plan.exercises).length
        ? button('Doplnit cviky z plánu', () => workout.startFromPlan(day), { kind: 'outline', iconName: 'download' }) : null;
      if (!cards.length) return [top, addExercise(cards, 'Přidat cvik', 'end'), missing];
      if (isReordering && cards.length > 1) return [top, reorderList(cards)];
      return [top, addExercise(cards, 'Přidat cvik nahoru', 'start'), exerciseList(cards), missing,
        addExercise(cards, 'Přidat cvik dolů', 'end'), saveButton()];
    },
    footer: () => restBanner(workout.get().restEndsAt),
  };
}
