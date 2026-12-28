// Zdroj: Gymme/Views/WorkoutTab/WorkoutView+Panels.swift (todayPlanWidget), CompletedWorkoutList.swift
import { formatDay } from '../../core/dates.js';
import { formatWeight } from '../../domain/format.js';
import { dayTools } from '../../domain/context.js';
import { sessionOn, sortedEntries, strengthSets, volumeOf, workingSets } from '../../domain/workout.js';
import { button, card, muted, row, spacer } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { setCountLabel, setsSummary } from '../../ui/format.js';
import { icon, muscleIcon } from '../../ui/icons.js';
import { plannedList, planDayHeader } from '../plan-parts.js';

export function completedList(session) {
  const entries = sortedEntries(session).filter((entry) => workingSets(entry).length);
  const setCount = entries.flatMap(workingSets).length;
  const volume = volumeOf(entries.flatMap(strengthSets));
  return el('div', { className: 'completed' },
    row(icon('check', 18), el('strong', { textContent: 'Odcvičeno' }), spacer(), el('small', { textContent: `${setCountLabel(setCount)} · ${formatWeight(volume)} kg` })),
    entries.map((entry) => el('div', { className: 'planned-row' }, muscleIcon(entry.muscleGroup, 16),
      el('div', { className: 'planned-title' }, el('span', { textContent: entry.exerciseName }), el('small', { textContent: setsSummary(workingSets(entry)) })))));
}

export function dayPlanCard(app, day) {
  const { workout } = app;
  const { plan, hintFor } = dayTools(app.state(), day, app.today());
  const session = sessionOn(app.state().sessions, day);
  const isFree = !plan.isPlannedTraining;
  const done = session?.entries.length
    ? [completedList(session), button('Upravit trénink', () => workout.resume(day), { kind: 'outline', iconName: 'pencil' })] : null;
  const planned = plan.exercises.length
    ? [plannedList(plan.exercises, (exercise) => hintFor(exercise, exercise)), button('Začít podle plánu', () => workout.startFromPlan(day), { iconName: 'play' })]
    : button('Začít trénink', () => workout.start(day), { iconName: 'play' });
  const free = button('Začít vlastní trénink', () => workout.start(day), { kind: 'outline', iconName: 'plus' });
  return card({ id: 'plan-card' },
    row(el('h2', { textContent: day === app.today() ? 'Dnes' : 'Plán dne' }), spacer(), el('small', { textContent: formatDay(day) })),
    isFree ? el('p', { className: 'free-day' }, icon(plan.isSickDay ? 'cross' : 'moon', 20), plan.isSickDay ? 'Sick day' : plan.isDayOff ? 'Day off' : plan.name)
      : row(planDayHeader(plan), spacer(), plan.primaryMuscle ? muscleIcon(plan.primaryMuscle, 36) : null),
    plan.note ? muted(plan.note) : null,
    done ?? (isFree ? free : planned));
}
