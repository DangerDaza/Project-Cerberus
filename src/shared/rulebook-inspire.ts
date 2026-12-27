// Heroic Inspiration: "you can expend it to reroll any die immediately after
// rolling it, and you must use the new roll". A Human has it after every Long
// Rest (character-origins/character-species/species-descriptions/human).
//
// A line that somebody could still do so with keeps its dice and what was
// asked for. The line is then made again from the same request with one die
// thrown anew, so everything that hung on it comes out as it now must.

import type { Tested } from "./rulebook-mend.ts";

/** One die: whose it was, how many sides, and what came up. */
export interface Rolled {
  who: number;
  sides: number;
  n: number;
}
export interface Tape {
  /** Which part of the app made the line. */
  did: "check" | "hp" | "attack" | "grab" | "cast" | "use" | "rest" | "fight";
  request: unknown;
  dice: Rolled[];
  /** Its attack rolls, checks and saving throws, in the order they were thrown (rulebook-mend.ts). */
  tests?: Tested[];
}

/** A die that can be thrown again, by where it stands on the tape. */
export interface Again extends Rolled {
  at: number;
}

/** What the play screen offers: whose Heroic Inspiration, on which line, and which dice. */
export interface InspireView {
  messageId: number;
  personId: number;
  name: string;
  dice: Again[];
}

/** What the screen sends to throw one again. */
export interface InspireRequest {
  messageId: number;
  at: number;
}

/**
 * The dice of someone's on a line that are worth throwing again: their lowest
 * d20, and of the others the one with the most to gain. The rule lets them take
 * any; every other choice gains less.
 */
export function worthAgain(dice: readonly Rolled[], who: number): Again[] {
  const mine = dice.map((d, at) => ({ ...d, at })).filter((d) => d.who === who && d.n < d.sides);
  const low = mine.filter((d) => d.sides === 20).sort((a, b) => a.n - b.n)[0];
  const gain = (d: Rolled): number => (d.sides + 1) / 2 - d.n;
  const other = mine.filter((d) => d.sides !== 20 && gain(d) > 0).sort((a, b) => gain(b) - gain(a))[0];
  return [low, other].filter((d): d is Again => d !== undefined);
}

/** "the 4 on the d20". */
export const dieWords = (d: Rolled): string => `the ${d.n} on the d${d.sides}`;

/** What a line says once one of its dice was thrown again. */
export const againWords = (by: { who: string; was: number; sides: number; now: number }): string =>
  `Heroic Inspiration: ${by.who} threw one die again, a ${by.was} on the d${by.sides} that became a ${by.now}.`;
