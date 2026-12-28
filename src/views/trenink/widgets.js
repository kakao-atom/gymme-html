// Zdroj: Gymme/Views/WorkoutTab/WorkoutView+Panels.swift (rankCard), WorkoutView+Inputs.swift (dateCard, bodyStatsWidget)
import { addDays, formatDay } from '../../core/dates.js';
import { newId } from '../../core/ids.js';
import { formatWeight, parseNumber } from '../../domain/format.js';
import { rankFor, rankName, rankProgress, seasonOf } from '../../domain/rank.js';
import { currentScore } from '../../domain/score.js';
import { button, card, field, muted, numberInput, row, spacer } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { capitalize, longDay } from '../../ui/format.js';
import { icon, rankBadge } from '../../ui/icons.js';
import { lineChart } from '../../ui/line-chart.js';
import { toast } from '../../ui/sheet.js';
import { personSwitch } from '../person-switch.js';
import { openImport } from './import-sheet.js';

const MINI_CHART_DAYS = 30;

export function rankCard(app) {
  const { scoreEvents, sessions, settings } = app.personal();
  const today = app.today();
  const score = currentScore({ events: scoreEvents, sessions, resolver: app.resolver(), today });
  const rank = rankFor(score);
  const { ratio, missing } = rankProgress(score);
  return card({ id: 'rank-card' },
    row(rankBadge(rank, settings.medalTheme),
      el('div', {}, el('strong', { className: 'accent', textContent: rankName(rank, settings.medalTheme) }), muted(seasonOf(today).name)),
      spacer(), el('div', { className: 'score' }, el('strong', { textContent: score }), el('small', { textContent: 'bodů' }))),
    el('progress', { max: 1, value: Math.max(0, ratio), 'aria-label': 'Postup k dalšímu ranku' }),
    missing === null ? el('small', { className: 'accent', textContent: 'Maximální rank!' })
      : row(el('small', { textContent: 'Do dalšího ranku' }), spacer(), el('small', { className: 'accent', textContent: `${missing} bodů` })));
}

/** Nativní výběr data přes celou kartu. */
export const dateCard = (app, day, onChange) => el('label', { className: 'card date-card' },
  icon('calendar', 20), el('span', { textContent: capitalize(longDay(day, app.today())) }), spacer(), icon('down', 16),
  el('input', { type: 'date', value: day, 'aria-label': 'Vybrat den', onchange: (event) => { if (event.target.value) onChange(event.target.value); } }));

/** Zapíše dnešní váhu a pas; prázdné pole nechá uloženou hodnotu být. */
export function saveBodyStat(state, { weight, waist }, { day, now }) {
  const existing = state.bodyStats.find((stat) => stat.date === day);
  const values = { ...(weight === null ? {} : { weight }), ...(waist === null ? {} : { waist }) };
  if (existing) return { ...state, bodyStats: state.bodyStats.map((stat) => (stat === existing ? { ...stat, ...values } : stat)) };
  const added = { id: newId(), date: day, weight: null, waist: null, note: null, isImported: false, createdAt: now.toISOString(), ...values };
  return { ...state, bodyStats: [...state.bodyStats, added] };
}

export function createBodyWidget(app) {
  let form = { weight: '', waist: '' };
  const save = () => {
    const values = { weight: parseNumber(form.weight), waist: parseNumber(form.waist) };
    const isInvalid = Object.keys(form).some((key) => form[key].trim() && !(values[key] > 0));
    if (isInvalid || (values.weight === null && values.waist === null)) return toast('Zadej váhu nebo pas jako číslo.', true);
    form = { weight: '', waist: '' };
    app.updatePersonal((state) => saveBodyStat(state, values, { day: app.today(), now: app.now() }));
    return toast('✓ Uloženo');
  };
  const input = (key, label) => field(label, numberInput(`body-${key}`, form[key], (value) => { form = { ...form, [key]: value }; }, { placeholder: '0,0' }));
  return () => {
    const { bodyStats } = app.personal();
    const people = personSwitch(app);
    const today = app.today();
    if (bodyStats.some((stat) => stat.date === today)) {
      return people ? card({ id: 'body-card' }, el('h2', { textContent: 'Tělesné stats' }), people, muted('Dnes už je zapsáno.')) : null;
    }
    const sorted = bodyStats.toSorted((a, b) => a.date.localeCompare(b.date));
    const last = sorted.at(-1);
    const points = sorted.filter((stat) => stat.weight != null && stat.date >= addDays(today, -MINI_CHART_DAYS))
      .map((stat) => ({ day: stat.date, value: stat.weight }));
    const lastText = last && [last.weight != null && `${formatWeight(last.weight)} kg`, last.waist != null && `${formatWeight(last.waist)} cm`, formatDay(last.date)]
      .filter(Boolean).join(' · ');
    return card({ id: 'body-card' },
      row(el('h2', { textContent: 'Tělesné stats' }), spacer(), button('Import', () => openImport(app), { kind: 'text', iconName: 'download' })), people,
      lastText ? muted(lastText) : null,
      points.length > 1 ? lineChart({ series: [{ name: 'Váha', color: 'var(--accent)', points }], unit: 'kg', height: 70, isMini: true, hasArea: true }) : null,
      el('div', { className: 'two' }, input('weight', 'Váha (kg)'), input('waist', 'Pas (cm)')),
      button('Uložit stats', save));
  };
}
