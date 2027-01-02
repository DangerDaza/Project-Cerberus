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
import { BONDS, bondAsks, bondOf, undoAsks, type Bond } from "./rulebook-bonds.ts";
import { spillOf, TRAP } from "./rulebook-spills.ts";

/** The action's name, and the id a line keeps it by. */
export const BREAK_FREE = "Break free";
export const BREAK_FREE_ID = "break-free";

export interface BreakRule {
  /** "The target or a creature within reach of it": somebody beside them can make the check for them. */
  others?: true;
  /** And nobody but them: whoever is held has a grip to get out of, by a roll of its own (docs/rulebook.md R235). */
  onlyOthers?: true;
  /** "On a success, the spell ends": the caster holds it no longer. */
  ends?: true;
  /** No roll at all: "The target or a creature within 5 feet of it can detach the stirge as an action." (docs/rulebook.md R222) */
  sure?: true;
  /** What it is called in a sentence, where that is not its name. */
  is?: string;
  /** What a check that fails does to whoever is held. */
  fails?: { amount: number; kind: string };
  /** A rope, a chain or manacles: whoever is in it has two ways out, each against a number of its own, and somebody else undoes it (docs/rulebook.md R270). */
  bond?: Bond;
  /** What is rolled, where it is no Strength (Athletics) check. */
  tries?: { kind: "save" | "check"; ability: Ability; skill?: SkillId; asks: string; button: string; says: (who: string) => string; came: (who: string, success: boolean) => string };
}

/** By the spell's name in the book. A spell that is not here is broken free of by whoever it holds, and goes on for the others. */
export const BREAK_RULES: Readonly<Record<string, BreakRule>> = {
  ...Object.fromEntries(BONDS.map((b): [string, BreakRule] => [b.name, { others: true, is: b.is, bond: b }])),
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
  // The Gelatinous Cube's (docs/rulebook.md R235): "An engulfed target can try to escape by taking an action to make a DC 12
  // Strength (Athletics) check." And "a creature within 5 feet of the cube can pull a creature or an object out of the cube
  // by succeeding on a DC 12 Strength (Athletics) check".
  Engulf: { others: true },
  // The Water Elemental's: "As an action, a creature within 5 feet of the elemental can pull a creature out of it by
  // succeeding on a DC 14 Strength (Athletics) check."
  Whelm: { others: true, onlyOthers: true },
  // equipment/adventuring-gear/hunting-trap-5-gp: "A creature can use its action to make a DC 13 Strength (Athletics)
  // check, freeing itself or another creature within its reach on a success. Each failed check deals 1 Piercing damage to
  // the trapped creature." (docs/rulebook.md R238)
  [TRAP]: { others: true, is: "the hunting trap", fails: { amount: 1, kind: "Piercing" } },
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
/** Whether it takes no roll of whoever does it: of somebody else where a knot is only to be untied, and of nobody where the book has it so. */
export const breakSure = (source: string, own: boolean): boolean => breakRule(source).sure === true || (!own && breakRule(source).bond !== undefined && !breakRule(source).bond!.lock);
/** All it takes, in words: "a Strength (Athletics) check against 13", "no roll". `own`: of whoever is held themself. */
export const breakTakes = (g: Pick<Given, "source" | "breaks">, own = true): string => {
  const bond = breakRule(g.source).bond;
  return bond ? (own ? bondAsks(bond) : undoAsks(bond)) : breakSure(g.source, own) ? "no roll" : `${breakAsks(g.source)} against ${g.breaks}`;
};
/**
 * No magic in it. spells/spell-descriptions/freedom-of-movement: "the target can spend 5 feet of movement to automatically
 * escape from nonmagical restraints, such as manacles or a creature imposing the Grappled condition on it."
 */
export const mundane = (source: string): boolean => source === "Net" || source === TRAP || spillOf(source)?.name === TRAP || bondOf(source) !== undefined;
/** The button that asks for it. `by`: who clings to them, where it is that which is to come off. `into`: what they are inside of, and `held`: who is, where it is somebody else. */
export const breakButton = (source: string, by = "", into = "", held = ""): string => (into ? (held ? `Pull ${held} out of ${into}` : `Get out of ${into}`) : by ? `Pull ${by} off` : breakRule(source).tries ? `${breakRule(source).tries!.button} (${source})` : `${breakRule(source).bond ? "Get out" : "Break free"} of ${breakRule(source).is ?? source}`);

export const breakRule = (source: string): BreakRule => BREAK_RULES[spillOf(source)?.name ?? source] ?? {};

/** Whether it is a thing they are in the middle of that holds them (rulebook-engulf.ts), and whoever frees them pulls them out of it. */
export const midst = (g: Pick<Given, "what" | "breaks">): boolean => g.breaks !== undefined && (g.what === "swallowed" || g.what === "swept");

/** What holds someone that an action of theirs can end. */
export const breakable = (on: readonly Given[], personId: number): Given[] => on.filter((g) => g.breaks !== undefined && g.personId === personId && !breakRule(g.source).onlyOthers);

/** The net, the rope or the vines somebody is caught in: what an action gets them out of that is nobody's grip, nobody's inside and nothing in their head. */
export const caughtIn = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.breaks !== undefined && g.personId === personId && g.what !== "attached" && !midst(g) && !breakRule(g.source).tries);
/** What it is, for the narrator: "the rope", "a net", "Entangle". */
export const caughtWord = (source: string): string => breakRule(source).is ?? (source === "Net" ? "a net" : source);

/** What of it an action of somebody's ends: of their own, or of a friend's for them. */
export const endsFor = (on: readonly Given[], who: number, held: number): Given[] => (who === held ? breakable(on, held) : on.filter((g) => g.breaks !== undefined && g.personId === held));

/**
 * Whom somebody could free with their action: those of their own side, held by a spell that lets another make the
 * check. The app keeps who stands within reach of an enemy and not of a friend, so asking for it is the player's word
 * that they stand there.
 */
export const freeable = (on: readonly Given[], friends: Iterable<number>): Given[] => {
  const mine = new Set(friends);
  return on.filter((g) => g.breaks !== undefined && mine.has(g.personId) && breakRule(g.source).others === true);
};

const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
/** Under a check that failed, where that hurts whoever is held. */
export const failsWhy = (source: string, f: NonNullable<BreakRule["fails"]>): string => `${capital(breakRule(source).is ?? source)} bites deeper: ${f.amount} ${f.kind} damage.`;

/** The line's first sentence: who strains at what. */
export const breakTries = (who: string, held: string, source: string): string => breakRule(source).is ? `${who} strains to pull ${breakRule(source).is} off${who === held ? " their own leg" : ` ${held}`}.` : (who === held ? `${who} strains to break free of ${source}.` : `${who} pulls at what ${source} holds ${held} with.`);

/** The same of something that clings: who pulls at it, and how that came out (docs/rulebook.md R222). */
export const pullTries = (who: string, held: string, by: string): string => (who === held ? `${who} takes hold of ${by} to get it off.` : `${who} takes hold of ${by} to get it off ${held}.`);
export const pullCame = (held: string, by: string, success: boolean): string => (success ? `${by} comes off ${held}.` : `${by} clings on.`);

/** How it came out. */
export const breakCame = (held: string, source: string, success: boolean, ends: boolean): string => (success ? `${held} is free.${ends ? ` ${source} ends.` : ""}` : `${capital(breakRule(source).is ?? source)} holds.`);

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
