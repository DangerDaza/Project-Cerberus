// What a dragon, a lich and the like have that nobody else does (docs/rulebook.md R251): a saving throw they failed and
// succeed on instead, so many times a day.

import { applyFight, type FightState } from "../../shared/rulebook-fight.ts";
import { traitOf } from "../../shared/rulebook-traits.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { actsSpent, spentWhy } from "./acts.ts";
import { defiedSoFar } from "./dice.ts";
import { standingNow } from "./full.ts";
import { getSetting } from "./light.ts";
import { sheetIn } from "./shape.ts";
import { linesNow } from "./stance.ts";

/** What a success on a saving throw keeps from somebody: so many Hit Points, something else that matters, or nothing at all, since they let it happen. */
export type Spares = number | "much" | "none";

/** The name of what lets somebody succeed on a saving throw they failed, while they have one left today, those of the line being made counted. */
export function defianceNow(world: WorldDb, storyId: number, personId: number): string | undefined {
  const trait = traitOf(sheetIn(world, storyId, personId), "defies");
  if (!trait) return undefined;
  const spent = actsSpent(world, storyId, personId);
  const day = new Map(spent.day).set(trait.name, (spent.day.get(trait.name) ?? 0) + defiedSoFar(personId));
  return spentWhy(trait, { ...spent, day }) ? undefined : trait.name;
}

/** Of what a failed saving throw leaves, what an enemy gets up from again by itself, and saves nothing for. */
const SLIGHT: readonly string[] = ["prone"];
/** And of the Hit Points they have left, the part that makes damage worth it. */
const DEAR = 1 / 4;

/**
 * An enemy of the player's in a fight failed a saving throw, and succeeds instead where it is worth one: against what
 * leaves a condition on them or does something else that lasts, and against damage once it is a good part of what they
 * have left. In a world where enemies fight plainly they let it stand, as they do every roll of theirs (R237). Answers
 * the name of what they did it with. Anybody else is asked by a button (menders.ts).
 */
export function defies(world: WorldDb, storyId: number, personId: number, against: readonly string[], spares: Spares | undefined): string | undefined {
  if (spares === "none" || getSetting(world).mode !== "full" || getSetting(world).foesPlain) return undefined;
  let fight: FightState | null = null;
  for (const l of linesNow(world, storyId)) if (l.fight) fight = applyFight(fight, l.fight);
  if (fight?.fighters.find((f) => f.personId === personId)?.side !== "against") return undefined;
  const { hp, state } = standingNow(world, storyId, personId);
  const worth = against.some((c) => !SLIGHT.includes(c)) || spares === "much" || (typeof spares === "number" && spares > 0 && spares >= hp * DEAR);
  return state === "up" && worth ? defianceNow(world, storyId, personId) : undefined;
}
