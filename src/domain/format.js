// Zdroj: Gymme/Models/PlanModels.swift (LoadAdvisor.format)
/** Jedno desetinné místo jako `%.1f` ve Swiftu: přesná půlka (…,25 a …,75) se zaokrouhlí na sudou číslici. */
export function fixed1(value) {
  const isTie = Number.isInteger(value * 4) && !Number.isInteger(value * 2);
  if (!isTie) return value.toFixed(1);
  const lower = Math.floor(value * 10);
  return ((lower % 2 === 0 ? lower : lower + 1) / 10).toFixed(1);
}

/** 82.5 → „82,5“, 80 → „80“ */
export const formatWeight = (weight) => (Number.isInteger(weight) ? String(weight) : fixed1(weight).replace('.', ','));

/** „82,5“ → 82.5; prázdné nebo nesmysl → null */
export function parseNumber(text) {
  const cleaned = String(text ?? '').trim().replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(cleaned) ? Number(cleaned) : null;
}
