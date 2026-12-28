// Zdroj: Gymme/Design/Components.swift (GymmeHeader, MuscleBadge)
import { el } from './dom.js';
import { icon, muscleColor } from './icons.js';

export const card = (props, ...children) => el('section', { ...props, className: `card ${props.className ?? ''}`.trim() }, ...children);

/** Hlavička záložky: ikona vlevo, název appky a záložky. */
export const tabHeader = (name, iconName) => el('header', { className: 'tab-header' },
  icon(iconName, 22), el('div', {}, el('p', { className: 'brand', textContent: 'Gymme' }), el('h1', { textContent: name })));

export function button(label, onclick, { kind = 'primary', iconName, ...props } = {}) {
  return el('button', { type: 'button', ...props, className: `button ${kind} ${props.className ?? ''}`.trim(), onclick },
    iconName ? icon(iconName, 18) : null, label);
}
export const iconButton = (iconName, label, onclick, { className = '', size = 18, ...props } = {}) => (
  el('button', { type: 'button', 'aria-label': label, title: label, ...props, className: `icon-button ${className}`.trim(), onclick }, icon(iconName, size)));

export const chip = (label, isSelected, onclick, { color = 'var(--gymme-green)', ...props } = {}) => el('button', {
  type: 'button', className: 'chip', 'aria-pressed': String(isSelected), style: { '--chip': color }, onclick, ...props }, label);
export const addChip = (onclick, label = 'Přidat') => el('button', { type: 'button', className: 'chip add', onclick }, icon('plus', 14), label);

export const badge = (label, color) => el('span', { className: 'badge', textContent: label, style: { '--badge': color } });
export const muscleBadge = (muscle) => (muscle ? badge(muscle, muscleColor(muscle)) : null);

/** options: [[hodnota, popis], …] */
export function segmented(label, options, value, onChange) {
  return el('div', { className: 'segmented', role: 'group', 'aria-label': label },
    options.map(([key, text]) => el('button', {
      type: 'button', 'aria-pressed': String(key === value), textContent: text, 'data-key': `segment-${label}-${key}`, onclick: () => onChange(key) })));
}

export const field = (label, control, hint) => el('label', { className: 'field' },
  el('span', { textContent: label }), control, hint ? el('small', { textContent: hint }) : null);

/** Textové pole; každý stisk jde do `onInput`, takže překreslení nic neztratí. */
export const textInput = (key, value, onInput, props = {}) => el('input', {
  type: 'text', autocomplete: 'off', 'data-key': key, ...props, value: value ?? '', oninput: (event) => onInput(event.target.value) });
export const numberInput = (key, value, onInput, props = {}) => textInput(key, value, onInput, { inputMode: 'decimal', ...props });
export const textArea = (key, value, onInput, props = {}) => el('textarea', {
  rows: 3, 'data-key': key, ...props, value: value ?? '', oninput: (event) => onInput(event.target.value) });

export function select(key, options, value, onChange, props = {}) {
  return el('select', { 'data-key': key, ...props, onchange: (event) => onChange(options[event.target.selectedIndex][0]) },
    options.map(([option, text]) => el('option', { textContent: text, selected: option === value })));
}

export const toggle = (key, label, isOn, onChange) => el('label', { className: 'toggle' }, el('span', { textContent: label }),
  el('input', { type: 'checkbox', role: 'switch', 'data-key': key, checked: isOn, onchange: (event) => onChange(event.target.checked) }));

export const muted = (text, props = {}) => el('p', { ...props, className: `muted ${props.className ?? ''}`.trim(), textContent: text });
export const row = (...children) => el('div', { className: 'row' }, ...children);
export const spacer = () => el('span', { className: 'spacer' });
export const emptyState = (iconName, title, text) => el('div', { className: 'empty' }, icon(iconName, 40), el('h2', { textContent: title }), text ? muted(text) : null);
