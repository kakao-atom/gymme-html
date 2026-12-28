// Průběžná synchronizace s Google tabulkou. Prohlížeč je hlavní, tabulka je čitelná kopie a záloha.
import { flatten } from './flatten.js';
import { callBackend, isNewer, pullState, stripSecrets } from './sync.js';
import { applyOps, buildIndex, chunk, diffRows, limitBytes } from './sync-index.js';

const ROWS_DELAY_MS = 5000;
const STATE_INTERVAL_MS = 10 * 60_000;
const RECHECK_MS = 5 * 60_000;
const MAX_OPS = 200;
const MAX_KEEPALIVE_BYTES = 60_000; // prohlížeč dovolí 64 kB i s obálkou
const RECORD_KEY = 'sync';
// remoteAt = verze celého stavu, kterou tabulka má; attemptAt = verze, u které nepřišla odpověď
const EMPTY_RECORD = { index: {}, remoteAt: null, attemptAt: null, statePushedAt: null, syncedAt: null };

const finishedCount = (state) => state.sessions.filter((session) => session.finishedAt).length;
const rowsOnly = (ops) => ops.map(({ table, row }) => ({ table, row }));

/** onRemote(stav) se zeptá na data z jiného zařízení a vrátí true, když je převzal do `store`. */
export function createSyncEngine({
  store, db, onRemote, fetch = globalThis.fetch.bind(globalThis), now = () => new Date(), delay = setTimeout, cancel = clearTimeout }) {
  let record = EMPTY_RECORD;
  let running = null;
  let timer = null;
  let error = '';
  let isChecked = false;
  let checkedAt = 0;
  let isPaused = false;
  let isStateUrgent = false;
  let finished = finishedCount(store.get());
  let listeners = [];

  const sync = () => store.get().settings.sync;
  const connection = () => ({ url: sync().url, token: sync().token, fetch });
  const notify = () => listeners.forEach((listener) => listener());
  const pendingOps = () => diffRows(flatten(store.get()), record.index, now().toISOString());
  const isStateDirty = () => store.get().meta.updatedAt !== null && store.get().meta.updatedAt !== record.remoteAt;
  const stateWaitMs = () => (record.statePushedAt === null ? 0 : Math.max(0, record.statePushedAt + STATE_INTERVAL_MS - now().getTime()));

  async function saveRecord(next) {
    record = next;
    await db.put('state', RECORD_KEY, next).catch((failure) => console.error('Stav synchronizace se neuložil', failure));
  }
  const adopt = (remote) => saveRecord(remote
    ? { ...EMPTY_RECORD, index: buildIndex(flatten(remote)), remoteAt: remote.meta.updatedAt, syncedAt: now().toISOString() } : EMPTY_RECORD);

  function schedule(ms) {
    cancel(timer);
    timer = delay(() => run(), ms);
  }

  /** Dřív než se cokoli odešle: nezměnil mezitím tabulku někdo jiný? */
  async function check() {
    const remote = await pullState(connection());
    const isKnown = !remote || (record.remoteAt === null ? !isNewer(remote, store.get()) : [record.remoteAt, record.attemptAt].includes(remote.meta.updatedAt));
    if (!isKnown) {
      if (await onRemote(remote)) await adopt(remote);
      else isPaused = true;
    } else if (remote && record.remoteAt === null) {
      await adopt(remote); // první spojení nebo ztracený záznam: v listech je to, co ve stavu tabulky
    } else if (remote) {
      await saveRecord({ ...record, remoteAt: remote.meta.updatedAt });
    }
    isChecked = true;
    checkedAt = now().getTime();
  }

  async function push(isForced) {
    if (isForced) {
      isPaused = false;
      isChecked = true;
    }
    if (!isChecked) await check();
    if (isPaused) return;
    const state = store.get();
    const ops = pendingOps();
    const isSendingState = isStateDirty() && (isForced || isStateUrgent || stateWaitMs() === 0);
    const batches = ops.length || !isSendingState ? chunk(ops, MAX_OPS) : [[]];
    for (const [order, batch] of batches.entries()) {
      const hasState = isSendingState && order === batches.length - 1;
      const { updatedAt } = state.meta;
      if (hasState) await saveRecord({ ...record, attemptAt: updatedAt });
      await callBackend(connection(), { action: 'push', ops: rowsOnly(batch), ...(hasState ? { state: stripSecrets(state) } : {}) });
      await saveRecord({
        ...record, index: applyOps(record.index, batch), syncedAt: now().toISOString(),
        ...(hasState ? { remoteAt: updatedAt, statePushedAt: now().getTime() } : {}) });
      if (hasState) isStateUrgent = false;
      notify();
    }
  }

  /** Spustí akci, když neběží jiná. Chybu ukáže ve stavu, změny zůstanou připravené. */
  async function perform(action) {
    while (running) await running;
    if (!sync().enabled) return false;
    cancel(timer);
    error = '';
    running = action().then(() => true, (failure) => {
      console.warn('Synchronizace se nepovedla', failure);
      error = failure.message;
      return false;
    });
    notify();
    const isDone = await running;
    running = null;
    notify();
    if (isDone && !isPaused) {
      if (pendingOps().length) schedule(ROWS_DELAY_MS);
      else if (isStateDirty()) schedule(stateWaitMs());
    }
    return isDone;
  }
  const run = ({ isForced = false } = {}) => perform(() => push(isForced));

  store.subscribe((state) => {
    const count = finishedCount(state);
    if (count > finished) isStateUrgent = true;
    finished = count;
    if (sync().enabled && !running && !isPaused && (isStateDirty() || pendingOps().length)) schedule(ROWS_DELAY_MS);
    notify();
  });

  return {
    run,
    async start() {
      record = { ...EMPTY_RECORD, ...(await db.get('state', RECORD_KEY).catch(() => null)) };
      return run();
    },
    /** Návrat do appky: po delší době se znovu podívá, jestli tabulku nezměnilo jiné zařízení. */
    resume() {
      if (now().getTime() - checkedAt > RECHECK_MS) isChecked = false;
      return run();
    },
    /** Po připojení: tabulka už má to, co v prohlížeči (`remote`), nebo nic (null). */
    async reset(remote) {
      await adopt(remote);
      isChecked = true;
      isPaused = false;
      error = '';
      notify();
    },
    /** Smaže listy a zapíše je znovu celé. */
    rebuild: () => perform(async () => {
      const state = store.get();
      const tables = flatten(state);
      await callBackend(connection(), { action: 'rebuild', tables, state: stripSecrets(state) });
      isChecked = true;
      isPaused = false;
      await saveRecord({ index: buildIndex(tables), remoteAt: state.meta.updatedAt, attemptAt: null, statePushedAt: now().getTime(), syncedAt: now().toISOString() });
    }),
    /** Poslední pokus při skrytí stránky. Co se nestihne nebo nevejde, odejde příště. */
    async flushOnHide() {
      if (!sync().enabled || running || !isChecked || isPaused) return;
      const ops = limitBytes(pendingOps().slice(0, MAX_OPS), MAX_KEEPALIVE_BYTES);
      if (!ops.length) return;
      try {
        await callBackend({ ...connection(), keepalive: true }, { action: 'push', ops: rowsOnly(ops) });
        await saveRecord({ ...record, index: applyOps(record.index, ops), syncedAt: now().toISOString() });
        notify();
      } catch (failure) {
        console.warn('Změny odejdou až příště', failure);
      }
    },
    /** kind: off | running | paused | error | pending | synced */
    status() {
      if (!sync().enabled) return { kind: 'off', pending: 0, text: 'Synchronizace je vypnutá.' };
      const pending = pendingOps().length;
      const result = (kind, text) => ({ kind, pending, text, syncedAt: record.syncedAt });
      if (running) return result('running', 'Synchronizuji…');
      if (isPaused) return result('paused', 'V tabulce jsou novější data z jiného zařízení. Odesílání stojí.');
      if (error) return result('error', `Chyba: ${error}`);
      return pending ? result('pending', `Čeká změn: ${pending}`) : result('synced', 'Synchronizováno');
    },
    subscribe(listener) { listeners = [...listeners, listener]; },
  };
}
