// The words the screen says about a telling that was left. Pure, so they can
// be checked without a page.

import type { OtherTelling } from "../../shared/types.ts";

/** How much comes back with a telling: its turns, or, when it has none, what was done between two turns. */
export function sizeOf(t: Pick<OtherTelling, "turns" | "events">): string {
  if (t.turns > 0) return t.turns === 1 ? "1 turn" : `${t.turns} turns`;
  return t.events === 1 ? "One thing done between turns" : `${t.events} things done between turns`;
}

/** One telling in a sentence or two: how much it holds, when it was left and how it begins. `left` is "5 minutes ago" or the like. */
export function tellingWords(t: OtherTelling, left: string): string {
  const head = `${sizeOf(t)}${left ? `, left ${left}` : ""}.`;
  return t.begins ? `${head} It begins: “${t.begins}”` : head;
}
