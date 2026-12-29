import type { WorldDb } from "../../src/server/db/worlddb.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";

/** Takes the fight the narrator has called off its map, for a test of what a fight without one does (docs/rulebook.md R131). */
export function offMap(world: WorldDb, storyId: number): void {
  if (boardNow(world, storyId)) fightDo(world, storyId, { do: "map", ground: "none" }, { writing: false });
}
