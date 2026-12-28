// Google tabulka v paměti: spouští skutečný apps-script/Code.gs nad náhradou služeb Googlu.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8');

function createSheet() {
  let grid = [];
  const cell = (row, col) => grid[row - 1]?.[col - 1] ?? '';
  const range = (row, col, rows = 1, cols = 1) => ({
    getValues: () => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (__, c) => cell(row + r, col + c))),
    setValues(values) {
      if (values.length !== rows || values.some((line) => line.length !== cols)) throw new Error('Rozměr nesedí');
      values.forEach((line, r) => {
        while (grid.length < row + r) grid.push([]);
        line.forEach((value, c) => { grid[row + r - 1][col + c - 1] = value; });
      });
    },
    clearContent() { for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) if (grid[row + r - 1]) grid[row + r - 1][col + c - 1] = ''; },
  });
  const isUsed = (line) => line?.some((value) => value !== '' && value !== undefined);
  return {
    grid: () => grid, getRange: range, setFrozenRows() {},
    getLastRow: () => grid.findLastIndex(isUsed) + 1,
    appendRow(values) { grid = [...grid.slice(0, grid.findLastIndex(isUsed) + 1), [...values]]; },
  };
}

export function loadBackend(storedToken = 'test-token', { sheetId = null } = {}) {
  const properties = { TOKEN: storedToken, SHEET_ID: sheetId };
  const sheets = new Map();
  const opened = [];
  const spreadsheet = {
    getSheetByName: (name) => sheets.get(name) ?? null,
    insertSheet: (name) => { sheets.set(name, createSheet()); return sheets.get(name); } };
  const lock = { held: false };
  const context = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (name) => properties[name] }) },
    SpreadsheetApp: {
      openById: (id) => { opened.push(id); return spreadsheet; },
      getActiveSpreadsheet: () => { opened.push('active'); return spreadsheet; } },
    LockService: { getScriptLock: () => ({ waitLock: () => { lock.held = true; }, releaseLock: () => { lock.held = false; } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ setMimeType: () => text }) },
  });
  vm.runInContext(source, context);
  const send = (contents) => JSON.parse(context.doPost({ postData: { contents } }));
  const call = (request) => send(JSON.stringify({ token: storedToken, ...request }));
  /** Řádky listu jako objekty podle hlavičky, bez smazaných. */
  const rows = (name) => {
    const [header, ...lines] = sheets.get(name)?.grid() ?? [[]];
    return lines.filter((line) => line[0] !== '' && line[0] !== undefined)
      .map((line) => Object.fromEntries(header.map((key, index) => [key, line[index]]))).filter((row) => row.deleted !== true);
  };
  return { send, call, lock, opened, rows, sheets, spreadsheet };
}
