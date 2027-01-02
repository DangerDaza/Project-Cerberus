// Playing a story: sending a message, the narrator's reply, and everything
// that can be done to a reply afterwards.
//
// The reply is written on the server, not inside the request that asked for
// it. The screen listens on a separate stream, so closing the tab or locking a
// phone never stops a reply, and the screen can catch up when it comes back.

import type { DungeonDeed } from "../shared/dungeon.ts";
import { dungeonLines, dungeonView, saidOnMap, wordsOnMap } from "./dungeon/dungeon.ts";
import { dressPlace } from "./dungeon/dress.ts";
import { bookPartPlaces, takePlace } from "./dungeon/places.ts";
import { inDungeon } from "./dungeon/visit.ts";
import { Sibyl } from "./sibyl/sibyl.ts";
import { randomInt } from "node:crypto";
import { speakersIn } from "../shared/blocks.ts";
import type { CastEventData, SceneEventData } from "../shared/events.ts";
import type {
  CastMember,
  DiceRoll,
  Failure,
  KeptDraft,
  LiveNow,
  NewStoryInput,
  PlayState,
  PromptView,
  Scene,
  SceneInput,
  StoryMessage,
  StreamEvent,
  Timing,
  Usage,
  VariantInfo,
} from "../shared/types.ts";
import { hasSampling, presetPeople, presetReminder, presetText } from "../shared/presets.ts";
import { makeConnector, resolveModel } from "./ai/connect.ts";
import { failures } from "./ai/failures.ts";
import { estimateCostUsd } from "./ai/pricing.ts";
import { AiError, type Prompt } from "./ai/types.ts";
import type { AppDb } from "./db/appdb.ts";
import { markOpened, openedWithIntro, openingsOf } from "./intros.ts";
import { loreOf } from "./lore/loredb.ts";
import { parseJson, type MessageRow, type TurnRow, type VariantFacts, type VariantRow, type WorldDb } from "./db/worlddb.ts";
import { UserError } from "./errors.ts";
import { Meaning, type MeaningOptions } from "./memory/fingerprints.ts";
import { Lore, type LoreForReply } from "./lore/lore.ts";
import { Notes } from "./memory/notes.ts";
import { MEMORY_LINES, recall } from "./memory/recall.ts";
import { isUnreadScene } from "./memory/unread.ts";
import { words } from "./memory/words.ts";
import { cutEcho } from "./narrator/echo.ts";
import { logAs, type PromptLog } from "./promptlog.ts";
import { ranAway, runawayAt, toLastSentence } from "../shared/replylength.ts";
import { cutStory, leaving, LEAST_KEPT, tokensIn, wordForWord, type Cut } from "./narrator/buffer.ts";
import { inFocus, LOOK_BACK } from "./narrator/focus.ts";
import { LEAVE_BY } from "../shared/context.ts";
import { buildPrompt, diceLine, FOR_THIS_REPLY, type MemoryLine, type PromptInput, type RulesAt } from "./narrator/prompt.ts";
import { conditionLines, countsAt, listConditions } from "./rules/conditions.ts";
import { listArcs, movePhase, phaseLines, removeArc, setArc, takeBackMove, toArc } from "./rules/phases.ts";
import { getTruth, inStory, truthLines } from "./rules/truth.ts";
import { coverBackIn, coverLines, coverOut, hereLines, listCovers, recordOffers, removeCover, setCovers, strainFrom, toCover, touches, unplant } from "./rules/covers.ts";
import { untakeSteps } from "./rules/knife.ts";
import { answerBargain, bargainAsked, bargainFor, bargainNow, bargainShownIn, bargainStruck, getBargains, recordBargainGiven, type BargainLine } from "./rules/bargain.ts";
import { unreturn } from "./rules/returns.ts";
import { settleMeetings } from "./meetings.ts";
import { addBlade, addCard, answerEarned, fixScore, happensFor, headsNow, listBlades, listCards, recordGiven, removeBlade, removeCard, setVerdict, shownIn, updateBlade, updateCard, type ScoreOf } from "./rules/heads.ts";
import { formatStoryTime, hoursBetween, sameStoryDay } from "../shared/time.ts";
import { containsQuote } from "../shared/quote.ts";
import type { HeadMark, HeadVerdict, MaterialView } from "../shared/rules.ts";
import { addRumour, heardLines, listRumours, recordHeardOffers, removeRumour, unpass, updateRumour, type HeardOffer } from "./rules/rumours.ts";
import { heardBy, insightLines, readPerson } from "./rules/insight.ts";
import { addQuest, answerOffer, changeQuest, closeQuest, dropQuest, listQuests, questsNow, reopenQuest, ruledOpen, waitingProof } from "./rules/quests.ts";
import type { CoverInput, HeardLine, InsightRead, PhaseCard, Quest, RumourInput } from "../shared/rules.ts";
import type { ChangesView, WorldMoves } from "../shared/world.ts";
import { addByHand, answerChange, changeByHand, changesView, factsReaching, heldBack, linked, listHappenings, newsFor, raiseAsks, recordNewsGiven, removeHappening, storyArea, waitingChanges } from "./rules/happenings.ts";
import { addPlot, advancePlots, changePlot, listPlots, removePlot } from "./rules/plots.ts";
import { Second } from "./second.ts";
import { Studio } from "./pictures/studio.ts";
import { getWord, recordWordGiven, setSeen, wordFor, wordView, type WordFor } from "./rules/wordof.ts";
import type { WordView } from "../shared/wordof.ts";
import { getDays, hourFor, hourView, recordHourGiven, type HourFor } from "./rules/days.ts";
import type { HourView } from "../shared/days.ts";
import { betweenLines, getBetween, STEP } from "./rules/between.ts";
import { bringLines, getLinks, linkBlock, linkLines, workOutOnce } from "./links/web.ts";
import { getNewcomers, keepNewcomers } from "./newcomers/keeping.ts";
import { dealFor, fillStocks, getFresh, settle, trimmedHistory } from "./fresh/freshening.ts";
import { carryOver, changeScene, ownFields, sceneNow, setLine, setLock, setOwnFields, standingLines, worldNow } from "./rules/tracker.ts";
import { nextSceneClock } from "./rules/worldclock.ts";
import { trackHistory } from "./rules/tracker-history.ts";
import type { LineInput, LockInput, OwnField, SceneNow, TrackHistory, WorldNow } from "../shared/tracker.ts";
import { aiOptions } from "./ai/inforce.ts";
import { changeHitPoints, hurtLines, standingIn } from "./rulebook/full.ts";
import { spellLines } from "./rulebook/cast.ts";
import { playViewMend } from "./rulebook/mend.ts";
import { bookPartUses } from "./rulebook/uses.ts";
import { fightLines } from "./rulebook/fight.ts";
import { linesToTakeBack } from "./rulebook/fight.ts";
import { settleDays } from "./rulebook/curses.ts";
import { settleRisen } from "./rulebook/remains.ts";
import { cardsBack, endCards } from "./rulebook/cards.ts";
import { openFightCall, startCalledFight, takeFight } from "./rulebook/callfight.ts";
import { srd } from "./rulebook/library.ts";
import { bookPartGoods, goodsLines, takeGoods, withGoods } from "./rulebook/goods.ts";
import { sheetLines } from "./rulebook/told.ts";
import { ROLL_TOOL, takeAsk, toolsOf } from "./rulebook/light.ts";
import { HARM_TOOL } from "./rulebook/harm.ts";
import { REST_TOOL } from "./rulebook/spoken.ts";
import { mustRoll, owedNow, playerSays, rollAsked, rolledSince, rollReminder, settledIn, stopsAt, withForced } from "./rulebook/forced.ts";
import { castCalled, dyingRoll, plainLine, spellTools, spellsSettledIn, spellsWait, takeSpells } from "./rulebook/spoken.ts";
import { checkTagOf, ROLLS_IN_A_ROW } from "../shared/rulebook-force.ts";
import { firstCall, harmTagsOf, restTagsOf, spellTagsOf } from "../shared/rulebook-spell-call.ts";
import { takesHold } from "./rulebook/proof.ts";
import { draftOf, dropDraft, keepDraft } from "./drafts.ts";
import { getThinking, keepThought } from "./thoughts.ts";
import { getLeftOff, leftOffOf } from "./leftoff.ts";
import { canPutBack, keepStack, standing, undoneStack, type CastBefore, type Undone } from "./putback.ts";
import type { TakenBack } from "../shared/types.ts";
import { describeTelling, getTellings, keepLeft, keepStaleStack, MOST_TURNS, newestLine, tellingsInReach } from "./tellings.ts";

export { UserError };

interface Live {
  messageId: number;
  variantId: number;
  text: string;
  /** What was thought so far, when it is to be shown. */
  thinking: string;
  /** The reply it goes on from by itself, after a roll. */
  follows?: number;
  listeners: Set<(e: StreamEvent) => void>;
  abort: AbortController;
  done: Promise<void>;
}

/** What is saved with each version so "what the narrator saw" can be shown later. */
interface SavedPrompt {
  system: Prompt["system"];
  /** The last saved message that was part of the story when this was written. */
  historyThrough: number;
  /**
   * The parts that were for this reply only, as the screen may see them. A part
   * with something sealed in it is saved without it, so the world's file never
   * holds a sealed line in plain words.
   */
  forThisReply: Prompt["messages"][number]["parts"];
}

/** After someone moves on, this many of the last spoken messages of the scene before are still sent in full. */
const KEPT_AFTER_A_TURN = 2;

function toVariantInfo(v: VariantFacts): VariantInfo {
  return {
    id: v.id,
    status: v.status,
    edited: v.edited === 1,
    connectionName: v.connection_name,
    model: v.model,
    stopReason: v.stop_reason,
    usage: parseJson<Usage>(v.usage),
    timing: parseJson<Timing>(v.timing),
    costUsd: v.cost_usd,
    failure: parseJson<Failure>(v.failure),
  };
}

/** Where and when a scene began, for the line that opens it. */
function sceneStartOf(m: MessageRow, scenes: Scene[]): SceneInput | null {
  const data = parseJson<SceneEventData>(m.data);
  if (data?.start) return data.start;
  const scene = scenes.find((s) => s.id === (data?.sceneId ?? m.scene_id));
  return scene ? { place: scene.place, storyTime: scene.storyTime, weather: scene.weather } : null;
}

/** How many hours have to have passed as well, so that midnight alone does not offer a scene's end. */
const NEW_DAY_HOURS = 6;

const stayKey = (storyId: number): string => `scene.stay.${storyId}`;

/**
 * Whether the story has come to another day since its scene began, or since
 * "Not yet" was last said in it. The wider world moves by days, so that is
 * when a scene's end has something to do, and the screen offers it then.
 * Walking down the street is no reason to ask. Nothing ends by itself, and
 * whether anything is due is never looked at: the offer must not give it away.
 */
function movedOn(world: WorldDb, storyId: number, messages: readonly StoryMessage[], scene: Scene): PlayState["moved"] {
  const start = messages.findLast((m) => m.kind === "scene" && m.sceneId === scene.id)?.sceneStart;
  // Until something has been written in it, a scene has only been set up.
  if (!start || !playedIn(messages, scene.id)) return null;
  const stay = parseJson<{ sceneId: number; at: string }>(world.getMeta(stayKey(storyId)) || null);
  const from = stay?.sceneId === scene.id ? stay.at : start.storyTime;
  const hours = hoursBetween(from, scene.storyTime);
  if (hours === null || hours < NEW_DAY_HOURS || sameStoryDay(from, scene.storyTime)) return null;
  return { from: formatStoryTime(start.storyTime), to: formatStoryTime(scene.storyTime) };
}

/** Whether the narrator has written anything in a scene. */
function playedIn(messages: readonly StoryMessage[], sceneId: number): boolean {
  return messages.some((m) => m.role === "narrator" && m.sceneId === sceneId && m.text.trim() !== "");
}

/** How many lines of news are named when a scene has ended. The rest are on their page. */
const MOST_SINCE = 3;

/**
 * What the end of the last scene did, for as long as nothing has been written
 * in the new one. Everything here is read through the open door: that
 * something sealed has moved is neither said nor hinted at, and what is said
 * when nothing can be shown is the same whether or not something did.
 */
function sinceScene(world: WorldDb, storyId: number, messages: readonly StoryMessage[], scenes: readonly Scene[], scene: Scene): PlayState["sinceScene"] {
  const before = scenes.findLast((s) => s.status === "ended" && s.seq < scene.seq);
  if (!before || playedIn(messages, scene.id)) return null;
  const began = messages.findLast((m) => m.kind === "scene" && m.sceneId === before.id)?.sceneStart?.storyTime ?? "";
  const untold = linked(world) ? changesView(world, storyId).moved.filter((m) => !m.told) : [];
  return {
    hours: hoursBetween(began, scene.storyTime),
    account: Boolean(world.memory.sceneNoteText(before.id)?.text.trim()),
    turned: listArcs(world, world.rules.open)
      .filter((a) => a.movedInScenes.includes(before.id))
      .map((a) => ({ personId: a.personId, phase: a.phases[a.current]?.name ?? "" })),
    news: untold.slice(0, MOST_SINCE).map((m) => ({ what: m.what, where: m.where, how: m.how })),
    moreNews: Math.max(0, untold.length - MOST_SINCE),
  };
}

function startOf(scene: Scene): SceneInput {
  return { place: scene.place, storyTime: scene.storyTime, weather: scene.weather };
}

/** What a reply's request went without, in plain words, for the prompt log. */
function leftOutOf(world: WorldDb, inShort: number, lore: LoreForReply | null, messages: number, cards: number): string[] {
  const out: string[] = [];
  if (cards > 0) out.push(cards === 1 ? "1 person of this story was sent as one line, not with their whole card." : `${cards} people of this story were sent as one line each, not with their whole card.`);
  if (messages > 0) out.push(`${messages} older messages were told in short, not word for word.`);
  if (inShort > 0) out.push(inShort === 1 ? "1 earlier scene was sent as its short account, not word for word." : `${inShort} earlier scenes were sent as their short accounts, not word for word.`);
  for (const h of lore?.held ?? []) {
    if (h.why !== "room") continue;
    const entry = loreOf(world).getEntry(h.id);
    if (entry) out.push(`The lorebook entry "${entry.title.trim() || entry.keys[0] || "with no name"}" found no room.`);
  }
  return out;
}

/** About how many tokens a request is. */
const sizeOf = (p: Prompt): number => tokensIn([...p.system, ...p.messages.flatMap((m) => m.parts)].reduce((n, x) => n + x.text.length, 0));

/** A prompt as a screen shows it, in the shape a request has. */
const asPrompt = (view: PromptView): Prompt => {
  const parts = (from: PromptView["system"]): Prompt["system"] => from.map((p) => ({ label: p.label, text: p.text, ...(p.cached ? { cache: true } : {}) }));
  return { system: parts(view.system), messages: view.messages.map((m) => ({ role: m.role, parts: parts(m.parts) })) };
};

export class Play {
  /** What the app does for a world once its links were worked out, after a reply. Set by the running app. */
  afterFirst?: (world: WorldDb) => void;
  private readonly app: AppDb;
  private readonly live = new Map<string, Live>();
  /** The note-taker, which works in the background after each reply. */
  readonly notes: Notes;

  /** The story the app plays beside yours, if a world has one. */
  readonly second: Second;

  /** Finds notes by what they mean, behind the word search. Does nothing until switched on in Settings. */
  readonly meaning: Meaning;
  /** What the world's lorebooks say for a reply. */
  readonly lore: Lore;
  /** The helper that makes things in a world when the player asks. */
  readonly sibyl: Sibyl;

  /** Where the narrator reads its rules. Changed only by the comparison in tools/rules-test.ts. */
  rulesAt: RulesAt = "beside";

  /** Whether a roll the narrator calls for is made by the app at once. Off only in the tests of a real narrator that answer each request themselves (tools/book.ts, tools/fulltest.ts). */
  rollsAtOnce = true;

  /** How many rolls in a row each story's narrator has called for since the player last did something. */
  private readonly inARow = new Map<string, number>();

  /** Newcomers being kept in the background, so a test can wait for them. */
  newcomerWork: Promise<unknown> = Promise.resolve();

  /** Fresh material that is being written in the background, so a test can wait for it. */
  freshWork: Promise<void> = Promise.resolve();

  /** After a reply, when each person's own ways are switched on: what was used goes to the back, and anyone here without ways has them written. */
  private freshAfter(world: WorldDb, storyId: number, reply: string): void {
    if (!getFresh(this.app).stock) return;
    try {
      settle(world, storyId, reply);
      const story = world.getStory(storyId);
      const scene = world.listScenes(storyId).at(-1);
      if (!story || !scene) return;
      const here = new Set(world.listCast(scene.id).filter((c) => c.present).map((c) => c.personId));
      const people = world.listPeople().filter((p) => here.has(p.id) && p.id !== story.player_id);
      this.freshWork = this.freshWork.then(() => fillStocks(this.app, world, people));
    } catch (err) {
      console.error("Fresh material could not be looked after:", err);
    }
  }

  /** Portraits and scenes being drawn. */
  readonly studio: Studio;

  constructor(app: AppDb, opts: MeaningOptions = {}) {
    this.app = app;
    this.studio = new Studio(app, { state: (world, storyId) => this.getState(world, storyId), changed: (world, storyId) => this.nudge(world, storyId) });
    this.meaning = new Meaning(app, opts);
    this.lore = new Lore(this.meaning);
    this.sibyl = new Sibyl(app, this.lore);
    this.notes = new Notes(app, (world, storyId) => {
      // New notes get their fingerprints in the background, so they are ready by the next reply.
      void this.meaning.catchUp(world);
      this.tell(world, storyId, { type: "notes" });
    });
    // A reply that left out what somebody does now that their secret is out is
    // written again, if it is still the newest and nobody has gone on from it.
    this.notes.writeAgain = (world, storyId, turnId) => {
      const last = this.lastNarrator(world, storyId);
      if (last?.turn_id !== turnId || this.isWriting(world, storyId)) return false;
      try {
        this.regenerate(world, storyId);
        return true;
      } catch {
        // It is told once more with the next reply instead.
        return false;
      }
    };
    this.second = new Second(app, this);
    this.sceneEnded = (world, storyId) => this.second.onSceneEnd(world, storyId);
  }

  /** Have every screen that shows this story fetch it again. */
  nudge(world: WorldDb, storyId: number): void {
    this.tell(world, storyId, { type: "notes" });
  }

  /** A number for each story that moves whenever its saved state has changed. */
  private readonly stamps = new Map<string, number>();
  // It starts somewhere new each time the app starts, so a screen that was
  // open before a restart can tell that it has to fetch the story again.
  private readonly stampBase = Date.now();

  private bump(key: string): void {
    this.stamps.set(key, (this.stamps.get(key) ?? this.stampBase) + 1);
  }

  /** The reply being written right now, if any, and the story's change number. */
  liveNow(world: WorldDb, storyId: number): LiveNow {
    this.requireStory(world, storyId);
    const key = this.key(world, storyId);
    const live = this.live.get(key);
    return {
      live: live ? { messageId: live.messageId, variantId: live.variantId, text: live.text, ...(live.thinking ? { thinking: live.thinking } : {}), ...(live.follows ? { follows: live.follows } : {}) } : null,
      stamp: this.stamps.get(key) ?? this.stampBase,
    };
  }

  /** Say something to every screen that has this story open. */
  private tell(world: WorldDb, storyId: number, e: StreamEvent): void {
    this.bump(this.key(world, storyId));
    for (const l of this.waiting.get(this.key(world, storyId)) ?? []) {
      try {
        l(e);
      } catch {
        // A listener that has gone away must not stop anything.
      }
    }
  }

  private key(world: WorldDb, storyId: number): string {
    return `${world.id}:${storyId}`;
  }

  private requireStory(world: WorldDb, storyId: number) {
    const story = world.getStory(storyId);
    if (!story) {
      const deleted = world.listDeleted().stories.some((s) => s.id === storyId);
      throw new UserError(deleted ? "That story was deleted. It can be put back from its world's page." : "That story doesn't exist in this world.", 404);
    }
    return story;
  }

  private requireIdle(world: WorldDb, storyId: number): void {
    if (this.live.has(this.key(world, storyId))) {
      throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
    }
  }

  isWriting(world: WorldDb, storyId: number): boolean {
    return this.live.has(this.key(world, storyId));
  }

  // ---- reading -------------------------------------------------------------

  private lastNarrator(world: WorldDb, storyId: number): MessageRow | undefined {
    return world
      .listMessages(storyId)
      .filter((m) => m.role === "narrator")
      .at(-1);
  }

  /**
   * A reply is written for the scene that is current when it is asked for. Once that
   * scene has ended, a new version would be told about the next scene instead, so it
   * is refused until the scene change is undone.
   */
  private requireSameScene(world: WorldDb, storyId: number, message: MessageRow): void {
    if (message.scene_id !== world.currentScene(storyId)?.id) {
      throw new UserError(
        "That reply belongs to a scene that has ended. Press Undo to go back into that scene first, or carry on from here.",
        409,
      );
    }
  }

  getState(world: WorldDb, storyId: number): PlayState {
    const story = this.requireStory(world, storyId);
    const scenes = world.listScenes(storyId);
    const scene = scenes.at(-1);
    if (!scene) throw new UserError("This story has no scene yet.", 500);
    // People the narrator brought in by having them speak are bookkeeping, not story.
    const rows = world
      .listMessages(storyId)
      .filter((m) => !(m.kind === "cast" && parseJson<CastEventData>(m.data)?.auto === true));
    // Asked for once for the whole story, not once for each line of it.
    const turnNotes = world.turnNotes(storyId);
    const noteOf = (turnId: number): string => turnNotes.get(turnId) ?? "";
    const turnsWithPlayerText = new Set(rows.filter((m) => m.role === "player" && m.turn_id !== null).map((m) => m.turn_id));
    // Asked for once for the whole story, and without the prompts saved with each version.
    const variantsOf = world.storyVariants(storyId);
    const messages: StoryMessage[] = rows.map((m) => {
      let note = "";
      if (m.turn_id !== null) {
        if (m.role === "player") note = noteOf(m.turn_id);
        // A note sent with no message of its own is shown on the reply it shaped.
        else if (m.role === "narrator" && !turnsWithPlayerText.has(m.turn_id)) note = noteOf(m.turn_id);
      }
      let variantIndex = 0;
      let variantCount = 0;
      let variant: VariantInfo | null = null;
      if (m.role === "narrator") {
        const variants = variantsOf.get(m.id) ?? [];
        variantCount = variants.length;
        const i = variants.findIndex((v) => v.id === m.active_variant_id);
        variantIndex = i < 0 ? 0 : i;
        const active = variants[variantIndex];
        variant = active ? toVariantInfo(active) : null;
      }
      const dice = m.kind === "dice" ? parseJson<DiceRoll>(m.data) : null;
      return {
        id: m.id,
        turnId: m.turn_id,
        sceneId: m.scene_id,
        role: m.role,
        kind: m.kind,
        text: plainLine(m.text, dice),
        note,
        dice,
        ...(m.kind === "dungeon" ? { deed: parseJson<DungeonDeed>(m.data) ?? undefined } : {}),
        sceneStart: m.kind === "scene" ? sceneStartOf(m, scenes) : null,
        variantIndex,
        variantCount,
        variant,
      };
    });

    // Which replies a head changed. A mark is sent only for a reply that still holds its words.
    const marks: HeadMark[] = [...shownIn(world, storyId), ...bargainShownIn(world, storyId)].flatMap((s) => {
      const reply = messages.find((m) => m.role === "narrator" && m.turnId === s.turnId && containsQuote(m.text, s.quote));
      return reply ? [{ messageId: reply.id, eventId: s.eventId, head: s.head, quote: s.quote }] : [];
    });

    const live = this.live.get(this.key(world, storyId));
    const lastTurn = world.lastTurn(storyId);
    const pending = world.pendingEvents(storyId).length > 0;
    const lastNarrator = this.lastNarrator(world, storyId);
    return {
      world: { id: world.id, name: world.getMeta("name") || world.id },
      story: { id: story.id, title: story.title, playerId: story.player_id, opening: story.opening },
      scenes,
      scene,
      nextSceneAt: nextSceneClock(world, storyId, this.notes.trackerOn()),
      cast: world.listCast(scene.id),
      people: world.listPeople(),
      places: world.listPlaces(),
      messages,
      live: live ? { messageId: live.messageId, variantId: live.variantId, text: live.text, ...(live.thinking ? { thinking: live.thinking } : {}), ...(live.follows ? { follows: live.follows } : {}) } : null,
      canUndo: pending || (lastTurn !== undefined && lastTurn.kind !== "opening"),
      canRedo: !live && canPutBack(world, storyId),
      tellings: !live && getTellings(this.app) ? tellingsInReach(world, storyId).map((t) => describeTelling(world, t)) : [],
      draft: draftOf(world, storyId),
      leftOff: getLeftOff(this.app) ? leftOffOf(world, storyId, scenes) : null,
      lastNarratorId: lastNarrator?.id ?? null,
      canRewrite: lastNarrator !== undefined && lastNarrator.scene_id === scene.id,
      notes: this.notes.status(world, storyId, lastNarrator),
      conditions: listConditions(world.rules.open).filter((c) => countsAt(c, storyId, scene.storyTime)),
      arcs: listArcs(world, world.rules.open).map(toArc),
      covers: listCovers(world.rules.open, { includeOut: true }).map(toCover),
      quests: questsNow(world, storyId),
      moved: movedOn(world, storyId, messages, scene),
      sinceScene: sinceScene(world, storyId, messages, scenes, scene),
      changes: waitingChanges(world, storyId),
      heads: headsNow(world, storyId, this.app.getTuning(), { evil: this.app.getHead("evil").enabled, chaos: this.app.getHead("chaos").enabled }, this.notes.headThinking(world, storyId)),
      bargain: bargainNow(world, storyId, this.app.getTuning().on && this.app.getHead("evil").enabled && getBargains(this.app)),
      marks,
      now: this.sceneNow(world, storyId),
      rulebook: withForced(world, storyId, withGoods(world, storyId, playViewMend(world, storyId))),
      pictures: this.studio.view(world, storyId),
      dungeon: dungeonView(world, storyId),
    };
  }

  /** Listen to a story. Returns a function that stops listening. */
  subscribe(world: WorldDb, storyId: number, listener: (e: StreamEvent) => void): () => void {
    // A screen has opened this story: have search by meaning ready before the first reply, if it is on.
    this.meaning.warm(world);
    this.lore.warm(world);
    const live = this.live.get(this.key(world, storyId));
    if (live) {
      listener({ type: "start", messageId: live.messageId, variantId: live.variantId, text: live.text, ...(live.thinking ? { thinking: live.thinking } : {}), ...(live.follows ? { follows: live.follows } : {}) });
      live.listeners.add(listener);
    } else {
      listener({ type: "idle" });
    }
    // A reply may start after the screen began listening.
    const waiting = this.waiting.get(this.key(world, storyId)) ?? new Set();
    waiting.add(listener);
    this.waiting.set(this.key(world, storyId), waiting);
    return () => {
      waiting.delete(listener);
      this.live.get(this.key(world, storyId))?.listeners.delete(listener);
    };
  }

  private readonly waiting = new Map<string, Set<(e: StreamEvent) => void>>();

  promptView(world: WorldDb, storyId: number, messageId: number, variantId: number): PromptView {
    const variant = world.getVariant(variantId);
    const message = world.getMessage(messageId);
    if (!variant || !message || variant.message_id !== messageId || message.story_id !== storyId) {
      throw new UserError("That version of the reply doesn't exist.", 404);
    }
    const saved = parseJson<SavedPrompt>(variant.prompt);
    if (!saved) throw new UserError("Nothing was sent to an AI for this version. It was written or edited by hand.", 404);
    const rebuilt = this.buildFor(world, storyId, {
      beforeMessageId: messageId,
      action: "send",
      note: "",
      forScreen: true,
    });
    // Rebuilding gives the story as it stands now. Keep the saved start and the
    // saved instructions, which are exactly what was sent at the time.
    const history = rebuilt.prompt.messages
      .map((m) => ({
        role: m.role,
        parts: m.parts.filter((p) => !FOR_THIS_REPLY.includes(p.label)),
      }))
      .filter((m) => m.parts.length > 0);
    const messages: PromptView["messages"] = history.map((m) => ({
      role: m.role,
      parts: m.parts.map((p) => ({ label: p.label, text: p.text, cached: p.cache === true })),
    }));
    // Anything sealed is left out: a part shows only what the screen may see of it.
    const tail = saved.forThisReply
      .filter((p) => p.shown !== "")
      .map((p) => ({ label: p.label, text: p.shown ?? p.text, cached: false }));
    const last = messages.at(-1);
    if (last && last.role === "user") last.parts.push(...tail);
    else messages.push({ role: "user", parts: tail });
    return {
      connectionName: variant.connection_name,
      model: variant.model,
      system: saved.system.map((p) => ({ label: p.label, text: p.text, cached: p.cache === true })),
      messages,
    };
  }

  /**
   * What one version of a reply was written from, out of the prompt log while
   * it is still there: word for word as it was sent. Later it is put together
   * again from the story as it stands.
   */
  async promptAsSent(world: WorldDb, storyId: number, messageId: number, variantId: number, log?: PromptLog): Promise<PromptView> {
    const view = this.promptView(world, storyId, messageId, variantId);
    const kept = await log?.forReply(world.id, storyId, variantId);
    return kept ? { ...view, cut: kept.cut, system: kept.system, messages: kept.messages } : view;
  }

  // ---- building the prompt ---------------------------------------------------

  private buildFor(
    world: WorldDb,
    storyId: number,
    opts: {
      beforeMessageId: number;
      action: "opening" | "send" | "continue";
      note: string;
      /** Build it as the screen may see it: nothing sealed decides anything. */
      forScreen?: boolean;
      /** Another version of a reply that was already written once. */
      again?: boolean;
    },
  ): { prompt: Prompt; saved: SavedPrompt; offered: number[]; heardOffered: HeardOffer[]; happensId: number | null; bargain: BargainLine | null; newsOffered: number[]; wordOffered: WordFor["offered"]; hourOffered: HourFor["offered"]; leftOut: string[]; hidesTurn: boolean; lore: LoreForReply | null } {
    const story = this.requireStory(world, storyId);
    const scenes = world.listScenes(storyId);
    const scene = scenes.at(-1)!;
    const history = world.listMessages(storyId).filter((m) => m.id < opts.beforeMessageId);
    const job = this.app.getNarrator();
    const people = world.listPeople();
    const presentIds = world
      .listCast(scene.id)
      .filter((c) => c.present)
      .map((c) => c.personId);

    // Scenes that ended a while ago are told by their account instead of word
    // for word. A scene with no account yet is still sent in full, so nothing
    // is lost while the note-taker is behind or switched off.
    const replyScene = scenes.find((s) => s.id === world.getMessage(opts.beforeMessageId)?.scene_id) ?? scene;
    const through = scenes.filter((s) => s.seq <= replyScene.seq);
    const inFull = job.fullScenes === "all" ? through.length : job.fullScenes === "current" ? 1 : 2;
    const accounts = new Map<number, string>();
    for (const s of through.slice(0, Math.max(0, through.length - inFull))) {
      if (s.status !== "ended") continue;
      const account = world.memory.sceneNoteText(s.id);
      if (account) accounts.set(s.id, account.text);
    }
    // Counted here, by the setting alone: what a phase turning adds below could tell of a turn nobody may see.
    const inShort = accounts.size;

    // The phase each person here is in. Someone who has moved on is no longer
    // shown their old self at length: every scene up to the one they moved on
    // in is told by its account, whatever the setting says. The scene just
    // before this one keeps its last exchange, so the story still flows.
    const arcs = listArcs(world, opts.forScreen ? world.rules.open : world.rules.all).filter((a) => presentIds.includes(a.personId));
    const turnedIn = new Set(arcs.flatMap((a) => a.movedInScenes));
    const lastTurned = through.filter((s) => s.seq < replyScene.seq && turnedIn.has(s.id)).at(-1);
    const tails = new Map<number, number>();
    if (lastTurned) {
      for (const s of through) {
        if (s.seq > lastTurned.seq || s.status !== "ended" || accounts.has(s.id)) continue;
        const account = world.memory.sceneNoteText(s.id);
        if (!account) continue;
        accounts.set(s.id, account.text);
        if (s.seq === replyScene.seq - 1) tails.set(s.id, KEPT_AFTER_A_TURN);
      }
    }

    // Within what is left, the newest messages go word for word and older ones in short (narrator/buffer.ts).
    const allFacts = world.memory.listFacts();
    const nameOf = new Map(people.map((p) => [p.id, p.name]));
    const ownFacts = allFacts.filter((f) => f.source?.storyId === storyId);
    // A chat brought in and not read yet has only its first and last words for an account. That stands in
    // for nothing, so such a scene goes whole until the request has no room for it.
    const accountFor = (id: number, forced: boolean): string => (!forced && isUnreadScene(world, id) ? "" : (world.memory.sceneNoteText(id)?.text ?? ""));
    const cutAfter = (leave: number, forced = false): Cut =>
      cutStory({ history, scenes, accounts, tails, accountOf: (id) => accountFor(id, forced), facts: ownFacts, nameOf: (id) => nameOf.get(id) ?? "", leave, forced });
    const inWords = wordForWord(history, accounts).length;
    let leave = leaving(inWords, job.keepMessages);
    let cut = cutAfter(leave);

    // What memory holds that bears on this moment. Facts whose own message is
    // about to be reread anyway, or that stand in the story in its place, are left out.
    const inView = new Set(history.filter((m) => !accounts.has(m.scene_id) && !cut.unseen.has(m.id)).map((m) => m.id));
    // The newest message is what recall answers to. The one before it only gives the drift.
    const spoken = history.filter((m) => m.role !== "event");
    const newest = spoken.at(-1)?.text ?? "";
    const justBefore = spoken.at(-2)?.text ?? "";
    // A debt, a promise or a goal that the story has shown over, and that
    // nobody has ruled on yet, is handed over with the line that showed it.
    const maybeOver = waitingProof(world, storyId);
    // One that was asked about and answered no still stands, though the line
    // that raised the question is still in the story and reads as an ending.
    const stillOpen = ruledOpen(world, storyId);
    // What another story showed reaches this one through someone who was
    // there, with two exceptions: a big change nobody has let through yet
    // stays out, and so does everything when the stories of this world have
    // been cut apart to compare.
    const sealedStories = world.sealedStoryIds();
    const recentText = [newest, opts.note].join("\n");
    // How close each note is in meaning to what was just said, when search by
    // meaning is on and had it ready in time (see `prepare`). Otherwise
    // nothing, and the word search stands alone as it always has.
    const closeness = opts.forScreen ? null : this.meaning.closeness(world, recentText);
    const recalled = recall({
      facts: factsReaching(world, storyId, allFacts),
      storyId,
      presentIds,
      place: scene.place,
      storyTime: scene.storyTime,
      recentText,
      contextText: justBefore,
      inViewMessageIds: inView,
      limit: MEMORY_LINES,
      meaning: closeness,
    });
    if (closeness) this.meaning.used(recalled.filter((r) => r.by === "meaning").length);
    // The story day each note was written on, for a note whose words count from that day.
    const scenesOf = new Map<number, Scene[]>();
    const writtenOn = (source: { storyId: number; sceneSeq: number } | null): string => {
      if (!source) return "";
      if (!scenesOf.has(source.storyId)) scenesOf.set(source.storyId, world.listScenes(source.storyId));
      return scenesOf.get(source.storyId)?.find((s) => s.seq === source.sceneSeq)?.storyTime ?? "";
    };
    const memory: MemoryLine[] = recalled.map(({ fact }) => ({
      text: fact.text,
      since: fact.since,
      writtenOn: writtenOn(fact.source),
      knownBy: presentIds.filter((id) => fact.knowerIds.includes(id)).map((id) => nameOf.get(id) ?? "").filter(Boolean),
      presentCount: presentIds.length,
      fromStory: fact.source && fact.source.storyId !== storyId ? fact.source.storyTitle : "",
      hidden: fact.source !== null && fact.source.storyId !== storyId && sealedStories.has(fact.source.storyId),
      saidBy: fact.saidById === null ? "" : (people.find((p) => p.id === fact.saidById)?.name ?? ""),
      shownSince: maybeOver.get(fact.id) ?? "",
      ruledOpen: stillOpen.get(fact.id) ?? "",
    }));

    // What the people here must and cannot do for now. The app has already
    // decided which condition acts; the narrator only hears the result.
    const present = presentIds.map((id) => people.find((p) => p.id === id)).filter((p) => p !== undefined);
    // With the stories cut apart, what another story did to someone does not follow them here.
    const apart = !linked(world);
    // And what another story wrote down along with a big change that has not
    // been let through here waits with it: a burn on someone's hands tells of the fire.
    const held = apart ? null : heldBack(world, storyId);
    const waits = (entryId: number): boolean => {
      const runId = held === null || held.runs.size === 0 ? null : (world.rules.all.get(entryId)?.runId ?? null);
      return runId !== null && held!.runs.has(runId);
    };
    // By the rule book, a condition someone is proof against does not take hold of them (a raging Berserker is not
    // frightened): the narrator is not told it (rulebook/proof.ts).
    const holds = takesHold(world, storyId);
    const inForce = listConditions(world.rules.all).filter(
      (c) => presentIds.includes(c.personId) && countsAt(c, storyId, scene.storyTime) && !(apart && c.origin !== "player" && c.storyId !== null && c.storyId !== storyId) && !waits(c.id) && holds(c),
    );
    const conditions = conditionLines(present, inForce, story.player_id);
    const now = phaseLines(present, arcs);
    // What some of them answer about one matter. The narrator is given the
    // answer and never what is really so.
    const hidden = inStory(world, storyId, listCovers(opts.forScreen ? world.rules.open : world.rules.all, { includeOut: true }));
    const moment = { place: scene.place, presentIds, player: [newest, opts.note].join("\n"), before: justBefore };
    const talk = { now: new Set(words(moment.player)), before: new Set(words(moment.before)) };
    const says = coverLines(
      present,
      // A lesser thing someone hides is brought up only when the talk comes to it.
      hidden.filter((c) => presentIds.includes(c.personId) && (!c.minor || touches(c, nameOf.get(c.personId) ?? "", talk.now, talk.before))),
      {
        sent: (personId) => strainFrom(inForce, personId),
        shown: (personId) => strainFrom(inForce.filter((c) => c.seen !== "sealed"), personId),
      },
    );
    // What there is to find where the story now is, and what cannot be
    // settled here. Code decides both, because the narrator is never told
    // what is really so and would otherwise have to make the evidence up.
    const here = hereLines(people, hidden, moment);
    // Talk that someone here has heard and the player's character has not.
    // The narrator is told what one person heard, and never whether it is so.
    const goingRound = listRumours(opts.forScreen ? world.rules.open : world.rules.all).filter((r) => !(apart && r.storyId !== null && r.storyId !== storyId) && !waits(r.id));
    const heard = heardLines(people, goingRound, {
      storyId,
      playerId: story.player_id,
      presentIds,
      player: moment.player,
    });
    // What the player's character has judged about those who are here.
    const insight = insightLines(world, storyId, presentIds);
    // One thing a head has chosen to happen now. Nothing sealed is in it.
    const replyTurnId = world.getMessage(opts.beforeMessageId)?.turn_id ?? null;
    // What was won in a bargain with Evil, or what it cost, comes before that: they are never both in one reply.
    // Only what follows from a secret that came out goes ahead of it, and the bargain then waits a reply.
    const brought = replyTurnId === null ? null : happensFor(world, storyId, replyTurnId, this.app.getTuning());
    const first = brought?.exposed === true && bargainAsked(world, storyId, replyTurnId!) === null;
    const bargain = replyTurnId === null || first ? null : bargainFor(world, storyId, replyTurnId);
    const happens = bargain ? null : brought;
    // What has changed in the world outside this story and has reached this scene.
    const news = newsFor(world, storyId, replyTurnId, { facts: allFacts, recentText: [newest, opts.note].join("\n"), forScreen: opts.forScreen });
    // What the people here could have heard of the player's character, when that is switched on.
    const word = getWord(this.app) ? wordFor(world, storyId, replyTurnId, { facts: allFacts, recentText }) : null;
    // How those who are here hang together, and what they lived through in other stories.
    const links = getLinks(this.app) ? linkBlock(linkLines(world, storyId, presentIds, getBetween(this.app).on ? { trustIn: STEP } : {})) : "";
    const brings = bringLines(world, storyId, presentIds, allFacts, new Set(recalled.map((r) => r.fact.id)));
    // Where the people of this world would usually be at this hour, when that is switched on.
    const hour = getDays(this.app) ? hourFor(world, storyId, replyTurnId, { facts: allFacts, recentText }) : null;
    // What the world's lorebooks say that bears on this moment. A screen that
    // looks at a prompt is shown what was sent at the time, so nothing is
    // worked out again for it: the dice would fall differently.
    const lore = opts.forScreen
      ? null
      : this.lore.forReply(
          world,
          {
            storyId,
            playerId: story.player_id,
            opening: story.opening,
            place: scene.place,
            people,
            presentIds,
            spoken,
            note: opts.note,
            kind: opts.again ? "again" : opts.action === "send" ? "send" : "continue",
            turnId: replyTurnId,
            storyTime: scene.storyTime,
            world: world.getWorldInput(),
          },
          recentText,
        );

    const preset = this.app.getPreset(world.getMeta("preset"));
    const presetWords = preset ? presetText(preset) : "";
    const presetLast = preset ? presetReminder(preset) : "";
    const presetRules = preset ? presetPeople(preset) : [];
    // Fresh material, when switched on: worn phrases cut from the copy that is read back, and each person's own ways dealt out.
    const fresh = getFresh(this.app);
    const readBack = fresh.trim ? trimmedHistory(world, storyId, history, people) : history;
    const freshWays = fresh.stock ? dealFor(world, storyId, people.filter((p) => presentIds.includes(p.id) && p.id !== story.player_id), { remember: !opts.forScreen }) : "";
    // With more people in the story than are told in full, the whole cards go to those this moment is about.
    const others = world.storyCastIds(storyId).filter((id) => id !== story.player_id);
    const focus =
      others.length <= job.focusMost
        ? undefined
        : inFocus(
            {
              present: others.filter((id) => presentIds.includes(id)).flatMap((id) => people.find((p) => p.id === id) ?? []),
              said: [spoken.at(-1)?.role === "player" ? newest : "", opts.note].join("\n"),
              happens: bargain?.text ?? happens?.text ?? "",
              replies: history.filter((m) => m.role === "narrator" && m.text.trim()).slice(-LOOK_BACK).reverse().map((m) => m.text),
            },
            job.focusMost,
          );
    const between = getBetween(this.app).on
      ? betweenLines(world, { storyId, clock: scene.storyTime, playerId: story.player_id, focus: focus ?? others.filter((id) => presentIds.includes(id)) })
      : "";
    const input: PromptInput = {
      world: world.getWorldInput(),
      ...(preset && (presetWords || presetLast || presetRules.length > 0) ? { preset: { name: preset.name, text: presetWords, people: presetRules, last: presetLast } } : {}),
      people,
      places: world.listPlaces(),
      rulesAt: this.rulesAt,
      storyCastIds: world.storyCastIds(storyId),
      playerId: story.player_id,
      opening: story.opening,
      openingTold: openedWithIntro(world, storyId) && history.some((m) => m.role === "narrator"),
      scenes,
      history: readBack,
      presentIds,
      action: opts.action,
      note: opts.note,
      rolls: this.rollsAtOnce ? rollReminder(world, storyId, settledIn(history), spellsSettledIn(world, storyId, history)) : "",
      length: saidOnMap(world, history) ? wordsOnMap(job) : job,
      ...(focus ? { focus } : {}),
      memory,
      now,
      says,
      here,
      heard,
      insight,
      conditions,
      happens: bargain?.text ?? happens?.text ?? "",
      truth: getTruth(this.app) ? truthLines(world, storyId) : "",
      news,
      word: word?.text ?? "",
      links,
      between,
      brings,
      lore: lore?.prompt,
      standing: this.notes.trackerOn() ? standingLines(world, storyId) : "",
      hour: hour?.text ?? "",
      rulebook: [bookPartUses(world), bookPartGoods(world), bookPartPlaces(world)].filter(Boolean).join("\n\n"),
      carried: goodsLines(world, storyId),
      sheets: sheetLines(world, storyId),
      hurt: hurtLines(world, storyId),
      fight: fightLines(world, storyId),
      dungeon: dungeonLines(world, storyId, history),
      fresh: freshWays,
      spells: spellLines(world, storyId),
    };
    const written = (): Prompt => buildPrompt({ ...input, accounts: cut.accounts, tails: cut.tails, earlier: cut.earlier });
    let prompt = written();
    // No room: the oldest of the story goes first, in the same steps, and what tells it in short stays.
    while (job.mostTokens > 0 && sizeOf(prompt) > job.mostTokens && inWords - leave > LEAST_KEPT) {
      leave += LEAVE_BY;
      cut = cutAfter(leave, true);
      prompt = written();
    }
    const lastTurnParts = prompt.messages.at(-1)?.parts ?? [];
    const saved: SavedPrompt = {
      system: prompt.system,
      historyThrough: history.at(-1)?.id ?? 0,
      forThisReply: lastTurnParts
        .filter((p) => FOR_THIS_REPLY.includes(p.label))
        .flatMap((p) => (p.shown === undefined ? [p] : p.shown === "" ? [] : [{ label: p.label, text: p.shown }])),
    };
    return {
      prompt,
      saved,
      offered: opts.forScreen ? [] : here.offered,
      heardOffered: opts.forScreen ? [] : heard.offered,
      happensId: opts.forScreen ? null : (happens?.eventId ?? null),
      bargain: opts.forScreen ? null : bargain,
      newsOffered: opts.forScreen ? [] : news.offered,
      wordOffered: opts.forScreen ? [] : (word?.offered ?? []),
      hourOffered: opts.forScreen ? [] : (hour?.offered ?? []),
      leftOut: leftOutOf(world, inShort, lore, cut.left, focus ? others.length - focus.length : 0),
      // Whether a turn that only the narrator knows of decided how much of the story was sent word for word.
      hidesTurn: !opts.forScreen && arcs.some((a) => a.sealed && a.movedInScenes.length > 0),
      lore,
    };
  }

  // ---- writing a reply -------------------------------------------------------

  /** Start the narrator on a new version of `message`. Returns at once. */
  private startReply(world: WorldDb, storyId: number, message: MessageRow, turn: TurnRow, follows?: number): void {
    const key = this.key(world, storyId);
    const job = this.app.getNarrator();
    const row = job.connectionId === null ? undefined : this.app.getConnection(job.connectionId);
    const action = turn.kind === "send" && this.turnHasPlayerText(world, turn.id) ? "send" : turn.kind === "opening" ? "opening" : "continue";
    // The part of the world this story is in moves as story time passes, not
    // only when a scene ends: a plot's step that has come due close by happens now.
    if (linked(world)) advancePlots(world, world.currentScene(storyId)?.storyTime ?? "", { area: storyArea(world, storyId, world.listPlaces()) });
    const { prompt, saved, offered, heardOffered, happensId, bargain, newsOffered, wordOffered, hourOffered, leftOut, hidesTurn, lore } = this.buildFor(world, storyId, {
      beforeMessageId: message.id,
      action,
      note: turn.note,
      again: world.listVariants(message.id).length > 0,
    });
    // What the lorebooks told this reply, so an entry that stays or rests for some messages can be counted from it.
    if (lore) this.lore.record(world, storyId, turn.id, lore);
    // What comes by itself is offered for a couple of replies and then let go.
    // Counted per turn, so "Another version" of the same reply does not use one up.
    recordOffers(world.rules.all, turn.id, offered);
    recordHeardOffers(world.rules.all, turn.id, heardOffered);
    // What a head had the narrator bring in is written down too, so its reader can check that it was.
    if (happensId !== null) recordGiven(world.rules.open, storyId, turn.id, happensId);
    if (bargain) recordBargainGiven(world, storyId, turn.id, bargain);
    // And so is the news it was handed, so its reader can say whether the reply told it.
    recordNewsGiven(world, storyId, turn.id, newsOffered);
    // What it was told people had heard of the player's character is counted, so the same thing is not pushed for ever.
    recordWordGiven(world, storyId, turn.id, wordOffered);
    // What it was told of the hour is counted, so the same thing is not said all scene long.
    recordHourGiven(world, storyId, turn.id, hourOffered);
    const model = row ? resolveModel(row, job.model) : "";
    const variant = world.addVariant({
      messageId: message.id,
      status: "writing",
      connectionName: row?.name ?? "",
      model,
      prompt: saved,
    });
    this.revertAutoCast(world, turn.id);
    world.activateVariant(message.id, variant.id);
    world.touchStory(storyId);
    this.app.setSetting("lastPlayed", { worldId: world.id, storyId });

    // For the prompt log: where such a turn decided something, the story part is kept as the page that shows a prompt would have it.
    const shown = hidesTurn ? asPrompt(this.promptView(world, storyId, message.id, variant.id)) : undefined;
    // And so is what was left out of it: the real count could tell of the turn.
    const leftShown = hidesTurn ? this.buildFor(world, storyId, { beforeMessageId: message.id, action, note: turn.note, forScreen: true }).leftOut : leftOut;

    const live: Live = {
      messageId: message.id,
      variantId: variant.id,
      text: "",
      thinking: "",
      listeners: new Set(this.waiting.get(key) ?? []),
      abort: new AbortController(),
      done: Promise.resolve(),
      ...(follows ? { follows } : {}),
    };
    this.live.set(key, live);
    const emit = (e: StreamEvent): void => {
      if (e.type !== "delta" && e.type !== "thinking") this.bump(key);
      for (const l of live.listeners) {
        try {
          l(e);
        } catch {
          // A listener that has gone away must not stop the reply.
        }
      }
    };
    emit({ type: "start", messageId: message.id, variantId: variant.id, text: "", ...(follows ? { follows } : {}) });

    const finish = (f: {
      status: VariantRow["status"];
      stopReason?: string;
      usage?: Usage | null;
      timing: Timing;
      failure?: Failure | null;
      servedModel?: string;
    }): void => {
      const costUsd = estimateCostUsd(f.servedModel ?? model, f.usage ?? null);
      let place: string | undefined;
      world.db.transaction(() => {
        // In a world played by the rule book, what the narrator says changed hands and a roll it asked for come out of its words here.
        const reply = { turnId: turn.id, messageId: message.id, variantId: variant.id, status: f.status };
        // What was written past a request was written without its roll.
        const stop = f.status === "done" && this.rollsAtOnce ? stopsAt(world, storyId, live.text) : null;
        if (stop?.past) live.text = live.text.slice(0, stop.end);
        live.text = takeGoods(world, storyId, { ...reply, text: live.text });
        live.text = takeFight(world, storyId, { ...reply, text: live.text });
        const came = takePlace(world, storyId, { ...reply, text: live.text }, inDungeon(world, storyId));
        [live.text, place] = [came.text, came.made];
        live.text = takeSpells(world, storyId, { ...reply, text: live.text });
        live.text = takeAsk(world, storyId, { ...reply, text: live.text });
        world.finishVariant(variant.id, {
          text: live.text,
          status: f.status,
          stopReason: f.stopReason,
          usage: f.usage,
          timing: f.timing,
          costUsd,
          failure: f.failure,
        });
        keepThought(world, storyId, turn.id, { messageId: message.id, variantId: variant.id, text: live.thinking });
        // Only move the story to this version if the player has not picked another meanwhile.
        if (world.getMessage(message.id)?.active_variant_id === variant.id) {
          world.setMessageText(message.id, live.text);
          this.applyAutoCast(world, storyId, turn.id, live.text);
        }
      });
      if (costUsd) this.app.addCost(costUsd);
      this.live.delete(key);
      // The reply is saved. Note-taking starts now and never holds the story up.
      if (world.getMessage(message.id)?.active_variant_id === variant.id) this.notes.afterReply(world, storyId, turn.id);
      // Someone the narrator made up, who keeps turning up, is kept as a person. Only when switched on, and never in the reply's way.
      if (f.status === "done" && getNewcomers(this.app)) {
        this.newcomerWork = this.newcomerWork
          .then(() => keepNewcomers(this.app, world, storyId))
          .then((kept) => {
            if (kept.length > 0) this.tell(world, storyId, { type: "notes" });
          });
      }
      // It came to blows: the fight is set up at once, so that the screen has it when it hears the reply is over.
      if (f.status === "done" && world.getMessage(message.id)?.active_variant_id === variant.id) this.beginCalled(world, storyId);
      // They stand before a dungeon nobody has seen: what its rooms are and hold is written while the player reads.
      if (place) void dressPlace(this.app, world, storyId, place);
      // How everyone hangs together is worked out once, for a world that was here before there were links.
      if (f.status === "done" && world.getStory(storyId)?.sealed !== 1) void workOutOnce(this.app, world).then(() => this.afterFirst?.(world));
      if (f.status === "done") this.freshAfter(world, storyId, live.text);
      // A picture of it, when pictures are set to be drawn by themselves and enough replies have gone by.
      if (f.status === "done" && world.getMessage(message.id)?.active_variant_id === variant.id) this.studio.afterReply(world, storyId, message.id);
      // It called for a roll: the die is thrown before any screen hears that the reply is over, and the narrator goes on from it.
      const goesOn = f.status === "done" && world.getMessage(message.id)?.active_variant_id === variant.id && this.rollCalled(world, storyId);
      emit({ type: "end", ok: f.status === "done" });
      if (goesOn) this.goOnFromRoll(world, storyId, message.id);
    };

    const started = Date.now();
    let firstTextMs: number | null = null;
    const timing = (): Timing => ({ firstTextMs, totalMs: Date.now() - started });

    live.done = (async () => {
      if (!row) {
        finish({ status: "failed", timing: timing(), failure: failures.noConnection() });
        return;
      }
      const where = { name: row.name, address: row.base_url, model };
      // The numbers a world's preset asks for. Each connector decides whether its service takes them.
      const asked = this.app.getPreset(world.getMeta("preset"))?.sampling;
      const sampling = hasSampling(asked) ? asked : undefined;
      // A sealed story's thinking is neither shown nor kept.
      const showThinking = getThinking(this.app).show && world.getStory(storyId)?.sealed !== 1;
      const tools = this.rollsAtOnce ? [...toolsOf(world), ...spellTools(world)] : [];
      /** The reply was stopped by the app, because it wrote on past a request for a roll. */
      let ranPast = false;
      /** The same, because it had run far past any length that was asked for. */
      let tooLong = false;
      // An opening that only hands the player's own words back is cut before anyone sees it (narrator/echo.ts).
      // Until that can be told, what comes is held back.
      const said = job.cutEchoes && action === "send" ? this.playerTextOf(world, turn.id) : "";
      let raw = "";
      let held = said !== "";
      const letGo = (): void => {
        if (!held) return;
        held = false;
        live.text = cutEcho(raw, said).text;
      };
      try {
        const connector = makeConnector(row);
        const result = await connector.stream(
          { prompt, model, effort: job.effort, maxTokens: null, signal: live.abort.signal, ...logAs(world, storyId, "reply", { messageId: message.id, variantId: variant.id, leftOut: leftShown, ...(shown ? { shown } : {}), cuts: (answer) => cutEcho(answer, said).cuts }), ...(sampling ? { sampling } : {}), options: aiOptions("narrator"), showThinking, ...(tools.length > 0 ? { tools } : {}) },
          (e) => {
            if (e.type === "thinking") {
              if (!showThinking) return;
              live.thinking += e.text;
              emit({ type: "thinking", text: e.text });
              return;
            }
            if (firstTextMs === null) firstTextMs = Date.now() - started;
            if (ranPast || tooLong) return;
            let piece = e.text;
            if (held) {
              raw += e.text;
              const opening = cutEcho(raw, said, false);
              if (!opening.settled) return;
              held = false;
              piece = opening.text;
            }
            live.text += piece;
            const stop = this.rollsAtOnce ? stopsAt(world, storyId, live.text) : null;
            if (stop?.past) {
              ranPast = true;
              live.abort.abort();
              return;
            }
            if (ranAway(live.text, job)) {
              tooLong = true;
              live.text = toLastSentence(live.text);
              live.abort.abort();
              return;
            }
            emit({ type: "delta", text: piece });
          },
        );
        // Trust the finished text over the pieces, in case any piece was missed.
        letGo();
        const whole = cutEcho(result.text, said).text;
        if (!tooLong && whole.length >= live.text.length) live.text = whole;
        // A tool call is the same request as the line, and is read as one from here on.
        if (result.called && tools.some((t) => t.name === result.called!.name) && !firstCall(live.text)) {
          live.text = `${live.text.trimEnd()}\n\n${result.called.name === ROLL_TOOL.name ? checkTagOf(result.called.input) : [result.called.input, ...(result.called.more ?? [])].map(result.called.name === HARM_TOOL.name ? harmTagsOf : result.called.name === REST_TOOL.name ? restTagsOf : spellTagsOf).filter(Boolean).join("\n")}`.trimStart();
        }
        if (showThinking && (result.thinking ?? "").length >= live.thinking.length) live.thinking = result.thinking ?? "";
        const common = { stopReason: result.stopReason, usage: result.usage, timing: timing(), servedModel: result.model };
        if (result.problem === "refusal") {
          finish({ ...common, status: "failed", failure: failures.refusal(where, result.problemDetail) });
        } else if (live.text.trim().length === 0) {
          finish({ ...common, status: "failed", failure: failures.empty(where, `Stop reason: ${result.stopReason || "none given"}`) });
        } else if (result.problem === "cut_off") {
          finish({ ...common, status: "done", failure: failures.cutOff(`Stop reason: ${result.stopReason}`) });
        } else {
          finish({ ...common, status: "done" });
        }
      } catch (err) {
        const failure =
          err instanceof AiError ? err.failure : failures.unknown(where, err instanceof Error ? (err.stack ?? err.message) : String(err));
        letGo();
        if (failure.kind === "stopped" && tooLong) {
          const why = `Stopped by Cerberus past ${runawayAt(job)} words`;
          finish({ status: "done", stopReason: why, timing: timing(), failure: failures.ranAway(why) });
        } else if (failure.kind === "stopped" && ranPast) {
          finish({ status: "done", stopReason: "stopped at the roll", timing: timing() });
        } else if (failure.kind === "stopped") {
          finish({ status: "stopped", timing: timing(), failure: live.text.trim() ? null : failure });
        } else {
          finish({ status: "failed", timing: timing(), failure });
        }
      }
    })();
  }

  /**
   * Makes the roll the newest reply called for, or casts its spells. Answers whether the narrator
   * goes on from it now. It does not while the player has something to say
   * about the roll, before it or because it failed and can be helped, in a
   * story the app plays by itself, or after several rolls in a row.
   */
  private rollCalled(world: WorldDb, storyId: number): boolean {
    if (!this.rollsAtOnce) return false;
    try {
      if (!castCalled(world, storyId)) {
        const ask = mustRoll(world, storyId);
        if (!ask || playerSays(world, storyId, ask)) return false;
        rollAsked(world, storyId, ask);
      }
      const key = this.key(world, storyId);
      const row = (this.inARow.get(key) ?? 0) + 1;
      this.inARow.set(key, row);
      return row <= ROLLS_IN_A_ROW && world.getStory(storyId)?.sealed === 0 && owedNow(world, storyId) === 0;
    } catch (err) {
      if (!(err instanceof UserError)) console.error("A roll the narrator called for could not be made.", err);
      return false;
    }
  }

  private goOnFromRoll(world: WorldDb, storyId: number, from: number): void {
    try {
      this.carryOn(world, storyId, "", from);
    } catch (err) {
      // The roll stands, and the player can press Continue.
      if (!(err instanceof UserError)) console.error("The narrator could not go on from a roll.", err);
    }
  }

  /** The player goes on: a roll the story waits for is made first, whatever they press or write. */
  private rollFirst(world: WorldDb, storyId: number): void {
    this.inARow.delete(this.key(world, storyId));
    if (this.rollsAtOnce && spellsWait(world, storyId)) castCalled(world, storyId);
    // What the days that went by took from whoever is cursed by the day (docs/rulebook.md R260).
    settleDays(world, storyId);
    // And what has risen out of a body since (docs/rulebook.md R273).
    settleRisen(world, storyId);
    const ask = this.rollsAtOnce ? mustRoll(world, storyId) : null;
    if (ask) rollAsked(world, storyId, ask);
    if (this.rollsAtOnce) dyingRoll(world, storyId);
  }

  /** A reply whose roll has been made is not written again, or left for another version: that would be a way out of the roll. */
  private requireNotRolled(world: WorldDb, storyId: number): void {
    if (this.rollsAtOnce && rolledSince(world, storyId)) throw new UserError("What this reply called for has been rolled or cast. Take it back with Undo first, or go on from here.", 409);
    if (bargainStruck(world, storyId)) throw new UserError("You struck a bargain over what happened in this reply. Take it back with Undo first, or go on from here.", 409);
  }

  /**
   * Begins the fight the newest reply called, if it called one. When it cannot
   * be begun (nobody it names can fight), the call goes on waiting and the
   * story page says so.
   */
  private beginCalled(world: WorldDb, storyId: number): void {
    const call = openFightCall(world, storyId);
    if (!call) return;
    try {
      this.startCalled(world, storyId, call.id);
    } catch (err) {
      if (!(err instanceof UserError)) console.error("A fight the narrator called could not be begun.", err);
    }
  }

  startCalled(world: WorldDb, storyId: number, callId: number): void {
    startCalledFight(world, storyId, callId, { writing: this.isWriting(world, storyId) }, { book: srd(), setCast: (input) => this.setCast(world, storyId, input) });
  }

  /**
   * A reply is about to be written again, or left for another version of it. A
   * fight it called that has only just been set up goes with it. One in which
   * something has happened is part of the story, and then the reply stands.
   */
  private leaveCalledFight(world: WorldDb, storyId: number): void {
    const pending = world.pendingEvents(storyId);
    const at = pending.findLastIndex((m) => {
      const fight = m.kind === "dice" ? parseJson<DiceRoll>(m.data)?.fight : undefined;
      return fight?.type === "start" && fight.called !== undefined;
    });
    if (at < 0) return;
    if (at < pending.length - 1) throw new UserError("The fight this reply began has been played. Take it back with Undo first, or go on from here.", 409);
    const started = parseJson<DiceRoll>(pending[at]!.data)?.fight;
    const inIt = new Set(started?.type === "start" ? started.fighters.map((f) => f.personId) : []);
    for (const m of pending.slice(0, at + 1).reverse()) {
      const came = m.kind === "cast" ? parseJson<CastEventData>(m.data) : null;
      if (m.id !== pending[at]!.id && !(came?.present && inIt.has(came.personId))) break;
      this.takeOff(world, storyId);
    }
  }

  /** "Take it back" in a fight: the player's last move, and whatever the enemies did after it. */
  takeBackInFight(world: WorldDb, storyId: number): void {
    this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    const count = linesToTakeBack(world, storyId);
    if (count === 0) throw new UserError("You have done nothing in this fight yet that could be taken back.", 409);
    for (let i = 0; i < count; i++) this.undo(world, storyId);
  }

  private playerTextOf(world: WorldDb, turnId: number): string {
    return world
      .turnMessages(turnId)
      .filter((m) => m.role === "player")
      .map((m) => m.text)
      .join("\n")
      .trim();
  }

  private turnHasPlayerText(world: WorldDb, turnId: number): boolean {
    return this.playerTextOf(world, turnId).length > 0;
  }

  /** Wait for the reply in progress, if any, and for its notes. Used by tests and on shutdown. */
  async settled(world: WorldDb, storyId: number): Promise<void> {
    const key = this.key(world, storyId);
    do {
      // A reply that calls for a roll is followed by another.
      for (let live = this.live.get(key); live; live = this.live.get(key)) await live.done;
      await this.notes.settled(world, storyId);
      // And one that left out what it was given is written again once it has been read.
    } while (this.live.has(key));
  }

  stop(world: WorldDb, storyId: number): void {
    this.live.get(this.key(world, storyId))?.abort.abort();
  }

  stopAll(): void {
    for (const l of this.live.values()) l.abort.abort();
    this.notes.stopAll();
    this.second.stopAll();
    this.studio.stopAll();
    this.sibyl.stopAll();
  }

  // ---- people the narrator brings in ------------------------------------------

  /** If the narrator had someone speak who is not in the scene, put them in it. */
  private applyAutoCast(world: WorldDb, storyId: number, turnId: number, text: string): void {
    const scene = world.currentScene(storyId);
    const story = world.getStory(storyId);
    if (!scene || !story) return;
    const people = world.listPeople();
    for (const name of speakersIn(text, people.map((p) => p.name))) {
      const person = people.find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (!person || person.id === story.player_id) continue;
      if (world.getCastMember(scene.id, person.id)?.present) continue;
      // What is put back if this reply is taken back is the scene's own record, not what the tracker laid over it.
      const before = world.rawCastMember(scene.id, person.id);
      world.setCastMember(scene.id, person.id, true, before?.state ?? "");
      const data: CastEventData = {
        personId: person.id,
        present: true,
        before: before ? { present: before.present, state: before.state } : null,
        auto: true,
      };
      world.addMessage({
        storyId,
        sceneId: scene.id,
        turnId,
        role: "event",
        kind: "cast",
        text: `${person.name} joins the scene.`,
        data,
      });
    }
  }

  private revertAutoCast(world: WorldDb, turnId: number): void {
    const events = world
      .turnMessages(turnId)
      .filter((m) => m.kind === "cast" && parseJson<CastEventData>(m.data)?.auto === true)
      .reverse();
    for (const e of events) {
      this.revertEvent(world, e);
      world.deleteMessage(e.id);
    }
  }

  private revertEvent(world: WorldDb, m: MessageRow): void {
    if (m.kind === "cast") {
      const data = parseJson<CastEventData>(m.data);
      if (!data) return;
      if (data.before) world.setCastMember(m.scene_id, data.personId, data.before.present, data.before.state);
      else world.removeCastMember(m.scene_id, data.personId);
    } else if (m.kind === "scene") {
      const data = parseJson<SceneEventData>(m.data);
      if (!data || data.prevSceneId === null) return;
      world.setSceneStatus(data.sceneId, "undone");
      world.setSceneStatus(data.prevSceneId, "open");
      // Whatever the app set in motion when that scene began never happened.
      unplant(world.rules.all, data.sceneId);
      untakeSteps(world.rules.all, data.sceneId);
      unreturn(world, data.sceneId);
      unpass(world.rules.all, data.sceneId);
      // The scene is open again, so the account of it no longer covers it.
      world.memory.clearSceneNote(data.prevSceneId);
    } else if (m.kind === "dungeon") {
      // Enemies come into a scene, and go out of it, with the dungeon's own line.
      const deed = parseJson<DungeonDeed>(m.data);
      if (deed?.do === "fight") for (const id of deed.brings) world.removeCastMember(m.scene_id, id);
      if (deed?.do === "leave") for (const id of deed.takes ?? []) world.setCastMember(m.scene_id, id, true, "");
    } else if (m.kind === "dice") {
      // A card the line ended stands again: a card is kept apart from the story's lines (rulebook/cards.ts).
      cardsBack(world, m);
    }
  }

  // ---- what the player can do --------------------------------------------------

  createStory(world: WorldDb, input: NewStoryInput): number {
    const player = world.getPerson(input.playerId);
    if (!player) throw new UserError("Choose who you play.");
    if (!input.title.trim()) throw new UserError("Give the story a title.");
    // Opened with an intro, the words are there already: the picked one, and the others it came with as further versions.
    const words = input.introId === undefined ? null : openingsOf(world, input.introId, player.name);
    const { storyId, turnId } = world.db.transaction(() => {
      const story = world.createStory(input.title, input.playerId, words?.[0] ?? input.opening);
      if (input.bookIds?.length) loreOf(world).setForStory(story.id, input.bookIds);
      const scene = world.createScene(story.id, input.scene);
      const ids = [input.playerId, ...input.castIds.filter((id) => id !== input.playerId && world.getPerson(id))];
      for (const id of ids) world.setCastMember(scene.id, id, true, "");
      const turn = world.createTurn(story.id, scene.id, "opening", "");
      const data: SceneEventData = { sceneId: scene.id, prevSceneId: null, presentAtStart: ids, start: startOf(scene) };
      world.addMessage({ storyId: story.id, sceneId: scene.id, turnId: turn.id, role: "event", kind: "scene", data });
      const message = world.addMessage({ storyId: story.id, sceneId: scene.id, turnId: turn.id, role: "narrator" });
      if (words) this.openWith(world, story.id, message, turn, words);
      else this.startReply(world, story.id, message, turn);
      return { storyId: story.id, turnId: turn.id };
    });
    if (words) this.notes.afterReply(world, storyId, turnId);
    return storyId;
  }

  /** The story's first reply, as it was written beforehand. No narrator is asked for it. */
  private openWith(world: WorldDb, storyId: number, message: MessageRow, turn: TurnRow, words: readonly string[]): void {
    const ids = words.map((text) => world.addVariant({ messageId: message.id, text, status: "done" }).id);
    world.activateVariant(message.id, ids[0]!);
    this.applyAutoCast(world, storyId, turn.id, words[0]!);
    markOpened(world, storyId);
    world.touchStory(storyId);
    this.app.setSetting("lastPlayed", { worldId: world.id, storyId });
  }

  /**
   * Get search by meaning ready for the reply that is about to be asked for.
   * A reply is started in one go and cannot wait for anything, so whoever
   * starts one calls this first and waits for it. It works out what the reply
   * will answer to, exactly as `buildFor` will, and has that fingerprinted.
   *
   * Before that, someone who meets the player's character again after a long
   * time is given a way to take it, which is one short request (meetings.ts).
   *
   * It never throws and never waits long. Skipping it, or it not being done
   * in time, only means that this one reply is chosen by the word search alone.
   */
  async prepare(
    world: WorldDb,
    storyId: number,
    how: { action: "send"; text: string; note: string } | { action: "continue"; note: string } | { action: "regenerate" },
  ): Promise<void> {
    await settleMeetings(this.app, world, storyId);
    try {
      if (!this.meaning.job().enabled || !world.getStory(storyId)) return;
      const spoken = world.listMessages(storyId).filter((m) => m.role !== "event");
      let newest = spoken.at(-1)?.text ?? "";
      let note = "";
      if (how.action === "regenerate") {
        const message = this.lastNarrator(world, storyId);
        const turn = message?.turn_id ? world.getTurn(message.turn_id) : undefined;
        if (!message || !turn) return;
        newest = spoken.filter((m) => m.id < message.id).at(-1)?.text ?? "";
        note = turn.note;
      } else {
        note = how.note.trim();
        if (how.action === "send" && how.text.trim()) newest = how.text.trim();
      }
      // The entries' own fingerprints are read in beside it. They never hold the reply up.
      this.lore.warm(world);
      await this.meaning.prepare(world, [newest, note].join("\n"));
    } catch {
      // Nothing about getting ready may stop a reply.
    }
  }

  /** `map` says the line was said on a dungeon's map, where the answer is kept short. */
  send(world: WorldDb, storyId: number, input: { text: string; note: string; map?: boolean }): void {
    this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    const text = input.text.trim();
    const note = input.note.trim();
    if (!text && !note) throw new UserError("Write what you do or say, or add a private note for the narrator.");
    const scene = world.currentScene(storyId)!;
    world.db.transaction(() => {
      this.rollFirst(world, storyId);
      const turn = world.createTurn(storyId, scene.id, "send", note);
      world.adoptPendingEvents(storyId, turn.id);
      if (text) world.addMessage({ storyId, sceneId: scene.id, turnId: turn.id, role: "player", text, ...(input.map ? { data: { map: true } } : {}) });
      const message = world.addMessage({ storyId, sceneId: scene.id, turnId: turn.id, role: "narrator" });
      // What was being written is in the story now, whichever device it was sent from.
      dropDraft(world, storyId);
      this.startReply(world, storyId, message, turn);
    });
  }

  /** Keeps the line being written, so that another device opening the story finds it. */
  keepDraft(world: WorldDb, storyId: number, line: { text: string; note: string }): KeptDraft {
    this.requireStory(world, storyId);
    return keepDraft(world, storyId, line);
  }

  continueStory(world: WorldDb, storyId: number, input: { note: string }): void {
    this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    world.db.transaction(() => {
      this.rollFirst(world, storyId);
      this.carryOn(world, storyId, input.note.trim());
    });
  }

  private carryOn(world: WorldDb, storyId: number, note: string, follows?: number): void {
    const scene = world.currentScene(storyId)!;
    world.db.transaction(() => {
      const turn = world.createTurn(storyId, scene.id, "continue", note);
      world.adoptPendingEvents(storyId, turn.id);
      const message = world.addMessage({ storyId, sceneId: scene.id, turnId: turn.id, role: "narrator" });
      this.startReply(world, storyId, message, turn, follows);
    });
  }

  /** Another version of the last reply. The earlier versions are kept. */
  regenerate(world: WorldDb, storyId: number): void {
    this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    const message = this.lastNarrator(world, storyId);
    const turn = message?.turn_id ? world.getTurn(message.turn_id) : undefined;
    if (!message || !turn) throw new UserError("There is no reply to write another version of yet.");
    this.requireSameScene(world, storyId, message);
    this.requireNotRolled(world, storyId);
    this.inARow.delete(this.key(world, storyId));
    world.db.transaction(() => {
      this.leaveCalledFight(world, storyId);
      this.startReply(world, storyId, message, turn);
    });
  }

  chooseVariant(world: WorldDb, storyId: number, messageId: number, index: number): void {
    this.requireIdle(world, storyId);
    const last = this.lastNarrator(world, storyId);
    if (!last || last.id !== messageId) {
      throw new UserError("Only the latest reply can be switched to another version, because the story after it was written from this one.");
    }
    this.requireSameScene(world, storyId, last);
    this.requireNotRolled(world, storyId);
    const variant = world.listVariants(messageId)[index];
    if (!variant) throw new UserError("That version doesn't exist.", 404);
    world.db.transaction(() => {
      this.leaveCalledFight(world, storyId);
      if (last.turn_id !== null) this.revertAutoCast(world, last.turn_id);
      world.activateVariant(messageId, variant.id);
      if (last.turn_id !== null) this.applyAutoCast(world, storyId, last.turn_id, variant.text);
    });
    // Each version keeps its own notes. Take them now if this one has none yet.
    if (last.turn_id !== null) this.notes.afterReply(world, storyId, last.turn_id, { onlyIfMissing: true });
  }

  editMessage(world: WorldDb, storyId: number, messageId: number, text: string): void {
    this.requireIdle(world, storyId);
    const message = world.getMessage(messageId);
    if (!message || message.story_id !== storyId || message.undone_at !== null) {
      throw new UserError("That message doesn't exist.", 404);
    }
    if (message.role === "event") throw new UserError("Events can't be edited. Use Undo to take one back.");
    const clean = text.trim();
    if (!clean) throw new UserError("A message can't be empty. Use Undo to take it back instead.");
    world.db.transaction(() => {
      if (message.role === "player") {
        world.setMessageText(messageId, clean);
        return;
      }
      // An edit is kept as its own version, so the narrator's original is never lost.
      const variant = world.addVariant({ messageId, text: clean, status: "done", edited: true });
      if (message.active_variant_id !== null) this.studio.carry(world, storyId, messageId, message.active_variant_id, variant.id);
      const isLast = this.lastNarrator(world, storyId)?.id === messageId;
      if (isLast && message.turn_id !== null) this.revertAutoCast(world, message.turn_id);
      world.activateVariant(messageId, variant.id);
      if (isLast && message.turn_id !== null) this.applyAutoCast(world, storyId, message.turn_id, clean);
    });
    // The words changed, so the notes taken from them are taken again.
    if (message.turn_id !== null) this.notes.afterReply(world, storyId, message.turn_id);
  }

  /**
   * Take back the last thing that happened: events since the last reply if
   * there are any, otherwise the last exchange. Returns what the player had
   * written, so the screen can put it back in the box.
   *
   * What is taken off is remembered, so `redo` can put it back while nothing
   * else has happened to the story.
   *
   * With `since`, a line of the story, nothing comes off but what was written
   * after it: Undo on a dungeon's map gives the line the party went in with.
   */
  undo(world: WorldDb, storyId: number, since?: number): TakenBack {
    return this.undoWhile(world, storyId, () => false, since);
  }

  /**
   * Deletes a line and everything below it: Undo, again and again, until that
   * line is off the story. An exchange comes off whole, so a reply takes what
   * was written to get it along. Each Undo can be put back like any other.
   */
  cutFrom(world: WorldDb, storyId: number, messageId: number): TakenBack {
    const message = world.getMessage(messageId);
    if (!message || message.story_id !== storyId || newestLine(world, storyId) < messageId) throw new UserError("That line is not in this story any more.", 404);
    return this.undoWhile(world, storyId, () => newestLine(world, storyId) >= messageId);
  }

  /** One Undo, and more for as long as `more` says so. All of them or none. Answers with what the earliest of them hands back. */
  private undoWhile(world: WorldDb, storyId: number, more: () => boolean, since?: number): TakenBack {
    this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    return world.db.transaction(() => {
      let line = this.undoOnce(world, storyId, since);
      while (more()) line = this.undoOnce(world, storyId);
      return line;
    });
  }

  private undoOnce(world: WorldDb, storyId: number, since?: number): TakenBack {
    // Only Undos made one straight after another can be put back, newest first.
    const earlier = undoneStack(world, storyId);
    const fresh = earlier.at(-1)?.mark === standing(world, storyId);
    // The story moved on from what an earlier Undo took off. Where tellings are kept, that is one.
    if (!fresh && getTellings(this.app)) keepStaleStack(world, storyId, earlier);
    const stack = fresh ? earlier : [];
    const took = this.takeOff(world, storyId, since);
    keepStack(world, storyId, took.cast === null ? [] : [...stack, { kind: took.kind, id: took.id, cast: took.cast, line: took.line, mark: standing(world, storyId) }]);
    return { ...took.line, took: took.words };
  }

  /**
   * Takes the newest thing off a story. Things done since the last reply (a
   * roll, someone joining, a new scene) come off one at a time, newest first;
   * with none of those, the last exchange comes off whole. `cast` is null when
   * what came off began a new scene, which cannot be put back. Nothing comes
   * off that is not newer than the line `since`.
   */
  private takeOff(world: WorldDb, storyId: number, since = 0): { kind: Undone["kind"]; id: number; cast: CastBefore[] | null; line: { text: string; note: string }; words: string } {
    const only = (m: MessageRow): void => {
      if (m.id <= since) throw new UserError("There is nothing more to take back in here. What came before you went in is taken back on the story's page.", 409);
    };
    const latest = world.pendingEvents(storyId).at(-1);
    if (latest) {
      only(latest);
      const cast = this.castBefore(world, [latest]);
      this.revertEvent(world, latest);
      world.markMessageUndone(latest.id);
      return { kind: "event", id: latest.id, cast, line: { text: "", note: "" }, words: latest.text };
    }
    const turn = world.lastTurn(storyId);
    if (!turn || turn.kind === "opening") throw new UserError("There is nothing to undo. The opening of a story stays.");
    const all = world.turnMessages(turn.id);
    // What was done on a dungeon's map before this was said came one step at a time, and comes off so: it waits again
    // for the next reply, and the next Undo takes the newest of it.
    const spoke = all.findIndex((m) => m.role !== "event");
    const steps = all.slice(0, Math.max(0, spoke));
    const walked = steps.some((m) => m.kind === "dungeon") || (steps.length > 0 && inDungeon(world, storyId));
    const messages = walked ? all.slice(spoke) : all;
    if (messages[0]) only(messages[0]);
    if (walked) world.releaseEvents(steps.map((m) => m.id));
    const cast = this.castBefore(world, messages);
    for (const m of [...messages].reverse()) {
      if (m.role === "event") this.revertEvent(world, m);
    }
    world.markTurnUndone(turn.id);
    const text = messages.find((m) => m.role === "player")?.text ?? "";
    return { kind: "turn", id: turn.id, cast, line: { text, note: turn.note }, words: text || (messages.findLast((m) => m.role === "narrator")?.text ?? "") };
  }

  /** Puts one thing Undo took off back on the story, and sets the people it moved as they stood. False when it is no longer there. */
  private putOn(world: WorldDb, u: Undone): boolean {
    const back = u.kind === "turn" ? world.restoreTurn(u.id) : world.restoreMessage(u.id);
    if (!back) return false;
    // The steps on a dungeon's map that Undo let go of when it took this off belong to it again.
    if (u.kind === "turn") world.adoptPendingEvents(world.getTurn(u.id)!.story_id, u.id);
    // A line that ended a card ends it again, oldest first, as it did when it was written (rulebook/cards.ts).
    const lines = u.kind === "turn" ? world.turnMessages(u.id) : [world.getMessage(u.id)];
    for (const m of lines) if (m?.role === "event") endCards(world, m);
    for (const c of u.cast) {
      if (c.here) world.setCastMember(c.sceneId, c.personId, c.here.present, c.here.state);
      else world.removeCastMember(c.sceneId, c.personId);
    }
    return true;
  }

  /**
   * Swaps the story over to a telling that was left: everything played since
   * the place the two part comes off, and the turns that were waiting go back
   * on. What comes off is kept as a telling in its turn, so the same swap
   * leads back. Either all of it happens or none of it.
   */
  swapTelling(world: WorldDb, storyId: number, tellingId: number): void {
    this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    if (!getTellings(this.app)) throw new UserError("Keeping the telling you leave is switched off. Switch it on in Settings.", 409);
    const gone = "That telling can no longer be gone back to. Something else has happened in the story since.";
    const back = world.db.transaction(() => {
      const other = tellingsInReach(world, storyId).find((t) => t.id === tellingId);
      if (!other) throw new UserError(gone, 409);
      const stack = undoneStack(world, storyId);
      const fresh = stack.at(-1)?.mark === standing(world, storyId);
      // The telling left most recently is still the Put-it-back stack, which this swap
      // empties. When it is not the one being gone to, it goes on waiting as a kept one.
      if (!fresh && other.id !== 0) keepStaleStack(world, storyId, stack);
      // What is being left: anything Undo has already taken off this telling and could
      // still put back, and then everything since the place the two part.
      const leaving: Undone[] = fresh ? [...stack] : [];
      while (newestLine(world, storyId) > other.forkId) {
        if (leaving.length >= MOST_TURNS) {
          throw new UserError(`More than ${MOST_TURNS} turns have been played since the two tellings parted. That is more than can be kept, so the swap was not made.`, 409);
        }
        const took = this.takeOff(world, storyId);
        if (took.cast === null) throw new UserError("A new scene has begun since that telling was left, so it can no longer be gone back to.", 409);
        leaving.push({ kind: took.kind, id: took.id, cast: took.cast, line: took.line, mark: standing(world, storyId) });
      }
      const fork = world.getMessage(other.forkId);
      if (!fork || newestLine(world, storyId) !== other.forkId) throw new UserError(gone, 409);
      // Each telling was written from its own version of the line the two share.
      const leftVersion = fork.active_variant_id;
      if (other.forkVersion !== null && other.forkVersion !== leftVersion) {
        const variant = world.listVariants(fork.id).find((v) => v.id === other.forkVersion);
        if (!variant) throw new UserError(gone, 409);
        if (fork.turn_id !== null) this.revertAutoCast(world, fork.turn_id);
        world.activateVariant(fork.id, variant.id);
        if (fork.turn_id !== null) this.applyAutoCast(world, storyId, fork.turn_id, variant.text);
      }
      // The last thing Undo took off was the earliest in the story, so it goes back first.
      for (const u of [...other.undone].reverse()) {
        if (!this.putOn(world, u)) throw new UserError(gone, 409);
      }
      keepStack(world, storyId, []);
      keepLeft(world, storyId, { sceneId: other.sceneId, forkId: other.forkId, forkVersion: leftVersion, undone: leaving }, other.id);
      return { fork, turns: other.undone.filter((u) => u.kind === "turn").map((u) => u.id) };
    });
    // Each version keeps its own notes, and notes that were still waiting when a reply was undone were dropped. They are taken now.
    if (back.fork.turn_id !== null) this.notes.afterReply(world, storyId, back.fork.turn_id, { onlyIfMissing: true });
    for (const turnId of back.turns) this.notes.afterReply(world, storyId, turnId, { onlyIfMissing: true });
  }

  /**
   * How everyone these events moved stands in their scene now, before Undo
   * sets them back. Null when one of the events began a new scene: what Undo
   * removes for that is kept nowhere, so it cannot be put back.
   */
  private castBefore(world: WorldDb, messages: MessageRow[]): CastBefore[] | null {
    const out = new Map<string, CastBefore>();
    for (const m of messages) {
      if (m.role !== "event") continue;
      if (m.kind === "scene") {
        const data = parseJson<SceneEventData>(m.data);
        if (!data || data.prevSceneId !== null) return null;
      }
      const deed = m.kind === "dungeon" ? parseJson<DungeonDeed>(m.data) : null;
      const cast = m.kind === "cast" ? parseJson<CastEventData>(m.data)?.personId : undefined;
      const moved = deed?.do === "fight" ? deed.brings : deed?.do === "leave" ? (deed.takes ?? []) : cast === undefined ? [] : [cast];
      for (const personId of moved) {
        const key = `${m.scene_id}:${personId}`;
        if (out.has(key)) continue;
        const now = world.rawCastMember(m.scene_id, personId);
        out.set(key, { sceneId: m.scene_id, personId, here: now ? { present: now.present, state: now.state } : null });
      }
    }
    return [...out.values()];
  }

  /**
   * Put back what Undo last took off. It is the exact opposite of that Undo,
   * so it is only done while the story stands as that Undo left it. Returns
   * what Undo had handed to the line, so the screen can take it off again.
   */
  redo(world: WorldDb, storyId: number): { text: string; note: string } {
    this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    const top = world.db.transaction(() => {
      const stack = undoneStack(world, storyId);
      const top = stack.at(-1);
      if (!top || top.mark !== standing(world, storyId)) {
        throw new UserError("There is nothing to put back. Something else has happened in the story since Undo.", 409);
      }
      if (!this.putOn(world, top)) throw new UserError("There is nothing to put back. What Undo took off is no longer there.", 409);
      keepStack(world, storyId, stack.slice(0, -1));
      return top;
    });
    // Notes that were still waiting when the reply was undone were dropped. They are taken now.
    if (top.kind === "turn") this.notes.afterReply(world, storyId, top.id, { onlyIfMissing: true });
    return top.line;
  }

  updateScene(world: WorldDb, storyId: number, input: SceneInput): void {
    this.requireStory(world, storyId);
    // Only what was really changed is set by hand. The rest keeps following the story.
    changeScene(world, storyId, input);
  }

  // ---- the tracker ---------------------------------------------------------------------

  /** Write by hand one of the lines the tracker keeps about someone here, or about the scene. */
  setTrackLine(world: WorldDb, storyId: number, input: LineInput): void {
    this.requireStory(world, storyId);
    setLine(world, storyId, input);
  }

  /** Fix a fact or a line as it stands, so the tracker leaves it alone, or let it go again. */
  setTrackLock(world: WorldDb, storyId: number, input: LockInput): void {
    this.requireStory(world, storyId);
    setLock(world, storyId, input);
  }

  /** The scene view, with whether the tracker is reading what it missed right now. Null while the tracker is off. */
  private sceneNow(world: WorldDb, storyId: number): SceneNow | null {
    const now = this.notes.trackerOn() ? sceneNow(world, storyId) : null;
    return now ? { ...now, behind: this.notes.behind(world, storyId) } : null;
  }

  /** Have the tracker read the replies of this scene that it has not read. */
  readBehind(world: WorldDb, storyId: number): void {
    this.requireStory(world, storyId);
    this.notes.readLate(world, storyId);
  }

  /** Stop that reading. What was read stays. */
  stopReadingBehind(world: WorldDb, storyId: number): void {
    this.requireStory(world, storyId);
    this.notes.stopReadingLate(world, storyId);
  }

  /** The world view: where everyone was last seen, the places, the plots and the news. */
  worldNow(world: WorldDb, storyId: number): WorldNow {
    this.requireStory(world, storyId);
    const now = worldNow(world, storyId);
    if (!now) throw new UserError("That story has no scene.", 404);
    return now;
  }

  /**
   * How each person and place of this story came to be as they are: only what
   * this story's own replies showed. Empty while it is switched off.
   */
  trackHistory(world: WorldDb, storyId: number): TrackHistory {
    this.requireStory(world, storyId);
    const on = this.app.getTracker().history === true;
    return { on, ...(on ? trackHistory(world, storyId) : { people: [], places: [], scene: [] }) };
  }

  trackerFields(world: WorldDb): OwnField[] {
    return ownFields(world);
  }

  setTrackerFields(world: WorldDb, input: unknown): OwnField[] {
    return setOwnFields(world, input);
  }

  /** Bring someone into the scene, send them away, or change the line about how they are. */
  setCast(world: WorldDb, storyId: number, input: CastMember): void {
    const story = this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    const person = world.getPerson(input.personId);
    if (!person) throw new UserError("That person isn't in this world.", 404);
    if (person.id === story.player_id && !input.present) {
      throw new UserError("Your own character can't leave the scene. End the scene instead.");
    }
    const scene = world.currentScene(storyId)!;
    // Whether they were here is asked of the scene as it stands. What is put back on undo is the scene's own record.
    const wasPresent = world.getCastMember(scene.id, person.id)?.present ?? false;
    const before = world.rawCastMember(scene.id, person.id);
    world.db.transaction(() => {
      world.setCastMember(scene.id, person.id, input.present, input.state);
      if (wasPresent === input.present) return;
      const data: CastEventData = {
        personId: person.id,
        present: input.present,
        before: before ? { present: before.present, state: before.state } : null,
        auto: false,
      };
      world.addMessage({
        storyId,
        sceneId: scene.id,
        turnId: null,
        role: "event",
        kind: "cast",
        text: input.present ? `${person.name} joins the scene.` : `${person.name} leaves the scene.`,
        data,
      });
    });
  }

  // ---- phases ---------------------------------------------------------------------

  /** Write a person's phases by hand, or replace the ones they have. */
  setPhases(world: WorldDb, personId: number, phases: readonly PhaseCard[]): void {
    world.db.transaction(() => setArc(world, personId, phases, { byHand: true }));
  }

  removePhases(world: WorldDb, personId: number): void {
    if (!removeArc(world.rules.open, personId)) throw new UserError("That person has no phases.", 404);
  }

  /** Move someone on to their next phase by hand. It takes hold when the scene of this story ends. */
  moveOn(world: WorldDb, storyId: number, arcId: number): void {
    this.requireStory(world, storyId);
    const scene = world.currentScene(storyId)!;
    const moved = movePhase(world, world.rules.open, arcId, {
      reason: "Moved on by hand.",
      quote: "",
      origin: "player",
      sceneId: scene.id,
      at: scene.storyTime,
    });
    if (!moved) throw new UserError("They are already in their last phase, or a move is already waiting for the scene to end.", 409);
  }

  /** Take back the move that is waiting for the scene to end. */
  stayPut(world: WorldDb, arcId: number): void {
    if (!takeBackMove(world, world.rules.open, arcId)) throw new UserError("No move is waiting for them.", 404);
  }

  // ---- what people hide ------------------------------------------------------------

  /** Write by hand what a person hides and what they say instead, or replace it. */
  setCovers(world: WorldDb, personId: number, covers: readonly CoverInput[], skill: unknown): void {
    world.db.transaction(() => setCovers(world, personId, covers, skill, { byHand: true }));
  }

  removeCover(world: WorldDb, coverId: number): void {
    if (!removeCover(world.rules.open, coverId)) throw new UserError("That isn't on record.", 404);
  }

  /** Say by hand that the truth has come out. From then on they stop giving their answer. */
  truthOut(world: WorldDb, storyId: number, coverId: number, reason: string): void {
    this.requireStory(world, storyId);
    const scene = world.currentScene(storyId)!;
    const done = coverOut(world.rules.open, coverId, { quote: "", reason: reason.trim() || "Marked by hand.", at: scene.storyTime, origin: "player" });
    if (!done) throw new UserError("That isn't on record, or its truth is already out.", 409);
    this.notes.broughtOut(world, storyId, coverId);
  }

  /** Take back "the truth is out", if it was said by hand. */
  truthBackIn(world: WorldDb, coverId: number): void {
    if (!coverBackIn(world.rules.open, coverId)) {
      throw new UserError("That was not marked by hand. If the story showed it, undo the reply that did.", 409);
    }
  }

  /** End the scene and open the next one. */
  endScene(world: WorldDb, storyId: number, input: { scene: SceneInput; castIds: number[] }): void {
    const story = this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    const current = world.currentScene(storyId)!;
    world.db.transaction(() => {
      world.setSceneStatus(current.id, "ended");
      const next = world.createScene(storyId, input.scene);
      const ids = [story.player_id, ...input.castIds.filter((id) => id !== story.player_id && world.getPerson(id))];
      const carried = new Map(world.listCast(current.id).map((c) => [c.personId, c.state]));
      for (const id of ids) world.setCastMember(next.id, id, true, carried.get(id) ?? "");
      const data: SceneEventData = { sceneId: next.id, prevSceneId: current.id, presentAtStart: ids, start: startOf(next) };
      world.addMessage({ storyId, sceneId: next.id, turnId: null, role: "event", kind: "scene", data });
      // How people look goes with them into the next scene, and so do the fields of the world's own.
      carryOver(world, storyId, current, next, ids);
    });
    // The wider world moves when a scene ends: every plot catches up with the
    // story's clock, and a big change that would reach this story becomes a question.
    if (linked(world)) {
      advancePlots(world, world.currentScene(storyId)?.storyTime ?? "");
      raiseAsks(world, storyId);
    }
    this.notes.afterSceneEnd(world, storyId, current.id);
    this.sceneEnded?.(world, storyId);
  }

  /** "Not yet": the scene goes on, and its end is not offered again until another day has come. */
  stayInScene(world: WorldDb, storyId: number): void {
    this.requireStory(world, storyId);
    const scene = world.currentScene(storyId)!;
    world.setMeta(stayKey(storyId), JSON.stringify({ sceneId: scene.id, at: scene.storyTime }));
  }

  /** Called when a scene of any story has ended. The second story listens here, to keep pace. */
  sceneEnded: ((world: WorldDb, storyId: number) => void) | null = null;

  // ---- the world beyond the scene ------------------------------------------------------

  /** The dated list of what has happened and the plots, as a screen may see them. */
  moves(world: WorldDb): WorldMoves {
    return { happenings: listHappenings(world, world.rules.open), plots: listPlots(world), second: this.second.status(world) };
  }

  addHappening(world: WorldDb, input: Record<string, unknown>): number {
    return addByHand(world, input);
  }

  changeHappening(world: WorldDb, id: number, input: Record<string, unknown>): void {
    changeByHand(world, id, input);
  }

  removeHappening(world: WorldDb, id: number): void {
    removeHappening(world, id);
  }

  addPlot(world: WorldDb, input: Record<string, unknown>): number {
    return addPlot(world, input);
  }

  changePlot(world: WorldDb, id: number, input: Record<string, unknown>): void {
    changePlot(world, id, input);
  }

  removePlot(world: WorldDb, id: number): void {
    removePlot(world, id);
  }

  /** The big changes that wait for an answer in this story, those answered, and what else has moved. */
  changes(world: WorldDb, storyId: number): ChangesView {
    this.requireStory(world, storyId);
    return changesView(world, storyId);
  }

  /** Who here could know what of the player's character, and what has got about. */
  word(world: WorldDb, storyId: number): WordView {
    this.requireStory(world, storyId);
    return wordView(world, storyId, getWord(this.app));
  }

  /** Let something the player's character did get about, or keep it to those who were there. */
  setWordSeen(world: WorldDb, storyId: number, happeningId: number, seen: unknown): void {
    this.requireStory(world, storyId);
    setSeen(world, storyId, happeningId, seen);
  }

  /** Who would be where at the hour the story has come to. */
  hour(world: WorldDb, storyId: number): HourView {
    this.requireStory(world, storyId);
    return hourView(world, storyId, getDays(this.app));
  }

  answerChange(world: WorldDb, storyId: number, askId: number, choice: unknown, text: unknown): void {
    this.requireStory(world, storyId);
    answerChange(world, storyId, askId, choice, text);
    // A plot whose step was let through may have more that is already due.
    advancePlots(world, world.currentScene(storyId)?.storyTime ?? "");
    raiseAsks(world, storyId);
    this.tell(world, storyId, { type: "notes" });
  }

  /** Take the latest reply's notes again, and write any scene account that is missing. */
  retryNotes(world: WorldDb, storyId: number): void {
    this.requireStory(world, storyId);
    this.notes.retry(world, storyId, this.lastNarrator(world, storyId)?.turn_id ?? null);
  }

  // ---- what is going round ---------------------------------------------------------

  /** Write a rumour by hand: what is said, what is really so, and who has heard it. */
  addRumour(world: WorldDb, input: RumourInput): number {
    return addRumour(world, input, { byHand: true });
  }

  changeRumour(world: WorldDb, rumourId: number, input: RumourInput): void {
    if (!updateRumour(world, rumourId, input)) throw new UserError("That isn't on record.", 404);
  }

  removeRumour(world: WorldDb, rumourId: number): void {
    if (!removeRumour(world.rules.open, rumourId)) throw new UserError("That isn't on record.", 404);
  }

  /** One throw of a twenty-sided die, for a read of someone. Tests put a loaded one in. */
  insightDie: () => number = () => randomInt(1, 21);

  /** Everything the player's character has been told in this story, with the read made of each. */
  heard(world: WorldDb, storyId: number): HeardLine[] {
    this.requireStory(world, storyId);
    return heardBy(world, storyId);
  }

  /**
   * Read the one who said something: do they believe it, or are they keeping
   * something back? The app rolls, and only the read is ever shown or kept.
   */
  insight(world: WorldDb, storyId: number, factId: number): InsightRead {
    this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    return readPerson(world, storyId, factId, this.insightDie());
  }

  // ---- quests: what is owed, promised and aimed for ---------------------------------

  /** Every quest of a story, open and closed. */
  quests(world: WorldDb, storyId: number): Quest[] {
    this.requireStory(world, storyId);
    return listQuests(world, storyId);
  }

  /** Write a quest down by hand. */
  addQuest(world: WorldDb, storyId: number, input: { kind: unknown; text: unknown }): void {
    this.requireStory(world, storyId);
    addQuest(world, storyId, input);
  }

  changeQuest(world: WorldDb, storyId: number, questId: number, input: { kind?: unknown; text?: unknown }): void {
    this.requireStory(world, storyId);
    changeQuest(world, storyId, questId, input);
  }

  /** Close a quest by hand, as done or as fallen through. */
  closeQuest(world: WorldDb, storyId: number, questId: number, input: { how: unknown; note: unknown }): void {
    this.requireStory(world, storyId);
    closeQuest(world, storyId, questId, input);
  }

  reopenQuest(world: WorldDb, storyId: number, questId: number): void {
    this.requireStory(world, storyId);
    reopenQuest(world, storyId, questId);
  }

  /** Take a quest off the list. Its notes stay in memory. */
  dropQuest(world: WorldDb, storyId: number, questId: number): void {
    this.requireStory(world, storyId);
    dropQuest(world, storyId, questId);
  }

  /**
   * The answer to "the story shows this finished": yes closes the quest with
   * the line that showed it, no leaves it open.
   */
  answerQuest(world: WorldDb, storyId: number, offerId: number, yes: boolean): void {
    this.requireStory(world, storyId);
    answerOffer(world, storyId, offerId, yes);
  }

  // ---- the two heads ---------------------------------------------------------------

  material(world: WorldDb): MaterialView {
    return { knives: listBlades(world.rules.open), cards: listCards(world.rules.open) };
  }

  addBlade(world: WorldDb, input: { personId: unknown; text: unknown }): void {
    addBlade(world, input);
  }

  changeBlade(world: WorldDb, id: number, input: { text: unknown }): void {
    if (!updateBlade(world, id, input)) throw new UserError("That isn't on record.", 404);
  }

  removeBlade(world: WorldDb, id: number): void {
    if (!removeBlade(world.rules.open, id)) throw new UserError("That isn't on record.", 404);
  }

  addCard(world: WorldDb, input: { luck: unknown; text: unknown }): void {
    addCard(world, input);
  }

  changeCard(world: WorldDb, id: number, input: { luck: unknown; text: unknown }): void {
    if (!updateCard(world, id, input)) throw new UserError("That isn't on record.", 404);
  }

  removeCard(world: WorldDb, id: number): void {
    if (!removeCard(world.rules.open, id)) throw new UserError("That isn't on record.", 404);
  }

  /** Set one of a reply's scores by hand, or with null give it back to its reader. */
  fixScore(world: WorldDb, storyId: number, turnId: number, of: ScoreOf, score: number | null): void {
    this.requireStory(world, storyId);
    fixScore(world, storyId, turnId, of, score);
  }

  /** Good, Stale or Too much, or null to take it back. */
  judgeHead(world: WorldDb, storyId: number, eventId: number, verdict: string | null): void {
    this.requireStory(world, storyId);
    setVerdict(world, storyId, eventId, verdict as HeadVerdict | null);
  }

  /** Takes one of Evil's two offers and answers with what it costs, or with null walks away from both. */
  answerBargain(world: WorldDb, storyId: number, id: number, which: 0 | 1 | null): { price: string } | null {
    this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    return world.db.transaction(() =>
      answerBargain(world, storyId, id, which, () => {
        const playerId = world.getStory(storyId)!.player_id;
        const { standing, max } = standingIn(world, storyId, playerId);
        // Healed meanwhile, or beyond healing: then there is no line to write.
        if (standing.state === "dead" || standing.hp >= max) return null;
        changeHitPoints(world, storyId, { personId: playerId, action: "heal", amount: max - standing.hp }, { writing: false });
        return world.pendingEvents(storyId).at(-1)?.id ?? null;
      }),
    );
  }

  answerEarned(world: WorldDb, storyId: number, earnedId: number, yes: boolean): void {
    this.requireStory(world, storyId);
    answerEarned(world, storyId, earnedId, yes);
  }

  rollDice(world: WorldDb, storyId: number, input: { label: string; sides: number; bonus: number }): DiceRoll {
    this.requireStory(world, storyId);
    this.requireIdle(world, storyId);
    const sides = Math.trunc(input.sides);
    const bonus = Math.trunc(input.bonus);
    if (!(sides >= 2 && sides <= 1000)) throw new UserError("A die needs between 2 and 1000 sides.");
    if (!(Math.abs(bonus) <= 1000)) throw new UserError("That bonus is too large.");
    // The app rolls, never the AI and never the browser.
    const rolled = randomInt(1, sides + 1);
    const roll: DiceRoll = { label: input.label.trim().slice(0, 120), sides, rolled, bonus, total: rolled + bonus };
    const scene = world.currentScene(storyId)!;
    world.addMessage({
      storyId,
      sceneId: scene.id,
      turnId: null,
      role: "event",
      kind: "dice",
      text: diceLine(roll),
      data: roll,
    });
    return roll;
  }
}
