// Pictures being drawn: portraits, held here until someone keeps one, and
// scenes, which go under the reply they were drawn from.
//
// Nothing here holds a story up. A picture that fails leaves the story as it
// was and says why in one line under the reply.

import { randomBytes, randomInt } from "node:crypto";
import { graphFor, PORTRAIT_SIZE, SCENE_SIZE, WorkflowProblem, type PortraitJob, type SceneDrawing, type ScenePictures, type Size, type Way } from "../../shared/pictures.ts";
import type { PlayState } from "../../shared/types.ts";
import { AiError } from "../ai/types.ts";
import type { AppDb } from "../db/appdb.ts";
import type { MessageRow, WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { Comfy, type Drawn } from "./comfy.ts";
import { buildMomentPrompt, momentText } from "./describe.ts";
import { describe } from "./describing.ts";
import { carryPicture, everDrawn, getAddress, getJob, keepPicture, listPictures, listWays, removePictures, swapPicture } from "./store.ts";

/** Portraits held at once. The oldest finished one makes room for a new one. */
const PORTRAITS_HELD = 6;
/** Pictures of either kind on their way at once. */
const MOST_AT_ONCE = 6;
/** After this many failures in a row, scenes are no longer drawn by themselves until one has worked. */
const GIVE_UP_AFTER = 2;

interface Portrait extends PortraitJob {
  drawn: Drawn | null;
  abort: AbortController;
}

interface Drawing extends SceneDrawing {
  variantId: number;
  abort: AbortController;
}

export interface StudioHooks {
  /** The story as its player's screen has it. */
  state: (world: WorldDb, storyId: number) => PlayState;
  /** Says that something about a story's pictures has changed. */
  changed: (world: WorldDb, storyId: number) => void;
}

function wordsOf(err: unknown): string {
  if (err instanceof UserError || err instanceof WorkflowProblem) return err.message;
  if (err instanceof AiError) return `The AI could not describe the picture. ${err.failure.title}`;
  console.error(err);
  return "Something went wrong while the picture was made.";
}

export class Studio {
  private readonly app: AppDb;
  private readonly hooks: StudioHooks;
  private readonly portraits = new Map<string, Portrait>();
  /** Scenes on their way or failed, by world and story, then by reply. */
  private readonly scenes = new Map<string, Map<number, Drawing>>();
  private readonly work = new Set<Promise<void>>();
  private failures = 0;
  /** How often ComfyUI is asked how far it is. Tests ask more often. */
  lookEvery: number | undefined = undefined;

  constructor(app: AppDb, hooks: StudioHooks) {
    this.app = app;
    this.hooks = hooks;
  }

  on(): boolean {
    return getAddress(this.app) !== "";
  }

  comfy(address = getAddress(this.app)): Comfy {
    if (!address) throw new UserError("Pictures are not set up yet. Say where ComfyUI is in Settings, under Pictures.", 409);
    return new Comfy(address, this.lookEvery);
  }

  private way(kind: "portrait" | "scene", id?: string): Way {
    const ways = listWays(this.app);
    const wanted = id || getJob(this.app)[kind];
    const way = ways.find((w) => w.id === wanted);
    if (!way) throw new UserError("That way to draw doesn't exist.", 404);
    return way;
  }

  private draw(way: Way, words: string, size: Size, signal: AbortSignal, onWhere: (ahead: number | null) => void): Promise<Drawn> {
    return this.comfy().draw(graphFor(way, { words, ...size, seed: randomInt(1, 2 ** 47) }), signal, onWhere);
  }

  private run(job: Promise<void>): void {
    this.work.add(job);
    void job.finally(() => this.work.delete(job));
  }

  private requireRoom(): void {
    const busy = [...this.portraits.values(), ...[...this.scenes.values()].flatMap((m) => [...m.values()])].filter((j) => j.state !== "done" && j.state !== "failed").length;
    if (busy >= MOST_AT_ONCE) throw new UserError("Several pictures are being drawn already. Wait for one of them to finish.", 409);
  }

  // ---- portraits --------------------------------------------------------------

  startPortrait(words: string, wayId?: string): PortraitJob {
    this.comfy();
    this.requireRoom();
    const way = this.way("portrait", wayId);
    for (const [id, p] of this.portraits) {
      if (this.portraits.size < PORTRAITS_HELD) break;
      if (p.state === "done" || p.state === "failed") this.portraits.delete(id);
    }
    const job: Portrait = { id: randomBytes(9).toString("hex"), state: "waiting", ahead: 0, error: "", drawn: null, abort: new AbortController() };
    this.portraits.set(job.id, job);
    this.run(
      (async () => {
        try {
          job.drawn = await this.draw(way, words, PORTRAIT_SIZE, job.abort.signal, (ahead) => {
            job.state = ahead === null ? "drawing" : "waiting";
            job.ahead = ahead ?? 0;
          });
          job.state = "done";
        } catch (err) {
          job.state = "failed";
          job.error = job.abort.signal.aborted ? "Stopped." : wordsOf(err);
        }
      })(),
    );
    return this.portrait(job.id);
  }

  portrait(id: string): PortraitJob {
    const p = this.portraits.get(id);
    if (!p) throw new UserError("That picture is gone. Draw it again.", 404);
    return { id: p.id, state: p.state, ahead: p.ahead, error: p.error };
  }

  portraitPicture(id: string): Drawn {
    const drawn = this.portraits.get(id)?.drawn;
    if (!drawn) throw new UserError("That picture is gone. Draw it again.", 404);
    return drawn;
  }

  dropPortrait(id: string): void {
    this.portraits.get(id)?.abort.abort();
    this.portraits.delete(id);
  }

  // ---- scenes -------------------------------------------------------------------

  private drawingsOf(world: WorldDb, storyId: number): Map<number, Drawing> {
    const key = `${world.id}:${storyId}`;
    let of = this.scenes.get(key);
    if (!of) this.scenes.set(key, (of = new Map()));
    return of;
  }

  /** What a story's screen shows of its pictures. */
  view(world: WorldDb, storyId: number): ScenePictures {
    const of = this.scenes.get(`${world.id}:${storyId}`);
    const drawing: SceneDrawing[] = [];
    for (const [messageId, d] of of ?? []) {
      // A picture belongs to one version of a reply. With another showing, it has nowhere to go.
      if (world.getMessage(messageId)?.active_variant_id === d.variantId) drawing.push({ messageId, state: d.state, ahead: d.ahead, error: d.error, words: d.words });
    }
    return { on: this.on(), kept: listPictures(world, storyId), drawing };
  }

  private reply(world: WorldDb, storyId: number, messageId: number): MessageRow & { active_variant_id: number } {
    const m = world.getMessage(messageId);
    if (!m || m.story_id !== storyId || m.role !== "narrator" || m.undone_at !== null || m.active_variant_id === null) throw new UserError("That reply doesn't exist.", 404);
    if (!m.text.trim() || world.getVariant(m.active_variant_id)?.status === "writing") throw new UserError("The reply is still being written.", 409);
    return m as MessageRow & { active_variant_id: number };
  }

  /** Starts a picture of one reply. With no words given, an AI writes them from the story as the player sees it. */
  drawScene(world: WorldDb, storyId: number, messageId: number, ask: { words?: string; way?: string } = {}): void {
    this.comfy();
    const reply = this.reply(world, storyId, messageId);
    const of = this.drawingsOf(world, storyId);
    const before = of.get(messageId);
    if (before && before.state !== "failed" && before.variantId === reply.active_variant_id) throw new UserError("A picture of this reply is being drawn already.", 409);
    this.requireRoom();
    const way = this.way("scene", ask.way);
    before?.abort.abort();
    const given = ask.words?.trim() ?? "";
    const job: Drawing = { messageId, variantId: reply.active_variant_id, state: given ? "waiting" : "words", ahead: 0, error: "", words: given, abort: new AbortController() };
    of.set(messageId, job);
    const signal = job.abort.signal;
    // The moment is taken now, so that what happens next in the story does not get into it.
    const moment = given ? "" : momentText(this.hooks.state(world, storyId), messageId);
    this.hooks.changed(world, storyId);
    this.run(
      (async () => {
        try {
          if (!job.words) {
            job.words = await describe(this.app, buildMomentPrompt(moment), signal, { world, storyId, as: "pictures" });
            job.state = "waiting";
            this.hooks.changed(world, storyId);
          }
          const drawn = await this.draw(way, job.words, SCENE_SIZE, signal, (ahead) => {
            const state = ahead === null ? "drawing" : "waiting";
            if (job.state === state && job.ahead === (ahead ?? 0)) return;
            job.state = state;
            job.ahead = ahead ?? 0;
            this.hooks.changed(world, storyId);
          });
          if (signal.aborted) return;
          // Undone or swapped for another telling meanwhile, the reply still keeps its picture for if it comes back.
          if (world.getVariant(job.variantId)) keepPicture(world, { storyId, messageId, variantId: job.variantId, words: job.words, way: way.name, ...SCENE_SIZE, drawn });
          this.failures = 0;
          if (of.get(messageId) === job) of.delete(messageId);
        } catch (err) {
          if (signal.aborted) return;
          this.failures += 1;
          job.state = "failed";
          job.error = wordsOf(err);
        }
        this.tellChanged(world, storyId);
      })(),
    );
  }

  /** The world may have been closed while a picture was drawn. */
  private tellChanged(world: WorldDb, storyId: number): void {
    try {
      this.hooks.changed(world, storyId);
    } catch {
      // Nobody is there to be told.
    }
  }

  /** Stops a picture on its way, or takes the line about one that failed off the screen. */
  stopScene(world: WorldDb, storyId: number, messageId: number): void {
    const of = this.drawingsOf(world, storyId);
    of.get(messageId)?.abort.abort();
    of.delete(messageId);
    this.hooks.changed(world, storyId);
  }

  swapScene(world: WorldDb, storyId: number, messageId: number): void {
    swapPicture(world, this.reply(world, storyId, messageId).active_variant_id);
    this.hooks.changed(world, storyId);
  }

  removeScene(world: WorldDb, storyId: number, messageId: number): void {
    removePictures(world, this.reply(world, storyId, messageId).active_variant_id);
    this.hooks.changed(world, storyId);
  }

  /** A reply was edited by hand: the picture stays under it, and so does one on its way. */
  carry(world: WorldDb, storyId: number, messageId: number, from: number, to: number): void {
    carryPicture(world, from, to);
    const job = this.scenes.get(`${world.id}:${storyId}`)?.get(messageId);
    if (job?.variantId === from) job.variantId = to;
  }

  /**
   * After a reply: draws it when enough of them have gone by since the last
   * picture. Never in a story the app plays by itself, and never throws.
   */
  afterReply(world: WorldDb, storyId: number, messageId: number): void {
    try {
      const { every } = getJob(this.app);
      if (!every || !this.on() || this.failures >= GIVE_UP_AFTER || world.getStory(storyId)?.sealed !== 0) return;
      const drawn = everDrawn(world, storyId);
      const drawing = this.drawingsOf(world, storyId);
      let since = 0;
      for (const m of world.listMessages(storyId).filter((x) => x.role === "narrator").reverse()) {
        if (drawn.has(m.id) || drawing.has(m.id)) break;
        since += 1;
      }
      if (since >= every) this.drawScene(world, storyId, messageId);
    } catch (err) {
      if (!(err instanceof UserError)) console.error(err);
    }
  }

  /** Settings were changed, so scenes may be tried by themselves again. */
  tryAgain(): void {
    this.failures = 0;
  }

  /** Waits for everything on its way. Used by tests. */
  async settled(): Promise<void> {
    while (this.work.size > 0) await Promise.all(this.work);
  }

  stopAll(): void {
    for (const p of this.portraits.values()) p.abort.abort();
    for (const of of this.scenes.values()) for (const d of of.values()) d.abort.abort();
  }
}
