// Spare the Dying, done by the app (docs/rulebook.md R139).
//
// spells/spell-descriptions/spare-the-dying: "Choose a creature within range that has 0 Hit Points and isn't dead.
// The creature becomes Stable." And its Cantrip Upgrade: "The range doubles when you reach levels 5 (30 feet), 11
// (60 feet), and 17 (120 feet)."
//
// rules-glossary/rules-definitions/stable: "A creature is Stable if it has 0 Hit Points but isn't required to make
// Death Saving Throws."

import type { StandingState } from "./rulebook-full.ts";

export const SPARE = "Spare the Dying";

export const isSpare = (spell: string): boolean => spell.trim().toLowerCase() === "spare the dying";

/** What the Cast form says the app does with it, before it is cast. */
export const SPARE_KEEPS = "The app makes whoever it is cast on Stable: still at 0 Hit Points and Unconscious, and making no more Death Saving Throws. It is for somebody who is dying, and is not cast at anybody else.";

/** Why it is not cast at somebody as they stand, or nothing when they are dying. */
export function spareWhy(who: string, state: StandingState): string {
  if (state === "dying") return "";
  if (state === "dead") return `${who} is dead, and Spare the Dying is for somebody at 0 Hit Points who is not.`;
  if (state === "stable") return `${who} is Stable already.`;
  return `${who} is not at 0 Hit Points, and Spare the Dying is for somebody who is.`;
}
