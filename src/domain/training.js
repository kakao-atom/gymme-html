// Zdroj: Gymme/Models/PlanTraining.swift, Gymme/Views/WorkoutTab/PlanDayHeader.swift (barvy fází)
export const PHASES = {
  technique: { title: 'TECHNIKA', subtitle: 'pauzy, pomalé tempo', pickerTitle: 'Technika', color: '#3b82f6' },
  volume: { title: 'OBJEM', subtitle: 'dynamicky, nejvíc sérií', pickerTitle: 'Objem', color: '#f97316' },
  strength: { title: 'SÍLA', subtitle: 'těžce, méně opakování', pickerTitle: 'Síla', color: '#ef4444' },
  deload: { title: 'DELOAD', subtitle: 'lehce, cca −40 % sérií', pickerTitle: 'Deload', color: '#9ca3af' },
};

/** Role cviku v tréninku; `rest` = výchozí pauza v sekundách. */
export const ROLES = {
  activation: { title: 'Aktivace', rest: 30 },
  primaryStrength: { title: 'Primár – síla', rest: 180 },
  primaryVolume: { title: 'Primár – objem', rest: 90 },
  secondary: { title: 'Sekundár – pomalu', rest: 75 },
  tertiary: { title: 'Terciár – rychle', rest: 45 },
};

export const roleByTitle = (title) => Object.keys(ROLES).find((key) => ROLES[key].title === title) ?? null;

const SIMPLE_LABELS = {
  explosive: 'výbušně', dropSet: 'drop set', restPause: 'rest-pause', twentyOne: '„21“', oneAndHalf: '1,5 opak.',
};
/** Techniky bez parametrů, pro výběr v editoru. */
export const SIMPLE_TECHNIQUES = Object.keys(SIMPLE_LABELS);

export function techniqueLabel({ kind, seconds, position, value }) {
  if (kind === 'paused') return `pauza ${seconds} s ${position}`.trim();
  if (kind === 'eccentric') return `${seconds} s spouštění`;
  if (kind === 'tempo') return `tempo ${value}`;
  if (kind === 'hold') return position ? `${seconds} s ${position}` : `výdrž ${seconds} s`;
  return SIMPLE_LABELS[kind];
}

const toPercent = (range) => range.map((value) => Math.round(value * 100));
const joinRange = ([low, high], dash) => (low === high ? `${low}` : `${low}${dash}${high}`);

/** [1, 2] → „1–2“ */
export const formatRange = (range) => joinRange(range, '–');
/** [0.65, 0.7] → „65–70 %“ */
export const formatPercent = (range) => `${joinRange(toPercent(range), '–')} %`;
export const editRange = (range) => (range ? joinRange(range, '-') : '');
export const editPercent = (range) => (range ? joinRange(toPercent(range), '-') : '');

/** „1-2“, „1–2“, „3“ → rozsah; prázdné nebo nesmysl → null */
export function parseIntRange(text) {
  const parts = text.split(/[-–]/).filter((part) => part !== '').map((part) => part.trim());
  if (parts.length < 1 || parts.length > 2 || !parts.every((part) => /^\d+$/.test(part))) return null;
  const numbers = parts.map(Number);
  return [Math.min(...numbers), Math.max(...numbers)];
}

/** „65-70“ → [0.65, 0.7]; jen 1–100 */
export function parsePercentRange(text) {
  const range = parseIntRange(text.replaceAll('%', ''));
  if (!range || range[0] < 1 || range[1] > 100) return null;
  return range.map((value) => value / 100);
}
