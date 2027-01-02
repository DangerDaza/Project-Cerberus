// A hag's Coven Magic (docs/rulebook.md R277): what three hags cast together, and one alone does not.

import { FEET_OF_COVEN, HAGS_OF_COVEN, covenSays, inCoven } from "../../shared/rulebook-coven.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { fightNow } from "./fight.ts";
import { selfIn } from "./curses.ts";
import { sceneIds, standingNow } from "./full.ts";
import { feetBetween } from "./wards.ts";

/**
 * Why a hag casts none of these now, or "". Her allies are the hags on her own side of a fight, within 30 feet of her
 * where there is a map to count on, and outside a fight those who are here with her.
 */
export function covenWhy(world: WorldDb, storyId: number, hag: { id: number; name: string }): string {
  const fighters = fightNow(world, storyId)?.fighters;
  const side = fighters?.find((f) => f.personId === hag.id)?.side;
  const others = sceneIds(world, storyId).filter(
    (id) =>
      id !== hag.id &&
      inCoven(selfIn(world, storyId, id).casting) &&
      standingNow(world, storyId, id).state !== "dead" &&
      (!fighters || fighters.find((f) => f.personId === id)?.side === side) &&
      (feetBetween(world, storyId, hag.id, id) ?? 0) <= FEET_OF_COVEN,
  );
  return others.length >= HAGS_OF_COVEN ? "" : covenSays(hag.name, others.length, fighters !== undefined);
}
