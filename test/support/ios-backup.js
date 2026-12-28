// Smyšlená záloha iOS appky se stejnou strukturou jako z telefonu (Core Data SQLite + plist).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const APPLE_EPOCH = Date.UTC(2001, 0, 1) / 1000;
export const apple = (iso) => Date.parse(iso) / 1000 - APPLE_EPOCH;
export const uuid = (n) => `AAAAAAAA-0000-4000-8000-${String(n).padStart(12, '0')}`;
const blob = (n) => Buffer.from(uuid(n).replaceAll('-', ''), 'hex');

const TABLES = {
  ZWORKOUTSESSION: 'ZDATE,ZNOTE,ZID',
  ZEXERCISEENTRY: 'ZORDERINDEX,ZSESSION,ZEXERCISENAME,ZMUSCLEGROUP,ZID,ZCATEGORYID,ZSUBGROUPID,ZMODIFIERIDSRAW,ZLEGACYNAME,ZLEGACYMUSCLEGROUP',
  ZWORKOUTSET: 'ZISIMPORTED,ZREPS,ZENTRY,ZWEIGHT,ZTAG,ZID,ZSETTYPERAW',
  ZBODYSTAT: 'ZISIMPORTED,ZCREATEDAT,ZDATE,ZWAIST,ZWEIGHT,ZNOTE,ZID',
  ZSCOREEVENT: 'ZDATE,ZMETADATA,ZTYPE,ZID',
  ZREADINESSSCORE: 'ZCYCLEDAYESTIMATE,ZHASWATCHDATA,ZSCORE,ZSTEPCOUNT,ZWORKLOADSERIES,ZCREATEDAT,ZDATE,ZHRVDELTAPERCENT,ZHRVVALUE,ZRESTINGHR,ZRESTINGHRDELTA,ZSLEEPDEEPPERCENT,ZSLEEPDURATION,ZSPO2,ZSTEPDELTAPERCENT,ZVO2MAX,ZWRISTTEMPDELTA,ZACTIVESYMPTOMSRAW,ZBANDRAW,ZCYCLEPHASERAW,ZTIPTEXT,ZID',
  ZEXERCISE: 'ZISCUSTOM,ZMUSCLEGROUP,ZNAME,ZID,ZLEGACYNAME,ZSUBGROUPID,ZCATEGORYID,ZMODIFIERIDSRAW',
  ZEXERCISECATEGORY: 'ZISHIDDEN,ZSORTORDER,ZMUSCLEGROUP,ZNAME,ZID',
  ZEXERCISESUBGROUP: 'ZISHIDDEN,ZSORTORDER,ZNAME,ZCATEGORYID,ZID',
  ZEXERCISEMODIFIER: 'ZISHIDDEN,ZSORTORDER,ZMUSCLEGROUP,ZNAME,ZCATEGORYID,ZID',
};
// Sloupce, které přidala až poslední verze iOS appky.
const NEW_COLUMNS = {
  ZWORKOUTSESSION: ',ZHEALTHWORKOUTSAVEDBY,ZFINISHEDAT',
  ZEXERCISEENTRY: ',ZPHASERAW',
  ZWORKOUTSET: ',ZSOURCE,ZCOMPLETEDAT,ZRESTSECONDS,ZUPDATEDAT,ZTARGETWEIGHT,ZTARGETREPS,ZDURATIONSECONDS',
};

const PROGRAM = {
  anchorMonday: apple('2026-10-25T23:00:00Z'),
  weeks: [{
    id: uuid(50), label: 'Týden 1', focus: 'síla',
    days: [{
      weekday: 0, name: 'Po', primaryMuscle: 'Prsa', secondaryMuscle: '', isRest: false, focusTitle: 'Tlak', phase: 'strength',
      exercises: [{
        id: uuid(51), name: 'Tlaky · Obouruč', muscleGroup: 'Prsa', sets: 2, reps: '5',
        combo: { categoryID: uuid(1), subgroupID: uuid(2), modifierIDs: [uuid(3)] },
        setPlan: [
          { id: uuid(52), type: 'T', reps: '5', rir: [1, 2], percent1RM: [0.65, 0.7],
            techniques: [{ paused: { seconds: 2, position: 'na hrudi' } }, { tempo: { _0: '3-2-1' } }, { dropSet: {} }] },
          { id: uuid(53), type: 'R' },
        ],
      }],
    }],
  }],
};

const data = (value) => `<data>${Buffer.from(JSON.stringify(value)).toString('base64')}</data>`;
const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>gymme_program_v2</key>${data(PROGRAM)}
<key>gymme_dayoverrides</key>${data([{ dateString: '2026-12-02', name: 'Volno', primaryMuscle: '', secondaryMuscle: '', isRest: true, note: 'rýma', isSickDay: true, isDayOff: false }])}
<key>gymme_healthBaseline</key>${data({ hrv: 42.5, rhr: 57, sleepDuration: 28800, steps: 9000, lastUpdated: apple('2026-12-02T06:00:00Z'), dataPointCount: 12 })}
<key>gymme_one_rep_max_v1</key><dict><key>Tlaky · Obouruč</key><real>100</real><key>Smazaný</key><real>0</real></dict>
<key>gymme_exercise_aliases</key><dict><key>Bench</key><string>Tlaky · Obouruč</string></dict>
<key>gymme_migration_plan_backup</key>${data({ weeks: [] })}
<key>gymme_measurementReminderEnabled</key><true/>
<key>gymme_measurementReminderTime</key><date>0000-12-30T07:32:16Z</date>
<key>gymme_program_4w_v1</key><true/>
<key>gymme_colorScheme</key><string>light</string>
<key>gymme_workoutCount</key><integer>3</integer>
<key>exerciseInsertPosition</key><string>start</string>
<key>hasSeenOnboarding</key><true/>
</dict></plist>`;

export function createBackup(dir, { newSchema = true } = {}) {
  const support = join(dir, 'Library/Application Support');
  const preferences = join(dir, 'Library/Preferences');
  mkdirSync(support, { recursive: true });
  mkdirSync(preferences, { recursive: true });
  writeFileSync(join(preferences, 'cz.gymme.app.plist'), PLIST);

  const db = new DatabaseSync(join(support, 'default.store'));
  for (const [name, columns] of Object.entries(TABLES)) {
    db.exec(`CREATE TABLE ${name} (Z_PK INTEGER PRIMARY KEY, ${columns}${newSchema ? NEW_COLUMNS[name] ?? '' : ''})`);
  }
  const insert = (table, row) => {
    const keys = Object.keys(row);
    db.prepare(`INSERT INTO ${table} (${keys}) VALUES (${keys.map(() => '?')})`).run(...Object.values(row));
  };
  const extra = (row) => (newSchema ? row : {});

  insert('ZEXERCISECATEGORY', { ZISHIDDEN: 0, ZSORTORDER: 0, ZMUSCLEGROUP: 'Prsa', ZNAME: 'Tlaky', ZID: blob(1) });
  insert('ZEXERCISESUBGROUP', { ZISHIDDEN: 1, ZSORTORDER: 0, ZNAME: 'Obouruč', ZCATEGORYID: blob(1), ZID: blob(2) });
  insert('ZEXERCISEMODIFIER', { ZISHIDDEN: 0, ZSORTORDER: 0, ZMUSCLEGROUP: null, ZNAME: 'Šikmá', ZCATEGORYID: blob(1), ZID: blob(3) });
  insert('ZEXERCISE', { ZISCUSTOM: 1, ZMUSCLEGROUP: 'Prsa', ZNAME: 'Tlaky · Obouruč', ZID: blob(4), ZLEGACYNAME: 'Bench', ZCATEGORYID: blob(1), ZSUBGROUPID: blob(2), ZMODIFIERIDSRAW: uuid(3) });

  // Půlnoc v Praze: v létě 22:00 UTC, v zimě 23:00 UTC předchozího dne.
  insert('ZWORKOUTSESSION', { Z_PK: 1, ZDATE: apple('2026-12-01T23:00:00Z'), ZNOTE: '', ZID: blob(10), ...extra({ ZFINISHEDAT: apple('2026-12-02T17:00:00Z'), ZHEALTHWORKOUTSAVEDBY: 'phone' }) });
  insert('ZWORKOUTSESSION', { Z_PK: 2, ZDATE: apple('2026-06-30T22:00:00Z'), ZNOTE: 'léto', ZID: blob(11) });
  insert('ZEXERCISEENTRY', { Z_PK: 1, ZORDERINDEX: 2, ZSESSION: 1, ZEXERCISENAME: 'Druhý', ZMUSCLEGROUP: 'Záda', ZID: blob(20) });
  insert('ZEXERCISEENTRY', { Z_PK: 2, ZORDERINDEX: 1, ZSESSION: 1, ZEXERCISENAME: 'Tlaky · Obouruč', ZMUSCLEGROUP: 'Prsa', ZID: blob(21), ZCATEGORYID: blob(1), ZSUBGROUPID: blob(2), ZMODIFIERIDSRAW: uuid(3), ...extra({ ZPHASERAW: 'strength' }) });
  insert('ZWORKOUTSET', { ZISIMPORTED: 0, ZREPS: 5, ZENTRY: 2, ZWEIGHT: 82.5, ZTAG: 'normal', ZID: blob(30), ZSETTYPERAW: null, ...extra({ ZCOMPLETEDAT: apple('2026-12-02T16:30:00.250Z'), ZRESTSECONDS: 180, ZSOURCE: 'watch', ZTARGETREPS: 5, ZTARGETWEIGHT: 80 }) });
  insert('ZWORKOUTSET', { ZISIMPORTED: 1, ZREPS: 10, ZENTRY: 2, ZWEIGHT: 20, ZTAG: 'warmup', ZID: blob(31), ZSETTYPERAW: 'R' });
  insert('ZBODYSTAT', { ZISIMPORTED: 0, ZCREATEDAT: apple('2026-12-02T06:00:00Z'), ZDATE: apple('2026-12-01T23:00:00Z'), ZWEIGHT: 80.5, ZWAIST: null, ZNOTE: null, ZID: blob(40) });
  insert('ZSCOREEVENT', { ZDATE: apple('2026-12-01T23:00:00Z'), ZMETADATA: '', ZTYPE: 'workout_completed', ZID: blob(41) });
  insert('ZREADINESSSCORE', { ZHASWATCHDATA: 1, ZSCORE: 71, ZWORKLOADSERIES: 4, ZCREATEDAT: apple('2026-12-02T06:00:00Z'), ZDATE: apple('2026-12-02T06:00:00Z'), ZHRVVALUE: 45, ZSLEEPDURATION: 27000, ZACTIVESYMPTOMSRAW: 'headache,fatigue', ZBANDRAW: 'high', ZTIPTEXT: 'Tip', ZID: blob(42) });
  db.close();
  return dir;
}
