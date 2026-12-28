// Uložení stavu v prohlížeči: IndexedDB (hlavní), localStorage (zrcadlo), denní zálohy.
import { dayOf } from './dates.js';
import { normalizeState, parseState } from './state.js';
import { isNewer } from './sync.js';

export const MIRROR_KEY = 'gymme-state';
const CURRENT_KEY = 'current';
const DAY_PREFIX = 'day-';
const MAX_DAY_BACKUPS = 14;
const SAVE_DELAY_MS = 300;

export function createStorage({ db, local, now = () => new Date() }) {
  async function dailyBackup(state) {
    const key = `${DAY_PREFIX}${dayOf(now())}`;
    const keys = (await db.keys('backups')).filter((name) => name.startsWith(DAY_PREFIX)).sort();
    if (keys.includes(key)) return;
    await db.put('backups', key, state);
    const expired = [...keys, key].slice(0, -MAX_DAY_BACKUPS);
    await Promise.all(expired.map((name) => db.remove('backups', name)));
  }

  function saveMirror(state) {
    try {
      local.setItem(MIRROR_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      console.warn('Zrcadlo v localStorage se neuložilo', error);
      return false;
    }
  }

  async function saveDb(state) {
    try {
      await db.put('state', CURRENT_KEY, state);
      await dailyBackup(state);
      return true;
    } catch (error) {
      console.error('Uložení do IndexedDB selhalo', error);
      return false;
    }
  }

  // Poškozená kopie se nemaže: odloží se, aby ji další uložení nepřepsalo.
  async function readCopy(source, read, parse) {
    let raw;
    try {
      raw = await read();
      return raw ? { copy: { source, state: parse(raw) } } : {};
    } catch (error) {
      if (raw) {
        await db.put('backups', `damaged-${now().toISOString()}-${source}`, raw)
          .catch((failure) => console.error('Poškozená kopie se neodložila', failure));
      }
      return { problem: `${source}: ${error.message}` };
    }
  }

  return {
    /** Načte nejnovější platnou kopii. */
    async load(embedded = '') {
      const results = [
        await readCopy('db', () => db.get('state', CURRENT_KEY), normalizeState),
        await readCopy('mirror', () => local.getItem(MIRROR_KEY), parseState),
        await readCopy('embedded', () => embedded.trim(), parseState),
      ];
      const newest = results.flatMap(({ copy }) => copy ?? [])
        .reduce((best, copy) => (!best || isNewer(copy.state, best.state) ? copy : best), null);
      return {
        state: newest?.state ?? null, source: newest?.source ?? null,
        problems: results.flatMap(({ problem }) => problem ?? []),
      };
    },
    /** Zrcadlo se zapisuje první a hned, aby se stihlo i při zavírání stránky. */
    async save(state) {
      const mirror = saveMirror(state);
      return { db: await saveDb(state), mirror };
    },
    /** Záloha před nahrazením dat. Když selže, data se nahradit nesmí. */
    backup: (state) => db.put('backups', `replace-${now().toISOString()}`, state),
  };
}

/** Ukládá změny s krátkým zpožděním; `flush` uloží hned (skrytí nebo zavření stránky) a vrátí, co se povedlo. */
export function createAutosave({ store, storage, onStatus = () => {} }) {
  let timer = null;
  let saving = Promise.resolve(null);
  const saveNow = () => {
    clearTimeout(timer);
    timer = null;
    const result = storage.save(store.get());
    saving = Promise.all([saving, result]).then(([, status]) => {
      onStatus(status);
      return status;
    });
  };
  store.subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(saveNow, SAVE_DELAY_MS);
  });
  return {
    flush() {
      if (timer !== null) saveNow();
      return saving;
    },
  };
}
