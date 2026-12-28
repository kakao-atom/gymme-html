import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { comboMuscle, comboName, comboFor, addCategory, addModifier, addSubgroup, createCatalog } from '../src/domain/catalog.js';
import { chipText, createResolver, dayOfWeek, resolvedSetPlan, restAfter, roleSections, summary, titleText, workingPlan } from '../src/domain/plan.js';
import { roleByTitle } from '../src/domain/training.js';
import { planAdvice } from '../src/domain/weight-planner.js';
import { createProgram, ensureProgramCatalog, programExerciseName } from '../src/seed/four-week-program.js';
import { createSeedState } from '../src/seed/seed-state.js';

const catalog = ensureProgramCatalog(createCatalog());
const program = createProgram(catalog);
const name = (key) => programExerciseName(key, catalog);
const day = (week, weekday) => dayOfWeek(program.weeks[week], weekday);
const exercise = (week, weekday, key) => day(week, weekday).exercises.find((item) => item.name === name(key));
const local = (relative) => fileURLToPath(new URL(relative, import.meta.url));

test('rozvrh týdne', () => {
  assert.equal(program.weeks.length, 4);
  assert.equal(program.anchorMonday, '2026-11-23');
  for (const week of program.weeks) assert.deepEqual(week.days.map((d) => d.isRest), [false, false, false, false, false, true, true]);
  assert.deepEqual(program.weeks[0].days.map((d) => d.name),
    ['Po – hrudník', 'Út – nohy', 'St – stretching', 'Čt – ramena', 'Pá – záda', 'Volno', 'Volno']);
});

test('hlavní cviky podle fáze', () => {
  const paused = exercise(0, 0, 'bench');
  assert.deepEqual(resolvedSetPlan(paused).map((set) => set.type), ['R', 'R', 'R', 'T', 'T', 'T', 'T']);
  assert.ok(workingPlan(paused).every((set) => set.rir[0] === 3 && set.techniques[0].kind === 'paused'));
  assert.ok(workingPlan(exercise(1, 0, 'bench')).every((set) => set.percent1RM[0] === 0.65 && set.reps === '2'));
  assert.equal(summary(exercise(2, 0, 'bench')), '3× R · 5× T 3 @R1–2');
  assert.equal(summary(exercise(3, 0, 'bench')), '3× L 5 60 %');
  assert.equal(summary(exercise(1, 1, 'backSquat')), '3× L 5 60 %');
  assert.equal(summary(exercise(3, 1, 'backSquat')), '3× R · 8× T 2 65–70 %');
  assert.equal(summary(exercise(1, 1, 'reverseLunge')), '2× L 8/noha @R3');
  assert.ok(workingPlan(exercise(3, 3, 'pushPress')).every((set) => set.percentOf === name('ohp')));
  const deadlift = exercise(2, 4, 'deadlift');
  assert.ok(workingPlan(deadlift).every((set) => set.reps === '2-3'));
  assert.equal(restAfter(deadlift, workingPlan(deadlift)[0]), 240);
  assert.equal(exercise(3, 4, 'deadHang').setPlan[0].holdSeconds, 30);
});

test('supersérie má pauzu až po druhém cviku', () => {
  const skull = exercise(0, 0, 'skullcrusher');
  const curl = exercise(0, 0, 'curlDB');
  assert.ok(skull.supersetID);
  assert.equal(skull.supersetID, curl.supersetID);
  assert.equal(restAfter(skull, skull.setPlan[0]), 0);
  assert.equal(restAfter(curl, curl.setPlan[0]), 45);
});

test('názvy a partie jsou z katalogu', () => {
  for (const item of program.weeks.flatMap((week) => week.days.flatMap((d) => d.exercises))) {
    assert.equal(item.name, comboName(catalog, item.combo));
    assert.equal(item.muscleGroup, comboMuscle(catalog, item.combo));
  }
  assert.equal(name('ohp'), 'Tlaky · Obouruč · Na ramena');
  assert.equal(name('barCurl'), 'Biceps · EZ');
});

test('středeční stretching nemá fázi ani cílovou váhu', () => {
  for (const week of program.weeks) {
    const wednesday = dayOfWeek(week, 2);
    assert.equal(wednesday.phase, null);
    assert.equal(wednesday.focusTitle, 'Protažení podle potřeby');
    assert.deepEqual(wednesday.exercises.map((item) => [item.name, item.role, summary(item)]), [['Strečink · Celé tělo', null, 'L 20 min']]);
  }
  const context = { date: '2026-12-02', sessions: [], readiness: null, manualMaxes: {} };
  assert.deepEqual(planAdvice(day(1, 2).exercises[0], null, context), { kind: 'noLoad' });
});

test('hlavičky a sekce dne', () => {
  const resolver = createResolver({ program, dayOverrides: [] });
  const monday = resolver.day('2026-12-21');
  assert.equal(titleText(monday), 'Pondělí – Síla tlaku a tvar hrudníku');
  assert.equal(chipText(monday), 'TÝDEN 1 / 4 · TECHNIKA');
  const chips = { '2026-12-01': '2 / 4 · DELOAD', '2026-12-07': '3 / 4 · SÍLA', '2026-12-14': '4 / 4 · DELOAD', '2026-12-15': '4 / 4 · OBJEM', '2026-12-04': '2 / 4 · OBJEM' };
  for (const [date, chip] of Object.entries(chips)) assert.equal(chipText(resolver.day(date)), `TÝDEN ${chip}`);
  const sections = roleSections(monday.exercises);
  assert.deepEqual(sections.map((s) => s.role), ['activation', 'primaryStrength', 'primaryVolume', 'secondary', 'tertiary']);
  assert.deepEqual(sections.map((s) => s.rows.length), [1, 1, 1, 3, 2]);
  assert.deepEqual(roleSections(resolver.day('2026-12-01').exercises).at(-1).rows.map((row) => row.length), [1, 1, 2, 2]);
});

test('položky katalogu z telefonu se znovu použijí', () => {
  const withShoulders = addCategory(createCatalog(), 'Tlaky na ramena', 'Ramena');
  const withItems = addModifier(addSubgroup(withShoulders.catalog, withShoulders.item.id, 'Jednoruč').catalog, withShoulders.item.id, 'V sedě').catalog;
  const biceps = withItems.categories.find((c) => c.name === 'Biceps');
  const before = addSubgroup(withItems, biceps.id, 'EZ').catalog;
  const after = ensureProgramCatalog(before);
  assert.equal(before.categories.length, 22);
  assert.equal(after.categories.length, 26);
  assert.equal(after.subgroups.filter((s) => s.categoryID === withShoulders.item.id).length, 1);
  assert.equal(after.subgroups.filter((s) => s.name === 'EZ').length, 1);
  assert.deepEqual(ensureProgramCatalog(after), after);
});

test('nový prohlížeč dostane katalog, knihovnu i program, ale žádná data', () => {
  const state = createSeedState(new Date('2026-12-28T10:00:00Z'));
  assert.equal(state.meta.updatedAt, null);
  assert.equal(state.catalog.categories.length, 25);
  assert.equal(state.exercises.length, 38);
  assert.equal(state.aliases['Bench press'], 'Tlaky · Obouruč · Rovná lavice');
  assert.equal(state.program.weeks.length, 4);
  assert.deepEqual(state.sessions, []);
});

// Tabulka trenéra a data z telefonu jsou soukromé, v CI chybí.
const SHEET = local('../../Gymme/prompt_data/plan-4-tydny.json');
test('program odpovídá tabulce trenéra', { skip: !existsSync(SHEET) && 'chybí soukromá tabulka' }, () => {
  const sheet = JSON.parse(readFileSync(SHEET, 'utf8'));
  assert.deepEqual(program.weeks.map(({ label, focus }) => ({ label, focus })), sheet.weeks);
  for (const sheetDay of sheet.days) {
    for (const week of [0, 1, 2, 3]) {
      const planned = day(week, sheetDay.weekday);
      assert.equal(planned.phase, sheetDay.phases[week]);
      assert.equal(planned.focusTitle, sheetDay.title);
      assert.deepEqual([planned.primaryMuscle, planned.secondaryMuscle], [sheetDay.primaryMuscle, sheetDay.secondaryMuscle]);
      const rows = roleSections(planned.exercises).flatMap((section) => section.rows);
      assert.deepEqual(rows.map((row) => row[0].role), sheetDay.exercises.map((row) => roleByTitle(row.role)));
    }
  }
});

const STATE = local('../tools/ios-export/out/gymme-state.json');
test('program je stejný jako v telefonu', { skip: !existsSync(STATE) && 'chybí lokální data z telefonu' }, () => {
  const strip = ({ weeks }) => weeks.map(({ label, focus, days }) => ({
    label, focus,
    days: days.map((d) => ({
      ...d,
      exercises: d.exercises.map(({ id, combo, supersetID, setPlan, ...rest }) => ({
        ...rest,
        superset: supersetID && d.exercises.findIndex((e) => e.supersetID === supersetID),
        setPlan: setPlan.map(({ id: setId, ...set }) => set),
      })),
    })),
  }));
  const phone = JSON.parse(readFileSync(STATE, 'utf8'));
  assert.deepEqual(strip(program), strip(phone.program));
  assert.ok(comboFor(phone.catalog, { category: 'Tlaky', subgroup: 'Obouruč', modifiers: ['Rovná lavice'] }));
});
