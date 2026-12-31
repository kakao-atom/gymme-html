// Zdroj: Gymme/Views/WorkoutTab/ExerciseCardView.swift (ExerciseCardData, SetRowData),
// Gymme/Views/WorkoutTab/ExerciseHint.swift, WorkoutView+Actions.swift (hint, addExercise)
import { newId } from '../core/ids.js';
import { comboOf } from './catalog.js';
import { formatWeight, parseNumber } from './format.js';
import { lastPerformance, performanceSummary, readinessAdvice, suggestedWeight } from './load-advisor.js';
import { nextLoad, usableLoad } from './load-grid.js';
import { isBodyweight, leadingNumber, resolvedSetPlan, restAfter, sideLabel, workingRepsTargets } from './plan.js';
import { holdLabel, REST_SECONDS } from './rest.js';
import { planAdvice, targetWeights } from './weight-planner.js';
import { weightTip } from './weight-targets.js';
import { calc1RM, displaySets, isHold, isWarmup } from './workout.js';

/** Hodnota do pole s českou čárkou, bez zaokrouhlení. */
const decimalText = (value) => String(value).replace('.', ',');

const newRow = (over = {}) => ({
  id: newId(), setType: 'T', tag: 'normal', reps: '', weight: '', duration: '', targetReps: null, targetWeight: null,
  restSeconds: REST_SECONDS, completedAt: null, holdSeconds: null, techniques: [], isWeightOptional: false,
  isCompletedAtBackfilled: false, isSkipped: false, ...over,
});

const newCard = (over) => ({
  id: newId(), name: '', muscleGroup: '', combo: null, legacyName: null, legacyMuscleGroup: null, phase: null, note: '',
  perSide: false, supersetID: null, role: null, hint: null, effort: null, sets: [newRow()], ...over,
});

// --- Doporučení ---

/** Minulý výkon a doporučení váhy pro cvik; planned = null u volně přidaného cviku. */
export function exerciseHint({ name, planned, phase, context }) {
  const last = lastPerformance(name, context.date, context.sessions);
  const usable = (weight) => usableLoad(weight, name);
  const suggested = planned
    ? planAdvice(planned, phase, context)
    : readinessAdvice(last, { readiness: context.readiness, repsTargets: [], next: last ? nextLoad(last.weight, name) : null });
  // „Minule 25 kg“ je fakt, ostatní texty jsou návrh
  const advice = suggested.weight === undefined || suggested.kind === 'lastOnly' ? suggested : { ...suggested, weight: usable(suggested.weight) };
  const tip = planned ? usable(weightTip(name, phase, context)) : null;
  const [, month, day] = (last?.date ?? '').split('-').map(Number);
  return {
    lastText: last ? `Minule (${day}. ${month}.): ${performanceSummary(last)}` : null,
    tipText: tip === null ? null : `Doporučení: ${formatWeight(tip)} kg`,
    advice, placeholderWeight: usable(suggestedWeight(advice, last)), lastSets: last?.sets ?? [],
    repsTargets: planned ? workingRepsTargets(planned) : [], targetWeights: planned ? targetWeights(planned, phase, context).map(usable) : [],
  };
}

// --- Karty ---

export function cardFromPlan(planned, { phase, hint }) {
  let workingIndex = -1;
  const sets = resolvedSetPlan(planned).map((set) => {
    if (set.type !== 'R') workingIndex += 1;
    const planTarget = set.type === 'R' ? null : hint?.targetWeights[workingIndex] ?? null;
    return newRow({
      setType: set.type, targetReps: leadingNumber(set.reps), targetWeight: set.weight ?? planTarget,
      restSeconds: restAfter(planned, set), holdSeconds: set.holdSeconds, techniques: set.techniques,
      isWeightOptional: set.holdSeconds != null || isBodyweight(planned),
    });
  });
  const { name, muscleGroup, combo, note, perSide, supersetID, role } = planned;
  return newCard({ name, muscleGroup, combo, note, perSide, supersetID, role, phase, hint, sets });
}

export const cardFromPick = ({ name, muscleGroup, combo }, hint) => newCard({ name, muscleGroup, combo, hint });

/** Karta z uloženého záznamu (úprava tréninku). */
export function cardFromEntry(entry, { date, hint, note = '' }) {
  const sets = displaySets(entry).map((set) => newRow({
    id: set.id, setType: set.setType, tag: set.tag, targetReps: set.targetReps, targetWeight: set.targetWeight,
    restSeconds: set.restSeconds ?? REST_SECONDS,
    // starší série bez času uložení platí za hotové, dopočtený čas se ale nikam nezapisuje
    completedAt: set.completedAt ?? date, isCompletedAtBackfilled: !set.completedAt,
    weight: set.durationSeconds != null && set.weight === 0 ? '' : decimalText(set.weight),
    reps: isHold(set) ? '' : String(set.reps),
    holdSeconds: set.durationSeconds, duration: set.durationSeconds == null ? '' : String(set.durationSeconds),
    isWeightOptional: set.weight === 0 || set.durationSeconds != null,
  }));
  return newCard({
    id: entry.id, name: entry.exerciseName, muscleGroup: entry.muscleGroup, combo: comboOf(entry), note, hint, sets,
    legacyName: entry.legacyName, legacyMuscleGroup: entry.legacyMuscleGroup, phase: entry.phase, effort: entry.effort ?? null,
  });
}

export const updateRow = (card, rowId, patch) => (
  { ...card, sets: card.sets.map((row) => (row.id === rowId ? { ...row, ...patch } : row)) });
export const removeRow = (card, rowId) => ({ ...card, sets: card.sets.filter((row) => row.id !== rowId) });
/** Nová pracovní série převezme pauzu poslední série. */
export const addWorkingRow = (card) => (
  { ...card, sets: [...card.sets, newRow({ restSeconds: card.sets.at(-1)?.restSeconds ?? REST_SECONDS })] });

/** Rozehřívací série se řadí za ostatní rozehřívací, před pracovní. */
export function addWarmupRow(card) {
  const firstWorking = card.sets.findIndex((row) => row.setType !== 'R');
  const index = firstWorking === -1 ? card.sets.length : firstWorking;
  const row = newRow({ setType: 'R', restSeconds: card.sets[0]?.restSeconds ?? REST_SECONDS });
  return { ...card, sets: card.sets.toSpliced(index, 0, row) };
}

/** Výměna cviku jen pro tento trénink: série zůstanou, váhy se smažou. */
export const replaceExercise = (card, { name, muscleGroup, combo }, hint) => ({
  ...card, name, muscleGroup, combo, hint, legacyName: null, legacyMuscleGroup: null,
  effort: null, rating: null, isRatingOpen: false, isRatingClosed: false,
  sets: card.sets.map((row) => ({ ...row, weight: '' })),
});

export const hasEnteredValues = (card) => card.sets.some((row) => row.weight !== '' || row.duration !== '');
export const isCardOfHolds = (card) => card.sets.length > 0 && card.sets.every((row) => row.holdSeconds != null);

export const insertCard = (cards, card, position) => (position === 'start' ? [card, ...cards] : [...cards, card]);
export function moveCard(cards, from, to) {
  if (to < 0 || to >= cards.length) return cards;
  return cards.toSpliced(from, 1).toSpliced(to, 0, cards[from]);
}
export function missingPlanned(cards, planned) {
  const started = new Set(cards.map((card) => card.name));
  return planned.filter((exercise) => !started.has(exercise.name));
}

/**
 * Plánované série, které na kartě z uloženého tréninku chybí: [{ index v plánu, row }].
 * Páruje se podle typu, odcvičených sérií navíc nebo se změněným typem se plán nedotkne.
 */
function pairWithPlan(card, plannedCard) {
  const used = new Map(); // id série na kartě → pořadí v plánu
  const missing = plannedCard.sets.flatMap((row, index) => {
    const match = card.sets.find((other) => other.setType === row.setType && !used.has(other.id));
    if (!match) return [{ index, row }];
    used.set(match.id, index);
    return [];
  });
  const room = Math.max(0, plannedCard.sets.length - card.sets.length);
  return { used, missing: missing.slice(missing.length - Math.min(room, missing.length)) };
}
export const isMissingSets = (card, plannedCard) => pairWithPlan(card, plannedCard).missing.length > 0;

/** Vrátí na kartu z uloženého tréninku neodcvičené série z plánu na jejich místo. Hotové série se nezmění. */
export function fillFromPlan(card, plannedCard) {
  const { used, missing } = pairWithPlan(card, plannedCard);
  let position = -1;
  // série navíc drží místo za sérií, po které se cvičila
  const placed = card.sets.map((row) => {
    position = Math.max(position, used.get(row.id) ?? position);
    return { index: position, row };
  });
  const sets = missing.reduce((rows, item) => {
    const next = rows.findIndex(({ index }) => index > item.index);
    return rows.toSpliced(next === -1 ? rows.length : next, 0, item);
  }, placed).map(({ row }) => row);
  const { note, perSide, supersetID, role } = plannedCard;
  return { ...card, note: card.note || note, perSide, supersetID, role, sets };
}

/** Nejlepší odhad maxima z právě vyplněných pracovních sérií. */
export const cardEstimate = (card) => Math.max(0, ...card.sets.filter((row) => !isWarmup(row))
  .map((row) => calc1RM(parseNumber(row.weight) ?? 0, Number(row.reps) || 0)));

// --- Série ---

/** Šedé předvyplnění polí: cíl z plánu, jinak hodnoty z minula. */
export function rowPlaceholders(card, row) {
  const index = card.sets.filter((other) => !isWarmup(other)).indexOf(row);
  const { hint } = card;
  const last = index === -1 ? null : hint?.lastSets[index] ?? hint?.lastSets.at(-1);
  const weight = index === -1 ? null : hint?.targetWeights[index] ?? last?.weight ?? hint?.placeholderWeight;
  const known = usableLoad(weight ?? row.targetWeight, card.name);
  const reps = String((index === -1 ? null : hint?.repsTargets[index] ?? last?.reps) ?? row.targetReps ?? 0);
  return {
    weight: known == null ? (row.isWeightOptional ? '–' : '0') : formatWeight(known),
    reps: row.holdSeconds != null ? holdLabel(row.holdSeconds) : `${reps}${card.perSide && reps !== '0' ? `/${sideLabel(card.muscleGroup)}` : ''}`,
  };
}

const wholeNumber = (text) => (/^\d+$/.test(text) ? Number(text) : 0);
/** Výdrž v sekundách k uložení; null = série na opakování */
export const rowDuration = (row) => (row.holdSeconds != null && wholeNumber(row.duration) > 0 ? wholeNumber(row.duration) : null);

/** Ukládají se jen vyplněné série. U výdrže stačí čas, u vlastní váhy opakování. */
export function isFilled(row) {
  if (row.isSkipped) return false;
  const hasReps = wholeNumber(row.reps) > 0;
  if (row.holdSeconds != null) return rowDuration(row) !== null || hasReps;
  return hasReps && (row.isWeightOptional || (parseNumber(row.weight) ?? 0) > 0);
}

/** Odcvičené pracovní série karty jako čísla, pro krátký souhrn. */
export const doneSets = (card) => card.sets.filter((row) => row.completedAt && !isWarmup(row)).map((row) => (
  { weight: parseNumber(row.weight) ?? 0, reps: wholeNumber(row.reps), durationSeconds: rowDuration(row) }));

/** Doplní prázdná pole z předvyplnění. */
export function prefillRow(row, placeholders) {
  const target = parseNumber(placeholders.weight) ?? (row.holdSeconds == null ? row.targetWeight : null);
  const weight = row.weight === '' && target > 0 ? decimalText(target) : row.weight;
  if (row.holdSeconds != null) return { ...row, weight, duration: row.duration || String(row.holdSeconds) };
  const reps = leadingNumber(placeholders.reps) ?? row.targetReps;
  return { ...row, weight, reps: row.reps === '' && reps > 0 ? String(reps) : row.reps };
}

/** Odkliknutí série. Už hotová série se jen opraví (isNew = false); null = není co uložit. */
export function completeRow(card, rowId, now) {
  const active = updateRow(card, rowId, { isSkipped: false });
  const current = active.sets.find((row) => row.id === rowId);
  const filled = prefillRow(current, rowPlaceholders(active, current));
  if (!isFilled(filled)) return null;
  const isNew = !current.completedAt;
  const row = isNew ? { ...filled, completedAt: now.toISOString() } : filled;
  return { card: updateRow(card, rowId, row), row, isNew };
}
