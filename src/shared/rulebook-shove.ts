// Spells whose failed saving throw drives somebody back, and how many feet (docs/rulebook.md R161).

import { ownDoes } from "./rulebook-own-now.ts";

/**
 * spells/spell-descriptions/thunderwave: "On a failed save, a creature takes 2d8 Thunder damage and is pushed 10 feet away
 * from you." spells/spell-descriptions/gust-of-wind: "must succeed on a Strength saving throw or be pushed 15 feet away
 * from you in a direction following the Line."
 */
export const SHOVES: Readonly<Record<string, number>> = { Thunderwave: 10, "Gust of Wind": 15 };

/** The feet a spell of this name drives somebody who fails, if any. */
export const shoveOf = (spell: string): number | undefined => SHOVES[spell] ?? ownDoes(spell)?.pushes;
