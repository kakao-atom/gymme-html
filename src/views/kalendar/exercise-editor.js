// Zdroj: Gymme/Views/CalendarTab/WeekPlanEditorView.swift (PlannedExerciseRow), PlanFieldsEditor.swift
import { formatWeight, parseNumber } from '../../domain/format.js';
import { applySetPlan, linkSuperset, newSet, resolvedSetPlan, summary } from '../../domain/plan.js';
import { changeDay, changeExercise, moveExercise } from '../../domain/program-edit.js';
import { REST_PRESETS, REST_SECONDS, restLabel } from '../../domain/rest.js';
import { editPercent, editRange, parseIntRange, parsePercentRange, ROLES, SIMPLE_TECHNIQUES, techniqueLabel } from '../../domain/training.js';
import { SET_TYPES } from '../../domain/workout.js';
import { button, chip, field, iconButton, numberInput, row, select, spacer, textArea, textInput, toggle } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { muscleIcon } from '../../ui/icons.js';

const TECHNIQUE_COLOR = '#06b6d4';
const parseHold = (text) => (/^\d+$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null);

/** Předvolby pauzy; vlastní hodnota z programu se do nabídky doplní. */
export function restOptions(current, fallback) {
  const seconds = [...new Set([...REST_PRESETS, ...(current == null ? [] : [current])])].toSorted((a, b) => a - b);
  const label = (value) => (value === 0 ? 'bez pauzy' : restLabel(value));
  const presets = seconds.map((value) => [value, label(value)]);
  return fallback === undefined ? presets : [[null, `${label(fallback)} (výchozí)`], ...presets];
}

/** Zapne nebo vypne techniku. Techniky s parametry z programu jde jen odebrat. */
export function toggleTechnique(techniques, technique) {
  const key = JSON.stringify(technique);
  const isOn = techniques.some((item) => JSON.stringify(item) === key);
  return isOn ? techniques.filter((item) => JSON.stringify(item) !== key) : [...techniques, technique];
}

export function createExerciseEditor(app, refresh) {
  let openId = null;
  let hasDetails = false;

  function setDetails(set, changeSet, names) {
    const typed = (key, parse) => (text) => changeSet((item) => ({ ...item, [key]: parse(text) }), { isSilent: true });
    const parametric = set.techniques.filter((item) => !SIMPLE_TECHNIQUES.includes(item.kind));
    const isOn = (kind) => set.techniques.some((item) => item.kind === kind);
    const change = (technique) => changeSet((item) => ({ ...item, techniques: toggleTechnique(item.techniques, technique) }));
    return el('div', { className: 'set-details' }, el('div', { className: 'three' },
      field('RIR', textInput(`rir-${set.id}`, editRange(set.rir), typed('rir', parseIntRange), { placeholder: '1-2' })),
      field('% z 1RM', textInput(`percent-${set.id}`, editPercent(set.percent1RM), typed('percent1RM', parsePercentRange), { placeholder: '65-70' })),
      field('Výdrž (s)', numberInput(`hold-${set.id}`, set.holdSeconds, typed('holdSeconds', parseHold), { inputMode: 'numeric' }))),
    set.percent1RM ? field('Procenta z cviku', select(`percent-of-${set.id}`, [[null, 'Tento cvik'], ...names.map((name) => [name, name])], set.percentOf ?? null,
      (percentOf) => changeSet((item) => ({ ...item, percentOf })))) : null,
    el('div', { className: 'chips' }, SIMPLE_TECHNIQUES.map((kind) => chip(techniqueLabel({ kind }), isOn(kind), () => change(set.techniques.find((item) => item.kind === kind) ?? { kind }), { color: TECHNIQUE_COLOR })),
      parametric.map((item) => chip(`${techniqueLabel(item)} ×`, true, () => change(item), { color: TECHNIQUE_COLOR, title: 'Odebrat techniku' }))));
  }

  function setEditor(set, count, exercise, changePlan) {
    const type = SET_TYPES[set.type];
    const changeSet = (change, options) => changePlan((plan) => plan.map((item) => (item.id === set.id ? change(item) : item)), options);
    const names = app.state().exercises.map((item) => item.name).filter((name) => name !== exercise.name).toSorted((a, b) => a.localeCompare(b, 'cs'));
    const known = set.percentOf && !names.includes(set.percentOf) ? [set.percentOf, ...names] : names;
    return el('div', { className: 'plan-set' }, el('div', { className: 'plan-set-row' },
      el('button', { type: 'button', className: 'set-type filled', style: { '--type': type.color }, textContent: set.type, 'aria-label': `Typ série: ${type.name}`, title: type.name, onclick: () => changeSet((item) => ({ ...item, type: type.next })) }),
      textInput(`plan-reps-${set.id}`, set.reps, (text) => changeSet((item) => ({ ...item, reps: text.trim() || null }), { isSilent: true }), { placeholder: set.type === 'R' ? 'opak.' : 'do selhání', 'aria-label': 'Opakování' }),
      el('span', { textContent: '×' }),
      numberInput(`plan-weight-${set.id}`, set.weight == null ? '' : formatWeight(set.weight), (text) => changeSet((item) => ({ ...item, weight: parseNumber(text) }), { isSilent: true }), { placeholder: 'kg', 'aria-label': 'Váha (kg)' }),
      select(`plan-rest-${set.id}`, restOptions(set.restSeconds, exercise.defaultRestSeconds ?? REST_SECONDS), set.restSeconds ?? null, (restSeconds) => changeSet((item) => ({ ...item, restSeconds })), { 'aria-label': 'Pauza po sérii' }),
      iconButton('close', 'Odebrat sérii', () => changePlan((plan) => plan.filter((item) => item.id !== set.id)), { className: 'quiet', size: 14, disabled: count <= 1 })),
    hasDetails ? setDetails(set, changeSet, known) : null);
  }

  function editor(exercise, { weekIndex, weekday, index, count, isLinked }) {
    const update = (change, options) => app.store.update((state) => ({ ...state, program: change(state.program) }), options);
    const change = (patch, options) => update((program) => changeExercise(program, weekIndex, weekday, exercise.id, (item) => (
      typeof patch === 'function' ? patch(item) : { ...item, ...patch })), options);
    const changePlan = (edit, options) => change((item) => applySetPlan(item, edit(resolvedSetPlan(item))), options);
    const plan = resolvedSetPlan(exercise);
    const defaultRest = exercise.defaultRestSeconds ?? REST_SECONDS;
    const addWarmup = () => changePlan((sets) => sets.toSpliced(sets.findLastIndex((set) => set.type === 'R') + 1, 0, newSet('R')));
    const addWorking = () => changePlan((sets) => {
      const last = sets.findLast((set) => set.type !== 'R');
      return [...sets, newSet(last?.type ?? 'T', { reps: last?.reps ?? null, weight: last?.weight ?? null })];
    });
    return el('div', { className: 'exercise-editor' },
      field('Role', select(`role-${exercise.id}`, [[null, '—'], ...Object.entries(ROLES).map(([key, role]) => [key, role.title])], exercise.role ?? null, (role) => change({ role }))),
      index < count - 1 ? toggle(`link-${exercise.id}`, 'Supersérie s dalším cvikem', isLinked, (linked) => update((program) => changeDay(program, weekIndex, weekday,
        (day) => ({ ...day, exercises: linkSuperset(day.exercises, day.exercises.findIndex((item) => item.id === exercise.id), linked) })))) : null,
      toggle(`side-${exercise.id}`, 'Opakování na každou stranu', Boolean(exercise.perSide), (perSide) => change({ perSide })),
      field('Výchozí pauza', select(`rest-${exercise.id}`, restOptions(defaultRest), defaultRest, (defaultRestSeconds) => change({ defaultRestSeconds }))),
      toggle(`details-${exercise.id}`, 'Podrobnosti sérií (RIR, %, výdrž, techniky)', hasDetails, (next) => {
        hasDetails = next;
        refresh();
      }),
      plan.map((set) => setEditor(set, plan.length, exercise, changePlan)),
      el('div', { className: 'add-row' }, button('Rozehřátí', addWarmup, { kind: 'text warmup', iconName: 'plus' }), button('Série', addWorking, { kind: 'text', iconName: 'plus' })),
      field('Poznámka', textArea(`note-${exercise.id}`, exercise.note, (note) => change({ note }, { isSilent: true }), { rows: 2, placeholder: 'rozcvička, dropset…' })),
      row(iconButton('up', 'Posunout nahoru', () => update((program) => moveExercise(program, weekIndex, weekday, exercise.id, -1)), { disabled: index === 0 }),
        iconButton('down', 'Posunout dolů', () => update((program) => moveExercise(program, weekIndex, weekday, exercise.id, 1)), { disabled: index === count - 1 }), spacer(),
        button('Odebrat', () => update((program) => changeDay(program, weekIndex, weekday, (day) => ({ ...day, exercises: day.exercises.filter((item) => item.id !== exercise.id) }))), { kind: 'text danger', iconName: 'trash' })));
  }

  return { render(exercise, place) {
    const isOpen = openId === exercise.id;
    return el('div', { className: 'planned-exercise' }, row(muscleIcon(exercise.muscleGroup, 16), el('div', { className: 'grow' }, el('strong', { textContent: exercise.name }),
      place.isLinked || place.isLinkedToPrevious ? el('small', { className: 'accent', textContent: place.isLinkedToPrevious ? '↳ supersérie' : 'Supersérie ↓' }) : null,
      el('small', { textContent: summary(exercise) }), exercise.note && !isOpen ? el('small', { textContent: exercise.note }) : null),
    iconButton(isOpen ? 'check' : 'pencil', isOpen ? 'Hotovo' : `Upravit ${exercise.name}`, () => {
      openId = isOpen ? null : exercise.id;
      refresh();
    })), isOpen ? editor(exercise, place) : null);
  } };
}
