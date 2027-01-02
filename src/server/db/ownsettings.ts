// The settings a world has of its own.
//
// How a story is written, what is kept from it and what goes on in it is set
// for each world by itself, and is kept in that world's own file, so it goes
// along when the world is backed up, moved or brought back. What belongs to
// Cerberus itself stays with this PC (appdb.ts): the AI connections with their
// keys, the look, the voices and the way to draw, other devices, backups.
//
// A world holds only what was set in it. Whatever it does not hold is as
// Cerberus has it, which is how everything stood when settings were still one
// set for all worlds: so a world from before then plays on exactly as it did.

import { parseJson, type WorldDb } from "./worlddb.ts";

const KEY = "settings";

/** Every setting a world can have of its own, by the name it is kept under. */
export const OF_A_WORLD: ReadonlySet<string> = new Set([
  "job.narrator",
  "job.noteTaker",
  "job.tracker",
  "job.evil",
  "job.chaos",
  "job.pretend",
  "heads.tuning",
  "heads.bargains",
  "prompts.edits",
  "ai.options",
  "thinking",
  "fresh",
  "core.wereOn",
  "links.on",
  "links.things",
  "between",
  "newcomers.on",
  "newplaces.on",
  "seeds.on",
  "truth.on",
  "suggest.on",
  "word.on",
  "days.on",
  "tellings.on",
  "leftoff.on",
]);

interface Own {
  /** The PC these were set on. An AI connection is known by a number, and that number means nothing on another. */
  pc: string;
  values: Record<string, unknown>;
}

const read = new WeakMap<WorldDb, { stored: string; own: Own }>();

export function ownSettings(world: WorldDb): Own {
  const stored = world.getMeta(KEY);
  const kept = read.get(world);
  if (kept?.stored === stored) return kept.own;
  const raw = parseJson<Partial<Own>>(stored || null);
  const from = raw?.values && typeof raw.values === "object" && !Array.isArray(raw.values) ? raw.values : {};
  const own: Own = { pc: typeof raw?.pc === "string" ? raw.pc : "", values: Object.fromEntries(Object.entries(from).filter(([name]) => OF_A_WORLD.has(name))) };
  read.set(world, { stored, own });
  return own;
}

export function keepOwnSettings(world: WorldDb, pc: string, values: Record<string, unknown>): void {
  world.setMeta(KEY, Object.keys(values).length === 0 ? "" : JSON.stringify({ pc, values }));
}
