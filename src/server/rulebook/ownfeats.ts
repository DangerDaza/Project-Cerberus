// The feats a world has beside those the rule book prints: one line of its meta, as its backgrounds are
// (backgrounds.ts), read through the same strict reader whether they come from a file or from the world itself.

import type { Character } from "../../shared/rulebook-levels.ts";
import { OWN_FEAT, readFeatFile, readOwnFeats, type OwnFeat } from "../../shared/rulebook-own-feat.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { partsOf } from "../../shared/rulebook-multi.ts";

const KEY = "rulebook_feats";

/** The feats this world has of its own, by name. */
export function ownFeats(world: WorldDb): OwnFeat[] {
  const stored = world.getMeta(KEY);
  if (!stored) return [];
  const list = parseJson<unknown>(stored);
  // One that cannot be read any more does not take the others with it.
  return (Array.isArray(list) ? list : []).flatMap((x) => readOwnFeats([x]).feats);
}

/** Those of them a sheet names, from a level, a species, an invocation or its class. */
export function featsNamed(c: Character, own: () => readonly OwnFeat[]): readonly OwnFeat[] {
  const named = new Set<string>(
    [c.born?.feat, ...partsOf(c).flatMap((p) => [...Object.values(p.choices?.feats ?? {}).map((t) => t?.id), ...Object.values(p.feats ?? {}).map((b) => b?.feat), ...(p.choices?.picks?.style ?? [])])].filter((id): id is string => id?.startsWith(`${OWN_FEAT}:`) ?? false),
  );
  return named.size === 0 ? [] : own().filter((f) => named.has(`${OWN_FEAT}:${f.id}`));
}

function write(world: WorldDb, list: OwnFeat[]): void {
  const read = readOwnFeats(list);
  if (read.error) throw new UserError(read.error);
  read.feats.sort((a, b) => a.name.localeCompare(b.name));
  world.setMeta(KEY, JSON.stringify(read.feats));
}

/**
 * Brings files in. All of them are read before any is kept, so one that is wrong leaves the world as it was. One with
 * the id of a feat the world has takes its place, which is said back by name.
 */
export function importFeats(world: WorldDb, raw: unknown): { added: string[]; replaced: string[] } {
  const files = Array.isArray(raw) ? raw : [];
  if (files.length === 0 || files.length > 120) throw new UserError("Choose from one to a hundred and twenty feat files.");
  const coming: OwnFeat[] = [];
  for (const f of files) {
    const file = (f && typeof f === "object" ? f : {}) as { name?: unknown; text?: unknown };
    const name = typeof file.name === "string" ? file.name.slice(0, 120) : "A file";
    const { feat, error } = readFeatFile(typeof file.text === "string" ? file.text : "");
    if (!feat) throw new UserError(`${name}: ${error ?? "it could not be read."}`);
    if (coming.some((x) => x.id === feat.id)) throw new UserError(`${name}: another of these files holds the same feat.`);
    coming.push(feat);
  }
  const have = ownFeats(world);
  const replaced = coming.filter((f) => have.some((x) => x.id === f.id)).map((f) => f.name);
  write(world, [...have.filter((x) => !coming.some((f) => f.id === x.id)), ...coming]);
  return { added: coming.map((f) => f.name).filter((n) => !replaced.includes(n)), replaced };
}

/** Takes one out of the world. A sheet that names it keeps the name, and has it again if it comes back. */
export function removeFeat(world: WorldDb, id: string): void {
  const have = ownFeats(world);
  if (!have.some((f) => f.id === id)) throw new UserError("This world has no feat by that name.", 404);
  write(world, have.filter((f) => f.id !== id));
}
