import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createResolver, normalizeDays, restDay } from '../src/domain/plan.js';
import { buildCalendar } from '../src/domain/reminders.js';

const week = { id: 'W', label: '', focus: '', days: normalizeDays([{ ...restDay(0), name: 'Po – hrudník, síla; test', isRest: false }]) };
const resolver = createResolver({ program: { anchorMonday: '2026-12-28', weeks: [week, week] }, dayOverrides: [] });
const NOW = new Date('2026-12-28T10:00:00Z');
const calendar = (over = {}) => buildCalendar({ resolver, cycleLength: 2, today: '2026-12-28', now: NOW, workout: { enabled: true, time: '15:00' }, measurement: { enabled: false, time: '07:30' }, ...over });

test('událost na každý plánovaný den cyklu', () => {
  const text = calendar();
  assert.deepEqual(text.match(/DTSTART[^\r]*/g), ['DTSTART:20261228T150000', 'DTSTART:20270104T150000']);
  assert.match(text, /UID:gymme-workout-2026-12-28@gymme/);
  assert.match(text, /DESCRIPTION:Dnes máš naplánováno: Po – hrudník\\, síla\\; test/);
  assert.match(text, /TRIGGER:PT0S/);
  assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n') && text.endsWith('END:VCALENDAR\r\n'));
});

test('stejný den má pořád stejné UID', () => {
  const uid = (text) => text.match(/UID:[^\r]*/g);
  assert.deepEqual(uid(calendar()), uid(calendar({ workout: { enabled: true, time: '18:30' } })));
});

test('denní připomínka měření', () => {
  const text = calendar({ workout: { enabled: false, time: '15:00' }, measurement: { enabled: true, time: '07:30' } });
  assert.match(text, /RRULE:FREQ=DAILY/);
  assert.match(text, /DTSTART:20261228T073000/);
  assert.equal(text.match(/BEGIN:VEVENT/g).length, 1);
});

test('dlouhé řádky se lámou po 75 bajtech', () => {
  for (const line of calendar().split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
});
