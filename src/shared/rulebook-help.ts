// The Help action in a fight, as the book has it (docs/rulebook.md R142).
//
// rules-glossary/rules-definitions/help-action: "You momentarily distract an enemy within 5 feet of you, giving
// Advantage to the next attack roll by one of your allies against that enemy. This benefit expires at the start of
// your next turn."
//
// What it leaves is on the enemy, like everything a fight leaves on somebody (rulebook-lasting.ts): "distracted", by
// whoever helps, until their next turn begins. The first attack roll against that enemy by an ally of theirs, a
// weapon's or a spell's, hit or miss, uses it up; an ally is somebody else on their side of the fight.

import type { Given } from "./rulebook-lasting.ts";

/** The name its line and what it leaves go by. */
export const HELP = "Help";
/** What its line calls itself, among the things done with an action (`use.action`). */
export const HELP_ID = "help";
/** What the choice on the fight's screen says it does. */
export const HELP_DOES = "The action: distract an enemy within 5 feet. The next attack roll against them by one of your side has Advantage, until your next turn begins";

/** What the Help action leaves on the enemy. */
export const helpGiven = (helper: { id: number }, enemy: { id: number; name: string }): Given => ({ what: "distracted", personId: enemy.id, who: enemy.name, by: helper.id, source: HELP, until: "start" });

/** The line it writes. */
export const helpLine = (helper: string, enemy: string): string =>
  `${helper} takes the Help action and distracts ${enemy}. The next attack roll against ${enemy} by an ally of ${helper}'s has Advantage, until ${helper}'s next turn begins.`;

/** Why the attack roll it waited for has Advantage. */
export const helpLean = (helper: string, enemy: string): string => `${HELP}: ${helper} distracts ${enemy}. Advantage.`;

/** "You momentarily distract an enemy": nobody on their own side. */
export const helpNoEnemy = (helper: string, target: string): string => `${target} is on ${helper}'s side. The Help action distracts an enemy, for the next attack roll an ally makes against that enemy.`;

/** "an enemy within 5 feet of you", for whoever cannot walk up to one. */
export const helpTooFar = (helper: string, enemy: string): string => `${helper}'s Speed is 0, and ${enemy} is not within 5 feet of them. The Help action distracts an enemy within 5 feet.`;
