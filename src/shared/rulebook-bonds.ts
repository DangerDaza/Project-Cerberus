// A rope, a chain and manacles: tying somebody up with one, and the ways out of it (docs/rulebook.md R270).
//
// equipment/adventuring-gear/rope-1-gp: "You can bind an unwilling creature with the Rope only if the creature has the
// Grappled, Incapacitated, or Restrained condition. If the creature's legs are bound, the creature has the Restrained
// condition until it escapes." equipment/adventuring-gear/manacles-2-gp: "While bound, a creature has Disadvantage on
// attack rolls, and the creature is Restrained if the Manacles are attached to a chain or hook that is fixed in place."
//
// What is on them is kept by the line that put it there, like what a Net leaves, and with one difference: no end of a
// fight, no rest and no new scene takes it off. It stays until they get out of it or somebody undoes it.

import type { Leaves } from "./rulebook-leaves.ts";
import type { CreatureSize, SkillId } from "./rulebook-play.ts";
import type { Ability } from "./rulebook.ts";

export const ROPE = "Rope";
export const CHAIN = "Chain";
export const MANACLES = "Manacles";
/** What picks a lock: the tool's id on a sheet, and its name in somebody's belongings. */
export const LOCKPICKS = { id: "thieves-tools", name: "Thieves' Tools" } as const;

/** One way out of it: a roll against a number of its own. */
export interface BondWay {
  /** Slipped out of, burst, or the lock of it picked. */
  how: "slips" | "bursts" | "picks";
  ability: Ability;
  skill: SkillId;
  dc: number;
  tool?: typeof LOCKPICKS.id;
}

export interface Bond {
  name: string;
  /** Other words for the same thing in somebody's belongings. */
  also: readonly string[];
  /** What it is called in a sentence. */
  is: string;
  /** It is spoken of as more than one. */
  many?: true;
  /** The check of whoever puts it on. */
  tie: { ability: Ability; skill: SkillId; dc: number };
  /** The checks of whoever is in it. */
  ways: readonly BondWay[];
  /** It has a lock: nobody undoes it with their bare hands. */
  lock?: BondWay;
  /** The sizes it fits, where it does not fit everybody. */
  sizes?: readonly CreatureSize[];
  /** Around the wrists alone it holds nobody in place: that takes something fixed to put it on. */
  wrists?: true;
}

export const BONDS: readonly Bond[] = [
  {
    name: ROPE,
    also: ["Hempen Rope", "Silk Rope", "Coil of Rope", "Length of Rope"],
    is: "the rope",
    // "you can tie a knot with Rope if you succeed on a DC 10 Dexterity (Sleight of Hand) check"
    tie: { ability: "dex", skill: "sleight-of-hand", dc: 10 },
    ways: [
      // "Escaping the Rope requires the creature to make a successful DC 15 Dexterity (Acrobatics) check as an action."
      { how: "slips", ability: "dex", skill: "acrobatics", dc: 15 },
      // "The Rope can be burst with a successful DC 20 Strength (Athletics) check."
      { how: "bursts", ability: "str", skill: "athletics", dc: 20 },
    ],
  },
  {
    name: CHAIN,
    also: ["Iron Chain", "Length of Chain"],
    is: "the chain",
    // "if you succeed on a DC 13 Strength (Athletics) check"
    tie: { ability: "str", skill: "athletics", dc: 13 },
    ways: [
      // "Escaping the Chain requires the creature to make a successful DC 18 Dexterity (Acrobatics) check as an action."
      { how: "slips", ability: "dex", skill: "acrobatics", dc: 18 },
      // "Bursting the Chain requires a successful DC 20 Strength (Athletics) check as an action."
      { how: "bursts", ability: "str", skill: "athletics", dc: 20 },
    ],
  },
  {
    name: MANACLES,
    also: ["Set of Manacles", "Pair of Manacles", "Manacle"],
    is: "the manacles",
    many: true,
    // "if you succeed on a DC 13 Dexterity (Sleight of Hand) check"
    tie: { ability: "dex", skill: "sleight-of-hand", dc: 13 },
    ways: [
      // "Escaping the Manacles requires a successful DC 20 Dexterity (Sleight of Hand) check as an action."
      { how: "slips", ability: "dex", skill: "sleight-of-hand", dc: 20 },
      // "Bursting them requires a successful DC 25 Strength (Athletics) check as an action."
      { how: "bursts", ability: "str", skill: "athletics", dc: 25 },
    ],
    // "Without the key, a creature can use Thieves' Tools to pick the Manacles' lock with a successful DC 15 Dexterity
    // (Sleight of Hand) check."
    lock: { how: "picks", ability: "dex", skill: "sleight-of-hand", dc: 15, tool: LOCKPICKS.id },
    // "bind an unwilling Small or Medium creature"
    sizes: ["small", "medium"],
    wrists: true,
  },
];

export const bondOf = (source: string): Bond | undefined => BONDS.find((b) => b.name === source);

/** What it leaves on whoever it is put on. `fixed`: the manacles are on something that does not move. */
export function bondLeaves(b: Bond, fixed = false): Leaves[] {
  const breaks = b.ways[0]!.dc;
  if (!b.wrists) return [{ what: "restrained", until: "fight", lasts: true, breaks }];
  return [{ what: "maimed", until: "fight", lasts: true, breaks }, ...(fixed ? [{ what: "restrained" as const, until: "fight" as const, lasts: true as const }] : [])];
}

const SKILL_WORDS: Readonly<Partial<Record<SkillId, string>>> = { acrobatics: "a Dexterity (Acrobatics) check", athletics: "a Strength (Athletics) check", "sleight-of-hand": "a Dexterity (Sleight of Hand) check" };
/** "a Dexterity (Acrobatics) check" */
export const wayAsks = (w: Pick<BondWay, "skill">): string => SKILL_WORDS[w.skill] ?? "a check";

/** Both ways out, in words: "a Dexterity (Acrobatics) check against 15 to slip out, or a Strength (Athletics) check against 20 to burst it". */
export const bondAsks = (b: Bond): string => b.ways.map((w) => `${wayAsks(w)} against ${w.dc} to ${w.how === "slips" ? "slip out" : `burst ${b.many ? "them" : "it"}`}`).join(", or ");
/** What it takes somebody else to undo it. */
export const undoAsks = (b: Bond): string => (b.lock ? `the key, or ${LOCKPICKS.name} and ${wayAsks(b.lock)} against ${b.lock.dc}` : "no roll");

// ---- the line's words -----------------------------------------------------------------------------

/** What whoever puts it on does first. */
export const tiesSays = (b: Bond, who: string, held: string, fixed = false): string =>
  b.name === ROPE ? `${who} ties ${held} up with a rope.` : b.name === CHAIN ? `${who} winds a chain around ${held}.` : `${who} puts ${held} in manacles${fixed ? ", fixed to something that will not move" : ""}.`;
/** How that came out, after the name of whoever did it. */
export const tiesCame = (b: Bond, held: string, success: boolean): string =>
  b.name === ROPE ? (success ? "pulls the knots tight" : "cannot get a knot to hold") : b.name === CHAIN ? (success ? "gets it fast around them" : "cannot hold them still enough for it") : success ? `locks them around ${held}'s wrists` : "cannot get them shut";

/** The try of whoever is in it. */
export const outSays = (b: Bond, who: string, how: Exclude<BondWay["how"], "picks">): string => (how === "slips" ? `${who} twists to slip out of ${b.is}.` : `${who} strains to burst ${b.is}.`);
/** Somebody undoes it for them. `picks`: with no key, at the lock. */
export const undoSays = (b: Bond, who: string, held: string, picks: boolean): string => (picks ? `${who} works at the lock of ${who === held ? "their own" : `${held}'s`} manacles.` : b.lock ? `${who} unlocks ${held}'s manacles.` : b.name === ROPE ? `${who} unties ${held}.` : `${who} takes the chain off ${held}.`);
export const bondHolds = (b: Bond): string => `${b.is[0]!.toUpperCase()}${b.is.slice(1)} ${b.many ? "hold" : "holds"}.`;

/** Why a lock stays shut. */
export const noKey = (b: Bond, who: string): string => `${b.is[0]!.toUpperCase()}${b.is.slice(1)} are locked: whoever put them on has the key, and ${who} has no ${LOCKPICKS.name}.`;

/** How somebody in it stands, for the player's screen. */
export const bondStands = (b: Bond, who: string, restrained: boolean): string =>
  `${who} is ${b.name === ROPE ? "tied up" : b.name === CHAIN ? "in chains" : "in manacles"}${restrained ? " and Restrained" : " and has Disadvantage on attack rolls"}, until they get out with an action and ${bondAsks(b)}, or somebody undoes ${b.many ? "them" : "it"} (${undoAsks(b)}).`;

/** The same for the narrator, who says what becomes of them in the story and not whether they get out. */
export const bondTold = (b: Bond, restrained: boolean): string => `${b.name === ROPE ? "tied up with a rope" : b.name === CHAIN ? "wound fast in a chain" : "in manacles"}${restrained ? ", and can go nowhere" : ", with their hands good for little"}, until a dice line says they are out of ${b.many ? "them" : "it"}`;
/** The rope, chain or manacles somebody is in by what a line left on them: what nothing but getting out ends. */
export const bondOn = (g: { source: string; lasts?: true }): Bond | undefined => (g.lasts ? bondOf(g.source) : undefined);

// ---- outside a fight -----------------------------------------------------------------------------

/** What they are asked for by, where no fight's screen has a button of its own for it. */
export const UNTIE_ID = "carried-untie";
export const SLIP_ID = "carried-slip";
