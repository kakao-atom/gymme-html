// Zdroj: Gymme/Views/WorkoutTab/RestTimerBanner.swift
// Pauza dole na obrazovce. Víc lidí má časovače vedle sebe ve stejném pořadí, v jakém cvičí.
import { personName } from '../../domain/people.js';
import { formatRest, remainingMs, REST_EXTEND_SECONDS, REST_WARNING_SECONDS } from '../../domain/rest.js';
import { button } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { signal } from '../../ui/rest-alarm.js';

const TICK_MS = 250;

export function createRestBar(app) {
  const { workout } = app;
  let ticker = null;
  let signalled = {}; // { člověk: { warning, end } } = pauzy, které už píply
  let bar = null;
  let opened = null; // člověk s otevřenými tlačítky

  const running = () => {
    const draft = workout.get();
    return draft ? draft.people.filter((personId) => draft.rests[personId]) : [];
  };

  function beep(personId, endsAt, left) {
    const kind = left === 0 ? 'end' : left <= REST_WARNING_SECONDS * 1000 ? 'warning' : null;
    if (!kind || signalled[personId]?.[kind] === endsAt) return;
    signalled = { ...signalled, [personId]: { ...signalled[personId], [kind]: endsAt } };
    signal(kind);
  }

  function show(personId, endsAt, left) {
    const isAlone = workout.get().people.length === 1;
    const node = bar.querySelector(`[data-rest="${CSS.escape(personId)}"]`);
    node.classList.toggle('over', left === 0);
    node.querySelector('.rest-time').textContent = left ? formatRest(left) : isAlone ? 'Jdeme na další sérii' : 'může';
    if (isAlone) node.querySelector('.rest-label').textContent = left ? 'Pauza' : 'Pauza skončila';
    const skip = bar.querySelector('.rest-skip');
    if (skip && (isAlone || opened === personId)) skip.textContent = left ? 'Přeskočit' : 'Zavřít';
  }

  function tick() {
    const people = running();
    if (!people.length || !bar?.isConnected) {
      clearInterval(ticker);
      ticker = null;
      return;
    }
    people.forEach((personId) => {
      const endsAt = workout.get().rests[personId];
      const left = remainingMs(endsAt, Date.now());
      show(personId, endsAt, left);
      beep(personId, endsAt, left);
    });
  }

  const actions = (personId) => [
    button(`+${REST_EXTEND_SECONDS} s`, () => workout.extendRest(personId), { kind: 'secondary small' }),
    button('Přeskočit', () => {
      opened = null;
      workout.skipRest(personId);
    }, { kind: 'secondary small rest-skip' })];

  const single = (personId) => el('div', { className: 'rest-banner', role: 'timer', 'data-rest': personId }, icon('timer', 24),
    el('div', { className: 'grow' }, el('small', { className: 'rest-label' }), el('strong', { className: 'rest-time' })), actions(personId));

  function group(people, active) {
    const cell = (personId) => {
      const name = personName(app.state(), personId);
      if (!active.includes(personId)) return el('div', { className: 'rest-cell idle' }, el('small', { textContent: name }), el('strong', { className: 'rest-time', textContent: '–' }));
      return el('button', { type: 'button', className: 'rest-cell', 'data-rest': personId, 'aria-expanded': String(opened === personId), 'aria-label': `Pauza: ${name}`, onclick: () => {
        opened = opened === personId ? null : personId;
        app.render();
      } }, el('small', { textContent: name }), el('strong', { className: 'rest-time' }));
    };
    return el('div', { className: 'rest-banner rest-group' },
      active.includes(opened) ? el('div', { className: 'row' }, el('strong', { className: 'grow', textContent: personName(app.state(), opened) }), actions(opened)) : null,
      el('div', { className: 'rest-cells' }, people.map(cell)));
  }

  return () => {
    const active = running();
    if (!active.length) return null;
    const { people, rests } = workout.get();
    // Pauza doběhlá ještě před načtením stránky už nepípá.
    if (!ticker) active.filter((personId) => rests[personId] <= Date.now()).forEach((personId) => { signalled = { ...signalled, [personId]: { warning: rests[personId], end: rests[personId] } }; });
    const inner = people.length === 1 ? single(people[0]) : group(people, active);
    bar = el('div', {}, inner);
    ticker ??= setInterval(tick, TICK_MS);
    queueMicrotask(tick);
    return bar;
  };
}
