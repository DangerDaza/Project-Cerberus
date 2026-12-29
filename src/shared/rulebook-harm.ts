// Harm that comes to people in the story outside a fight: a fall, a trap, a
// fire, a roof coming down (docs/rulebook.md R174).
//
// The narrator says what does it and how bad it is, in words. The dice and the
// difficulty are the rule book's own, from its example traps and hazards, by
// the level of whoever it comes to. No number is ever the narrator's.

import { ABILITY_NAME, abilityFrom } from "./rulebook-play.ts";
import { damageTypeFrom } from "./rulebook-full.ts";
import type { Ability } from "./rulebook.ts";

export const HARMS = ["slight", "serious", "deadly"] as const;
export type HarmSize = (typeof HARMS)[number];

export interface HarmDice {
  count: number;
  sides: number;
  /** How hard it is to get out of the way of, or to withstand. */
  dc: number;
}

/**
 * By level: 1 to 4, 5 to 10, 11 to 16, 17 to 20.
 * serious: gameplay-toolbox/traps/example-traps/poisoned-needle, a nuisance trap.
 * deadly: gameplay-toolbox/traps/example-traps/collapsing-roof, a deadly trap.
 */
const TRAPS: Record<"serious" | "deadly", readonly HarmDice[]> = {
  serious: [
    { count: 1, sides: 10, dc: 11 },
    { count: 2, sides: 10, dc: 13 },
    { count: 4, sides: 10, dc: 15 },
    { count: 10, sides: 10, dc: 17 },
  ],
  deadly: [
    { count: 2, sides: 10, dc: 13 },
    { count: 4, sides: 10, dc: 15 },
    { count: 10, sides: 10, dc: 17 },
    { count: 18, sides: 10, dc: 19 },
  ],
};

export function harmDice(size: HarmSize, level: number): HarmDice {
  // rules-glossary/rules-definitions/burning-hazard: "takes 1d4 Fire damage". The least the book deals anybody, at any level.
  if (size === "slight") return { count: 1, sides: 4, dc: 10 };
  return TRAPS[size][level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0]!;
}

/** rules-glossary/rules-definitions/falling-hazard: a DC 15 check to come down into water well, and then half the damage. */
export const WATER_DC = 15;
export const HIGHEST_FALL = 5000;

export interface RawHarmCall {
  harm: true;
  /** Whom it comes to, as the narrator names them. Empty for the player's own character. */
  at: string[];
  /** What does it, in a few words of the story: "a falling beam". */
  by: string;
  /** How far they fall, for a fall and nothing else. */
  feet?: number;
  /** They fall into water. */
  water?: true;
  size: HarmSize;
  /** One of the book's damage types, or empty. */
  kind: string;
  /** The saving throw that halves it, where there is a way to escape or withstand it. */
  save?: Ability;
}

const SIZE_WORDS: Record<HarmSize, RegExp> = {
  slight: /slight|light|minor|small|little|scratch/i,
  deadly: /dead|lethal|grave|severe|extreme|terribl/i,
  serious: /./,
};

/** A call for harm from what its line, or the tool, gave it. */
export function harmOf(given: ReadonlyMap<string, string>, at: string[]): RawHarmCall | undefined {
  const by = (given.get("by") ?? "").slice(0, 80);
  const digits = /\d[\d,]*/.exec(given.get("feet") ?? "")?.[0].replace(/,/g, "");
  const feet = digits === undefined ? undefined : Math.min(HIGHEST_FALL, Number(digits));
  if (!by && feet === undefined) return undefined;
  const how = given.get("how") ?? "";
  const size: HarmSize = SIZE_WORDS.slight.test(how) ? "slight" : SIZE_WORDS.deadly.test(how) ? "deadly" : "serious";
  const save = abilityFrom(given.get("save") ?? "");
  return {
    harm: true,
    at,
    by: by || "a fall",
    size,
    kind: damageTypeFrom(given.get("kind") ?? "") ?? "",
    ...(feet !== undefined && feet > 0 ? { feet } : {}),
    ...(/^(?:yes|true|water)$/i.test(given.get("water") ?? "") ? { water: true as const } : {}),
    ...(save ? { save } : {}),
  };
}

export const HARM_ABILITIES = Object.values(ABILITY_NAME).join(", ");
