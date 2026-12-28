// The backgrounds a world has beside the four the rule book prints: one line of its meta, as its subclasses are
// (subclasses.ts), read through the same strict reader whether they come from a file or from the world itself.

import { groundOf, readBackgroundFile, readOwnBackgrounds, type OwnBackground } from "../../shared/rulebook-background.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";

const KEY = "rulebook_backgrounds";

/** The backgrounds this world has of its own, by name. */
export function ownBackgrounds(world: WorldDb): OwnBackground[] {
  const stored = world.getMeta(KEY);
  if (!stored) return [];
  const list = parseJson<unknown>(stored);
  // One that cannot be read any more does not take the others with it.
  return (Array.isArray(list) ? list : []).flatMap((x) => readOwnBackgrounds([x]).backgrounds);
}

/** The world's own background a sheet names, or nothing for one of the book's. */
export const groundIn = (world: WorldDb, id: string | null): OwnBackground | undefined => groundOf(id, () => ownBackgrounds(world));

function write(world: WorldDb, list: OwnBackground[]): void {
  const read = readOwnBackgrounds(list);
  if (read.error) throw new UserError(read.error);
  read.backgrounds.sort((a, b) => a.name.localeCompare(b.name));
  world.setMeta(KEY, JSON.stringify(read.backgrounds));
}

/**
 * Brings files in. All of them are read before any is kept, so one that is wrong leaves the world as it was. One with
 * the id of a background the world has takes its place, which is said back by name.
 */
export function importBackgrounds(world: WorldDb, raw: unknown): { added: string[]; replaced: string[] } {
  const files = Array.isArray(raw) ? raw : [];
  if (files.length === 0 || files.length > 60) throw new UserError("Choose from one to sixty background files.");
  const coming: OwnBackground[] = [];
  for (const f of files) {
    const file = (f && typeof f === "object" ? f : {}) as { name?: unknown; text?: unknown };
    const name = typeof file.name === "string" ? file.name.slice(0, 120) : "A file";
    const { background, error } = readBackgroundFile(typeof file.text === "string" ? file.text : "");
    if (!background) throw new UserError(`${name}: ${error ?? "it could not be read."}`);
    if (coming.some((b) => b.id === background.id)) throw new UserError(`${name}: another of these files holds the same background.`);
    coming.push(background);
  }
  const have = ownBackgrounds(world);
  const replaced = coming.filter((b) => have.some((x) => x.id === b.id)).map((b) => b.name);
  write(world, [...have.filter((x) => !coming.some((b) => b.id === x.id)), ...coming]);
  return { added: coming.map((b) => b.name).filter((n) => !replaced.includes(n)), replaced };
}

/** Takes one out of the world. A sheet that names it keeps the name, and has its feat again if it comes back. */
export function removeBackground(world: WorldDb, id: string): void {
  const have = ownBackgrounds(world);
  if (!have.some((b) => b.id === id)) throw new UserError("This world has no background by that name.", 404);
  write(world, have.filter((b) => b.id !== id));
}
