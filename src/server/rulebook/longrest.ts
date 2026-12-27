// When each person last finished a Long Rest, in any story of a world a
// screen may see. Some choices of a class can be made anew only after one.

import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";

/**
 * By person id, the time of the latest Long Rest that still stands, and of the latest rest of either kind: one taken
 * back does not count. Some choices change after "a Short or Long Rest" (src/shared/rulebook-pick-swap.ts).
 */
export function lastRests(world: WorldDb): { long: Record<number, string>; any: Record<number, string> } {
  const long: Record<number, string> = {};
  const any: Record<number, string> = {};
  for (const story of world.listStories()) {
    for (const m of world.listMessages(story.id)) {
      if (m.kind !== "dice") continue;
      const rest = parseJson<DiceRoll>(m.data)?.rest;
      if (!rest) continue;
      for (const id of rest.people) {
        if (m.created_at > (any[id] ?? "")) any[id] = m.created_at;
        if (rest.kind === "long" && m.created_at > (long[id] ?? "")) long[id] = m.created_at;
      }
    }
  }
  return { long, any };
}

/** By person id, the time of the latest Long Rest that still stands: one taken back does not count. */
export function longRests(world: WorldDb): Record<number, string> {
  return lastRests(world).long;
}
