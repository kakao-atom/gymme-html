// Zdroj: Gymme/Views/WorkoutTab/WorkoutView.swift
import { FEATURES } from '../../core/features.js';
import { dayTools } from '../../domain/context.js';
import { tabHeader } from '../../ui/components.js';
import { createWakeLock } from '../../ui/wake-lock.js';
import { createActivePanel } from './active-panel.js';
import { dayPlanCard } from './day-plan.js';
import { readinessCard } from './readiness-card.js';
import { createBodyWidget, dateCard, rankCard } from './widgets.js';

export function createTrainingView(app) {
  const { workout } = app;
  const active = createActivePanel(app);
  const bodyWidget = createBodyWidget(app);
  const wakeLock = createWakeLock();
  let selected = null; // null = dnešek, i po půlnoci

  workout.subscribe(() => wakeLock.set(Boolean(workout.get())));
  wakeLock.set(Boolean(workout.get()));

  return {
    render() {
      const { showReadiness, showRank } = app.state().settings;
      const draft = workout.get();
      if (draft) return [tabHeader('Trénink', 'dumbbell'), active.render(dayTools(app.state(), draft.day, app.today()))];
      const day = selected ?? app.today();
      const selectDay = (next) => {
        selected = next === app.today() ? null : next;
        app.render();
      };
      return [tabHeader('Trénink', 'dumbbell'), FEATURES.readiness && showReadiness ? readinessCard(app) : null, FEATURES.rank && showRank ? rankCard(app) : null,
        dateCard(app, day, selectDay), bodyWidget(), dayPlanCard(app, day)];
    },
    footer: () => (workout.get() ? active.footer() : null),
  };
}
