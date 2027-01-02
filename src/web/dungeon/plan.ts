// The plan of the dungeon the party is in, as the server sent it. It comes anew with every look at the story, and what is
// drawn from it is costly to draw: as long as nothing of it has changed, this answers with the one it had.

import type { Dungeon } from "../../shared/dungeon.ts";

let kept: { d: Dungeon; text: string } | null = null;
const known = new WeakMap<Dungeon, Dungeon>();

export function planNow(sent: Dungeon): Dungeon {
  const had = known.get(sent);
  if (had) return had;
  const text = JSON.stringify(sent);
  if (kept?.text !== text) kept = { d: sent, text };
  known.set(sent, kept.d);
  return kept.d;
}
