// What helps or hinders someone's check or saving throw besides their sheet and their conditions: what a line of the
// fight left on them, and what a subclass of the world's own says is always so.

import { hexedChecks } from "../../shared/rulebook-held.ts";
import { lastingSaves } from "../../shared/rulebook-lasting.ts";
import { ABILITY_NAME, bookCondition, type RollLean } from "../../shared/rulebook-play.ts";
import { ownBurdens, ownLeans, type LeanAt } from "../../shared/rulebook-subplay.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { countedConditions } from "./light.ts";
import { heldNow } from "./hold.ts";
import { lastingNow } from "./stance.ts";
import { usesNow } from "./used.ts";

export function rollLean(world: WorldDb, storyId: number, personId: number, at: LeanAt): RollLean {
  const uses = usesNow(world, storyId, personId);
  const own = uses ? ownLeans(uses.cls, uses.state.on, at) : { better: [], worse: [], extra: [] };
  const given = at.kind === "save" ? lastingSaves(lastingNow(world, storyId), personId, at.spell ? at.by : undefined, at.ability) : { better: [], worse: [] };
  const doer = at.kind === "save" && at.by !== undefined && at.by !== personId ? usesNow(world, storyId, at.by) : null;
  const burdens = doer ? ownBurdens(doer.cls, [...doer.state.on, ...(countedConditions(world, storyId, at.by!).some((c) => bookCondition(c.name)?.key === "invisible") ? ["invisible"] : [])], at.kinds ?? [], at.spell === true) : [];
  // spells/spell-descriptions/hex: "The target has Disadvantage on ability checks made with the chosen ability."
  const hexed = at.kind === "check" ? hexedChecks(heldNow(world, storyId), personId, ABILITY_NAME[at.ability]) : [];
  return { ...own, better: [...own.better, ...given.better], worse: [...given.worse, ...burdens, ...hexed] };
}
