// Nahrazení dat a spojení s Google tabulkou: vždy s dotazem a místní zálohou.
import { EMPTY_SYNC, parseState } from './core/state.js';
import { adoptFile, adoptRemote, callBackend, pullState } from './core/sync.js';
import { setDevice } from './domain/people.js';
import { formatDateTime } from './ui/format.js';
import * as sheet from './ui/sheet.js';

const hasRecords = (state) => Boolean(state.sessions.length || state.bodyStats.length || state.readiness.length || state.dayOverrides.length);
/** Průvodce už uživatel viděl, i když to ve stažených datech není. */
const keepOnboarding = (next, current) => (
  { ...next, settings: { ...next.settings, hasSeenOnboarding: next.settings.hasSeenOnboarding || current.settings.hasSeenOnboarding } });

export function createDataActions({ store, storage, autosave, workout, dialogs = sheet }) {
  const { ask, toast } = dialogs;
  const connection = () => store.get().settings.sync;

  async function replaceState(next) {
    if (workout.get()) throw new Error('Nejdřív ulož nebo zruš rozdělaný trénink.');
    if (hasRecords(store.get())) await storage.backup(store.get());
    store.replace(keepOnboarding(next, store.get()));
    await autosave.flush();
  }

  return {
    backup: () => storage.backup(store.get()),
    replaceState, hasRecords,

    /**
     * Připojí tabulku. Zdejší záznamy se k ní přidají, nic se nemaže. Majitel z odkazu se zapíše hned:
     * kdyby první synchronizace selhala, psaly by se tréninky prvnímu člověku.
     */
    async connect(engine, { url, token, personId }) {
      const remote = await pullState({ url, token });
      if (remote && workout.get()) throw new Error('Nejdřív ulož nebo zruš rozdělaný trénink.');
      const question = remote && `V tabulce jsou data z ${formatDateTime(remote.meta.updatedAt)}. Zdejší záznamy se k nim přidají, nic se nesmaže.`;
      if (remote && hasRecords(store.get()) && !(await ask(question, 'Připojit'))) return false;
      const owned = personId ? setDevice(store.get(), personId) : store.get();
      store.replace({ ...owned, settings: { ...owned.settings, sync: { ...EMPTY_SYNC, enabled: true, url, token } } });
      await engine.reset();
      const isDone = await engine.run({ isForced: true });
      if (isDone) toast('Připojeno k tabulce.');
      return isDone;
    },

    /** Ikona na ploše předává odkaz při každém spuštění, `isLinkIgnored` brání tomu, aby se appka sama zase připojila. */
    disconnect: () => store.replace({ ...store.get(), settings: { ...store.get().settings, sync: { ...EMPTY_SYNC, isLinkIgnored: true } } }),
    ping: () => callBackend(connection(), { action: 'ping' }),

    async restore(engine) {
      const remote = await pullState(connection());
      if (!remote) throw new Error('Tabulka je prázdná.');
      if (!(await ask(`Nahradit data v prohlížeči daty z tabulky (${formatDateTime(remote.meta.updatedAt)})? Předtím se uloží záloha.`, 'Obnovit', { isDanger: true }))) return;
      await replaceState(adoptRemote(remote, store.get(), connection()));
      await engine.reset(remote);
      toast('Obnoveno z tabulky.');
    },

    async importFile(file, engine) {
      const next = adoptFile(parseState(await file.text()), store.get());
      const shared = connection().enabled ? ' Připojená tabulka zůstane celá: ze souboru se do ní jen doplní, co v ní chybí.' : '';
      if (hasRecords(store.get()) && !(await ask(`Nahradit data v prohlížeči souborem ${file.name}? Předtím se uloží záloha.${shared}`, 'Nahradit', { isDanger: true }))) return;
      await replaceState(next);
      await engine.reset();
      engine.run();
      toast('Data jsou načtená ze souboru.');
    },
  };
}
