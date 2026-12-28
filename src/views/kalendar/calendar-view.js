// Zdroj: Gymme/Views/CalendarTab/CalendarView.swift
import { addDays, mondayOf } from '../../core/dates.js';
import { weekIndex } from '../../domain/plan-calendar.js';
import { dayOfWeek } from '../../domain/plan.js';
import { PHASES } from '../../domain/training.js';
import { card, iconButton, row, spacer, tabHeader } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { capitalize, longDay, monthName } from '../../ui/format.js';
import { icon, muscleIcon } from '../../ui/icons.js';
import { personSwitch } from '../person-switch.js';
import { openDayDetail } from './day-detail.js';
import { openProgramEditor } from './program-editor.js';

export const WEEKDAY_SHORT = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];
const REST = 'Volno';
const firstOfMonth = (day) => `${day.slice(0, 7)}-01`;

/** Buňky měsíce po týdnech od pondělí; null = den mimo měsíc. */
export function monthGrid(day) {
  const first = firstOfMonth(day);
  const start = mondayOf(first);
  const month = first.slice(0, 7);
  const cells = Array.from({ length: 42 }, (_, index) => addDays(start, index)).map((item) => (item.startsWith(month) ? item : null));
  const last = cells.findLastIndex(Boolean);
  return cells.slice(0, Math.ceil((last + 1) / 7) * 7);
}
export const shiftMonth = (day, count) => (count > 0 ? firstOfMonth(addDays(firstOfMonth(day), 31)) : firstOfMonth(addDays(firstOfMonth(day), -1)));

function legend() {
  const item = (symbol, label) => el('li', {}, el('span', { className: 'symbol' }, symbol), label);
  const dot = (className) => el('i', { className: `mark ${className}` });
  return card({ className: 'calendar-legend' }, el('h3', { textContent: 'Vysvětlivky' }), el('ul', {},
    item(el('i', { className: 'today-mark' }), 'Dnešní den'), item(dot('done'), 'Odcvičeno'), item(dot('changed'), 'Přepsaný den'), item(dot('noted'), 'Obsahuje poznámku'),
    item('🤒', 'Nemocný den'), item('🌴', 'Volný den'), item(muscleIcon('Prsa', 14), 'Plánovaná partie'), item(muscleIcon(REST, 14), 'Den volna'),
    Object.values(PHASES).map((phase) => item(el('i', { className: 'phase-line', style: { '--phase': phase.color } }), `Fáze: ${phase.pickerTitle.toLowerCase()}`))));
}

export function createCalendarView(app) {
  let month = null; // null = aktuální měsíc
  const setMonth = (next) => {
    month = next;
    app.render();
  };

  function programCard() {
    const { program } = app.state();
    const index = weekIndex(program, app.today());
    const week = program.weeks[index];
    const count = program.weeks.length;
    return el('button', { type: 'button', id: 'program-card', className: 'card program-card', onclick: () => openProgramEditor(app) },
      row(el('strong', { textContent: count > 1 ? `Tréninkový plán · týden ${index + 1}/${count}` : 'Tréninkový plán' }), spacer(), icon('right', 16)),
      week ? el('span', { className: 'week-strip' }, WEEKDAY_SHORT.map((label, weekday) => {
        const day = dayOfWeek(week, weekday);
        return el('span', {}, muscleIcon(day.isRest ? REST : day.primaryMuscle, 24), el('small', { textContent: label }));
      })) : null);
  }

  function cell(day, sessionDays) {
    if (!day) return el('span', {});
    const today = app.today();
    const plan = app.resolver().day(day);
    const isDone = sessionDays.has(day);
    const phase = plan.isPlannedTraining ? PHASES[plan.phase] : null;
    const symbol = plan.isSickDay ? '🤒' : plan.isDayOff ? '🌴' : muscleIcon(plan.isRest ? REST : plan.primaryMuscle, 22);
    const status = plan.isSickDay ? 'Sick day' : plan.isDayOff ? 'Day off' : plan.name;
    const isMissed = plan.isPlannedTraining && !isDone && day < today;
    return el('button', {
      type: 'button', className: ['day', day === today && 'today', day < today && 'past', plan.isRest && 'rest'].filter(Boolean).join(' '), 'data-day': day,
      'aria-label': [longDay(day), status, isDone && 'odcvičeno', isMissed && 'vynecháno', plan.note && 'poznámka'].filter(Boolean).join(', '),
      onclick: () => openDayDetail(app, day) },
    el('span', { className: 'day-number', textContent: Number(day.slice(8)) }), el('span', { className: 'day-symbol' }, symbol),
    el('span', { className: 'marks' }, plan.hasOverride ? el('i', { className: 'mark changed' }) : null, plan.note ? el('i', { className: 'mark noted' }) : null, isDone ? el('i', { className: 'mark done' }) : null),
    phase ? el('i', { className: 'phase-line', style: { '--phase': phase.color } }) : null);
  }

  return { render() {
    const shown = month ?? app.today();
    const sessionDays = new Set(app.personal().sessions.filter((session) => session.entries.length).map((session) => session.date));
    return [tabHeader('Kalendář', 'calendar'), personSwitch(app), programCard(),
      row(iconButton('left', 'Předchozí měsíc', () => setMonth(shiftMonth(shown, -1))), el('button', { type: 'button', className: 'month-title', title: 'Zpět na dnešek', textContent: capitalize(monthName(shown)), onclick: () => setMonth(null) }),
        iconButton('right', 'Další měsíc', () => setMonth(shiftMonth(shown, 1)))),
      el('div', { className: 'calendar', id: 'calendar-grid' }, WEEKDAY_SHORT.map((label) => el('small', { textContent: label })), monthGrid(shown).map((day) => cell(day, sessionDays))),
      legend()];
  } };
}
