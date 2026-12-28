// Zdroj: Gymme/Views/WorkoutTab/PlanDayHeader.swift, ExerciseHint.swift (LoadHintView), WorkoutView+Panels.swift (plannedExerciseRow)
import { adviceText } from '../domain/load-advisor.js';
import { chipText, roleSections, summary, titleText, uniqueTechniques } from '../domain/plan.js';
import { PHASES, ROLES, techniqueLabel } from '../domain/training.js';
import { badge, muscleBadge, muted } from '../ui/components.js';
import { el } from '../ui/dom.js';
import { muscleIcon } from '../ui/icons.js';

const ADVICE_CLASS = { pushUp: 'accent', target: 'accent', percentTarget: 'accent', easeOff: 'warning' };

export function planDayHeader(day, { isCompact = false } = {}) {
  const phase = PHASES[day.phase];
  const chip = chipText(day);
  return el('div', { className: 'plan-header' },
    chip ? badge(chip, phase?.color ?? '#6b7280') : null,
    el('h2', { className: 'accent', textContent: titleText(day) }),
    isCompact ? null : [
      phase ? muted(phase.subtitle) : null,
      day.weekFocus ? muted(day.weekFocus) : null,
      el('div', { className: 'badges' }, muscleBadge(day.primaryMuscle), muscleBadge(day.secondaryMuscle)),
    ]);
}

export function loadHint(hint, note = '') {
  const advice = hint ? adviceText(hint.advice) : '';
  if (!hint?.lastText && !hint?.tipText && !advice && !note) return null;
  return el('div', { className: 'load-hint' },
    hint?.lastText ? muted(hint.lastText) : null,
    advice ? el('p', { className: `strong ${ADVICE_CLASS[hint.advice.kind] ?? 'muted'}`, textContent: advice }) : null,
    hint?.tipText ? muted(hint.tipText) : null,
    note ? el('p', { className: 'strong note', textContent: note }) : null);
}

export function plannedRow(exercise, hint) {
  const techniques = uniqueTechniques(exercise);
  return el('div', { className: 'planned-row' }, muscleIcon(exercise.muscleGroup, 16),
    el('div', {},
      el('div', { className: 'planned-title' }, el('span', { textContent: exercise.name }), el('small', { textContent: summary(exercise) })),
      techniques.length ? el('div', { className: 'badges' }, techniques.map((item) => badge(techniqueLabel(item), '#06b6d4'))) : null,
      loadHint(hint, exercise.note)));
}

/** Cviky plánu podle rolí; supersérie mají společnou linku. */
export const plannedList = (exercises, hintFor = () => null) => el('div', { className: 'planned-list' },
  roleSections(exercises).map(({ role, rows }) => el('div', { className: 'planned-section' },
    role ? el('h3', { textContent: ROLES[role].title.toUpperCase() }) : null,
    rows.map((row) => {
      const items = row.map((exercise) => plannedRow(exercise, hintFor(exercise)));
      return row.length > 1 ? el('div', { className: 'superset' }, el('small', { className: 'accent strong', textContent: 'Supersérie' }), items) : items;
    }))));
