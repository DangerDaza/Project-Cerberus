// Runs the note-taker. After each reply it reads the new passage and writes
// down what must not be forgotten; when a scene ends it writes the account that
// will stand in for the scene's full text.
//
// All of it happens in the background, one job at a time per story, and none of
// it can stop the story: if the note-taker fails, the reply is already saved and
// the failure is shown beside the notes with a way to try again.

import { buildBetweenPrompt, caughtIn, getBetween, MOST_SIDES, pairsOf, readBetween, recordScene, type Pair, type SceneFound } from "../rules/between.ts";
import { buildLinksPrompt, readLinks, type FoundLinks } from "../links/reader.ts";
import { getNewPlaces } from "../links/newplaces.ts";
import { getLinks, getThings, keptOf, linksInput, linksRead, recordLinks } from "../links/web.ts";
import { randomInt } from "node:crypto";
import type { CastEventData, SceneEventData } from "../../shared/events.ts";
import { formatStoryTime } from "../../shared/time.ts";
import { foldFights } from "../../shared/rulebook-fight.ts";
import type { DiceRoll, Effort, Failure, NotesStatus, Scene, Usage } from "../../shared/types.ts";
import { makeConnector, resolveModel } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import type { AiJobId } from "../../shared/aioptions.ts";
import { failures } from "../ai/failures.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import { useOf, type Keep } from "../used.ts";
import { AiError, type Prompt, type LogAs } from "../ai/types.ts";
import { plainLine } from "../rulebook/spoken.ts";
import type { AppDb, ConnectionRow } from "../db/appdb.ts";
import { parseJson, type MessageRow, type StoryRow, type TurnRow, type WorldDb } from "../db/worlddb.ts";
import {
  buildAccountPrompt,
  buildNotesPrompt,
  checkArrived,
  checkBrought,
  checkNotes,
  checkGoing,
  checkTension,
  forTheList,
  parseNotes,
  renderPassage,
  type NotesInput,
  type PassagePiece,
} from "./notetaker.ts";
import { recallForNotes } from "./recall.ts";
import { isUnreadScene, unreadSteps, type OldStep } from "./unread.ts";
import { UserError } from "../errors.ts";
import { openedWithIntro } from "../intros.ts";
import type { HeadName, Luck } from "../../shared/rules.ts";
import { tagCards } from "../rules/tagcards.ts";
import { bargainAsked, bargainOwed, buildBargainPrompt, getBargains, mayLook, readBargain, recordBargainResult, recordLook, recordOffer, whoPays, type BargainAsk } from "../rules/bargain.ts";
import { standingIn } from "../rulebook/full.ts";
import { getSetting as getRulebook } from "../rulebook/light.ts";
import { words } from "./words.ts";
import { buildStillPrompt, cameOut, exposedOf, firstStill, type Exposed } from "../rules/exposed.ts";
import { askedOf, buildHeadPrompt, drawIdea, drawMaterial, momentOf, readIdeas, recordEvent, recordExposed, recordGoing, recordResult, recordTension, redoOnce, shownAt, refreshEarned, takeDone, whoActs, WOUND_UP, type HeadAsk } from "../rules/heads.ts";
import { buildDonePrompt, readDone } from "../rules/windup.ts";
import { countsAt, endCondition, giveCondition, listConditions } from "../rules/conditions.ts";
import { inStory } from "../rules/truth.ts";
import { buildKeeperPrompt, keeperHasWork, readKeeper, type KeeperInput } from "../rules/keeper.ts";
import { listArcs, movePhase, triggersOf } from "../rules/phases.ts";
import { coverOut, coversToCheck, listCovers, offeredCovers, recordDoubt, recordFound, recordTelling, strainFrom } from "../rules/covers.ts";
import { anyRumours, buildBendPrompt, graveByWords, offeredRumours, passOn, recordHeard, startTalk } from "../rules/rumours.ts";
import { nameWords, offerEnd, openQuests } from "../rules/quests.ts";
import { isStoryDate } from "../../shared/time.ts";
import { addHappening, factsReaching, findPlace, happeningEntries, newsAsked, onTheListAlready, recordTold, toldByWords } from "../rules/happenings.ts";
import { buildHandPrompt, dueStep, knifeArcIds, listKnives, moveMasks, readHand, takeStep, type HandInput, type KnifeState, type KnifeStep } from "../rules/knife.ts";
import { logAs } from "../promptlog.ts";
import { holdUnrecorded, recordReading, trackerInput, unreadReplies } from "../rules/tracker.ts";
import { buildTrackerPrompt, readTracker, type TrackerFound } from "../rules/tracker-reader.ts";
import type { TrackBehind } from "../../shared/tracker.ts";

interface Job {
  row: ConnectionRow;
  model: string;
  effort: Effort;
  /** Whose switches of the AI's own go with the request. Left out, the note-taker's. */
  kind?: AiJobId;
}

const MAX_ACCOUNT_CHARS = 4000;
/** How much of the story a head is shown: the newest exchange and the one before it, up to this many letters. */
const MAX_HEAD_PASSAGE = 8000;

function pieceOf(m: MessageRow, opening: string): PassagePiece | null {
  const text = m.text.trim();
  if (m.role === "player") return text ? { kind: "player", messageId: m.id, text } : null;
  if (m.role === "narrator") return text ? { kind: "narrator", messageId: m.id, text } : null;
  if (m.kind === "cast") {
    const data = parseJson<CastEventData>(m.data);
    // Someone the narrator brought in is already in the narrator's own words.
    return data && !data.auto && text ? { kind: "event", messageId: null, text } : null;
  }
  if (m.kind === "dice" && parseJson<DiceRoll>(m.data)?.fight?.type === "end") return text ? { kind: "event", messageId: null, text: `A fight, in short: ${text}` } : null;
  if (m.kind === "dice") return text ? { kind: "event", messageId: null, text: `Dice: ${plainLine(text, parseJson<DiceRoll>(m.data))}` } : null;
  if (m.kind === "dungeon") return text ? { kind: "event", messageId: null, text } : null;
  if (m.kind === "scene") {
    const data = parseJson<SceneEventData>(m.data);
    const bits: string[] = [];
    if (data?.start?.place.trim()) bits.push(`Place: ${data.start.place.trim()}.`);
    if (data?.start?.storyTime.trim()) bits.push(`Time: ${formatStoryTime(data.start.storyTime)}.`);
    const first = data?.prevSceneId === null;
    const lead = first ? `The story begins. ${opening.trim()}`.trim() : "A new scene begins.";
    return { kind: "event", messageId: null, text: [lead, ...bits].join(" ") };
  }
  return null;
}

/** What happened, as a helper that reads it is given it. A fight told in short is read as it was told, without its rolls. */
function passageOf(world: WorldDb, storyId: number, messages: readonly MessageRow[], opening: string): PassagePiece[] {
  const diceOf = (m: MessageRow): DiceRoll | null => (m.kind === "dice" ? parseJson<DiceRoll>(m.data) : null);
  const { hidden } = foldFights(world.listMessages(storyId), (m) => ({ scene: m.kind === "scene", dice: diceOf(m) }));
  const gone = new Set([...hidden].map((m) => m.id));
  // A story that opened with an intro has those words in its first reply already.
  const begins = openedWithIntro(world, storyId) ? "" : opening;
  return messages
    .filter((m) => !gone.has(m.id))
    .map((m) => pieceOf(m, begins))
    .filter((p): p is PassagePiece => p !== null);
}

/** A go at reading the replies of a scene that the tracker missed. */
interface ReadingLate {
  /** How many there were to read when it began. */
  of: number;
  /** How many it has been through, read or not. */
  done: number;
  /** How many of those the tracker's AI gave no usable answer for. */
  missed: number;
  inARow: number;
  /** The replies it has been through, so that one it could not read is not asked for again in the same go. */
  tried: Set<number>;
  stop: boolean;
  over: boolean;
  said: string;
}

/**
 * The note-taker's request as the prompt log may hold it. What a story nobody
 * may read yet wrote down, and word of something sealed, are on its lists for
 * the AI and on no screen, so here they are gone, and so is what it answers
 * about them by number.
 */
function notesAsShown(world: WorldDb, input: NotesInput): Partial<Pick<LogAs, "shown" | "answer">> {
  const sealed = world.sealedStoryIds();
  const facts = input.onRecord.filter((f) => f.source !== null && sealed.has(f.source.storyId)).map((f) => f.id);
  const news = (input.news ?? []).filter((n) => !world.rules.open.get(n.id)).map((n) => n.id);
  if (facts.length === 0 && news.length === 0) return {};
  const numbers = new RegExp(`\\{\\s*"number"\\s*:\\s*(?:${[...facts, ...news].join("|")})\\b[^{}]*\\}\\s*,?`, "g");
  return {
    shown: buildNotesPrompt({
      ...input,
      onRecord: input.onRecord.filter((f) => !facts.includes(f.id)),
      ...(input.news ? { news: input.news.filter((n) => !news.includes(n.id)) } : {}),
    }),
    answer: (text) => text.replace(numbers, ""),
  };
}

export class Notes {
  private readonly app: AppDb;
  /** Tells the screen that the notes of a story changed. */
  private readonly notify: (world: WorldDb, storyId: number) => void;
  private readonly queues = new Map<string, Promise<void>>();
  private readonly aborts = new Set<AbortController>();
  /** The stories in which a head is thinking right now. */
  private readonly thinking = new Set<string>();
  /** Where a go at reading the replies the tracker missed stands, by story. */
  private readonly late = new Map<string, ReadingLate>();
  /** The dice that decide how talk moves between people: a whole number from 0 up to, not including, n. Tests put loaded ones in. */
  dice: (n: number) => number = (n) => randomInt(0, n);
  /**
   * The dice the two heads use, kept apart from the dice for talk so that a
   * test can load one set without the other. CERBERUS_HEAD_DICE=low makes
   * every throw come up lowest, which is how the browser tests get the same
   * story every time.
   */
  headDice: (n: number) => number = process.env.CERBERUS_HEAD_DICE === "low" ? () => 0 : (n) => randomInt(0, n);
  /**
   * Set by a test that measures something else, such as memory: the heads
   * then do nothing in this process, whatever the app's own setting says, and
   * that setting is left as it is.
   */
  headsAsleep = false;

  /** Has the reply of a turn written again. Play puts its own in; true if it began. */
  writeAgain: (world: WorldDb, storyId: number, turnId: number) => boolean = () => false;

  constructor(app: AppDb, notify: (world: WorldDb, storyId: number) => void) {
    this.app = app;
    this.notify = notify;
  }

  /** Which AI takes the notes: its own choice, or whatever the narrator uses. */
  private job(): Job | null {
    const own = this.app.getNoteTaker();
    if (!own.enabled) return null;
    const narrator = this.app.getNarrator();
    const connectionId = own.connectionId ?? narrator.connectionId;
    if (connectionId === null) return null;
    const row = this.app.getConnection(connectionId);
    if (!row) return null;
    const sameAsNarrator = connectionId === narrator.connectionId;
    return { row, model: resolveModel(row, own.model.trim() || (sameAsNarrator ? narrator.model : "")), effort: own.effort };
  }

  private enqueue(world: WorldDb, storyId: number, work: () => Promise<void>): void {
    const key = `${world.id}:${storyId}`;
    const next = (this.queues.get(key) ?? Promise.resolve()).then(work).catch((err: unknown) => {
      console.error("The note-taker stopped unexpectedly:", err);
    });
    this.queues.set(key, next);
    void next.then(() => {
      if (this.queues.get(key) === next) this.queues.delete(key);
    });
  }

  /** Wait until every note for this story has been written. Used by tests and on shutdown. */
  async settled(world: WorldDb, storyId: number): Promise<void> {
    const key = `${world.id}:${storyId}`;
    for (let waiting = this.queues.get(key); waiting; waiting = this.queues.get(key)) await waiting;
  }

  isBusy(world: WorldDb, storyId: number): boolean {
    return this.queues.has(`${world.id}:${storyId}`);
  }

  /** Whether a head is thinking about this story right now. */
  headThinking(world: WorldDb, storyId: number): boolean {
    return this.thinking.has(`${world.id}:${storyId}`);
  }

  stopAll(): void {
    for (const a of this.aborts) a.abort();
    // Nothing is read late once everything has been told to stop.
    for (const state of this.late.values()) if (!state.over) state.stop = true;
  }

  // ---- after a reply ---------------------------------------------------------------

  /** The reply of a turn as it stands, if it is something notes can be taken from. */
  private replyOf(world: WorldDb, turnId: number): { turn: TurnRow; message: MessageRow; variantId: number } | null {
    const turn = world.getTurn(turnId);
    if (!turn || turn.undone_at !== null) return null;
    const message = world.turnMessages(turnId).find((m) => m.role === "narrator");
    if (!message || message.active_variant_id === null || !message.text.trim()) return null;
    const variant = world.getVariant(message.active_variant_id);
    // A reply that failed half-way is about to be written again.
    if (!variant || variant.status === "writing" || variant.status === "failed") return null;
    return { turn, message, variantId: variant.id };
  }

  /**
   * Take notes on the reply of this turn, in the background.
   * With `onlyIfMissing`, do nothing when this version already has its notes.
   */
  afterReply(world: WorldDb, storyId: number, turnId: number, opts: { onlyIfMissing?: boolean } = {}): void {
    const job = this.job();
    if (!job) return;
    const reply = this.replyOf(world, turnId);
    if (!reply) return;
    if (opts.onlyIfMissing) {
      const earlier = world.memory.runForReply(turnId, reply.variantId);
      if (earlier && earlier.status !== "failed") return;
    }
    const runId = world.memory.startRun({
      storyId,
      kind: "reply",
      turnId,
      messageId: reply.message.id,
      variantId: reply.variantId,
      connectionName: job.row.name,
      model: job.model,
    });
    this.enqueue(world, storyId, () => this.runReply(world, storyId, runId, job));
  }

  private notesInput(world: WorldDb, storyId: number, turn: TurnRow): NotesInput | null {
    const story = world.getStory(storyId);
    const scene = world.getScene(turn.scene_id);
    if (!story || !scene) return null;
    const passage = passageOf(world, storyId, world.turnMessages(turn.id), story.opening);
    const presentIds = world
      .listCast(scene.id)
      .filter((c) => c.present)
      .map((c) => c.personId);
    // Earlier readings of this same reply still count until the new one is in,
    // but the new one must not be shown what they concluded.
    const earlierRuns = new Set(world.memory.runsOfTurn(turn.id));
    // Notes already taken from this same reply are about to be replaced, so they
    // are not "on record" for it. The ones changed or pinned by hand are carried
    // over, and are always shown so they are not written a second time.
    // What an earlier reading of this reply ended is about to be judged again,
    // so it still stands for this one.
    const endedHere = new Set(world.memory.factsEndedBy(turn.id).map((f) => f.id));
    // What another story holds is on record here only as far as it may reach this story.
    const everything = world.memory.listFacts();
    const all = factsReaching(world, storyId, everything).map((f) => (f.ended !== null && endedHere.has(f.id) ? { ...f, ended: null } : f));
    const carried = all.filter((f) => f.source?.turnId === turn.id && (f.edited || f.pinned) && !f.ended);
    // Every debt, promise and goal that is still open is put in front of the
    // reader, whether or not the passage shares a word with it: one that is
    // not shown can never be reported as finished.
    const quests = openQuests(world, storyId, { turnId: turn.id, ignoreRuns: earlierRuns });
    const questNotes = new Set(quests.flatMap((q) => q.memberIds));
    const recalled = recallForNotes({
      facts: all.filter((f) => f.source?.turnId !== turn.id),
      storyId,
      presentIds,
      place: scene.place,
      storyTime: scene.storyTime,
      playerText: passage
        .filter((p) => p.kind === "player")
        .map((p) => p.text)
        .join("\n"),
      passageText: passage.map((p) => p.text).join("\n"),
    });
    const shown = new Set([...carried, ...recalled].map((f) => f.id));
    const onRecord = [...carried, ...recalled, ...all.filter((f) => questNotes.has(f.id) && !shown.has(f.id))];
    return {
      people: world.listPeople().map((p) => ({ id: p.id, name: p.name })),
      places: world.listPlaces().map((p) => p.name),
      playerId: story.player_id,
      presentIds,
      scene: { seq: scene.seq, place: scene.place, storyTime: scene.storyTime },
      onRecord,
      passage,
      // Only what the screen may know about, and only for those who are here.
      // A condition this same reply started is about to be read again.
      conditions: listConditions(world.rules.open, { ignoreRuns: earlierRuns })
        .filter((c) => c.rank !== "always" && presentIds.includes(c.personId) && countsAt(c, storyId, scene.storyTime))
        .map((c) => ({ id: c.id, personId: c.personId, name: c.name, target: c.target, endsWhen: c.endsWhen })),
      // In a story nobody may read yet, nobody's phase turns: the turn would show on that person's page.
      triggers: story.sealed === 1 ? [] : triggersOf(listArcs(world, world.rules.open, { ignoreRuns: earlierRuns }), presentIds),
      quests,
      // What a head had the narrator bring into this reply, so its reader can say whether it was.
      asked: askedOf(world.rules.open, storyId, turn.id)?.idea ?? bargainAsked(world, storyId, turn.id)?.idea ?? "",
      // And the news from elsewhere it was handed, so its reader can say what of it the reply told.
      news: newsAsked(world, storyId, turn.id),
      // What only those who were there could know, of this story's own. Nothing of it may go out with what anyone could come to know.
      hidden: happeningEntries(world.rules.all)
        .filter((h) => h.storyId === storyId && h.body.seen === "witnessed" && (h.runId === null || !earlierRuns.has(h.runId)))
        .map((h) => ({ text: h.body.what, aboutIds: h.body.whoIds })),
      // For the code alone, once the answer is in: what is on the world's list already and is only being told again.
      elsewhere: onTheListAlready(world, storyId, [...presentIds, story.player_id], everything),
    };
  }

  /**
   * The same passage with only the sealed items in front of it, for the keeper.
   * Nothing in here may reach a screen, a log or a failure message.
   */
  private keeperInput(world: WorldDb, turn: TurnRow, input: NotesInput): KeeperInput {
    const earlierRuns = new Set(world.memory.runsOfTurn(turn.id));
    return {
      people: input.people,
      playerId: input.playerId,
      presentIds: input.presentIds,
      scene: input.scene,
      passage: input.passage,
      conditions: listConditions(world.rules.all, { ignoreRuns: earlierRuns })
        .filter((c) => c.seen === "sealed" && c.rank !== "always" && input.presentIds.includes(c.personId) && countsAt(c, turn.story_id, input.scene.storyTime))
        .map((c) => ({ id: c.id, personId: c.personId, name: c.name, target: c.target, endsWhen: c.endsWhen })),
      // Phases that a Knife moves go by count, so nobody is asked to judge them.
      triggers: triggersOf(
        listArcs(world, world.rules.all, { ignoreRuns: earlierRuns }).filter((a) => a.sealed && !knifeArcIds(world.rules.all).has(a.id)),
        input.presentIds,
      ),
      // Every matter someone here hides, seen or sealed: only a reader who is
      // told what is really so can tell an answer kept to from one strayed from.
      // Those of people who are away come too when the passage is near them.
      covers: coversToCheck(inStory(world, turn.story_id, listCovers(world.rules.all, { ignoreRuns: earlierRuns })), input.presentIds, {
        text: input.passage.map((p) => p.text).join("\n"),
        nameOf: (id) => input.people.find((p) => p.id === id)?.name ?? "",
        offered: offeredCovers(world.rules.all, turn.id),
      }),
      // The talk the narrator was handed for this reply, from those who are here.
      rumours: offeredRumours(world.rules.all, turn.id).filter((r) => input.presentIds.includes(r.personId)),
    };
  }

  /**
   * One request to an AI. The note-taker's own requests keep what they used
   * with their run; a helper has no run of its own, so it says where its use
   * is kept (`keep`), and it is kept whether or not the answer can be used.
   * `log` puts it in the prompt log. A reader that works in silence is never given one.
   */
  private async ask(job: Job, prompt: Prompt, maxTokens: number, keep?: Keep, log: { log?: LogAs } = {}): Promise<{ text: string; usage: Usage | null; model: string }> {
    const abort = new AbortController();
    this.aborts.add(abort);
    const where = { name: job.row.name, address: job.row.base_url, model: job.model };
    const used = useOf(keep);
    try {
      const result = await makeConnector(job.row).stream(
        { prompt, model: job.model, effort: job.effort, maxTokens, signal: abort.signal, options: aiOptions(job.kind ?? "noteTaker"), ...log },
        () => {},
      );
      used(result.problem !== "refusal" && result.text.trim() !== "", result.model || job.model, result.usage);
      if (result.problem === "refusal") throw new AiError(failures.refusal(where, result.problemDetail));
      if (!result.text.trim()) throw new AiError(failures.empty(where, `Stop reason: ${result.stopReason || "none given"}`));
      return { text: result.text, usage: result.usage, model: result.model || job.model };
    } catch (err) {
      used(false, job.model, null);
      // The only thing that stops the note-taker half-way is the app closing.
      if (err instanceof AiError) throw err.failure.kind === "stopped" ? new AiError(failures.notesInterrupted()) : err;
      throw new AiError(failures.unknown(where, err instanceof Error ? (err.stack ?? err.message) : String(err)));
    } finally {
      this.aborts.delete(abort);
    }
  }

  private fail(world: WorldDb, runId: number, err: unknown): void {
    const failure: Failure =
      err instanceof AiError
        ? err.failure
        : failures.unknown({ name: "The note-taker", address: "", model: "" }, err instanceof Error ? (err.stack ?? err.message) : String(err));
    world.memory.finishRun(runId, { status: "failed", failure });
  }

  private async runReply(world: WorldDb, storyId: number, runId: number, job: Job, notesOnly = false): Promise<void> {
    const run = world.memory.getRun(runId);
    if (!run || run.status !== "writing" || run.turn_id === null) return;
    let taken: { turn: TurnRow; keeper: KeeperInput } | null = null;
    // The tracker reads the same reply at the same time as the note-taker, so neither waits for the other.
    // An old line that is read long after it was written is read for its notes alone: one request, and
    // neither the tracker, the keeper nor the heads act on a moment the story left behind.
    const tracking = notesOnly ? Promise.resolve(null) : this.track(world, storyId, run.turn_id, run.variant_id, job);
    // And so does the reader of links: who is what to whom, who has what, who died.
    const linking = notesOnly ? Promise.resolve(null) : this.link(world, storyId, run.turn_id, run.variant_id, job);
    try {
      taken = await this.takeNotes(world, storyId, runId, run.turn_id, run.variant_id, job);
      // What the tracker found belongs to this reading, and counts once the reading does.
      const read = await tracking;
      if (taken && read && this.replyOf(world, run.turn_id)?.variantId === run.variant_id) {
        const turn = taken.turn;
        try {
          world.db.transaction(() => recordReading(world, storyId, { runId, turn, messageId: read.messageId }, read.found));
        } catch (err) {
          // The notes are in and stay in, whatever went wrong here.
          console.error("What the scene tracker found could not be written down:", err);
        }
      }
      const links = await linking;
      if (taken && links && this.replyOf(world, run.turn_id)?.variantId === run.variant_id) {
        try {
          recordLinks(world, storyId, { runId, turn: taken.turn, message: links.message }, links.found);
        } catch (err) {
          console.error("The links a reply showed could not be written down:", err);
        }
      }
    } catch (err) {
      this.fail(world, runId, err);
    } finally {
      // The screen hears about the notes once, here. What the keeper does next is silent.
      this.notify(world, storyId);
    }
    if (notesOnly) return;
    // What somebody does now that their secret is out was left out of the reply
    // that should have shown it. That reply is written again, once.
    if (taken && this.leftOut(world, storyId, taken.turn.id) && redoOnce(world, storyId, taken.turn.id) && this.writeAgain(world, storyId, taken.turn.id)) return;
    // A story nobody may read yet has no keeper: what it found out about the
    // things people hide would show on the world's own pages.
    if (taken && world.getStory(storyId)?.sealed !== 1 && (await this.keep(world, runId, job, taken.turn, taken.keeper))) {
      // Only when something the screen can see was written down. A reading
      // that touched nothing but sealed things leaves no trace, not even this.
      this.notify(world, storyId);
    }
    // What follows from a secret that just came out is decided already, and goes ahead of the heads.
    if (taken) await this.follow(world, storyId, runId, taken.turn, cameOut(world, runId));
    // The heads go last: they count on the scores this reading gave the reply.
    // An offer out of the smoke comes before anything else of theirs, and while one stands or is owed they bring in nothing.
    if (taken && !(await this.offerBargain(world, storyId, runId, taken.turn))) await this.runHeads(world, storyId, runId, taken.turn);
  }

  /** Whether the reply of this turn was handed something and its reader says it is not there. */
  private leftOut(world: WorldDb, storyId: number, turnId: number): boolean {
    const asked = askedOf(world.rules.open, storyId, turnId);
    return asked !== null && shownAt(world.rules.open, storyId, turnId, asked.eventId) === false;
  }

  // ---- the tracker ------------------------------------------------------------------

  /** Whether the tracker reads replies at all. On unless it was switched off. */
  trackerOn(): boolean {
    return this.app.getTracker().enabled;
  }

  /** Which AI reads for the tracker: its own choice, or whatever takes the notes. */
  private trackerJob(notes: Job): Job | null {
    const own = this.app.getTracker();
    if (!own.enabled) return null;
    if (own.connectionId === null) return { ...notes, model: own.model.trim() ? resolveModel(notes.row, own.model.trim()) : notes.model, effort: own.effort, kind: "tracker" };
    const row = this.app.getConnection(own.connectionId);
    if (!row) return null;
    return { row, model: resolveModel(row, own.model.trim() || (row.id === notes.row.id ? notes.model : "")), effort: own.effort, kind: "tracker" };
  }

  /**
   * Ask the tracker what one reply changed: the time, the place, the weather,
   * who came and went, how each person is. It never throws and never reports
   * a failure: with no answer, things simply stand as they stood, and the
   * scene view says the newest reply has not been read.
   */
  private async track(
    world: WorldDb,
    storyId: number,
    turnId: number,
    variantId: number | null,
    job: Job,
  ): Promise<{ found: TrackerFound; messageId: number } | null> {
    try {
      const own = this.trackerJob(job);
      if (!own) return null;
      const reply = this.replyOf(world, turnId);
      const story = world.getStory(storyId);
      if (!reply || reply.variantId !== variantId || !story) return null;
      const passage = passageOf(world, storyId, world.turnMessages(turnId), story.opening);
      const input = trackerInput(world, storyId, reply.turn, reply.message, passage);
      if (!input) return null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const answer = await this.ask(own, buildTrackerPrompt(input), 3000, { world, storyId, as: "tracker" }, logAs(world, storyId, "tracker"));
          const costUsd = estimateCostUsd(answer.model, answer.usage);
          if (costUsd) this.app.addCost(costUsd);
          const found = readTracker(answer.text, input);
          if (found) return { found, messageId: reply.message.id };
        } catch {
          // Once more, then let it go.
        }
      }
    } catch (err) {
      console.error("The scene tracker stopped unexpectedly:", err);
    }
    return null;
  }

  // ---- links between people, places, factions and things ----------------------------------

  /**
   * Ask what one reply changed between people, places, factions and things.
   * Like the tracker it never throws and never reports a failure: with no
   * answer the links stand as they stood.
   */
  private async link(world: WorldDb, storyId: number, turnId: number, variantId: number | null, job: Job): Promise<{ found: FoundLinks; message: MessageRow } | null> {
    try {
      if (!linksRead(this.app)) return null;
      const reply = this.replyOf(world, turnId);
      const story = world.getStory(storyId);
      if (!reply || reply.variantId !== variantId || !story) return null;
      const passage = passageOf(world, storyId, world.turnMessages(turnId), story.opening);
      const input = linksInput(world, storyId, passage, { newPlaces: getNewPlaces(this.app) });
      if (!input) return null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const answer = await this.ask(job, buildLinksPrompt(input), 3000, { world, storyId, as: "links" }, logAs(world, storyId, "links"));
          const costUsd = estimateCostUsd(answer.model, answer.usage);
          if (costUsd) this.app.addCost(costUsd);
          const found = readLinks(answer.text, input);
          // One request answers for both switches. What a switch that is off would have kept is let go here.
          if (found) return { found: keptOf(found, { ties: getLinks(this.app), things: getThings(this.app) }), message: reply.message };
        } catch {
          // Once more, then let it go.
        }
      }
    } catch (err) {
      console.error("Keeping the links stopped unexpectedly:", err);
    }
    return null;
  }

  // ---- the tracker, reading what it missed -----------------------------------------------

  /** How far behind the tracker is in the scene a story is in, and whether it is catching up right now. */
  behind(world: WorldDb, storyId: number): TrackBehind {
    const state = this.late.get(`${world.id}:${storyId}`);
    const going = state !== undefined && !state.over && !state.stop;
    return {
      unread: unreadReplies(world, storyId).length,
      reading: going ? { of: state.of, done: state.done } : null,
      said: state?.over ? state.said : "",
    };
  }

  /**
   * Have the tracker read the replies of the scene that it has not read:
   * those written while it was switched off, before there was a tracker, or
   * at a moment its AI gave no answer. Oldest first, one at a time, in the
   * background, each exactly as it would have been read when it was written:
   * shown how things stood just before it, and written down under the notes
   * that reply already has, so Undo and another version treat it like any
   * reading. Between two of them the note-taker gets its turn, so the story
   * can go on meanwhile.
   */
  readLate(world: WorldDb, storyId: number): void {
    const key = `${world.id}:${storyId}`;
    const earlier = this.late.get(key);
    if (earlier && !earlier.over) {
      // Asked again after Stop, before the reply being read was done: carry on.
      earlier.stop = false;
      return;
    }
    if (!this.trackerOn()) throw new UserError("The scene tracker is switched off. Switch it on in Settings first.");
    const job = this.job();
    if (!job) throw new UserError("The scene tracker reads with the note-taker, and the note-taker has no AI to ask. Connect one in Settings first.");
    const todo = unreadReplies(world, storyId);
    if (todo.length === 0) {
      this.late.delete(key);
      return;
    }
    holdUnrecorded(world, storyId);
    const state: ReadingLate = { of: todo.length, done: 0, missed: 0, inARow: 0, tried: new Set(), stop: false, over: false, said: "" };
    this.late.set(key, state);
    this.enqueue(world, storyId, () => this.readNextLate(world, storyId, state, job));
  }

  /** Stop reading what was missed. The reply being read right now is still finished. */
  stopReadingLate(world: WorldDb, storyId: number): void {
    const state = this.late.get(`${world.id}:${storyId}`);
    if (state && !state.over) state.stop = true;
  }

  private async readNextLate(world: WorldDb, storyId: number, state: ReadingLate, job: Job): Promise<void> {
    const end = (said: string): void => {
      state.over = true;
      state.said = said;
      this.notify(world, storyId);
    };
    try {
      if (state.stop || !this.trackerOn()) return end("");
      const next = unreadReplies(world, storyId).find((u) => !state.tried.has(u.messageId));
      if (!next) return end(state.missed > 0 ? `${state.missed === 1 ? "One reply" : `${state.missed} replies`} could not be read: the scene tracker's AI gave no answer that could be used. Reading again tries ${state.missed === 1 ? "it" : "them"} once more.` : "");
      state.tried.add(next.messageId);
      const read = await this.track(world, storyId, next.turnId, next.variantId, job);
      // Stopped while it was being asked, and nothing came of it: the app may be closing, so nothing more is looked up.
      if (!read && state.stop) return end("");
      // The reply may have been undone, swapped for another version, or read by the usual way meanwhile.
      const still = unreadReplies(world, storyId).some((u) => u.runId === next.runId);
      const reply = still ? this.replyOf(world, next.turnId) : null;
      if (read && reply) {
        world.db.transaction(() => recordReading(world, storyId, { runId: next.runId, turn: reply.turn, messageId: read.messageId }, read.found));
        state.inARow = 0;
      } else if (!read && still) {
        state.missed++;
        state.inARow++;
      }
      state.done++;
      if (state.inARow >= 3) return end("The scene tracker's AI gave no answer that could be used three times running, so the reading stopped. Reading again carries on from there.");
      this.notify(world, storyId);
      this.enqueue(world, storyId, () => this.readNextLate(world, storyId, state, job));
    } catch (err) {
      console.error("Reading what the scene tracker missed stopped unexpectedly:", err);
      end("The reading stopped on a fault of the app's own. Reading again carries on from there.");
    }
  }

  // ---- the two heads ---------------------------------------------------------------

  /** Which AI thinks for a head: its own choice, or whatever the narrator uses. Null when it is switched off. */
  private headJob(head: HeadName): Job | null {
    const own = this.app.getHead(head);
    if (!own.enabled) return null;
    const narrator = this.app.getNarrator();
    const connectionId = own.connectionId ?? narrator.connectionId;
    if (connectionId === null) return null;
    const row = this.app.getConnection(connectionId);
    if (!row) return null;
    const sameAsNarrator = connectionId === narrator.connectionId;
    return { row, model: resolveModel(row, own.model.trim() || (sameAsNarrator ? narrator.model : "")), effort: own.effort, kind: head };
  }

  /**
   * Asks a head's AI one question outside any story and gives back what it
   * wrote. Only the heads test does this: in a story a head is asked by
   * `runHeads`. Null when that head is switched off or has no AI.
   */
  async askHead(head: HeadName, prompt: Prompt): Promise<string | null> {
    const job = this.headJob(head);
    if (!job) return null;
    const answer = await this.ask(job, prompt, 3000);
    const costUsd = estimateCostUsd(answer.model, answer.usage);
    if (costUsd) this.app.addCost(costUsd);
    return answer.text;
  }

  /** The newest exchange and the one before it, as a head is shown them. */
  private headPassage(world: WorldDb, storyId: number, turn: TurnRow): string {
    const story = world.getStory(storyId);
    if (!story) return "";
    const turns = world.listTurns(storyId).filter((t) => t.id <= turn.id).slice(-2);
    const pieces = passageOf(world, storyId, turns.flatMap((t) => world.turnMessages(t.id)), story.opening);
    const text = renderPassage(pieces, world.getPerson(story.player_id)?.name ?? "The player");
    return text.length > MAX_HEAD_PASSAGE ? text.slice(-MAX_HEAD_PASSAGE) : text;
  }

  /**
   * Evil looks whether the player's character has just lost something, and if
   * so holds out a way to have it back. True when an offer stands, or one
   * taken earlier is still owed. What it costs is never logged or told: the
   * request is kept out of the prompt log, and the answer out of everything.
   */
  private async offerBargain(world: WorldDb, storyId: number, runId: number, turn: TurnRow): Promise<boolean> {
    try {
      if (bargainOwed(world, storyId)) return true;
      const job = this.headJob("evil");
      const story = world.getStory(storyId);
      if (!job || !story || story.sealed === 1 || !getBargains(this.app) || !this.app.getTuning().on || this.headsAsleep) return false;
      const stands = this.hurtNow(world, storyId, story.player_id);
      if (!mayLook(world, storyId, turn.id, stands?.hp === 0)) return false;
      const others = whoPays(world, storyId);
      // With nobody to pay there is nothing to sell.
      if (others.length === 0) return false;
      const scene = world.getScene(turn.scene_id);
      const ask: BargainAsk = {
        scene: { place: scene?.place ?? "", when: scene?.storyTime ?? "" },
        playerName: world.getPerson(story.player_id)?.name ?? "The player",
        present: world.listCast(turn.scene_id).filter((c) => c.present).flatMap((c) => world.getPerson(c.personId)?.name ?? []),
        others,
        passage: this.headPassage(world, storyId, turn),
        hurt: stands,
      };
      const answer = await this.ask(job, buildBargainPrompt(ask), 3000, { world, storyId, as: "heads" });
      const costUsd = estimateCostUsd(answer.model, answer.usage);
      if (costUsd) this.app.addCost(costUsd);
      // The story may have gone on, been undone or been told another way while it thought.
      if (!world.memory.runsOfTurn(turn.id).includes(runId) || !mayLook(world, storyId, turn.id, stands?.hp === 0)) return false;
      const made = readBargain(answer.text, ask);
      if (!made) {
        recordLook(world, storyId, turn.id);
        return false;
      }
      world.db.transaction(() => recordOffer(world, { storyId, turnId: turn.id, runId }, made, this.headDice));
      this.notify(world, storyId);
      return true;
    } catch {
      // Nothing of what it was asked or wrote may end up in a log.
      console.error("A head did not finish its thought.");
      return false;
    }
  }

  /** The player's Hit Points where the app counts them, and only when some are gone and they live. */
  private hurtNow(world: WorldDb, storyId: number, playerId: number): { hp: number; max: number } | null {
    if (getRulebook(world).mode !== "full") return null;
    const { standing, max } = standingIn(world, storyId, playerId);
    return standing.state === "dead" || standing.hp >= max ? null : { hp: standing.hp, max };
  }

  /**
   * Let a head look for something to do, if one may. Code decides whether one
   * may and what it is handed; the AI only says how each piece could come in;
   * code throws out what does not hold and dice pick. A failure here costs the
   * story nothing: the head simply did not act.
   */
  private async runHeads(world: WorldDb, storyId: number, runId: number, turn: TurnRow): Promise<void> {
    const key = `${world.id}:${storyId}`;
    // The screen is told only when there is something new for it to show.
    let changed = false;
    try {
      const tuning = this.app.getTuning();
      if (!tuning.on || this.headsAsleep) return;
      const jobs = { evil: this.headJob("evil"), chaos: this.headJob("chaos") };
      if (!jobs.evil && !jobs.chaos) return;
      changed = refreshEarned(world, storyId);
      const { head, rolled } = whoActs(world, storyId, turn.id, tuning, { evil: jobs.evil !== null, chaos: jobs.chaos !== null }, this.headDice);
      changed ||= rolled;
      const job = head ? jobs[head] : null;
      if (!head || !job) return;
      changed = true;
      const luck: Luck | "" = head === "chaos" ? (this.headDice(2) === 0 ? "good" : "bad") : "";
      const pieces = drawMaterial(world, storyId, head, luck, tuning, this.headDice);
      const base = { storyId, turnId: turn.id, runId, sceneId: turn.scene_id, head, luck, pieces };
      const ask: HeadAsk = { head, luck, ...momentOf(world, storyId, tuning), pieces, passage: this.headPassage(world, storyId, turn) };
      this.thinking.add(key);
      this.notify(world, storyId);
      const answer = await this.ask(job, buildHeadPrompt(ask), 3000, { world, storyId, as: "heads" }, logAs(world, storyId, "heads", { words: false }));
      const costUsd = estimateCostUsd(answer.model, answer.usage);
      if (costUsd) this.app.addCost(costUsd);
      const names = nameWords(world.listPeople());
      const ideas = readIdeas(answer.text, ask, names);
      // What only leads up to something goes back once, to be written as done.
      const wound = ideas.filter((i) => i.why === WOUND_UP);
      if (wound.length > 0) {
        try {
          const again = await this.ask(job, buildDonePrompt(wound.map((i) => i.text)), 1500, { world, storyId, as: "heads" }, logAs(world, storyId, "heads", { words: false }));
          this.app.addCost(estimateCostUsd(again.model, again.usage) ?? 0);
          const done = readDone(again.text, wound.length);
          wound.forEach((idea, i) => takeDone(idea, done.get(i) ?? "", ask, names));
        } catch {
          // They stay thrown out. The others are still in the draw.
        }
      }
      const { chosen, draw } = drawIdea(ideas, this.headDice);
      recordEvent(world, { ...base, ideas, chosen, draw });
    } catch {
      console.error("A head did not finish its thought.");
    } finally {
      this.thinking.delete(key);
      if (changed) this.notify(world, storyId);
    }
  }

  /**
   * Somebody's secret is out. What they do was written with it, so nothing is
   * thought up here: the AI is asked only which of the lines the story has not
   * made impossible. With no answer the first one stands.
   */
  private async follow(world: WorldDb, storyId: number, runId: number | null, turn: TurnRow, exposed: Exposed[]): Promise<void> {
    const job = this.headJob("evil");
    if (exposed.length === 0 || !this.app.getTuning().on || this.headsAsleep || !job) return;
    for (const x of exposed) {
      let line: number | null = 0;
      try {
        const named = new Set(x.lines.flatMap((l) => words(l)));
        // What bears on the lines, newest first, and no more of it than one short request holds.
        const facts = world.memory
          .listFacts({ storyId })
          .filter((f) => f.live && !f.removed && !f.ended && (f.aboutIds.includes(x.personId) || words(f.text).some((w) => named.has(w))))
          .slice(-40)
          .map((f) => f.text);
        const answer = await this.ask(
          job,
          buildStillPrompt(x, { facts, place: world.getScene(turn.scene_id)?.place ?? "", passage: this.headPassage(world, storyId, turn) }),
          500,
          { world, storyId, as: "heads" },
          logAs(world, storyId, "heads", { words: false }),
        );
        this.app.addCost(estimateCostUsd(answer.model, answer.usage) ?? 0);
        line = firstStill(answer.text, x.lines.length);
      } catch {
        // What was decided is not dropped because an AI could not be reached.
      }
      if (recordExposed(world, { storyId, turnId: turn.id, runId, sceneId: turn.scene_id, exposed: x, line })) this.notify(world, storyId);
    }
  }

  /** The truth about one thing was marked as out by hand. */
  broughtOut(world: WorldDb, storyId: number, coverId: number): void {
    const x = exposedOf(world, coverId);
    const turn = world.listTurns(storyId).at(-1);
    if (x && turn) this.enqueue(world, storyId, () => this.follow(world, storyId, null, turn, [x]));
  }

  /** Takes the notes of one reply. Returns what the keeper needs if they were taken. */
  private async takeNotes(
    world: WorldDb,
    storyId: number,
    runId: number,
    turnId: number,
    variantId: number | null,
    job: Job,
  ): Promise<{ turn: TurnRow; keeper: KeeperInput } | null> {
    const reply = this.replyOf(world, turnId);
    // The reply was undone or swapped for another version while this waited its turn.
    if (!reply || reply.variantId !== variantId) {
      world.memory.dropRun(runId);
      return null;
    }
    const input = this.notesInput(world, storyId, reply.turn);
    if (!input) {
      world.memory.dropRun(runId);
      return null;
    }
    // Read before the notes change anything, so both readers judge the same moment.
    const keeper = this.keeperInput(world, reply.turn, input);
    const answer = await this.ask(job, buildNotesPrompt(input), 8000, undefined, logAs(world, storyId, "notes", { messageId: reply.message.id, ...notesAsShown(world, input) }));
    const costUsd = estimateCostUsd(answer.model, answer.usage);
    if (costUsd) this.app.addCost(costUsd);
    const raw = parseNotes(answer.text);
    if (!raw) {
      const where = { name: job.row.name, address: job.row.base_url, model: job.model };
      world.memory.finishRun(runId, {
        status: "failed",
        usage: answer.usage,
        costUsd,
        failure: failures.unreadable(where, answer.text.slice(0, 2000)),
      });
      return null;
    }
    const checked = checkNotes(raw, input);
    // An answer that was broken in one place: what could be read was kept, and the page says what was not.
    if (raw.unread) {
      checked.rejected.push({
        text: raw.unread === 1 ? "One item of the answer" : `${raw.unread} items of the answer`,
        reason: "It could not be read as it was written, and was left out. The rest was kept.",
      });
    }
    const scene = world.getScene(reply.turn.scene_id);
    const story = world.getStory(storyId);
    const listed = world.listPlaces();
    world.db.transaction(() => {
      // What one person told others about someone else, on their word alone, is
      // the makings of talk: those who heard it may pass it on. One reading
      // starts only so much of it, so the grave claims go first.
      const graveFirst = (n: { grave: boolean; text: string }): number => (n.grave || graveByWords(n.text) ? 0 : 1);
      for (const n of [...checked.notes].filter((n) => n.saidById !== null && n.quest === "").sort((x, y) => graveFirst(x) - graveFirst(y))) {
        startTalk(world, { storyId, runId, turnId: reply.turn.id, note: n.text, saidById: n.saidById!, aboutIds: n.aboutIds, knowerIds: n.knowerIds, grave: n.grave });
      }
      for (const n of checked.notes) {
        const factId = world.memory.addFact({
          storyId,
          sceneId: reply.turn.scene_id,
          runId,
          messageId: n.messageId,
          text: n.text,
          about: n.about,
          aboutIds: n.aboutIds,
          knowerIds: n.knowerIds,
          quote: n.quote,
          since: n.since || (scene?.storyTime ?? ""),
          foundBy: n.foundBy,
          saidById: n.saidById,
          quest: n.quest,
          questOf: n.questOf,
          origin: "notes",
        });
        // Something that changes the world outside the scene goes on the
        // world's dated list too, so other stories can come to know of it.
        // It belongs to this reading of the reply: undo the reply and it is gone.
        if (n.happened !== "") {
          const where = n.about.map((name) => findPlace(listed, name)).find((p) => p !== undefined)?.name ?? scene?.place ?? "";
          // Other stories are given the sentence written for them and the people it names. Only those who were there get the note.
          const passed = forTheList(n, input.people);
          addHappening(world, {
            what: passed.what,
            who: passed.whoIds.map((id) => input.people.find((p) => p.id === id)?.name ?? "").filter(Boolean).join(", "),
            whoIds: passed.whoIds,
            where,
            when: isStoryDate(n.since) ? n.since : (scene?.storyTime ?? ""),
            size: n.big ? "big" : "small",
            seen: n.happened,
            wide: n.wide,
            cause: n.quote,
            from: "story",
            // A big change is true in its own story at once. Other stories are asked first.
            state: n.big ? "waiting" : "true",
            witnessIds: n.knowerIds,
            sealed: story?.sealed === 1,
            storyId,
            runId,
            factId,
            messageId: n.messageId,
          });
        }
      }
      // A story nobody may read yet changes only its own notes. What it does to
      // the rest of the world goes through the dated list and its gate.
      const own = (factId: number): boolean => story?.sealed !== 1 || world.memory.getFact(factId)?.source?.storyId === storyId;
      for (const e of checked.endings) {
        if (!own(e.factId)) continue;
        world.memory.endFact({
          factId: e.factId,
          runId,
          messageId: e.messageId,
          until: scene?.storyTime ?? "",
          reason: e.reason,
          quote: e.quote,
          origin: "notes",
        });
      }
      for (const l of checked.learned) {
        if (!own(l.factId)) continue;
        for (const personId of l.personIds) {
          world.memory.addLearned({ factId: l.factId, personId, runId, messageId: l.messageId, quote: l.quote });
        }
      }
      const clock = scene?.storyTime ?? "";
      const ignoreRuns = new Set(world.memory.runsOfTurn(reply.turn.id).filter((id) => id !== runId));
      // A debt, a promise or a goal that the passage showed finished is not
      // closed here. It is kept as a question for whoever is playing.
      for (const q of checked.settled) {
        offerEnd(world, { storyId, questId: q.questId, how: q.how, quote: q.quote, reason: q.reason, messageId: q.messageId, at: clock, runId, turnId: reply.turn.id, ignoreRuns, saidBy: q.saidBy });
      }
      for (const o of checked.over) {
        endCondition(world.rules.open, o.conditionId, {
          reason: o.reason,
          quote: o.quote,
          until: clock,
          origin: "notes",
          messageId: o.messageId,
          runId,
          ignoreRuns,
        });
      }
      for (const b of checked.body) {
        // As this world has the tag: with its own words if they were changed, and not at all if it was taken off the list.
        const card = tagCards(world).find((c) => c.name === b.name);
        if (!card) continue;
        const given = giveCondition(
          world,
          // The narrator of any story plays it; no screen shows a line quoted from a story nobody may read yet.
          { ...card, cause: b.quote, target: b.what, how: "", strength: 2, seen: story?.sealed === 1 ? "sealed" : "open", storyId },
          { personId: b.personId, origin: "notes", since: clock, runId, ignoreRuns },
        );
        if (!given) checked.rejected.push({ text: `${input.people.find((p) => p.id === b.personId)?.name ?? "Someone"} is now ${b.name}`, reason: "They already are, or have as many tags as a person can carry." });
      }
      for (const m of checked.moved) {
        movePhase(world, world.rules.open, m.arcId, {
          reason: m.reason,
          quote: m.quote,
          origin: "notes",
          messageId: m.messageId,
          sceneId: reply.turn.scene_id,
          at: clock,
          runId,
          ignoreRuns,
        });
      }
      // How tense the reply was, and whether it showed what a head had asked for.
      const tension = checkTension(raw, input);
      if (tension) recordTension(world.rules.open, { storyId, turnId: reply.turn.id, runId, ...tension });
      const going = checkGoing(raw);
      if (going !== null) recordGoing(world.rules.open, { storyId, turnId: reply.turn.id, runId, score: going });
      const asked = askedOf(world.rules.open, storyId, reply.turn.id);
      const bargained = asked ? null : bargainAsked(world, storyId, reply.turn.id);
      const brought = asked || bargained ? checkBrought(raw, input) : null;
      if (bargained && brought) recordBargainResult(world, { storyId, turnId: reply.turn.id, runId, ...bargained, ...brought });
      if (asked && brought) recordResult(world.rules.open, { storyId, turnId: reply.turn.id, runId, eventId: asked.eventId, ...brought });
      // Which of the news from elsewhere the reply told. Its reader says so with a
      // quote; plain words say so too, in case the reader missed one.
      const arrived = checkArrived(raw, input);
      const narrated = input.passage.filter((p) => p.kind === "narrator").map((p) => p.text).join("\n");
      for (const n of input.news ?? []) {
        const said = arrived.find((a) => a.happeningId === n.id);
        if (said) recordTold(world, { storyId, turnId: reply.turn.id, runId, happeningId: n.id, quote: said.quote });
        else if (toldByWords({ what: n.text.replace(/\(Where:.*$/s, ""), who: "", where: "" }, narrated)) recordTold(world, { storyId, turnId: reply.turn.id, runId, happeningId: n.id, quote: "" });
      }
      world.memory.finishRun(runId, { status: "done", usage: answer.usage, costUsd, rejected: checked.rejected });
    });
    return { turn: reply.turn, keeper };
  }

  /**
   * The keeper's reading of the same reply, for what is sealed and for what
   * people say about the things they hide. It never throws and never reports:
   * a failure here must not show that there was anything to read for.
   * Returns whether it wrote down something the screen can see.
   */
  private async keep(world: WorldDb, runId: number, job: Job, turn: TurnRow, input: KeeperInput): Promise<boolean> {
    if (!keeperHasWork(input)) return false;
    let seen = false;
    try {
      let answer: { text: string; usage: Usage | null; model: string } | null = null;
      for (let attempt = 0; attempt < 2 && answer === null; attempt++) {
        try {
          answer = await this.ask(job, buildKeeperPrompt(input), 2000, { world, storyId: turn.story_id, as: "notes", beside: true });
        } catch {
          // Once more, then let it go.
        }
      }
      if (answer === null) return false;
      const costUsd = estimateCostUsd(answer.model, answer.usage);
      if (costUsd) this.app.addCost(costUsd);
      const judged = readKeeper(answer.text, input);
      const scene = world.getScene(turn.scene_id);
      const clock = scene?.storyTime ?? "";
      const ignoreRuns = new Set(world.memory.runsOfTurn(turn.id).filter((id) => id !== runId));
      world.db.transaction(() => {
        for (const o of judged.over) {
          endCondition(world.rules.all, o.conditionId, {
            reason: o.reason,
            quote: o.quote,
            until: clock,
            origin: "notes",
            messageId: o.messageId,
            runId,
            ignoreRuns,
          });
        }
        for (const m of judged.moved) {
          movePhase(world, world.rules.all, m.arcId, {
            reason: m.reason,
            quote: m.quote,
            origin: "notes",
            messageId: m.messageId,
            sceneId: turn.scene_id,
            at: clock,
            runId,
            ignoreRuns,
          });
        }
        if (judged.said.length + judged.found.length + judged.doubt.length > 0) {
          const all = world.rules.all;
          const visible = new Set(listCovers(world.rules.open, { includeOut: true, ignoreRuns }).map((c) => c.id));
          const conditions = listConditions(all, { ignoreRuns }).filter((c) => countsAt(c, turn.story_id, clock));
          for (const f of judged.found) {
            const clue = recordFound(all, f.clueId, { quote: f.quote, at: clock, messageId: f.messageId, runId, ignoreRuns });
            if (!clue) continue;
            if (visible.has(clue.coverId)) seen = true;
            // Proof is the one thing that brings the truth out without anyone saying a word.
            if (clue.proof) {
              coverOut(all, clue.coverId, { quote: f.quote, reason: `Found: ${clue.what}`, at: clock, origin: "notes", messageId: f.messageId, runId, ignoreRuns });
            }
          }
          for (const d of judged.doubt) {
            if (recordDoubt(all, d.coverId, { quote: d.quote, detail: d.detail, at: clock, messageId: d.messageId, runId }) && visible.has(d.coverId)) seen = true;
          }
          for (const said of judged.said) {
            const wrote =
              said.how === "out"
                ? coverOut(all, said.coverId, { quote: said.quote, reason: said.detail, at: clock, origin: "notes", messageId: said.messageId, runId, ignoreRuns })
                : recordTelling(all, said.coverId, {
                    how: said.how,
                    quote: said.quote,
                    detail: said.detail,
                    toIds: input.presentIds.filter((id) => id !== said.personId),
                    at: clock,
                    // A slip made while worn down or cornered has a cause in the story.
                    forced: said.how === "against" && Object.values(strainFrom(conditions, said.personId)).some(Boolean),
                    messageId: said.messageId,
                    runId,
                  });
            if (wrote && visible.has(said.coverId)) seen = true;
          }
          // What was found, or came out, may be enough to move a mask.
          moveMasks(world, { runId, sceneId: turn.scene_id, at: clock, ignoreRuns });
        }
        for (const h of judged.heard) {
          const wrote = recordHeard(world.rules.all, {
            versionId: h.versionId,
            fromId: h.personId,
            storyId: turn.story_id,
            playerId: input.playerId,
            quote: h.quote,
            at: clock,
            messageId: h.messageId,
            runId,
            ignoreRuns,
          });
          if (wrote?.visible) seen = true;
        }
      });
    } catch {
      console.error("A background reading of a reply did not finish.");
    }
    return seen;
  }


  // ---- after a scene ---------------------------------------------------------------

  /** A scene has ended: write its account, and let a Knife take its next step, in the background. */
  afterSceneEnd(world: WorldDb, storyId: number, sceneId: number): void {
    this.writeAccount(world, storyId, sceneId);
    // Whether or not notes are taken. A world with no Knife is not touched.
    if (listKnives(world.rules.all).length > 0) this.enqueue(world, storyId, () => this.runKnives(world, storyId, sceneId));
    // The same for talk: a world where nothing is going round is not touched.
    if (anyRumours(world.rules.all)) this.enqueue(world, storyId, () => this.runRumours(world, storyId, sceneId));
  }

  /** Write the account of a finished scene, in the background. */
  private writeAccount(world: WorldDb, storyId: number, sceneId: number): void {
    const job = this.job();
    if (!job) return;
    const scene = world.getScene(sceneId);
    if (!scene || scene.status !== "ended") return;
    const runId = world.memory.startRun({ storyId, kind: "scene", sceneId, connectionName: job.row.name, model: job.model });
    this.enqueue(world, storyId, () => this.runScene(world, storyId, runId, job));
  }

  /** Who writes a Knife's step: whatever narrates, since it writes part of the story. */
  private handJob(): Job | null {
    const narrator = this.app.getNarrator();
    if (narrator.connectionId === null) return null;
    const row = this.app.getConnection(narrator.connectionId);
    return row ? { row, model: resolveModel(row, narrator.model), effort: narrator.effort, kind: "narrator" } : null;
  }

  private handInput(world: WorldDb, storyId: number, k: KnifeState, step: KnifeStep, begun: { place: string; storyTime: string }): HandInput {
    const cover = listCovers(world.rules.all, { personId: k.personId, includeOut: true }).find((c) => c.id === k.coverId);
    // Only what the story itself has shown or heard: the notes of this story that still stand.
    const record = world.memory
      .listFacts({ storyId })
      .filter((f) => f.live && !f.removed && !f.ended)
      .slice(-60)
      // What somebody only said is marked as that, so that nothing is done on the strength of a claim.
      .map((f) => (f.saidById === null ? { number: f.id, text: f.text } : { number: f.id, text: f.text, word: world.getPerson(f.saidById)?.name ?? "someone" }));
    return {
      person: world.getPerson(k.personId)?.name ?? "Someone",
      nature: k.nature,
      truth: cover?.truth ?? "",
      step: { kind: step.kind, proof: step.proof, comes: step.comes },
      done: k.taken.map((t) => ({ what: t.what, really: t.really })),
      record,
      scene: { place: begun.place, storyTime: begun.storyTime },
    };
  }

  /**
   * A Knife's next step, if one is due now that this scene has ended. Silent
   * in every way: nothing is reported, and a failure leaves no trace.
   */
  private async runKnives(world: WorldDb, storyId: number, sceneId: number): Promise<void> {
    try {
      const ended = world.getScene(sceneId);
      if (!ended || ended.status !== "ended") return;
      const begun = world.listScenes(storyId).find((s) => s.seq === ended.seq + 1);
      if (!begun) return;
      for (const k of listKnives(world.rules.all)) {
        const due = dueStep(world, k, storyId, ended.seq);
        if (!due) continue;
        let written = due.step.fixed;
        let from: number | null = null;
        if (!written) {
          const job = this.handJob();
          if (!job) continue;
          const input = this.handInput(world, storyId, k, due.step, begun);
          let answer: { text: string; usage: Usage | null; model: string };
          try {
            answer = await this.ask(job, buildHandPrompt(input), 1500, { world, storyId, as: "scene", beside: true });
          } catch {
            continue;
          }
          const costUsd = estimateCostUsd(answer.model, answer.usage);
          if (costUsd) this.app.addCost(costUsd);
          const read = readHand(answer.text, input);
          // Nothing on record gave a reason. It is asked again when the next scene ends.
          if (!read) continue;
          written = read.written;
          from = read.from;
        }
        // The scene may have been taken back while the step was being written.
        if (world.getScene(sceneId)?.status !== "ended" || !world.listScenes(storyId).some((sc) => sc.id === begun.id)) return;
        takeStep(world, k, due.index, written, { storyId, endedSeq: ended.seq, sceneId: begun.id, from });
      }
    } catch {
      console.error("A background step did not finish.");
    }
  }

  /**
   * Talk moves on now that this scene has ended: each rumour passes from one
   * person to another, and may bend. Dice decide who and how; an AI only
   * words a bent telling. Silent in every way, like a Knife's step.
   */
  private async runRumours(world: WorldDb, storyId: number, sceneId: number): Promise<void> {
    try {
      const ended = world.getScene(sceneId);
      if (!ended || ended.status !== "ended") return;
      const begun = world.listScenes(storyId).find((s) => s.seq === ended.seq + 1);
      if (!begun) return;
      await passOn(world, {
        storyId,
        sceneId: begun.id,
        roll: (n) => this.dice(n),
        reword: async (ask) => {
          const job = this.handJob();
          if (!job) return null;
          const answer = await this.ask(job, buildBendPrompt(ask), 600, { world, storyId, as: "scene", beside: true });
          const costUsd = estimateCostUsd(answer.model, answer.usage);
          if (costUsd) this.app.addCost(costUsd);
          return answer.text;
        },
        // The scene may have been taken back while a telling was being worded.
        stillStands: () => world.getScene(sceneId)?.status === "ended" && world.listScenes(storyId).some((sc) => sc.id === begun.id),
      });
    } catch {
      console.error("A background step did not finish.");
    }
  }

  private async runScene(world: WorldDb, storyId: number, runId: number, job: Job): Promise<void> {
    const run = world.memory.getRun(runId);
    if (!run || run.status !== "writing" || run.scene_id === null) return;
    const sceneId = run.scene_id;
    try {
      const story = world.getStory(storyId);
      const scene = world.getScene(sceneId);
      // The scene was reopened with Undo while this waited its turn.
      if (!story || !scene || scene.status !== "ended") {
        world.memory.dropRun(runId);
        return;
      }
      const messages = world.listMessages(storyId).filter((m) => m.scene_id === sceneId);
      const passage = passageOf(world, storyId, messages, story.opening);
      if (!passage.some((p) => p.kind !== "event")) {
        world.db.transaction(() => {
          world.memory.setSceneNote(sceneId, "Nothing was played in this scene.", { runId, edited: false });
          world.memory.finishRun(runId, { status: "done" });
        });
        return;
      }
      let presentAtStart: number[] = [];
      for (const m of messages) {
        if (m.kind !== "scene") continue;
        const data = parseJson<SceneEventData>(m.data);
        if (data?.sceneId === sceneId) presentAtStart = data.presentAtStart;
      }
      const answer = await this.ask(
        job,
        buildAccountPrompt({
          people: world.listPeople().map((p) => ({ id: p.id, name: p.name })),
          playerId: story.player_id,
          presentAtStart,
          scene: { seq: scene.seq, place: scene.place, storyTime: scene.storyTime },
          passage,
        }),
        4000,
        undefined,
        logAs(world, storyId, "scene"),
      );
      const costUsd = estimateCostUsd(answer.model, answer.usage);
      if (costUsd) this.app.addCost(costUsd);
      const text = answer.text.trim().slice(0, MAX_ACCOUNT_CHARS);
      const between = story.sealed === 0 && getBetween(this.app).on ? await this.readBetween(world, story, scene, messages, passage, job) : null;
      const allCost = (costUsd ?? 0) + (between?.costUsd ?? 0);
      world.db.transaction(() => {
        // If the scene was reopened while the account was being written, it is out of date already.
        if (world.getScene(sceneId)?.status === "ended") world.memory.setSceneNote(sceneId, text, { runId, edited: false });
        if (between) {
          const at = world.getScene(sceneId);
          const readings = new Set(world.listTurns(storyId).filter((t) => t.scene_id === sceneId).flatMap((t) => world.memory.runsOfTurn(t.id)));
          if (at?.status === "ended") recordScene(world, { storyId, runId, scene: at.seq, when: at.storyTime, playerId: story.player_id, caught: caughtIn(world, readings) }, between.pairs, between.found, getBetween(this.app).step);
        }
        world.memory.finishRun(runId, { status: "done", usage: answer.usage, costUsd: costUsd === null && !between?.costUsd ? costUsd : allCost });
      });
    } catch (err) {
      this.fail(world, runId, err);
    } finally {
      this.notify(world, storyId);
    }
  }

  /**
   * How a finished scene went between those who were in it. Null when there was
   * nobody to be with. When the AI can't be asked or read, they still know each
   * other a little better for having been there, and the account is kept either way.
   */
  private async readBetween(world: WorldDb, story: StoryRow, scene: Scene, messages: readonly MessageRow[], passage: PassagePiece[], job: Job): Promise<{ pairs: Pair[]; found: SceneFound | null; costUsd: number } | null> {
    const there = new Set(world.listCast(scene.id).map((c) => c.personId)).add(story.player_id);
    const people = world.listPeople().filter((p) => there.has(p.id)).map((p) => ({ id: p.id, name: p.name }));
    const player = people.find((p) => p.id === story.player_id);
    const pairs = pairsOf(people, story.player_id, messages.map((m) => m.text).join("\n"));
    if (!player || pairs.length === 0) return null;
    const asked = pairs.slice(0, MOST_SIDES);
    try {
      const prompt = buildBetweenPrompt({ pairs: asked, player, passage: renderPassage(passage, player.name) });
      const answer = await this.ask(job, prompt, 3000, undefined, logAs(world, story.id, "between"));
      const costUsd = estimateCostUsd(answer.model, answer.usage) ?? 0;
      if (costUsd) this.app.addCost(costUsd);
      return { pairs, found: readBetween(answer.text, asked.length), costUsd };
    } catch {
      return { pairs, found: null, costUsd: 0 };
    }
  }

  // ---- lines that were brought in ----------------------------------------------------

  /** The stories whose old lines are being read into memory right now. */
  private readonly catching = new Map<string, { done: number; of: number; failedInARow: number; stop: boolean }>();

  /** How far the reading of a story's old lines has come, or null when none is going on. */
  catchingUp(world: WorldDb, storyId: number): { done: number; of: number } | null {
    const state = this.catching.get(`${world.id}:${storyId}`);
    return state ? { done: state.done, of: state.of } : null;
  }

  /** Whether notes can be taken at all: they are switched on and an AI is connected for them. */
  canTake(): boolean {
    return this.job() !== null;
  }

  /**
   * Read a story's old lines into memory, in the background: notes for every
   * reply that has none, then the account of every finished scene that still
   * stands under its stand-in. One request each, one after another, in the
   * story's own order. A reply written meanwhile has its notes taken in
   * between, so playing on is never held up. Three failures in a row stop it.
   */
  catchUp(world: WorldDb, storyId: number): void {
    const key = `${world.id}:${storyId}`;
    if (this.catching.has(key)) return;
    if (!this.job()) throw new UserError("Notes are switched off, or no AI is connected to take them. Switch them on in Settings, and the old lines can be read.");
    const steps = unreadSteps(world, storyId);
    if (steps.length === 0) return;
    const state = { done: 0, of: steps.length, failedInARow: 0, stop: false };
    this.catching.set(key, state);
    const next = (at: number): void => {
      this.enqueue(world, storyId, async () => {
        const step = steps[at];
        try {
          if (step && !state.stop) {
            const read = await this.readOld(world, storyId, step).catch(() => false);
            state.done += 1;
            state.failedInARow = read ? 0 : state.failedInARow + 1;
          }
        } finally {
          if (!step || state.stop || at + 1 >= steps.length || state.failedInARow >= 3) this.catching.delete(key);
          else next(at + 1);
          this.notify(world, storyId);
        }
      });
    };
    next(0);
  }

  /** Stop reading old lines once the request that is out has come back. What was read stays. */
  stopCatchUp(world: WorldDb, storyId: number): void {
    const state = this.catching.get(`${world.id}:${storyId}`);
    if (state) state.stop = true;
  }

  /** One step of the reading. False when the AI could not be asked or its answer could not be used. */
  private async readOld(world: WorldDb, storyId: number, step: OldStep): Promise<boolean> {
    const job = this.job();
    // A story that was deleted meanwhile is not read any further.
    if (!job || !world.getStory(storyId) || world.deletedIds("stories").has(storyId)) return false;
    if ("turnId" in step) {
      const reply = this.replyOf(world, step.turnId);
      if (!reply) return true;
      const earlier = world.memory.runForReply(step.turnId, reply.variantId);
      if (earlier && earlier.status !== "failed") return true;
      const runId = world.memory.startRun({
        storyId,
        kind: "reply",
        turnId: step.turnId,
        messageId: reply.message.id,
        variantId: reply.variantId,
        connectionName: job.row.name,
        model: job.model,
      });
      await this.runReply(world, storyId, runId, job, true);
      return world.memory.getRun(runId)?.status !== "failed";
    }
    // The account was written by hand, or the scene reopened, since this was queued.
    if (world.getScene(step.sceneId)?.status !== "ended" || !isUnreadScene(world, step.sceneId)) return true;
    const runId = world.memory.startRun({ storyId, kind: "scene", sceneId: step.sceneId, connectionName: job.row.name, model: job.model });
    await this.runScene(world, storyId, runId, job);
    return world.memory.getRun(runId)?.status !== "failed";
  }

  // ---- for the screen --------------------------------------------------------------

  /** Take the latest reply's notes again, and write any scene account that is missing. */
  retry(world: WorldDb, storyId: number, lastTurnId: number | null): void {
    for (const n of world.memory.listSceneNotes(storyId)) {
      if (n.status === "failed" || n.status === "missing") this.writeAccount(world, storyId, n.sceneId);
    }
    if (lastTurnId !== null) this.afterReply(world, storyId, lastTurnId);
  }

  /** How note-taking stands for the latest reply of a story. */
  status(world: WorldDb, storyId: number, last: MessageRow | undefined): NotesStatus {
    const scenesWaiting = world.memory.listSceneNotes(storyId).filter((n) => n.status === "failed" || n.status === "missing").length;
    const out: NotesStatus = {
      state: this.job() ? "none" : "off",
      facts: [],
      ended: [],
      rejected: [],
      failure: null,
      model: "",
      costUsd: null,
      scenesWaiting,
    };
    if (!last || last.turn_id === null || last.active_variant_id === null) return out;
    out.facts = world.memory.listFacts({ turnId: last.turn_id });
    out.ended = world.memory.factsEndedBy(last.turn_id);
    const run = world.memory.runForReply(last.turn_id, last.active_variant_id);
    if (!run) return out;
    out.state = run.status;
    out.rejected = parseJson<NotesStatus["rejected"]>(run.rejected) ?? [];
    out.failure = parseJson<Failure>(run.failure);
    out.model = run.model;
    out.costUsd = run.cost_usd;
    return out;
  }
}
