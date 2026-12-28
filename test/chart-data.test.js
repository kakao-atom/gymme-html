import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCatalog, comboFor } from '../src/domain/catalog.js';
import { bodySeries, categoriesWithData, exerciseSeries, exercisesFor, limitSeries, mainLifts, trendOf, UNCATEGORIZED } from '../src/domain/chart-data.js';
import { dateTicks, linePath, niceTicks, tooltipLeft } from '../src/ui/chart-geometry.js';
import { history, makeEntry, makeSession, makeSet } from './support/builders.js';

const TODAY = '2026-12-28';

test('řada cviku: maximum 1RM, nejtěžší váha a objem', () => {
  const sessions = [history('2026-12-20', 'Dřep', [['R', 60, 5], ['T', 100, 5], ['T', 110, 2]])];
  const value = (mode) => exerciseSeries(sessions, 'Dřep', { mode, days: 30, today: TODAY })[0].value;
  assert.deepEqual([value('oneRM'), value('maxWeight'), value('volume')], [117, 110, 720]);
});

test('rozsah vynechá starší tréninky, Vše je nechá', () => {
  const sessions = [history('2026-10-01', 'Dřep', [['T', 90, 5]]), history('2026-12-20', 'Dřep', [['T', 100, 5]])];
  assert.equal(exerciseSeries(sessions, 'Dřep', { mode: 'oneRM', days: 30, today: TODAY }).length, 1);
  assert.equal(exerciseSeries(sessions, 'Dřep', { mode: 'oneRM', days: null, today: TODAY }).length, 2);
});

test('trénink jen s výdržemi se do grafu nepočítá jako nula', () => {
  const entry = makeEntry('Plank', [makeSet('T', 0, 0, { durationSeconds: 60 })]);
  assert.deepEqual(exerciseSeries([makeSession('2026-12-20', [entry])], 'Plank', { mode: 'oneRM', days: 30, today: TODAY }), []);
});

test('kategorie jen s daty, cviky bez zařazení zvlášť', () => {
  const catalog = createCatalog();
  const combo = comboFor(catalog, { category: catalog.categories[0].name, subgroup: catalog.subgroups.find((item) => item.categoryID === catalog.categories[0].id).name });
  const sessions = [makeSession('2026-12-20', [makeEntry('A', [], combo), makeEntry('B', [])])];
  assert.deepEqual(categoriesWithData(sessions, catalog).map((item) => item.key), [combo.categoryID, UNCATEGORIZED]);
  assert.deepEqual(exercisesFor(sessions, { categoryKey: combo.categoryID, subgroupID: null, modifierID: null }), ['A']);
  assert.deepEqual(exercisesFor(sessions, { categoryKey: UNCATEGORIZED }), ['B']);
});

test('graf ukáže nejvýš osm řad, ty s nejvíc body', () => {
  const series = Array.from({ length: 10 }, (_, index) => ({ name: String(index), points: Array.from({ length: index }) }));
  assert.deepEqual(limitSeries(series).map((item) => item.name), ['2', '3', '4', '5', '6', '7', '8', '9']);
});

test('trend: aktuální, extrémy a změna', () => {
  const points = [80, 78, 79].map((value, index) => ({ day: `2026-12-0${index + 1}`, value }));
  assert.deepEqual(trendOf(points), { current: 79, max: 80, min: 78, change: -1 });
  assert.equal(trendOf([]), null);
});

test('tělesné míry vynechají prázdné hodnoty a jsou podle data', () => {
  const stats = [{ date: '2026-12-10', weight: 82, waist: null }, { date: '2026-12-01', weight: 83, waist: 90 }];
  assert.deepEqual(bodySeries(stats, 'weight', { days: 30, today: TODAY }).map((point) => point.value), [83, 82]);
  assert.equal(bodySeries(stats, 'waist', { days: 30, today: TODAY }).length, 1);
});

test('tři nejčastější cviky, při shodě podle abecedy', () => {
  const sessions = [makeSession('2026-12-01', ['C', 'A', 'B', 'D'].map((name) => makeEntry(name, []))), makeSession('2026-12-02', [makeEntry('D', [])])];
  assert.deepEqual(mainLifts(sessions), ['D', 'A', 'B']);
});

test('osa má kulaté hodnoty kolem dat', () => {
  assert.deepEqual(niceTicks(97, 118, 4), [90, 100, 110, 120]);
  assert.deepEqual(niceTicks(80, 80, 4).length > 1, true);
});

test('popisky dnů se neopakují', () => {
  assert.deepEqual(dateTicks('2026-12-01', '2026-12-01', 4), ['2026-12-01']);
  assert.equal(dateTicks('2026-12-01', '2026-12-28', 4).length, 4);
});

test('křivka prochází všemi body', () => {
  const path = linePath([[0, 0], [10, 5], [20, 0]]);
  assert.match(path, /^M0 0C.* 10 5C.* 20 0$/);
  assert.equal(linePath([[3, 4]]), '');
});

test('bublina grafu zůstane celá uvnitř grafu', () => {
  assert.equal(tooltipLeft(20, 100, 340), 30);
  assert.equal(tooltipLeft(330, 100, 340), 220);
  assert.equal(tooltipLeft(180, 224, 340), 0);
  assert.equal(tooltipLeft(165, 224, 340), 116);
});
