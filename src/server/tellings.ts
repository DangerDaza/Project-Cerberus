// The telling you left.
//
// Undo takes turns off a story and "Put it back" returns them, but only until
// something else happens: play on differently and what Undo took off could
// never be reached again. With this switched on it can. The turns that were
// left are a telling of their own, and the story can be swapped over to it:
// everything played since the place the two part comes off (and becomes a
// telling that was left in its turn), and the turns that were waiting go back
// on.
//
// Nothing new is stored about a turn. Undo already only marks a turn as not
// part of the story, and every other part (the notes, the rule book, the
// tracker, the heads, the quests) only looks at that mark. So one telling at a
// time is the story, and the rest of the world never sees two versions of the
// same evening.
//
// A telling lasts as long as its scene. Ending a scene sets the wider world
// moving from what happened in it, and that cannot be taken back, so a telling
// left in an earlier scene is no longer offered.
//
// What is kept is a short list in one line of the world file's `meta`, one
// list per story. The telling left most recently needs no line of its own: it
// is the Put-it-back stack, which stays where it is once it has gone stale.

import type { AppDb } from "./db/appdb.ts";
import type { WorldDb } from "./db/worlddb.ts";
import { standing, undoneStack, type Undone } from "./putback.ts";
import type { OtherTelling } from "../shared/types.ts";

export const getTellings = (app: AppDb): boolean => app.getSetting<boolean>("tellings.on", false) === true;
export const setTellings = (app: AppDb, on: boolean): void => app.setSetting("tellings.on", on);

/** A run of turns that Undo took off a story and that play then moved on from. */
export interface LeftTelling {
  /** 0 for the one left most recently, which is still the Put-it-back stack. Kept ones count up from 1. */
  id: number;
  /** The scene it was played in. */
  sceneId: number;
  /** The newest line it shares with the story it was left for: the place the two part. */
  forkId: number;
  /** Which version of that line it was written from. Null when that line has no versions. */
  forkVersion: number | null;
  /** What was taken off, in the order Undo took it: the story's newest first. */
  undone: Undone[];
}

/** More tellings than this in one story, and the one left longest ago is let go. */
export const MOST_TELLINGS = 5;

/** More turns than this between two tellings, and the swap is refused. */
export const MOST_TURNS = 200;

const keyOf = (storyId: number): string => `tellings:${storyId}`;

const isUndone = (v: unknown): v is Undone => {
  if (typeof v !== "object" || v === null) return false;
  const u = v as Partial<Undone>;
  return (u.kind === "turn" || u.kind === "event") && typeof u.id === "number" && Array.isArray(u.cast) && typeof u.line === "object" && u.line !== null;
};

const isLeft = (v: unknown): v is LeftTelling => {
  if (typeof v !== "object" || v === null) return false;
  const t = v as Partial<LeftTelling>;
  return (
    typeof t.id === "number" &&
    t.id > 0 &&
    typeof t.sceneId === "number" &&
    typeof t.forkId === "number" &&
    (t.forkVersion === null || typeof t.forkVersion === "number") &&
    Array.isArray(t.undone) &&
    t.undone.length > 0 &&
    t.undone.every(isUndone)
  );
};

/** The tellings kept for this story, oldest first. Anything unreadable counts as nothing. */
export function keptTellings(world: WorldDb, storyId: number): LeftTelling[] {
  const kept = world.getMeta(keyOf(storyId));
  if (!kept) return [];
  try {
    const parsed: unknown = JSON.parse(kept);
    return Array.isArray(parsed) ? parsed.filter(isLeft) : [];
  } catch {
    return [];
  }
}

function keepTellings(world: WorldDb, storyId: number, tellings: LeftTelling[]): void {
  if (tellings.length === 0 && !world.getMeta(keyOf(storyId))) return;
  world.setMeta(keyOf(storyId), tellings.length === 0 ? "" : JSON.stringify(tellings.slice(-MOST_TELLINGS)));
}

/** The newest line that is part of the story, or 0 for a story with none. */
export function newestLine(world: WorldDb, storyId: number): number {
  return world.db.get<{ last: number | null }>("MATCH (n:Message) WHERE n.story_id = $storyId AND n.undone_at IS NULL RETURN max(n.id) AS last", { storyId })?.last ?? 0;
}

/** The scene an undone turn or event was played in. */
function sceneOf(world: WorldDb, u: Undone): number | null {
  if (u.kind === "turn") return world.getTurn(u.id)?.scene_id ?? null;
  return world.getMessage(u.id)?.scene_id ?? null;
}

/**
 * A Put-it-back stack read as a telling. Each entry's `mark` says how the
 * story stood straight after that Undo, as "lines:newest:version", so the last
 * entry's mark names the place the two tellings part.
 */
export function fromStack(world: WorldDb, stack: readonly Undone[]): LeftTelling | null {
  const last = stack.at(-1);
  if (!last) return null;
  const [, newest, version] = last.mark.split(":").map(Number);
  if (!newest || !Number.isInteger(newest)) return null;
  const sceneId = sceneOf(world, last);
  if (sceneId === null) return null;
  return { id: 0, sceneId, forkId: newest, forkVersion: version && Number.isInteger(version) ? version : null, undone: [...stack] };
}

/** Whether what Undo took off is still off, so that it can be put back on. */
function stillOff(world: WorldDb, u: Undone): boolean {
  if (u.kind === "turn") {
    const turn = world.getTurn(u.id);
    return turn !== undefined && turn.undone_at !== null;
  }
  const m = world.getMessage(u.id);
  return m !== undefined && m.undone_at !== null && m.turn_id === null;
}

/**
 * Whether the story can be swapped over to this telling as it stands now.
 *
 * The scene must be the one it was played in. The line the two part at must
 * still be in the story, and must be where a turn ends: a roll or an arrival
 * that a later turn took up as its own cannot be stopped at, because that turn
 * comes off whole. And every turn of the telling must still be off the story.
 */
export function reachable(world: WorldDb, storyId: number, t: LeftTelling): boolean {
  if (t.undone.length === 0) return false;
  if (world.currentScene(storyId)?.id !== t.sceneId) return false;
  const fork = world.getMessage(t.forkId);
  if (!fork || fork.story_id !== storyId || fork.undone_at !== null) return false;
  if (fork.turn_id !== null) {
    const end = world.db.get<{ last: number | null }>("MATCH (n:Message) WHERE n.turn_id = $turnId AND n.undone_at IS NULL RETURN max(n.id) AS last", { turnId: fork.turn_id })?.last;
    if (end !== fork.id) return false;
  }
  if (t.forkVersion !== null && !world.listVariants(fork.id).some((v) => v.id === t.forkVersion)) return false;
  return t.undone.every((u) => stillOff(world, u));
}

/**
 * The telling left most recently, when it has not been kept yet: the
 * Put-it-back stack once the story has moved on from it. Null while the stack
 * can still simply be put back, and when there is none.
 */
function justLeft(world: WorldDb, storyId: number): LeftTelling | null {
  const stack = undoneStack(world, storyId);
  const top = stack.at(-1);
  if (!top || top.mark === standing(world, storyId)) return null;
  return fromStack(world, stack);
}

/** Every telling the story can be swapped over to now, the one left most recently first. */
export function tellingsInReach(world: WorldDb, storyId: number): LeftTelling[] {
  const out: LeftTelling[] = [];
  const recent = justLeft(world, storyId);
  if (recent && reachable(world, storyId, recent)) out.push(recent);
  for (const t of keptTellings(world, storyId).reverse()) {
    if (reachable(world, storyId, t)) out.push(t);
  }
  return out;
}

/**
 * Keeps a telling for later, and forgets `drop` (the one the story has just
 * been swapped over to). Tellings from a scene that is over are dropped here
 * too: they can never be offered again.
 */
export function keepLeft(world: WorldDb, storyId: number, left: Omit<LeftTelling, "id"> | null, drop: number | null = null): void {
  const sceneId = world.currentScene(storyId)?.id;
  const kept = keptTellings(world, storyId).filter((t) => t.id !== drop && t.sceneId === sceneId);
  if (left && left.undone.length > 0 && left.sceneId === sceneId) {
    const id = Math.max(0, ...keptTellings(world, storyId).map((t) => t.id)) + 1;
    kept.push({ ...left, id });
  }
  keepTellings(world, storyId, kept);
}

/**
 * Before a new Undo starts a Put-it-back stack of its own: the stale stack it
 * would write over is kept as a telling, if the story could still be swapped
 * over to it.
 */
export function keepStaleStack(world: WorldDb, storyId: number, stale: readonly Undone[]): void {
  const t = fromStack(world, stale);
  if (t && reachable(world, storyId, t)) keepLeft(world, storyId, t);
}

const CUT = 80;

function cut(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= CUT) return flat;
  const short = flat.slice(0, CUT);
  const space = short.lastIndexOf(" ");
  return `${(space > CUT / 2 ? short.slice(0, space) : short).trimEnd()}…`;
}

/** What the screen is told about a telling: how much comes back, how it begins and when it was left. */
export function describeTelling(world: WorldDb, t: LeftTelling): OtherTelling {
  let turns = 0;
  let events = 0;
  let begins = "";
  let leftAt = "";
  // The story's oldest first, which is the order it would be read in.
  for (const u of [...t.undone].reverse()) {
    if (u.kind === "event") {
      const m = world.getMessage(u.id);
      events++;
      if (!leftAt && m?.undone_at) leftAt = m.undone_at;
      continue;
    }
    const turn = world.getTurn(u.id);
    if (!turn || turn.undone_at === null) continue;
    turns++;
    if (!leftAt) leftAt = turn.undone_at;
    if (begins) continue;
    const lines = world.db.all<{ role: string; text: string }>(
      "MATCH (n:Message) WHERE n.turn_id = $turnId AND n.undone_at = $at AND n.role <> 'event' RETURN n.id AS id, n.role AS role, n.text AS text ORDER BY id",
      { turnId: u.id, at: turn.undone_at },
    );
    const first = lines.find((l) => l.role === "player" && l.text.trim()) ?? lines.find((l) => l.text.trim());
    if (first) begins = cut(first.text);
  }
  return { id: t.id, turns, events, begins, leftAt };
}
