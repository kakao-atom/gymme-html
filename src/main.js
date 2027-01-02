import { createApp } from './app.js';
import { createDataActions } from './data-actions.js';
import { dayOf } from './core/dates.js';
import { openDb } from './core/idb.js';
import { parseState } from './core/state.js';
import { createAutosave, createStorage, MIRROR_KEY } from './core/storage.js';
import { runPlace } from './core/run-place.js';
import { openSetupLink, readSetupLink } from './core/setup-link.js';
import { createStore } from './core/store.js';
import { createSyncEngine } from './core/sync-engine.js';
import { isNewer } from './core/sync.js';
import { needsOwner, personName } from './domain/people.js';
import { applyPlanUpdates, canUpdatePlan } from './domain/plan-updates.js';
import { createSeedState } from './seed/seed-state.js';
import { jumpOnEnter } from './ui/keyboard.js';
import { keepSoundReady } from './ui/rest-alarm.js';
import { toast } from './ui/sheet.js';
import { createChartsView } from './views/grafy/charts-view.js';
import { createHistoryView } from './views/historie/history-view.js';
import { createCalendarView } from './views/kalendar/calendar-view.js';
import { openDeviceOwner } from './views/nastaveni/people-section.js';
import { openSettings, refreshSyncSection } from './views/nastaveni/settings-sheet.js';
import { openOnboarding } from './views/onboarding/onboarding.js';
import { openLinkPanel } from './views/install-guide.js';
import { createTrainingView } from './views/trenink/training-view.js';
import { createWorkout } from './views/trenink/workout.js';

const root = document.getElementById('root');
const db = openDb();
const storage = createStorage({ db, local: window.localStorage });
const loaded = await storage.load(document.getElementById('gymme-data').textContent);
const store = createStore(loaded.state ?? createSeedState());
const autosave = createAutosave({ store, storage, onStatus: ({ db: isInDb, mirror }) => {
  if (!isInDb && !mirror) toast('Data se nepodařilo uložit. Nezavírej stránku.', true);
} });
const now = () => new Date();
const workout = createWorkout({ store, local: window.localStorage, now, today: () => dayOf(now()) });
const actions = createDataActions({ store, storage, autosave, workout });
const engine = createSyncEngine({ store, db, persist: autosave.flush, backup: actions.backup });

let isPersistent = false;
const data = {
  ...actions, engine,
  async connect(connection) {
    const isDone = await actions.connect(engine, connection);
    if (!isDone) return isDone;
    const { personId } = connection;
    if (needsOwner(store.get(), personId)) openDeviceOwner(app);
    else if (personId) toast(`Připojeno. Telefon patří: ${personName(store.get(), personId)}.`);
    return isDone;
  },
  importFile: (file) => actions.importFile(file, engine),
  restore: () => actions.restore(engine),
  storageText: () => (isPersistent ? 'Uloženo v prohlížeči, úložiště je trvalé.' : 'Uloženo v prohlížeči. Prohlížeč může data při nedostatku místa smazat, měj zapnutou tabulku nebo občas ulož export.'),
  startOnboarding,
};
const app = createApp({
  root, store, workout, now, openSettings: (current) => openSettings(current, data),
  views: { training: createTrainingView, charts: createChartsView, calendar: createCalendarView, history: createHistoryView } });

function startOnboarding() {
  openOnboarding(app, { onDone: () => {
    if (!store.get().settings.hasSeenOnboarding) app.updateSettings({ hasSeenOnboarding: true });
  } });
}

/** Druhá otevřená záložka prohlížeče uložila novější data. */
function adoptOtherTab({ key, newValue }) {
  if (key !== MIRROR_KEY || !newValue) return;
  try {
    const other = parseState(newValue);
    if (isNewer(other, store.get())) store.replace(other);
  } catch (error) {
    console.warn('Data z jiné záložky nešla načíst', error);
  }
}

/** Změny plánu z nové verze appky. Až po synchronizaci, aby se na sdílený plán použily jen jednou. */
async function updatePlan(isSynced) {
  const canUpdate = () => isSynced && !workout.get() && canUpdatePlan(store.get());
  if (!canUpdate()) return;
  try {
    await actions.backup();
    if (!canUpdate()) return; // během zálohy začal trénink nebo změnu udělal souběžný pokus
    const { state, titles } = applyPlanUpdates(store.get());
    store.update(() => state);
    toast(`Plán je upravený: ${titles.join(', ')}.`);
    await engine.run({ isForced: true });
  } catch (error) {
    console.error('Změna plánu se nepovedla', error);
    toast('Změnu plánu se nepodařilo provést, plán zůstal beze změny.', true);
  }
}

app.render();
jumpOnEnter(root);
keepSoundReady(() => Boolean(workout.get()));
engine.subscribe(() => refreshSyncSection(app, data));
if (loaded.problems.length) toast(`Část uložených dat nešla načíst (${loaded.problems.join(', ')}).`, true);

window.addEventListener('storage', adoptOtherTab);
window.addEventListener('online', () => engine.resume().then(updatePlan));
window.addEventListener('pagehide', () => autosave.flush());
let shownDay = app.today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    autosave.flush();
    engine.flushOnHide();
    return;
  }
  engine.resume().then(updatePlan);
  if (shownDay !== app.today()) {
    shownDay = app.today();
    app.render();
  }
});

const clearLink = () => window.history.replaceState(null, '', window.location.pathname + window.location.search);
let linkPanel = null;
const ownerText = (personId) => (personId && !needsOwner(store.get(), personId) ? `Připojeno. Telefon patří: ${personName(store.get(), personId)}.` : 'Připojeno.');
/** Připojí appku podle odkazu a ukazuje průběh. Neúspěšné první stažení je chyba, lidé z tabulky by chyběli. */
function openLink(connection, options) {
  linkPanel?.close();
  const isConnected = store.get().settings.sync.enabled;
  linkPanel = openLinkPanel({ ...options, connect: async () => {
    if (isConnected) return 'Tady v Safari už je Gymme připojené.';
    if (await data.connect(connection)) return ownerText(connection.personId);
    if (store.get().settings.sync.enabled) throw new Error(engine.status().text);
    return null;
  } });
  return linkPanel.promise;
}

/** Otevření soukromého odkazu: tabulka se připojí sama. Na iPhonu odkaz zůstává v adrese, aby se uložil do ikony. */
const connectFromLink = () => openSetupLink({
  hash: window.location.hash, sync: store.get().settings.sync, place: runPlace(window),
  connect: async (connection) => {
    if (!(await openLink(connection))) throw new Error('Připojení se nedokončilo.');
  }, notify: (text) => toast(text, true), clear: clearLink,
  guide: (connection) => openLink(connection, { hasSteps: true, onContinue: clearLink }) });
window.addEventListener('hashchange', connectFromLink);

if (readSetupLink(window.location.hash)) app.updateSettings({ hasSeenOnboarding: true });
else if (!store.get().settings.hasSeenOnboarding) startOnboarding();
engine.start().then(async (isSynced) => {
  await updatePlan(isSynced);
  await connectFromLink();
});
navigator.storage?.persist?.().then((isGranted) => { isPersistent = isGranted; }).catch((error) => console.warn('Trvalé úložiště se nepovolilo', error));
