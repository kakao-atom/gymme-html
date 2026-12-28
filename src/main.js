import { openDb } from './core/idb.js';
import { createEmptyState, parseState } from './core/state.js';
import { createAutosave, createStorage } from './core/storage.js';
import { createStore } from './core/store.js';
import { adoptFile, adoptRemote, isNewer, pullState } from './core/sync.js';
import { createDataView } from './views/data-view.js';

const storage = createStorage({ db: openDb(), local: window.localStorage });
const loaded = await storage.load(document.getElementById('gymme-data').textContent);
const store = createStore(loaded.state ?? createEmptyState());
const view = createDataView(document.getElementById('root'), { onConnect: guard(connect), onFile: guard(importFile) });
const autosave = createAutosave({ store, storage, onStatus: reportSave });

const hasData = () => store.get().meta.updatedAt !== null;
const formatTime = (iso) => new Date(iso).toLocaleString('cs-CZ', { dateStyle: 'medium', timeStyle: 'short' });

// Chyba z kterékoli akce se ukáže na stránce.
function guard(action) {
  return async (...args) => {
    try {
      await action(...args);
    } catch (error) {
      console.error(error);
      view.showMessage(error.message, true);
    }
  };
}

function reportSave({ db, mirror }) {
  if (!db && !mirror) view.showMessage('Data se nepodařilo uložit. Nezavírej stránku.', true);
}

async function replaceState(next, message) {
  if (hasData()) await storage.backup(store.get());
  store.replace(next);
  view.showConnection(next.settings.sync);
  await autosave.flush();
  view.showMessage(message);
}

async function connect({ url, token }) {
  view.showMessage('Načítám z tabulky…');
  const remote = await pullState({ url, token });
  if (!remote) return view.showMessage('Spojení funguje, ale tabulka je prázdná.');
  const next = adoptRemote(remote, { url, token });
  const question = `V tabulce jsou data z ${formatTime(remote.meta.updatedAt)}, tady z ${formatTime(store.get().meta.updatedAt)}. Nahradit data v prohlížeči?`;
  if (hasData() && !(await view.ask(question, 'Nahradit'))) return view.showMessage('Data zůstala beze změny.');
  return replaceState(next, 'Načteno z tabulky.');
}

async function importFile(file) {
  const next = adoptFile(parseState(await file.text()), store.get());
  const question = `Nahradit data v prohlížeči souborem ${file.name}?`;
  if (hasData() && !(await view.ask(question, 'Nahradit'))) return view.showMessage('Data zůstala beze změny.');
  return replaceState(next, 'Načteno ze souboru.');
}

async function checkRemote() {
  const { enabled, url, token } = store.get().settings.sync;
  if (!enabled) return;
  const remote = await pullState({ url, token });
  if (!remote || !isNewer(remote, store.get())) return;
  const question = `V tabulce jsou novější data (${formatTime(remote.meta.updatedAt)}). Načíst?`;
  if (await view.ask(question, 'Načíst')) await replaceState(adoptRemote(remote, { url, token }), 'Načteno z tabulky.');
}

store.subscribe(view.showState);
view.showState(store.get());
view.showConnection(store.get().settings.sync);
if (loaded.problems.length) view.showMessage(`Část uložených dat nešla načíst (${loaded.problems.join(', ')}).`, true);

window.addEventListener('pagehide', () => autosave.flush());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') autosave.flush();
});
navigator.storage?.persist?.().catch((error) => console.warn('Trvalé úložiště se nepovolilo', error));
guard(checkRemote)();
