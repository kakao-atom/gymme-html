import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newExercise, restDay } from '../src/domain/plan.js';
import {
  addWeek, changeDay, changeExercise, clearWeek, copyWeek, hasExercises, moveExercise, plannedFromPick, removeLastWeek, renameWeek,
} from '../src/domain/program-edit.js';

const bench = newExercise({ name: 'Tlaky', muscleGroup: 'Prsa' });
const squat = newExercise({ name: 'Dřep', muscleGroup: 'Nohy' });
const week = (label, exercises = []) => ({ id: label, label, focus: '', days: [{ ...restDay(0), isRest: false, exercises }] });
const program = (...weeks) => ({ anchorMonday: '2026-12-28', weeks });

test('nový týden je kopie posledního s novými ID cviků', () => {
  const next = addWeek(program(week('Týden 1', [bench])));
  assert.equal(next.weeks[1].label, 'Týden 2');
  assert.equal(next.weeks[1].days[0].exercises[0].name, 'Tlaky');
  assert.notEqual(next.weeks[1].days[0].exercises[0].id, bench.id);
});

test('program má nejvýš 8 týdnů a nejméně jeden', () => {
  const full = program(...Array.from({ length: 8 }, (_, index) => week(`T${index}`)));
  assert.equal(addWeek(full), full);
  const single = program(week('T1'));
  assert.equal(removeLastWeek(single), single);
  assert.equal(removeLastWeek(full).weeks.length, 7);
});

test('kopie týdne přepíše dny, název cíle zůstane', () => {
  const next = copyWeek(program(week('A', [bench]), week('B')), 0, 1);
  assert.equal(next.weeks[1].label, 'B');
  assert.equal(next.weeks[1].days[0].exercises.length, 1);
});

test('vymazaný týden má sedm dnů volna', () => {
  const next = clearWeek(program(week('A', [bench])), 0);
  assert.equal(next.weeks[0].days.length, 7);
  assert.ok(next.weeks[0].days.every((day) => day.isRest && !day.exercises.length));
  assert.equal(hasExercises(next.weeks[0]), false);
});

test('prázdný název týdne se nahradí pořadím', () => {
  assert.equal(renameWeek(program(week('A')), 0, '  ').weeks[0].label, 'Týden 1');
});

test('úprava dne založí i den, který v týdnu chybí', () => {
  const next = changeDay(program(week('A')), 0, 4, (day) => ({ ...day, name: 'Nohy' }));
  assert.equal(next.weeks[0].days.find((day) => day.weekday === 4).name, 'Nohy');
});

test('cvik se mění podle ID a posouvá o jedno místo', () => {
  const start = program(week('A', [bench, squat]));
  const changed = changeExercise(start, 0, 0, squat.id, (item) => ({ ...item, note: 'pomalu' }));
  assert.equal(changed.weeks[0].days[0].exercises[1].note, 'pomalu');
  const names = (value) => value.weeks[0].days[0].exercises.map((item) => item.name);
  assert.deepEqual(names(moveExercise(start, 0, 0, squat.id, -1)), ['Dřep', 'Tlaky']);
  assert.deepEqual(names(moveExercise(start, 0, 0, bench.id, -1)), ['Tlaky', 'Dřep']);
});

test('cvik z výběru dostane rozehřátí, těžkou a lehkou sérii', () => {
  const planned = plannedFromPick({ name: 'Tlaky', muscleGroup: 'Prsa', combo: null });
  assert.deepEqual(planned.setPlan.map((set) => [set.type, set.reps]), [['R', null], ['T', '8-10'], ['L', '10-12']]);
  assert.equal(planned.sets, 2);
});
