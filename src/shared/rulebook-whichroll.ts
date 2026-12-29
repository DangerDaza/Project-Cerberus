// Which roll the story calls for, as the Roll screen is told it: read out of
// the latest of the story by an AI, held against the rule book by code, and
// put into the screen's boxes. Nothing is rolled by it.

import type { CheckAsk } from "./rulebook-play.ts";

/** One roll, filled in: everything a request of the narrator's says, and how the moment leans. */
export interface FilledRoll extends Omit<CheckAsk, "id" | "edge" | "because"> {
  edge: "none" | "advantage" | "disadvantage";
  /** What in the story makes it lean, in a few words. Empty where it leans neither way. */
  because: string;
}

export interface WhichRoll {
  /** Null where the story calls for no roll now. */
  roll: FilledRoll | null;
  /** Why it calls for none, in a few words. Empty where it calls for one. */
  why: string;
}
