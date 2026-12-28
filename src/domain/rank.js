// Zdroj: Gymme/Models/RankSystem.swift
const RANKS = [
  { key: 'couchPotato', minScore: 0, color: '#6b7280', names: { default: 'Gaučový povaleč', starwars: 'Jar Jar Binks', knight: 'Panoš' } },
  { key: 'mortal', minScore: 300, color: '#94a3b8', names: { default: 'Smrtelník', starwars: 'Stormtrooper', knight: 'Zbrojnoš' } },
  { key: 'adept', minScore: 700, color: '#cd7f32', names: { default: 'Adept', starwars: 'Han Solo', knight: 'Rytíř' } },
  { key: 'grinder', minScore: 1300, color: '#64748b', names: { default: 'Dříč', starwars: 'Obi-Wan Kenobi', knight: 'Rytíř řádu' } },
  { key: 'machine', minScore: 2200, color: '#eab308', names: { default: 'Mašina', starwars: 'Darth Vader', knight: 'Paladin' } },
  { key: 'god', minScore: 3500, color: '#c8f542', names: { default: 'Bůh', starwars: 'Yoda', knight: 'Král' } },
];
export const MEDAL_THEMES = { default: 'Výchozí', starwars: 'Star Wars', knight: 'Rytířské' };

export const rankFor = (score) => RANKS.findLast((rank) => score >= rank.minScore) ?? RANKS[0];
export const rankName = (rank, theme) => rank.names[theme] ?? rank.names.default;

export function rankProgress(score) {
  const rank = rankFor(score);
  const next = RANKS[RANKS.indexOf(rank) + 1];
  if (!next) return { ratio: 1, missing: null };
  return { ratio: Math.min(1, (score - rank.minScore) / (next.minScore - rank.minScore)), missing: next.minScore - score };
}

/** Sezóna = kalendářní čtvrtletí; `end` už do ní nepatří. */
export function seasonOf(day) {
  const year = Number(day.slice(0, 4));
  const quarter = Math.floor((Number(day.slice(5, 7)) - 1) / 3);
  const firstOf = (index) => new Date(Date.UTC(year, index * 3, 1)).toISOString().slice(0, 10);
  return { name: `Q${quarter + 1} ${year}`, start: firstOf(quarter), end: firstOf(quarter + 1) };
}
