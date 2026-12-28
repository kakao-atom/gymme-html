// Zdroj: Gymme/Views/WorkoutTab/WorkoutView+Panels.swift (todayPlanWidget), CompletedWorkoutList.swift
import { formatDay } from '../../core/dates.js';
import { formatWeight } from '../../domain/format.js';
import { dayTools } from '../../domain/context.js';
import { personName, personView } from '../../domain/people.js';
import { isFinished, sessionOn, sortedEntries, volumeOf, workingSets } from '../../domain/workout.js';
import { button, card, muted, row, spacer } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { setCountLabel, setsSummary } from '../../ui/format.js';
import { icon, muscleIcon } from '../../ui/icons.js';
import { plannedList, planDayHeader } from '../plan-parts.js';
import { hasTrained } from './people-picker.js';

export function completedList(session, title = 'Odcvičeno') {
  const entries = sortedEntries(session).filter((entry) => workingSets(entry).length);
  const setCount = entries.flatMap(workingSets).length;
  const volume = volumeOf(entries);
  return el('div', { className: 'completed' },
    row(icon('check', 18), el('strong', { textContent: title }), spacer(), el('small', { textContent: `${setCountLabel(setCount)} · ${formatWeight(volume)} kg` })),
    entries.map((entry) => el('div', { className: 'planned-row' }, muscleIcon(entry.muscleGroup, 16),
      el('div', { className: 'planned-title' }, el('span', { textContent: entry.exerciseName }), el('small', { textContent: setsSummary(workingSets(entry)) })))));
}

/** Dnešní trénink, který ještě nikdo neuložil jako hotový. */
const canContinue = (app, session) => Boolean(session?.entries.length && session.date === app.today() && !isFinished(session));

/** Tlačítka pro víc lidí: kdo už dnes má zápis, tomu se trénink nepřepíše. */
function groupNotes(app, day, people) {
  const done = people.filter((personId) => hasTrained(app.state(), personId, day));
  if (!done.length) return null;
  const names = done.map((personId) => personName(app.state(), personId)).join(', ');
  return [muted(`Dnes už má zapsáno: ${names}. Nový trénink se začne jen ostatním.`),
    done.length < 2 ? null : done.some((personId) => canContinue(app, sessionOn(personView(app.state(), personId).sessions, day)))
      ? button('Pokračovat společně', () => app.workout.continueWorkout(day, done), { iconName: 'play' })
      : button('Upravit společně', () => app.workout.resume(day, done), { kind: 'outline', iconName: 'pencil' })];
}

/** people = kdo cvičí, v pořadí. Nápovědy vah se tu ukazují jen jednomu, ve více lidech je má každý až na kartě cviku. */
export function dayPlanCard(app, day, people) {
  const { workout } = app;
  const isAlone = people.length === 1;
  const view = personView(app.state(), isAlone ? people[0] : app.person());
  const { plan, hintFor } = dayTools(view, day, app.today());
  const session = isAlone ? sessionOn(view.sessions, day) : null;
  const starting = isAlone ? people : people.filter((personId) => !hasTrained(app.state(), personId, day));
  const disabled = !starting.length;
  const isFree = !plan.isPlannedTraining;
  const done = session?.entries.length
    ? canContinue(app, session)
      ? [completedList(session, 'Rozdělaný trénink'), button('Pokračovat v tréninku', () => workout.continueWorkout(day, people), { iconName: 'play' })]
      : [completedList(session), button('Upravit trénink', () => workout.resume(day, people), { kind: 'outline', iconName: 'pencil' })] : null;
  const planned = plan.exercises.length
    ? [plannedList(plan.exercises, (exercise) => (isAlone ? hintFor(exercise, exercise) : null)), button('Začít podle plánu', () => workout.startFromPlan(day, starting), { iconName: 'play', disabled })]
    : button('Začít trénink', () => workout.start(day, starting), { iconName: 'play', disabled });
  const free = button('Začít vlastní trénink', () => workout.start(day, starting), { kind: 'outline', iconName: 'plus', disabled });
  return card({ id: 'plan-card' },
    row(el('h2', { textContent: day === app.today() ? 'Dnes' : 'Plán dne' }), spacer(), el('small', { textContent: formatDay(day) })),
    isFree ? el('p', { className: 'free-day' }, icon(plan.isSickDay ? 'cross' : 'moon', 20), plan.isSickDay ? 'Sick day' : plan.isDayOff ? 'Day off' : plan.name)
      : row(planDayHeader(plan), spacer(), plan.primaryMuscle ? muscleIcon(plan.primaryMuscle, 36) : null),
    plan.note ? muted(plan.note) : null,
    done ?? [isAlone ? null : groupNotes(app, day, people), isFree ? free : planned,
      people.length ? null : muted('Nejdřív nahoře vyber, kdo dnes cvičí.', { className: 'center' })]);
}
