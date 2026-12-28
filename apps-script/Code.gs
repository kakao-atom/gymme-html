// Gymme sync – vložit do tabulky: Rozšíření → Apps Script
const TABLES = {
  sessions:  { sheet: 'Tréninky',     cols: ['id','date','note','finishedAt','healthWorkoutSavedBy','exerciseCount','setCount','volumeKg','updatedAt','deleted','person'] },
  sets:      { sheet: 'Série',        cols: ['id','sessionId','entryId','date','exerciseName','muscleGroup','entryOrder','phase','setOrder','setType','reps','weight','durationSeconds','targetReps','targetWeight','restSeconds','completedAt','source','isImported','updatedAt','deleted','person'] },
  body:      { sheet: 'Tělo',         cols: ['id','date','weight','waist','note','isImported','updatedAt','deleted','person'] },
  days:      { sheet: 'Dny',          cols: ['id','date','name','primaryMuscle','secondaryMuscle','isRest','isSickDay','isDayOff','note','updatedAt','deleted'] },
  readiness: { sheet: 'Připravenost', cols: ['id','date','score','band','hrv','restingHR','sleepHours','steps','symptoms','tip','updatedAt','deleted','person'] },
  score:     { sheet: 'Skóre',        cols: ['id','date','type','metadata','updatedAt','deleted','person'] },
};
const API = 2; // verze domluvy s appkou
const STATE_SHEET = 'Stav';
const CHUNK = 40000; // limit buňky je 50 000 znaků

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'bad_json' }); }
  const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token || req.token !== token) return out({ ok: false, error: 'unauthorized' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    switch (req.action) {
      case 'ping':    return out({ ok: true, api: API, time: new Date().toISOString() });
      case 'push':    return out(push(req));
      case 'rebuild': return out(rebuild(req));
      case 'pull':    return out(pull(req));
      default:        return out({ ok: false, error: 'unknown_action' });
    }
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// Celý stav i řádky se přijmou, jen když zařízení vychází z verze, která v tabulce právě je.
// Jinak si nejdřív stáhne nové, sloučí a zkusí to znovu.
function checkBase(req) {
  if (!('base' in req)) return 'old_client';
  return (req.base || null) === version() ? null : 'conflict';
}

function version() {
  const state = readState();
  return (state && state.meta && state.meta.updatedAt) || null;
}

function pull(req) {
  const state = readState();
  if (state && req.known && state.meta && state.meta.updatedAt === req.known) return { ok: true, api: API, unchanged: true };
  return { ok: true, api: API, state: state };
}

function push(req) {
  const error = checkBase(req);
  if (error) return { ok: false, api: API, error: error };
  const ops = req.ops || [];
  Object.keys(TABLES).forEach(k => upsert(TABLES[k], ops.filter(op => op.table === k && op.row && op.row.id)));
  if (req.state) writeState(req.state);
  return { ok: true, api: API, applied: ops.length };
}

function rebuild(req) {
  const error = checkBase(req);
  if (error) return { ok: false, api: API, error: error };
  Object.keys(TABLES).forEach(k => {
    const t = TABLES[k];
    const sh = sheet(t.sheet, t.cols);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, t.cols.length).clearContent();
    const rows = ((req.tables || {})[k] || []).map(r => toRow(t, r));
    if (rows.length) sh.getRange(2, 1, rows.length, t.cols.length).setValues(rows);
  });
  if (req.state) writeState(req.state);
  return { ok: true, api: API };
}

// ID se čtou jednou pro celou dávku, nové řádky se zapíšou najednou na konec.
function upsert(t, ops) {
  if (!ops.length) return;
  const sh = sheet(t.sheet, t.cols);
  const last = sh.getLastRow();
  const rowOf = {};
  if (last > 1) sh.getRange(2, 1, last - 1, 1).getValues().forEach((v, i) => { if (v[0] !== '') rowOf[String(v[0])] = i + 2; });
  const added = [];
  ops.forEach(op => {
    const id = String(op.row.id);
    const row = toRow(t, op.row);
    if (!rowOf[id]) {
      added.push(row);
      rowOf[id] = last + added.length;
    } else if (rowOf[id] > last) added[rowOf[id] - last - 1] = row;
    else sh.getRange(rowOf[id], 1, 1, row.length).setValues([row]);
  });
  if (added.length) sh.getRange(last + 1, 1, added.length, t.cols.length).setValues(added);
}

function toRow(t, r) {
  return t.cols.map(c => c === 'deleted' ? !!r.deleted : (r[c] === undefined || r[c] === null ? '' : asText(r[c])));
}

// Apostrof: jméno nebo poznámka začínající „=“ zůstane textem, ne vzorcem
function asText(value) {
  return typeof value === 'string' && value.charAt(0) === '=' ? "'" + value : value;
}

// Samostatný skript: ID tabulky je ve vlastnosti SHEET_ID. Skript vytvořený z tabulky ji nepotřebuje.
function spreadsheet() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet(name, cols) {
  const ss = spreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(cols); sh.setFrozenRows(1); return sh; }
  // starší tabulce chybí nové sloupce na konci hlavičky
  const header = sh.getRange(1, 1, 1, cols.length);
  if (header.getValues()[0].join() !== cols.join()) header.setValues([cols]);
  return sh;
}

// Prefix "~": Sheets nikdy nevezmou kus JSONu jako vzorec
function writeState(state) {
  const sh = sheet(STATE_SHEET, ['part', 'json']);
  const s = JSON.stringify(state);
  const parts = [];
  for (let i = 0; i < s.length; i += CHUNK) parts.push([parts.length, '~' + s.slice(i, i + CHUNK)]);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).clearContent();
  if (parts.length) sh.getRange(2, 1, parts.length, 2).setValues(parts);
}

function readState() {
  const sh = spreadsheet().getSheetByName(STATE_SHEET);
  if (!sh || sh.getLastRow() < 2) return null;
  const s = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues()
    .filter(v => v[1] !== '').sort((a, b) => a[0] - b[0]).map(v => String(v[1]).slice(1)).join('');
  return s ? JSON.parse(s) : null;
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
