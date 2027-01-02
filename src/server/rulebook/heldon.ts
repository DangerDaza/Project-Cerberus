// Playing by the rule book, the Full way: what a spell held on someone does at the moments that are not a roll of
// their own. Resistance takes a d4 off damage, and Heroism gives Temporary Hit Points as a turn begins. The rules are
// in src/shared/rulebook-held.ts; what is held is read back from the story's lines (hold.ts).

import type { DamageRolled } from "../../shared/rulebook-attack.ts";
import { applyEvent, type BookEvent, type Standing, type Stood } from "../../shared/rulebook-full.ts";
import { easedThisTurn, heartenedBy, wardedAgainst } from "../../shared/rulebook-held.ts";
import { abilityModifier } from "../../shared/rulebook-play.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { dieOf } from "./dice.ts";
import { heldNow } from "./hold.ts";
import { isSwarm } from "./mends.ts";
import { selfIn } from "./curses.ts";
import { linesNow } from "./stance.ts";
import { abilityFor } from "../../shared/rulebook-spells.ts";

/**
 * spells/spell-descriptions/resistance: "When the creature takes damage of the chosen type before the spell ends, the
 * creature reduces the total damage taken by 1d4. A creature can benefit from this spell only once per turn."
 * `taken` is what the damage came to behind their defences. `die`: the d4 this line has thrown for it already, when
 * the same blow is weighed a second time.
 */
export function easeNow(world: WorldDb, storyId: number, target: { id: number }, rolled: readonly DamageRolled[], taken: number, die?: number): { taken: number; eased: number; die?: number; because: string[] } {
  const kind = taken > 0 ? wardedAgainst(heldNow(world, storyId), target.id, rolled.filter((d) => d.total > 0).map((d) => d.kind)) : "";
  if (!kind || easedThisTurn(linesNow(world, storyId), target.id)) return { taken, eased: 0, because: [] };
  const d = die ?? dieOf(target.id, 4);
  const eased = Math.min(taken, d);
  return { taken: taken - eased, eased, die: d, because: [`Resistance: 1d4 off damage that is ${kind}, a ${d}.`] };
}

/** The spellcasting ability modifier of whoever holds a Heroism on someone: the highest, when more than one does. `but`: whose ends now. */
export function heartenAmount(world: WorldDb, storyId: number, personId: number, but: readonly number[] = []): number {
  const by = heartenedBy(heldNow(world, storyId), personId).filter((id) => !but.includes(id));
  return Math.max(0, ...by.map((id) => {
    const sheet = selfIn(world, storyId, id);
    const ability = abilityFor(sheet, "Heroism");
    return ability ? abilityModifier(sheet.scores[ability]) : 0;
  }));
}

/**
 * spells/spell-descriptions/heroism: the creature "gains Temporary Hit Points equal to your spellcasting ability
 * modifier at the start of each of its turns". Asked as a fight hands someone the turn; what it answers goes on the
 * line that hands it over. Temporary Hit Points are never added together: the higher number stays.
 */
export function heartenAtTurn(world: WorldDb, storyId: number, personId: number, standing: Standing, max: number, but: readonly number[] = []): { book: BookEvent; stood: Stood } | null {
  const amount = heartenAmount(world, storyId, personId, but);
  if (amount <= 0 || isSwarm(world, storyId, personId) || standing.state === "dead" || standing.temp >= amount) return null;
  const book: BookEvent = { type: "temp", personId, who: world.getPerson(personId)?.name ?? "", amount };
  return { book, stood: { before: standing, after: applyEvent(standing, book), max } };
}
