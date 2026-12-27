// What the Attack and Cast screens are filled in with: read out of the latest
// of the story by an AI, held against the sheets by code, and put into the
// screen's boxes. Nothing is rolled or spent by it.

import type { Cover } from "./rulebook-attack.ts";
import type { FilledRoll } from "./rulebook-whichroll.ts";

export interface FilledAttack extends Pick<FilledRoll, "edge" | "because"> {
  personId: number;
  /** 0 where the story does not say whom. */
  targetId: number;
  /** The name of an attack on their sheet, or empty where the story does not say with what. */
  attack: string;
  how: "melee" | "ranged" | "";
  cover: Cover;
  /** Within 5 feet of the target. Null where the story does not say. */
  close: boolean | null;
  longRange: boolean;
  crowded: boolean;
  /** To be knocked out rather than killed. */
  knockOut: boolean;
}

export interface FilledCast extends Pick<FilledRoll, "edge" | "because"> {
  personId: number;
  /** The name of a spell they can cast. */
  spell: string;
  targets: number[];
  /** The spell slot the player named, or 0 for the lowest that will do. */
  slot: number;
  ritual: boolean;
}

/** One of them, or null and why in a few words where the story calls for none now. */
export interface Which<T> {
  fill: T | null;
  why: string;
}
