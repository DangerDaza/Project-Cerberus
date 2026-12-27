// What has been used this turn in the fight that is on, and who attacks
// recklessly, read from the story's own lines (src/shared/rulebook-hits.ts).

import { hitsNow, type HitsNow } from "../../shared/rulebook-hits.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";

export function hitsOf(world: WorldDb, storyId: number): HitsNow {
  const lines: DiceRoll[] = [];
  for (const m of world.listMessages(storyId)) {
    // A new scene ends whatever was going on in the last one.
    if (m.kind === "scene") lines.length = 0;
    if (m.kind === "dice" && m.data) lines.push(JSON.parse(m.data) as DiceRoll);
  }
  return hitsNow(lines);
}
