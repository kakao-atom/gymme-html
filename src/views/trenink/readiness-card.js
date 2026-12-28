// Zdroj: Gymme/Views/WorkoutTab/ReadinessCardView.swift. Místo Apple Zdraví je tu ranní formulář.
import { addDays } from '../../core/dates.js';
import { fixed1, parseNumber } from '../../domain/format.js';
import { BANDS, isCollecting, MIN_BASELINE_DAYS, saveReadiness, SYMPTOMS } from '../../domain/readiness.js';
import { readinessOn } from '../../domain/context.js';
import { button, card, field, iconButton, muted, numberInput, row, spacer, toggle } from '../../ui/components.js';
import { el, svg } from '../../ui/dom.js';
import { plural } from '../../ui/format.js';
import { icon } from '../../ui/icons.js';
import { openSheet } from '../../ui/sheet.js';

const RING_LENGTH = 2 * Math.PI * 32;
const BAD = '#ef4444';
const GOOD = 'var(--accent)';
// Meze chytí překlep, ne neobvyklou hodnotu.
const LIMITS = { sleepHours: [0, 24], restingHR: [25, 150], hrv: [1, 300], steps: [0, 150_000] };

const ring = (score, color) => el('div', { className: 'ring' },
  svg('svg', { viewBox: '0 0 72 72', 'aria-hidden': 'true' },
    svg('circle', { cx: 36, cy: 36, r: 32, fill: 'none', stroke: 'var(--border)', 'stroke-width': 7 }),
    svg('circle', { cx: 36, cy: 36, r: 32, fill: 'none', stroke: color, 'stroke-width': 7, 'stroke-linecap': 'round',
      transform: 'rotate(-90 36 36)', 'stroke-dasharray': `${(RING_LENGTH * score) / 100} ${RING_LENGTH}` })),
  el('strong', { textContent: score }), el('small', { textContent: '/ 100' }));

function signalRow(label, value, delta, isGood) {
  return el('div', { className: 'signal' }, el('span', { className: 'muted', textContent: label }), el('span', { textContent: value }),
    el('small', { textContent: delta ?? '', style: { color: isGood ? GOOD : BAD } }));
}

function signals({ hrvValue, hrvDeltaPercent, restingHR, restingHRDelta, sleepDuration, wristTempDelta, spo2 }) {
  const hrv = hrvValue != null && hrvDeltaPercent != null && signalRow('HRV', `${Math.round(hrvValue)} ms`,
    `${hrvDeltaPercent >= 0 ? '▲' : '▼'} ${Math.abs(hrvDeltaPercent).toFixed(0)} %`, hrvDeltaPercent >= 0);
  const pulse = restingHR != null && restingHRDelta != null && signalRow('Klidový tep', `${Math.round(restingHR)} bpm`,
    `${restingHRDelta >= 0 ? '+' : ''}${restingHRDelta.toFixed(0)} bpm`, restingHRDelta <= 0);
  const decimal = (value) => fixed1(value).replace('.', ',');
  return [hrv, pulse,
    sleepDuration != null && signalRow('Spánek', `${decimal(sleepDuration / 3600)} h`),
    wristTempDelta != null && Math.abs(wristTempDelta) <= 5 && signalRow('Teplota zápěstí', `${wristTempDelta >= 0 ? '+' : ''}${decimal(wristTempDelta)} °C`),
    spo2 != null && signalRow('SpO₂', `${Math.trunc(spo2 * 100)} %`)];
}

function scoreBody(item) {
  const { name, color } = BANDS[item.band];
  const shown = item.band === 'high' ? GOOD : color;
  const { activeSymptoms = [] } = item.inputs;
  return [
    el('div', { className: 'readiness-score' }, ring(item.score, color), el('strong', { textContent: name, style: { color: shown } })),
    el('div', {}, signals(item.inputs)),
    activeSymptoms.length ? el('small', { className: 'warning', textContent: activeSymptoms.join(', ') }) : null,
    item.tipText ? el('div', { className: 'tip', style: { '--tip': color } }, icon('bulb', 16), el('p', { textContent: item.tipText })) : null];
}

function collectingBody(dataPointCount) {
  const left = Math.max(0, MIN_BASELINE_DAYS - dataPointCount);
  return [el('strong', { textContent: 'Sbíráme tvůj baseline' }),
    muted(`Ještě přibližně ${left} ${plural(left, ['den', 'dny', 'dní'])} (${Math.min(dataPointCount, MIN_BASELINE_DAYS)}/${MIN_BASELINE_DAYS})`),
    muted('Gymme potřebuje týden ranních záznamů pro přesné skóre.')];
}

/** Ověří pole formuláře; prázdné pole je v pořádku. */
export function parseReadinessForm(texts) {
  const values = {};
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const text = (texts[key] ?? '').trim();
    const value = text ? parseNumber(text) : null;
    if (text && (value === null || value < min || value > max)) return { invalid: key };
    values[key] = value;
  }
  return { values };
}

const FIELDS = [
  ['sleepHours', 'Spánek (h)', 'např. 7,5'], ['restingHR', 'Klidový tep (bpm)', 'nepovinné'],
  ['hrv', 'HRV (ms)', 'nepovinné, najdeš v aplikaci Zdraví'], ['steps', 'Kroky včera', 'nepovinné'],
];

export function openReadinessForm(app) {
  const saved = readinessOn(app.personal(), app.today())?.inputs;
  const text = (value) => (value == null ? '' : String(Math.round(value * 100) / 100).replace('.', ','));
  let form = {
    sleepHours: text(saved?.sleepDuration == null ? null : saved.sleepDuration / 3600), restingHR: text(saved?.restingHR),
    hrv: text(saved?.hrvValue), steps: text(saved?.stepCount) };
  let symptoms = saved?.activeSymptoms ?? [];
  let error = '';
  const save = (sheet) => {
    const { values, invalid } = parseReadinessForm(form);
    const isEmpty = values && Object.values(values).every((value) => value === null) && !symptoms.length;
    if (invalid || isEmpty) {
      error = invalid ? `${FIELDS.find(([key]) => key === invalid)[1]}: zkontroluj číslo.` : 'Vyplň aspoň jednu hodnotu.';
      sheet.refresh();
      return;
    }
    app.updatePersonal((state) => saveReadiness(state, { ...values, symptoms }, { day: app.today(), now: app.now() }));
    sheet.close();
  };
  openSheet({ title: 'Jak ses vyspal/a?', render: (sheet) => ({
    body: [
      FIELDS.map(([key, label, hint]) => field(label, numberInput(`readiness-${key}`, form[key], (value) => { form = { ...form, [key]: value }; }), hint)),
      el('fieldset', {}, el('legend', { textContent: 'Příznaky' }), SYMPTOMS.map((name) => toggle(`symptom-${name}`, name, symptoms.includes(name),
        (isOn) => { symptoms = isOn ? [...symptoms, name] : symptoms.filter((other) => other !== name); }))),
      error ? el('p', { className: 'error', role: 'alert', textContent: error }) : null],
    footer: button('Uložit', () => save(sheet)) }) });
}

export function readinessCard(app) {
  const state = app.personal();
  const item = readinessOn(state, app.today());
  const isRecent = state.readiness.some((other) => other.date === addDays(app.today(), -1));
  const body = !item ? [muted(isRecent ? 'Zapiš dnešní ráno.' : 'Zapiš spánek a tep a uvidíš, jak jsi na tom.'), button('Zapsat ráno', () => openReadinessForm(app), { kind: 'outline' })]
    : isCollecting(item) ? collectingBody(state.healthBaseline?.dataPointCount ?? 0) : scoreBody(item);
  return card({ id: 'readiness-card' },
    row(el('h2', { textContent: 'Připravenost' }), spacer(), item ? iconButton('pencil', 'Upravit ranní údaje', () => openReadinessForm(app)) : null), body);
}
