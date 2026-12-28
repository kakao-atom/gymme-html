// Zdroj: Gymme/Views/WorkoutTab/WorkoutView.swift
import { FEATURES } from '../../core/features.js';
import { dayTools } from '../../domain/context.js';
import { tabHeader } from '../../ui/components.js';
import { personView } from '../../domain/people.js';
import { createWakeLock } from '../../ui/wake-lock.js';
import { createActivePanel } from './active-panel.js';
import { dayPlanCard } from './day-plan.js';
import { createPeoplePicker } from './people-picker.js';
import { readinessCard } from './readiness-card.js';
import { createBodyWidget, dateCard, rankCard } from './widgets.js';

export function createTrainingView(app) {
  const { workout } = app;
  const active = createActivePanel(app);
  const bodyWidget = createBodyWidget(app);
  const wakeLock = createWakeLock();
  const picker = createPeoplePicker(app);
  let selected = null; // null = dnešek, i po půlnoci

  let wasActive = Boolean(workout.get());
  workout.subscribe(() => {
    const isActive = Boolean(workout.get());
    wakeLock.set(isActive);
    if (wasActive && !isActive) picker.reset(); // příště se vybírá znovu
    if (!wasActive && isActive) queueMicrotask(() => window.scrollTo(0, 0)); // tlačítko začátku je až pod plánem
    wasActive = isActive;
  });
  wakeLock.set(Boolean(workout.get()));

  return {
    render() {
      const { showReadiness, showRank } = app.state().settings;
      const draft = workout.get();
      if (draft) return [tabHeader('Trénink', 'dumbbell'), active.render(dayTools(personView(app.state(), draft.people[0]), draft.day, app.today()))];
      const day = selected ?? app.today();
      const selectDay = (next) => {
        selected = next === app.today() ? null : next;
        app.render();
      };
      return [tabHeader('Trénink', 'dumbbell'), FEATURES.readiness && showReadiness ? readinessCard(app) : null, FEATURES.rank && showRank ? rankCard(app) : null,
        dateCard(app, day, selectDay), bodyWidget(), picker.render(day), dayPlanCard(app, day, picker.selected())];
    },
    footer: () => (workout.get() ? active.footer() : null),
  };
}
