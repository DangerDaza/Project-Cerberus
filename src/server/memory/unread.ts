// Lines that were brought in from somewhere else and that no note has been
// taken on yet. A story that is played has its notes taken reply by reply; one
// that arrives whole, from a chat, has none, and taking them costs an AI
// request for every reply. So they are taken only when asked for, and this
// says how much there is to take.

import type { WorldDb } from "../db/worlddb.ts";

/**
 * How the account of a scene opens while it has not been read. A scene that
 * was brought in is given this in place of an account, so that the narrator is
 * never sent a whole chat, and so that it is known which scenes are still to read.
 */
export const UNREAD_MARK = "Brought in from a chat and not read into memory yet.";

const SHOWN = 280;

/**
 * How many of a story's newest brought-in scenes say where they began and ended.
 * Every earlier scene is told to the narrator with every reply, so in a chat of
 * thousands of lines the older ones stand under the mark alone.
 */
export const STAND_INS_WITH_LINES = 10;

/** The account a brought-in scene stands under until it is read: where it began and where it ended, word for word. */
export function standInAccount(first: string, last: string): string {
  const cut = (text: string, fromEnd: boolean): string => {
    const flat = text.replace(/\s+/g, " ").trim();
    if (flat.length <= SHOWN) return flat;
    return fromEnd ? `…${flat.slice(-SHOWN).trimStart()}` : `${flat.slice(0, SHOWN).trimEnd()}…`;
  };
  const bits = [UNREAD_MARK];
  if (first.trim()) bits.push(`It began: ${cut(first, false)}`);
  if (last.trim() && last !== first) bits.push(`It ended: ${cut(last, true)}`);
  return bits.join("\n");
}

/** One thing still to read: a reply's notes, or a finished scene's account. */
export type OldStep = { turnId: number } | { sceneId: number };

/**
 * What of a story is still to read, in the story's own order: each scene's
 * replies, then the scene's account. A reply counts as read once notes were
 * taken on the version that stands; a scene, once its stand-in was replaced.
 */
export function unreadSteps(world: WorldDb, storyId: number): OldStep[] {
  const turns = world.db.all<{ turn_id: number; seq: number }>(
    `SELECT t.id AS turn_id, sc.seq
       FROM turns t
       JOIN scenes sc ON sc.id = t.scene_id AND sc.status != 'undone'
       JOIN messages m ON m.turn_id = t.id AND m.role = 'narrator' AND m.undone_at IS NULL
      WHERE t.story_id = ? AND t.undone_at IS NULL AND m.active_variant_id IS NOT NULL AND TRIM(m.text) != ''
        AND NOT EXISTS (SELECT 1 FROM note_runs r WHERE r.kind = 'reply' AND r.turn_id = t.id AND r.variant_id = m.active_variant_id AND r.status = 'done')
      ORDER BY t.id`,
    storyId,
  );
  const scenes = world.db.all<{ scene_id: number; seq: number }>(
    `SELECT sc.id AS scene_id, sc.seq
       FROM scenes sc
       JOIN scene_notes n ON n.scene_id = sc.id
      WHERE sc.story_id = ? AND sc.status = 'ended' AND n.run_id IS NULL AND n.edited = 0 AND substr(n.text, 1, ?) = ?
      ORDER BY sc.seq`,
    storyId,
    UNREAD_MARK.length,
    UNREAD_MARK,
  );
  const steps: { seq: number; kind: number; id: number; step: OldStep }[] = [
    ...turns.map((t) => ({ seq: t.seq, kind: 0, id: t.turn_id, step: { turnId: t.turn_id } })),
    ...scenes.map((s) => ({ seq: s.seq, kind: 1, id: s.scene_id, step: { sceneId: s.scene_id } })),
  ];
  return steps.sort((a, b) => a.seq - b.seq || a.kind - b.kind || a.id - b.id).map((s) => s.step);
}

/** Whether a scene still stands under its stand-in account. */
export function isUnreadScene(world: WorldDb, sceneId: number): boolean {
  const row = world.db.get<{ text: string; run_id: number | null; edited: number }>("SELECT text, run_id, edited FROM scene_notes WHERE scene_id = ?", sceneId);
  return row !== undefined && row.run_id === null && row.edited === 0 && row.text.startsWith(UNREAD_MARK);
}
