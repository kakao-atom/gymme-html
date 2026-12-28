// Zdroj: Gymme/Models/PlanModels.swift (TrainingProgram.weekIndex, setCurrentWeek)
import { addDays, mondayOf, weeksBetween } from '../core/dates.js';

const DAYS_PER_WEEK = 7;

export function weekIndex(program, day) {
  const length = Math.max(program.weeks.length, 1);
  return ((weeksBetween(program.anchorMonday, day) % length) + length) % length;
}

/** Posune cyklus tak, aby týden obsahující `day` byl `index`. */
export function setCurrentWeek(program, index, day) {
  return { ...program, anchorMonday: addDays(mondayOf(day), -index * DAYS_PER_WEEK) };
}
