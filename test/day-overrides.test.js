import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyState } from '../src/core/state.js';
import { overrideCounts, removeOverride, saveDayNote, saveDayPlan, toggleDayFlag } from '../src/domain/day-overrides.js';
import { restDay } from '../src/domain/plan.js';

const DAY = '2026-12-28';
const days = [{ ...restDay(0), name: 'Tlak', primaryMuscle: 'Prsa', isRest: false }, ...[1, 2, 3, 4, 5, 6].map(restDay)];
const state = { ...createEmptyState(), program: { anchorMonday: DAY, weeks: [{ id: 'W', label: 'T1', focus: '', days }] } };
const only = (next) => next.dayOverrides.find((item) => item.dateString === DAY);

test('Sick day převezme plán dne a druhé kliknutí ho zruší', () => {
  const sick = toggleDayFlag(state, DAY, 'isSickDay');
  assert.deepEqual([only(sick).name, only(sick).isSickDay], ['Tlak', true]);
  assert.equal(only(toggleDayFlag(sick, DAY, 'isSickDay')).isSickDay, false);
});

test('Day off vypne Sick day', () => {
  const next = toggleDayFlag(toggleDayFlag(state, DAY, 'isSickDay'), DAY, 'isDayOff');
  assert.deepEqual([only(next).isSickDay, only(next).isDayOff], [false, true]);
});

test('poznámka nezmění plán ani příznaky dne', () => {
  const next = saveDayNote(toggleDayFlag(state, DAY, 'isDayOff'), DAY, 'dovolená');
  assert.deepEqual([only(next).note, only(next).isDayOff, only(next).name], ['dovolená', true, 'Tlak']);
});

test('úprava dne zachová poznámku, reset ji odebere i s úpravou', () => {
  const noted = saveDayNote(state, DAY, 'lehce');
  const next = saveDayPlan(noted, DAY, { name: 'Nohy', primaryMuscle: 'Nohy', secondaryMuscle: '', isRest: false });
  assert.deepEqual([only(next).name, only(next).note], ['Nohy', 'lehce']);
  assert.equal(only(removeOverride(next, DAY)), undefined);
});

test('počítadlo bere jen aktuální čtvrtletí', () => {
  const next = toggleDayFlag(toggleDayFlag(state, DAY, 'isSickDay'), '2026-09-30', 'isSickDay');
  assert.deepEqual(overrideCounts(next, DAY), { sick: 1, off: 0 });
});
