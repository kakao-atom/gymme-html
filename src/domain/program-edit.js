// Zdroj: Gymme/Views/CalendarTab/WeekPlanEditorView.swift (addWeek, copyWeek, removeLastWeek, updateDay), Gymme/Services/PlanStore.swift
import { newId } from '../core/ids.js';
import { applySetPlan, dayOfWeek, MAX_WEEKS, newExercise, newSet, restDay, WEEKDAYS } from './plan.js';

const REPS = { heavy: '8-10', light: '10-12' };
const copyDays = (days) => days.map((day) => ({ ...day, exercises: day.exercises.map((exercise) => ({ ...exercise, id: newId() })) }));

export const hasExercises = (week) => week.days.some((day) => day.exercises.length > 0);

export const changeWeek = (program, index, change) => (
  { ...program, weeks: program.weeks.map((week, order) => (order === index ? change(week) : week)) });
export const renameWeek = (program, index, label) => (
  changeWeek(program, index, (week) => ({ ...week, label: label.trim() || `Týden ${index + 1}` })));
export const clearWeek = (program, index) => (
  changeWeek(program, index, (week) => ({ ...week, days: WEEKDAYS.map((_, weekday) => restDay(weekday)) })));
export const copyWeek = (program, from, to) => (
  changeWeek(program, to, (week) => ({ ...week, days: copyDays(program.weeks[from].days) })));

export function addWeek(program) {
  const { weeks } = program;
  if (weeks.length >= MAX_WEEKS) return program;
  const days = copyDays(weeks.at(-1)?.days ?? WEEKDAYS.map((_, weekday) => restDay(weekday)));
  return { ...program, weeks: [...weeks, { id: newId(), label: `Týden ${weeks.length + 1}`, focus: '', days }] };
}
export const removeLastWeek = (program) => (
  program.weeks.length > 1 ? { ...program, weeks: program.weeks.slice(0, -1) } : program);

export const changeDay = (program, weekIndex, weekday, change) => changeWeek(program, weekIndex, (week) => {
  const day = change(dayOfWeek(week, weekday));
  const isKnown = week.days.some((item) => item.weekday === weekday);
  return { ...week, days: isKnown ? week.days.map((item) => (item.weekday === weekday ? day : item)) : [...week.days, day] };
});

const changeExercises = (program, weekIndex, weekday, change) => (
  changeDay(program, weekIndex, weekday, (day) => ({ ...day, exercises: change(day.exercises) })));
export const changeExercise = (program, weekIndex, weekday, id, change) => (
  changeExercises(program, weekIndex, weekday, (list) => list.map((item) => (item.id === id ? change(item) : item))));

export const moveExercise = (program, weekIndex, weekday, id, delta) => changeExercises(program, weekIndex, weekday, (list) => {
  const from = list.findIndex((item) => item.id === id);
  const to = from + delta;
  return list[from] && list[to] ? list.with(from, list[to]).with(to, list[from]) : list;
});

/** Cvik z výběru do plánu: rozehřátí + těžká + lehká série. */
export const plannedFromPick = ({ name, muscleGroup, combo }) => applySetPlan(newExercise({ name, muscleGroup, combo }), [
  newSet('R'), newSet('T', { reps: REPS.heavy }), newSet('L', { reps: REPS.light })]);
