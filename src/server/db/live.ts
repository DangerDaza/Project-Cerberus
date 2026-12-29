// What still counts. A note, an ending, a condition or anything else read from
// a reply counts only while that reply stands: it has not been undone, and it
// is the version on the page. Nothing is deleted to make that happen, so it
// counts again the moment the reply comes back.
//
// Both answers here are worked out once and kept until something they rest on
// is written.

import type { Graph } from "./graph.ts";

interface Kept {
  runsAt: number;
  runs: ReadonlySet<number>;
  undoneAt: number;
  undone: ReadonlySet<number>;
}

const kept = new WeakMap<Graph, Kept>();

function of(db: Graph): Kept {
  let k = kept.get(db);
  if (!k) kept.set(db, (k = { runsAt: -1, runs: new Set(), undoneAt: -1, undone: new Set() }));
  return k;
}

/** The turns that have been undone. */
export function undoneTurns(db: Graph): ReadonlySet<number> {
  const k = of(db);
  const at = db.version("Turn");
  if (k.undoneAt !== at) {
    k.undone = new Set(db.all<{ id: number }>("MATCH (n:Turn) WHERE n.undone_at IS NOT NULL RETURN n.id AS id").map((r) => r.id));
    k.undoneAt = at;
  }
  return k.undone;
}

/** The readings whose reply stands, each the newest good one of its reply. */
export function liveRuns(db: Graph): ReadonlySet<number> {
  const k = of(db);
  const at = db.version("NoteRun", "Turn", "Message");
  if (k.runsAt === at) return k.runs;
  const undone = undoneTurns(db);
  const shown = new Map(
    db
      .all<{ id: number; variant: number | null }>("MATCH (n:Message) WHERE n.undone_at IS NULL RETURN n.id AS id, n.active_variant_id AS variant")
      .map((m) => [m.id, m.variant]),
  );
  const live = new Set<number>();
  for (const r of db.all<{ id: number; turn: number | null; message: number | null; variant: number | null }>(
    "MATCH (n:NoteRun) WHERE n.status = 'done' AND n.superseded_at IS NULL RETURN n.id AS id, n.turn_id AS turn, n.message_id AS message, n.variant_id AS variant",
  )) {
    if (r.turn !== null && undone.has(r.turn)) continue;
    if (r.message !== null && shown.get(r.message) !== r.variant) continue;
    live.add(r.id);
  }
  k.runs = live;
  k.runsAt = at;
  return live;
}

/** Whether something read by this run still counts. What no run read always does. */
export const runCounts = (db: Graph, runId: number | null): boolean => runId === null || liveRuns(db).has(runId);

/** Whether something decided for this turn, and read by this run, still counts. */
export const counts = (db: Graph, turnId: number | null, runId: number | null): boolean => (turnId === null || !undoneTurns(db).has(turnId)) && runCounts(db, runId);
