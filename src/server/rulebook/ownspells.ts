// The spells a world has beside the ones the rule book prints (docs/rulebook.md R200): one line of its meta, as its
// backgrounds are (backgrounds.ts), read through the same strict reader whether they come from a file or from the
// world itself.
//
// What a spell does is asked by its name from everywhere, so the world a request is for is known for as long as the
// request lasts, with everything it sets going. Two worlds that are asked for at once never see each other's spells.

import { AsyncLocalStorage } from "node:async_hooks";
import { ownKey, ownSpellsNow, setOwnSpells } from "../../shared/rulebook-own-now.ts";
import { ownSpellFile, readOwnSpell, readOwnSpellFile, SPELLS_MOST, type OwnSpell } from "../../shared/rulebook-own-spell.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { bookSpell } from "./library.ts";

const KEY = "rulebook_spells";
const NONE: readonly OwnSpell[] = [];

const read = new WeakMap<WorldDb, { stored: string; spells: readonly OwnSpell[] }>();
/** The spells this world has of its own, by level and name. */
export function ownSpells(world: WorldDb): readonly OwnSpell[] {
  const stored = world.getMeta(KEY);
  if (!stored) return NONE;
  const kept = read.get(world);
  if (kept?.stored === stored) return kept.spells;
  const list = parseJson<unknown>(stored);
  // One that cannot be read any more does not take the others with it.
  const spells = (Array.isArray(list) ? list : []).flatMap((x) => readOwnSpell(x).spell ?? []);
  read.set(world, { stored, spells });
  return spells;
}

const playing = new AsyncLocalStorage<WorldDb>();
setOwnSpells(() => {
  const world = playing.getStore();
  return world ? ownSpells(world) : NONE;
});
/** Everything done in here, and everything it sets going, is of this world. */
export const inWorld = <T>(world: WorldDb, work: () => T): T => playing.run(world, work);
/** From here on this world is the one that is played: for tests and tools, which have no request. */
export const enterWorld = (world: WorldDb): void => playing.enterWith(world);
export { ownSpellsNow };

/**
 * Brings files in. All of them are read before any is kept, so one that is wrong leaves the world as it was. One with
 * the id of a spell the world has takes its place, which is said back by name.
 */
export function importSpells(world: WorldDb, raw: unknown): { added: string[]; replaced: string[] } {
  const files = Array.isArray(raw) ? raw : [];
  if (files.length === 0 || files.length > 100) throw new UserError("Choose from one to a hundred spell files.");
  const have = ownSpells(world);
  const coming: OwnSpell[] = [];
  for (const f of files) {
    const file = (f && typeof f === "object" ? f : {}) as { name?: unknown; text?: unknown };
    const name = typeof file.name === "string" ? file.name.slice(0, 120) : "A file";
    const { spell, error } = readOwnSpellFile(typeof file.text === "string" ? file.text : "");
    if (!spell) throw new UserError(`${name}: ${error ?? "it could not be read."}`);
    if (bookSpell(spell.name)) throw new UserError(`${name}: the rule book has a spell called ${spell.name} already.`);
    if (coming.some((s) => s.id === spell.id || ownKey(s.name) === ownKey(spell.name))) throw new UserError(`${name}: another of these files holds the same spell.`);
    if (have.some((s) => s.id !== spell.id && ownKey(s.name) === ownKey(spell.name))) throw new UserError(`${name}: this world has another spell called ${spell.name}.`);
    coming.push(spell);
  }
  const all = [...have.filter((x) => !coming.some((s) => s.id === x.id)), ...coming];
  if (all.length > SPELLS_MOST) throw new UserError(`A world holds at most ${SPELLS_MOST} spells of its own.`);
  write(world, all);
  const replaced = coming.filter((s) => have.some((x) => x.id === s.id)).map((s) => s.name);
  return { added: coming.map((s) => s.name).filter((n) => !replaced.includes(n)), replaced };
}

function write(world: WorldDb, list: readonly OwnSpell[]): void {
  const sorted = [...list].sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  // Kept as a file has them, so that what is read back went through the same door.
  world.setMeta(KEY, JSON.stringify(sorted.map((s) => (JSON.parse(ownSpellFile(s)) as { spell: unknown }).spell)));
}

/** Takes one out of the world. */
export function removeSpell(world: WorldDb, id: string): void {
  const have = ownSpells(world);
  if (!have.some((s) => s.id === id)) throw new UserError("This world has no spell by that name.", 404);
  write(world, have.filter((s) => s.id !== id));
}
