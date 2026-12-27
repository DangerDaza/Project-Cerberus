// Who can mend a roll of theirs that failed, now: a Bardic Inspiration die
// they hold, and what their class gives for it (src/shared/rulebook-mend.ts).
// Read back from the story's lines, like everything else of the rule book.

import { classKeyOf, leftOf } from "../../shared/rulebook-classes.ts";
import { diceHeld, mendersOf, type DieHeld, type Mender } from "../../shared/rulebook-mend.ts";
import { metaOptions } from "../../shared/rulebook-metamagic.ts";
import { hoursBetween } from "../../shared/time.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { usesNow } from "./used.ts";

/** The Bardic Inspiration dice held in a story now. */
export function heldNow(world: WorldDb, storyId: number): DieHeld[] {
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const lines = world.listMessages(storyId).map((m) => (m.kind === "scene" ? ("scene" as const) : m.kind === "dice" && m.data ? (JSON.parse(m.data) as DiceRoll) : null));
  return diceHeld(lines, (since) => hoursBetween(since, clock));
}

/** The ways someone has now to mend a roll of theirs. Usually none. */
export function mendersNow(world: WorldDb, storyId: number, personId: number): Mender[] {
  const uses = usesNow(world, storyId, personId);
  const die = heldNow(world, storyId).find((h) => h.personId === personId);
  return mendersOf(uses ? { key: classKeyOf(uses.cls.cls), level: uses.cls.level, sub: uses.cls.sub, meta: metaOptions(uses.cls).map((m) => m.id) } : null, uses ? leftOf(uses.resources, uses.state) : {}, die);
}
