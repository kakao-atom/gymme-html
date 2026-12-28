// Zdroj: Gymme/Views/OnboardingView.swift
import { button } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { STEPS } from './steps.js';

const PADDING = 12;
const HEADER = 72;
const GAP = 14;

/** Zvýrazněné místo na obrazovce, null = žádné. */
function spotRect(spot, tab) {
  const { innerWidth: width, innerHeight: height } = window;
  if (spot === 'tab') return document.querySelector(`[data-tab="${tab}"]`).getBoundingClientRect();
  if (spot === 'settings') return document.querySelector('#settings-button').getBoundingClientRect();
  const column = document.querySelector('.content').getBoundingClientRect();
  const area = { left: column.left + PADDING, width: Math.min(width, column.width) - PADDING * 2 };
  if (spot === 'top') return { ...area, top: HEADER, height: height * 0.3 };
  if (spot === 'plan') {
    const { top } = document.querySelector('#plan-card').getBoundingClientRect();
    return { ...area, top, height: document.querySelector('.tab-bar').getBoundingClientRect().top - GAP - top };
  }
  return null;
}

export function openOnboarding(app, { onDone }) {
  let index = 0;
  const hole = el('div', { className: 'spotlight' });
  const content = el('div', { className: 'bubble-content' });
  const steps = el('span', { className: 'steps grow', role: 'img' });
  // Tlačítko zůstává stejné, jinak by jeden Enter potvrdil i další krok.
  const next = button('Další', advance, { kind: 'primary small' });
  const bubble = el('div', { className: 'bubble' }, content, el('div', { className: 'row' }, steps, next));
  const dialog = el('dialog', { className: 'onboarding', 'aria-label': 'Průvodce appkou' }, hole, bubble);

  function show() {
    const step = STEPS[index];
    if (step.tab) app.setTab(step.tab);
    window.scrollTo(0, 0);
    const rect = spotRect(step.spot, app.tab());
    hole.className = rect ? 'spotlight' : 'spotlight none';
    if (rect) Object.assign(hole.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    const isLast = index === STEPS.length - 1;
    bubble.className = `bubble ${step.bubble}`;
    content.replaceChildren(el('h2', { textContent: step.title }), el('p', { textContent: step.text }));
    steps.setAttribute('aria-label', `Krok ${index + 1} z ${STEPS.length}`);
    steps.replaceChildren(...STEPS.map((_, order) => el('i', { className: order === index ? 'active' : '' })));
    next.textContent = isLast ? 'Jdeme na to' : 'Další';
    const top = { top: `${HEADER}px`, settings: rect ? `${rect.top + rect.height + GAP}px` : '' }[step.bubble] ?? '';
    const bottom = step.bubble.startsWith('above') ? `${document.querySelector('.tab-bar').offsetHeight + GAP}px` : '';
    Object.assign(bubble.style, { top, bottom });
    const box = bubble.getBoundingClientRect();
    if (rect) bubble.style.setProperty('--arrow', `${rect.left + rect.width / 2 - box.left}px`);
    next.focus({ preventScroll: true });
  }
  function advance() {
    if (index === STEPS.length - 1) {
      dialog.close();
      return;
    }
    index += 1;
    show();
  }

  dialog.addEventListener('click', (event) => {
    if (!bubble.contains(event.target)) advance();
  });
  window.addEventListener('resize', show);
  dialog.addEventListener('close', () => {
    window.removeEventListener('resize', show);
    dialog.remove();
    app.setTab('training');
    onDone();
  });
  document.body.append(dialog);
  dialog.showModal();
  show();
}
