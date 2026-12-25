// The line being written, kept with the story.
//
// What you are writing is kept in the browser it is typed in, so it outlives a
// refresh. That alone leaves it on one device: start a line on the PC, pick up
// the phone, and it is not there. So the server keeps a copy for each story,
// and every screen that opens the story is handed it.
//
// The copy is one line of the world file's own notes, `draft:<story>`, beside
// what Undo took off. It carries a number that goes up by one with every
// change, and never goes back, also when the line is emptied. A screen
// remembers the number of the copy it is in step with, and that is how it
// tells "someone changed this on another device" from "this is what I sent".

import type { KeptDraft } from "../shared/types.ts";
import type { WorldDb } from "./db/worlddb.ts";

const keyOf = (storyId: number): string => `draft:${storyId}`;

const NONE: KeptDraft = { text: "", note: "", rev: 0 };

/** What is kept for a story's line. Never fails: something unreadable is nothing kept. */
export function draftOf(world: WorldDb, storyId: number): KeptDraft {
  const kept = world.getMeta(keyOf(storyId));
  if (!kept) return NONE;
  try {
    const v = JSON.parse(kept) as Partial<KeptDraft> | null;
    const rev = typeof v?.rev === "number" && Number.isSafeInteger(v.rev) && v.rev > 0 ? v.rev : 0;
    return { text: typeof v?.text === "string" ? v.text : "", note: typeof v?.note === "string" ? v.note : "", rev };
  } catch {
    return NONE;
  }
}

/** Keeps the line as it stands now. The same words again change nothing, number included. */
export function keepDraft(world: WorldDb, storyId: number, line: { text: string; note: string }): KeptDraft {
  const before = draftOf(world, storyId);
  if (before.text === line.text && before.note === line.note) return before;
  const next: KeptDraft = { text: line.text, note: line.note, rev: before.rev + 1 };
  world.setMeta(keyOf(storyId), JSON.stringify(next));
  return next;
}

/**
 * The line was sent: nothing is being written any more. Every other screen
 * that had the line learns it the next time it fetches the story, instead of
 * offering the same words to be sent a second time.
 */
export function dropDraft(world: WorldDb, storyId: number): KeptDraft {
  return keepDraft(world, storyId, { text: "", note: "" });
}
