// The subclasses a world has beside the one the rule book prints for each class.
//
// Like a world's species they are one line of its meta, so a world's file gains no table and an older Cerberus opens it
// as before. The app ships none. Each is read through the same strict reader whether it comes from a file, from the
// page or from the world itself (src/shared/rulebook-subclass.ts), and nothing in one is ever run.

import { readOwnSubclasses, readSubclassFile, type OwnSubclass } from "../../shared/rulebook-subclass.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { srd, type Rulebook } from "./library.ts";

const KEY = "rulebook_subclasses";

/** The subclasses this world has of its own, by class and then by name. */
export function ownSubclasses(world: WorldDb): OwnSubclass[] {
  const stored = world.getMeta(KEY);
  if (!stored) return [];
  const list = parseJson<unknown>(stored);
  // One that cannot be read any more does not take the others with it.
  return (Array.isArray(list) ? list : []).flatMap((x) => readOwnSubclasses([x]).subclasses);
}

/** Every spell one names has to be one of the rule book's: a sheet can hold no other. */
function checkSpells(s: OwnSubclass, book: Rulebook): void {
  const names = new Set(book.ofKind("spell").map((e) => e.name.toLowerCase()));
  const all = [...(s.casting?.with ?? []), ...s.features.flatMap((f) => (f.gives?.spells ?? []).flatMap(([, list]) => list))];
  const missing = all.find((n) => !names.has(n.toLowerCase()));
  if (missing) throw new UserError(`${s.name}: "${missing}" is not a spell of the rule book, and a sheet holds only those.`);
}

function write(world: WorldDb, list: OwnSubclass[]): OwnSubclass[] {
  const read = readOwnSubclasses(list);
  if (read.error) throw new UserError(read.error);
  read.subclasses.sort((a, b) => a.cls.localeCompare(b.cls) || a.name.localeCompare(b.name));
  world.setMeta(KEY, JSON.stringify(read.subclasses));
  return read.subclasses;
}

/**
 * Brings files in. All of them are read before any is kept, so one that is wrong leaves the world as it was. One with
 * the id of a subclass the world has takes its place, which is said back by name, and those who took it play by the new one.
 */
export function importSubclasses(world: WorldDb, raw: unknown, book: Rulebook = srd()): { added: string[]; replaced: string[] } {
  const files = Array.isArray(raw) ? raw : [];
  if (files.length === 0 || files.length > 60) throw new UserError("Choose from one to sixty subclass files.");
  const coming: OwnSubclass[] = [];
  for (const f of files) {
    const file = (f && typeof f === "object" ? f : {}) as { name?: unknown; text?: unknown };
    const name = typeof file.name === "string" ? file.name.slice(0, 120) : "A file";
    const read = readSubclassFile(typeof file.text === "string" ? file.text : "");
    if (!read.subclass) throw new UserError(`${name}: ${read.error ?? "it could not be read."}`);
    checkSpells(read.subclass, book);
    if (coming.some((s) => s.id === read.subclass!.id)) throw new UserError(`${name}: another of these files holds the same subclass.`);
    coming.push(read.subclass);
  }
  const have = ownSubclasses(world);
  const replaced = coming.filter((s) => have.some((x) => x.id === s.id)).map((s) => s.name);
  write(world, [...have.filter((x) => !coming.some((s) => s.id === x.id)), ...coming]);
  return { added: coming.map((s) => s.name).filter((n) => !replaced.includes(n)), replaced };
}

/** Takes one out of the world. A sheet that names it keeps the name, and has it again if it comes back. */
export function removeSubclass(world: WorldDb, id: string): void {
  const have = ownSubclasses(world);
  if (!have.some((s) => s.id === id)) throw new UserError("This world has no subclass by that name.", 404);
  write(world, have.filter((s) => s.id !== id));
}
