// Přesun karty podržením: karta se zvedne, ostatní se sbalí na název a dají se přeskládat i v dlouhém seznamu.
const HOLD_MS = 400;
const MOVE_TOLERANCE_PX = 10;
const TOP_EDGE_PX = 90;
const BOTTOM_EDGE_PX = 130; // i s lištou záložek
const MAX_SPEED_PX = 14;

const middle = ({ top, height }) => top + height / 2;

/** Nové pořadí karty `from`, jejíž horní okraj je na `top`. boxes = původní polohy všech karet. */
export function sortTarget(boxes, from, top) {
  const bottom = top + boxes[from].height;
  const passedUp = boxes.slice(0, from).filter((box) => top < middle(box)).length;
  const passedDown = boxes.slice(from + 1).filter((box) => bottom > middle(box)).length;
  return from - passedUp + passedDown;
}

/** O kolik pixelů za snímek posunout stránku, když prst zamířil k okraji obrazovky. startY = kde se karta zvedla. */
export function edgeSpeed(y, { startY, screenHeight }) {
  if (Math.abs(y - startY) <= MOVE_TOLERANCE_PX) return 0;
  const above = TOP_EDGE_PX - y;
  const below = y - (screenHeight - BOTTOM_EDGE_PX);
  if (above > 0 && y < startY) return -Math.ceil(MAX_SPEED_PX * Math.min(1, above / TOP_EDGE_PX));
  if (below > 0 && y > startY) return Math.ceil(MAX_SPEED_PX * Math.min(1, below / BOTTOM_EDGE_PX));
  return 0;
}

/** Posun v mezích stránky; Safari by ji jinak na okamžik přetáhlo přes okraj. */
export function scrollPage(offset) {
  const last = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  window.scrollTo(0, Math.min(last, Math.max(0, window.scrollY + offset)));
}

/** Vrátí kartu po sbalení seznamu na původní místo pod prstem. Co nejde posunutím stránky, doplní prázdným místem. */
function keepInPlace(list, card, wantedTop) {
  const missing = () => wantedTop - card.getBoundingClientRect().top;
  scrollPage(-missing());
  if (missing() < 0) {
    list.style.paddingBottom = `${-missing()}px`;
    scrollPage(-missing());
  } else if (missing() > 0) list.style.paddingTop = `${missing()}px`;
}

/** Zvedne kartu a sbalí seznam. Vrací { moveTo, stop }, stop dá konečné pořadí a polohu karty na obrazovce. */
function lift(list, card, startY) {
  const cards = [...list.children];
  const from = cards.indexOf(card);
  const pressedTop = card.getBoundingClientRect().top;
  list.classList.add('sorting');
  card.classList.add('dragging');
  keepInPlace(list, card, pressedTop);

  const origin = list.getBoundingClientRect().top;
  const boxes = cards.map((item) => {
    const { top, height } = item.getBoundingClientRect();
    return { top: top - origin, height };
  });
  const step = boxes[from].height + boxes[1].top - boxes[0].top - boxes[0].height;
  const grab = Math.min(startY - pressedTop, boxes[from].height);
  let y = startY;
  let to = from;
  let frame = null;

  function place() {
    const top = y - grab - list.getBoundingClientRect().top;
    to = sortTarget(boxes, from, top);
    cards.forEach((item, index) => {
      const shift = index > from && index <= to ? -step : index < from && index >= to ? step : 0;
      item.style.transform = `translateY(${index === from ? top - boxes[from].top : shift}px)`;
    });
  }
  function follow() {
    if (!list.isConnected) return;
    const speed = edgeSpeed(y, { startY, screenHeight: window.innerHeight });
    if (speed) scrollPage(speed);
    place();
    frame = requestAnimationFrame(follow);
  }
  follow();
  return {
    moveTo: (nextY) => { y = nextY; },
    stop() {
      cancelAnimationFrame(frame);
      place();
      list.classList.remove('sorting');
      card.classList.remove('dragging');
      [list, ...cards].forEach((item) => item.removeAttribute('style'));
      return { from, to, top: y - grab };
    },
  };
}

/** Podržení `handle` (tlačítka v něm jen s data-hold) zvedne kartu, puštění zavolá onDrop({ from, to, top }). Přerušené gesto pořadí nemění. */
export function holdToSort(list, { handle, onDrop }) {
  let press = null; // { id, x, y, timer }
  let drag = null;
  let hasDragged = false;
  let isClickBlocked = false;
  const release = () => {
    clearTimeout(press?.timer);
    press = null;
  };
  const isOurs = (event) => press?.id === event.pointerId;

  list.addEventListener('pointerdown', (event) => {
    isClickBlocked = false;
    const header = event.target.closest(handle);
    if (press || !header || !event.isPrimary || event.button !== 0 || event.target.closest('button:not([data-hold])')) return;
    const { pointerId: id, clientX: x, clientY: y } = event;
    press = { id, x, y, timer: setTimeout(() => {
      if (!list.isConnected) return;
      document.activeElement?.blur();
      header.setPointerCapture(id);
      drag = lift(list, header.parentElement, y);
    }, HOLD_MS) };
  });
  list.addEventListener('pointermove', (event) => {
    if (!isOurs(event)) return;
    if (drag) drag.moveTo(event.clientY);
    else if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE_PX) release();
  });
  const end = (event) => {
    if (!isOurs(event)) return;
    release();
    if (!drag) return;
    const result = drag.stop();
    drag = null;
    hasDragged = true;
    isClickBlocked = true;
    onDrop(event.type === 'pointerup' ? result : { ...result, to: result.from });
  };
  list.addEventListener('pointerup', end);
  list.addEventListener('pointercancel', end);
  // Puštění přesunuté karty není klepnutí na její název.
  list.addEventListener('click', (event) => {
    if (isClickBlocked) event.stopPropagation();
    isClickBlocked = false;
  }, true);
  // Zvednutá karta drží stránku na místě. Bez zvednutí se posouvá normálně.
  list.addEventListener('touchmove', (event) => { if (drag) event.preventDefault(); }, { passive: false });
  // Šikmé tažení karty nesmí přepnout záložku.
  list.addEventListener('touchend', (event) => {
    if (hasDragged) event.stopPropagation();
    hasDragged = false;
  });
  list.addEventListener('contextmenu', (event) => { if (press) event.preventDefault(); });
}
