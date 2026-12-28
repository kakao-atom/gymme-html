// Jediné místo se stavem appky. Stav se nikdy nemění na místě, vždy se nahradí novým objektem.
export function createStore(initial, { now = () => new Date() } = {}) {
  let state = initial;
  let listeners = [];
  const set = (next, options = {}) => {
    state = next;
    listeners.forEach((listener) => listener(state, options));
  };
  return {
    get: () => state,
    /** Změna od uživatele: posune meta.updatedAt. `isSilent` = psaní do pole, obrazovka se nepřekresluje. */
    update(change, options) {
      const next = change(state);
      set({ ...next, meta: { ...next.meta, updatedAt: now().toISOString() } }, options);
    },
    /** Nahrazení celým stavem (z tabulky, ze souboru): čas poslední změny zůstává. */
    replace: (next) => set(next),
    subscribe(listener) {
      listeners = [...listeners, listener];
      return () => { listeners = listeners.filter((other) => other !== listener); };
    },
  };
}
