// When each person last finished a Long Rest, in any story of a world a
// screen may see. Some choices of a class can be made anew only after one.

import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";

/** By person id, the time of the latest Long Rest that still stands: one taken back does not count. */
export function longRests(world: WorldDb): Record<number, string> {
  const at: Record<number, string> = {};
  for (const story of world.listStories()) {
    for (const m of world.listMessages(story.id)) {
      if (m.kind !== "dice") continue;
      const rest = parseJson<DiceRoll>(m.data)?.rest;
      if (rest?.kind !== "long") continue;
      for (const id of rest.people) if (m.created_at > (at[id] ?? "")) at[id] = m.created_at;
    }
  }
  return at;
}
