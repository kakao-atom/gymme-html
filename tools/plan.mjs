// Prohlížení a změny plánu v Google tabulce z počítače. Postup je v CLAUDE.md, část „Změny cviků a sérií z chatu“.
//   node --env-file=.env.local tools/plan.mjs show [týden] [den 1–7]
//   node --env-file=.env.local tools/plan.mjs apply zmena.local.mjs [--live]
// Bez počítače a tajných údajů, nad uloženým listem „Stav“ (JSON z konektoru Google Sheets) nebo exportem z appky:
//   node tools/plan.mjs show [týden] [den 1–7] --from stav.local.json
//   node tools/plan.mjs preview --from stav.local.json   (co udělají čekající změny ze src/seed/plan-updates.js)
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { newId } from '../src/core/ids.js';
import { normalizeState } from '../src/core/state.js';
import { callBackend } from '../src/core/sync.js';
import * as catalogTools from '../src/domain/catalog.js';
import * as planTools from '../src/domain/plan.js';
import { changePlan, checkPlan, planNew } from '../src/domain/plan-change.js';
import { applyPlanUpdates, pendingUpdates } from '../src/domain/plan-updates.js';
import * as programTools from '../src/domain/program-edit.js';
import { EFFORT_LABELS, lastEffort, MAX_EFFORT, ratingOf } from '../src/domain/ratings.js';

const { WEEKDAYS, applySetPlan, newSet, summary } = planTools;
export { changePlan, checkPlan, planNew };

const EDITABLE = new Set(['program', 'catalog', 'exercises', 'aliases', 'weightTargets', 'meta']);
const isWorking = (set) => set.type === 'T' || set.type === 'L';

/** Počet pracovních sérií (T a L). Rozehřátí, drop série a poslední pracovní série zůstanou. */
export function setWorkingSets(exercise, count) {
  if (!Number.isInteger(count) || count < 1) throw new Error('Počet sérií musí být celé číslo od 1.');
  const plan = planTools.resolvedSetPlan(exercise);
  const working = plan.filter(isWorking);
  if (!working.length) throw new Error(`${exercise.name}: cvik nemá pracovní série.`);
  const last = working.at(-1);
  const pattern = working.at(-2) ?? { ...last, restSeconds: null };
  const others = working.slice(0, -1);
  const kept = new Set(others.slice(0, count - 1));
  const added = Array.from({ length: Math.max(0, count - working.length) }, () => ({ ...pattern, id: newId() }));
  return applySetPlan(exercise, plan.flatMap((set) => {
    if (set === last) return [...added, set];
    return isWorking(set) && !kept.has(set) ? [] : [set];
  }));
}

/** Oblíbenost a poslední náročnost cviku od každého, kdo ho hodnotil. */
function feedback(state, name) {
  return state.people.flatMap((person) => {
    const rating = ratingOf(state, person.id, name);
    const last = lastEffort(state.sessions.filter((session) => session.personId === person.id), name);
    const weights = last?.sets.filter((set) => set.setType !== 'R').map((set) => `${set.weight}×${set.reps}`).join(', ');
    return [
      ...(rating ? [` | ${person.name}: ★ ${rating.stars ?? '–'}/5${rating.note ? ` „${rating.note}“` : ''}`] : []),
      ...(last ? [` | ${person.name}: náročnost ${last.effort}/${MAX_EFFORT} ${EFFORT_LABELS[last.effort].toLowerCase()} (${last.date}: ${weights})`] : [])];
  }).join('');
}

function planLines(state, { week, weekday } = {}) {
  const targets = Object.values(state.weightTargets ?? {});
  return state.program.weeks.flatMap((item, index) => (week && week !== index + 1 ? [] : [
    `# ${item.label}${item.focus ? ` (${item.focus})` : ''}`,
    ...item.days.filter((day) => !weekday || weekday === day.weekday + 1).flatMap((day) => [
      `## ${WEEKDAYS[day.weekday]}: ${day.name}${day.phase ? ` [${day.phase}]` : ''}`,
      ...day.exercises.map((exercise) => {
        const goals = targets.map((byName) => byName[exercise.name]?.[day.phase]?.weights.join('/')).filter(Boolean);
        const rests = [...new Set((exercise.setPlan ?? []).map((set) => planTools.restAfter(exercise, set)))].join('/');
        return `- ${exercise.name} | ${summary(exercise)} | pauza ${rests} s${exercise.supersetID ? ' | supersérie' : ''}${goals.length ? ` | cíl ${goals.join('; ')} kg` : ''}${feedback(state, exercise.name)}`;
      })])]));
}
export const describePlan = (state, where) => planLines(state, where).join('\n');

/** Provede změnu v paměti. Historii, měření a nastavení změnit nesmí. */
export function applyChange(state, change) {
  const next = change(state, { ...catalogTools, ...planTools, ...programTools, changePlan, setWorkingSets, planNew, newSet });
  const changed = Object.keys({ ...state, ...next }).filter((key) => !isDeepStrictEqual(state[key], next[key]));
  const forbidden = changed.filter((key) => !EDITABLE.has(key));
  if (forbidden.length) throw new Error(`Tenhle nástroj mění jen plán a cviky, ne: ${forbidden.join(', ')}`);
  if (!changed.length) throw new Error('Změna nic nezměnila.');
  const updatedAt = new Date(Math.max(Date.now(), Date.parse(state.meta.updatedAt ?? 0) + 1)).toISOString();
  const result = normalizeState({ ...next, meta: { ...state.meta, updatedAt } });
  const problems = checkPlan(result);
  if (problems.length) throw new Error(`Plán po změně není v pořádku:\n${problems.join('\n')}`);
  return result;
}

/** Zapíše změnu. Když tabulku mezitím změnil telefon, skript zápis odmítne a stačí to spustit znovu. */
export async function saveChange({ call, change, backup }) {
  const { state: raw } = await call({ action: 'pull' });
  if (!raw) throw new Error('Tabulka je prázdná.');
  const next = applyChange(normalizeState(raw), change);
  await backup(raw);
  await call({ action: 'push', base: raw.meta.updatedAt, ops: [], state: next });
  const { state: stored } = await call({ action: 'pull' });
  if (!isDeepStrictEqual(stored, next)) throw new Error('Tabulka po zápisu neodpovídá. Zkontroluj ji, záloha je uložená.');
  return next;
}

function printDifference(before, after) {
  const count = after.program.weeks.length;
  for (let week = 1; week <= Math.max(count, before.program.weeks.length); week += 1) {
    for (let weekday = 1; weekday <= WEEKDAYS.length; weekday += 1) {
      const [old, next] = [before, after].map((state) => planLines(state, { week, weekday }));
      const [removed, added] = [old.filter((line) => !next.includes(line)), next.filter((line) => !old.includes(line))];
      const isReordered = !removed.length && !added.length && !isDeepStrictEqual(old, next);
      if (removed.length || added.length || isReordered) {
        console.log([`\nTýden ${week}, ${WEEKDAYS[weekday - 1]}${isReordered ? ': změněné pořadí' : ''}`,
          ...(isReordered ? next.slice(2) : [...removed.map((line) => `  − ${line}`), ...added.map((line) => `  + ${line}`)])].join('\n'));
      }
    }
  }
  const names = new Set(before.exercises.map((exercise) => exercise.name));
  after.exercises.filter((exercise) => !names.has(exercise.name)).forEach((exercise) => console.log(`\nNový cvik v knihovně: ${exercise.name}`));
}

/** Stav z exportu appky, nebo z uloženého listu „Stav“: { values: [['part', 'json'], ['0', '~…'], …] }. */
export function parseSaved(text) {
  const saved = JSON.parse(text);
  if (!saved.values) return normalizeState(saved);
  const parts = saved.values.slice(1).filter(([, json]) => json).sort((a, b) => a[0] - b[0]);
  return normalizeState(JSON.parse(parts.map(([, json]) => String(json).slice(1)).join('')));
}

async function offline(command, args, state) {
  if (command === 'show') {
    const [week, weekday] = args.map(Number);
    console.log(describePlan(state, { week, weekday }));
    return;
  }
  if (command !== 'preview') throw new Error('S --from jde jen show a preview.');
  const pending = pendingUpdates(state);
  if (!pending.length) {
    console.log('Žádná změna plánu nečeká.');
    return;
  }
  const { state: next, skipped } = applyPlanUpdates(state);
  printDifference(state, next);
  skipped.forEach((step) => console.log(`\nPŘESKOČENO, v plánu není: týden ${step.week}, den ${step.day}, ${step.name}`));
}

async function main([command, ...args]) {
  const from = args.indexOf('--from');
  if (from !== -1) {
    const [, file] = args.splice(from, 2);
    await offline(command, args, parseSaved(await readFile(resolve(file), 'utf8')));
    return;
  }
  const { GYMME_SYNC_URL: url, GYMME_SYNC_TOKEN: token } = process.env;
  if (!url || !token) throw new Error('V .env.local chybí GYMME_SYNC_URL nebo GYMME_SYNC_TOKEN');
  const call = (request) => callBackend({ url, token }, request);
  const load = async () => normalizeState((await call({ action: 'pull' })).state);
  if (command === 'show') {
    const [week, weekday] = args.map(Number);
    console.log(describePlan(await load(), { week, weekday }));
    return;
  }
  const file = args.find((arg) => !arg.startsWith('--'));
  if (command !== 'apply' || !file) throw new Error('Použití: show [týden] [den 1–7] | apply zmena.local.mjs [--live]');
  const { default: change } = await import(pathToFileURL(resolve(file)));
  const before = await load();
  if (!args.includes('--live')) {
    printDifference(before, applyChange(before, change));
    console.log('\nJen nanečisto, nic se nezapsalo. Zápis: stejný příkaz s --live.');
    return;
  }
  const backup = fileURLToPath(new URL(`../zaloha-planu-${new Date().toISOString().replace(/[:.]/g, '-')}.local.json`, import.meta.url));
  printDifference(before, await saveChange({ call, change, backup: (state) => writeFile(backup, JSON.stringify(state), { mode: 0o600 }) }));
  console.log(`\nZapsáno a ověřeno. Záloha předchozího stavu: ${backup}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
