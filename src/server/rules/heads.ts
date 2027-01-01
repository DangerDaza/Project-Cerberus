// The two heads: Evil and Chaos.
//
// The narrator is the middle head and writes every word of the story. The
// other two change what happens. An AI left to think of a twist thinks of the
// same few twists every time, so neither head is ever asked to invent one.
//
// Six rules:
//
//   1. Code decides when, from two scores the reader of a reply gives without
//      being told what they are for. Chaos counts replies while the story is
//      calm. Evil counts them while things go well for the player's character,
//      and its dice may make it act at any time. Each rests after it has done
//      something, and when both are due Evil goes.
//   2. A head works from what is already true: Knives written on people,
//      debts and promises the story itself left broken, chance cards written
//      for the world, notes in memory. The app draws up to five by dice and
//      the head says how each could come into the story now. Only with
//      nothing at all to hand it is it asked to make something up.
//   3. Code decides what. Which idea repeats what the story has just had,
//      whether an idea really rests on its piece, whether it happens or only
//      winds up to happen, and which one is picked: all of that is here.
//   4. What someone does when their secret comes out was written with the
//      secret (exposed.ts). It goes ahead of both heads, and no dice are
//      thrown for it.
//   5. The narrator is told one thing, with the next reply, and never sees
//      the ideas that lost. The reader of that reply then says whether it was
//      shown. What was never shown was never used.
//   6. Everything follows the story as it stands. Replies are counted from the
//      ones that are there, so Undo takes them back, and another version of a
//      reply is looked at afresh.
//
// Nothing here is sealed. What the heads work from is written by whoever owns
// the world, or was shown in the story.

import { edited } from "../edited.ts";
import {
  BEATS,
  BEAT_LABEL,
  HEAD_LABEL,
  MAX_BLADES,
  MAX_CHANCE_CARDS,
  MAX_MATERIAL_TEXT,
  type Beat,
  type GoingMark,
  type Blade,
  type ChanceCard,
  type EarnedKnife,
  type HeadCount,
  type HeadEvent,
  type HeadEventState,
  type HeadIdea,
  type HeadName,
  type HeadPiece,
  type HeadVerdict,
  type HeadsNow,
  type HeadsTuning,
  type Luck,
  type TensionMark,
} from "../../shared/rules.ts";
import { formatStoryTime } from "../../shared/time.ts";
import type { Prompt } from "../ai/types.ts";
import type { Entry, Ledger } from "../db/rulesdb.ts";
import type { TurnRow, WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { words } from "../memory/words.ts";
import type { Exposed } from "./exposed.ts";
import { listQuests } from "./quests.ts";
import { windup } from "./windup.ts";

const TENSION = "tension";
const TENSION_FIX = "tension_fix";
const GOING = "going";
const GOING_FIX = "going_fix";
const REDONE = "head_redone";
const BLADE = "blade";
const CHANCE = "chance";
const EARNED = "earned";
const ROLL = "evil_roll";
const EVENT = "head_event";
const GIVEN = "head_given";
const RESULT = "head_result";
const VERDICT = "head_verdict";

/** A whole number from 0 up to, not including, n. */
export type Dice = (n: number) => number;

interface TensionBody {
  score: number;
  beat: Beat;
  quote: string;
}

interface BladeBody {
  text: string;
}

interface ChanceBody {
  text: string;
  luck: Luck;
}

interface EarnedBody {
  questId: number;
  answer: "yes" | "no" | "";
}

interface RollBody {
  rolled: number;
  needed: number;
  hit: boolean;
}

interface EventBody {
  head: HeadName;
  luck: Luck | "";
  sceneId: number;
  pieces: HeadPiece[];
  ideas: HeadIdea[];
  draw: { lots: number; blank: number; rolled: number } | null;
  /** Which idea was chosen, as its place in `ideas`. Null for none. */
  chosen: number | null;
  /** What the chosen idea used up. */
  keys: string[];
  /** It had nothing to work from and made something up. */
  made?: boolean;
  /** Something that follows from a secret that came out, and waits for no scene. */
  exposed?: boolean;
  /** For that: who does it. */
  by?: string;
}

interface ResultBody {
  shown: boolean;
  quote: string;
}

// ---- material: Knives on people and chance cards ---------------------------------

function clean(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
}

function materialText(v: unknown): string {
  const text = clean(v);
  if (!text) throw new UserError("Write it in one sentence first.");
  if (text.length > MAX_MATERIAL_TEXT) throw new UserError(`Keep it under ${MAX_MATERIAL_TEXT} letters. One true thing is enough.`);
  return text;
}

export function listBlades(ledger: Ledger): Blade[] {
  return ledger.list<BladeBody>(BLADE).flatMap((e) => (e.personId === null ? [] : [{ id: e.id, personId: e.personId, text: e.body.text }]));
}

export function addBlade(world: WorldDb, raw: { personId: unknown; text: unknown }): number {
  const personId = Number(raw.personId);
  if (!world.getPerson(personId)) throw new UserError("Choose who this Knife is on.");
  const text = materialText(raw.text);
  if (listBlades(world.rules.open).length >= MAX_BLADES) throw new UserError(`A world holds up to ${MAX_BLADES} Knives.`);
  return world.rules.open.add({ kind: BLADE, personId, body: { text } satisfies BladeBody });
}

/** A Knife's words can change. Who it is on cannot: write a new one. */
export function updateBlade(world: WorldDb, id: number, raw: { text: unknown }): boolean {
  if (!world.rules.open.get<BladeBody>(id, BLADE)) return false;
  world.rules.open.setBody(id, { text: materialText(raw.text) } satisfies BladeBody);
  return true;
}

export function removeBlade(ledger: Ledger, id: number): boolean {
  return ledger.get<BladeBody>(id, BLADE) ? ledger.remove(id) : false;
}

function luckOf(v: unknown): Luck {
  if (v !== "good" && v !== "bad") throw new UserError("Say whether the card is good luck or bad luck.");
  return v;
}

export function listCards(ledger: Ledger): ChanceCard[] {
  return ledger.list<ChanceBody>(CHANCE).map((e) => ({ id: e.id, luck: e.body.luck, text: e.body.text }));
}

export function addCard(world: WorldDb, raw: { luck: unknown; text: unknown }): number {
  const body: ChanceBody = { luck: luckOf(raw.luck), text: materialText(raw.text) };
  if (listCards(world.rules.open).length >= MAX_CHANCE_CARDS) throw new UserError(`A world holds up to ${MAX_CHANCE_CARDS} chance cards.`);
  return world.rules.open.add({ kind: CHANCE, body });
}

export function updateCard(world: WorldDb, id: number, raw: { luck: unknown; text: unknown }): boolean {
  if (!world.rules.open.get<ChanceBody>(id, CHANCE)) return false;
  world.rules.open.setBody(id, { luck: luckOf(raw.luck), text: materialText(raw.text) } satisfies ChanceBody);
  return true;
}

export function removeCard(ledger: Ledger, id: number): boolean {
  return ledger.get<ChanceBody>(id, CHANCE) ? ledger.remove(id) : false;
}

// ---- tension ---------------------------------------------------------------------

/** Write down how tense a reply was, as its reader judged it. Belongs to that reading of the reply. */
export function recordTension(ledger: Ledger, t: { storyId: number; turnId: number; runId: number; score: number; beat: Beat; quote: string }): void {
  ledger.add({ kind: TENSION, storyId: t.storyId, turnId: t.turnId, runId: t.runId, body: { score: t.score, beat: t.beat, quote: t.quote } satisfies TensionBody });
}

/** Write down how well a reply left things for the player's character. */
export function recordGoing(ledger: Ledger, g: { storyId: number; turnId: number; runId: number; score: number }): void {
  ledger.add({ kind: GOING, storyId: g.storyId, turnId: g.turnId, runId: g.runId, body: { score: g.score } });
}

/** The two scores a reply gets. */
export type ScoreOf = "tension" | "going";

/**
 * Set a reply's score by hand, or with null give it back to its reader. A
 * score set by hand belongs to the turn and not to one reading of it, so it
 * stays when the notes are taken again.
 */
export function fixScore(world: WorldDb, storyId: number, turnId: number, of: ScoreOf, score: number | null): void {
  const turn = world.getTurn(turnId);
  if (!turn || turn.story_id !== storyId || turn.undone_at !== null) throw new UserError("That reply is no longer part of the story.");
  if (score !== null && (!Number.isInteger(score) || score < 1 || score > 10)) throw new UserError("A score is a whole number from 1 to 10.");
  const ledger = world.rules.open;
  const kind = of === "going" ? GOING_FIX : TENSION_FIX;
  for (const old of ledger.list(kind, { storyId, turnId })) ledger.remove(old.id);
  if (score !== null) ledger.add({ kind, storyId, turnId, body: { score } });
}

// ---- the course of a story, as the heads count it ---------------------------------

interface EventState {
  entry: Entry<EventBody>;
  state: HeadEventState;
  /** Where its reply stands in the story, counted from 0. */
  at: number;
  /** The newest reply it was given to, or `at`. Nothing is counted while it is still on its way. */
  until: number;
  quote: string;
  verdict: HeadVerdict | "";
  /** Whether it used anything up: points, a cooldown, its material. */
  counts: boolean;
}

/** How a head's countdown stands. */
interface Count {
  /** How many replies in a row the score has been where the head counts from, the one that began it included. */
  run: number;
  /** Replies the head still leaves alone. */
  resting: number;
  /** Whether the newest reply is one of those it leaves alone. */
  quiet: boolean;
}

interface Course {
  turns: TurnRow[];
  marks: TensionMark[];
  going: GoingMark[];
  events: EventState[];
  counts: Record<HeadName, Count>;
  lastRoll: RollBody | null;
}

const restFor = (head: HeadName, tuning: HeadsTuning): number => (head === "evil" ? tuning.evilRest : tuning.chaosRest);

/** How long one thing keeps its own head quiet. A look that came to nothing keeps it quiet for no time. */
function restOf(e: EventState, tuning: HeadsTuning): number {
  return e.counts ? restFor(e.entry.body.head, tuning) * (e.verdict === "too_much" ? 2 : 1) : 0;
}

/**
 * Count the replies in a row that stayed where a head counts from. Anything
 * either head did starts both counts over, so that two things never land on
 * each other's heels, and a head that rests does not count at all. A reply
 * with no score changes nothing.
 */
function countOf(head: HeadName, scores: (number | null)[], events: EventState[], tuning: HeadsTuning): Count {
  const quietUntil = Math.max(-1, ...events.filter((e) => e.entry.body.head === head).map((e) => e.at + restOf(e, tuning)));
  const begin = Math.max(quietUntil, ...events.map((e) => e.until)) + 1;
  let run = 0;
  for (const score of scores.slice(begin)) {
    if (score === null) continue;
    run = (head === "evil" ? score >= tuning.evilFrom : score <= tuning.chaosFrom) ? run + 1 : 0;
  }
  return { run, resting: Math.max(0, quietUntil - (scores.length - 1)), quiet: quietUntil >= scores.length - 1 };
}

function courseOf(world: WorldDb, storyId: number, tuning: HeadsTuning): Course {
  const ledger = world.rules.open;
  const turns = world.listTurns(storyId);
  const at = new Map(turns.map((t, i) => [t.id, i]));
  const scenes = world.listScenes(storyId);
  const openScene = scenes.at(-1);

  const read = new Map<number, TensionBody>();
  for (const e of ledger.list<TensionBody>(TENSION, { storyId })) if (e.turnId !== null) read.set(e.turnId, e.body);
  const fixed = new Map<number, number>();
  for (const e of ledger.list<{ score: number }>(TENSION_FIX, { storyId })) if (e.turnId !== null) fixed.set(e.turnId, e.body.score);
  const marks: TensionMark[] = turns.map((t, i) => {
    const r = read.get(t.id);
    const byHand = fixed.has(t.id);
    return { turnId: t.id, replyNo: i + 1, score: fixed.get(t.id) ?? r?.score ?? null, byHand, read: r?.score ?? null, quote: r?.quote ?? "", beat: r?.beat ?? "" };
  });

  const ledgerScores = (kind: string): Map<number, number> => {
    const out = new Map<number, number>();
    for (const e of ledger.list<{ score: number }>(kind, { storyId })) if (e.turnId !== null) out.set(e.turnId, e.body.score);
    return out;
  };
  const went = ledgerScores(GOING);
  const wentByHand = ledgerScores(GOING_FIX);
  const going: GoingMark[] = turns.map((t, i) => ({ turnId: t.id, replyNo: i + 1, score: wentByHand.get(t.id) ?? went.get(t.id) ?? null, byHand: wentByHand.has(t.id), read: went.get(t.id) ?? null }));

  const givens = ledger.list(GIVEN, { storyId });
  const results = ledger.list<ResultBody>(RESULT, { storyId });
  const verdicts = new Map<number, HeadVerdict>();
  for (const v of ledger.list<{ verdict: HeadVerdict }>(VERDICT, { storyId })) if (v.refId !== null) verdicts.set(v.refId, v.body.verdict);
  const events: EventState[] = [];
  for (const entry of ledger.list<EventBody>(EVENT, { storyId })) {
    const where = entry.turnId === null ? undefined : at.get(entry.turnId);
    if (where === undefined) continue;
    const told = givens.filter((g) => g.refId === entry.id);
    const answers = results.filter((r) => r.refId === entry.id);
    const shown = answers.find((r) => r.body.shown);
    // What follows from a secret waits for no scene: it is told wherever the story is.
    const sceneOpen = entry.body.exposed === true || (openScene !== undefined && openScene.id === entry.body.sceneId && openScene.status === "open");
    let state: HeadEventState;
    if (entry.body.chosen === null) state = "nothing";
    else if (shown) state = "shown";
    else if (told.length === 0) state = sceneOpen ? "waiting" : "missed";
    else if (told.some((g) => !answers.some((r) => r.turnId === g.turnId))) state = "told";
    else state = told.length >= 2 || !sceneOpen ? "missed" : "waiting";
    events.push({ entry, state, at: where, until: Math.max(where, ...told.map((g) => at.get(g.turnId ?? 0) ?? 0)), quote: shown?.body.quote ?? "", verdict: verdicts.get(entry.id) ?? "", counts: state === "waiting" || state === "told" || state === "shown" });
  }

  const lastTurn = turns.at(-1);
  return {
    turns,
    marks,
    going,
    events,
    counts: {
      evil: countOf("evil", going.map((g) => g.score), events, tuning),
      chaos: countOf("chaos", marks.map((m) => m.score), events, tuning),
    },
    lastRoll: lastTurn ? (ledger.list<RollBody>(ROLL, { storyId, turnId: lastTurn.id }).at(-1)?.body ?? null) : null,
  };
}

/** The kinds of thing the story has had lately: what its newest replies showed, and what the heads last brought in. */
function recentBeats(c: Course): Beat[] {
  const out = new Set<Beat>();
  for (const m of c.marks.slice(-6)) if (m.beat && m.beat !== "quiet" && m.beat !== "other") out.add(m.beat);
  for (const e of c.events.filter((x) => x.counts).slice(-3)) {
    const idea = e.entry.body.chosen === null ? undefined : e.entry.body.ideas[e.entry.body.chosen];
    if (idea && idea.beat !== "quiet" && idea.beat !== "other") out.add(idea.beat);
  }
  return [...out];
}

// ---- who may act ------------------------------------------------------------------

/**
 * Which head, if either, looks for something to do now that this reply has
 * been read. Evil's dice are thrown once for a turn: another version of the
 * same reply does not get a new throw. When both heads are due, Evil goes.
 */
export function whoActs(
  world: WorldDb,
  storyId: number,
  turnId: number,
  tuning: HeadsTuning,
  enabled: Record<HeadName, boolean>,
  dice: Dice,
): { head: HeadName | null; rolled: boolean } {
  const nobody = { head: null, rolled: false };
  if (!tuning.on) return nobody;
  const c = courseOf(world, storyId, tuning);
  const last = c.turns.at(-1);
  // The story has moved on while this waited. The moment is gone.
  if (!last || last.id !== turnId) return nobody;
  const i = c.turns.length - 1;
  if (c.events.some((e) => e.at === i)) return nobody;
  // One thing at a time.
  if (c.events.some((e) => e.state === "waiting" || e.state === "told")) return nobody;
  let rolled = false;
  if (enabled.evil && !c.counts.evil.quiet) {
    if (c.counts.evil.run > tuning.evilWait) return { head: "evil", rolled };
    if (tuning.evilDice > 0) {
      const ledger = world.rules.open;
      let roll = ledger.list<RollBody>(ROLL, { storyId, turnId }).at(-1)?.body;
      if (!roll) {
        const came = dice(100) + 1;
        roll = { rolled: came, needed: tuning.evilDice, hit: came <= tuning.evilDice };
        ledger.add({ kind: ROLL, storyId, turnId, body: roll });
        rolled = true;
      }
      if (roll.hit) return { head: "evil", rolled };
    }
  }
  return { head: enabled.chaos && c.counts.chaos.run > tuning.chaosWait ? "chaos" : null, rolled };
}

// ---- things earned in play -------------------------------------------------------

/** How many scenes a debt or a promise may stand open before it counts as left hanging. */
export const OVERDUE_SCENES = 3;

interface Earned extends EarnedKnife {
  entryId: number;
}

/** What the story itself has left for Evil: quests that fell through, and debts and promises left hanging. */
function earnable(world: WorldDb, storyId: number): { questId: number; why: "broken" | "overdue"; text: string }[] {
  const seq = world.listScenes(storyId).at(-1)?.seq ?? 0;
  const out: { questId: number; why: "broken" | "overdue"; text: string }[] = [];
  for (const q of listQuests(world, storyId)) {
    if (q.state === "failed") {
      const reason = q.closed?.reason.trim().replace(/[.!?]+$/, "");
      out.push({ questId: q.id, why: "broken", text: `${q.text.replace(/[.!?]+$/, "")}. It fell through${reason ? `: ${reason}` : ""}.` });
    } else if (q.state === "open" && q.kind !== "goal" && !q.offer) {
      const since = q.notes[0]?.sceneSeq ?? 0;
      if (since > 0 && seq - since >= OVERDUE_SCENES) out.push({ questId: q.id, why: "overdue", text: `${q.text.replace(/[.!?]+$/, "")}. Nothing has been done about it for ${seq - since} scenes.` });
    }
  }
  return out;
}

/** Offer what the story has newly left hanging. Each is asked about once. */
export function refreshEarned(world: WorldDb, storyId: number): boolean {
  const ledger = world.rules.open;
  const known = new Set(ledger.list<EarnedBody>(EARNED, { storyId }).map((e) => e.body.questId));
  let added = false;
  for (const e of earnable(world, storyId)) {
    if (known.has(e.questId)) continue;
    ledger.add({ kind: EARNED, storyId, body: { questId: e.questId, answer: "" } satisfies EarnedBody });
    added = true;
  }
  return added;
}

/** What has been earned and still holds. A debt paid after all is no Knife any more. */
function earnedNow(world: WorldDb, storyId: number): Earned[] {
  const holds = new Map(earnable(world, storyId).map((e) => [e.questId, e]));
  return world.rules.open.list<EarnedBody>(EARNED, { storyId }).flatMap((entry) => {
    const now = holds.get(entry.body.questId);
    return now ? [{ entryId: entry.id, id: entry.id, questId: now.questId, why: now.why, text: now.text, answer: entry.body.answer }] : [];
  });
}

export function answerEarned(world: WorldDb, storyId: number, id: number, yes: boolean): void {
  const entry = world.rules.open.get<EarnedBody>(id, EARNED);
  if (!entry || entry.storyId !== storyId) throw new UserError("That is no longer on offer.");
  world.rules.open.setBody(id, { ...entry.body, answer: yes ? "yes" : "no" } satisfies EarnedBody);
}

// ---- drawing material -------------------------------------------------------------

const PIECES = 5;

/** What may not be drawn: used up in this story, or put away as stale anywhere in this world. */
function taken(world: WorldDb, storyId: number, c: Course): { used: Set<string>; away: Set<string> } {
  const used = new Set(c.events.filter((e) => e.counts).flatMap((e) => e.entry.body.keys));
  const away = new Set<string>();
  const ledger = world.rules.open;
  for (const v of ledger.list<{ verdict: HeadVerdict }>(VERDICT)) {
    if (v.body.verdict !== "stale" || v.refId === null) continue;
    for (const key of ledger.get<EventBody>(v.refId, EVENT)?.body.keys ?? []) away.add(key);
  }
  return { used, away };
}

function pickWeighted<T>(pool: { item: T; weight: number }[], count: number, dice: Dice): T[] {
  const left = [...pool];
  const out: T[] = [];
  while (out.length < count && left.length > 0) {
    const total = left.reduce((a, b) => a + b.weight, 0);
    let roll = dice(total);
    let index = left.findIndex((p) => (roll -= p.weight) < 0);
    if (index < 0) index = left.length - 1;
    out.push(left[index]!.item);
    left.splice(index, 1);
  }
  return out;
}

function nameOf(world: WorldDb, personId: number): string {
  return world.getPerson(personId)?.name ?? "Someone";
}

function evilPool(world: WorldDb, storyId: number, block: ReadonlySet<string>): { item: HeadPiece; weight: number }[] {
  const scene = world.listScenes(storyId).at(-1);
  const here = new Set(scene ? world.listCast(scene.id).filter((m) => m.present).map((m) => m.personId) : []);
  const cast = new Set(world.storyCastIds(storyId));
  const pool: { item: HeadPiece; weight: number }[] = [];
  for (const b of listBlades(world.rules.open)) {
    const key = `blade:${b.id}`;
    if (block.has(key) || !world.getPerson(b.personId)) continue;
    // Someone in the room is the likeliest to be drawn, then someone in the story, then anyone.
    pool.push({ item: { key, what: "knife", text: `About ${nameOf(world, b.personId)}: ${b.text}` }, weight: here.has(b.personId) ? 3 : cast.has(b.personId) ? 2 : 1 });
  }
  for (const e of earnedNow(world, storyId)) {
    const key = `earned:${e.entryId}`;
    if (e.answer !== "yes" || block.has(key)) continue;
    pool.push({ item: { key, what: "earned", text: `Earned in the story: ${e.text}` }, weight: 3 });
  }
  return pool;
}

function chaosCards(world: WorldDb, luck: Luck | null, block: ReadonlySet<string>): HeadPiece[] {
  return listCards(world.rules.open)
    .filter((card) => (luck === null || card.luck === luck) && !block.has(`chance:${card.id}`))
    .map((card) => ({ key: `chance:${card.id}`, what: "card" as const, text: `Chance card: ${card.text}` }));
}

/** Notes that luck may play with: what this story has shown and still holds, and is nobody's word and nobody's unfinished business. */
function loose(world: WorldDb, storyId: number, used: ReadonlySet<string>): { id: number; text: string; about: Set<string> }[] {
  const spent = new Set<number>();
  for (const key of used) if (key.startsWith("facts:")) for (const id of key.slice(6).split("+")) spent.add(Number(id));
  return world.memory
    .listFacts({ storyId })
    .filter((f) => f.live && !f.removed && !f.ended && f.saidById === null && f.quest === "" && !spent.has(f.id))
    .map((f) => ({ id: f.id, text: f.text, about: new Set([...f.about.map((a) => a.toLowerCase()), ...f.aboutIds.map((id) => `#${id}`)]) }));
}

function drawPair(pool: { id: number; text: string; about: Set<string> }[], dice: Dice): HeadPiece | null {
  if (pool.length < 2) return null;
  const first = pool[dice(pool.length)]!;
  // Unrelated: about nobody and nothing that the first is about.
  const others = pool.filter((f) => f.id !== first.id && ![...f.about].some((a) => first.about.has(a)));
  if (others.length === 0) return null;
  const second = others[dice(others.length)]!;
  const [a, b] = first.id < second.id ? [first, second] : [second, first];
  return { key: `facts:${a.id}+${b.id}`, what: "facts", text: `Two things that are both true: "${a.text}" and "${b.text}"`, parts: [a.text, b.text] };
}

/** Draw up to five pieces for a head, by dice. An empty hand means it has nothing to work from. */
export function drawMaterial(world: WorldDb, storyId: number, head: HeadName, luck: Luck | "", tuning: HeadsTuning, dice: Dice): HeadPiece[] {
  const { used, away } = taken(world, storyId, courseOf(world, storyId, tuning));
  const block = new Set([...used, ...away]);
  if (head === "evil") return pickWeighted(evilPool(world, storyId, block), PIECES, dice);
  // Up to three cards, and the rest of the hand in pairs of notes.
  const cards = pickWeighted(
    chaosCards(world, luck === "" ? null : luck, block).map((item) => ({ item, weight: 1 })),
    3,
    dice,
  );
  const out = [...cards];
  let pool = loose(world, storyId, used);
  for (let tries = 0; out.length < PIECES && tries < PIECES * 2; tries++) {
    const pair = drawPair(pool, dice);
    if (!pair) continue;
    if (block.has(pair.key) || out.some((p) => p.key === pair.key)) continue;
    out.push(pair);
    // A note is in one pair of a hand at most.
    const ids = new Set(pair.key.slice(6).split("+").map(Number));
    pool = pool.filter((f) => !ids.has(f.id));
  }
  return out;
}

// ---- what a head is asked ---------------------------------------------------------

export const EVIL_RULES_LABEL = "Evil's rules";
export const CHAOS_RULES_LABEL = "Chaos's rules";
export const BLANK_RULES_LABEL = "A head with a blank page";

const IDEA_FORM = `# For each idea

- "piece": the number of the piece it rests on. One idea for a piece at most.
- "idea": the event.
- "kind": the one word from this list that fits it best: ${BEATS.filter((b) => b !== "quiet").join(", ")}.
- "likely": a whole number from 1 to 5 for how naturally it would happen at exactly this point, given where everyone is and what was just going on. 5 means it could hardly fail to happen now. 1 means it would feel dragged in. Be honest. The app trusts this number, and an idea that feels dragged in does more harm than no idea.

You are also told what kinds of thing the story has had lately. Another of the same would be thrown away, so look for a different kind.

# Your answer

One JSON object and nothing else:
{"ideas":[{"piece":1,"idea":"...","kind":"demand","likely":3},{"piece":2,"idea":"","kind":"other","likely":0}]}`;

export const EVIL_RULES = `You are one of three heads that tell a long-running story together. The storyteller writes every word of it. You write none. Your part is to find the moment when something that is already true of this world turns on the people in it.

You are given where the story stands, the newest passage, and a short list of numbered pieces. Each piece is something already established: a weakness, a debt, an enemy, a wrong that was done. They are all you may work from. You do not invent trouble. You find where trouble that already exists would arrive.

For each piece, work out whether it could come into the story at this very point, as one thing that happens. If it could, write it as an idea. If it could not, say so with "likely": 0 and an empty idea. Most moments have room for one or two of the pieces, seldom for all.

# What makes an idea

- One event, in one or two plain sentences, that could happen in the next few minutes of the story, where the scene is, or that could reach it: a knock, a letter, a face in the doorway, a thing found missing.
- It comes through a person. Someone acts, for a reason the piece gives them. Never weather, chance or an accident: those are not yours.
- It costs someone in the scene something real: money, safety, a name, a person they count on, a thing they cannot get back. It does not have to be loud, but it has to hurt, and it cannot be put right with a kind word.
- It rests on its piece and on nothing else. Use the people and the facts the piece names. You may add only what the event itself needs, such as who carries a message. You may not add a new enemy, a new secret or a new past.
- It is done by the end of your sentence. Write the thing itself, never the moment before it: no "starts to", "tries to" or "about to", and no raised hand that someone could still catch. The harm has been done, and what is left open is what anyone does about it.
- Say what happens, not what anyone makes of it.
- It never says what the player's character does, says, feels or decides. It happens to them or near them, and what they do about it is theirs.
- Write what an onlooker would see and hear. No motives explained, no feelings named.

Example. Piece: "About Piet Oduya: he owes the harbour master for two seasons of mooring, and the harbour master has stopped being patient." In a quiet scene on the jetty an idea could be: "The harbour master's boy comes down the jetty, chains Piet Oduya's boat to the ring, snaps the padlock shut and drops the key down the front of his shirt, saying only that he was told to." That is one event, it comes through a person, it rests on the piece, and it leaves everyone a choice.

${IDEA_FORM}`;

export const CHAOS_RULES = `You are one of three heads that tell a long-running story together. The storyteller writes every word of it. You write none. Your part is luck: the things that happen in a world for no one's reasons, good as often as bad.

You are given where the story stands, the newest passage, which way the luck falls this time, and a short list of numbered pieces. A piece is either a chance card, which is one thing that can simply happen in this world, or two things that are both already true and have nothing to do with each other. They are all you may work from. You do not invent.

For each piece, work out whether it could come into the story at this very point, as one thing that happens. For a chance card: how would it arrive here, now, for these people? For a pair: what is the one way these two things could run into each other at this moment? If a piece has no place here, say so with "likely": 0 and an empty idea. Most moments have room for one or two of the pieces, seldom for all.

# What makes an idea

- One event, in one or two plain sentences, that could happen in the next few minutes of the story, where the scene is, or that could reach it.
- Nobody means it. It is coincidence, timing, weather, a mistake, a thing that breaks or turns up. If a person is in it, they are not doing it to anyone.
- It falls the way you were told. Good luck leaves someone in the scene better off or opens a door. Bad luck costs them something or closes one. Either way it should change what the next hour of the story is about.
- It rests on its piece and on nothing else. Use what the piece says is true, exactly as it says it. You may add only what the event itself needs. For a pair, both things must be in it.
- It is done by the end of your sentence: no "starts to", "tries to" or "about to". It opens something and leaves open what anyone does about it.
- It never says what the player's character does, says, feels or decides. It happens to them or near them, and what they do about it is theirs.
- Write what an onlooker would see and hear. No feelings named.

Example. Piece: Two things that are both true: "Hanne Lund's grey cat Pilot has not come home since the night of the storm." and "The end lamp on the east jetty has been out for a week." With good luck, in a scene at the harbour at dusk, an idea could be: "A lamplighter climbing to mend the end lamp on the east jetty stops half way up, swears, and calls down that there is a grey cat asleep in the lamp housing." Both things are in it, nobody meant it, and it changes what happens next.

${IDEA_FORM}`;

/**
 * What a head would be asked with nothing to work from. The app never asks
 * this while a story is played. It exists for one test: the same scene, the
 * same head, with material and without, to count how often each repeats itself.
 */
export const BLANK_RULES = `You are one of three heads that tell a long-running story together. The storyteller writes every word of it. You write none. Your part is to change what happens when the story has gone quiet.

You are given where the story stands, the newest passage, and what you are this time: trouble that someone means, or plain luck. Think of the one thing that could happen next that would make this story better.

- One event, in one or two plain sentences, that could happen in the next few minutes of the story, where the scene is, or that could reach it.
- It opens something and leaves it open. Say what happens, not how it ends and not what anyone makes of it.
- It never says what the player's character does, says, feels or decides.
- Write what an onlooker would see and hear.
- "kind": the one word from this list that fits it best: ${BEATS.filter((b) => b !== "quiet").join(", ")}.

# Your answer

One JSON object and nothing else:
{"ideas":[{"idea":"...","kind":"arrival","likely":3}]}`;

export const MADE_RULES_LABEL: Record<HeadName, string> = { evil: "Evil, with nothing to work from", chaos: "Chaos, with nothing to work from" };

/** What a head is asked when there is nothing at all to hand it. Everything code checks still holds. */
const MADE_RULES: Record<HeadName, string> = {
  evil: `You are one of three heads that tell a long-running story together. The storyteller writes every word of it. You write none. Things have gone easily for the people in it. Your part is to make something happen that costs them.

You are given where the story stands and the newest passage. Offer three events, each of a different kind, any one of which could happen in the next few minutes.

- It comes through a person who means it, someone the passage names or someone who would plainly be there. Never weather, chance or an accident.
- It costs someone in the scene something real: money, safety, a name, a person they count on, a thing they cannot get back. Do not hold back and do not leave a way out of it.`,
  chaos: `You are one of three heads that tell a long-running story together. The storyteller writes every word of it. You write none. The story has gone quiet. Your part is luck: something that happens for no one's reasons and gives the people in it something to deal with.

You are given where the story stands, the newest passage, and which way the luck falls. Offer three events, each of a different kind, any one of which could happen in the next few minutes.

- Nobody means it. It is coincidence, timing, weather, a mistake, a thing that breaks or turns up.
- It falls the way you were told, and it changes what the next hour of the story is about.`,
};

const MADE_FORM = `
- It grows out of this place and these people. Take up something the passage shows. No stranger with a secret, no prophecy, no letter from nowhere.
- Nothing you add may contradict the passage.
- One event, in one or two plain sentences, done by the end of them: no "starts to", "tries to" or "about to".
- Say what an onlooker would see and hear, and nothing of what anyone feels or makes of it.
- It never says what the player's character does, says, feels or decides. It happens to them or near them.
- "kind": the one word from this list that fits it best: ${BEATS.filter((b) => b !== "quiet").join(", ")}. Another of what the story has had lately would be thrown away.
- "likely": a whole number from 1 to 5 for how naturally it would happen at exactly this point.

# Your answer

One JSON object and nothing else:
{"ideas":[{"idea":"...","kind":"demand","likely":3},{"idea":"...","kind":"loss","likely":2},{"idea":"...","kind":"law","likely":4}]}`;

export interface HeadAsk {
  head: HeadName;
  luck: Luck | "";
  scene: { place: string; storyTime: string };
  present: string[];
  playerName: string;
  /** The kinds of thing the story has had lately. */
  recent: Beat[];
  /** With none, the head is asked to make something up. */
  pieces: HeadPiece[];
  /** The newest exchange or two, as the reader of the reply sees them. */
  passage: string;
}

/** With `blank`, the pieces are left out and the head is asked to invent. Only the test does that. */
export function buildHeadPrompt(ask: HeadAsk, opts: { blank?: boolean } = {}): Prompt {
  const where = [`Place: ${ask.scene.place.trim() || "not given"}. Time: ${ask.scene.storyTime ? formatStoryTime(ask.scene.storyTime) : "not given"}.`];
  where.push(`Present: ${ask.present.map((n) => (n === ask.playerName ? `${n} (the player's character)` : n)).join(", ") || "nobody"}.`);
  const sections = [
    `# Where the story stands\n${where.join("\n")}`,
    `# What the story has had lately\n${ask.recent.length > 0 ? ask.recent.map((b) => BEAT_LABEL[b]).join("; ") : "Nothing of note."}`,
  ];
  if (opts.blank) sections.push(`# This time\nYou are ${ask.head === "evil" ? "trouble that someone means" : `plain luck, and it is ${ask.luck || "good"} luck`}.`);
  else {
    if (ask.head === "chaos") sections.push(`# This time\n${ask.luck === "bad" ? "Bad" : "Good"} luck.`);
    if (ask.pieces.length > 0) sections.push(`# The pieces\n${ask.pieces.map((p, i) => `[${i + 1}] ${p.text}`).join("\n")}`);
  }
  sections.push(`# The newest passage\n${ask.passage}`);
  const rules = opts.blank
    ? { label: BLANK_RULES_LABEL, text: BLANK_RULES }
    : ask.pieces.length === 0
      ? { label: MADE_RULES_LABEL[ask.head], text: `${MADE_RULES[ask.head]}${MADE_FORM}` }
      : ask.head === "evil"
      ? { label: EVIL_RULES_LABEL, text: edited("evil", EVIL_RULES) }
      : { label: CHAOS_RULES_LABEL, text: edited("chaos", CHAOS_RULES) };
  return { system: [{ ...rules, cache: true }], messages: [{ role: "user", parts: [{ label: "The moment", text: sections.join("\n\n") }] }] };
}

// ---- what code makes of the answer -------------------------------------------------

const MAX_IDEA = 500;
const WILL =
  "decides?|chooses?|agrees?|refuses?|accepts?|feels?|realises?|realizes?|knows?|thinks?|wants?|gives?|hands?|pays?|follows?|attacks?|runs?|leaves?|says?|tells?|answers?|takes?|goes|picks?|opens?|reads?|turns?|steps?|walks?|grabs?|draws?|hits?|strikes?";

/** Whether an idea writes for the player's character: their name, then a verb of doing or deciding. */
export function steers(idea: string, playerName: string): boolean {
  const names = [playerName.trim(), playerName.trim().split(/\s+/)[0] ?? ""].filter((n) => n.length > 1).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (names.length === 0) return false;
  return new RegExp(`\\b(?:${names.join("|")})\\s+(?:then\\s+|now\\s+|quickly\\s+|slowly\\s+)?(?:${WILL})\\b`, "i").test(idea);
}

/** Whether an idea rests on its piece: it shares a name, or two other words, with every part of it. */
export function restsOn(idea: string, piece: HeadPiece, names: ReadonlySet<string>): boolean {
  const mine = new Set(words(idea));
  const touches = (part: string): boolean => {
    const theirs = [...new Set(words(part))];
    const shared = theirs.filter((w) => mine.has(w));
    if (shared.some((w) => names.has(w))) return true;
    const plain = theirs.filter((w) => !names.has(w));
    return shared.length >= Math.min(2, plain.length) && shared.length > 0;
  };
  return (piece.parts ?? [piece.text.replace(/^[^:]*:\s*/, "")]).every(touches);
}

/** Why an idea that only leads up to something was thrown out. */
export const WOUND_UP = "It only leads up to something, and was not written as done when asked.";

/**
 * Read a head's ideas and throw out what does not hold. An idea is kept for
 * the draw only if it names a piece that was handed over, rests on it, leaves
 * the player's character alone and is not more of what the story just had.
 */
export function readIdeas(answer: string, ask: HeadAsk, names: ReadonlySet<string>): HeadIdea[] {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1"));
  } catch {
    return [];
  }
  const list = typeof raw === "object" && raw !== null && Array.isArray((raw as { ideas?: unknown }).ideas) ? ((raw as { ideas: unknown[] }).ideas) : [];
  const out: HeadIdea[] = [];
  const seen = new Set<number>();
  for (const item of list.slice(0, 10)) {
    if (typeof item !== "object" || item === null) continue;
    const o = item as Record<string, unknown>;
    const text = clean(o.idea);
    const kind = clean(o.kind).toLowerCase();
    const beat: Beat = (BEATS as readonly string[]).includes(kind) && kind !== "quiet" ? (kind as Beat) : "other";
    const likely = Math.max(0, Math.min(5, Math.round(Number(o.likely)) || 0));
    const n = Number(o.piece);
    const piece = Number.isInteger(n) ? ask.pieces[n - 1] : undefined;
    const idea = (fate: HeadIdea["fate"], why: string): HeadIdea => ({ piece: piece ? n : 0, text: text.slice(0, MAX_IDEA), beat, likely, fate, why });
    const made = ask.pieces.length === 0;
    if (!piece && !made) {
      if (text) out.push(idea("rejected", "It names no piece that was handed over."));
      continue;
    }
    if (piece && seen.has(n)) continue;
    seen.add(n);
    if (!text || likely < 1) out.push(idea("unfit", "The head found no place for it here."));
    else if (text.length > MAX_IDEA) out.push(idea("rejected", "It runs longer than one event."));
    else if (ask.recent.includes(beat)) out.push(idea("rejected", `The story has just had this: ${BEAT_LABEL[beat]}.`));
    else if (steers(text, ask.playerName)) out.push(idea("rejected", "It says what your character does."));
    else if (piece && !restsOn(text, piece, names)) out.push(idea("rejected", "It does not rest on the piece it names."));
    else if (windup(text)) out.push(idea("rejected", WOUND_UP));
    else out.push(idea("passed", ""));
  }
  return out;
}

/** An idea that was handed back is in the draw after all, if it is now written as done and everything else about it still holds. */
export function takeDone(idea: HeadIdea, text: string, ask: HeadAsk, names: ReadonlySet<string>): void {
  const piece = ask.pieces[idea.piece - 1];
  if (!text || text.length > MAX_IDEA || windup(text) || steers(text, ask.playerName) || (piece && !restsOn(text, piece, names))) return;
  Object.assign(idea, { text, fate: "passed", why: "" } satisfies Partial<HeadIdea>);
}

/**
 * Draw between the ideas that are left. Each has as many lots as the head
 * thought it likely. Marks the winner in place and returns its position, or
 * null when there is nothing to draw between.
 */
export function drawIdea(ideas: HeadIdea[], dice: Dice): { chosen: number | null; draw: { lots: number; blank: number; rolled: number } | null } {
  const inDraw = ideas.map((idea, index) => ({ idea, index })).filter((x) => x.idea.fate === "passed");
  if (inDraw.length === 0) return { chosen: null, draw: null };
  const lots = inDraw.reduce((a, b) => a + b.idea.likely, 0) ;
  const rolled = dice(lots);
  let left = rolled;
  const winner = inDraw.find((x) => (left -= x.idea.likely) < 0);
  if (winner) winner.idea.fate = "chosen";
  return { chosen: winner?.index ?? null, draw: { lots, blank: 0, rolled: rolled + 1 } };
}

// ---- events -----------------------------------------------------------------------

export function recordEvent(
  world: WorldDb,
  e: { storyId: number; turnId: number; runId: number; sceneId: number; head: HeadName; luck: Luck | ""; pieces: HeadPiece[]; ideas: HeadIdea[]; chosen: number | null; draw: EventBody["draw"] },
): number {
  const idea = e.chosen === null ? undefined : e.ideas[e.chosen];
  const piece = idea ? e.pieces[idea.piece - 1] : undefined;
  const made = e.pieces.length === 0 && e.ideas.length > 0;
  const body: EventBody = { head: e.head, luck: e.luck, sceneId: e.sceneId, pieces: e.pieces, ideas: e.ideas, draw: e.draw, chosen: piece || made ? e.chosen : null, keys: piece ? [piece.key] : [], ...(made ? { made } : {}) };
  return world.rules.open.add({ kind: EVENT, storyId: e.storyId, turnId: e.turnId, runId: e.runId, body });
}

/**
 * Somebody's secret is out, and this is what they do. It is written down as
 * Evil's, and stands beside whatever else a head has waiting. With `line` null
 * the story has made every line impossible, and nothing comes of it. Once for
 * each secret, whatever story it came out in.
 */
export function recordExposed(world: WorldDb, e: { storyId: number; turnId: number; runId: number | null; sceneId: number; exposed: Exposed; line: number | null }): boolean {
  const key = `exposed:${e.exposed.coverId}`;
  const ledger = world.rules.open;
  if (ledger.list<EventBody>(EVENT).some((x) => x.live && x.body.pieces.some((p) => p.key === key))) return false;
  const piece: HeadPiece = { key, what: "exposed", text: `What ${e.exposed.name} hid is out: ${e.exposed.truth}` };
  const ideas = e.exposed.lines.map((text, i): HeadIdea => ({
    piece: 1,
    text,
    beat: "secret",
    likely: 5,
    fate: i === e.line ? "chosen" : e.line !== null && i > e.line ? "passed" : "unfit",
    why: "",
  }));
  const body: EventBody = { head: "evil", luck: "", sceneId: e.sceneId, pieces: [piece], ideas, draw: null, chosen: e.line, keys: [key], exposed: true, by: e.exposed.name };
  ledger.add({ kind: EVENT, storyId: e.storyId, turnId: e.turnId, runId: e.runId, body });
  return true;
}

/**
 * Whether the reply of this turn is to be written again: it was handed what
 * follows from a secret, its reader says it was not shown, and it has not been
 * written again for that before. Says yes once.
 */
export function redoOnce(world: WorldDb, storyId: number, turnId: number): boolean {
  const ledger = world.rules.open;
  const eventId = askedOf(ledger, storyId, turnId)?.eventId;
  const entry = eventId === undefined ? undefined : ledger.get<EventBody>(eventId, EVENT);
  if (!entry?.body.exposed || ledger.list(REDONE, { storyId }).some((r) => r.refId === entry.id)) return false;
  ledger.add({ kind: REDONE, storyId, turnId, refId: entry.id, body: {} });
  return true;
}

function noteOf(body: EventBody): string {
  const idea = body.chosen === null ? undefined : body.ideas[body.chosen];
  const piece = idea ? body.pieces[idea.piece - 1] : undefined;
  if (idea && body.exposed) return `${body.by ?? "Somebody"} does this in this reply, and nobody is in time to stop it: ${idea.text}\nIt rests on this, which is true: ${piece?.text ?? ""}`;
  if (idea && body.made) return `This happens in this reply: ${idea.text}`;
  if (!idea || !piece) return "";
  return `This happens in this reply: ${idea.text}\nIt rests on this, which is true: ${piece.text}`;
}

export interface HappensLine {
  eventId: number;
  /** The block the narrator is given. */
  text: string;
  /** The event alone, as the reader of the reply is told it. */
  idea: string;
  /** Set when it follows from a secret that came out, which waits for nothing else. */
  exposed: boolean;
}

/**
 * What the narrator is to bring into the reply of this turn, if anything.
 * Another version of the same reply is told the same thing again.
 */
export function happensFor(world: WorldDb, storyId: number, turnId: number, tuning: HeadsTuning): HappensLine | null {
  if (!tuning.on) return null;
  const ledger = world.rules.open;
  const line = (entry: Entry<EventBody>): HappensLine | null => {
    const idea = entry.body.chosen === null ? undefined : entry.body.ideas[entry.body.chosen];
    const note = noteOf(entry.body);
    return idea && note ? { eventId: entry.id, text: `<happens>\n${note}\n</happens>`, idea: idea.text, exposed: entry.body.exposed === true } : null;
  };
  const before = ledger.list(GIVEN, { storyId, turnId }).at(-1);
  if (before?.refId != null) {
    const entry = ledger.get<EventBody>(before.refId, EVENT);
    return entry?.live ? line(entry) : null;
  }
  const all = courseOf(world, storyId, tuning).events.filter((e) => e.state === "waiting" && (e.entry.turnId ?? 0) < turnId);
  const waiting = all.find((e) => e.entry.body.exposed) ?? all[0];
  return waiting ? line(waiting.entry) : null;
}

/** Write down that the narrator was given this with the reply of this turn. Once per turn. */
export function recordGiven(ledger: Ledger, storyId: number, turnId: number, eventId: number): void {
  if (ledger.list(GIVEN, { storyId, turnId }).some((g) => g.refId === eventId)) return;
  ledger.add({ kind: GIVEN, storyId, turnId, refId: eventId, body: {} });
}

/** What the narrator was asked to bring into the reply of this turn, for whoever reads that reply. */
export function askedOf(ledger: Ledger, storyId: number, turnId: number): { eventId: number; idea: string } | null {
  const given = ledger.list(GIVEN, { storyId, turnId }).at(-1);
  if (given?.refId == null) return null;
  const entry = ledger.get<EventBody>(given.refId, EVENT);
  const idea = entry?.live && entry.body.chosen !== null ? entry.body.ideas[entry.body.chosen] : undefined;
  return idea ? { eventId: given.refId, idea: idea.text } : null;
}

/** Whether the reply showed it. Belongs to that reading of the reply. */
export function recordResult(ledger: Ledger, r: { storyId: number; turnId: number; runId: number; eventId: number; shown: boolean; quote: string }): void {
  ledger.add({ kind: RESULT, storyId: r.storyId, turnId: r.turnId, runId: r.runId, refId: r.eventId, body: { shown: r.shown, quote: r.quote } satisfies ResultBody });
}

/** What the reader of this turn's reply said of it: shown, not shown, or null when nobody has said. */
export function shownAt(ledger: Ledger, storyId: number, turnId: number, eventId: number): boolean | null {
  const said = ledger.list<ResultBody>(RESULT, { storyId, turnId }).filter((r) => r.refId === eventId).at(-1);
  return said ? said.body.shown : null;
}

/**
 * Every reply that showed what a head had brought in, with the words that showed
 * it. A thing is shown once, so it is in one reply only.
 */
export function shownIn(world: WorldDb, storyId: number): { turnId: number; eventId: number; head: HeadName; quote: string }[] {
  const ledger = world.rules.open;
  const events = new Map(ledger.list<EventBody>(EVENT, { storyId }).map((e) => [e.id, e]));
  const out: { turnId: number; eventId: number; head: HeadName; quote: string }[] = [];
  const seen = new Set<number>();
  for (const r of ledger.list<ResultBody>(RESULT, { storyId })) {
    if (!r.body.shown || !r.body.quote || r.refId === null || r.turnId === null || seen.has(r.refId)) continue;
    const event = events.get(r.refId);
    if (!event || event.body.chosen === null) continue;
    seen.add(r.refId);
    out.push({ turnId: r.turnId, eventId: event.id, head: event.body.head, quote: r.body.quote });
  }
  return out;
}

/**
 * What a head made up from nothing and the story has shown, oldest first. Its
 * note is gone after the reply it was told in; this is how it stays so.
 */
export function madeTrue(world: WorldDb, storyId: number): string[] {
  const ledger = world.rules.open;
  const shown = new Set(ledger.list<ResultBody>(RESULT, { storyId }).flatMap((r) => (r.body.shown && r.refId !== null ? [r.refId] : [])));
  return ledger.list<EventBody>(EVENT, { storyId }).flatMap((e) => {
    const idea = e.body.made === true && e.body.chosen !== null && shown.has(e.id) ? e.body.ideas[e.body.chosen] : undefined;
    return idea ? [idea.text] : [];
  });
}

/** Say what you made of something a head brought in, or with null take that back. */
export function setVerdict(world: WorldDb, storyId: number, eventId: number, verdict: HeadVerdict | null): void {
  const ledger = world.rules.open;
  const entry = ledger.get<EventBody>(eventId, EVENT);
  if (!entry || entry.storyId !== storyId) throw new UserError("That is no longer part of the story.");
  if (verdict !== null && verdict !== "good" && verdict !== "stale" && verdict !== "too_much") throw new UserError("Choose Good, Stale or Too much.");
  for (const old of ledger.list(VERDICT, { storyId, refId: eventId })) ledger.remove(old.id);
  if (verdict !== null) ledger.add({ kind: VERDICT, storyId, refId: eventId, body: { verdict } });
}

// ---- what a head needs to know about the moment -------------------------------------

/** Everything about the moment that a head is told, apart from its pieces and the passage. */
export function momentOf(world: WorldDb, storyId: number, tuning: HeadsTuning): Pick<HeadAsk, "scene" | "present" | "playerName" | "recent"> {
  const story = world.getStory(storyId);
  const scene = world.listScenes(storyId).at(-1);
  const present = scene ? world.listCast(scene.id).filter((m) => m.present).map((m) => nameOf(world, m.personId)) : [];
  return {
    scene: { place: scene?.place ?? "", storyTime: scene?.storyTime ?? "" },
    present,
    playerName: story ? nameOf(world, story.player_id) : "",
    recent: recentBeats(courseOf(world, storyId, tuning)),
  };
}

// ---- what the screen is told ---------------------------------------------------------

const SHOWN_EVENTS = 6;
const SHOWN_MARKS = 8;
/** Fewer fresh pieces than this, for either head, and the screen says so. */
export const LOW_MATERIAL = 3;

function toEvent(e: EventState, redone: ReadonlySet<number>): HeadEvent {
  const b = e.entry.body;
  return {
    id: e.entry.id,
    head: b.head,
    turnId: e.entry.turnId ?? 0,
    replyNo: e.at + 1,
    state: e.state,
    luck: b.luck,
    pieces: b.pieces,
    ideas: b.ideas,
    made: b.made === true,
    redone: redone.has(e.entry.id),
    draw: b.draw,
    note: noteOf(b),
    quote: e.quote,
    verdict: e.verdict,
  };
}

export function headsNow(world: WorldDb, storyId: number, tuning: HeadsTuning, enabled: Record<HeadName, boolean>, working: boolean): HeadsNow {
  const c = courseOf(world, storyId, tuning);
  const { used, away } = taken(world, storyId, c);
  const count = (keys: string[]): { fresh: number; used: number; away: number } => ({
    fresh: keys.filter((k) => !used.has(k) && !away.has(k)).length,
    used: keys.filter((k) => used.has(k) && !away.has(k)).length,
    away: keys.filter((k) => away.has(k)).length,
  });
  const earned = earnedNow(world, storyId);
  const evilKeys = [...listBlades(world.rules.open).map((b) => `blade:${b.id}`), ...earned.filter((e) => e.answer === "yes").map((e) => `earned:${e.entryId}`)];
  const chaosKeys = listCards(world.rules.open).map((card) => `chance:${card.id}`);
  const material = { evil: count(evilKeys), chaos: count(chaosKeys) };
  const pending = c.events.some((e) => e.state === "waiting" || e.state === "told");
  const on = tuning.on;
  const evilOn = on && enabled.evil;
  const chaosOn = on && enabled.chaos;
  const redone = new Set(world.rules.open.list(REDONE, { storyId }).flatMap((r) => r.refId ?? []));
  const countdown = (head: HeadName, awake: boolean, scores: (number | null)[], wait: number): HeadCount => {
    const { run, resting } = c.counts[head];
    return {
      enabled: awake,
      score: scores.findLast((x) => x !== null) ?? null,
      held: Math.min(wait, Math.max(0, run - 1)),
      resting,
      state: !awake ? "off" : pending ? "waiting" : resting > 0 ? "resting" : run > 0 ? "counting" : "watching",
    };
  };
  return {
    tuning,
    tension: c.marks.slice(-SHOWN_MARKS),
    going: c.going.slice(-SHOWN_MARKS),
    evil: { ...countdown("evil", evilOn, c.going.map((g) => g.score), tuning.evilWait), lastRoll: c.lastRoll },
    chaos: countdown("chaos", chaosOn, c.marks.map((m) => m.score), tuning.chaosWait),
    events: c.events.slice(-SHOWN_EVENTS).reverse().map((e) => toEvent(e, redone)),
    earned: earned.map(({ entryId: _entryId, ...e }) => e),
    material: { ...material, low: (evilOn && material.evil.fresh < LOW_MATERIAL) || (chaosOn && material.chaos.fresh < LOW_MATERIAL) },
    working,
  };
}

/** A head's name as people read it. */
export function headLabel(head: HeadName): string {
  return HEAD_LABEL[head];
}
