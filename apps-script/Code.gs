// Gymme sync – vložit do tabulky: Rozšíření → Apps Script
const TABLES = {
  sessions:  { sheet: 'Tréninky',     cols: ['id','date','note','finishedAt','healthWorkoutSavedBy','exerciseCount','setCount','volumeKg','updatedAt','deleted'] },
  sets:      { sheet: 'Série',        cols: ['id','sessionId','entryId','date','exerciseName','muscleGroup','entryOrder','phase','setOrder','setType','reps','weight','durationSeconds','targetReps','targetWeight','restSeconds','completedAt','source','isImported','updatedAt','deleted'] },
  body:      { sheet: 'Tělo',         cols: ['id','date','weight','waist','note','isImported','updatedAt','deleted'] },
  days:      { sheet: 'Dny',          cols: ['id','date','name','primaryMuscle','secondaryMuscle','isRest','isSickDay','isDayOff','note','updatedAt','deleted'] },
  readiness: { sheet: 'Připravenost', cols: ['id','date','score','band','hrv','restingHR','sleepHours','steps','symptoms','tip','updatedAt','deleted'] },
  score:     { sheet: 'Skóre',        cols: ['id','date','type','metadata','updatedAt','deleted'] },
};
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
      case 'ping':    return out({ ok: true, time: new Date().toISOString() });
      case 'push':    return out(push(req));
      case 'rebuild': return out(rebuild(req));
      case 'pull':    return out({ ok: true, state: readState() });
      default:        return out({ ok: false, error: 'unknown_action' });
    }
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function push(req) {
  const ops = req.ops || [];
  ops.forEach(upsert);
  if (req.state) writeState(req.state);
  return { ok: true, applied: ops.length };
}

function rebuild(req) {
  Object.keys(TABLES).forEach(k => {
    const t = TABLES[k];
    const sh = sheet(t.sheet, t.cols);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, t.cols.length).clearContent();
    const rows = ((req.tables || {})[k] || []).map(r => toRow(t, r));
    if (rows.length) sh.getRange(2, 1, rows.length, t.cols.length).setValues(rows);
  });
  if (req.state) writeState(req.state);
  return { ok: true };
}

function upsert(op) {
  const t = TABLES[op.table];
  if (!t || !op.row || !op.row.id) return;
  const sh = sheet(t.sheet, t.cols);
  const row = toRow(t, op.row);
  const found = sh.getRange('A:A').createTextFinder(String(op.row.id)).matchEntireCell(true).findNext();
  if (!found) { sh.appendRow(row); return; }
  const r = found.getRow();
  const updCol = t.cols.indexOf('updatedAt') + 1;
  const existing = sh.getRange(r, updCol).getValue();
  if (existing && new Date(existing).getTime() > new Date(op.row.updatedAt).getTime()) return;
  sh.getRange(r, 1, 1, row.length).setValues([row]);
}

function toRow(t, r) {
  return t.cols.map(c => c === 'deleted' ? !!r.deleted : (r[c] === undefined || r[c] === null ? '' : r[c]));
}

// Samostatný skript: ID tabulky je ve vlastnosti SHEET_ID. Skript vytvořený z tabulky ji nepotřebuje.
function spreadsheet() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet(name, cols) {
  const ss = spreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(cols); sh.setFrozenRows(1); }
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
