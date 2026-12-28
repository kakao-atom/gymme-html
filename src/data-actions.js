// Nahrazení dat a spojení s Google tabulkou: vždy s dotazem a místní zálohou.
import { EMPTY_SYNC, parseState } from './core/state.js';
import { adoptFile, adoptRemote, callBackend, pullState } from './core/sync.js';
import { formatDateTime } from './ui/format.js';
import { ask, toast } from './ui/sheet.js';

const hasRecords = (state) => Boolean(state.sessions.length || state.bodyStats.length || state.readiness.length || state.dayOverrides.length);
/** Průvodce už uživatel viděl, i když to ve stažených datech není. */
const keepOnboarding = (next, current) => (
  { ...next, settings: { ...next.settings, hasSeenOnboarding: next.settings.hasSeenOnboarding || current.settings.hasSeenOnboarding } });

export function createDataActions({ store, storage, autosave, workout }) {
  const connection = () => store.get().settings.sync;

  async function replaceState(next) {
    if (workout.get()) throw new Error('Nejdřív ulož nebo zruš rozdělaný trénink.');
    if (hasRecords(store.get())) await storage.backup(store.get());
    store.replace(keepOnboarding(next, store.get()));
    await autosave.flush();
  }
  const adopt = (remote, { url, token }) => replaceState(adoptRemote(remote, { url, token }));

  return {
    backup: () => storage.backup(store.get()),
    replaceState, hasRecords,

    /** Novější data z jiného zařízení. true = převzatá. */
    async onRemote(remote) {
      const question = `V tabulce jsou novější data (${formatDateTime(remote.meta.updatedAt)}). Načíst?`;
      if (hasRecords(store.get()) && !(await ask(question, 'Načíst'))) return false;
      await adopt(remote, connection());
      toast('Načteno z tabulky.');
      return true;
    },

    async connect(engine, { url, token }) {
      const remote = await pullState({ url, token });
      const enable = () => store.replace({ ...store.get(), settings: { ...store.get().settings, sync: { ...EMPTY_SYNC, enabled: true, url, token } } });
      if (!remote) {
        enable();
        await engine.reset(null);
        return engine.rebuild();
      }
      const isLoading = !hasRecords(store.get())
        || await ask(`V tabulce jsou data z ${formatDateTime(remote.meta.updatedAt)}. Nahradit jimi data v prohlížeči?`, 'Načíst z tabulky', { cancelLabel: 'Nechat zdejší data' });
      if (isLoading) {
        await engine.reset(remote);
        await adopt(remote, { url, token });
        toast('Připojeno a načteno z tabulky.');
        return true;
      }
      if (!(await ask('Přepsat tabulku daty z tohoto prohlížeče? Dosavadní obsah tabulky se ztratí.', 'Přepsat tabulku', { isDanger: true }))) return false;
      enable();
      await engine.reset(null);
      return engine.rebuild();
    },

    disconnect: () => store.replace({ ...store.get(), settings: { ...store.get().settings, sync: EMPTY_SYNC } }),
    ping: () => callBackend(connection(), { action: 'ping' }),

    async restore(engine) {
      const remote = await pullState(connection());
      if (!remote) throw new Error('Tabulka je prázdná.');
      if (!(await ask(`Nahradit data v prohlížeči daty z tabulky (${formatDateTime(remote.meta.updatedAt)})? Předtím se uloží záloha.`, 'Obnovit', { isDanger: true }))) return;
      await adopt(remote, connection());
      await engine.reset(remote);
      toast('Obnoveno z tabulky.');
    },

    async importFile(file) {
      const next = adoptFile(parseState(await file.text()), store.get());
      if (hasRecords(store.get()) && !(await ask(`Nahradit data v prohlížeči souborem ${file.name}? Předtím se uloží záloha.`, 'Nahradit', { isDanger: true }))) return;
      await replaceState(next);
      toast('Data jsou načtená ze souboru.');
    },
  };
}
