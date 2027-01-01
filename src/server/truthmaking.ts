// Thinking up a story's mystery, away from the story: nobody waits for it.
// The plan is written, checked by a second request that did not write it, and
// sent back to be mended when it does not hold.

import type { TruthNow } from "../shared/truth.ts";
import { MYSTERY_LINE } from "../shared/truth.ts";
import { makeConnector, resolveModel } from "./ai/connect.ts";
import { aiOptions } from "./ai/inforce.ts";
import { estimateCostUsd } from "./ai/pricing.ts";
import type { Prompt } from "./ai/types.ts";
import type { AppDb } from "./db/appdb.ts";
import type { WorldDb } from "./db/worlddb.ts";
import { UserError } from "./errors.ts";
import { buildMysteryCheck, buildMysteryPrompt, getTruth, mysteryAsk, mysteryView, putMystery, readMystery, readMysteryCheck } from "./rules/truth.ts";
import { useOf } from "./used.ts";

/** How many plans are written before it is given up. */
export const MYSTERY_TRIES = 3;

export class MysteryMaker {
  private readonly app: AppDb;
  private readonly going = new Map<string, AbortController>();
  private readonly failed = new Map<string, string>();

  /** For a test in a world of its own. The app never listens: a plan that was thrown out may look like the one that was not. */
  onRefused: ((plan: string, why: readonly string[]) => void) | null = null;

  constructor(app: AppDb) {
    this.app = app;
  }

  private key = (world: WorldDb, storyId: number): string => `${world.id}/${storyId}`;

  now(world: WorldDb, storyId: number): TruthNow {
    const key = this.key(world, storyId);
    return { mystery: mysteryView(world, storyId), making: this.going.has(key), failed: this.failed.get(key) ?? "" };
  }

  /** Starts on one and returns at once. What is there stays until the new one holds. */
  begin(world: WorldDb, storyId: number, raw: unknown, byRules: boolean): Promise<void> {
    if (!getTruth(this.app)) throw new UserError("Mysteries are switched off. Switch them on in Settings.", 409);
    const key = this.key(world, storyId);
    if (this.going.has(key)) throw new UserError("One is being thought up already.", 409);
    const job = this.app.getNarrator();
    const row = job.connectionId === null ? undefined : this.app.getConnection(job.connectionId);
    if (!row) throw new UserError("No AI is set up to think one up. Add a connection in Settings.", 409);
    const ask = mysteryAsk(world, storyId, byRules, typeof raw === "string" ? raw.slice(0, MYSTERY_LINE) : "");
    if (ask.free.length < 2 || ask.places.length === 0) throw new UserError("A mystery needs at least two people who could be behind it, and one place. Add them to the world first.", 409);
    const model = resolveModel(row, job.model);
    const stop = new AbortController();
    this.going.set(key, stop);
    this.failed.delete(key);

    const say = async (prompt: Prompt, maxTokens: number): Promise<string> => {
      const used = useOf({ world, storyId, as: "mystery" });
      try {
        // Not one word of this goes to the prompt log: it is the answer.
        const result = await makeConnector(row).stream({ prompt, model, effort: job.effort, maxTokens, signal: stop.signal, options: aiOptions("narrator") }, () => {});
        this.app.addCost(estimateCostUsd(result.model || model, result.usage) ?? 0);
        used(!result.problem, result.model || model, result.usage);
        return result.problem === "refusal" ? "" : result.text;
      } catch (err) {
        used(false, model, null);
        throw err;
      }
    };
    const run = async (): Promise<string> => {
      let refused: string[] = [];
      let before = "";
      for (let i = 0; i < MYSTERY_TRIES; i++) {
        before = await say(buildMysteryPrompt(ask, refused, before), 12_000);
        if (stop.signal.aborted) return "";
        const card = readMystery(before, ask);
        if ("why" in card) {
          refused = [card.why];
          this.onRefused?.(before, refused);
          continue;
        }
        // A check that can't be read has not passed anything. It is asked for once more: nothing is known against the plan.
        let against = readMysteryCheck(await say(buildMysteryCheck(ask, card), 12_000));
        if (against === null && !stop.signal.aborted) against = readMysteryCheck(await say(buildMysteryCheck(ask, card), 12_000));
        if (stop.signal.aborted) return "";
        if (against !== null && against.breaks.length === 0) {
          putMystery(world, storyId, card);
          return "";
        }
        // All of it goes back, the small things too: it is being mended anyway.
        refused = against === null ? ["A second reader could not make sense of it."] : [...against.breaks, ...against.small];
        this.onRefused?.(before, refused);
      }
      return `${MYSTERY_TRIES} were thought up and none of them held together. Try again, or say what it should be about.`;
    };
    return run()
      .catch((err: unknown) => (stop.signal.aborted ? "" : err instanceof UserError ? err.message : "The AI could not be reached. Try again."))
      .then((why) => {
        this.going.delete(key);
        if (why) this.failed.set(key, why);
      });
  }

  stop(world: WorldDb, storyId: number): void {
    this.going.get(this.key(world, storyId))?.abort();
    this.failed.delete(this.key(world, storyId));
  }
}
