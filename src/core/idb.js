// Tenká vrstva nad IndexedDB: dvě úložiště s ručními klíči.
const DB_NAME = 'gymme';
const DB_VERSION = 1;
const STORES = ['state', 'backups'];

const settle = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function openDb(factory = globalThis.indexedDB) {
  let opening = null;
  const open = () => {
    opening ??= new Promise((resolve, reject) => {
      const request = factory.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => STORES.forEach((name) => request.result.createObjectStore(name));
      request.onsuccess = () => {
        // Safari umí spojení zavřít na pozadí; další operace si otevře nové.
        request.result.onclose = () => { opening = null; };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      opening = null;
      throw error;
    });
    return opening;
  };
  const read = async (store, action) => settle(action((await open()).transaction(store).objectStore(store)));
  const write = async (store, action) => {
    const transaction = (await open()).transaction(store, 'readwrite');
    const done = new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('Zápis do IndexedDB byl zrušen.'));
    });
    action(transaction.objectStore(store));
    return done;
  };
  return {
    get: (store, key) => read(store, (objects) => objects.get(key)),
    keys: (store) => read(store, (objects) => objects.getAllKeys()),
    put: (store, key, value) => write(store, (objects) => objects.put(value, key)),
    remove: (store, key) => write(store, (objects) => objects.delete(key)),
  };
}
