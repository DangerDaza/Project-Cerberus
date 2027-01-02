// Hit Points given back to somebody, in the one place that asks whether they can be (docs/rulebook.md R219).
//
// spells/spell-descriptions/chill-touch: "it can't regain Hit Points until the end of your next turn." A bearded
// devil's poison says the same. A healing that comes to nothing is made and paid for all the same, and its line says
// what kept it from them.

import { unhealedBy } from "../../shared/rulebook-lasting.ts";
import type { BookEvent } from "../../shared/rulebook-full.ts";
import { SWARM, traitOf } from "../../shared/rulebook-traits.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow } from "./stance.ts";
import { isSunk } from "./water.ts";

export type Mending = Extract<BookEvent, { type: "heal" }>;

/** "The swarm can't regain Hit Points or gain Temporary Hit Points." (docs/rulebook.md R243) */
export const isSwarm = (world: WorldDb, storyId: number, personId: number): boolean => traitOf(sheetIn(world, storyId, personId), "shares")?.does.swarm === true;

/** The event of somebody regaining Hit Points: as many as said, or none where something keeps them from it. */
export function mending(world: WorldDb, storyId: number, person: { id: number; name: string }, amount: number, max: number): Mending {
  const barred = unhealedBy(lastingNow(world, storyId), person.id, isSunk(world, storyId, person.id)) ?? (isSwarm(world, storyId, person.id) ? SWARM : undefined);
  return { type: "heal", personId: person.id, who: person.name, amount: barred ? 0 : amount, max, ...(barred ? { barred } : {}) };
}
