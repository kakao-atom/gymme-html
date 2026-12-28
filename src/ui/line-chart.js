// Vlastní SVG graf: čáry, body, osy, hodnoty pod prstem a tabulka hodnot.
import { daysBetween, dateTicks, linePath, niceTicks, tooltipLeft } from './chart-geometry.js';
import { el, svg } from './dom.js';
import { axisDay } from './format.js';
import { formatWeight } from '../domain/format.js';

const MAX_WIDTH = 480;
const PAGE_PADDING = 66;
const MARGIN = { top: 10, right: 12, bottom: 22, left: 38 };
const MINI_MARGIN = { top: 6, right: 6, bottom: 6, left: 6 };
let gradientId = 0;

function scales(series, width, height, margin, isMini) {
  const points = series.flatMap((item) => item.points);
  const days = points.map((point) => point.day).toSorted();
  const values = points.map((point) => point.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values), 4);
  const [low, high] = isMini ? [Math.min(...values) - 0.2, Math.max(...values) + 0.2] : [ticks[0], ticks.at(-1)];
  const span = daysBetween(days[0], days.at(-1));
  const inner = width - margin.left - margin.right;
  return {
    ticks, from: days[0], to: days.at(-1),
    x: (day) => margin.left + (span ? (daysBetween(days[0], day) / span) * inner : inner / 2),
    y: (value) => margin.top + (1 - (value - low) / (high - low)) * (height - margin.top - margin.bottom),
  };
}

const axes = ({ ticks, from, to, x, y }, width, height) => [
  ticks.map((tick) => [
    svg('line', { x1: MARGIN.left, x2: width - MARGIN.right, y1: y(tick), y2: y(tick), class: 'grid' }),
    svg('text', { x: MARGIN.left - 6, y: y(tick) + 3.5, 'text-anchor': 'end' }, formatWeight(tick))]),
  dateTicks(from, to, 4).map((day) => svg('text', { x: x(day), y: height - 5, 'text-anchor': day === from && from !== to ? 'start' : day === to && from !== to ? 'end' : 'middle' }, axisDay(day)))];

function lines({ x, y }, series, height, { hasArea, isMini }) {
  return series.map(({ color, points }) => {
    const places = points.map((point) => [x(point.day), y(point.value)]);
    const path = linePath(places);
    const bottom = height - (isMini ? MINI_MARGIN : MARGIN).bottom;
    const id = `area-${gradientId += 1}`;
    return svg('g', { style: `color:${color}` },
      hasArea && path ? [
        svg('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 },
          svg('stop', { offset: 0, 'stop-color': 'currentColor', 'stop-opacity': 0.22 }), svg('stop', { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0 })),
        svg('path', { d: `${path}L${places.at(-1)[0]} ${bottom}L${places[0][0]} ${bottom}Z`, fill: `url(#${id})` })] : null,
      svg('path', { d: path, class: 'line' }),
      isMini ? null : places.map(([cx, cy]) => svg('circle', { cx, cy, r: 4, class: 'point' })));
  });
}

/** Najede na nejbližší den a ukáže hodnoty všech řad. */
function addHover(figure, chart, series, { x }, width, height, unit) {
  const cursor = svg('line', { y1: MARGIN.top, y2: height - MARGIN.bottom, class: 'cursor', visibility: 'hidden' });
  const tooltip = el('div', { className: 'chart-tooltip', hidden: true });
  chart.append(cursor);
  figure.append(tooltip);
  const days = [...new Set(series.flatMap((item) => item.points.map((point) => point.day)))];
  const hide = () => {
    tooltip.hidden = true;
    cursor.setAttribute('visibility', 'hidden');
  };
  const show = (event) => {
    const box = chart.getBoundingClientRect();
    const place = ((event.clientX - box.left) / box.width) * width;
    const day = days.reduce((best, other) => (Math.abs(x(other) - place) < Math.abs(x(best) - place) ? other : best));
    cursor.setAttribute('x1', x(day));
    cursor.setAttribute('x2', x(day));
    cursor.setAttribute('visibility', 'visible');
    const values = series.flatMap((item) => item.points.filter((point) => point.day === day).map((point) => ({ ...item, value: point.value })));
    tooltip.replaceChildren(el('small', { textContent: axisDay(day) }), ...values.map((item) => el('div', {},
      series.length > 1 ? el('i', { className: 'dot', style: { '--dot': item.color } }) : null,
      el('strong', { textContent: `${formatWeight(item.value)} ${unit}` }), series.length > 1 ? el('span', { textContent: item.name }) : null)));
    tooltip.hidden = false;
    tooltip.style.left = `${tooltipLeft((x(day) / width) * box.width, tooltip.offsetWidth, box.width)}px`;
  };
  ['pointermove', 'pointerdown'].forEach((type) => chart.addEventListener(type, show));
  ['pointerleave', 'pointercancel'].forEach((type) => chart.addEventListener(type, hide));
}

const legend = (series) => el('ul', { className: 'legend' }, series.map(({ name, color }) => (
  el('li', {}, el('i', { className: 'dot', style: { '--dot': color } }), name))));

const valueTable = (series, unit) => el('details', { className: 'values' }, el('summary', { textContent: 'Tabulka hodnot' }),
  el('table', {}, series.map(({ name, points }) => el('tbody', {},
    series.length > 1 ? el('tr', {}, el('th', { colSpan: 2, scope: 'rowgroup', textContent: name })) : null,
    points.toReversed().map((point) => el('tr', {}, el('td', { textContent: axisDay(point.day) }), el('td', { textContent: `${formatWeight(point.value)} ${unit}` })))))));

/** series: [{ name, color, points: [{ day, value }] }] */
export function lineChart({ series: all, unit, height = 200, hasArea = false, isMini = false }) {
  const series = all.filter((item) => item.points.length);
  if (!series.length) return el('p', { className: 'muted chart-empty', textContent: 'V tomhle rozsahu nejsou žádná data.' });
  const width = Math.max(240, Math.min(MAX_WIDTH, document.documentElement.clientWidth - PAGE_PADDING));
  const scale = scales(series, width, height, isMini ? MINI_MARGIN : MARGIN, isMini);
  const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'chart', role: 'img', 'aria-label': `Graf: ${series.map((item) => item.name).join(', ')}` },
    isMini ? null : axes(scale, width, height), lines(scale, series, height, { hasArea, isMini }));
  const figure = el('div', { className: 'chart-plot', 'data-no-swipe': isMini ? null : '' }, chart);
  if (isMini) return figure;
  addHover(figure, chart, series, scale, width, height, unit);
  return el('figure', { className: 'chart-figure' }, figure, series.length > 1 ? legend(series) : null, valueTable(series, unit));
}
