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
import type { SkillId } from "./rulebook-play.ts";
import type { Ability } from "./rulebook.ts";

/** The action's name, and the id a line keeps it by. */
export const BREAK_FREE = "Break free";
export const BREAK_FREE_ID = "break-free";

export interface BreakRule {
  /** "The target or a creature within reach of it": somebody beside them can make the check for them. */
  others?: true;
  /** "On a success, the spell ends": the caster holds it no longer. */
  ends?: true;
  /** No roll at all: "The target or a creature within 5 feet of it can detach the stirge as an action." (docs/rulebook.md R222) */
  sure?: true;
  /** What is rolled, where it is no Strength (Athletics) check. */
  tries?: { kind: "save" | "check"; ability: Ability; skill?: SkillId; asks: string; button: string; says: (who: string) => string; came: (who: string, success: boolean) => string };
}

/** By the spell's name in the book. A spell that is not here is broken free of by whoever it holds, and goes on for the others. */
export const BREAK_RULES: Readonly<Record<string, BreakRule>> = {
  Entangle: {},
  // equipment/adventuring-gear/net-1-gp: "the target or a creature within 5 feet of it must take an action to make a DC 10
  // Strength (Athletics) check, freeing the Restrained creature on a success" (docs/rulebook.md R220).
  Net: { others: true },
  "Ensnaring Strike": { others: true, ends: true },
  // What clings, by the name of the attack it came with (docs/rulebook.md R222). The Stirge's, in the words `sure` has.
  Proboscis: { others: true, sure: true },
  // The Cloaker's: "The target or a creature within 5 feet of it can take an action to try to detach the cloaker, doing so by
  // succeeding on a DC 14 Strength (Athletics) check."
  Attach: { others: true },
  // The Darkmantle's: "A creature can take an action to try to detach the darkmantle from itself", and nobody else for them.
  Crush: {},
  // "A creature Restrained by the webs can take an action to make a Strength (Athletics) check against your spell save
  // DC. If it succeeds, it is no longer Restrained." They stand in the webs still (src/shared/rulebook-area.ts).
  Web: {},
  // spells/spell-descriptions/irresistible-dance: "On each of its turns, the target can take an action to collect itself
  // and repeat the save, ending the spell on itself on a success."
  "Irresistible Dance": {
    ends: true,
    tries: {
      kind: "save",
      ability: "wis",
      asks: "a Wisdom saving throw",
      button: "Collect themselves",
      says: (who) => `${who} tries to stop dancing.`,
      came: (who, success) => (success ? `${who} stands still again. Irresistible Dance ends.` : `${who} dances on.`),
    },
  },
  // spells/spell-descriptions/maze: "The target can take a Study action to try to escape. When it does so, it makes a DC
  // 20 Intelligence (Investigation) check. If it succeeds, it escapes, and the spell ends."
  Maze: {
    ends: true,
    tries: {
      kind: "check",
      ability: "int",
      skill: "investigation",
      asks: "an Intelligence (Investigation) check",
      button: "Look for the way out",
      says: (who) => `${who} looks for the way out of the maze.`,
      came: (who, success) => (success ? `${who} finds it, and is back. Maze ends.` : `${who} is lost in it still.`),
    },
  },
  // spells/spell-descriptions/phantasmal-force: "The target can take a Study action to examine the phantasm with an
  // Intelligence (Investigation) check against your spell save DC. If the check succeeds, the target realizes that the
  // phantasm is an illusion, and the spell ends."
  "Phantasmal Force": {
    ends: true,
    tries: {
      kind: "check",
      ability: "int",
      skill: "investigation",
      asks: "an Intelligence (Investigation) check",
      button: "Study what they see",
      says: (who) => `${who} looks closely at what they see.`,
      came: (who, success) => (success ? `${who} sees that it is not real. Phantasmal Force ends.` : `${who} still takes it for real.`),
    },
  },
};

/** What the try is, in words: "a Strength (Athletics) check". */
export const breakAsks = (source: string): string => breakRule(source).tries?.asks ?? "a Strength (Athletics) check";
/** The button that asks for it. `by`: who clings to them, where it is that which is to come off. */
export const breakButton = (source: string, by = ""): string => (by ? `Pull ${by} off` : breakRule(source).tries ? `${breakRule(source).tries!.button} (${source})` : `Break free of ${source}`);

export const breakRule = (source: string): BreakRule => BREAK_RULES[source] ?? {};

/** What holds someone that an action of theirs can end. */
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

/** The same of something that clings: who pulls at it, and how that came out (docs/rulebook.md R222). */
export const pullTries = (who: string, held: string, by: string): string => (who === held ? `${who} takes hold of ${by} to get it off.` : `${who} takes hold of ${by} to get it off ${held}.`);
export const pullCame = (held: string, by: string, success: boolean): string => (success ? `${by} comes off ${held}.` : `${by} clings on.`);

/** How it came out. */
export const breakCame = (held: string, source: string, success: boolean, ends: boolean): string => (success ? `${held} is free.${ends ? ` ${source} ends.` : ""}` : `${source} holds.`);

/** Why somebody cannot make the check for another. */
export const notTheirSide = (who: string, held: string): string => `${who} fights against ${held}, and frees them of nothing.`;

/** What the vines of a spell do as a turn begins, as the reason beside the damage. */
export const startsWhy = (source: string, dice: readonly number[], sides: number, plus = 0, whose = "their turn", when: "begins" | "ends" = "begins"): string =>
  `${source}: ${dice.length}d${sides}${plus ? ` + ${plus}` : ""} as ${whose} ${when}, ${[...dice, ...(plus ? [plus] : [])].join(" + ")}${dice.length > 1 || plus ? ` = ${dice.reduce((a, b) => a + b, plus)}` : ""}.`;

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
