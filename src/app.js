// Zdroj: Gymme/Views/ContentView.swift
// Kostra appky: čtyři záložky, ozubené kolo a spodní lišta. Obrazovky dostanou `app` a vrací prvky k zobrazení.
import { dayOf } from './core/dates.js';
import { changeAs, deviceOf, personView, viewedPersonId } from './domain/people.js';
import { createResolver } from './domain/plan.js';
import { el, replaceContent } from './ui/dom.js';
import { onSwipe } from './ui/gestures.js';
import { icon } from './ui/icons.js';
import { refreshSheets } from './ui/sheet.js';
import { iconButton } from './ui/components.js';

export const TABS = [
  { key: 'training', label: 'Trénink', icon: 'dumbbell' }, { key: 'charts', label: 'Grafy', icon: 'chart' },
  { key: 'calendar', label: 'Kalendář', icon: 'calendar' }, { key: 'history', label: 'Historie', icon: 'list' },
];

function applyTheme(colorScheme) {
  const isLight = colorScheme === 'light' || (colorScheme === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = isLight ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]').content = isLight ? '#f4f4f1' : '#111111';
}

export function createApp({ root, store, workout, views, openSettings, now = () => new Date() }) {
  let tab = TABS[0].key;
  let cached = {};
  let viewed = {};
  let chosenPerson = null; // přepnutí na někoho jiného platí do zavření appky
  const content = el('main', { className: 'content' });
  const footer = el('div', { className: 'footer' });
  const tabBar = el('nav', { className: 'tab-bar', 'aria-label': 'Záložky' });

  const app = {
    store, workout, now,
    /** Přepínač Výkony / Tělo společný pro Grafy a Historii. */
    panel: 'lifts',
    state: store.get,
    today: () => dayOf(now()),
    tab: () => tab,
    resolver() {
      const { program, dayOverrides } = store.get();
      if (cached.program !== program || cached.dayOverrides !== dayOverrides) {
        cached = { program, dayOverrides, resolver: createResolver({ program, dayOverrides }) };
      }
      return cached.resolver;
    },
    /** Čí data obrazovky ukazují. */
    person: () => viewedPersonId(store.get(), chosenPerson),
    setPerson(personId) {
      chosenPerson = personId;
      const { settings } = store.get();
      // společné zařízení si vybraného pamatuje; není to změna dat, takže se nikam neodesílá
      if (deviceOf(store.get()).isShared) store.replace({ ...store.get(), settings: { ...settings, device: { ...settings.device, viewId: personId } } });
      else app.render();
    },
    /** Stav z pohledu zobrazeného člověka. */
    personal() {
      const [state, personId] = [store.get(), app.person()];
      if (viewed.state !== state || viewed.personId !== personId) viewed = { state, personId, view: personView(state, personId) };
      return viewed.view;
    },
    updatePersonal: (change) => store.update((state) => changeAs(state, app.person(), change)),
    setTab(next) {
      if (next === tab) return;
      tab = next;
      app.render();
      window.scrollTo(0, 0);
    },
    setPanel(next) {
      app.panel = next;
      app.render();
    },
    updateSettings: (patch) => store.update((state) => ({ ...state, settings: { ...state.settings, ...patch } })),
    render() {
      const view = instances[tab];
      applyTheme(store.get().settings.colorScheme);
      replaceContent(content, view.render());
      replaceContent(footer, view.footer?.() ?? []);
      tabBar.replaceChildren(...TABS.map((item) => el('button', {
        type: 'button', 'aria-current': item.key === tab ? 'page' : null, 'data-tab': item.key, onclick: () => app.setTab(item.key) },
      icon(item.icon, 22), el('span', { textContent: item.label }))));
      refreshSheets();
    },
  };
  const instances = Object.fromEntries(TABS.map(({ key }) => [key, views[key](app)]));

  root.replaceChildren(
    iconButton('gear', 'Nastavení', () => openSettings(app), { className: 'settings-button', size: 22, id: 'settings-button' }),
    content, el('div', { className: 'bottom' }, footer, tabBar));
  onSwipe(content, (direction) => {
    const next = TABS[TABS.findIndex((item) => item.key === tab) + direction];
    if (next) app.setTab(next.key);
  });
  // Jedna akce umí změnit stav víckrát, překreslí se jen jednou.
  let isScheduled = false;
  const schedule = () => {
    if (isScheduled) return;
    isScheduled = true;
    queueMicrotask(() => {
      isScheduled = false;
      app.render();
    });
  };
  store.subscribe((_, { isSilent }) => { if (!isSilent) schedule(); });
  workout.subscribe(schedule);
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', app.render);
  trackKeyboard();
  return app;
}

const KEYBOARD_MIN_PX = 120;
/** Při otevřené klávesnici se lišta záložek schová a tlačítko Uložit sedí nad klávesnicí. */
function trackKeyboard() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const update = () => {
    const height = window.innerHeight - viewport.height - viewport.offsetTop;
    const isOpen = window.innerHeight - viewport.height > KEYBOARD_MIN_PX;
    document.documentElement.classList.toggle('has-keyboard', isOpen);
    document.documentElement.style.setProperty('--keyboard', `${isOpen ? Math.max(0, height) : 0}px`);
  };
  ['resize', 'scroll'].forEach((type) => viewport.addEventListener(type, update));
}
