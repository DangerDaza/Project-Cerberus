// The d20 of an attack roll, a check or a saving throw, as it is thrown now: what is known of the die beforehand, a
// lowest number it counts as, and whether Advantage and Disadvantage reach it at all. Every roll of the rule book asks
// here, so that what a subclass of the world's own does to the next roll holds for all of them.

import { ownFloor } from "../../shared/rulebook-subplay.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { d20Of } from "./dice.ts";
import { lastingNow } from "./stance.ts";
import { usesNow } from "./used.ts";

/** Takes Advantage and Disadvantage off a roll of somebody whose next one is to have neither. */
export function evenOut(world: WorldDb, storyId: number, personId: number, plan: { mode: string; because: string[] }): void {
  const even = lastingNow(world, storyId).find((g) => g.what === "evened" && g.personId === personId);
  if (!even || plan.mode === "normal") return;
  plan.because.push(`${even.source}: neither Advantage nor Disadvantage.`);
  plan.mode = "normal";
}

/** What throws someone's d20 now. Why it falls as it does goes with the roll's other reasons. */
export function d20For(world: WorldDb, storyId: number, personId: number, because: string[], attack = false): () => number {
  const told = lastingNow(world, storyId).find((g) => g.what === "foretold" && g.personId === personId);
  if (told) because.push(`${told.source}: the die is a ${told.amount}, as it was foretold.`);
  const uses = attack ? usesNow(world, storyId, personId) : null;
  const floor = uses ? ownFloor(uses.cls, uses.state.on) : undefined;
  if (floor) because.push(`${floor.name}: a ${floor.at - 1} or lower on the die counts as ${floor.at}.`);
  return () => Math.max(floor?.at ?? 1, told?.amount ?? d20Of(personId));
}
