const MIN_SWIPE_PX = 60;
const MAX_SLOPE = 0.6;
const IGNORED = 'input, select, textarea, dialog, [data-no-swipe]';

/** -1 = předchozí záložka, 1 = další, 0 = nebylo to vodorovné přejetí */
export function swipeDirection(dx, dy) {
  if (Math.abs(dx) < MIN_SWIPE_PX || Math.abs(dy) > Math.abs(dx) * MAX_SLOPE) return 0;
  return dx < 0 ? 1 : -1;
}

export function onSwipe(node, handler) {
  let start = null;
  node.addEventListener('touchstart', (event) => {
    const [touch] = event.touches;
    start = event.touches.length === 1 && !event.target.closest(IGNORED) ? { x: touch.clientX, y: touch.clientY } : null;
  }, { passive: true });
  node.addEventListener('touchend', (event) => {
    if (!start) return;
    const [touch] = event.changedTouches;
    const direction = swipeDirection(touch.clientX - start.x, touch.clientY - start.y);
    start = null;
    if (direction) handler(direction);
  }, { passive: true });
}

const HOLD_MOVE_TOLERANCE_PX = 10;

/** Podržení prstu; pohyb (posouvání stránky) ho zruší. */
export function onLongPress(node, milliseconds, handler) {
  let timer = null;
  let start = null;
  const cancel = () => clearTimeout(timer);
  node.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button')) return;
    start = { x: event.clientX, y: event.clientY };
    timer = setTimeout(handler, milliseconds);
  });
  node.addEventListener('pointermove', (event) => {
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > HOLD_MOVE_TOLERANCE_PX) cancel();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => node.addEventListener(type, cancel));
}

/** Pořadí, na které se má přesunout řádek přetažený o `offset` pixelů. */
export const dropIndex = (from, offset, rowHeight, count) => (
  Math.min(count - 1, Math.max(0, from + Math.round(offset / rowHeight))));

/** Přetahování řádků seznamu za úchyt `[data-drag]`. */
export function makeSortable(list, onMove) {
  list.addEventListener('pointerdown', (event) => {
    const handle = event.target.closest('[data-drag]');
    if (!handle) return;
    event.preventDefault();
    const rows = [...list.children];
    const row = rows.find((item) => item.contains(handle));
    const from = rows.indexOf(row);
    const height = row.getBoundingClientRect().height;
    const startY = event.clientY;
    handle.setPointerCapture(event.pointerId);
    row.classList.add('dragging');
    const move = ({ clientY }) => {
      const to = dropIndex(from, clientY - startY, height, rows.length);
      row.style.transform = `translateY(${clientY - startY}px)`;
      rows.forEach((item, index) => {
        if (item === row) return;
        const shift = index > from && index <= to ? -height : index < from && index >= to ? height : 0;
        item.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    const stop = (end) => {
      handle.removeEventListener('pointermove', move);
      row.classList.remove('dragging');
      rows.forEach((item) => { item.style.transform = ''; });
      const to = dropIndex(from, end.clientY - startY, height, rows.length);
      if (end.type === 'pointerup' && to !== from) onMove(from, to);
    };
    handle.addEventListener('pointermove', move);
    ['pointerup', 'pointercancel'].forEach((type) => handle.addEventListener(type, stop, { once: true }));
  });
}
