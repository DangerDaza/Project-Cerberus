// What a class keeps off someone (docs/rulebook.md R94). The rule book gives four features Immunity to a condition,
// and one that ends a condition as a turn ends:
//
//   classes/barbarian/barbarian-subclass-path-of-the-berserker/level-6-mindless-rage: "You have Immunity to the
//     Charmed and Frightened conditions while your Rage is active. If you're Charmed or Frightened when you enter
//     your Rage, the condition ends on you."
//   classes/druid/druid-subclass-circle-of-the-land/level-10-natures-ward: "You are immune to the Poisoned
//     condition".
//   classes/paladin/paladin-class-features/level-10-aura-of-courage: "You and your allies have Immunity to the
//     Frightened condition while in your Aura of Protection."
//   classes/paladin/paladin-subclass-oath-of-devotion/level-7-aura-of-devotion: "You and your allies have Immunity
//     to the Charmed condition while in your Aura of Protection."
//   classes/paladin/paladin-class-features/level-6-aura-of-protection: "The aura is inactive while you have the
//     Incapacitated condition."
//   classes/monk/monk-class-features/level-10-self-restoration: "you can remove one of the following conditions
//     from yourself at the end of each of your turns: Charmed, Frightened, or Poisoned."
//
// A condition someone is proof against does not count for any roll the app makes, the narrator is not told it, and a
// card that names it is not given them. This file says who is proof against what; the server asks it wherever a
// condition is read (src/server/rulebook/proof.ts). It is here for the one who has the feature: who stands in a
// Paladin's aura beside them is not known to the app.

import type { ClassState } from "./rulebook-classes.ts";

export const MINDLESS_RAGE_LEVEL = 6;
export const NATURES_WARD_LEVEL = 10;
export const AURA_OF_COURAGE_LEVEL = 10;
export const AURA_OF_DEVOTION_LEVEL = 7;
/** The level a subclass begins to give anything at. */
const SUBCLASS_LEVEL = 3;

/** One condition that does not take hold of someone, and why. */
export interface Proof {
  /** The condition, by its key in the book's list: "frightened". */
  key: string;
  /** The feature or spell that keeps it off. */
  by: string;
  /** For how long, in words that follow "cannot be Frightened": "while they rage". Empty when it is always. */
  when: string;
  /** It is the book's "Immunity", their own: a card that names the condition is not given them at all. */
  own: boolean;
}

type Of = Pick<ClassState, "cls" | "level" | "sub">;

/** "class:monk" or "Monk" gives "monk". Read here, and not from the classes' file, which reads this one. */
const keyOf = (s: Of): string => s.cls.trim().toLowerCase().replace(/^class:/, "");
const sub = (s: Of, key: string, from: number): boolean => keyOf(s) === key && s.sub && s.level >= Math.max(SUBCLASS_LEVEL, from);

/** A Berserker whose Rage ends Charmed and Frightened as it is entered, and keeps both off while it is on. */
export const ragesMindless = (s: Of | null | undefined): boolean => !!s && sub(s, "barbarian", MINDLESS_RAGE_LEVEL);

/**
 * The conditions a feature of someone's own class keeps off them now. `on` is what is switched on for them (a Rage);
 * `helpless` is whether they have the Incapacitated condition, by a card or by being down, which puts out a
 * Paladin's aura.
 */
export function classProof(s: Of | null | undefined, on: readonly string[], helpless: boolean): Proof[] {
  if (!s) return [];
  const out: Proof[] = [];
  if (ragesMindless(s) && on.includes("rage")) {
    for (const key of ["charmed", "frightened"]) out.push({ key, by: "Mindless Rage", when: "while they rage", own: true });
  }
  if (sub(s, "druid", NATURES_WARD_LEVEL)) out.push({ key: "poisoned", by: "Nature's Ward", when: "", own: true });
  if (keyOf(s) === "paladin" && !helpless) {
    const when = "while their Aura of Protection is up";
    if (s.level >= AURA_OF_COURAGE_LEVEL) out.push({ key: "frightened", by: "Aura of Courage", when, own: true });
    if (sub(s, "paladin", AURA_OF_DEVOTION_LEVEL)) out.push({ key: "charmed", by: "Aura of Devotion", when, own: true });
  }
  return out;
}

/** What a Paladin's aura keeps off whoever stands in it, their allies too (src/shared/rulebook-aura.ts). Nothing, for anyone else. */
export function auraKeeps(s: Of | null | undefined): { paladin: boolean; courage: boolean; devotion: boolean } {
  const paladin = !!s && keyOf(s) === "paladin";
  return { paladin, courage: paladin && s.level >= AURA_OF_COURAGE_LEVEL, devotion: !!s && sub(s, "paladin", AURA_OF_DEVOTION_LEVEL) };
}

/** Why a card is not given someone, for the player who tried: "Sam Calloway cannot be Frightened while they rage: Mindless Rage." */
export const refusal = (who: string, condition: string, p: Proof): string => `${who} cannot be ${condition}${p.when ? ` ${p.when}` : ""}: ${p.by}.`;

// ---- Self-Restoration ----------------------------------------------------------------------

export const SELF_RESTORATION = "self-restoration";
export const SELF_RESTORATION_LEVEL = 10;
/** What it can end, in the order the book lists them: the order the app takes them in when the player does not choose. */
export const RESTORES = ["charmed", "frightened", "poisoned"] as const;
export type Restored = (typeof RESTORES)[number];

/** A Monk who shakes one of them off as their turn ends. */
export const restoresSelf = (s: Of | null | undefined): boolean => !!s && keyOf(s) === "monk" && s.level >= SELF_RESTORATION_LEVEL;

/** Which of the three someone has now, in the book's order. */
export const restorable = (conditions: readonly string[]): Restored[] => RESTORES.filter((key) => conditions.includes(key));

/** A condition's key as its card names it: "frightened" is "Frightened". */
export const cardName = (key: string): string => `${key.slice(0, 1).toUpperCase()}${key.slice(1)}`;
