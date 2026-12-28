// Průběžná synchronizace s Google tabulkou, kterou může sdílet víc zařízení.
// Každé si pamatuje poslední společnou verzi. Když ji tabulka mezitím změnila, změny se sloučí a teprve pak odešlou.
import { flatten } from './flatten.js';
import { connectStates, mergeStates } from './merge.js';
import { callBackend, isNewer, pullChanges, stripSecrets } from './sync.js';
import { buildIndex, chunk, diffRows } from './sync-index.js';

const CHANGE_DELAY_MS = 5000;
const PUSH_INTERVAL_MS = 3 * 60_000;
const RECHECK_MS = 60_000;
const MAX_OPS = 200;
const REBUILD_OPS = 1000; // víc změn je rychlejší zapsat jako celé listy
const MAX_ATTEMPTS = 3;
const API_SHARED = 2;
const RECORD_KEY = 'sync';
/*
 * base = poslední společná verze; attempt = odeslaná verze, u které nepřišla odpověď;
 * hasPeople = listy už mají sloupec s člověkem; legacy = verze, které znala appka před slučováním
 */
const EMPTY_RECORD = { base: null, attempt: null, pushedAt: null, syncedAt: null, api: null, hasPeople: false, legacy: [] };

const finishedCount = (state) => state.sessions.filter((session) => session.finishedAt).length;
const rowsOnly = (ops) => ops.map(({ table, row }) => ({ table, row }));
const versionOf = (state) => state?.meta.updatedAt ?? null;

function readRecord(saved) {
  if (!saved) return EMPTY_RECORD;
  if ('index' in saved) return { ...EMPTY_RECORD, syncedAt: saved.syncedAt ?? null, legacy: [saved.remoteAt, saved.attemptAt].filter(Boolean) };
  return { ...EMPTY_RECORD, ...saved };
}

/**
 * persist() uloží `store` do prohlížeče; volá se vždy dřív, než se zapíše společná verze. Jinak by po pádu
 * chybějící záznam vypadal jako smazaný. backup(stav) uloží zálohu před prvním spojením dat.
 */
export function createSyncEngine({
  store, db, persist = async () => {}, backup = async () => {}, fetch = globalThis.fetch.bind(globalThis),
  now = () => new Date(), delay = setTimeout, cancel = clearTimeout }) {
  let record = EMPTY_RECORD;
  let running = null;
  let timer = null;
  let error = '';
  let isChecked = false;
  let checkedAt = 0;
  let isUrgent = false;
  let finished = finishedCount(store.get());
  let listeners = [];
  let cachedOps = {};
  let cachedIndex = {};

  const sync = () => store.get().settings.sync;
  const connection = () => ({ url: sync().url, token: sync().token, fetch });
  const notify = () => listeners.forEach((listener) => listener());
  const isDirty = () => versionOf(store.get()) !== null && versionOf(store.get()) !== versionOf(record.base);
  const waitMs = () => (record.pushedAt === null ? 0 : Math.max(0, record.pushedAt + PUSH_INTERVAL_MS - now().getTime()));
  const isShared = () => record.api >= API_SHARED;

  function indexOfBase() {
    if (cachedIndex.base !== record.base) cachedIndex = { base: record.base, index: record.base ? buildIndex(flatten(record.base)) : {} };
    return cachedIndex.index;
  }
  function pendingOps() {
    const state = store.get();
    if (cachedOps.state !== state || cachedOps.base !== record.base) {
      cachedOps = { state, base: record.base, ops: diffRows(flatten(state), indexOfBase(), now().toISOString()) };
    }
    return cachedOps.ops;
  }

  async function saveRecord(patch) {
    record = { ...record, ...patch };
    await db.put('state', RECORD_KEY, record).catch((failure) => console.error('Stav synchronizace se neuložil', failure));
  }
  /** Společná verze se smí zapsat, až je zdejší stav bezpečně uložený. */
  async function saveBase(base, patch = {}) {
    await persist();
    await saveRecord({ base, attempt: null, legacy: [], syncedAt: now().toISOString(), ...patch });
  }

  function schedule(ms) {
    cancel(timer);
    timer = delay(() => run(), ms);
  }

  /** Spojí stav z tabulky se zdejším. Mezi přečtením a zápisem `store` se nesmí nic čekat. */
  async function reconcile(remote) {
    const version = versionOf(remote);
    const isOwn = version === versionOf(store.get()) || record.legacy.includes(version);
    const base = version === versionOf(record.attempt) ? record.attempt : record.base;
    if (!isOwn && version !== versionOf(base)) {
      if (!base) await backup(store.get());
      const local = store.get();
      store.replace(base ? mergeStates(base, local, remote, now()) : connectStates(local, remote, now()));
    }
    await saveBase(stripSecrets(remote));
  }

  async function check() {
    const { api, isUnchanged, state } = await pullChanges(connection(), versionOf(record.base));
    if (api !== record.api) await saveRecord({ api });
    if (state) await reconcile(state);
    else if (!isUnchanged) await saveRecord({ base: null, attempt: null }); // prázdná tabulka
    isChecked = true;
    checkedAt = now().getTime();
  }

  async function send(isRebuild) {
    const state = stripSecrets(store.get());
    const ops = pendingOps();
    const base = versionOf(record.base);
    await saveRecord({ attempt: state });
    if (isRebuild || !record.base || ops.length > REBUILD_OPS || (isShared() && !record.hasPeople)) {
      await callBackend(connection(), { action: 'rebuild', base, tables: flatten(state), state });
      await saveBase(state, { pushedAt: now().getTime(), hasPeople: isShared() });
      return;
    }
    const batches = ops.length ? chunk(ops, MAX_OPS) : [[]];
    for (const [order, batch] of batches.entries()) {
      const isLast = order === batches.length - 1;
      await callBackend(connection(), { action: 'push', base, ops: rowsOnly(batch), ...(isLast ? { state } : {}) });
    }
    await saveBase(state, { pushedAt: now().getTime() });
  }

  async function push({ isForced, isRebuild }) {
    for (let attempt = 1; ; attempt += 1) {
      const isFresh = !isChecked;
      if (isFresh) await check();
      const isDue = isForced || isUrgent || waitMs() === 0;
      if (!isRebuild && !(isDirty() && isDue)) return;
      // starý skript souběh nehlídá, proto se před každým zápisem podívat do tabulky
      if (!isShared() && !isFresh) await check();
      isUrgent = false;
      try {
        await send(isRebuild);
        return;
      } catch (failure) {
        isUrgent = true;
        isChecked = false; // zápis mohl projít i bez odpovědi
        if (failure.code !== 'conflict' || attempt === MAX_ATTEMPTS) throw failure;
      }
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
    if (isDone && isDirty()) schedule(Math.max(CHANGE_DELAY_MS, waitMs()));
    return isDone;
  }
  const run = ({ isForced = false, isRebuild = false } = {}) => perform(() => push({ isForced, isRebuild }));

  store.subscribe((state) => {
    const count = finishedCount(state);
    if (count > finished) isUrgent = true;
    finished = count;
    if (sync().enabled && !running && isDirty()) schedule(isUrgent ? CHANGE_DELAY_MS : Math.max(CHANGE_DELAY_MS, waitMs()));
    notify();
  });

  return {
    run,
    async start() {
      record = readRecord(await db.get('state', RECORD_KEY).catch(() => null));
      // zdejší data starší než společná verze: něco se neuložilo, chybějící záznamy nejsou smazané
      if (record.base && isNewer(record.base, store.get())) record = { ...record, base: null, attempt: null };
      return run();
    },
    /** Návrat do appky: znovu se podívá, jestli tabulku nezměnilo jiné zařízení. */
    resume() {
      if (now().getTime() - checkedAt > RECHECK_MS) isChecked = false;
      return run();
    },
    /** Stáhne změny ostatních a hned odešle svoje. */
    syncNow() {
      isChecked = false;
      return run({ isForced: true });
    },
    /** Zdejší data se nahradila jinými: společná verze přestává platit. S `remote` je to stav z tabulky. */
    async reset(remote = null) {
      while (running) await running;
      isChecked = false;
      error = '';
      await persist();
      await saveRecord({ ...EMPTY_RECORD, api: record.api, hasPeople: record.hasPeople, base: remote && stripSecrets(remote) });
    },
    /** Smaže listy a zapíše je znovu celé, napřed ale převezme změny ostatních. */
    rebuild() {
      isChecked = false;
      return run({ isRebuild: true });
    },
    /** Poslední pokus při skrytí stránky. Co se nestihne, odejde příště. */
    async flushOnHide() {
      if (sync().enabled && !running && isChecked && isDirty()) await run({ isForced: true });
    },
    /** kind: off | running | error | pending | synced; isOldScript = skript v tabulce je potřeba vyměnit */
    status() {
      if (!sync().enabled) return { kind: 'off', pending: 0, text: 'Synchronizace je vypnutá.' };
      const pending = pendingOps().length;
      const result = (kind, text) => ({ kind, pending, text, syncedAt: record.syncedAt, isOldScript: record.api !== null && !isShared() });
      if (running) return result('running', 'Synchronizuji…');
      if (error) return result('error', `Chyba: ${error}`);
      return pending ? result('pending', `Čeká změn: ${pending}`) : result('synced', 'Synchronizováno');
    },
    subscribe(listener) { listeners = [...listeners, listener]; },
  };
}
