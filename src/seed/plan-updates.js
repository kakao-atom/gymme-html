// Změny živého plánu, které si appka vlastníka provede sama po otevření nové verze. Nové přidávej na konec,
// použité neupravuj (podruhé se nepoužijí). Repo je veřejné: jen cviky a série, žádné váhy.
//
// Krok: { week, day (pondělí = 1), name: přesný název v plánu, a jedno z:
//   to:  [kategorie, podskupina, [modifikátory], partie nové kategorie]  výměna; bez `sets` zůstanou série
//   add: [...]  přidání za cvik `name` (s before: true před něj), `sets` jsou povinné
//   remove: true  odebrání (ne z supersérie); bez to/add/remove se jen upraví série a `over`
//   sets: [[počet, typ R/T/L/D, { reps, holdSeconds, techniques, … }]], over: { note, perSide, role, … } }
const hold = (seconds, position) => ({ kind: 'hold', seconds, position });

const wallHandstand = (week, holdSeconds) => ({
  week, day: 4, name: 'Mobilita · Kotouč · Výdrž nad hlavou', to: ['Stojka', 'Vlastní váha', ['U zdi'], 'Ramena'],
  sets: [[2, 'R', { holdSeconds }]], over: { note: 'břichem ke zdi · zpevněný střed, tlačit ramena k uším' } });
const facePull = (week, reps) => ({
  week, day: 4, name: 'Rozpažky · Kladky', to: ['Zadní ramena', 'Kladky', ['Face pull']],
  sets: [[3, 'T', { reps, techniques: [hold(2, 'stisk lopatek')] }]], over: { note: 'lano k čelu, lokty vysoko' } });
const ropeWaves = (week, day, name, style) => ({
  week, day, name, add: ['Vlny s lanem', style, [], 'Ramena'], sets: [[4, 'T', { holdSeconds: 20 }]],
  over: { role: 'tertiary', defaultRestSeconds: 40, note: style === 'Střídavě' ? 'ruce na střídačku, rychle' : 'obě ruce najednou, silně' } });

const LAST_OF_DAY = { 1: 'Biceps · Jednoruč · V záklonu', 4: 'Biceps · Kladky' };
/** Břicho na konec pondělí a čtvrtka: předek nebo spodek. */
const frontAbs = (week, day, subgroup, exercise, sets, note = '') => ({
  week, day, name: LAST_OF_DAY[day], add: ['Střed těla', subgroup, [exercise]], sets, over: { role: 'tertiary', defaultRestSeconds: 45, note } });
/** Boky v úterý a pátek na místě dosavadního břicha, role a supersérie zůstanou. */
const sideAbs = (week, day, name, subgroup, exercise, sets, note) => ({
  week, day, name: `Střed těla · Vlastní váha · ${name}`, to: ['Střed těla', subgroup, [exercise]], sets, over: { note } });
const LEANING_CALF = 'multipres · tělo rovně v náklonu dopředu, dole protáhnout';
const EACH_SIDE = 'počet platí na každou stranu';

export const PLAN_UPDATES = [
  {
    id: '2026-12-31-obmena', title: 'obměna doplňků, břicho a nohy',
    steps: [
      // čtvrtek – ramena
      wallHandstand(1, 20), wallHandstand(3, 30), wallHandstand(4, 20),
      { week: 1, day: 4, name: 'Tlaky · Jednoruč · Na ramena, V sedě', to: ['Tlaky', 'Jednoruč', ['Na ramena', 'Ve stoje']],
        over: { note: 've stoje · zpevněný střed a hýždě' } },
      { week: 3, day: 4, name: 'Tlaky · Jednoruč · Na ramena, V sedě', to: ['Tlaky', 'Obouruč', ['Na ramena', 'Ve výpadu', 'Z jištění']],
        sets: [[4, 'T', { reps: '5', techniques: [{ kind: 'explosive' }] }]],
        over: { note: 'klek na jednom koleni, osa na jištění · výbušně nahoru, dole zastavit · po každé sérii vyměnit nohu' } },
      facePull(1, '12'), facePull(4, '15'),
      // lano jednou týdně, nikdy v deload den
      ropeWaves(1, 4, 'Biceps · Kladky', 'Současně'), ropeWaves(2, 5, 'Vis · Vlastní váha', 'Střídavě'),
      ropeWaves(3, 4, 'Biceps · Kladky', 'Střídavě'), ropeWaves(4, 4, 'Biceps · Kladky', 'Současně'),
      // břicho: pondělí a čtvrtek předek nebo spodek, úterý a pátek boky
      frontAbs(1, 1, 'Vlastní váha', 'Přítahy nohou ve visu', [[3, 'T', { reps: '10' }]], 'spodek břicha · bez houpání'),
      frontAbs(1, 4, 'Vlastní váha', 'Hollow body', [[3, 'T', { holdSeconds: 30 }]], 'předek břicha'),
      frontAbs(2, 1, 'Kladky', 'Zkracovačky v kleku', [[3, 'T', { reps: '15' }]], 'předek břicha · rolovat hrudník k pánvi'),
      frontAbs(2, 4, 'Vlastní váha', 'Obrácené zkracovačky', [[2, 'L', { reps: '12' }]], 'spodek břicha · lehce'),
      frontAbs(3, 1, 'Vlastní váha', 'Výjezdy na kruzích', [[3, 'T', { reps: '8' }]], 'předek břicha · neprohýbat bedra'),
      frontAbs(3, 4, 'Vlastní váha', 'Zdvihy natažených nohou ve visu', [[3, 'T', { reps: '8' }]], 'spodek břicha · pomalu dolů'),
      frontAbs(4, 1, 'Vlastní váha', 'Zkracovačky', [[2, 'L', { reps: '15' }]], 'předek břicha · lehce'),
      frontAbs(4, 4, 'Vlastní váha', 'Zvedání nohou na bradlech', [[3, 'T', { reps: '12' }]], 'spodek břicha · ramena dolů, bez houpání'),
      sideAbs(1, 2, 'Hollow body', 'Kotouč', 'Úklony', [[3, 'T', { reps: '12' }]], EACH_SIDE),
      sideAbs(2, 2, 'Kmitání ke kotníkům', 'Vlastní váha', 'Tučňáci', [[2, 'L', { reps: '40' }]], 'střídat strany, počet dohromady'),
      sideAbs(3, 2, 'Kmitání ke kotníkům', 'Vlastní váha', 'Skrčky na straně', [[3, 'T', { reps: '15' }]], EACH_SIDE),
      sideAbs(4, 2, 'Hollow body', 'Kotouč', 'Ruské otočky', [[3, 'T', { reps: '12' }]], EACH_SIDE),
      ...[[1, 'Kladky', 'Pallof press', [[3, 'R', { reps: '10' }]]], [2, 'Vlastní váha', 'Boční plank', [[3, 'R', { holdSeconds: 30 }]]],
        [3, 'Kladky', 'Pallof press', [[3, 'R', { reps: '8' }]]], [4, 'Vlastní váha', 'Boční plank', [[2, 'R', { holdSeconds: 20 }]]]]
        .map(([week, ...rest]) => sideAbs(week, 5, 'Přítahy nohou ve visu', ...rest, EACH_SIDE)),
      // pondělí – hrudník
      { week: 1, day: 1, name: 'Rozpažky · Kladky', to: ['Kliky', 'Vlastní váha', ['Na kruzích']],
        sets: [[3, 'T', { reps: '8', techniques: [hold(2, 'výdrž dole')] }]], over: { note: 'kruhy nízko · nahoře vytočit dlaně dopředu' } },
      { week: 1, day: 1, name: 'Upažování · Jednoruč', to: ['Upažování', 'Kladky'], over: { perSide: true, note: 'jednou rukou, kladka dole' } },
      { week: 2, day: 1, name: 'Rozpažky · Kladky · Vršek', to: ['Rozpažky', 'Kladky', ['Vršek', 'V sedě']] },
      { week: 2, day: 1, name: 'Biceps · Jednoruč', to: ['Biceps', 'Obouruč', ['U zdi']] },
      { week: 2, day: 1, name: 'Triceps · Kladky · Lano', to: ['Triceps', 'Kladky', ['S lehkým protažením']] },
      { week: 4, day: 1, name: 'Biceps · Jednoruč', to: ['Biceps', 'Jednoruč', ['Kladivový']] },
      // úterý – nohy
      { week: 2, day: 2, name: 'Stahování · Kladky · Pullover', to: ['Shyby', 'Front lever', [], 'Záda'], sets: [[2, 'L', { holdSeconds: 15 }]] },
      { week: 3, day: 2, name: 'Výpady · Jednoruč · Dozadu', to: ['Výpady', 'Bulhary v kleci s gumou'] },
      { week: 3, day: 2, name: 'Stahování · Vlastní váha · Podhmat', to: ['Stahování', 'Vlastní váha'], over: { note: 'nadhmatem' } },
      // stroje na nohy v posilovně nejsou: předkopávání a zakopávání jde jen přes kladku a v jednom tréninku jen jedno z nich
      ...[[1, 'Zakopávání · Stroj'], [2, 'Předkopávání · Stroj'], [3, 'Zakopávání · Stroj'], [4, 'Předkopávání · Stroj']]
        .map(([week, name]) => ({ week, day: 2, name, over: { note: 'přes kladku' } })),
      { week: 1, day: 2, name: 'Předkopávání · Stroj', to: ['Hip thrust', 'Multipres'], over: { note: 'nahoře stisknout hýždě' } },
      { week: 2, day: 2, name: 'Zakopávání · Stroj', remove: true },
      { week: 3, day: 2, name: 'Předkopávání · Stroj', to: ['Dřepy', 'Multipres', ['Čelní']], over: { note: 'lokty vysoko, důraz na přední stehna' } },
      { week: 4, day: 2, name: 'Zakopávání · Stroj', to: ['Hip thrust', 'Multipres'], over: { note: 'nahoře stisknout hýždě' } },
      // leg press unese jen málo závaží: lehčí týdny pomalu, silový týden dřep v multipresu
      ...[1, 2, 4].map((week) => ({ week, day: 5, name: 'Leg press · Stroj', over: { note: 'málo závaží, proto 3 s dolů a dole zastavit' } })),
      { week: 3, day: 5, name: 'Leg press · Stroj', to: ['Dřepy', 'Multipres'], over: { note: 'nohy víc vpředu, plynule' } },
      // lýtka: základ je multipres v náklonu, k tomu oslí výpony a jednoručky
      ...[1, 3, 4].map((week) => ({
        week, day: 2, name: 'Lýtka · Stroj · Ve stoje', over: { note: `${LEANING_CALF}${week === 1 ? ' · na konci 20 s na špičkách' : ''}` } })),
      { week: 2, day: 2, name: 'Lýtka · Stroj · Ve stoje', to: ['Lýtka', 'Vlastní váha', ['Oslí výpony']], over: { note: 'předklon s oporou rukou, plný rozsah' } },
      ...[1, 3].map((week) => ({ week, day: 5, name: 'Lýtka · Stroj · V sedě', to: ['Lýtka', 'Stroj', ['Ve stoje']], over: { note: LEANING_CALF } })),
      { week: 2, day: 5, name: 'Lýtka · Stroj · V sedě', to: ['Lýtka', 'Jednoruč', ['Ve stoje']], over: { note: 'špičky na kotouči, nahoře zastavit' } },
      { week: 4, day: 5, name: 'Lýtka · Stroj · V sedě', to: ['Lýtka', 'Vlastní váha', ['Oslí výpony']], over: { note: 'předklon s oporou rukou, plný rozsah' } },
      // pátek – záda
      { week: 1, day: 5, name: 'Přítahy · Jednoruč · S oporou hrudníku', to: ['Přítahy', 'Vlastní váha', ['Na kruzích']],
        over: { note: 'tělo rovné, čím níž kruhy, tím těžší' } },
      ...[[1, 10], [3, 15]].map(([week, holdSeconds]) => ({
        week, day: 5, name: 'Vis · Vlastní váha', to: ['Shyby', 'Front lever', [], 'Záda'], sets: [[3, 'T', { holdSeconds }]],
        over: { defaultRestSeconds: 60, note: 'lehčí verze: pokrčená jedna noha nebo obě' } })),
    ],
  },
  {
    id: '2026-12-31-koleno', title: 'cvik na koleno',
    steps: [[1, [[3, 'T', { reps: '10' }]]], [2, [[2, 'L', { reps: '8' }]]], [3, [[3, 'T', { reps: '10' }]]], [4, [[3, 'T', { reps: '12' }]]]]
      .map(([week, sets]) => ({
        week, day: 2, name: 'Mrtvé tahy · Obouruč · Rumunské', add: ['Dřepy', 'Vlastní váha', ['Z kotouče s dotykem paty']], sets,
        over: { role: 'tertiary', defaultRestSeconds: 45, perSide: true,
          note: 'jedna noha na kotouči, půldřep · patou druhé se jen dotknout země před kotoučem · koleno nad špičkou, pomalu dolů' } })),
  },
  {
    id: '2026-12-31-spodni-zada', title: 'rozhýbání spodních zad',
    steps: [1, 2, 3, 4].flatMap((week) => [
      [2, 'Kočka a kráva', [[1, 'R', { reps: '10' }]], 'pomalu, s dechem · jen rozhýbat, nic netlačit'],
      [2, 'Bird dog', [[2, 'R', { reps: '6', techniques: [hold(5, 'výdrž')] }]], `opačná ruka a noha, bedra se nehýbou · ${EACH_SIDE}`],
      [5, 'Protažení kyčlí v kleku', [[2, 'R', { holdSeconds: 30 }]], 'podsadit pánev, stisknout hýždě · každou sérii druhá strana'],
      [5, 'Most', [[2, 'R', { reps: '10', techniques: [hold(2, 'výdrž nahoře')] }]], 'zvedat hýžděmi, neprohýbat bedra'],
    ].map(([day, exercise, sets, note]) => ({
      week, day, before: true, add: ['Spodní záda', 'Vlastní váha', [exercise], 'Záda'], sets,
      name: day === 2 ? 'Dřepy · Vlastní váha · U zdi' : `Střed těla · ${week % 2 ? 'Kladky · Pallof press' : 'Vlastní váha · Boční plank'}`,
      over: { role: 'activation', defaultRestSeconds: 15, note } }))),
  },
];
