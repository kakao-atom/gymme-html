// Zdroj: Gymme/Views/HistoryTab/HistoryView.swift
import { formatDay } from '../../core/dates.js';
import { mainLifts } from '../../domain/chart-data.js';
import { fixed1, formatWeight, parseNumber } from '../../domain/format.js';
import { best1RM, displaySets, isWarmup, sortedEntries, strengthSets, workingSets } from '../../domain/workout.js';
import { button, card, emptyState, field, iconButton, numberInput, row, segmented, tabHeader, textInput } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { capitalize, plural, setCountLabel, setText, shortDay } from '../../ui/format.js';
import { muscleIcon } from '../../ui/icons.js';
import { ask, openSheet, toast } from '../../ui/sheet.js';
import { personSwitch } from '../person-switch.js';
import { effortText } from '../rating-parts.js';
import { PANELS } from '../grafy/charts-view.js';

const PAGE_SIZE = 20;

export const setChips = (entry) => el('div', { className: 'set-chips' }, displaySets(entry).map((set) => (
  el('span', { className: isWarmup(set) ? 'set-chip warm' : 'set-chip', textContent: `${set.setType} ${setText(set)}` }))));
/** Cviky bez váhy (výdrže, vlastní tělo) maximum nemají. */
function recordOf(entry) {
  const record = best1RM(strengthSets(entry));
  return record > 0 ? el('span', { className: 'one-rm' }, el('strong', { textContent: `${record} kg` }), el('small', { textContent: '1RM' })) : null;
}

export function entryRow(entry) {
  const sets = workingSets(entry);
  const heaviest = Math.max(0, ...sets.map((set) => set.weight));
  return el('div', { className: 'entry' }, row(muscleIcon(entry.muscleGroup, 16), el('strong', { className: 'grow', textContent: entry.exerciseName }), recordOf(entry)),
    el('small', { textContent: `${setCountLabel(sets.length)}${heaviest > 0 ? ` · ${formatWeight(heaviest)} kg max` : ''}` }), setChips(entry), entry.effort ? el('small', { textContent: effortText(entry.effort) }) : null);
}

/** Oprava jednoho měření. Prázdné pole hodnotu smaže. */
function openBodyEdit(app, stat) {
  const text = (value) => (value == null ? '' : String(value).replace('.', ','));
  let form = { weight: text(stat.weight), waist: text(stat.waist), note: stat.note ?? '' };
  const input = (key, label, create) => field(label, create(`edit-${key}`, form[key], (value) => { form = { ...form, [key]: value }; }));
  openSheet({ title: formatDay(stat.date), render: (sheet) => ({
    body: [input('weight', 'Váha (kg)', numberInput), input('waist', 'Pas (cm)', numberInput), input('note', 'Poznámka', textInput)],
    footer: button('Uložit', () => {
      const values = { weight: parseNumber(form.weight), waist: parseNumber(form.waist) };
      const isInvalid = ['weight', 'waist'].some((key) => form[key].trim() && !(values[key] > 0));
      if (isInvalid || (values.weight === null && values.waist === null)) return toast('Zadej váhu nebo pas jako číslo.', true);
      app.store.update((state) => ({ ...state, bodyStats: state.bodyStats.map((item) => (item.id === stat.id ? { ...item, ...values, note: form.note.trim() || null } : item)) }));
      return sheet.close();
    }) }) });
}

export function createHistoryView(app) {
  let visible = PAGE_SIZE;

  async function removeSession(session) {
    const question = `Smazat trénink ${formatDay(session.date)}? Smažou se všechny cviky a série z tohoto dne. Vrátit to nejde.`;
    if (!(await ask(question, 'Smazat', { isDanger: true }))) return;
    app.store.update((state) => ({ ...state, sessions: state.sessions.filter((item) => item.id !== session.id) }));
  }

  /** Úprava používá stejnou obrazovku jako trénink. */
  async function editSession(session) {
    if (app.workout.get()) {
      toast('Nejdřív ulož nebo zruš rozdělaný trénink.', true);
      return;
    }
    app.workout.resume(session.date, [app.person()]);
    app.setTab('training');
  }

  function lastLifts(sessions) {
    return card({}, el('h2', { textContent: 'Poslední záznamy' }), mainLifts(sessions).map((name) => {
      const session = sessions.find((item) => item.entries.some((entry) => entry.exerciseName === name));
      const entry = session.entries.find((item) => item.exerciseName === name);
      return el('div', { className: 'entry' }, row(muscleIcon(entry.muscleGroup, 15), el('strong', { className: 'grow', textContent: name }), recordOf(entry)),
        el('small', { textContent: formatDay(session.date) }), setChips(entry));
    }));
  }

  function sessionCard(session) {
    const entries = sortedEntries(session);
    return el('article', { className: 'card session', 'data-day': session.date },
      row(el('div', { className: 'grow' }, el('h2', { textContent: capitalize(shortDay(session.date, app.today())) }),
        el('small', { textContent: `${session.date.slice(0, 4)} · ${entries.length} ${plural(entries.length, ['cvik', 'cviky', 'cviků'])}` })),
      iconButton('pencil', 'Upravit trénink', () => editSession(session)), iconButton('trash', 'Smazat trénink', () => removeSession(session), { className: 'danger' })),
      entries.map(entryRow));
  }

  function liftsPanel() {
    const sessions = app.personal().sessions.toSorted((a, b) => b.date.localeCompare(a.date));
    if (!sessions.length) return emptyState('list', 'Zatím žádné tréninky');
    return [lastLifts(sessions), sessions.slice(0, visible).map(sessionCard), sessions.length > visible ? button('Zobrazit starší', () => {
      visible += PAGE_SIZE;
      app.render();
    }, { kind: 'outline' }) : null];
  }

  async function removeStat(stat) {
    if (!(await ask(`Smazat měření ${formatDay(stat.date)}? Vrátit to nejde.`, 'Smazat', { isDanger: true }))) return;
    app.store.update((state) => ({ ...state, bodyStats: state.bodyStats.filter((item) => item.id !== stat.id) }));
  }

  function bodyPanel() {
    const stats = app.personal().bodyStats.toSorted((a, b) => b.date.localeCompare(a.date));
    if (!stats.length) return emptyState('list', 'Zatím žádné tělesné záznamy');
    const decimal = (value) => fixed1(value).replace('.', ',');
    return card({ className: 'body-list' }, stats.map((stat) => row(
      el('div', { className: 'grow' }, el('strong', { textContent: formatDay(stat.date) }), stat.isImported ? el('small', { textContent: 'import' }) : null, stat.note ? el('small', { textContent: stat.note }) : null),
      stat.weight != null ? el('strong', { className: 'accent', textContent: `${decimal(stat.weight)} kg` }) : null,
      stat.waist != null ? el('strong', { className: 'note', textContent: `${decimal(stat.waist)} cm` }) : null,
      iconButton('pencil', `Upravit měření ${formatDay(stat.date)}`, () => openBodyEdit(app, stat)),
      iconButton('trash', `Smazat měření ${formatDay(stat.date)}`, () => removeStat(stat), { className: 'danger' }))));
  }

  return { render: () => [tabHeader('Historie', 'list'), personSwitch(app), segmented('Panel', PANELS, app.panel, app.setPanel), app.panel === 'lifts' ? liftsPanel() : bodyPanel()] };
}
