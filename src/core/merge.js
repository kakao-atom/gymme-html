// Slučování dat z víc zařízení. Porovná zdejší stav i stav z tabulky s poslední společnou verzí
// a spojí změny po záznamech, takže se dva telefony nepřepíšou.
const PERSONAL = ['sessions', 'bodyStats', 'scoreEvents', 'readiness'];
const isObject = (value) => typeof value === 'object' && value !== null;

export function isSame(a, b) {
  if (a === b) return true;
  if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && isSame(a[key], b[key]));
}

/**
 * Jedna hodnota proti společné verzi. undefined = chybí. Kdo ji nezměnil, ustoupí.
 * Změněná na obou stranách: úprava má přednost před smazáním, jinak rozhodne `resolve`.
 */
function mergeValue(base, local, remote, resolve) {
  if (isSame(local, remote) || isSame(local, base)) return remote;
  if (isSame(remote, base)) return local;
  if (local === undefined) return remote;
  return remote === undefined ? local : resolve(base, local, remote);
}

function mergeList(base = [], local, remote, resolve, key = 'id') {
  const [bases, locals, remotes] = [base, local, remote].map((items) => new Map(items.map((item) => [item[key], item])));
  return [...new Set([...remotes.keys(), ...locals.keys()])]
    .map((id) => mergeValue(bases.get(id), locals.get(id), remotes.get(id), resolve)).filter((item) => item !== undefined);
}

function mergeMap(base, local, remote, resolve) {
  return Object.fromEntries([...new Set([...Object.keys(remote ?? {}), ...Object.keys(local ?? {})])]
    .map((key) => [key, mergeValue(base?.[key], local?.[key], remote?.[key], resolve)]).filter(([, value]) => value !== undefined));
}

const isLater = (a, b) => (a ?? '') > (b ?? '');
/** Série: rozhoduje čas její vlastní úpravy, bez něj novější stav. */
const newerSet = (pick) => (base, local, remote) => (
  local.updatedAt === remote.updatedAt ? pick(base, local, remote) : isLater(local.updatedAt, remote.updatedAt) ? local : remote);

const mergeEntry = (pick) => (base, local, remote) => (
  { ...pick(base, local, remote), sets: mergeList(base?.sets, local.sets, remote.sets, newerSet(pick)) });

const reorder = (entries) => entries.toSorted((a, b) => a.orderIndex - b.orderIndex).map((entry, orderIndex) => (
  entry.orderIndex === orderIndex ? entry : { ...entry, orderIndex }));

const mergeSession = (pick) => (base, local, remote) => ({
  ...pick(base, local, remote), finishedAt: local.finishedAt ?? remote.finishedAt,
  entries: reorder(mergeList(base?.entries, local.entries, remote.entries, mergeEntry(pick))) });

/** Doplní prázdné hodnoty novějšího měření z toho staršího. */
function mergeStat(a, b) {
  const [older, newer] = isLater(a.createdAt, b.createdAt) ? [b, a] : [a, b];
  return { ...newer, weight: newer.weight ?? older.weight, waist: newer.waist ?? older.waist, note: newer.note ?? older.note };
}

/**
 * Dva záznamy téhož člověka a dne, které vznikly na různých zařízeních, spojí do jednoho.
 * Dvojice, která už na některé straně existuje vedle sebe, je záměr a zůstane. Vyhraje menší ID, aby všude vyšlo stejně.
 */
function foldTwins(items, sides, keyOf, join) {
  const known = sides.map((side) => new Set((side ?? []).map((item) => item.id)));
  const areApart = (a, b) => known.some((ids) => ids.has(a.id) && ids.has(b.id));
  const groups = new Map();
  items.forEach((item) => {
    const group = groups.get(keyOf(item)) ?? [];
    const index = group.findIndex((other) => !areApart(other, item));
    const next = index === -1 ? [...group, item]
      : group.with(index, { ...join(group[index], item), id: [group[index].id, item.id].sort()[0] });
    groups.set(keyOf(item), next);
  });
  return [...groups.values()].flat();
}
const byDay = (item) => `${item.personId}|${item.date}`;
const byEvent = (item) => `${byDay(item)}|${item.type}|${item.metadata ?? ''}`;

/** Cviky a řádky knihovny se stejným názvem založené na dvou místech: zůstane ten z tabulky. */
const uniqueNames = (items) => items.filter((item, index) => items.findIndex((other) => other.name === item.name) === index);

/** Cílové váhy a hodnocení cviků jsou nepovinné; úprava jednoho cviku nepřepíše ostatní. */
function mergeOptional(key, bases, locals, remotes, pick) {
  const [base, local, remote] = [bases, locals, remotes].map((state) => state?.[key]);
  if (!local && !remote) return {};
  return { [key]: mergeMap(base, local, remote, (old, mine, theirs) => mergeMap(old, mine, theirs, pick)) };
}

function mergePersonal(base, local, remote, pick) {
  const list = (key, resolve) => mergeList(base?.[key], local[key], remote[key], resolve);
  const sides = (key) => [base?.[key], local[key], remote[key]];
  const joinSessions = (a, b) => mergeSession((_, x, y) => (a.finishedAt && !b.finishedAt ? x : y))(null, a, b);
  return {
    sessions: foldTwins(list('sessions', mergeSession(pick)), sides('sessions'), byDay, joinSessions),
    bodyStats: foldTwins(list('bodyStats', pick), sides('bodyStats'), byDay, mergeStat),
    readiness: foldTwins(list('readiness', pick), sides('readiness'), byDay, (a, b) => (isLater(a.createdAt, b.createdAt) ? a : b)),
    scoreEvents: foldTwins(list('scoreEvents', pick), sides('scoreEvents'), byEvent, (a) => a),
    oneRepMax: mergeMap(base?.oneRepMax, local.oneRepMax, remote.oneRepMax, (old, mine, theirs) => mergeMap(old, mine, theirs, pick)),
    healthBaseline: mergeMap(base?.healthBaseline, local.healthBaseline, remote.healthBaseline, pick),
    ...mergeOptional('weightTargets', base, local, remote, pick), ...mergeOptional('exerciseRatings', base, local, remote, pick),
  };
}

const content = ({ meta, settings, ...data }) => data;
const byId = (items) => items.toSorted((a, b) => String(a.id).localeCompare(String(b.id)));
/** Stejný obsah bez ohledu na pořadí záznamů. */
const hasSameContent = (a, b) => isSame(...[a, b].map((state) => ({
  ...content(state), ...Object.fromEntries(PERSONAL.map((key) => [key, byId(state[key])])) })));

/** Čas verze: bez rozdílu proti tabulce její, jinak novější než obě. */
function finalize(merged, local, remote, now) {
  if (hasSameContent(merged, remote)) return { ...merged, meta: { ...local.meta, updatedAt: remote.meta.updatedAt } };
  const latest = Math.max(now.getTime(), Date.parse(local.meta.updatedAt ?? 0) + 1, Date.parse(remote.meta.updatedAt ?? 0) + 1);
  return { ...merged, meta: { ...local.meta, updatedAt: new Date(latest).toISOString() } };
}

/** base = poslední společná verze, null = není. Nastavení zůstává z tohoto zařízení. */
export function mergeStates(base, local, remote, now = new Date()) {
  const isLocalNewer = isLater(local.meta.updatedAt, remote.meta.updatedAt);
  const pick = (_, mine, theirs) => (isLocalNewer ? mine : theirs);
  const list = (key, id) => mergeList(base?.[key], local[key], remote[key], pick, id);
  const { categories, subgroups, modifiers } = remote.catalog;
  const catalogList = (key) => mergeList(base?.catalog[key], local.catalog[key], remote.catalog[key], pick);
  const merged = {
    ...remote, settings: local.settings, people: list('people'), ...mergePersonal(base, local, remote, pick),
    catalog: { ...remote.catalog, ...(categories && subgroups && modifiers
      ? { categories: catalogList('categories'), subgroups: catalogList('subgroups'), modifiers: catalogList('modifiers') } : {}) },
    exercises: uniqueNames(list('exercises')), dayOverrides: list('dayOverrides', 'dateString'),
    program: mergeValue(base?.program, local.program, remote.program, pick),
    aliases: mergeMap(base?.aliases, local.aliases, remote.aliases, pick), flags: mergeMap(base?.flags, local.flags, remote.flags, pick),
  };
  return finalize(merged, local, remote, now);
}

const hasData = (state, personId) => PERSONAL.some((key) => state[key].some((item) => item.personId === personId))
  || Object.keys(state.oneRepMax[personId] ?? {}).length > 0;

/**
 * Data, která nemají společnou verzi (nový telefon, ztracený záznam synchronizace):
 * společné věci platí z tabulky, záznamy lidí se přidají. Člověk bez záznamů se nepřenáší.
 */
export function connectStates(local, remote, now = new Date()) {
  const known = new Set(remote.people.map((person) => person.id));
  const names = new Set(remote.people.map((person) => person.name));
  const added = local.people.filter((person) => !known.has(person.id) && hasData(local, person.id))
    .map((person) => (names.has(person.name) ? { ...person, name: `${person.name} (2)` } : person));
  const people = [...remote.people, ...added];
  const kept = new Set(people.map((person) => person.id));
  const onlyKept = (map) => Object.fromEntries(Object.entries(map).filter(([personId]) => kept.has(personId)));
  const mine = { ...local, oneRepMax: onlyKept(local.oneRepMax), healthBaseline: onlyKept(local.healthBaseline),
    ...(local.weightTargets ? { weightTargets: onlyKept(local.weightTargets) } : {}),
    ...(local.exerciseRatings ? { exerciseRatings: onlyKept(local.exerciseRatings) } : {}) };
  const isLocalNewer = isLater(local.meta.updatedAt, remote.meta.updatedAt);
  const pick = (_, a, b) => (isLocalNewer ? a : b);
  const merged = {
    ...remote, settings: local.settings, people, ...mergePersonal(null, mine, remote, pick),
    exercises: uniqueNames([...remote.exercises, ...local.exercises.filter((exercise) => !remote.exercises.some((other) => other.id === exercise.id))]),
  };
  // knihovna nového telefonu je jen výchozí sada; přidat stojí za to jen cviky, které v tabulce chybí a používají se
  const used = new Set(merged.sessions.flatMap((session) => session.entries.map((entry) => entry.exerciseName)));
  const remoteIds = new Set(remote.exercises.map((exercise) => exercise.id));
  return finalize({ ...merged, exercises: merged.exercises.filter((exercise) => remoteIds.has(exercise.id) || used.has(exercise.name)) }, local, remote, now);
}
