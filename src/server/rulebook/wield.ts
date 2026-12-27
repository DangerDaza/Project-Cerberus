// What a weapon asks of whoever holds it, for someone in a world (docs/rulebook.md R81): the rules are in
// src/shared/rulebook-wield.ts, and this adds what they carry, which only a shot needs.

import { howOf, type Attack } from "../../shared/rulebook-attack.ts";
import type { Sheet } from "../../shared/rulebook-play.ts";
import { firesOf, wielding, type Wielding } from "../../shared/rulebook-wield.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { packFor } from "./goods.ts";

/** What one attack asks of its attacker now: whether it can be made, what its weight does, and the ammunition it takes. */
export function wieldingNow(world: WorldDb, attacker: { id: number; name: string }, sheet: Sheet, attack: Attack, how: "melee" | "ranged"): Wielding {
  return wielding(sheet, attack, how, attacker.name, firesOf(attack, how) ? packFor(world, attacker.id) : { kept: false, things: [] });
}

/** Whether they can make this attack at all, the way it is usually made: by hand where it can be, as a shot where it cannot. */
export function wieldable(world: WorldDb, attacker: { id: number; name: string }, sheet: Sheet, attack: Attack): boolean {
  return !wieldingNow(world, attacker, sheet, attack, howOf(attack, "melee")).cannot;
}
