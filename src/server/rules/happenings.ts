// What has happened in the world, and what of it reaches a story.
//
// The owner's rule for a world that moves is one question: would this reach
// the player's character? A man dies across the sea, the character never met
// him, and the story never mentions it and the app spends nothing on it. So
// the world's side of things is kept as a dated list of happenings, and a
// gate decides, for one story at one moment, which of them have arrived.
// No AI is asked. The same list and the same moment always give the same
// answer, so the gate can be tested exactly.
//
// A happening comes from one of three places, and each is already on record
// before it counts:
//
//   - a plot's next step came due (plots.ts),
//   - a story showed it, and the note-taker quoted the line (notes.ts),
//   - someone wrote it on the world's page by hand.
//
// The gate, in order. The first line that fits decides:
//
//   own       it happened in this very story: memory has it already.
//   held      it is a big change nobody has said yes to.
//   early     it happened later than this story's clock stands. A story set
//             in May is not told about June.
//   there     the player's character was there. The same person can be
//             played in two stories, and what they did or saw in one is
//             never news to them in the other: memory has it, because they
//             know it. From the time they came to know it, and no earlier.
//   witness   only those who were there know. It can reach this story
//             through one of them and no other way; memory does that
//             carrying (recall.ts), never the news.
//   here      it happened where this scene is. It is in plain sight.
//   near      the same part of the world. It is the talk of the place
//             within hours.
//   tie       it is about someone the player's character knows, or someone
//             with them knows. Word is sent, and takes days. Distance is
//             about connection as well as miles.
//   wide      news for the whole world. It takes about a week.
//   far       none of these. It never arrives, unless the story goes there:
//             then it is "here" or "near", and was true all along.
//
// What has arrived is handed to the narrator as one block. A line that has
// not reached the player's character yet says how it arrives, and is told
// "as someone who was not there would tell it": what, where and when, and
// nothing else. Afterwards the note-taker says whether the reply told it, with
// a quote, and until it has the line is offered again.
//
// A big change (a death, a war, a destroyed place) never simply arrives. It
// waits. When a scene of a story it would reach ends, it becomes a question
// with four answers: let it happen, change it, not now, never.

import { addDays, addHours, formatStoryTime, hasCome, isLater, isStoryDate } from "../../shared/time.ts";
import type { Fact, Place } from "../../shared/types.ts";
import { REACH, type ChangeAsk, type ChangeChoice, type ChangesView, type Happening, type HappeningFrom, type HappeningInput, type HappeningSeen, type HappeningSize, type HappeningState, type MovedLine } from "../../shared/world.ts";
import type { Entry, Ledger } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { flatten, words } from "../memory/words.ts";

export const HAPPENING = "happening";
const GIVEN = "news_given";
const TOLD = "news_told";
const ASK = "change_ask";

/** How many new lines from elsewhere the narrator is handed for one reply. */
export const NEWS_NEW = 2;
/** How many new lines about the place the scene is in, on top of those. */
export const NEWS_HERE = 3;
/** How many lines the player's character already knows are handed over, to be kept to. */
export const NEWS_KNOWN = 6;
/** How many replies a line is pushed in before it waits for the talk to come to it. */
export const NEWS_OFFERS = 6;
/** After "Not now", how many scenes end before the question comes back. */
export const NOT_NOW_SCENES = 2;

export interface HappeningBody {
  what: string;
  who: string;
  whoIds: number[];
  where: string;
  /** The part of the world it was in, kept in case the place is not on the list. */
  area: string;
  when: string;
  size: HappeningSize;
  seen: HappeningSeen;
  wide: boolean;
  state: HappeningState;
  from: HappeningFrom;
  cause: string;
  /** For something only some people saw: who they were. */
  witnessIds: number[];
  plotId?: number;
  step?: number;
  /** The note that carries it in its own story, and the message that note was read from. */
  factId?: number;
  messageId?: number;
  /** After "Not now": the story that said so, and the scene of it after which the question comes back. */
  again?: { storyId: number; afterSeq: number };
}

interface AskBody {
  what: string;
  who: string;
  where: string;
  when: string;
  cause: string;
  touches: string[];
  hears: string;
  canChange: boolean;
  answer: ChangeChoice | "";
  changedTo: string;
}

function clean(v: unknown, max = 400): string {
  return typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function sentence(text: string): string {
  const t = text.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/** Whether the stories of this world affect each other. Off only in a copy made to compare with and without. */
export function linked(world: WorldDb): boolean {
  return world.getMeta("stories_linked") !== "no";
}

// ---- places ------------------------------------------------------------------------

/** Whether two texts name the same place: "The Gull Inn" and "The Gull Inn, back room" do. */
export function samePlace(a: string, b: string): boolean {
  const x = flatten(a);
  const y = flatten(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

/** Whether a text names this place, by the name it has or one it had. */
export const isPlace = (place: { name: string; formerly?: readonly string[] }, text: string): boolean => [place.name, ...(place.formerly ?? [])].some((n) => samePlace(n, text));

/** A place's name as it is now, for a text that gives the one it had. */
function nameNow(places: readonly Place[], text: string): string {
  const t = flatten(text);
  return places.find((p) => p.formerly.some((n) => flatten(n) === t))?.name ?? text;
}

/** Whether two texts name the same place, one of them perhaps from before it was given another name. */
export const sameSpot = (places: readonly Place[], a: string, b: string): boolean => samePlace(nameNow(places, a), nameNow(places, b));

/** The listed place a text names, if any. The longest name that fits wins. */
export function findPlace(places: readonly Place[], text: string): Place | undefined {
  const t = flatten(text);
  if (!t) return undefined;
  const exact = places.find((p) => flatten(p.name) === t) ?? places.find((p) => p.formerly.some((n) => flatten(n) === t));
  if (exact) return exact;
  return [...places]
    .filter((p) => isPlace(p, text))
    .sort((a, b) => b.name.length - a.name.length)[0];
}

/** The neighbourhood of somewhere a text names, flattened. `area` is the part of the world that was written down with it, for somewhere on no list. */
export function partAt(places: readonly Place[], text: string, area = ""): string {
  const place = findPlace(places, text);
  if (place) return flatten(place.part);
  // That part may since have been put inside a city, and then it is the city that counts.
  return flatten(places.find((p) => flatten(p.area) === flatten(area))?.part ?? area);
}

/**
 * The part of the world a story is in now: its scene's, or that of the last
 * listed place it was in. A scene wanders, and most streets are on no list,
 * so the places it came through count before the scene before it does.
 */
export function storyArea(world: WorldDb, storyId: number, places: readonly Place[]): string {
  const scenes = world.listScenes(storyId);
  for (let i = scenes.length - 1; i >= 0; i--) {
    const scene = scenes[i]!;
    const row = world.rawScene(scene.id);
    for (const name of [scene.place, ...(row ? world.track.placesOf(storyId, scene.id, row) : [])]) {
      const place = findPlace(places, name);
      if (place) return flatten(place.part);
    }
  }
  return partAt(places, "");
}

// ---- the list ----------------------------------------------------------------------

function toHappening(world: WorldDb, e: Entry<HappeningBody>): Happening {
  const b = e.body;
  return {
    id: e.id,
    what: b.what,
    who: b.who,
    where: b.where,
    when: b.when,
    size: b.size,
    seen: b.seen,
    wide: b.wide,
    state: b.state,
    from: b.from,
    cause: b.cause,
    storyId: e.storyId,
    storyTitle: e.storyId === null ? "" : (world.getStory(e.storyId)?.title ?? ""),
    plotId: b.plotId ?? null,
  };
}

/** The world's dated list, newest first, as the given door may show it. */
export function listHappenings(world: WorldDb, ledger: Ledger): Happening[] {
  return ledger
    .list<HappeningBody>(HAPPENING)
    .map((e) => toHappening(world, e))
    .sort((a, b) => (a.when === b.when ? b.id - a.id : a.when < b.when ? 1 : -1));
}

export interface NewHappening {
  what: string;
  who: string;
  whoIds?: number[];
  where: string;
  when: string;
  size: HappeningSize;
  seen: HappeningSeen;
  wide?: boolean;
  cause: string;
  from: HappeningFrom;
  state?: HappeningState;
  witnessIds?: number[];
  sealed?: boolean;
  storyId?: number | null;
  runId?: number | null;
  plotId?: number;
  step?: number;
  factId?: number;
  messageId?: number;
}

/** The ids of the people a text names, by their whole names. */
export function peopleNamed(world: WorldDb, text: string): number[] {
  const t = flatten(text);
  return world
    .listPeople()
    .filter((p) => p.name.trim() && t.includes(flatten(p.name)))
    .map((p) => p.id);
}

/** Write one line of the dated list. The caller has checked it. */
export function addHappening(world: WorldDb, h: NewHappening): number {
  const places = world.listPlaces();
  const place = findPlace(places, h.where);
  const body: HappeningBody = {
    what: sentence(clean(h.what)),
    who: clean(h.who, 200),
    whoIds: [...new Set(h.whoIds ?? peopleNamed(world, `${h.who} ${h.what}`))],
    where: clean(h.where, 200),
    area: place ? flatten(place.part) : h.storyId != null ? storyArea(world, h.storyId, places) : "",
    when: clean(h.when, 40),
    size: h.size,
    seen: h.seen,
    wide: h.wide === true,
    state: h.state ?? "true",
    from: h.from,
    cause: clean(h.cause),
    witnessIds: [...new Set(h.witnessIds ?? [])],
  };
  if (h.plotId !== undefined) body.plotId = h.plotId;
  if (h.step !== undefined) body.step = h.step;
  if (h.factId !== undefined) body.factId = h.factId;
  if (h.messageId !== undefined) body.messageId = h.messageId;
  const ledger = h.sealed ? world.rules.all : world.rules.open;
  return ledger.add({ kind: HAPPENING, storyId: h.storyId ?? null, runId: h.runId ?? null, sealed: h.sealed === true, body });
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** What someone typed, checked. World news has to say who, where and what changed, or it is "trouble in the north". */
export function readHappeningInput(raw: Record<string, unknown>): HappeningInput {
  const input: HappeningInput = {
    what: clean(raw.what),
    who: clean(raw.who, 200),
    where: clean(raw.where, 200),
    when: clean(raw.when, 40),
    size: oneOf(raw.size, ["small", "big"] as const, "small"),
    seen: oneOf(raw.seen, ["open", "witnessed"] as const, "open"),
    wide: raw.wide === true,
    cause: clean(raw.cause),
  };
  if (!input.what) throw new UserError("Say what changed.");
  if (!input.who) throw new UserError("Say who it happened to, or who did it.");
  if (!input.where) throw new UserError("Say where it happened.");
  if (!isStoryDate(input.when)) throw new UserError("Give the day it happened as a date, so the app knows which stories it is too early for.");
  if (input.size === "big" && !input.cause) throw new UserError("A big change needs its cause written down.");
  return input;
}

/** Add a line by hand. What you write yourself does not ask you again: it is simply so. */
export function addByHand(world: WorldDb, raw: Record<string, unknown>): number {
  return addHappening(world, { ...readHappeningInput(raw), from: "hand" });
}

export function changeByHand(world: WorldDb, id: number, raw: Record<string, unknown>): void {
  const ledger = world.rules.open;
  const entry = ledger.get<HappeningBody>(id, HAPPENING);
  if (!entry) throw new UserError("That is no longer on the list.", 404);
  const input = readHappeningInput(raw);
  const place = findPlace(world.listPlaces(), input.where);
  ledger.setBody(id, {
    ...entry.body,
    ...input,
    what: sentence(input.what),
    whoIds: peopleNamed(world, `${input.who} ${input.what}`),
    area: place ? flatten(place.part) : entry.body.area,
  } satisfies HappeningBody);
}

export function removeHappening(world: WorldDb, id: number): void {
  if (!world.rules.open.get(id, HAPPENING)) throw new UserError("That is no longer on the list.", 404);
  world.rules.open.remove(id);
}

// ---- the gate ----------------------------------------------------------------------

/** One story at one moment, as the gate needs it. */
export interface Moment {
  storyId: number;
  /** True for a story the app plays: there is nobody in it to ask. */
  sealed: boolean;
  place: string;
  area: string;
  clock: string;
  presentIds: number[];
  /** Everyone who has appeared in this story. */
  castIds: ReadonlySet<number>;
  /** Everyone the player's character knows, or someone with them knows. */
  ties: ReadonlySet<number>;
  /** Whether the player's character was there for something in another story, and knew of it by the hour this one has come to. */
  wasThere(h: Entry<HappeningBody>): boolean;
  playerName: string;
}

export function momentOf(world: WorldDb, storyId: number, facts: readonly Fact[], places: readonly Place[] = world.listPlaces()): Moment | null {
  const story = world.getStory(storyId);
  const scene = world.currentScene(storyId);
  if (!story || !scene) return null;
  const presentIds = world
    .listCast(scene.id)
    .filter((c) => c.present)
    .map((c) => c.personId);
  const castIds = new Set([...world.storyCastIds(storyId), story.player_id]);
  const close = new Set([...presentIds, story.player_id]);
  const ties = new Set(castIds);
  const notes = new Map<number, Fact>();
  for (const f of facts) {
    notes.set(f.id, f);
    if (!f.live || f.removed || f.ended) continue;
    if (f.knowerIds.some((id) => close.has(id))) for (const id of f.aboutIds) ties.add(id);
  }
  return {
    storyId,
    sealed: story.sealed === 1,
    place: scene.place,
    area: storyArea(world, storyId, places),
    clock: scene.storyTime,
    presentIds,
    castIds,
    ties,
    wasThere: (h) => {
      if (!h.body.witnessIds.includes(story.player_id)) return false;
      const note = h.body.factId === undefined ? undefined : notes.get(h.body.factId);
      // Someone may have corrected the note since, to say that they did not know.
      if (note && !note.knowerIds.includes(story.player_id)) return false;
      return !isLater(knownFrom(world, h, note), scene.storyTime);
    },
    playerName: world.getPerson(story.player_id)?.name ?? "the player's character",
  };
}

export type Ring = "own" | "early" | "there" | "witness" | "unseen" | "here" | "near" | "tie" | "wide" | "far";

const DELAY_HOURS: Record<"here" | "near" | "tie" | "wide", number> = {
  here: 0,
  near: REACH.nearHours,
  tie: REACH.tieDays * 24,
  wide: REACH.wideDays * 24,
};

/** The clock of the scene that showed a happening, as it stood with that reply. Empty when no reply did. */
function shownAt(world: WorldDb, h: Entry<HappeningBody>): string {
  const shown = h.body.messageId === undefined ? undefined : world.getMessage(h.body.messageId);
  const row = shown ? world.rawScene(shown.scene_id) : undefined;
  return shown && row ? world.track.clockAt(shown.story_id, shown.scene_id, row, shown.id) : "";
}

/**
 * The story time from which those who were there know of a happening. What is
 * found out on the 9th can have begun on the 3rd, and on the 5th they knew
 * nothing of it: so it is the day on the list, or the clock of the scene that
 * showed it if that is later. The note begins with the day on the list. When
 * it has another, someone has put it right by hand, and they are believed.
 */
function knownFrom(world: WorldDb, h: Entry<HappeningBody>, note: Pick<Fact, "since"> | undefined): string {
  const day = h.body.when;
  if (note && isStoryDate(note.since) && note.since.trim() !== day.trim()) return note.since;
  const shown = shownAt(world, h);
  return isLater(shown, day) ? shown : day;
}

/** Which ring a happening is in for a story, whatever its state. */
export function ringOf(h: Entry<HappeningBody>, m: Moment, places: readonly Place[]): Ring {
  const ring = wayTo(h, m, places);
  // What they did in a story set later is still ahead of them in this one.
  return ring !== "own" && ring !== "early" && m.wasThere(h) ? "there" : ring;
}

/** How it would come to someone who was not there: the ring by time, place and people alone. */
function wayTo(h: Entry<HappeningBody>, m: Moment, places: readonly Place[]): Ring {
  const b = h.body;
  if (h.storyId === m.storyId) return "own";
  if (isLater(b.when, m.clock)) return "early";
  if (b.seen === "witnessed") return b.witnessIds.some((id) => m.castIds.has(id)) ? "witness" : "unseen";
  if (sameSpot(places, b.where, m.place)) return "here";
  if (partAt(places, b.where, b.area) === m.area) return "near";
  if (b.whoIds.some((id) => m.ties.has(id))) return "tie";
  if (b.wide) return "wide";
  return "far";
}

function arrives(ring: Ring): ring is "here" | "near" | "tie" | "wide" {
  return ring === "here" || ring === "near" || ring === "tie" || ring === "wide";
}

/** Whether a happening counts for a story at all: true, or already shown by another story where nobody can be asked. */
function counts(h: Entry<HappeningBody>, m: Moment): boolean {
  if (h.body.state === "true") return true;
  return m.sealed && h.body.from === "story" && h.body.state === "waiting";
}

export interface Reach {
  ring: Ring;
  /** Whether it has arrived as news. */
  reaches: boolean;
  /** Story time it arrives, when it does. */
  from: string;
}

export function reachOf(h: Entry<HappeningBody>, m: Moment, places: readonly Place[]): Reach {
  const ring = ringOf(h, m, places);
  if (!arrives(ring) || !counts(h, m)) return { ring, reaches: false, from: "" };
  const from = addHours(h.body.when, DELAY_HOURS[ring]) || h.body.when;
  return { ring, reaches: hasCome(from, m.clock), from };
}

// ---- what waits with a big change ---------------------------------------------------

/** What of a note the gate looks at. */
export type HeldNote = Pick<Fact, "id" | "source" | "text" | "about" | "aboutIds" | "since">;

/** What is kept back from one story along with the big changes it has not let through. */
export interface Held {
  /** Messages of other stories whose notes stay out. */
  messages: ReadonlySet<number>;
  /** Readings of those replies. Whatever else they wrote down stays out too. */
  runs: ReadonlySet<number>;
  /** Small lines of the dated list that stay out, each with the big change it waits with. */
  lines: ReadonlyMap<number, number>;
  /** Whether a note stays out. */
  note(f: HeldNote): boolean;
}

/**
 * A story that shows a fire goes on to show the smoke, the crowd and who lost
 * what. Each of those is written down as a small thing of its own, and each
 * of them tells of the fire. So a big change that another story has not let
 * through keeps back with it, for that story:
 *
 *   - everything its own story wrote down in the same scene, from the reply
 *     that showed it onwards;
 *   - and from that story's later scenes, whatever is about the same people,
 *     is at the same place, or plainly tells it.
 *
 * All of it comes through together once the change is let through, and stays
 * out with it after "Never". Without this the change would walk in through
 * the news or through memory while its question was still open. No AI is asked.
 */
export function heldBack(world: WorldDb, storyId: number): Held {
  const sealed = world.getStory(storyId)?.sealed === 1;
  const list = world.rules.all.list<HappeningBody>(HAPPENING);
  const waiting = list.filter((h) => {
    const b = h.body;
    if (b.from !== "story" || h.storyId === null || h.storyId === storyId || b.messageId === undefined || b.state === "true") return false;
    // In a story the app plays there is nobody to ask: what waits counts there.
    return !(sealed && b.state === "waiting");
  });
  const messages = new Set<number>();
  const runs = new Set<number>();
  const lines = new Map<number, number>();
  if (waiting.length === 0) return { messages, runs, lines, note: () => false };

  /** By big change: the messages of the rest of its scene. */
  const scene = new Map<number, Set<number>>();
  for (const big of waiting) {
    const own = new Set<number>([big.body.messageId!]);
    scene.set(big.id, own);
    const shown = world.getMessage(big.body.messageId!);
    if (shown && shown.turn_id !== null) {
      for (const t of world.listTurns(big.storyId!)) {
        if (t.scene_id !== shown.scene_id || t.id < shown.turn_id) continue;
        for (const m of world.turnMessages(t.id)) own.add(m.id);
        for (const r of world.memory.runsOfTurn(t.id)) runs.add(r);
      }
    }
    for (const id of own) messages.add(id);
  }
  const who = new Map(waiting.map((big) => [big.id, new Set(big.body.whoIds)]));
  const tells = (big: Entry<HappeningBody>, x: { text: string; places: readonly string[]; whoIds: readonly number[] }): boolean =>
    x.whoIds.some((id) => who.get(big.id)!.has(id)) || x.places.some((name) => samePlace(name, big.body.where)) || toldByWords(big.body, x.text);

  for (const h of list) {
    const b = h.body;
    if (b.from !== "story" || b.state !== "true" || b.messageId === undefined) continue;
    const big = waiting.find(
      (w) => w.storyId === h.storyId && w.id !== h.id && (scene.get(w.id)!.has(b.messageId!) || (b.messageId! > w.body.messageId! && tells(w, { text: b.what, places: [b.where], whoIds: b.whoIds }))),
    );
    if (big) lines.set(h.id, big.id);
  }
  const note = (f: HeldNote): boolean => {
    const from = f.source;
    if (from === null || from.messageId == null) return false;
    if (messages.has(from.messageId)) return true;
    return waiting.some((w) => w.storyId === from.storyId && from.messageId! > w.body.messageId! && tells(w, { text: f.text, places: f.about, whoIds: f.aboutIds }));
  };
  return { messages, runs, lines, note };
}

/**
 * The notes that may be recalled in a story. Its own and the world's always.
 * Another story's only while the stories are linked, never one that is kept
 * back with a big change nobody has let through, and never one of something
 * that happens, or comes to light, later than this story's clock stands. The
 * dated list knows the day even when the note gives it in words ("just after
 * breakfast"), and someone played in both stories is always there to carry
 * the note across.
 */
export function factsReaching<T extends HeldNote>(world: WorldDb, storyId: number, all: readonly T[]): T[] {
  if (!linked(world)) return all.filter((f) => f.source === null || f.source.storyId === storyId);
  const held = heldBack(world, storyId);
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const notes = new Map(all.map((f) => [f.id, f]));
  const ahead = new Set<number>();
  for (const h of world.rules.all.list<HappeningBody>(HAPPENING)) {
    const note = h.storyId === storyId || h.body.factId === undefined ? undefined : notes.get(h.body.factId);
    if (note && isLater(knownFrom(world, h, note), clock)) ahead.add(note.id);
  }
  return all.filter((f) => f.source === null || f.source.storyId === storyId || !(ahead.has(f.id) || held.note(f)));
}

// ---- what the narrator is handed ---------------------------------------------------------

const HOW: Record<"here" | "near" | "tie" | "wide", (m: Moment) => string> = {
  here: () => "in plain sight here",
  near: () => "as the talk of this part of the world",
  tie: (m) => `as word sent to ${m.playerName}, the way it would come in life`,
  wide: () => "as news from far away",
};

function facts(b: HappeningBody): string {
  return [`Where: ${b.where}.`, b.when ? `When: ${formatStoryTime(b.when)}.` : "", b.who ? `Who: ${b.who}.` : ""].filter(Boolean).join(" ");
}

function toldIds(ledger: Ledger, storyId: number): Set<number> {
  return new Set(ledger.list(TOLD, { storyId }).map((t) => t.refId).filter((id): id is number => id !== null));
}

export interface NewsFor {
  /** The block the narrator is given. Empty when there is nothing. */
  text: string;
  /** The same, as a screen may see it: without anything that is still sealed. */
  shown: string;
  /** The lines that have not reached the player's character yet, by happening. */
  offered: number[];
}

/**
 * What has changed in the world that bears on this reply. New lines are
 * pushed a few at a time, oldest first, until the story has told them; lines
 * the player's character knows come back only when the scene or the talk
 * touches them, so they are kept to. Another version of the same reply is
 * handed the same new lines.
 */
export function newsFor(world: WorldDb, storyId: number, turnId: number | null, opts: { facts: readonly Fact[]; recentText: string; forScreen?: boolean }): NewsFor {
  const none: NewsFor = { text: "", shown: "", offered: [] };
  if (!linked(world)) return none;
  const ledger = opts.forScreen ? world.rules.open : world.rules.all;
  const places = world.listPlaces();
  const m = momentOf(world, storyId, opts.facts, places);
  if (!m) return none;
  const held = heldBack(world, storyId);
  const reached = ledger
    .list<HappeningBody>(HAPPENING)
    .map((h) => ({ h, reach: reachOf(h, m, places) }))
    // A small thing that waits with a big change has not arrived, whatever its ring.
    .filter((x) => x.reach.reaches && !held.lines.has(x.h.id))
    .sort((a, b) => (a.reach.from === b.reach.from ? a.h.id - b.h.id : a.reach.from < b.reach.from ? -1 : 1));
  if (reached.length === 0) return none;

  const told = toldIds(ledger, storyId);
  const tries = new Map<number, Set<number>>();
  for (const g of ledger.list(GIVEN, { storyId })) {
    if (g.refId === null || g.turnId === null || g.turnId === turnId) continue;
    (tries.get(g.refId) ?? tries.set(g.refId, new Set()).get(g.refId)!).add(g.turnId);
  }
  const again = turnId === null ? [] : ledger.list(GIVEN, { storyId, turnId }).map((g) => g.refId);
  const talk = new Set(words(opts.recentText));
  const present = new Set(m.presentIds);
  const touched = (b: HappeningBody, ring: Ring): boolean =>
    ring === "here" || b.whoIds.some((id) => present.has(id)) || words(`${b.who} ${b.where}`).some((w) => talk.has(w));

  const fresh = reached.filter((x) => !told.has(x.h.id));
  let pushed: typeof reached;
  if (again.length > 0) {
    pushed = fresh.filter((x) => again.includes(x.h.id));
  } else {
    const open = fresh.filter((x) => (tries.get(x.h.id)?.size ?? 0) < NEWS_OFFERS);
    const worn = fresh.filter((x) => (tries.get(x.h.id)?.size ?? 0) >= NEWS_OFFERS && touched(x.h.body, x.reach.ring));
    pushed = [...open.filter((x) => x.reach.ring === "here").slice(0, NEWS_HERE), ...open.filter((x) => x.reach.ring !== "here").slice(0, NEWS_NEW), ...worn.slice(0, 1)];
  }
  const known = reached
    .filter((x) => told.has(x.h.id) && touched(x.h.body, x.reach.ring))
    .slice(-NEWS_KNOWN);
  if (pushed.length === 0 && known.length === 0) return none;

  // A new line is on the screen's copy once the screen can account for it. Before that, the reply is where it is read.
  const seen = momentOf(world, storyId, openNotes(world, opts.facts), places) ?? m;
  const lines = [
    ...pushed.map((x) => ({ sealed: x.h.sealed || !reachOf(x.h, seen, places).reaches, text: `- New, ${HOW[x.reach.ring as "here"](m)}: ${x.h.body.what} (${facts(x.h.body)})` })),
    ...known.map((x) => ({ sealed: x.h.sealed, text: `- Known to ${m.playerName} already: ${x.h.body.what} (${facts(x.h.body)})` })),
  ];
  const block = (ls: typeof lines): string => (ls.length === 0 ? "" : `<news>\n${ls.map((l) => l.text).join("\n")}\n</news>`);
  return { text: block(lines), shown: block(lines.filter((l) => !l.sealed)), offered: pushed.map((x) => x.h.id) };
}

/** Write down which new lines the narrator was handed with the reply of this turn. Once per turn and line. */
export function recordNewsGiven(world: WorldDb, storyId: number, turnId: number, ids: readonly number[]): void {
  const all = world.rules.all;
  const have = new Set(all.list(GIVEN, { storyId, turnId }).map((g) => g.refId));
  for (const id of ids) {
    if (have.has(id)) continue;
    const h = all.get<HappeningBody>(id, HAPPENING);
    if (h) all.add({ kind: GIVEN, storyId, turnId, refId: id, sealed: h.sealed, body: {} });
  }
}

/** The new lines the narrator was handed with the reply of this turn, for whoever reads that reply. */
export function newsAsked(world: WorldDb, storyId: number, turnId: number): { id: number; text: string }[] {
  const all = world.rules.all;
  const told = toldIds(all, storyId);
  return all
    .list(GIVEN, { storyId, turnId })
    .map((g) => (g.refId === null ? undefined : all.get<HappeningBody>(g.refId, HAPPENING)))
    .filter((h): h is Entry<HappeningBody> => h !== undefined && h.live && !told.has(h.id))
    .map((h) => ({ id: h.id, text: `${h.body.what} (${facts(h.body)})` }));
}

/**
 * Whether a passage plainly tells a happening, going by its words alone.
 * It backs the note-taker up when it is off or misses one. It asks for most of the
 * words that say what changed, beyond the names, so a scene that merely
 * takes place at the same inn does not count as news of its burning.
 */
export function toldByWords(h: { what: string; who: string; where: string }, passage: string): boolean {
  const names = new Set(words(`${h.who} ${h.where}`));
  const change = [...new Set(words(h.what))].filter((w) => !names.has(w));
  if (change.length < 2) return false;
  const said = new Set(words(passage));
  const hit = change.filter((w) => said.has(w)).length;
  return hit >= 2 && hit >= Math.ceil(change.length * 0.75);
}

/**
 * What has happened elsewhere that can come up in this story as something
 * already on the list: what someone here was there for or knows of, and what
 * this story has been handed as news. Telling it again is not a second event.
 *
 * For code to compare with, and for nothing else. It holds what sealed
 * stories did too, so it must never reach a request, a screen or a log.
 */
export function onTheListAlready(world: WorldDb, storyId: number, hereIds: readonly number[], facts: readonly Fact[]): { what: string; who: string; where: string }[] {
  if (!linked(world)) return [];
  const all = world.rules.all;
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const here = new Set(hereIds);
  const handed = new Set([...all.list(GIVEN, { storyId }), ...all.list(TOLD, { storyId })].map((e) => e.refId));
  const knowers = new Map(facts.map((f) => [f.id, f.knowerIds]));
  return all
    .list<HappeningBody>(HAPPENING)
    .filter(({ id, storyId: from, body: b }) => {
      // What another story shows tomorrow cannot be what is told here today.
      if (from === storyId || isLater(b.when, clock)) return false;
      return handed.has(id) || [...b.witnessIds, ...((b.factId !== undefined && knowers.get(b.factId)) || [])].some((p) => here.has(p));
    })
    .map(({ body: b }) => ({ what: b.what, who: b.who, where: b.where }));
}

/** The story has told it. Belongs to that reading of the reply. */
export function recordTold(world: WorldDb, t: { storyId: number; turnId: number; runId: number; happeningId: number; quote: string }): void {
  const all = world.rules.all;
  const h = all.get<HappeningBody>(t.happeningId, HAPPENING);
  if (!h) return;
  if (all.list(TOLD, { storyId: t.storyId, runId: t.runId }).some((x) => x.refId === t.happeningId)) return;
  all.add({ kind: TOLD, storyId: t.storyId, turnId: t.turnId, runId: t.runId, refId: t.happeningId, sealed: h.sealed, body: { quote: t.quote } });
}

/** Every line this story has told, with the reply it was told in. For the tests. */
export function toldIn(world: WorldDb, storyId: number): { happeningId: number; turnId: number | null; quote: string }[] {
  return world.rules.all
    .list<{ quote: string }>(TOLD, { storyId })
    .filter((t) => t.refId !== null)
    .map((t) => ({ happeningId: t.refId!, turnId: t.turnId, quote: t.body.quote }));
}

// ---- big changes ---------------------------------------------------------------------

function hearsText(ring: Ring, m: Moment): string {
  if (ring === "there") return `${m.playerName} was there when it happened.`;
  if (ring === "here") return `${m.playerName} would see it: it is where your story is now.`;
  if (ring === "near") return `It would be the talk of the place ${m.playerName} is in, within hours.`;
  if (ring === "tie") return `Word would be sent to ${m.playerName}, because it is about someone they know. It would take a few days.`;
  if (ring === "wide") return `It would reach ${m.playerName} as news, about a week after it happened.`;
  return `${m.playerName} could hear it from someone who was there.`;
}

/**
 * The notes a screen may go by: the world's own, and those of the stories
 * that may be read. A moment made from these says how something is reached as
 * far as anyone looking at the screen can know it. What the narrator is
 * handed goes by all of them.
 */
function openNotes(world: WorldDb, facts: readonly Fact[]): readonly Fact[] {
  const sealed = world.sealedStoryIds();
  return sealed.size === 0 ? facts : facts.filter((f) => f.source === null || !sealed.has(f.source.storyId));
}

/** Where something goes no further: it does not come to this story. */
const NO_WAY: ReadonlySet<Ring> = new Set<Ring>(["own", "early", "unseen", "far"]);

/**
 * How a big change would come to the player's character, as the question says
 * it. The question is on a screen, so its words go by what a screen may know:
 * `seen` is the moment made from the open notes, and who saw something in a
 * story nobody may read yet is left out. Where that accounts for none of it,
 * the question says no more than that it could come.
 */
function hearsAsShown(lines: readonly Entry<HappeningBody>[], seen: Moment, places: readonly Place[]): string {
  const ring = lines.map((h) => ringOf(h.sealed ? { ...h, body: { ...h.body, witnessIds: [] } } : h, seen, places)).find((r) => !NO_WAY.has(r));
  return ring === undefined ? `It could find its way to ${seen.playerName}.` : hearsText(ring, seen);
}

function causeText(world: WorldDb, h: Entry<HappeningBody>): string {
  const b = h.body;
  if (b.from === "story") {
    // A sealed story is not named, and its words are not shown.
    if (h.sealed || h.storyId === null) return "It happened in another story of this world.";
    const title = world.getStory(h.storyId)?.title ?? "";
    return `It happened in another story of this world, "${title}". The line that showed it: "${b.cause.replace(/"/g, "'")}"`;
  }
  if (b.from === "plot") return h.sealed ? "Something that was already under way in this world." : b.cause;
  return b.cause;
}

/**
 * When a scene of this story has ended: turn every big change that would
 * reach it into a question. A change nobody anyone plays would ever hear of
 * does not ask. The world does not wait for you: it happens.
 * Returns how many new questions there are.
 */
export function raiseAsks(world: WorldDb, storyId: number): number {
  const story = world.getStory(storyId);
  if (!story || story.sealed === 1 || !linked(world)) return 0;
  const all = world.rules.all;
  const places = world.listPlaces();
  const allFacts = world.memory.listFacts();
  const m = momentOf(world, storyId, allFacts, places);
  if (!m) return 0;
  const seq = world.currentScene(storyId)?.seq ?? 0;
  const open = openNotes(world, allFacts);
  const seen = momentOf(world, storyId, open, places) ?? m;
  const stories = world
    .listStories()
    .map((s) => ({ title: s.title, m: momentOf(world, s.id, allFacts, places), seen: momentOf(world, s.id, open, places) }))
    .filter((x): x is { title: string; m: Moment; seen: Moment } => x.m !== null && x.seen !== null);
  const asked = world.rules.open.list<AskBody>(ASK, { storyId });
  const list = all.list<HappeningBody>(HAPPENING);
  const held = heldBack(world, storyId);
  const comes = (r: Ring): boolean => arrives(r) || r === "witness" || r === "there";
  // The question is on a screen. Where a story nobody may read yet is behind
  // it, it is asked, and worded, as if nobody you play had been there.
  const ringFor = (h: Entry<HappeningBody>, x: Moment): Ring => (h.sealed ? wayTo(h, x, places) : ringOf(h, x, places));
  let raised = 0;
  for (const h of list) {
    const b = h.body;
    if (b.size !== "big" || h.storyId === storyId) continue;
    // The question names the stories it touches, again as far as a screen may know.
    const played = stories.map((x) => ({ title: x.title, m: x.m.storyId === storyId ? x.m : h.sealed ? { ...x.seen, castIds: new Set<number>() } : x.seen }));
    if (b.state === "not_now") {
      if (!b.again || b.again.storyId !== storyId || seq <= b.again.afterSeq) continue;
    } else if (b.state !== "waiting") continue;
    // It asks when it would arrive, and also when something that waits with it
    // would: the smoke can be seen from further off than the fire.
    const own = ringFor(h, m);
    const ring = comes(own) ? own : (list.filter((x) => held.lines.get(x.id) === h.id).map((x) => ringFor(x, m)).find(comes) ?? own);
    if (comes(ring)) {
      if (asked.some((a) => a.refId === h.id && a.body.answer === "")) continue;
      const touches = played.filter((x) => x.m.storyId === h.storyId || comes(ringFor(h, x.m))).map((x) => x.title);
      if (h.storyId !== null && !played.some((x) => x.m.storyId === h.storyId)) touches.push("Another story in this world");
      const body: AskBody = {
        what: b.what,
        who: b.who,
        where: b.where,
        when: b.when,
        cause: causeText(world, h),
        touches,
        hears: hearsAsShown([h, ...list.filter((x) => held.lines.get(x.id) === h.id)], seen, places),
        canChange: b.from !== "story",
        answer: "",
        changedTo: "",
      };
      world.rules.open.add({ kind: ASK, storyId, refId: h.id, body });
      raised++;
    } else if (b.from !== "story" && stories.every((x) => ["far", "unseen", "own"].includes(ringOf(h, x.m, places)))) {
      all.setBody(h.id, { ...b, state: "true" } satisfies HappeningBody);
    }
  }
  return raised;
}

function toAsk(e: Entry<AskBody>): ChangeAsk {
  return { id: e.id, ...e.body };
}

/** A question still counts while what it asks about does: the reply that showed it has not been undone. */
function standing(world: WorldDb, e: Entry<AskBody>): boolean {
  const h = e.refId === null ? undefined : world.rules.all.get<HappeningBody>(e.refId, HAPPENING);
  return h !== undefined && h.live;
}

/** How many big changes are waiting for an answer in this story. */
export function waitingChanges(world: WorldDb, storyId: number): number {
  return world.rules.open.list<AskBody>(ASK, { storyId }).filter((a) => a.body.answer === "" && standing(world, a)).length;
}

/** The big changes of this story, answered and not, and what else has moved. */
export function changesView(world: WorldDb, storyId: number): ChangesView {
  const asks = world.rules.open.list<AskBody>(ASK, { storyId }).filter((a) => standing(world, a));
  const places = world.listPlaces();
  const notes = world.memory.listFacts();
  const m = momentOf(world, storyId, notes, places);
  const seen = momentOf(world, storyId, openNotes(world, notes), places);
  const moved: MovedLine[] = [];
  if (m && seen && linked(world)) {
    // Only what a screen may see. Something sealed is found out in the story or not at all.
    const told = toldIds(world.rules.open, storyId);
    const held = heldBack(world, storyId);
    for (const h of world.rules.open.list<HappeningBody>(HAPPENING)) {
      const reach = reachOf(h, m, places);
      if (!reach.reaches || held.lines.has(h.id)) continue;
      // How it came is said as far as this screen can know. What it cannot account for is listed once the story has told it.
      const plain = reachOf(h, seen, places);
      if (!plain.reaches && !told.has(h.id)) continue;
      moved.push({ what: h.body.what, where: h.body.where, when: h.body.when, how: plain.reaches ? HOW[plain.ring as "here"](m) : "as the story told it", told: told.has(h.id) });
    }
  }
  moved.sort((a, b) => (a.when < b.when ? 1 : a.when > b.when ? -1 : 0));
  return {
    waiting: asks.filter((a) => a.body.answer === "").map(toAsk),
    answered: asks.filter((a) => a.body.answer !== "").map(toAsk).reverse(),
    moved: moved.slice(0, 12),
  };
}

/**
 * Answer a big change.
 *   let      it is true for every story in the world.
 *   change   rewrite what happens, then it is true. Not for something another story already played out.
 *   not_now  it stays possible, and asks again after a couple of scenes.
 *   never    it is kept out for good. For a plot's step, the plot stops there.
 */
export function answerChange(world: WorldDb, storyId: number, askId: number, choice: unknown, text: unknown): void {
  const open = world.rules.open;
  const all = world.rules.all;
  const ask = open.get<AskBody>(askId, ASK);
  if (!ask || ask.storyId !== storyId || ask.refId === null) throw new UserError("That question is no longer there.", 404);
  if (ask.body.answer !== "") throw new UserError("That one has been answered already.");
  const h = all.get<HappeningBody>(ask.refId, HAPPENING);
  if (!h || !h.live) throw new UserError("That is no longer part of this world.", 404);
  if (choice !== "let" && choice !== "change" && choice !== "not_now" && choice !== "never") throw new UserError("Choose one of the four answers.");
  let body: HappeningBody = h.body;
  let changedTo = "";
  if (choice === "let") body = { ...body, state: "true" };
  else if (choice === "change") {
    if (!ask.body.canChange) throw new UserError("Another story has already shown this happen, so its words cannot be rewritten here. You can let it happen, put it off or keep it out.");
    changedTo = sentence(clean(text));
    if (changedTo.length < 2) throw new UserError("Write what happens instead.");
    body = { ...body, what: changedTo, whoIds: peopleNamed(world, `${body.who} ${changedTo}`), state: "true" };
  } else if (choice === "not_now") {
    body = { ...body, state: "not_now", again: { storyId, afterSeq: (world.currentScene(storyId)?.seq ?? 0) + NOT_NOW_SCENES - 1 } };
  } else body = { ...body, state: "never" };
  world.db.transaction(() => {
    all.setBody(h.id, body);
    open.setBody(ask.id, { ...ask.body, answer: choice, changedTo } satisfies AskBody);
  });
}

/** The entries themselves, for the parts of the app that decide what happens. */
export function happeningEntries(ledger: Ledger): Entry<HappeningBody>[] {
  return ledger.list<HappeningBody>(HAPPENING);
}

export function setHappeningState(world: WorldDb, id: number, state: HappeningState): void {
  const h = world.rules.all.get<HappeningBody>(id, HAPPENING);
  if (h) world.rules.all.setBody(id, { ...h.body, state } satisfies HappeningBody);
}

/** A day count from one story date to another, for the plots. */
export function dueAfter(from: string, days: number): string {
  return addDays(from, days);
}
