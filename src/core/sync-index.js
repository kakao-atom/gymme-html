// Co už v tabulce je: `tabulka:id` → otisk řádku. Rozdíl proti stavu jsou změny k odeslání.

/** Otisk obsahu řádku (cyrb53). Čas změny se nepočítá, sám o sobě změnou není. */
function hashRow({ updatedAt, ...row }) {
  const text = JSON.stringify(row);
  let [high, low] = [0xdeadbeef, 0x41c6ce57];
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    high = Math.imul(high ^ code, 2654435761);
    low = Math.imul(low ^ code, 1597334677);
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507) ^ Math.imul(low ^ (low >>> 13), 3266489909);
  low = Math.imul(low ^ (low >>> 16), 2246822507) ^ Math.imul(high ^ (high >>> 13), 3266489909);
  return (4294967296 * (2097151 & low) + (high >>> 0)).toString(36);
}

const entriesOf = (tables) => Object.entries(tables).flatMap(([table, rows]) => rows.map((row) => ({ key: `${table}:${row.id}`, table, row, hash: hashRow(row) })));
export const buildIndex = (tables) => Object.fromEntries(entriesOf(tables).map(({ key, hash }) => [key, hash]));

/**
 * Změny k odeslání, všechny s aktuálním časem.
 */
export function diffRows(tables, index, updatedAt) {
  const current = entriesOf(tables);
  const known = new Set(current.map(({ key }) => key));
  const changed = current.filter(({ key, hash }) => index[key] !== hash)
    .map(({ key, table, row, hash }) => ({ key, hash, table, row: { ...row, updatedAt } }));
  const removed = Object.keys(index).filter((key) => !known.has(key)).map((key) => {
    const split = key.indexOf(':');
    return { key, hash: null, table: key.slice(0, split), row: { id: key.slice(split + 1), updatedAt, deleted: true } };
  });
  return [...changed, ...removed];
}

export const chunk = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
