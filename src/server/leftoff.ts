// Where you left off.
//
// Coming back to a story after days away, the newest reply is on the screen
// and little else: what led up to it has to be read back for. With this
// switched on, a story opened after hours away shows a few quiet lines above
// the line you write on: how long ago you were here, what the scene before
// this one came to, and what is still open.
//
// Nothing here is written for the occasion and no AI is asked for anything.
// Every line is something the app already keeps and already shows on a page
// of its own: the account of a finished scene (Memory) and the quests that are
// open (Owed and promised). So it can say nothing the player has not been
// shown, and it costs nothing.

import type { AppDb } from "./db/appdb.ts";
import type { WorldDb } from "./db/worlddb.ts";
import { listQuests } from "./rules/quests.ts";
import type { LeftOff, Scene } from "../shared/types.ts";

export const getLeftOff = (app: AppDb): boolean => app.getSetting<boolean>("leftoff.on", false) === true;
export const setLeftOff = (app: AppDb, on: boolean): void => app.setSetting("leftoff.on", on);

/** How many open quests are named. More than this and the lines stop being a glance. */
export const MOST_QUESTS = 5;

/**
 * What a story's screen needs to say where it was left. Null for a story with
 * nothing in it yet. `scenes` is the story's scenes in order, which whoever
 * asks has already read.
 */
export function leftOffOf(world: WorldDb, storyId: number, scenes: readonly Scene[]): LeftOff | null {
  // The newest thing in the story, whoever wrote it. A reply given another
  // version is the same line, so its first writing counts: near enough for
  // "three days ago".
  const newest = world.db.get<{ at: string | null }>("MATCH (n:Message) WHERE n.story_id = $storyId AND n.undone_at IS NULL RETURN max(n.created_at) AS at", { storyId });
  if (!newest?.at) return null;

  // The scene before the one the story is in, when its account has been written.
  const last = scenes.filter((s) => s.status === "ended").at(-1);
  const account = last ? world.memory.sceneNoteText(last.id)?.text.trim() : undefined;

  const open = listQuests(world, storyId).filter((q) => q.state === "open");
  return {
    at: newest.at,
    before: last && account ? { place: last.place, text: account } : null,
    quests: open.slice(0, MOST_QUESTS).map((q) => q.text),
    moreQuests: Math.max(0, open.length - MOST_QUESTS),
  };
}
