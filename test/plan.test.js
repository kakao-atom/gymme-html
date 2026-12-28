import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applySetPlan, chipText, createResolver, isLinkedToNext, linkSuperset, minReps, newExercise, newSet, normalizeDays,
  resolvedSetPlan, restAfter, restDay, roleSections, summary, titleText, uniqueTechniques, workingRepsTargets,
} from '../src/domain/plan.js';
import { repeat } from './support/builders.js';

const planned = (sets, over = {}) => applySetPlan(newExercise({ name: 'X', muscleGroup: 'Prsa', ...over }), sets);
const sets = (count, type, over = {}) => Array.from({ length: count }, () => newSet(type, over));

test('souhrn sérií', () => {
  const cases = [
    [planned(sets(5, 'T', { reps: '3', rir: [1, 2] })), '5× T 3 @R1–2'],
    [planned(sets(2, 'T', { holdSeconds: 30 })), '2× T 30 s'],
    [planned(sets(8, 'T', { reps: '8', percent1RM: [0.65, 0.7] })), '8× T 8 65–70 %'],
    [planned(sets(3, 'L', { reps: '5', percent1RM: [0.6, 0.6] })), '3× L 5 60 %'],
    [planned([...sets(3, 'R'), ...sets(4, 'T', { reps: '5', rir: [3, 3] })]), '3× R · 4× T 5 @R3'],
    [planned(sets(2, 'L', { reps: '8', rir: [3, 3] }), { muscleGroup: 'Nohy', perSide: true }), '2× L 8/noha @R3'],
    [planned(sets(1, 'T', { reps: '8' }), { muscleGroup: 'Ramena', perSide: true }), 'T 8/ruka'],
    [planned(sets(1, 'T', { reps: '5', weight: 82.5 })), 'T 5 × 82,5 kg'],
  ];
  for (const [exercise, text] of cases) assert.equal(summary(exercise), text);
});

test('techniky souhrn nerozdělí', () => {
  const drop = planned([newSet('T', { reps: '8' }), newSet('T', { reps: '8', techniques: [{ kind: 'dropSet' }] }), newSet('D')]);
  assert.equal(summary(drop), '2× T 8 · D');
  assert.deepEqual(uniqueTechniques(planned(repeat(2, newSet('T', { techniques: [{ kind: 'dropSet' }] })))), [{ kind: 'dropSet' }]);
});

test('starší plán bez rozpisu sérií', () => {
  const legacy = newExercise({ name: 'X', muscleGroup: '', sets: 3, reps: '4-6 / 12-15' });
  assert.equal(summary(legacy), '3 × 4-6 / 12-15');
  assert.deepEqual(resolvedSetPlan(legacy).map((set) => set.reps), ['4-6', '12-15', '12-15']);
  assert.equal(minReps({ reps: '8-10' }), 8);
  assert.equal(minReps({ reps: 'AMRAP' }), null);
  assert.equal(summary(newExercise({ name: 'X', muscleGroup: '', sets: 3 })), '3 sérií');
});

test('uložení sérií dopočítá počet a opakování', () => {
  const exercise = planned([newSet('R'), newSet('T', { reps: '5' }), newSet('L')]);
  assert.equal(exercise.sets, 2);
  assert.equal(exercise.reps, '5 / selh.');
  assert.deepEqual(workingRepsTargets(exercise), ['5', null]);
});

test('spojení a rozpojení supersérie', () => {
  const list = [
    newExercise({ name: 'A', muscleGroup: 'Triceps', defaultRestSeconds: 45, role: 'tertiary' }),
    newExercise({ name: 'B', muscleGroup: 'Biceps', defaultRestSeconds: 45, role: 'tertiary' }),
    newExercise({ name: 'C', muscleGroup: 'Prsa' }),
  ];
  const linked = linkSuperset(list, 0, true);
  assert.ok(linked[0].supersetID);
  assert.equal(linked[0].supersetID, linked[1].supersetID);
  assert.equal(linked[0].defaultRestSeconds, 0);
  assert.equal(linked[2].supersetID, null);
  assert.equal(isLinkedToNext(linked, 0), true);
  assert.equal(isLinkedToNext(linked, 1), false);
  const unlinked = linkSuperset(linked, 0, false);
  assert.deepEqual(unlinked.map((e) => e.supersetID), [null, null, null]);
  assert.equal(unlinked[0].defaultRestSeconds, 45);
  assert.deepEqual(linkSuperset(unlinked, 2, true), unlinked);
});

test('pauza série: vlastní, výchozí cviku, výchozí appky', () => {
  assert.equal(restAfter({ defaultRestSeconds: 60 }, { restSeconds: 90 }), 90);
  assert.equal(restAfter({ defaultRestSeconds: 0 }, { restSeconds: null }), 0);
  assert.equal(restAfter({ defaultRestSeconds: null }, { restSeconds: null }), 120);
});

const PHASE_CYCLE = { mon: ['technique', 'volume', 'strength', 'deload'], tue: ['strength', 'deload', 'technique', 'volume'] };
const program = {
  anchorMonday: '2026-11-23',
  weeks: [0, 1, 2, 3].map((w) => ({
    id: `W${w}`, label: `Týden ${w + 1}`, focus: `focus ${w + 1}`,
    days: normalizeDays([
      { ...restDay(0), name: 'Po – hrudník', primaryMuscle: 'Prsa', isRest: false, phase: PHASE_CYCLE.mon[w] },
      { ...restDay(1), name: 'Út – nohy', primaryMuscle: 'Nohy', isRest: false, phase: PHASE_CYCLE.tue[w],
        focusTitle: 'Síla dřepu a mobilita kyčlí', exercises: [newExercise({ name: 'Dřepy · Obouruč', muscleGroup: 'Nohy' })] },
    ]),
  })),
};
const override = {
  dateString: '2026-12-01', name: 'Nohy jinak', primaryMuscle: 'Nohy', secondaryMuscle: '', isRest: false, note: '', isSickDay: false, isDayOff: false,
};

test('den podle cyklu', () => {
  const resolver = createResolver({ program, dayOverrides: [] });
  const tuesday = resolver.day('2026-12-01');
  assert.equal(tuesday.weekLabel, 'Týden 2');
  assert.equal(tuesday.phase, 'deload');
  assert.equal(tuesday.weekFocus, 'focus 2');
  assert.equal(tuesday.cycleLength, 4);
  assert.equal(titleText(tuesday), 'Úterý – Síla dřepu a mobilita kyčlí');
  assert.equal(chipText(tuesday), 'TÝDEN 2 / 4 · DELOAD');
  assert.equal(resolver.day('2026-12-07').phase, 'strength');
  assert.equal(resolver.isPlanned('2026-12-02'), false);
  assert.equal(chipText(resolver.day('2026-12-02')), 'TÝDEN 2 / 4');
});

test('úprava dne mění jméno, fáze zůstává z plánu', () => {
  const day = createResolver({ program, dayOverrides: [override] }).day('2026-12-01');
  assert.equal(day.name, 'Nohy jinak');
  assert.equal(day.phase, 'deload');
  assert.equal(day.focusTitle, 'Síla dřepu a mobilita kyčlí');
  assert.equal(day.hasOverride, true);
  assert.equal(day.exercises.length, 1);
});

test('sick day a day off nejsou plánovaný trénink', () => {
  for (const key of ['isSickDay', 'isDayOff', 'isRest']) {
    const resolver = createResolver({ program, dayOverrides: [{ ...override, [key]: true }] });
    assert.equal(resolver.isPlanned('2026-12-01'), false, key);
    assert.equal(resolver.day('2026-12-01').isPlannedTraining, false, key);
  }
});

test('starší den bez zaměření a prázdný program', () => {
  const single = { anchorMonday: '2026-11-30', weeks: [{ ...program.weeks[0], days: normalizeDays([{ ...restDay(0), name: 'Upper 1', isRest: false }]) }] };
  const day = createResolver({ program: single, dayOverrides: [] }).day('2026-11-30');
  assert.equal(titleText(day), 'Upper 1');
  assert.equal(chipText(day), null);
  assert.equal(createResolver({ program: { anchorMonday: '2026-11-30', weeks: [] }, dayOverrides: [] }).day('2026-11-30').isRest, true);
});

test('role a supersérie tvoří sekce a řádky', () => {
  const ex = (role, supersetID = null) => newExercise({ name: 'X', muscleGroup: '', role, supersetID });
  const sections = roleSections([ex('activation', 'S1'), ex('activation', 'S1'), ex('tertiary'), ex('tertiary', 'S2'), ex('tertiary', 'S2')]);
  assert.deepEqual(sections.map(({ role, rows }) => [role, rows.map((row) => row.length)]), [['activation', [2]], ['tertiary', [1, 2]]]);
});
