// Zdroj: Gymme/Services/NotificationService.swift. Místo oznámení appky vzniká soubor pro Kalendář.
import { addDays } from '../core/dates.js';

const MAX_LINE_BYTES = 75;
const DURATION = 'PT15M';

const escapeText = (text) => text.replace(/[\\;,]/g, (char) => `\\${char}`).replaceAll('\n', '\\n');
const localTime = (day, time) => `${day.replaceAll('-', '')}T${time.replace(':', '')}00`;
const byteLength = (text) => new TextEncoder().encode(text).length;

/** Řádky delší než 75 bajtů pokračují na dalším řádku mezerou. */
function fold(line) {
  const lines = [...line].reduce((all, char) => {
    const last = all.at(-1);
    return byteLength(last + char) > MAX_LINE_BYTES ? [...all, ` ${char}`] : [...all.slice(0, -1), last + char];
  }, ['']);
  return lines.join('\r\n');
}

function eventLines({ uid, day, time, title, text, repeat }, stamp) {
  return [
    'BEGIN:VEVENT', `UID:${uid}@gymme`, `DTSTAMP:${stamp}`, `DTSTART:${localTime(day, time)}`, `DURATION:${DURATION}`,
    ...(repeat ? [`RRULE:${repeat}`] : []), `SUMMARY:${escapeText(title)}`, `DESCRIPTION:${escapeText(text)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(title)}`, 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT',
  ];
}

/** Připomínky tréninků na jeden cyklus programu dopředu a denní měření. UID dne je stálé, nový soubor starý nahradí. */
export function buildCalendar({ resolver, cycleLength, today, now, workout, measurement }) {
  const days = Array.from({ length: cycleLength * 7 }, (_, index) => addDays(today, index)).filter(resolver.isPlanned);
  const workouts = workout.enabled ? days.map((day) => ({
    uid: `gymme-workout-${day}`, day, time: workout.time, title: 'Gymme – čas na trénink',
    text: `Dnes máš naplánováno: ${resolver.day(day).name}` })) : [];
  const measurements = measurement.enabled ? [{
    uid: 'gymme-measurement', day: today, time: measurement.time, title: 'Gymme – čas na měření',
    text: 'Nezapomeň se dnes zvážit a změřit pas.', repeat: 'FREQ=DAILY' }] : [];
  const stamp = `${now.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gymme//Gymme html//CS', 'CALSCALE:GREGORIAN',
    ...[...workouts, ...measurements].flatMap((event) => eventLines(event, stamp)), 'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
