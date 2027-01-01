// The second story: one more story in the same world, played by the app.
//
// A world is only shown to be shared when something happens in it that you
// did not write and did not watch. So the app can play a second story beside
// yours, with a pretend player (pretend.ts) typing into the same door you use.
// It keeps pace with yours: each time one of your scenes ends, it plays one
// scene of its own, dated the day your scene was. What it does reaches your
// story the way anything else does, through the gate in happenings.ts, and a
// big change still asks you first.
//
// It is sealed. Its title, its text, its notes and the plan it follows are on
// no screen until you open it, and opening cannot be undone.
//
// It never holds your story up. It plays in the background, and if its AI
// fails it stops and says so; your story carries on without it.

import { logAs } from "./promptlog.ts";
import { PRETEND_LABEL, type PretendKind, type SecondNow } from "../shared/world.ts";
import type { Effort } from "../shared/types.ts";
import { makeConnector, resolveModel } from "./ai/connect.ts";
import { estimateCostUsd } from "./ai/pricing.ts";
import { AiError } from "./ai/types.ts";
import type { AppDb, ConnectionRow } from "./db/appdb.ts";
import type { Entry } from "./db/rulesdb.ts";
import type { WorldDb } from "./db/worlddb.ts";
import { UserError } from "./errors.ts";
import type { Play } from "./play.ts";
import { aiOptions } from "./ai/inforce.ts";
import { buildPretendPrompt, readMove, type PretendAsk } from "./pretend.ts";
import { useOf, type Keep } from "./used.ts";

const SECOND = "second_story";

export const SECOND_LIMITS = { scenes: 60, turns: 12 };

export interface SecondScene {
  place: string;
  /** Who is there with the pretend player's character. */
  castIds: number[];
  /** How many messages the pretend player sends in it. */
  turns: number;
  /** Things its character is told to do, each before one of its messages in this scene, counted from 1. */
  moments?: { turn: number; does: string }[];
}

export interface SecondPlan {
  title: string;
  /** Who the app plays. */
  playerId: number;
  kind: PretendKind;
  goal: string;
  opening: string;
  /** The story it keeps pace with. */
  followsStoryId: number;
  /** Its scenes, in order. When they run out it goes round them again with nothing planned. */
  scenes: SecondScene[];
}

interface SecondBody {
  plan: SecondPlan;
  /** How many scenes of the story it follows had ended when it began. */
  base: number;
  scenesPlayed: number;
  replies: number;
  problem: string;
  opened: boolean;
  /** Other sealed entries that belong to it and open with it: what was planted beforehand. */
  planted: number[];
}

interface Job {
  row: ConnectionRow;
  model: string;
  effort: Effort;
}

export class Second {
  private readonly app: AppDb;
  private readonly play: Play;
  /** The worlds in which it is playing right now. */
  private readonly busy = new Map<string, Promise<void>>();
  private readonly aborts = new Set<AbortController>();

  constructor(app: AppDb, play: Play) {
    this.app = app;
    this.play = play;
  }

  private entry(world: WorldDb): Entry<SecondBody> | undefined {
    return world.rules.all.list<SecondBody>(SECOND).at(-1);
  }

  /** The story the app is playing in this world, if any. For the parts of the app that decide what happens. */
  storyId(world: WorldDb): number | null {
    return this.entry(world)?.storyId ?? null;
  }

  /** What a screen may know: that it is there, how far it has got, and nothing of what is in it. */
  status(world: WorldDb): SecondNow | null {
    const e = this.entry(world);
    if (!e) return null;
    return { followsStoryId: e.body.plan.followsStoryId, replies: e.body.replies, playing: this.busy.has(world.id), problem: e.body.problem, opened: e.body.opened };
  }

  /**
   * Which AI plays the pretend player. Its own choice, or the narrator's
   * connection. Null when it is switched off or nothing is set up.
   */
  job(): Job | null {
    const own = this.app.getPretend();
    if (!own.enabled) return null;
    const narrator = this.app.getNarrator();
    const connectionId = own.connectionId ?? narrator.connectionId;
    if (connectionId === null) return null;
    const row = this.app.getConnection(connectionId);
    if (!row) return null;
    const sameAsNarrator = connectionId === narrator.connectionId;
    return { row, model: resolveModel(row, own.model.trim() || (sameAsNarrator ? narrator.model : "")), effort: own.effort };
  }

  /** Whether the pretend player would be the very AI that narrates. The agreed design asks for a different one. */
  sameAsNarrator(): boolean {
    const job = this.job();
    const narrator = this.app.getNarrator();
    if (!job || narrator.connectionId === null) return false;
    const row = this.app.getConnection(narrator.connectionId);
    return row !== undefined && row.id === job.row.id && resolveModel(row, narrator.model) === job.model;
  }

  /** Start a second story. It begins sealed, with its opening, and plays on as the story it follows ends its scenes. */
  begin(world: WorldDb, plan: SecondPlan, opts: { planted?: number[] } = {}): number {
    const running = this.entry(world);
    if (running && !running.body.opened) throw new UserError("A second story is already running in this world. Open it before starting another.");
    const followed = world.getStory(plan.followsStoryId);
    if (!followed || followed.sealed === 1) throw new UserError("Choose the story it keeps pace with.");
    const person = world.getPerson(plan.playerId);
    if (!person) throw new UserError("Choose who the app plays.");
    if (person.id === followed.player_id) throw new UserError("The app cannot play the same person you play.");
    if (!plan.goal.trim()) throw new UserError("Say what that person wants. A pretend player with no goal only waits.");
    if (plan.scenes.length === 0) throw new UserError("Give it at least one place to be.");
    if (plan.scenes.length > SECOND_LIMITS.scenes) throw new UserError(`It can have up to ${SECOND_LIMITS.scenes} scenes planned.`);
    for (const s of plan.scenes) {
      if (!s.place.trim()) throw new UserError("Every one of its scenes needs a place.");
      if (!(Number.isInteger(s.turns) && s.turns >= 1 && s.turns <= SECOND_LIMITS.turns)) throw new UserError(`A scene has 1 to ${SECOND_LIMITS.turns} messages.`);
    }
    const first = plan.scenes[0]!;
    const followedScenes = world.listScenes(plan.followsStoryId);
    const clock = followedScenes.at(-1)?.storyTime ?? "";
    const storyId = this.play.createStory(world, {
      title: plan.title.trim() || "The second story",
      playerId: plan.playerId,
      scene: { place: first.place, storyTime: clock, weather: "" },
      castIds: first.castIds,
      opening: plan.opening.trim() || `${person.name} is going about the day.`,
    });
    // Sealed before anything is written down about it.
    world.setStorySealed(storyId, true);
    const body: SecondBody = {
      plan,
      base: followedScenes.filter((s) => s.status === "ended").length,
      scenesPlayed: 0,
      replies: 0,
      problem: "",
      opened: false,
      planted: opts.planted ?? [],
    };
    world.rules.all.add({ kind: SECOND, storyId, sealed: true, body });
    return storyId;
  }

  /** Start one from the few things a person chooses on the world's page. */
  beginSimple(world: WorldDb, raw: Record<string, unknown>): number {
    const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : Number.NaN);
    const kind = raw.kind === "wrecker" || raw.kind === "liar" ? raw.kind : "quiet";
    const places = (Array.isArray(raw.places) ? raw.places : []).filter((p): p is string => typeof p === "string" && p.trim().length > 0).slice(0, 12);
    const turns = Number.isNaN(num(raw.turns)) ? 4 : num(raw.turns);
    return this.begin(world, {
      title: `${PRETEND_LABEL[kind]}'s story`,
      playerId: num(raw.playerId),
      kind,
      goal: typeof raw.goal === "string" ? raw.goal.slice(0, 400) : "",
      opening: typeof raw.opening === "string" ? raw.opening.slice(0, 600) : "",
      followsStoryId: num(raw.followsStoryId),
      scenes: places.map((place) => ({ place: place.trim().slice(0, 200), castIds: [], turns })),
    });
  }

  /** A scene of some story has ended. If it is the one the second story follows, play on. */
  onSceneEnd(world: WorldDb, storyId: number): void {
    const e = this.entry(world);
    if (!e || e.body.opened || e.body.plan.followsStoryId !== storyId) return;
    void this.catchUp(world);
  }

  /** Play until it is level with the story it follows. One at a time for each world. */
  catchUp(world: WorldDb): Promise<void> {
    const waiting = this.busy.get(world.id);
    const next = (waiting ?? Promise.resolve())
      .then(() => this.run(world))
      .catch((err: unknown) => {
        console.error("The second story stopped unexpectedly:", err instanceof Error ? err.message : err);
      });
    this.busy.set(world.id, next);
    void next.then(() => {
      if (this.busy.get(world.id) === next) {
        this.busy.delete(world.id);
        // The screen of the story it follows shows whether it is playing.
        const e = this.entry(world);
        if (e) this.play.nudge(world, e.body.plan.followsStoryId);
      }
    });
    return next;
  }

  /** Wait until it has nothing left to play. Used by tests and by the tools. */
  async settled(world: WorldDb): Promise<void> {
    for (let waiting = this.busy.get(world.id); waiting; waiting = this.busy.get(world.id)) await waiting;
    const id = this.storyId(world);
    if (id !== null) await this.play.settled(world, id);
  }

  /** Try again after it stopped on a problem. */
  retry(world: WorldDb): void {
    const e = this.entry(world);
    if (!e || e.body.opened) throw new UserError("There is no second story to carry on with in this world.", 404);
    world.rules.all.setBody(e.id, { ...e.body, problem: "" } satisfies SecondBody);
    void this.catchUp(world);
  }

  stopAll(): void {
    for (const a of this.aborts) a.abort();
  }

  private save(world: WorldDb, id: number, change: Partial<SecondBody>): SecondBody {
    const e = world.rules.all.get<SecondBody>(id, SECOND)!;
    const body = { ...e.body, ...change };
    world.rules.all.setBody(id, body);
    return body;
  }

  private async run(world: WorldDb): Promise<void> {
    for (let guard = 0; guard < SECOND_LIMITS.scenes * 4; guard++) {
      const e = this.entry(world);
      if (!e || e.storyId === null || e.body.opened || e.body.problem) return;
      const { plan } = e.body;
      const storyId = e.storyId;
      const ended = world.listScenes(plan.followsStoryId).filter((s) => s.status === "ended");
      const i = e.body.scenesPlayed;
      if (i >= ended.length - e.body.base) return;
      const spec: SecondScene = plan.scenes[i] ?? { ...plan.scenes[i % plan.scenes.length]!, moments: [] };
      const date = ended[e.body.base + i]?.storyTime ?? "";
      try {
        await this.play.settled(world, storyId);
        const scene = { place: spec.place, storyTime: date, weather: "" };
        if (i > 0) {
          this.play.endScene(world, storyId, { scene, castIds: spec.castIds });
          await this.play.settled(world, storyId);
        } else {
          // Its first scene was opened when it began. Put its clock on the day of the scene it matches.
          const now = world.currentScene(storyId);
          if (now && now.storyTime !== date) this.play.updateScene(world, storyId, { place: now.place, storyTime: date, weather: now.weather });
        }
        for (let turn = 1; turn <= spec.turns; turn++) {
          const does = spec.moments?.find((m) => m.turn === turn)?.does;
          const text = await this.moveFor(world, storyId, plan, does);
          // The same as a reply you ask for yourself: search by meaning gets ready first, if it is on.
          await this.play.prepare(world, storyId, { action: "send", text, note: "" });
          this.play.send(world, storyId, { text, note: "" });
          await this.play.settled(world, storyId);
          const reply = this.play.getState(world, storyId).messages.filter((m) => m.role === "narrator").at(-1);
          if (!reply || reply.variant?.status !== "done" || !reply.text.trim()) throw new Error(reply?.variant?.failure?.title ?? "The narrator did not answer the pretend player.");
          this.save(world, e.id, { replies: (world.rules.all.get<SecondBody>(e.id, SECOND)?.body.replies ?? 0) + 1 });
        }
        this.save(world, e.id, { scenesPlayed: i + 1 });
      } catch (err) {
        const why = err instanceof AiError ? err.failure.title : err instanceof Error ? err.message : String(err);
        this.save(world, e.id, { problem: why.slice(0, 300) });
        return;
      }
    }
  }

  /**
   * Ask the pretend player for its next message in a story. The second story
   * is played with it, and so is any story a test plays with no person in it.
   */
  async moveFor(world: WorldDb, storyId: number, plan: Pick<SecondPlan, "playerId" | "kind" | "goal">, does?: string): Promise<string> {
    const state = this.play.getState(world, storyId);
    const person = world.getPerson(plan.playerId);
    const name = (id: number): string => state.people.find((p) => p.id === id)?.name ?? "";
    return this.moveFrom(
      {
        name: person?.name ?? "",
        who: person?.summary ?? "",
        kind: plan.kind,
        goal: plan.goal,
        scene: {
          place: state.scene.place,
          storyTime: state.scene.storyTime,
          present: state.cast.filter((c) => c.present && c.personId !== plan.playerId).map((c) => name(c.personId)).filter(Boolean),
        },
        seen: state.messages
          .filter((m) => (m.role === "player" || m.role === "narrator") && m.text.trim())
          .map((m) => ({ from: m.role === "player" ? ("you" as const) : ("story" as const), text: m.text })),
        ...(does ? { does } : {}),
      },
      { world, storyId, as: "pretend" },
    );
  }

  /** The same, for a story told outside the app: a test that plays a plain AI with nothing of Cerberus around it. */
  async moveFrom(ask: PretendAsk, keep?: Keep): Promise<string> {
    const job = this.job();
    if (!job) throw new Error("No AI is set up for the pretend player. Choose one in Settings.");
    const prompt = buildPretendPrompt(ask);
    const abort = new AbortController();
    this.aborts.add(abort);
    const used = useOf(keep);
    try {
      const result = await makeConnector(job.row).stream({ prompt, model: job.model, effort: job.effort, maxTokens: 1500, signal: abort.signal, options: aiOptions("pretend"), ...(keep ? logAs(keep.world, keep.storyId, "pretend") : {}) }, () => {});
      const costUsd = estimateCostUsd(result.model || job.model, result.usage);
      if (costUsd) this.app.addCost(costUsd);
      const text = result.problem === "refusal" ? "" : readMove(result.text);
      used(text !== "", result.model || job.model, result.usage);
      if (result.problem === "refusal") throw new Error("The pretend player's AI declined to write its message.");
      if (!text) throw new Error("The pretend player's AI wrote nothing.");
      return text;
    } catch (err) {
      used(false, job.model, null);
      throw err;
    } finally {
      this.aborts.delete(abort);
    }
  }

  /**
   * Open everything: the story can be read like any other, and what it kept
   * sealed is on the world's page. There is no way back.
   */
  async open(world: WorldDb): Promise<number> {
    const e = this.entry(world);
    if (!e || e.storyId === null) throw new UserError("There is no second story in this world.", 404);
    await this.settled(world);
    const storyId = e.storyId;
    const all = world.rules.all;
    world.db.transaction(() => {
      world.setStorySealed(storyId, false);
      for (const id of [...all.sealedOfStory(storyId), ...e.body.planted]) all.unseal(id);
      all.setBody(e.id, { ...(all.get<SecondBody>(e.id, SECOND)?.body ?? e.body), opened: true } satisfies SecondBody);
    });
    return storyId;
  }
}
