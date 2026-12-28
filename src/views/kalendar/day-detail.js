// Zdroj: Gymme/Views/CalendarTab/DayDetailView.swift
import { formatDay } from '../../core/dates.js';
import { MUSCLES } from '../../domain/catalog.js';
import { overrideCounts, removeOverride, saveDayNote, saveDayPlan, toggleDayFlag } from '../../domain/day-overrides.js';
import { formatWeight } from '../../domain/format.js';
import { sessionOn, sortedEntries, strengthSets, volumeOf } from '../../domain/workout.js';
import { button, card, chip, field, muscleBadge, muted, row, spacer, textArea, textInput, toggle } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { muscleColor, muscleIcon } from '../../ui/icons.js';
import { ask, openSheet, toast } from '../../ui/sheet.js';
import { entryRow } from '../historie/history-view.js';
import { personSwitch } from '../person-switch.js';
import { plannedList, planDayHeader } from '../plan-parts.js';

const QUARTER_LIMIT = 5;

export const muscleChips = (label, value, onChange) => el('div', { className: 'field' }, el('span', { textContent: label }),
  el('div', { className: 'chips' }, MUSCLES.map((muscle) => chip(muscle, muscle === value, () => onChange(muscle === value ? '' : muscle), { color: muscleColor(muscle) }))));

export function openDayDetail(app, day) {
  let edit = null; // rozepsaná změna plánu, null = zavřená
  let note = app.resolver().day(day).note;
  const update = (change) => app.store.update((state) => change(state));

  openSheet({ title: formatDay(day), className: 'tall', render: (sheet) => {
    const plan = app.resolver().day(day);
    const session = sessionOn(app.personal().sessions, day);
    const setEdit = (next) => {
      edit = next;
      sheet.refresh();
    };
    const reset = async () => {
      if (plan.note && !(await ask('Resetovat den na plán? Smaže se i poznámka.', 'Resetovat', { isDanger: true }))) return;
      edit = null;
      note = '';
      update((state) => removeOverride(state, day));
    };

    const planCard = card({}, row(muted(plan.hasOverride ? 'Upravený plán' : 'Plánovaný trénink'), spacer(), plan.hasOverride ? button('Resetovat na plán', reset, { kind: 'text danger' }) : null),
      row(muscleIcon(plan.isRest ? 'Volno' : plan.primaryMuscle, 28), !plan.isRest && plan.focusTitle
        ? el('div', {}, planDayHeader(plan), plan.hasOverride ? muted(plan.name) : null)
        : el('div', {}, el('h2', { textContent: plan.name }), el('div', { className: 'badges' }, muscleBadge(plan.primaryMuscle), muscleBadge(plan.secondaryMuscle)))),
      plan.isPlannedTraining && plan.exercises.length && !session?.entries.length ? el('details', {}, el('summary', { textContent: `Cviky (${plan.exercises.length})` }), plannedList(plan.exercises)) : null,
      button(edit ? 'Zrušit úpravu' : 'Změnit plán jen pro tento den', () => setEdit(edit ? null : {
        name: plan.name, primaryMuscle: plan.primaryMuscle, secondaryMuscle: plan.secondaryMuscle, isRest: plan.isRest }), { kind: 'text' }));

    const counts = overrideCounts(app.state(), app.today());
    const flags = plan.isRest ? null : card({}, el('small', { textContent: `Sick Days: ${counts.sick}/${QUARTER_LIMIT} · Day Off: ${counts.off}/${QUARTER_LIMIT} v tomto čtvrtletí` }),
      el('div', { className: 'two' }, chip('🤒 Sick Day', plan.isSickDay, () => update((state) => toggleDayFlag(state, day, 'isSickDay')), { color: '#ff7b72' }),
        chip('🌴 Day Off', plan.isDayOff, () => update((state) => toggleDayFlag(state, day, 'isDayOff')), { color: '#5aa9ff' })));

    const editor = edit ? card({}, toggle('day-rest', 'Volno', edit.isRest, (isRest) => setEdit({ ...edit, isRest })),
      edit.isRest ? null : [field('Název', textInput('day-name', edit.name, (name) => { edit = { ...edit, name }; }, { placeholder: 'Název tréninku' })),
        muscleChips('Hlavní partie', edit.primaryMuscle, (primaryMuscle) => setEdit({ ...edit, primaryMuscle })),
        muscleChips('Doplňková partie', edit.secondaryMuscle, (secondaryMuscle) => setEdit({ ...edit, secondaryMuscle }))],
      button('Uložit pro tento den', () => {
        const values = edit;
        edit = null;
        update((state) => saveDayPlan(state, day, values));
      })) : null;

    const noteCard = card({}, field('Poznámka', textArea('day-note', note, (next) => { note = next; })), button('Uložit poznámku', () => {
      update((state) => saveDayNote(state, day, note.trim()));
      toast('✓ Uloženo');
    }));

    const record = session?.entries.length ? card({}, el('h2', { textContent: 'Záznamy z tréninku' }), sortedEntries(session).map((entry) => el('div', {}, entryRow(entry),
      el('small', { textContent: `Objem: ${formatWeight(volumeOf(strengthSets(entry)))} kg` }))))
      : day <= app.today() ? card({}, muted('Žádný záznam tréninku pro tento den', { className: 'center' })) : null;
    return { body: [planCard, flags, editor, noteCard, personSwitch(app), record] };
  } });
}
