// The rule book's potions that heal, and the dice they are rolled with.

import { hopeOf } from "../../shared/rulebook-wards.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { bookDice } from "./light.ts";
import { lastingNow } from "./stance.ts";

/** The book's potions that heal, and what each is rolled with: the list the screen has too. */
export { POTIONS } from "../../shared/rulebook-carried.ts";

export const thrown = (count: number, sides: number, plus: number): number => Array.from({ length: count }, () => bookDice.die(sides)).reduce((n, d) => n + d, plus);

/** What healing dice restore to somebody: thrown, or the most they can under a Beacon of Hope (docs/rulebook.md R170). */
export const healsFor = (world: WorldDb, storyId: number, personId: number, dice: { count: number; plus: number }, sides = 4): number =>
  hopeOf(lastingNow(world, storyId), personId) ? dice.count * sides + dice.plus : thrown(dice.count, sides, dice.plus);
