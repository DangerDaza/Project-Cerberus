// Quests: what is owed, promised and aimed for.
//
// A quest is not a list of its own. It is a note in memory that is marked as a
// debt, a promise or a goal, with any later notes about the same matter. So a
// quest has a quote behind it like every other note, Undo takes it back with
// the reply it came from, and what you change by hand stays yours.
//
// Three rules:
//
//   1. The story never closes a quest. When a reply shows one finished, the
//      reader of the reply reports it with the line that shows it, and the app
//      asks. Nothing is ended until someone says yes. Every other note that a
//      reply makes untrue is ended at once and quietly, as before.
//   2. While a quest waits for its answer it still stands. The narrator is
//      handed the note together with the line that may have settled it, so a
//      paid debt is not asked for again, and an unpaid one is not forgotten.
//   3. A yes belongs to the reply that showed the ending. Undo that reply and
//      the quest is open again, with nothing asked.
//   4. A no is remembered. The line that was turned down did not finish the
//      quest, however it read: the reader of later replies is shown it and may
//      not raise it again, and the narrator is told the quest still stands.
//   5. A quest that someone only says is finished is asked about too, and the
//      question says whose word it rests on. The narrator is not told to go by
//      it: a word is not what the story has shown.

import {
  MAX_QUEST_TEXT,
  QUEST_KINDS,
  type Quest,
  type QuestEnd,
  type QuestKind,
  type QuestNote,
  type QuestOffer,
  type QuestsNow,
} from "../../shared/rules.ts";
import type { Fact } from "../../shared/types.ts";
import type { Entry } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { words } from "../memory/words.ts";

const OFFER = "quest_offer";
const ANSWER = "quest_answer";
const CLOSE = "quest_close";

interface OfferBody {
  questId: number;
  how: QuestEnd;
  quote: string;
  reason: string;
  messageId: number | null;
  at: string;
  /** Who says so, when nothing was shown. Left out when the story showed it. */
  saidBy?: string;
}

interface AnswerBody {
  yes: boolean;
  /** The notes a yes ended, so that opening the quest again can find them. */
  factIds: number[];
  /** Set when a yes was taken back by hand. */
  reopened?: boolean;
}

interface CloseBody {
  questId: number;
  how: QuestEnd;
  note: string;
  at: string;
  factIds: number[];
}

export function isQuestKind(v: unknown): v is QuestKind {
  return typeof v === "string" && (QUEST_KINDS as readonly string[]).includes(v);
}

// ---- telling a quest by its words ------------------------------------------------

// Said as over, said as never so, or only asked about: none of these is open.
const NOT_OPEN =
  /\bno longer\b|\bnot\b|\bnever\b|\bnothing\b|n't\b|\bpaid off\b|\bpaid back\b|\brepaid\b|\bkept (?:his|her|their|my|the|that) (?:promise|word)\b|\bbroke (?:his|her|their|my|the|that) (?:promise|word)\b|\basks?\b|\basked\b|\bwhether\b|\bhow much\b|\bwonders?\b|\bwondered\b|\?/i;
const DEBT = /\bowes?\b|\bis owed\b|\bare owed\b|\bin debt to\b|\bagreed to pay\b/i;
const PROMISE = /\bpromised\b|\bpromises\b|\bhas promised\b|\bgave (?:his|her|their|my) word\b|\bswore to\b|\bvowed to\b/i;

/**
 * A debt or a promise that says so in plain words. This is the floor under the
 * reader of the reply: a note that says someone owes or promised is a quest
 * whether or not the reader marked it. A goal has no such words, so goals rest
 * on the reader alone.
 */
export function questKindFromWords(text: string): QuestKind | "" {
  if (NOT_OPEN.test(text)) return "";
  if (DEBT.test(text)) return "debt";
  if (PROMISE.test(text)) return "promise";
  return "";
}

// Words that every debt, promise or goal has. They say that it is one, never which one.
const MARKERS = new Set(
  words("owe owes owed owing debt debts promise promised promises swore sworn vowed word mean means meant want wants wanted aim aims aimed intend intends intended plans planned hopes hoped still"),
);

/** The words of people's names, as `sameMatter` wants them. */
export function nameWords(people: readonly { name: string }[]): Set<string> {
  return new Set(people.flatMap((p) => words(p.name)));
}

/**
 * Whether a new note is about the same matter as one that is already open.
 * Two things must hold. The people named must not differ: one note may name
 * fewer, never someone else. And what is owed, promised or aimed for must be
 * the same in most of its words, counted on the shorter of the two, with the
 * names and the words every debt or promise has left out. So two debts
 * between the same two people stay two, and a debt said again with a new sum
 * stays one.
 *
 * It only catches a matter said again in other words; whether a changed state
 * belongs to an open quest is for the reader of the reply to say.
 */
export function sameMatter(a: string, b: string, names: ReadonlySet<string> = new Set()): boolean {
  const split = (text: string): { who: Set<string>; what: Set<string> } => {
    const who = new Set<string>();
    const what = new Set<string>();
    for (const w of words(text)) {
      if (names.has(w)) who.add(w);
      else if (!MARKERS.has(w)) what.add(w);
    }
    return { who, what };
  };
  const one = split(a);
  const two = split(b);
  const [fewer, more] = one.who.size <= two.who.size ? [one.who, two.who] : [two.who, one.who];
  for (const w of fewer) if (!more.has(w)) return false;
  if (one.what.size === 0 || two.what.size === 0) return false;
  let shared = 0;
  for (const w of one.what) if (two.what.has(w)) shared += 1;
  return shared / Math.min(one.what.size, two.what.size) >= 0.6;
}

// ---- reading -------------------------------------------------------------------

/** Leave out what an earlier reading of this same reply did: it is being read again. */
export interface QuestView {
  turnId: number;
  ignoreRuns: ReadonlySet<number>;
}

interface Built extends Quest {
  /** The notes about it that still stand. */
  standingIds: number[];
  /** The lines that raised the question and were answered no, oldest first. */
  turnedDown: string[];
}

function build(world: WorldDb, storyId: number, view?: QuestView): Built[] {
  let facts = world.memory.listFacts({ storyId }).filter((f) => f.quest !== "");
  // An ending made by an earlier reading of this same reply does not count yet either.
  const unended = new Set<number>();
  if (view) {
    facts = facts.filter((f) => f.source?.turnId !== view.turnId);
    for (const f of world.memory.factsEndedBy(view.turnId)) unended.add(f.id);
  }
  const byId = new Map(facts.map((f) => [f.id, f]));
  const rootOf = (f: Fact): number => {
    let at = f;
    const seen = new Set<number>();
    while (at.questOf !== null && !seen.has(at.id)) {
      const next = byId.get(at.questOf);
      if (!next) break;
      seen.add(at.id);
      at = next;
    }
    return at.id;
  };
  const groups = new Map<number, Fact[]>();
  for (const f of facts) {
    const root = rootOf(f);
    const list = groups.get(root) ?? [];
    list.push(f);
    groups.set(root, list);
  }

  const ledger = world.rules.open;
  const skip = (e: Entry<unknown>): boolean => e.runId !== null && view?.ignoreRuns.has(e.runId) === true;
  const offers = ledger.list<OfferBody>(OFFER, { storyId }).filter((e) => !skip(e));
  const answers = new Map<number, Entry<AnswerBody>>();
  for (const a of ledger.list<AnswerBody>(ANSWER, { storyId })) if (a.refId !== null && !skip(a)) answers.set(a.refId, a);
  const closes = ledger.list<CloseBody>(CLOSE, { storyId });

  const out: Built[] = [];
  for (const [rootId, members] of [...groups].sort((a, b) => a[0] - b[0])) {
    const root = byId.get(rootId)!;
    if (root.quest === "") continue;
    const stands = (f: Fact): boolean => f.ended === null || unended.has(f.id);
    const standing = members.filter(stands);
    const head = standing.at(-1) ?? members.at(-1)!;
    const notes: QuestNote[] = members.map((f) => ({
      factId: f.id,
      text: f.text,
      quote: f.source?.quote ?? "",
      sceneSeq: f.source?.sceneSeq ?? 0,
      since: f.since,
      stands: stands(f),
    }));
    const mine = offers.filter((o) => o.body.questId === rootId);
    const turnedDown = mine.filter((o) => answers.get(o.id)?.body.yes === false && o.body.quote.trim() !== "").map((o) => o.body.quote);
    let state: Quest["state"] = "open";
    let closed: Quest["closed"] = null;
    let offer: QuestOffer | null = null;
    if (standing.length > 0) {
      const waiting = mine.filter((o) => !answers.has(o.id)).at(-1);
      if (waiting) offer = toOffer(waiting);
    } else {
      // A yes counts while an ending it made still stands. A note brought back and ended again by hand was not closed by the story.
      const yes = mine.filter((o) => answers.get(o.id)?.body.yes === true && members.some((f) => f.ended?.quote === o.body.quote)).at(-1);
      const byHand = closes.filter((c) => c.body.questId === rootId).at(-1);
      if (yes) {
        state = yes.body.how;
        closed = { quote: yes.body.quote, reason: yes.body.reason, at: yes.body.at, by: "story" };
      } else if (byHand) {
        state = byHand.body.how;
        closed = { quote: "", reason: byHand.body.note, at: byHand.body.at, by: "player" };
      } else {
        state = "ended";
        closed = { quote: head.ended?.quote ?? "", reason: head.ended?.reason ?? "", at: head.ended?.until ?? "", by: head.ended?.origin === "player" ? "player" : "story" };
      }
    }
    out.push({
      id: rootId,
      kind: root.quest,
      text: head.text,
      aboutIds: [...new Set((standing.length > 0 ? standing : members).flatMap((f) => f.aboutIds))],
      saidById: head.saidById,
      origin: root.origin,
      notes,
      state,
      closed,
      offer,
      standingIds: standing.map((f) => f.id),
      turnedDown,
    });
  }
  return out;
}

function toOffer(e: Entry<OfferBody>): QuestOffer {
  return { id: e.id, how: e.body.how, quote: e.body.quote, reason: e.body.reason, messageId: e.body.messageId, at: e.body.at, saidBy: e.body.saidBy ?? "" };
}

function toQuest(b: Built): Quest {
  const { standingIds: _standing, turnedDown: _turnedDown, ...quest } = b;
  return quest;
}

/** Every quest of a story: the open ones and the closed ones, oldest first. */
export function listQuests(world: WorldDb, storyId: number): Quest[] {
  return build(world, storyId).map(toQuest);
}

/** What the play screen is told: how many are open, and which are waiting for an answer. */
export function questsNow(world: WorldDb, storyId: number): QuestsNow {
  const all = build(world, storyId);
  const asking = all
    .filter((q) => q.offer !== null)
    .sort((a, b) => a.offer!.id - b.offer!.id)
    .map((q) => ({ quest: toQuest(q), offer: q.offer! }));
  return { open: all.filter((q) => q.state === "open").length, asking };
}

/** An open quest as the reader of a reply is shown it. */
export interface OpenQuest {
  /** The id of its first note. The reader answers with this number. */
  id: number;
  kind: QuestKind;
  /** How it stands now. */
  text: string;
  /** Other notes about it that still stand. */
  also: string[];
  /** Every note of it that still stands. The reader may name any of them. */
  memberIds: number[];
  /** The story has already shown it over, and the answer is awaited. It is not asked about twice. */
  waiting: boolean;
  /** The lines that raised the question before and were answered no, newest last. None of them may raise it again. */
  turnedDown: string[];
}

/** How many turned-down lines the reader of a reply is shown for one quest. The newest count. */
export const MAX_TURNED_DOWN_SHOWN = 3;

/** How many open quests the reader of a reply is shown. The newest come first when there are more. */
export const MAX_OPEN_SHOWN = 40;

/** The quests that are open as one reply is read, without what an earlier reading of that reply did. */
export function openQuests(world: WorldDb, storyId: number, view: QuestView): OpenQuest[] {
  return build(world, storyId, view)
    .filter((q) => q.state === "open")
    .slice(-MAX_OPEN_SHOWN)
    .map((q) => {
      const texts = q.notes.filter((n) => n.stands).map((n) => n.text);
      return { id: q.id, kind: q.kind, text: q.text, also: texts.slice(0, -1), memberIds: q.standingIds, waiting: q.offer !== null, turnedDown: q.turnedDown };
    });
}

/**
 * For the narrator: the notes of quests that are waiting for an answer, each
 * with the line that may have settled it. Only what the story showed: when
 * the question rests on someone's word, that word is on record as a claim
 * and the narrator is told nothing more.
 */
export function waitingProof(world: WorldDb, storyId: number): Map<number, string> {
  const out = new Map<number, string>();
  for (const q of build(world, storyId)) {
    if (!q.offer || q.offer.saidBy !== "") continue;
    for (const id of q.standingIds) out.set(id, q.offer.quote);
  }
  return out;
}

/**
 * For the narrator: the notes of open quests that were asked about and
 * answered no, each with the newest line that was turned down. That line is
 * still in the story and still reads as an ending, so the narrator is told
 * that it was not one.
 */
export function ruledOpen(world: WorldDb, storyId: number): Map<number, string> {
  const out = new Map<number, string>();
  for (const q of build(world, storyId)) {
    const last = q.turnedDown.at(-1);
    if (q.state !== "open" || q.offer || last === undefined) continue;
    for (const id of q.standingIds) out.set(id, last);
  }
  return out;
}

// ---- the story shows one over ----------------------------------------------------

/**
 * The reader of a reply found a quest finished. Nothing is closed: the offer
 * is written down for someone to answer. Returns whether it was written.
 */
export function offerEnd(
  world: WorldDb,
  e: {
    storyId: number;
    questId: number;
    how: QuestEnd;
    quote: string;
    reason: string;
    messageId: number | null;
    at: string;
    runId: number;
    turnId: number;
    ignoreRuns: ReadonlySet<number>;
    /** Who says it is finished, when the story only has someone saying so. */
    saidBy?: string;
  },
): boolean {
  const quest = build(world, e.storyId, { turnId: e.turnId, ignoreRuns: e.ignoreRuns }).find((q) => q.id === e.questId);
  if (!quest || quest.state !== "open" || quest.offer !== null) return false;
  // The same line does not ask twice, whoever reads it.
  if (quest.turnedDown.some((t) => sameLine(t, e.quote))) return false;
  const saidBy = e.saidBy?.trim() ?? "";
  // After a no, a finish that rests on someone's word does not ask again.
  if (saidBy !== "" && quest.turnedDown.length > 0) return false;
  world.rules.open.add({
    kind: OFFER,
    storyId: e.storyId,
    runId: e.runId,
    body: { questId: e.questId, how: e.how, quote: e.quote, reason: e.reason.slice(0, 300), messageId: e.messageId, at: e.at, ...(saidBy ? { saidBy } : {}) } satisfies OfferBody,
  });
  return true;
}

/** Whether two quoted lines are the same line, whatever the spacing, the case or the quote marks. */
export function sameLine(a: string, b: string): boolean {
  const flat = (s: string): string => words(s).join(" ");
  const x = flat(a);
  return x !== "" && x === flat(b);
}

function requireOffer(world: WorldDb, storyId: number, offerId: number): { offer: Entry<OfferBody>; quest: Built } {
  const offer = world.rules.open.get<OfferBody>(offerId, OFFER);
  const quest = offer && offer.live && offer.storyId === storyId ? build(world, storyId).find((q) => q.offer?.id === offerId) : undefined;
  if (!offer || !quest) throw new UserError("That question is no longer open. The reply that raised it may have been taken back.", 409);
  return { offer, quest };
}

/**
 * The answer to an offer. A yes ends the quest's notes with the line that
 * showed it, and the ending belongs to the same reply as the line. A no leaves
 * everything as it was, and the same line does not ask again.
 */
export function answerOffer(world: WorldDb, storyId: number, offerId: number, yes: boolean): void {
  const { offer, quest } = requireOffer(world, storyId, offerId);
  world.db.transaction(() => {
    const factIds = yes ? quest.standingIds : [];
    for (const factId of factIds) {
      world.memory.endFact({
        factId,
        runId: offer.runId,
        messageId: offer.body.messageId,
        until: offer.body.at,
        reason: offer.body.reason || (offer.body.how === "done" ? "Done." : "It fell through."),
        quote: offer.body.quote,
        origin: "notes",
      });
    }
    world.rules.open.add({ kind: ANSWER, storyId, refId: offer.id, runId: offer.runId, body: { yes, factIds } satisfies AnswerBody });
  });
}

// ---- by hand -------------------------------------------------------------------

function requireQuest(world: WorldDb, storyId: number, questId: number): Built {
  const quest = build(world, storyId).find((q) => q.id === questId);
  if (!quest) throw new UserError("That quest doesn't exist.", 404);
  return quest;
}

/** A waiting offer is answered no when the quest is settled some other way. */
function setAside(world: WorldDb, storyId: number, quest: Built): void {
  if (!quest.offer) return;
  const offer = world.rules.open.get<OfferBody>(quest.offer.id, OFFER);
  if (offer) world.rules.open.add({ kind: ANSWER, storyId, refId: offer.id, runId: offer.runId, body: { yes: false, factIds: [] } satisfies AnswerBody });
}

/** Write a quest down by hand. It is a note in memory like any other, known to those who are here. */
export function addQuest(world: WorldDb, storyId: number, input: { kind: unknown; text: unknown }): number {
  if (!isQuestKind(input.kind)) throw new UserError("Say whether it is a debt, a promise or a goal.");
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (!text) throw new UserError("Write what is owed, promised or aimed for.");
  if (text.length > MAX_QUEST_TEXT) throw new UserError(`Keep it under ${MAX_QUEST_TEXT} characters.`);
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist.", 404);
  const scene = world.currentScene(storyId);
  const people = world.listPeople();
  const flat = text.toLowerCase();
  const named = people.filter((p) => p.name.trim() && flat.includes(p.name.trim().toLowerCase()));
  const present = scene
    ? world
        .listCast(scene.id)
        .filter((c) => c.present)
        .map((c) => c.personId)
    : [];
  return world.memory.addFact({
    storyId,
    sceneId: scene?.id ?? null,
    runId: null,
    messageId: null,
    text,
    about: named.map((p) => p.name),
    aboutIds: named.map((p) => p.id),
    knowerIds: [...new Set([story.player_id, ...present])],
    quote: "",
    since: scene?.storyTime ?? "",
    origin: "player",
    quest: input.kind,
  });
}

/** Change a quest's words, its kind, or both. The words changed are those of the note it now stands on. */
export function changeQuest(world: WorldDb, storyId: number, questId: number, input: { kind?: unknown; text?: unknown }): void {
  const quest = requireQuest(world, storyId, questId);
  world.db.transaction(() => {
    if (input.kind !== undefined) {
      if (!isQuestKind(input.kind)) throw new UserError("Say whether it is a debt, a promise or a goal.");
      for (const n of quest.notes) world.memory.setQuest(n.factId, input.kind, n.factId === quest.id ? null : quest.id);
    }
    if (input.text !== undefined) {
      const text = typeof input.text === "string" ? input.text.trim() : "";
      if (!text) throw new UserError("Write what is owed, promised or aimed for.");
      if (text.length > MAX_QUEST_TEXT) throw new UserError(`Keep it under ${MAX_QUEST_TEXT} characters.`);
      const headId = quest.standingIds.at(-1) ?? quest.notes.at(-1)!.factId;
      const head = world.memory.getFact(headId);
      if (head && head.text !== text) {
        world.memory.updateFact(head.id, { text, about: head.about, aboutIds: head.aboutIds, knowerIds: head.knowerIds, since: head.since, pinned: head.pinned });
      }
    }
  });
}

/** Close a quest by hand, as done or as fallen through. */
export function closeQuest(world: WorldDb, storyId: number, questId: number, input: { how: unknown; note: unknown }): void {
  const quest = requireQuest(world, storyId, questId);
  if (quest.state !== "open") throw new UserError("That quest is closed already.");
  const how: QuestEnd = input.how === "failed" ? "failed" : "done";
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 300) : "";
  const at = world.currentScene(storyId)?.storyTime ?? "";
  world.db.transaction(() => {
    setAside(world, storyId, quest);
    for (const factId of quest.standingIds) {
      world.memory.endFact({ factId, runId: null, messageId: null, until: at, reason: note || (how === "done" ? "Marked done by hand." : "Marked as fallen through by hand."), quote: "", origin: "player" });
    }
    world.rules.open.add({ kind: CLOSE, storyId, body: { questId, how, note, at, factIds: quest.standingIds } satisfies CloseBody });
  });
}

/** Open a closed quest again. Only the notes that its closing ended come back. */
export function reopenQuest(world: WorldDb, storyId: number, questId: number): void {
  const quest = requireQuest(world, storyId, questId);
  if (quest.state === "open") throw new UserError("That quest is open.");
  const ledger = world.rules.open;
  world.db.transaction(() => {
    const back = new Set<number>();
    for (const o of ledger.list<OfferBody>(OFFER, { storyId })) {
      if (o.body.questId !== questId) continue;
      for (const a of ledger.list<AnswerBody>(ANSWER, { refId: o.id })) {
        if (!a.body.yes) continue;
        for (const id of a.body.factIds) back.add(id);
        ledger.setBody(a.id, { yes: false, factIds: [], reopened: true } satisfies AnswerBody);
      }
    }
    for (const c of ledger.list<CloseBody>(CLOSE, { storyId })) {
      if (c.body.questId !== questId) continue;
      for (const id of c.body.factIds) back.add(id);
      ledger.remove(c.id);
    }
    // Ended some other way: the newest note is the one to bring back.
    if (back.size === 0) back.add(quest.notes.at(-1)!.factId);
    for (const id of back) world.memory.reopenFact(id);
  });
}

/** Take a quest off the list. Its notes stay in memory as plain notes. */
export function dropQuest(world: WorldDb, storyId: number, questId: number): void {
  const quest = requireQuest(world, storyId, questId);
  world.db.transaction(() => {
    setAside(world, storyId, quest);
    for (const n of quest.notes) world.memory.setQuest(n.factId, "");
  });
}
