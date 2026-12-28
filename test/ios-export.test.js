import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { normalizeState } from '../src/core/state.js';
import { createBackup, uuid } from './support/ios-backup.js';

const CONVERT = fileURLToPath(new URL('../tools/ios-export/convert.py', import.meta.url));
let dir;
let state;
let summary;

function convert(name, options) {
  const backup = createBackup(join(dir, name), options);
  const out = join(dir, `${name}.json`);
  const text = execFileSync('python3', ['-I', CONVERT, backup, '--out', out], { encoding: 'utf8' });
  return { state: JSON.parse(readFileSync(out, 'utf8')), text };
}

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'gymme-ios-'));
  ({ state, text: summary } = convert('new'));
});
after(() => rmSync(dir, { recursive: true, force: true }));

test('výsledek projde validací datového modelu', () => {
  assert.equal(normalizeState(state).sessions.length, state.sessions.length);
});

test('datum tréninku je místní den v létě i v zimě', () => {
  assert.deepEqual(state.sessions.map((s) => s.date), ['2026-07-01', '2026-12-02']);
});

test('trénink zachová původní UUID, pořadí cviků a průběh', () => {
  const session = state.sessions[1];
  assert.equal(session.id, uuid(10));
  assert.equal(session.finishedAt, '2026-12-02T17:00:00.000Z');
  assert.equal(session.healthWorkoutSavedBy, 'phone');
  assert.deepEqual(session.entries.map((e) => e.exerciseName), ['Tlaky · Obouruč', 'Druhý']);
  assert.deepEqual(session.entries[0].modifierIDs, [uuid(3)]);
  assert.equal(session.entries[0].phase, 'strength');
});

test('série převezme hodnoty a chybějící typ znamená těžkou sérii', () => {
  const [first, warmup] = state.sessions[1].entries[0].sets;
  assert.deepEqual(first, {
    id: uuid(30), reps: 5, weight: 82.5, tag: 'normal', isImported: false, setType: 'T', targetReps: 5, targetWeight: 80,
    restSeconds: 180, completedAt: '2026-12-02T16:30:00.250Z', source: 'watch', updatedAt: null, durationSeconds: null,
  });
  assert.equal(warmup.setType, 'R');
  assert.equal(warmup.isImported, true);
});

test('starší databáze bez nových sloupců se převede s hodnotami null', () => {
  const old = convert('old', { newSchema: false }).state;
  assert.equal(normalizeState(old).sessions.length, old.sessions.length);
  assert.equal(old.sessions[1].finishedAt, null);
  assert.equal(old.sessions[1].entries[0].phase, null);
  assert.equal(old.sessions[1].entries[0].sets[0].completedAt, null);
});

test('program převede kotvu, rozsahy a techniky do tvaru pro JS', () => {
  const { program } = state;
  assert.equal(program.anchorMonday, '2026-10-26');
  const exercise = program.weeks[0].days[0].exercises[0];
  assert.equal(exercise.perSide, false);
  assert.equal(exercise.note, '');
  assert.deepEqual(exercise.setPlan[0].rir, [1, 2]);
  assert.deepEqual(exercise.setPlan[0].percent1RM, [0.65, 0.7]);
  assert.deepEqual(exercise.setPlan[0].techniques, [
    { kind: 'paused', seconds: 2, position: 'na hrudi' }, { kind: 'tempo', value: '3-2-1' }, { kind: 'dropSet' },
  ]);
  assert.deepEqual(exercise.setPlan[1].techniques, []);
});

test('nastavení převezme uložené hodnoty a zbytek doplní výchozími z iOS', () => {
  const { settings } = state;
  assert.equal(settings.colorScheme, 'light');
  assert.equal(settings.weightUnit, 'kg');
  assert.equal(settings.exerciseInsertPosition, 'start');
  assert.equal(settings.hasSeenOnboarding, true);
  assert.deepEqual(settings.workoutReminder, { enabled: false, time: '15:00' });
  assert.deepEqual(settings.measurementReminder, { enabled: true, time: '08:30' });
  assert.equal(settings.sync.url, '');
  assert.equal(settings.sync.token, '');
});

test('převede maxima, aliasy, přepsané dny, baseline a příznaky', () => {
  assert.deepEqual(state.oneRepMax, { 'Tlaky · Obouruč': 100 });
  assert.deepEqual(state.aliases, { Bench: 'Tlaky · Obouruč' });
  assert.equal(state.dayOverrides[0].isSickDay, true);
  assert.equal(state.healthBaseline.lastUpdated, '2026-12-02T06:00:00.000Z');
  assert.deepEqual(state.flags, { gymme_program_4w_v1: true });
});

test('připravenost zachová vstupy výpočtu a příznaky jako seznam', () => {
  const [ready] = state.readiness;
  assert.equal(ready.date, '2026-12-02');
  assert.equal(ready.inputs.sleepDuration, 27000);
  assert.deepEqual(ready.inputs.activeSymptoms, ['headache', 'fatigue']);
});

test('souhrn vypíše počty a období', () => {
  assert.match(summary, /Tréninky: 2 \(2026-07-01 až 2026-12-02\)/);
  assert.match(summary, /Série: 2/);
  assert.match(summary, /Vynecháno: gymme_migration_plan_backup/);
});
