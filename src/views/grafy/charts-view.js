// Zdroj: Gymme/Views/ChartsTab/ChartsView.swift
import { itemsOf } from '../../domain/catalog.js';
import {
  bodySeries, categoriesWithData, exercisesFor, exerciseSeries, limitSeries, MODES, RANGES, trendOf, UNCATEGORIZED,
} from '../../domain/chart-data.js';
import { fixed1 } from '../../domain/format.js';
import { card, chip, muted, segmented, tabHeader } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { lineChart } from '../../ui/line-chart.js';
import { personSwitch } from '../person-switch.js';

export const PANELS = [['lifts', 'Výkony'], ['body', 'Tělo']];
const NO_FILTER = { categoryKey: null, subgroupID: null, modifierID: null, exercise: null };

const signed = (value, text) => `${value >= 0 ? '+' : '−'}${text(Math.abs(value))}`;
const statTile = (label, text, className = '') => el('div', { className: `stat ${className}`.trim() }, el('strong', { textContent: text }), el('small', { textContent: label }));

export function createChartsView(app) {
  let days = 30;
  let mode = 'oneRM';
  let filter = NO_FILTER;
  const update = (patch) => {
    filter = { ...filter, exercise: null, ...patch };
    app.render();
  };

  /** Vybraná cesta kategorie → podskupina → modifikátor; klik ji zruší i se vším za ní. */
  function filterRows(categories, catalog) {
    const { categoryKey, subgroupID, modifierID } = filter;
    const all = (kind) => (categoryKey && categoryKey !== UNCATEGORIZED ? itemsOf(catalog, kind, categoryKey, true) : []);
    const [subgroups, modifiers] = [all('subgroups'), all('modifiers')];
    const nameOf = (items, id) => items.find((item) => item.id === id)?.name;
    if (!categoryKey) {
      return [el('h3', { textContent: 'Kategorie' }), el('div', { className: 'chips' }, categories.map(({ key, name }) => chip(name, false, () => update({ categoryKey: key }))))];
    }
    const next = subgroups.length && !subgroupID ? { title: 'Podskupina', items: subgroups, key: 'subgroupID' }
      : modifiers.length && !modifierID ? { title: 'Modifikátor', items: modifiers, key: 'modifierID' } : null;
    return [el('h3', { textContent: 'Výběr' }), el('div', { className: 'chips' },
      chip(categories.find((item) => item.key === categoryKey)?.name ?? '?', true, () => update(NO_FILTER), { color: '#ffffff' }),
      subgroupID ? chip(nameOf(subgroups, subgroupID), true, () => update({ subgroupID: null, modifierID: null }), { color: '#06b6d4' }) : null,
      modifierID ? chip(nameOf(modifiers, modifierID), true, () => update({ modifierID: null }), { color: '#f59e0b' }) : null),
    next ? [el('h3', { textContent: next.title }), el('div', { className: 'chips' }, next.items.map((item) => chip(item.name, false, () => update({ [next.key]: item.id }))))] : null];
  }

  function singleExercise(points) {
    const trend = trendOf(points);
    const kg = (value) => `${Math.trunc(value)} kg`;
    return [el('div', { className: 'stats' }, statTile('Aktuální', trend ? kg(trend.current) : '—'), statTile('Maximum', trend ? kg(trend.max) : '—'),
      statTile('Nárůst', trend ? signed(trend.change, kg) : '—', trend?.change < 0 ? 'bad' : '')),
    card({}, lineChart({ series: [{ name: filter.exercise, color: 'var(--accent)', points }], unit: 'kg' })),
    trend && trend.current === trend.max && trend.current > 0 ? el('p', { className: 'record', textContent: '🏆 Osobní rekord!' }) : null];
  }

  function liftsPanel() {
    const { sessions, catalog } = app.personal();
    const categories = categoriesWithData(sessions, catalog);
    if (!categories.length) return muted('Zatím žádné tréninky.', { className: 'center' });
    const range = { mode, days, today: app.today() };
    const names = filter.categoryKey ? exercisesFor(sessions, filter) : [];
    const pointsOf = (name) => exerciseSeries(sessions, name, range);
    const shown = limitSeries(names.map((name) => ({ name, points: pointsOf(name) })))
      .map((item, index) => ({ ...item, color: `var(--series-${index + 1})` }));
    return [segmented('Režim', MODES, mode, (next) => {
      mode = next;
      app.render();
    }), filterRows(categories, catalog),
    !filter.categoryKey ? muted('Vyber kategorii pro zobrazení grafu', { className: 'center' }) : [
      el('h3', { textContent: 'Cvik' }),
      el('div', { className: 'chips' }, chip('Vše', !filter.exercise, () => update({})), names.map((name) => chip(name, filter.exercise === name, () => update({ exercise: name })))),
      filter.exercise ? singleExercise(pointsOf(filter.exercise)) : [card({}, lineChart({ series: shown, unit: 'kg' })),
        names.length > shown.length ? muted(`Zobrazeno ${shown.length} z ${names.length} cviků. Zuž výběr a uvidíš ostatní.`) : null]]];
  }

  function bodyCard(name, key, unit, color) {
    const points = bodySeries(app.personal().bodyStats, key, { days, today: app.today() });
    const trend = trendOf(points);
    const text = (value) => `${fixed1(value).replace('.', ',')} ${unit}`;
    const hasChange = points.length > 1;
    return card({}, el('h2', { textContent: name }), el('div', { className: 'stats' }, statTile('Aktuální', trend ? text(trend.current) : '—'),
      statTile('Minimum', trend ? text(trend.min) : '—'), statTile('Změna', hasChange ? signed(trend.change, text) : '—', hasChange && trend.change > 0 ? 'bad' : '')),
    lineChart({ series: [{ name, color, points }], unit, height: 180, hasArea: true }));
  }

  return { render: () => [tabHeader('Grafy', 'chart'), personSwitch(app), segmented('Panel', PANELS, app.panel, app.setPanel),
    segmented('Rozsah', RANGES, days, (next) => {
      days = next;
      app.render();
    }),
    app.panel === 'lifts' ? liftsPanel() : [bodyCard('Váha', 'weight', 'kg', 'var(--accent)'), bodyCard('Obvod pasu', 'waist', 'cm', 'var(--series-3)')]] };
}
