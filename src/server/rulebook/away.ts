// Somebody whom a spell sends out of the fight that is on: to their own plane (Divine Word), or to another one (the
// violet ray of a Prismatic Spray). The line that did it says so; this is the fight's own line after it.

import type { WorldDb } from "../db/worlddb.ts";
import { fightDo, fightNow } from "./fight.ts";

/** Takes them out of the fight, if they are in one. */
export function sentAway(world: WorldDb, storyId: number, personId: number): void {
  if (fightNow(world, storyId)?.fighters.some((f) => f.personId === personId)) fightDo(world, storyId, { do: "leave", personId }, { writing: false });
}
