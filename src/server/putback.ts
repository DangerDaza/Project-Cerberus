// Undo has a way back.
//
// Undo never removes anything from a world's file. It marks a turn, or one
// event, as undone, and sets people back as they stood in the scene. Every
// other part (the notes, the rule book, the tracker, the heads) only looks at
// whether a reply is still part of the story. So the exact opposite can be
// done, as long as nothing else has happened to the story in between: the
// marks come off again, and the scene's cast is set as it stood before Undo.
//
// What was undone is kept as a short stack in one line of the world file's
// `meta`, one stack per story. No new table and no new column, so nothing
// here clashes with another part's numbered changes to the file.
//
// The one thing that cannot be put back is the start of a new scene. Undoing
// it removes what the app set in motion when that scene began, and those rows
// are not kept anywhere. Undo across a scene's start therefore empties the
// stack.

import type { WorldDb } from "./db/worlddb.ts";

/** How someone stood in a scene straight before Undo changed it. `here` is null when they were not in it at all. */
export interface CastBefore {
  sceneId: number;
  personId: number;
  here: { present: boolean; state: string } | null;
}

/** One thing Undo took off a story. */
export interface Undone {
  kind: "turn" | "event";
  /** The turn's id, or the event's message id. */
  id: number;
  cast: CastBefore[];
  /** What Undo handed back to the line, so the screen can take it off again. */
  line: { text: string; note: string };
  /** How the story stood straight after this Undo. It can be put back only while the story still stands so. */
  mark: string;
}

/** More Undos in a row than this, and the oldest can no longer be put back. */
const MOST = 50;

const keyOf = (storyId: number): string => `undone:${storyId}`;

/**
 * How a story stands, in a few numbers: how many lines are part of it, which
 * is the newest, and which version of that one is showing. Anything that adds
 * to the story, takes from it or swaps its newest reply changes this.
 */
export function standing(world: WorldDb, storyId: number): string {
  const row = world.db.get<{ n: number; last: number | null }>(
    "SELECT COUNT(*) AS n, MAX(id) AS last FROM messages WHERE story_id = ? AND undone_at IS NULL",
    storyId,
  );
  const last = row?.last ?? null;
  const version = last === null ? null : (world.db.get<{ v: number | null }>("SELECT active_variant_id AS v FROM messages WHERE id = ?", last)?.v ?? null);
  return `${row?.n ?? 0}:${last ?? 0}:${version ?? 0}`;
}

const isUndone = (v: unknown): v is Undone => {
  if (typeof v !== "object" || v === null) return false;
  const u = v as Partial<Undone>;
  return (u.kind === "turn" || u.kind === "event") && typeof u.id === "number" && typeof u.mark === "string" && Array.isArray(u.cast) && typeof u.line === "object" && u.line !== null;
};

/** What Undo has taken off this story, oldest first. Anything unreadable counts as nothing. */
export function undoneStack(world: WorldDb, storyId: number): Undone[] {
  const kept = world.getMeta(keyOf(storyId));
  if (!kept) return [];
  try {
    const parsed: unknown = JSON.parse(kept);
    return Array.isArray(parsed) && parsed.every(isUndone) ? parsed : [];
  } catch {
    return [];
  }
}

export function keepStack(world: WorldDb, storyId: number, stack: Undone[]): void {
  if (stack.length === 0 && !world.getMeta(keyOf(storyId))) return;
  world.setMeta(keyOf(storyId), stack.length === 0 ? "" : JSON.stringify(stack.slice(-MOST)));
}

/** Whether the newest thing Undo took off can be put back as the story stands now. */
export function canPutBack(world: WorldDb, storyId: number): boolean {
  const top = undoneStack(world, storyId).at(-1);
  return top !== undefined && top.mark === standing(world, storyId);
}
