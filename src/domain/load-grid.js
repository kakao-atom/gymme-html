// Váhy, které jdou v posilovně opravdu naložit. Web se tu záměrně liší od iOS (tam krok 2,5 nebo 1 kg podle partie).
const TOLERANCE = 1e-6;
/** Od téhle váhy mají kladky a stroje větší krok. */
const STACK_LIMIT_KG = 50;
const PAIR_OF_BIG_PLATES = 5; // 2,5 kg na každou stranu
const PAIR_OF_SMALL_PLATES = 3; // 1,5 kg na každou stranu

const floorTo = (weight, step) => Math.floor(weight / step + TOLERANCE) * step;
const stepped = (step) => (weight) => Math.max(step, floorTo(weight, step));

/** Osa a stejné kotouče na obou stranách: násobky 2,5 kg, k tomu nejvýš jeden pár po 1,5 kg. */
const barbell = (bar) => (weight) => {
  const plates = Math.max(0, weight - bar);
  const big = floorTo(plates, PAIR_OF_BIG_PLATES);
  return bar + big + (plates - big + TOLERANCE >= PAIR_OF_SMALL_PLATES ? PAIR_OF_SMALL_PLATES : 0);
};
const stack = (weight) => stepped(weight + TOLERANCE >= STACK_LIMIT_KG ? 5 : 2.5)(weight);

const DEFAULT_GRID = stepped(2.5);
/** Tyhle dvě jednoručky v posilovně neváží stejně (rozdíl asi 3 kg), jako dvojice se nedají použít. Jednou rukou ano. */
const UNEVEN_PAIRS_KG = [25];
const ONE_HANDED = /Jednou rukou/;
const isUnevenPair = (weight) => UNEVEN_PAIRS_KG.some((uneven) => Math.abs(uneven - weight) < TOLERANCE);
const pair = (weight) => {
  const rounded = DEFAULT_GRID(weight);
  return isUnevenPair(rounded) ? DEFAULT_GRID(rounded - 2.5) : rounded;
};
// Cviky, u kterých název neříká, na čem se cvičí: skullcrusher na EZ ose.
const NAMED_GRIDS = [[/Skullcrusher/, barbell(8)], [ONE_HANDED, DEFAULT_GRID]];
// Rozhoduje první shoda s podskupinou cviku.
const GRIDS = [
  [/\bEZ\b/, barbell(8)],
  [/kladk|lano|stroj|skotovka/i, stack],
  [/jednoruč/i, pair],
  [/obouruč|multipres/i, barbell(20)],
];
/** Název je „Kategorie · Podskupina · Modifikátory“, starší názvy podskupinu nemají. */
function gridOf(exerciseName) {
  const named = NAMED_GRIDS.find(([pattern]) => pattern.test(exerciseName));
  if (named) return named[1];
  const equipment = exerciseName.split(' · ')[1] ?? exerciseName;
  return GRIDS.find(([pattern]) => pattern.test(equipment))?.[1] ?? DEFAULT_GRID;
}

/** Nejbližší možná váha dolů, nejméně prázdná osa nebo nejlehčí závaží. */
export const roundLoad = (weight, exerciseName) => gridOf(exerciseName)(weight);

/** Dříve zacvičená nebo zadaná váha k návrhu: jiná než nepoužitelná dvojice zůstane, jak je. */
export const usableLoad = (weight, exerciseName) => (
  weight != null && isUnevenPair(weight) ? roundLoad(weight, exerciseName) : weight);

const SEARCH_STEP_KG = 0.5;
/** Nejbližší vyšší váha, kterou jde naložit. */
export function nextLoad(weight, exerciseName) {
  const round = gridOf(exerciseName);
  let candidate = weight;
  while (round(candidate) <= weight + TOLERANCE) candidate += SEARCH_STEP_KG;
  return round(candidate);
}
