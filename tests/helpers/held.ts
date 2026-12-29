// Everything a world holds, for tests that must see that something is, or is not, in it.

import { recordsOf, writeOut } from "../../src/server/db/moveover.ts";
import type { WorldDb } from "../../src/server/db/worlddb.ts";

/** Every word saved in a world, as one text. The file itself packs its text, so looking for words in it would prove nothing. */
export const everythingIn = (world: WorldDb): string => Buffer.from(writeOut(world.db)).toString("utf8");

/** Every thing and every link, without the two lines that say which copy of a world this is. */
export function recordsIn(world: WorldDb): string[] {
  return [...recordsOf(world.db)].filter((r) => !("thing" in r && r.thing === "Meta" && (r.is.key === "id" || r.is.key === "restored_at"))).map((r) => JSON.stringify(r));
}
