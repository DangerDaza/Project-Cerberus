// When a Rogue's Sneak Attack goes with a hit (docs/rulebook.md R216).
//
// classes/rogue/rogue-class-features/level-1-sneak-attack: "Once per turn, you can deal an extra 1d6 damage to one
// creature you hit with an attack roll if you have Advantage on the roll and the attack uses a Finesse or a Ranged
// weapon." "You don't need Advantage on the attack roll if at least one of your allies is within 5 feet of the target,
// the ally doesn't have the Incapacitated condition, and you don't have Disadvantage on the attack roll."
//
// The weapon is seen to where the tick is offered (rulebook-strikes.ts), once a turn where ticks are held to the book
// (rulebook-hits.ts). This is the rest of it.

import type { RollMode } from "./rulebook-play.ts";

export const SNEAK = "sneak-attack";

/** Why no Sneak Attack goes with an attack, or "" when one does. `ally`: whether one of theirs who can act is within 5 feet of the target; left out where nobody can say, which leaves it to the player. */
export function sneakWhy(mode: RollMode, ally: boolean | undefined, target: string): string {
  if (mode === "disadvantage") return "Sneak Attack was left out: the attack is rolled with Disadvantage.";
  if (mode === "advantage" || ally !== false) return "";
  return `Sneak Attack was left out: the attack has no Advantage, and no ally who can act is within 5 feet of ${target}.`;
}
