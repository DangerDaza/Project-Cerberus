// What a story's helpers used: the tracker, the two heads, the pretend player
// and the rest. The narrator's replies and the note-taker's notes keep what
// they use with the reply or the notes themselves (`variants`, `note_runs`);
// a helper has no row of its own to keep it in, so it is kept here, one entry
// a request, in the same table the rest of a world's bookkeeping lives in.
//
// Two things are deliberate:
//
//   - An entry carries the story and nothing else: no reply and no notes run.
//     An entry tied to a reply stops counting when the reply is undone, and a
//     request that was made was made, whatever became of its reply.
//   - Some helpers work in silence: whether they had anything to do is itself
//     something the page must not show. What such a helper used is kept under
//     the job it works beside, marked `beside`, with no time. The sums add its
//     tokens and its cost to that job's line and count no request for it, so
//     nothing on a screen, and nothing in the file, says that it ran.

import type { Usage } from "../shared/types.ts";
import type { UsageJob } from "../shared/usage.ts";
import { estimateCostUsd } from "./ai/pricing.ts";
import type { WorldDb } from "./db/worlddb.ts";

/** The kind of a usage entry in a world's rules store. */
export const USE = "use";

/** A helper's own job, or the job a silent helper works beside. */
export type KeptJob = Exclude<UsageJob, "reply">;

export interface UseBody {
  job: KeptJob;
  /** Set when this is no request of its own on any screen: its tokens and cost join the job's line. */
  beside?: true;
  model: string;
  /** Whether it came back whole. */
  ok: boolean;
  usage: Usage | null;
  /** In US dollars, where the model's price is known. */
  costUsd: number | null;
  /** From sending to the end. Never kept for a silent helper. */
  ms: number | null;
}

/** Where a request's use is kept. */
export interface Keep {
  world: WorldDb;
  storyId: number;
  as: KeptJob;
  beside?: boolean;
}

/**
 * Keeps what one request used. Never throws: a count that cannot be written
 * must not stop the work it counts, and the world may be closing.
 */
export function keepUse(
  keep: Keep,
  r: { ok: boolean; model: string; usage: Usage | null; ms: number | null },
): void {
  try {
    // A silent helper that used nothing has nothing to add, and leaves nothing.
    if (keep.beside && !r.usage) return;
    const body: UseBody = {
      job: keep.as,
      ...(keep.beside ? { beside: true as const } : {}),
      model: r.model,
      ok: keep.beside ? true : r.ok,
      usage: r.usage,
      costUsd: estimateCostUsd(r.model, r.usage) ?? null,
      ms:
        keep.beside || r.ms === null || !Number.isFinite(r.ms) || r.ms < 0
          ? null
          : Math.round(r.ms),
    };
    keep.world.rules.open.add({ kind: USE, storyId: keep.storyId, body });
  } catch {
    // Nothing to do: the count is short by one.
  }
}

/**
 * Starts the clock on one request. What it gives back is called when the
 * request is over, with how it went; only the first call counts, so it can be
 * called where the answer arrives and again where a failure is caught.
 */
export function useOf(
  keep: Keep | undefined,
): (ok: boolean, model: string, usage: Usage | null) => void {
  const started = Date.now();
  let kept = false;
  return (ok, model, usage) => {
    if (!keep || kept) return;
    kept = true;
    keepUse(keep, { ok, model, usage, ms: Date.now() - started });
  };
}

/** Every helper request one story has kept, oldest first. */
export function listUses(
  world: WorldDb,
  storyId: number,
): { body: UseBody; at: string }[] {
  return world.rules.open
    .listOfStory<UseBody>([USE], storyId)
    .map((e) => ({ body: e.body, at: e.createdAt }));
}
