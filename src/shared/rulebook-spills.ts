// What somebody lays on the ground of a fight's map out of their pack, and what it does to whoever comes into it
// (docs/rulebook.md R238): Ball Bearings, Caltrops and a Hunting Trap.
//
// equipment/adventuring-gear/caltrops-1-gp: "As a Utilize action, you can spread Caltrops from their bag to cover a
// 5-foot-square area within 5 feet of yourself. A creature that enters this area for the first time on a turn must
// succeed on a DC 15 Dexterity saving throw or take 1 Piercing damage and have its Speed reduced to 0 until the start
// of its next turn."
//
// Each is kept as a spell's area that stays is (src/shared/rulebook-area.ts), under its own name, with one difference:
// it asks its saving throw of whoever comes into it, and never of whoever stays there.
//
// This file brings in nothing that reads a map: what is above the ground (rulebook-aloft.ts) asks it for names.

import type { Leaves } from "./rulebook-leaves.ts";

export interface Spill {
  name: string;
  /** Other words for the same thing in somebody's belongings. */
  also: readonly string[];
  /** What it is called in a sentence. */
  area: string;
  /** The side of the square it covers, and how far from them the whole of it lies, in feet. */
  feet: number;
  within: number;
  /** The Dexterity saving throw of whoever comes into it. */
  dc: number;
  /** What a failed one leaves, and the damage it does. */
  leaves: readonly Leaves[];
  hurts?: { count: number; sides: number; plus?: number; kind: string };
  /** Only level ground holds it: nothing with a boulder or a table in the middle of it. */
  level?: true;
  /** It snaps shut on the first who steps on it, and is then no more there for anybody else. */
  once?: true;
  /** What a failure comes to, for the panel. */
  risks: string;
  /** The line of whoever lays it. */
  laid: (who: string) => string;
  /** How a saving throw came out. */
  came: (who: string, success: boolean) => string;
  /** The minutes it takes to have it back. */
  minutes?: number;
}

/** A Speed of 0, as what is left on somebody says it. */
const STOPPED = -200;

/** equipment/adventuring-gear/hunting-trap-5-gp: "A creature can use its action to make a DC 13 Strength (Athletics) check, freeing itself or another creature within its reach on a success." */
export const TRAP = "Hunting Trap";
export const TRAP_DC = 13;

export const SPILLS: readonly Spill[] = [
  {
    name: "Ball Bearings",
    also: ["Bag of Ball Bearings", "Pouch of Ball Bearings"],
    area: "the ball bearings",
    feet: 10,
    within: 10,
    level: true,
    dc: 10,
    leaves: [{ what: "prone", until: "fight" }],
    risks: "fall Prone",
    laid: (who) => `${who} spills a pouch of ball bearings over the ground.`,
    came: (who, success) => (success ? `${who} keeps their feet on the ball bearings.` : `${who} slips on the ball bearings and falls.`),
    minutes: 10,
  },
  {
    name: "Caltrops",
    also: ["Bag of Caltrops"],
    area: "the caltrops",
    feet: 5,
    within: 5,
    dc: 15,
    leaves: [{ what: "speed", until: "their-start", amount: STOPPED }],
    hurts: { count: 0, sides: 0, plus: 1, kind: "Piercing" },
    risks: "take 1 Piercing damage and go nowhere until their next turn begins",
    laid: (who) => `${who} spreads a bag of caltrops over the ground.`,
    came: (who, success) => (success ? `${who} picks their way between the caltrops.` : `${who} treads on a caltrop, and goes no farther for now.`),
    minutes: 10,
  },
  {
    name: TRAP,
    also: [],
    area: "the hunting trap",
    feet: 5,
    within: 5,
    dc: 13,
    // "its movement is limited by the length of the chain (typically 3 feet)": less than a square of the map.
    leaves: [{ what: "speed", until: "fight", amount: STOPPED, breaks: TRAP_DC }],
    hurts: { count: 1, sides: 4, kind: "Piercing" },
    once: true,
    risks: "take 1d4 Piercing damage and are held there until somebody gets them out of it",
    laid: (who) => `${who} sets a hunting trap and chains it fast.`,
    came: (who, success) => (success ? `The hunting trap snaps shut, and ${who} is not in it.` : `The hunting trap snaps shut on ${who}, who is held by its chain.`),
  },
];

/** What a name on a line stands for: the same person's second bag goes by "Caltrops (2)". */
export const spillOf = (source: string): Spill | undefined => {
  const name = source.replace(/ \(\d+\)$/, "");
  return SPILLS.find((s) => s.name === name);
};

/** Whether a hunting trap has somebody on its chain: nothing pushes or draws them farther than that lets them go. */
export const chained = (on: readonly { personId: number; what: string; source: string }[], personId: number): boolean => on.some((g) => g.personId === personId && g.what === "speed" && spillOf(g.source)?.name === TRAP);
/** Under a line that would have moved them. */
export const chainedSays = (who: string): string => `The chain of the hunting trap keeps ${who} where they are.`;

/** The name the next one somebody lays goes by, beside those of theirs that lie there already. */
export function spillName(name: string, lying: readonly string[]): string {
  let n = 1;
  while (lying.includes(n === 1 ? name : `${name} (${n})`)) n++;
  return n === 1 ? name : `${name} (${n})`;
}

/** What keeps it on the map, as the line of its laying leaves it: on whoever laid it, as a spell's area is on its caster. */
export const spillLeaves = (s: Spill): Leaves => ({
  what: "lays",
  until: "fight",
  out: 0,
  flat: true,
  enters: { ability: "dex", leaves: s.leaves, comes: true, ...(s.hurts ? { hurts: s.hurts } : {}), ...(s.once ? { times: 1 } : {}) },
});
