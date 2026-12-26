// The species a world makes for itself, beside the rule book's nine.
//
// They are one line of the world's meta, as the rule book's switch is, so a
// world's file gains no table and an older Cerberus opens it as before and
// simply does not show them. The app ships none: a world's species are
// whatever its maker writes here.

import { readOwnSpecies, type OwnSpecies } from "../../shared/rulebook-levels.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { srd, type Rulebook } from "./library.ts";

const SPECIES_KEY = "rulebook_species";

const bookIds = (book: Rulebook): string[] => book.ofKind("species").map((e) => e.id);

/** The species this world made for itself. A world that has none, or whose line cannot be read, has an empty list. */
export function ownSpecies(world: WorldDb, book: Rulebook = srd()): OwnSpecies[] {
  const stored = world.getMeta(SPECIES_KEY);
  if (!stored) return [];
  const read = readOwnSpecies(parseJson<unknown>(stored) ?? [], bookIds(book));
  return read.error ? [] : read.species;
}

/** Writes the whole list. Says in plain words what is wrong with it, and then changes nothing. */
export function setOwnSpecies(world: WorldDb, raw: unknown, book: Rulebook = srd()): OwnSpecies[] {
  const read = readOwnSpecies(raw, bookIds(book));
  if (read.error) throw new UserError(read.error);
  world.setMeta(SPECIES_KEY, JSON.stringify(read.species));
  return read.species;
}
