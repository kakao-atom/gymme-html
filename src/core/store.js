// Jediné místo se stavem appky. Stav se nikdy nemění na místě, vždy se nahradí novým objektem.
export function createStore(initial, { now = () => new Date() } = {}) {
  let state = initial;
  let listeners = [];
  const set = (next) => {
    state = next;
    listeners.forEach((listener) => listener(state));
  };
  return {
    get: () => state,
    /** Změna od uživatele: posune meta.updatedAt. */
    update(change) {
      const next = change(state);
      set({ ...next, meta: { ...next.meta, updatedAt: now().toISOString() } });
    },
    /** Nahrazení celým stavem (z tabulky, ze souboru): čas poslední změny zůstává. */
    replace: set,
    subscribe(listener) {
      listeners = [...listeners, listener];
      return () => { listeners = listeners.filter((other) => other !== listener); };
    },
  };
}
