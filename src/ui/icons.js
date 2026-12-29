// Zdroj: Gymme/Design/MuscleIcon.swift, Gymme/Design/Colors.swift (muscleColor)
import { svg } from './dom.js';
import { KNIGHT_PATHS, MUSCLE_PATHS, RANK_PATHS, SABER_PATHS } from './icon-paths.js';

const MUSCLE_COLORS = {
  Prsa: '#f97316', Záda: '#3b82f6', Nohy: '#a855f7', Ramena: '#06b6d4', Biceps: '#ec4899', Triceps: '#f43f5e',
  'Zadní stehna': '#8b5cf6', 'Přední stehna': '#6366f1', Lýtka: '#14b8a6', 'Střed těla': '#eab308', Hýždě: '#f59e0b',
};
export const muscleColor = (muscle) => MUSCLE_COLORS[muscle] ?? '#6b7280';

const strokeProps = (width) => ({ fill: 'none', 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

export function muscleIcon(muscle, size = 20) {
  const path = Object.hasOwn(MUSCLE_PATHS, muscle) ? MUSCLE_PATHS[muscle] : MUSCLE_PATHS.default;
  return svg('svg', { viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true', class: 'muscle-icon' },
    svg('path', { d: path, stroke: muscleColor(muscle), ...strokeProps(1.5) }));
}

function badgeShapes(rank, theme) {
  const line = (d, width, opacity = 1) => svg('path', { d, stroke: rank.color, 'stroke-opacity': opacity, ...strokeProps(width) });
  if (theme === 'knight') return [line(KNIGHT_PATHS[rank.key], 1.6)];
  if (theme === 'starwars') {
    return [line(SABER_PATHS.blade, 5.5, 0.22), line(SABER_PATHS.blade, 2.5, 0.55), line(SABER_PATHS.blade, 1), line(SABER_PATHS.handle, 1.6)];
  }
  return [line(RANK_PATHS[rank.key], 1.6)];
}

export function rankBadge(rank, theme, size = 52) {
  return svg('svg', { viewBox: '0 0 32 32', width: size, height: size, 'aria-hidden': 'true' },
    svg('circle', { cx: 16, cy: 16, r: 15.5, fill: rank.color, 'fill-opacity': 0.12, stroke: rank.color, 'stroke-opacity': 0.45 }),
    svg('g', { transform: 'translate(6 6)' }, badgeShapes(rank, theme)));
}

const ICONS = {
  dumbbell: 'M6 8v8M3.5 10v4M18 8v8M20.5 10v4M6 12h12',
  chart: 'M4 4v16h16M7 15l4-5 3 3 5-7',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  list: 'M4 5h16v14H4zM8 9h.01M11 9h6M8 12h.01M11 12h6M8 15h.01M11 15h6',
  gear: 'M10.3 3.2h3.4l.5 2.4 1.7 1 2.3-.8 1.7 3-1.8 1.6v2l1.8 1.6-1.7 3-2.3-.8-1.7 1-.5 2.4h-3.4l-.5-2.4-1.7-1-2.3.8-1.7-3 1.8-1.6v-2L4.1 8.8l1.7-3 2.3.8 1.7-1zM12 8.6a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6',
  check: 'M5 12.5l4.5 4.5L19 7.5', close: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', more: 'M5 12h.01M12 12h.01M19 12h.01', swap: 'M4 9h14l-3-3M20 15H6l3 3',
  play: 'M8 5l11 7-11 7z', pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', grip: 'M5 9h14M5 15h14', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6',
  left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6', download: 'M12 4v11M7 11l5 5 5-5M5 20h14', upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', moon: 'M19 14A8 8 0 0 1 10 5a8 8 0 1 0 9 9z', cross: 'M4 8h16v12H4zM9 8V5h6v3M12 11v6M9 14h6',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M9 2h6', bulb: 'M9 18h6M10 21h4M8.5 15a6 6 0 1 1 7 0v1h-7z', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  people: 'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M2.5 20c0-3.5 2.5-5.5 6.5-5.5s6.5 2 6.5 5.5M16 5.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2.2.8 3.5 2.6 3.5 5.2',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', link: 'M9 15l6-6M10 6l2-2a4 4 0 0 1 6 6l-2 2M14 18l-2 2a4 4 0 0 1-6-6l2-2', trophy: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 4 5M17 6h3c0 3-1 5-4 5M12 14v4M8 20h8',
};

export const icon = (name, size = 20) => svg('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true', class: 'icon' },
  svg('path', { d: ICONS[name], stroke: 'currentColor', ...strokeProps(2) }));
