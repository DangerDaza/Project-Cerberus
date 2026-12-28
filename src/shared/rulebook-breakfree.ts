// Breaking free of what a spell holds someone with (docs/rulebook.md R106).
//
// spells/spell-descriptions/entangle: "A Restrained creature can take an action to make a Strength (Athletics) check
// against your spell save DC. On a success, it frees itself from the grasping plants and is no longer Restrained by
// them." spells/spell-descriptions/ensnaring-strike: "The target or a creature within reach of it can take an action to
// make a Strength (Athletics) check against your spell save DC. On a success, the spell ends."
//
// What a casting left says what the check is against (`breaks` on what the line keeps, src/shared/rulebook-lasting.ts);
// this says, by the spell's name, who may make it and what a success ends.

import type { Given } from "./rulebook-lasting.ts";

/** The action's name, and the id a line keeps it by. */
export const BREAK_FREE = "Break free";
export const BREAK_FREE_ID = "break-free";

export interface BreakRule {
  /** "The target or a creature within reach of it": somebody beside them can make the check for them. */
  others?: true;
  /** "On a success, the spell ends": the caster holds it no longer. */
  ends?: true;
}

/** By the spell's name in the book. A spell that is not here is broken free of by whoever it holds, and goes on for the others. */
export const BREAK_RULES: Readonly<Record<string, BreakRule>> = {
  Entangle: {},
  "Ensnaring Strike": { others: true, ends: true },
  // "A creature Restrained by the webs can take an action to make a Strength (Athletics) check against your spell save
  // DC. If it succeeds, it is no longer Restrained." They stand in the webs still (src/shared/rulebook-area.ts).
  Web: {},
};

export const breakRule = (source: string): BreakRule => BREAK_RULES[source] ?? {};

/** What holds someone that a Strength (Athletics) check can break. */
export const breakable = (on: readonly Given[], personId: number): Given[] => on.filter((g) => g.breaks !== undefined && g.personId === personId);

/**
 * Whom somebody could free with their action: those of their own side, held by a spell that lets another make the
 * check. The app keeps who stands within reach of an enemy and not of a friend, so asking for it is the player's word
 * that they stand there.
 */
export const freeable = (on: readonly Given[], friends: Iterable<number>): Given[] => {
  const mine = new Set(friends);
  return on.filter((g) => g.breaks !== undefined && mine.has(g.personId) && breakRule(g.source).others === true);
};

/** The line's first sentence: who strains at what. */
export const breakTries = (who: string, held: string, source: string): string => (who === held ? `${who} strains to break free of ${source}.` : `${who} pulls at what ${source} holds ${held} with.`);

/** How it came out. */
export const breakCame = (held: string, source: string, success: boolean, ends: boolean): string => (success ? `${held} is free.${ends ? ` ${source} ends.` : ""}` : `${source} holds.`);

/** Why somebody cannot make the check for another. */
export const notTheirSide = (who: string, held: string): string => `${who} fights against ${held}, and frees them of nothing.`;

/** What the vines of a spell do as a turn begins, as the reason beside the damage. */
export const startsWhy = (source: string, dice: readonly number[], sides: number): string => `${source}: ${dice.length}d${sides} as their turn begins, ${dice.join(" + ")}${dice.length > 1 ? ` = ${dice.reduce((a, b) => a + b, 0)}` : ""}.`;

/**
 * The label of the saving throw that follows that damage. spells/spell-descriptions/searing-smite: "At the start of
 * each of its turns until the spell ends, the target takes 1d6 Fire damage and then makes a Constitution saving throw."
 */
export const startsLabel = (source: string): string => `${source}, as their turn begins`;

/** How it came out, under its line: "On a failed save, the spell continues. On a successful save, the spell ends." */
export const startsCame = (who: string, source: string, success: boolean): string => (success ? `${source} ends: nothing of it is left on ${who}.` : `${source} goes on.`);

/**
 * rules-glossary/rules-definitions/restrained-condition: "Your Speed is 0 and can't increase." With a Speed of 0 nobody
 * walks up to strike: a blow by hand is for whoever is within reach already.
 */
export const cannotWalkUp = (who: string, target: string, near: readonly string[]): string =>
  `${who}'s Speed is 0, and ${target} is not within their reach. ${near.length > 0 ? `Within reach: ${near.join(", ")}.` : "Nobody is within their reach."} A shot or a spell still reaches, and so does a weapon that strikes from farther off: untick "Within 5 feet of the target", which the fight's screen has under "Cover, range and the rest".`;
