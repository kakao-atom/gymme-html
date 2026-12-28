// Výpočty pro vlastní SVG grafy: kulaté hodnoty na ose, popisky dnů a křivka catmull-rom.
import { addDays } from '../core/dates.js';

const MS_PER_DAY = 86_400_000;
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / MS_PER_DAY);

export function niceTicks(min, max, count) {
  const span = max - min || Math.abs(max) * 0.1 || 1;
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((factor) => factor * power).find((value) => value >= raw * 0.999);
  const first = Math.floor(min / step);
  const last = Math.max(first + 1, Math.ceil(max / step));
  return Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toFixed(6)));
}

export function dateTicks(from, to, count) {
  const days = daysBetween(from, to);
  const steps = Math.min(count - 1, days);
  if (steps < 1) return [from];
  return Array.from({ length: steps + 1 }, (_, index) => addDays(from, Math.round((days * index) / steps)));
}

const round = (value) => Math.round(value * 10) / 10;

/** Hladká křivka přes všechny body (catmull-rom převedená na bézierovy křivky). */
export function linePath(points) {
  if (points.length < 2) return '';
  const at = (index) => points[Math.min(points.length - 1, Math.max(0, index))];
  const curves = points.slice(1).map((end, index) => {
    const [before, start, after] = [at(index - 1), points[index], at(index + 2)];
    const first = [start[0] + (end[0] - before[0]) / 6, start[1] + (end[1] - before[1]) / 6];
    const second = [end[0] - (after[0] - start[0]) / 6, end[1] - (after[1] - start[1]) / 6];
    return `C${[...first, ...second, ...end].map(round).join(' ')}`;
  });
  return `M${points[0].map(round).join(' ')}${curves.join('')}`;
}

const TOOLTIP_GAP = 10;

/** Bublina stojí vedle kurzoru na volnější straně a nikdy nepřeteče z grafu. */
export function tooltipLeft(cursor, tooltipWidth, chartWidth) {
  const wanted = cursor > chartWidth / 2 ? cursor - TOOLTIP_GAP - tooltipWidth : cursor + TOOLTIP_GAP;
  return Math.max(0, Math.min(wanted, chartWidth - tooltipWidth));
}
