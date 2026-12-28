// Zdroj: Gymme/Views/CalendarTab/WeekPlanEditorView.swift (ProgramEditorView)
import { setCurrentWeek, weekIndex } from '../../domain/plan-calendar.js';
import { dayOfWeek, isLinkedToNext, MAX_WEEKS, WEEKDAYS } from '../../domain/plan.js';
import { addWeek, changeDay, changeWeek, clearWeek, copyWeek, hasExercises, plannedFromPick, removeLastWeek, renameWeek } from '../../domain/program-edit.js';
import { PHASES } from '../../domain/training.js';
import { createProgram, ensureProgramCatalog } from '../../seed/four-week-program.js';
import { badge, button, card, chip, field, iconButton, muscleBadge, muted, row, select, spacer, textInput, toggle } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { plural } from '../../ui/format.js';
import { icon, muscleIcon } from '../../ui/icons.js';
import { ask, askText, openSheet } from '../../ui/sheet.js';
import { openExercisePicker } from '../exercise-picker.js';
import { muscleChips } from './day-detail.js';
import { createExerciseEditor } from './exercise-editor.js';

const SHORT = WEEKDAYS.map((name) => name.slice(0, 2));

export function openProgramEditor(app) {
  let selected = weekIndex(app.state().program, app.today());
  let openDay = null;
  let isMenuOpen = false;
  let sheet = null;
  const exerciseEditor = createExerciseEditor(app, () => sheet.refresh());

  const update = (change, options) => app.store.update((state) => ({ ...state, program: change(state.program) }), options);
  const showWeek = (index) => {
    selected = index;
    openDay = null;
    isMenuOpen = false;
    sheet.refresh();
  };

  // --- Týdny ---

  async function removeWeek(program) {
    const last = program.weeks.at(-1);
    if (hasExercises(last) && !(await ask(`Odebrat poslední týden? ${last.label} obsahuje naplánované cviky. Budou smazány.`, 'Odebrat', { isDanger: true }))) return;
    selected = Math.min(selected, program.weeks.length - 2);
    update(removeLastWeek);
  }
  async function rename(week) {
    const label = await askText('Přejmenovat týden', { value: week.label });
    if (label) update((program) => renameWeek(program, selected, label));
  }
  async function clear(week) {
    if (await ask(`Vymazat ${week.label}? Všechny dny budou nastavené jako volno a cviky smazány.`, 'Vymazat', { isDanger: true })) update((program) => clearWeek(program, selected));
  }
  async function reset() {
    const question = 'Obnovit výchozí program? 4týdenní program Síla / Technika / Objem / Deload. Tvoje úpravy plánu se přepíšou.';
    if (!(await ask(question, 'Obnovit', { isDanger: true }))) return;
    app.store.update((state) => {
      const catalog = ensureProgramCatalog(state.catalog);
      return { ...state, catalog, program: createProgram(catalog) };
    });
    showWeek(weekIndex(app.state().program, app.today()));
  }

  function cycleCard(program, current) {
    const { weeks } = program;
    const count = weeks.length;
    return card({}, row(el('div', { className: 'grow' }, el('h2', { textContent: 'Délka cyklu' }),
      muted(count === 1 ? 'Každý týden stejný plán' : `${count} ${plural(count, ['týden', 'týdny', 'týdnů'])} se točí dokola`)),
    iconButton('minus', 'Odebrat týden', () => removeWeek(program), { disabled: count <= 1 }), el('strong', { textContent: count }),
    iconButton('plus', 'Přidat týden', () => {
      selected = count;
      openDay = null;
      update(addWeek);
    }, { disabled: count >= MAX_WEEKS })),
    count > 1 ? [el('div', { className: 'chips' }, weeks.map((week, index) => chip(`${index === current ? '● ' : ''}T${index + 1}`, index === selected, () => showWeek(index), { title: week.label }))),
      field('Tento týden je', select('current-week', weeks.map((week, index) => [index, week.label]), current, (index) => {
        selected = index;
        update((value) => setCurrentWeek(value, index, app.today()));
      }))] : null);
  }

  function weekMenu(program, week) {
    const others = program.weeks.map((item, index) => [index, item.label]).filter(([index]) => index !== selected);
    const copy = (label, onPick) => field(label, select(`copy-${label}`, [[null, 'Vyber týden'], ...others], null, async (index) => {
      if (index === null) return;
      const target = onPick(index);
      const targetLabel = program.weeks[target[1]].label;
      const isAgreed = !hasExercises(program.weeks[target[1]]) || await ask(`Přepsat dny v týdnu ${targetLabel}?`, 'Přepsat', { isDanger: true });
      if (isAgreed) update((value) => copyWeek(value, ...target));
      else sheet.refresh();
    }));
    return card({}, button('Přejmenovat', () => rename(week), { kind: 'outline' }),
      others.length ? [copy('Zkopírovat do…', (index) => [selected, index]), copy('Převzít z…', (index) => [index, selected])] : null,
      button('Vymazat týden', () => clear(week), { kind: 'outline danger' }), button('Obnovit výchozí program', reset, { kind: 'outline danger' }));
  }

  // --- Dny ---

  function dayBody(day, weekday) {
    const change = (patch, options) => update((program) => changeDay(program, selected, weekday, (item) => ({ ...item, ...patch })), options);
    const typed = (key) => (value) => change({ [key]: value }, { isSilent: true });
    const addExercise = () => openExercisePicker(app, { title: 'Přidat cvik', excludedNames: day.exercises.map((item) => item.name), hasPosition: true,
      onPick: (pick) => update((program) => changeDay(program, selected, weekday, (item) => {
        const planned = plannedFromPick(pick);
        const isFirst = app.state().settings.exerciseInsertPosition === 'start';
        return { ...item, exercises: isFirst ? [planned, ...item.exercises] : [...item.exercises, planned] };
      })) });
    return el('div', { className: 'day-body' }, toggle(`rest-${weekday}`, 'Volno', day.isRest, (isRest) => change({ isRest })),
      day.isRest ? null : [
        field('Název tréninku', textInput(`focus-${selected}-${weekday}`, day.focusTitle, typed('focusTitle'), { placeholder: 'např. Síla tlaku a tvar hrudníku' })),
        el('div', { className: 'field' }, el('span', { textContent: 'Fáze' }), el('div', { className: 'chips' }, chip('—', !day.phase, () => change({ phase: null }), { color: '#9ca3af' }),
          Object.entries(PHASES).map(([key, phase]) => chip(phase.pickerTitle, day.phase === key, () => change({ phase: key }), { color: phase.color })))),
        field('Název dne', textInput(`name-${selected}-${weekday}`, day.name, typed('name'), { placeholder: 'Název' })),
        muscleChips('Hlavní partie', day.primaryMuscle, (primaryMuscle) => change({ primaryMuscle })),
        muscleChips('Doplňková partie', day.secondaryMuscle, (secondaryMuscle) => change({ secondaryMuscle })),
        el('h3', { textContent: 'Cviky' }), day.exercises.length ? null : muted('Zatím žádné cviky – přidej je, ať ti Gymme v den tréninku připraví plán.'),
        day.exercises.map((exercise, index) => exerciseEditor.render(exercise, {
          weekIndex: selected, weekday, index, count: day.exercises.length, isLinked: isLinkedToNext(day.exercises, index), isLinkedToPrevious: index > 0 && isLinkedToNext(day.exercises, index - 1) })),
        button('Přidat cvik', addExercise, { kind: 'outline', iconName: 'plus' })]);
  }

  function dayCard(week, weekday) {
    const day = dayOfWeek(week, weekday);
    const isOpen = openDay === weekday;
    const phase = PHASES[day.phase];
    const head = el('button', { type: 'button', className: 'day-head', 'aria-expanded': String(isOpen), onclick: () => {
      openDay = isOpen ? null : weekday;
      sheet.refresh();
    } }, el('strong', { textContent: SHORT[weekday] }), day.isRest ? el('span', { className: 'muted grow', textContent: 'Volno' }) : [
      muscleIcon(day.primaryMuscle, 20), el('span', { className: 'grow', textContent: day.name }), phase ? badge(phase.pickerTitle, phase.color) : muscleBadge(day.primaryMuscle),
      day.exercises.length ? el('small', { textContent: `${day.exercises.length} cv.` }) : null], icon(isOpen ? 'up' : 'down', 16));
    return el('section', { className: 'card day-card' }, head, isOpen ? dayBody(day, weekday) : null);
  }

  sheet = openSheet({ title: 'Tréninkový plán', className: 'tall', render: () => {
    const { program } = app.state();
    const current = weekIndex(program, app.today());
    selected = Math.max(0, Math.min(selected, program.weeks.length - 1));
    const week = program.weeks[selected];
    if (!week) return { body: button('Obnovit výchozí program', reset) };
    return { body: [cycleCard(program, current),
      row(el('h2', { textContent: week.label }), selected === current ? badge('tento týden', '#c8f542') : null, spacer(), iconButton('more', 'Možnosti týdne', () => {
        isMenuOpen = !isMenuOpen;
        sheet.refresh();
      }, { 'aria-expanded': String(isMenuOpen), size: 26 })),
      isMenuOpen ? weekMenu(program, week) : null,
      field('Zaměření týdne', textInput(`week-focus-${selected}`, week.focus, (focus) => update((value) => changeWeek(value, selected, (item) => ({ ...item, focus })), { isSilent: true }),
        { placeholder: 'např. Bench + mrtvý tah = technika' })),
      WEEKDAYS.map((_, weekday) => dayCard(week, weekday))] };
  }, onClose: app.render });
}
