// Porovná převedenou zálohu z telefonu s historií uloženou v soukromém archivu iOS verze.
// Osobní data v tomto repu nejsou: když lokálně chybí (např. v CI), test se přeskočí.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { normalizeState, summarize } from '../src/core/state.js';
import { personView } from '../src/domain/people.js';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const STATE = path('../tools/ios-export/out/gymme-state.json');
const HISTORY = process.env.GYMME_HISTORY ?? path('../../Gymme/prompt_data/fixtures/history-2026-12-01.json');
const HISTORY_END = '2026-12-01';
// Jediná záměrná změna historie po 1. 12.: sloučení duplicitní kategorie (Gymme/Services/DataFixups.swift).
const RENAMED = { 'Tlaky na ramena · Jednoruč · V sedě': 'Tlaky · Jednoruč · Na ramena, V sedě' };
const skip = existsSync(STATE) && existsSync(HISTORY) ? false : 'chybí lokální data z telefonu';
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

const pragueDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' });
const describeSets = (sets, type) => sets.map((s) => `${s[type]} ${s.weight}×${s.reps}`).sort();

test('převedená záloha projde validací', { skip }, () => {
  const raw = read(STATE);
  const state = normalizeState(raw);
  assert.deepEqual(summarize(state), summarize(raw));
  assert.deepEqual(summarize(personView(state, 'P1')), summarize(raw));
});

test('tréninky do 1. 12. 2026 odpovídají uložené historii', { skip }, () => {
  const expected = read(HISTORY).sessions.map((s) => ({
    date: pragueDay.format(new Date(s.date)),
    entries: s.entries.map((e) => ({ name: RENAMED[e.name] ?? e.name, muscleGroup: e.muscleGroup, sets: describeSets(e.sets, 'type') })),
  }));
  const actual = read(STATE).sessions.filter((s) => s.date <= HISTORY_END).map((s) => ({
    date: s.date,
    entries: s.entries.map((e) => ({ name: e.exerciseName, muscleGroup: e.muscleGroup, sets: describeSets(e.sets, 'setType') })),
  }));
  assert.deepEqual(actual, expected);
});
