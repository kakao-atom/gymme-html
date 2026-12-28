const SVG_NS = 'http://www.w3.org/2000/svg';
const isShown = (child) => child !== null && child !== undefined && child !== false;

function setProp(node, key, value) {
  if (value === undefined || value === null) return;
  if (key === 'style') Object.entries(value).forEach(([name, text]) => node.style.setProperty(name, text));
  else if (key.includes('-') || key === 'role') node.setAttribute(key, value);
  else node[key] = value;
}

/** Vytvoří element. Text se vkládá vždy jako text, nikdy jako HTML. Hodnoty null a false se vynechají. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => setProp(node, key, value));
  node.append(...children.flat(Infinity).filter(isShown));
  return node;
}

export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).filter(([, value]) => isShown(value)).forEach(([key, value]) => node.setAttribute(key, value));
  node.append(...children.flat(Infinity).filter(isShown));
  return node;
}

const isTextInput = (node) => node instanceof HTMLTextAreaElement || (node instanceof HTMLInputElement && node.selectionStart !== null);

/** Vymění obsah a vrátí kurzor do stejného pole (podle data-key). */
export function replaceContent(container, nodes) {
  const active = document.activeElement;
  const key = container.contains(active) ? active.dataset.key : null;
  const selection = key && isTextInput(active) ? [active.selectionStart, active.selectionEnd] : null;
  container.replaceChildren(...[nodes].flat(Infinity).filter(isShown));
  if (!key) return;
  const target = container.querySelector(`[data-key="${CSS.escape(key)}"]`);
  target?.focus({ preventScroll: true });
  if (target && selection && isTextInput(target)) target.setSelectionRange(...selection);
}
