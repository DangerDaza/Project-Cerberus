// Time and cost of one story, read out of its world's file.
//
// Every reply keeps what it used and how long it took (`variants`), and so
// does every taking of notes (`note_runs`). The helpers around a story keep
// theirs request by request (used.ts). This reads all three and hands them to
// the sums in shared/usage.ts. A reply that was undone, or a version that was
// written again, is counted all the same: it was asked for and it used what
// it used.

import type { Context, Hono } from "hono";
import { summariseUsage, type StoryUsage, type UsageRow } from "../shared/usage.ts";
import type { Timing, Usage } from "../shared/types.ts";
import { parseJson, type WorldDb } from "./db/worlddb.ts";
import { UserError } from "./errors.ts";
import { listUses } from "./used.ts";

interface VariantUse {
  id: number;
  status: string;
  usage: string | null;
  timing: string | null;
  cost_usd: number | null;
  created_at: string;
}

interface NoteUse {
  kind: string;
  status: string;
  usage: string | null;
  cost_usd: number | null;
  created_at: string;
  finished_at: string | null;
  variant_id: number | null;
}

/** Milliseconds between two saved moments, when both can be read and the second is not before the first. */
export function between(from: string, to: string | null): number | null {
  if (!to) return null;
  const a = Date.parse(from);
  const b = Date.parse(to);
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? b - a : null;
}

/** Every request this story has made that saved what it used: its replies oldest first, then its notes, then its helpers'. */
export function usageRows(world: WorldDb, storyId: number): UsageRow[] {
  // A version nothing was sent for (written or changed by hand) has neither a time nor a count, and is no request.
  const variants = world.db.all<VariantUse>(
    `MATCH (v:Variant), (m:Message) WHERE m.id = v.message_id AND m.story_id = $storyId AND v.status <> 'writing' AND (v.usage IS NOT NULL OR v.timing IS NOT NULL)
     RETURN v.id AS id, v.status AS status, v.usage AS usage, v.timing AS timing, v.cost_usd AS cost_usd, v.created_at AS created_at ORDER BY id`,
    { storyId },
  );
  const notes = world.db.things<NoteUse>("NoteRun", "n.story_id = $storyId AND n.status <> 'writing'", { storyId });
  const rows: UsageRow[] = [];
  for (const v of variants) {
    const timing = parseJson<Timing>(v.timing);
    rows.push({
      job: "reply",
      ok: v.status === "done",
      usage: parseJson<Usage>(v.usage),
      costUsd: v.cost_usd,
      firstTextMs: timing?.firstTextMs ?? null,
      totalMs: timing?.totalMs ?? null,
      at: v.created_at,
      variantId: v.id,
    });
  }
  for (const n of notes) {
    rows.push({
      job: n.kind === "scene" ? "scene" : "notes",
      ok: n.status === "done",
      usage: parseJson<Usage>(n.usage),
      costUsd: n.cost_usd,
      firstTextMs: null,
      totalMs: between(n.created_at, n.finished_at),
      at: n.created_at,
      variantId: n.variant_id,
    });
  }
  for (const { body, at } of listUses(world, storyId)) {
    // A silent helper's row carries what it used and nothing else, whatever was saved with it.
    const beside = body.beside === true;
    rows.push({
      // The heads' talk beside a story, since shelved, kept its use under a name of its own: it is counted with the heads.
      job: (body.job as string) === "headsChat" ? "heads" : body.job,
      ok: beside ? true : body.ok === true,
      usage: body.usage ?? null,
      costUsd: body.costUsd ?? null,
      firstTextMs: null,
      totalMs: beside ? null : (body.ms ?? null),
      at,
      variantId: null,
      ...(beside ? { beside: true } : {}),
    });
  }
  return rows;
}

export function storyUsage(world: WorldDb, storyId: number): StoryUsage {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  return summariseUsage(usageRows(world, storyId));
}

export interface UsageDeps {
  world: (c: Context) => WorldDb;
  id: (c: Context, name: string) => number;
}

export function usageRoutes(hono: Hono, d: UsageDeps): void {
  hono.get("/api/worlds/:world/stories/:story/usage", (c) => c.json({ usage: storyUsage(d.world(c), d.id(c, "story")) }));
}
