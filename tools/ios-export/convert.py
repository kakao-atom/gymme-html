#!/usr/bin/env python3
"""Převede zálohu iOS appky (Download Container) na stav Gymme html.

Použití: convert.py <složka zálohy> [--out soubor.json]
Zálohu jen čte: databázi si nejdřív zkopíruje do dočasné složky.
"""
import argparse
import json
import plistlib
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

APPLE_EPOCH = datetime(2001, 1, 1, tzinfo=timezone.utc)
LOCAL = ZoneInfo("Europe/Prague")
DEFAULT_OUT = Path(__file__).resolve().parent / "out" / "gymme-state.json"
# Čas připomínky ukládá iOS do roku 1; Praha tehdy měla místní střední čas +0:57:44.
PRAGUE_LMT = timedelta(minutes=57, seconds=44)
READINESS_INPUTS = {
    "hrvValue": "ZHRVVALUE", "hrvDeltaPercent": "ZHRVDELTAPERCENT", "restingHR": "ZRESTINGHR",
    "restingHRDelta": "ZRESTINGHRDELTA", "sleepDuration": "ZSLEEPDURATION", "sleepDeepPercent": "ZSLEEPDEEPPERCENT",
    "vo2max": "ZVO2MAX", "spo2": "ZSPO2", "wristTempDelta": "ZWRISTTEMPDELTA", "stepCount": "ZSTEPCOUNT",
    "stepDeltaPercent": "ZSTEPDELTAPERCENT", "workloadSeries": "ZWORKLOADSERIES", "cyclePhase": "ZCYCLEPHASERAW",
    "cycleDayEstimate": "ZCYCLEDAYESTIMATE",
}
# Zpracované klíče nastavení; ostatní gymme_* jsou příznaky (bool), nebo se vypíší jako vynechané.
HANDLED_KEYS = {
    "gymme_program_v2", "gymme_dayoverrides", "gymme_one_rep_max_v1", "gymme_healthBaseline", "gymme_exercise_aliases",
    "gymme_colorScheme", "gymme_weightUnit", "gymme_medalTheme", "gymme_showReadiness", "gymme_showRank",
    "gymme_workoutReminderEnabled", "gymme_workoutReminderTime", "gymme_measurementReminderEnabled",
    "gymme_measurementReminderTime", "gymme_workoutCount",
}


# --- Převod hodnot -----------------------------------------------------------

def iso(moment):
    return moment.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def timestamp(seconds):
    return None if seconds is None else iso(APPLE_EPOCH + timedelta(seconds=seconds))


def day(seconds):
    return (APPLE_EPOCH + timedelta(seconds=seconds)).astimezone(LOCAL).date().isoformat()


def uid(raw):
    return None if raw is None else str(uuid.UUID(bytes=bytes(raw))).upper()


def id_list(raw):
    return [part for part in (raw or "").split(",") if part]


# --- Databáze ----------------------------------------------------------------

def read_tables(backup):
    source = backup / "Library" / "Application Support"
    if not (source / "default.store").is_file():
        sys.exit(f"Chybí databáze {source / 'default.store'}")
    with tempfile.TemporaryDirectory() as tmp:
        for file in source.glob("default.store*"):
            if file.is_file():
                shutil.copy(file, tmp)
        db = sqlite3.connect(Path(tmp) / "default.store")
        db.row_factory = sqlite3.Row
        names = [r[0] for r in db.execute("select name from sqlite_master where type = 'table' and name like 'Z%'")]
        tables = {n: [dict(r) for r in db.execute(f'select * from "{n}" order by rowid')] for n in names}
        db.close()
    return tables


def group_by(rows, key):
    groups = {}
    for row in rows:
        groups.setdefault(row[key], []).append(row)
    return groups


def convert_set(row):
    get = row.get  # starší databáze novější sloupce nemá
    return {
        "id": uid(row["ZID"]), "reps": row["ZREPS"], "weight": row["ZWEIGHT"], "tag": row["ZTAG"],
        "isImported": bool(row["ZISIMPORTED"]), "setType": row["ZSETTYPERAW"] or "T",
        "targetReps": get("ZTARGETREPS"), "targetWeight": get("ZTARGETWEIGHT"), "restSeconds": get("ZRESTSECONDS"),
        "completedAt": timestamp(get("ZCOMPLETEDAT")), "source": get("ZSOURCE"),
        "updatedAt": timestamp(get("ZUPDATEDAT")), "durationSeconds": get("ZDURATIONSECONDS"),
    }


def convert_entry(row, sets):
    return {
        "id": uid(row["ZID"]), "exerciseName": row["ZEXERCISENAME"], "muscleGroup": row["ZMUSCLEGROUP"],
        "orderIndex": row["ZORDERINDEX"], "categoryID": uid(row["ZCATEGORYID"]), "subgroupID": uid(row["ZSUBGROUPID"]),
        "modifierIDs": id_list(row["ZMODIFIERIDSRAW"]), "legacyName": row["ZLEGACYNAME"],
        "legacyMuscleGroup": row["ZLEGACYMUSCLEGROUP"], "phase": row.get("ZPHASERAW"),
        "sets": [convert_set(s) for s in sets],
    }


def convert_sessions(tables):
    entries = group_by(tables["ZEXERCISEENTRY"], "ZSESSION")
    sets = group_by(tables["ZWORKOUTSET"], "ZENTRY")
    return [{
        "id": uid(row["ZID"]), "date": day(row["ZDATE"]), "note": row["ZNOTE"] or "",
        "finishedAt": timestamp(row.get("ZFINISHEDAT")), "healthWorkoutSavedBy": row.get("ZHEALTHWORKOUTSAVEDBY"),
        "entries": [convert_entry(e, sets.get(e["Z_PK"], []))
                    for e in sorted(entries.get(row["Z_PK"], []), key=lambda e: e["ZORDERINDEX"])],
    } for row in sorted(tables["ZWORKOUTSESSION"], key=lambda r: r["ZDATE"])]


def convert_readiness(row):
    inputs = {name: row[column] for name, column in READINESS_INPUTS.items()}
    return {
        "id": uid(row["ZID"]), "date": day(row["ZDATE"]), "score": row["ZSCORE"], "band": row["ZBANDRAW"],
        "inputs": {**inputs, "activeSymptoms": id_list(row["ZACTIVESYMPTOMSRAW"]),
                   "hasWatchData": bool(row["ZHASWATCHDATA"])},
        "tipText": row["ZTIPTEXT"], "createdAt": timestamp(row["ZCREATEDAT"]),
    }


def convert_body(row):
    return {
        "id": uid(row["ZID"]), "date": day(row["ZDATE"]), "weight": row["ZWEIGHT"], "waist": row["ZWAIST"],
        "note": row["ZNOTE"], "isImported": bool(row["ZISIMPORTED"]), "createdAt": timestamp(row["ZCREATEDAT"]),
    }


def convert_exercise(row):
    return {
        "id": uid(row["ZID"]), "name": row["ZNAME"], "muscleGroup": row["ZMUSCLEGROUP"],
        "isCustom": bool(row["ZISCUSTOM"]), "categoryID": uid(row["ZCATEGORYID"]), "subgroupID": uid(row["ZSUBGROUPID"]),
        "modifierIDs": id_list(row["ZMODIFIERIDSRAW"]), "legacyName": row["ZLEGACYNAME"],
    }


def convert_catalog(tables):
    def item(row, **extra):
        return {"id": uid(row["ZID"]), "name": row["ZNAME"], **extra,
                "sortOrder": row["ZSORTORDER"], "isHidden": bool(row["ZISHIDDEN"])}

    def rows(name):
        return sorted(tables[name], key=lambda r: r["ZSORTORDER"])

    return {
        "categories": [item(r, muscleGroup=r["ZMUSCLEGROUP"]) for r in rows("ZEXERCISECATEGORY")],
        "subgroups": [item(r, categoryID=uid(r["ZCATEGORYID"])) for r in rows("ZEXERCISESUBGROUP")],
        "modifiers": [item(r, categoryID=uid(r["ZCATEGORYID"]), muscleGroup=r["ZMUSCLEGROUP"])
                      for r in rows("ZEXERCISEMODIFIER")],
    }


# --- Nastavení (plist) -------------------------------------------------------

def read_preferences(backup):
    path = backup / "Library" / "Preferences" / "cz.gymme.app.plist"
    raw = path.read_bytes()
    if raw.startswith(b"bplist"):  # binární plist převede systémový nástroj macOS
        raw = subprocess.run(["plutil", "-convert", "xml1", "-o", "-", str(path)], capture_output=True, check=True).stdout
    # Python nezná rok 0, do kterého iOS ukládá samotný čas.
    return plistlib.loads(re.sub(rb"<date>0000-\d\d-\d\dT", b"<date>0001-01-01T", raw))


def decode(prefs, key, default):
    return json.loads(prefs[key]) if key in prefs else default


def clock(prefs, key, default):
    value = prefs.get(key)
    if value is None:
        return default
    if value.year < 1900:
        return (value + PRAGUE_LMT).strftime("%H:%M")
    return value.replace(tzinfo=timezone.utc).astimezone(LOCAL).strftime("%H:%M")


def convert_technique(raw):
    (kind, params), = raw.items()
    return {"kind": kind, **({"value": params["_0"]} if "_0" in params else params)}


def convert_planned_set(raw):
    keys = ("reps", "weight", "restSeconds", "rir", "percent1RM", "percentOf", "holdSeconds")
    return {"id": raw["id"], "type": raw["type"], **{k: raw.get(k) for k in keys},
            "techniques": [convert_technique(t) for t in raw.get("techniques", [])]}


def convert_planned_exercise(raw):
    keys = ("sets", "reps", "combo", "defaultRestSeconds", "role", "supersetID")
    plan = raw.get("setPlan")
    return {"id": raw["id"], "name": raw["name"], "muscleGroup": raw.get("muscleGroup", ""), "note": raw.get("note", ""),
            **{k: raw.get(k) for k in keys}, "perSide": raw.get("perSide", False),
            "setPlan": None if plan is None else [convert_planned_set(s) for s in plan]}


def convert_program(raw):
    def convert_day(d):
        return {**{k: d[k] for k in ("weekday", "name", "primaryMuscle", "secondaryMuscle", "isRest")},
                "focusTitle": d.get("focusTitle", ""), "phase": d.get("phase"),
                "exercises": [convert_planned_exercise(e) for e in d.get("exercises", [])]}

    return {"anchorMonday": day(raw["anchorMonday"]),
            "weeks": [{"id": w["id"], "label": w["label"], "focus": w.get("focus", ""),
                       "days": [convert_day(d) for d in w["days"]]} for w in raw["weeks"]]}


def convert_settings(prefs):
    return {
        "colorScheme": prefs.get("gymme_colorScheme", "dark"), "weightUnit": prefs.get("gymme_weightUnit", "kg"),
        "medalTheme": prefs.get("gymme_medalTheme", "default"),
        "showReadiness": prefs.get("gymme_showReadiness", True), "showRank": prefs.get("gymme_showRank", True),
        "exerciseInsertPosition": prefs.get("exerciseInsertPosition", "end"),
        "workoutReminder": {"enabled": prefs.get("gymme_workoutReminderEnabled", False),
                            "time": clock(prefs, "gymme_workoutReminderTime", "15:00")},
        "measurementReminder": {"enabled": prefs.get("gymme_measurementReminderEnabled", False),
                                "time": clock(prefs, "gymme_measurementReminderTime", "07:30")},
        "hasSeenOnboarding": prefs.get("hasSeenOnboarding", False), "workoutCount": prefs.get("gymme_workoutCount", 0),
        "sync": {"enabled": False, "url": "", "token": "", "lastPushAt": None, "lastPullAt": None,
                 "includeSecretsInExport": False},
    }


def convert_baseline(raw):
    if raw is None:
        return None
    keys = ("hrv", "rhr", "sleepDuration", "deepPct", "steps")
    return {**{k: raw.get(k) for k in keys}, "lastUpdated": timestamp(raw["lastUpdated"]),
            "dataPointCount": raw["dataPointCount"]}


# --- Sestavení ---------------------------------------------------------------

def build_state(tables, prefs, backup_name):
    if "gymme_program_v2" not in prefs:
        sys.exit("V nastavení chybí program gymme_program_v2")
    now = iso(datetime.now(timezone.utc))
    source = re.search(r"\d{4}-\d{2}-\d{2}", backup_name)
    return {
        "meta": {"schemaVersion": 1, "createdAt": now, "updatedAt": now, "lastExportAt": None,
                 "migratedFrom": f"ios-{source.group() if source else now[:10]}"},
        "settings": convert_settings(prefs),
        "catalog": convert_catalog(tables),
        "exercises": [convert_exercise(r) for r in tables["ZEXERCISE"]],
        "aliases": prefs.get("gymme_exercise_aliases", {}),
        "program": convert_program(decode(prefs, "gymme_program_v2", None)),
        "dayOverrides": decode(prefs, "gymme_dayoverrides", []),
        "sessions": convert_sessions(tables),
        "bodyStats": [convert_body(r) for r in sorted(tables["ZBODYSTAT"], key=lambda r: (r["ZDATE"], r["ZCREATEDAT"]))],
        "scoreEvents": [{"id": uid(r["ZID"]), "type": r["ZTYPE"], "date": day(r["ZDATE"]), "metadata": r["ZMETADATA"] or ""}
                        for r in sorted(tables["ZSCOREEVENT"], key=lambda r: r["ZDATE"])],
        "readiness": [convert_readiness(r) for r in sorted(tables["ZREADINESSSCORE"], key=lambda r: r["ZDATE"])],
        "healthBaseline": convert_baseline(decode(prefs, "gymme_healthBaseline", None)),
        "oneRepMax": {k: v for k, v in prefs.get("gymme_one_rep_max_v1", {}).items() if v > 0},
        "flags": {k: v for k, v in sorted(prefs.items())
                  if k.startswith("gymme_") and k not in HANDLED_KEYS and isinstance(v, bool)},
    }


def print_summary(state, tables, prefs):
    def period(items):
        return f"{len(items)} ({items[0]['date']} až {items[-1]['date']})" if items else "0"

    entries = [e for s in state["sessions"] for e in s["entries"]]
    set_count = sum(len(e["sets"]) for e in entries)
    print(f"Tréninky: {period(state['sessions'])}\nCviky v trénincích: {len(entries)}\nSérie: {set_count}")
    print(f"Měření těla: {period(state['bodyStats'])}\nPřipravenost: {period(state['readiness'])}")
    print(f"Události skóre: {len(state['scoreEvents'])}\nPřepsané dny: {len(state['dayOverrides'])}")
    print(f"Knihovna cviků: {len(state['exercises'])}\nTýdnů v programu: {len(state['program']['weeks'])}")
    print(f"Ruční maxima 1RM: {len(state['oneRepMax'])}")
    lost = len(tables["ZEXERCISEENTRY"]) - len(entries), len(tables["ZWORKOUTSET"]) - set_count
    if any(lost):
        print(f"POZOR: bez tréninku zůstalo {lost[0]} cviků a {lost[1]} sérií, nepřevedeny")
    skipped = [k for k in sorted(prefs) if k.startswith("gymme_") and k not in HANDLED_KEYS and k not in state["flags"]]
    if skipped:
        print(f"Vynecháno: {', '.join(skipped)}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("backup", type=Path)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    backup = args.backup.resolve()

    tables, prefs = read_tables(backup), read_preferences(backup)
    state = build_state(tables, prefs, backup.name)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
    print_summary(state, tables, prefs)
    print(f"Zapsáno: {args.out}")


if __name__ == "__main__":
    main()
