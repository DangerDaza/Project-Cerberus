// What helps or hinders someone's check or saving throw besides their sheet and their conditions: what a line of the
// fight left on them, and what a subclass of the world's own says is always so.

import { lastingSaves } from "../../shared/rulebook-lasting.ts";
import type { RollLean } from "../../shared/rulebook-play.ts";
import { ownLeans, type LeanAt } from "../../shared/rulebook-subplay.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { lastingNow } from "./stance.ts";
import { usesNow } from "./used.ts";

export function rollLean(world: WorldDb, storyId: number, personId: number, at: LeanAt): RollLean {
  const uses = usesNow(world, storyId, personId);
  const own = uses ? ownLeans(uses.cls, uses.state.on, at) : { better: [], worse: [], extra: [] };
  const given = at.kind === "save" ? lastingSaves(lastingNow(world, storyId), personId, at.spell ? at.by : undefined) : { better: [], worse: [] };
  return { ...own, better: [...own.better, ...given.better], worse: given.worse };
}
