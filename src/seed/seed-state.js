// Zdroj: Gymme/Services/SeedData.swift (insertIfNeeded), ExerciseMigrationService.swift (seedLibraryForFreshInstall)
import { createEmptyState } from '../core/state.js';
import { createCatalog, libraryExercise, resolveSpec } from '../domain/catalog.js';
import { createProgram, ensureProgramCatalog } from './four-week-program.js';
import { KNOWN_NAMES } from './known-names.js';

/** Stav pro nový prohlížeč: katalog, knihovna a výchozí program, žádná historie. */
export function createSeedState(now = new Date()) {
  const empty = { ...createEmptyState(now), catalog: createCatalog() };
  const withLibrary = Object.entries(KNOWN_NAMES).reduce((state, [name, [category, subgroup, modifiers]]) => {
    const { catalog, combo } = resolveSpec(state.catalog, { category, subgroup, modifiers });
    const added = libraryExercise({ ...state, catalog }, combo);
    return { ...added.state, aliases: { ...added.state.aliases, [name]: added.exercise.name } };
  }, empty);
  const catalog = ensureProgramCatalog(withLibrary.catalog);
  return { ...withLibrary, catalog, program: createProgram(catalog) };
}
