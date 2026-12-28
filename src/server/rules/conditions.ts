// Conditions: what a person must do and cannot do for now.
//
// The app keeps them and decides which one gets to act. The narrator is never
// handed a ranked list to sort out by itself: it is told the result, as plain
// rules of behaviour, without the name of the condition or the reason for it.

import {
  MAX_ALWAYS_ON,
  MAX_TEMPORARY,
  RANK_ORDER,
  type Condition,
  type ConditionCard,
  type ConditionEnding,
  type ConditionInput,
  type ConditionRank,
  type Seen,
} from "../../shared/rules.ts";
import { isLater } from "../../shared/time.ts";
import type { Entry, Ledger } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";

const CONDITION = "condition";
const CONDITION_END = "condition_end";
const CONDITION_NAME = "condition_name";

interface ConditionBody extends ConditionCard {
  cause: string;
  target: string;
  how: string;
  strength: 1 | 2 | 3;
  seen: Seen;
  since: string;
  origin: Condition["origin"];
}

interface EndingBody extends ConditionEnding {
  messageId: number | null;
}

/** A name one line of a story gave a card in place of the one it had: for a card that counts levels in its name. */
interface NameBody {
  name: string;
  reason: string;
  until: string;
  messageId: number;
}

const RANKS = new Set<string>(RANK_ORDER);
const SEEN = new Set<string>(["open", "hidden", "sealed"]);

function clean(text: string, max: number): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

/** Checks a card that came from outside and puts it in shape. Throws in plain words if it cannot be used. */
export function checkConditionInput(raw: ConditionInput): ConditionInput {
  const name = clean(raw.name, 40);
  if (!name) throw new UserError("Give the condition a name.");
  if (!RANKS.has(raw.rank)) throw new UserError("Choose what kind of condition it is.");
  const always = raw.rank === "always";
  const card: ConditionInput = {
    name,
    rank: raw.rank,
    must: always ? "" : clean(raw.must, 200),
    cant: always ? "" : clean(raw.cant, 200),
    endsWhen: always ? "" : clean(raw.endsWhen, 200),
    changes: always ? clean(raw.changes, 240) : "",
    cause: clean(raw.cause, 300),
    target: clean(raw.target, 160),
    how: clean(raw.how, 240),
    strength: raw.strength === 1 || raw.strength === 3 ? raw.strength : 2,
    seen: SEEN.has(raw.seen) ? raw.seen : "open",
    storyId: raw.storyId ?? null,
  };
  if (always && !card.changes) throw new UserError("Say what this always-on condition changes in how they act.");
  if (!always && !card.must && !card.cant) throw new UserError("A condition needs a must, a can't, or both.");
  if (!always && !card.endsWhen) throw new UserError("Say what ends it. A condition with no ending never leaves.");
  return card;
}

function toCondition(e: Entry<ConditionBody>, ending: Entry<EndingBody> | undefined, named?: string): Condition {
  const b = e.body;
  return {
    id: e.id,
    personId: e.personId ?? 0,
    name: named ?? b.name,
    rank: b.rank,
    must: b.must,
    cant: b.cant,
    endsWhen: b.endsWhen,
    changes: b.changes,
    cause: b.cause,
    target: b.target,
    how: b.how,
    strength: b.strength,
    seen: b.seen,
    since: b.since,
    origin: b.origin,
    storyId: e.storyId,
    ended: ending ? { reason: ending.body.reason, quote: ending.body.quote, until: ending.body.until, origin: ending.body.origin } : null,
  };
}

/**
 * The conditions people are under, through one of the two doors. Through the
 * open door, sealed ones are not there at all.
 */
export function listConditions(
  ledger: Ledger,
  opts: {
    personId?: number;
    includeEnded?: boolean;
    /**
     * Read as if these note-taking runs had never happened. Used while a
     * reply's notes are being taken again, when the first reading still counts
     * but is about to be replaced.
     */
    ignoreRuns?: ReadonlySet<number>;
  } = {},
): Condition[] {
  const ignored = (e: { runId: number | null }): boolean => e.runId !== null && opts.ignoreRuns?.has(e.runId) === true;
  const endings = new Map<number, Entry<EndingBody>>();
  for (const end of ledger.list<EndingBody>(CONDITION_END)) {
    if (ignored(end)) continue;
    if (end.refId !== null && !endings.has(end.refId)) endings.set(end.refId, end);
  }
  // A name a line gave a card stands in place of its own. The newest one counts: each was given over the one before.
  const names = new Map<number, string>();
  for (const n of ledger.list<NameBody>(CONDITION_NAME)) if (n.refId !== null) names.set(n.refId, n.body.name);
  return ledger
    .list<ConditionBody>(CONDITION, opts.personId === undefined ? {} : { personId: opts.personId })
    .filter((e) => !ignored(e))
    .map((e) => toCondition(e, endings.get(e.id), names.get(e.id)))
    .filter((c) => opts.includeEnded === true || c.ended === null);
}

/**
 * Whether a condition counts in one story at one moment. What another story
 * did to someone later than this story's clock has not happened here yet, so
 * it is left out, the way it is for places and for news. Three things count
 * everywhere at once: what was given by hand, what was given outside any
 * story, and what has its time in words, because nothing can be held back by
 * a date that is not one.
 */
export function countsAt(c: Pick<Condition, "origin" | "storyId" | "since">, storyId: number | null, clock: string): boolean {
  return c.origin === "player" || c.storyId === null || c.storyId === storyId || !isLater(c.since, clock);
}

export interface GiveOptions {
  personId: number;
  origin: Condition["origin"];
  /** Story time it started, as the scene's clock reads. */
  since: string;
  /** Set when code gave it before a reply was written. */
  turnId?: number | null;
  /** Set when it was read out of a reply. */
  runId?: number | null;
  /** See listConditions. */
  ignoreRuns?: ReadonlySet<number>;
}

/**
 * Put a person under a condition. Given by hand, a breach of the limits is said
 * out loud. Given by the app, it is quietly not given, and null comes back.
 */
export function giveCondition(world: WorldDb, input: ConditionInput, opts: GiveOptions): Condition | null {
  const byHand = opts.origin === "player";
  const refuse = (message: string): null => {
    if (byHand) throw new UserError(message);
    return null;
  };
  const person = world.getPerson(opts.personId);
  if (!person) throw new UserError("That person isn't in this world.", 404);
  const card = checkConditionInput(input);
  if (person.role === "player" && card.rank !== "body") {
    return refuse(
      `${person.name} is a character you play, and the app does not decide how your own character feels. Only conditions of the body, such as Hurt or Exhausted, can be given to them.`,
    );
  }
  // What the player may be told about is only what the player can see, and a
  // refusal is told. So sealed ones are counted only for one that is sealed too.
  // Only what counts in this story by now can stand in the way: someone hurt
  // in June can still be hurt in a story set in March.
  const visible = listConditions(byHand || card.seen !== "sealed" ? world.rules.open : world.rules.all, { personId: person.id, ignoreRuns: opts.ignoreRuns }).filter((c) => countsAt(c, card.storyId ?? null, opts.since));
  if (visible.some((c) => c.name.toLowerCase() === card.name.toLowerCase())) {
    return refuse(`${person.name} is already ${card.name}. The same condition does not stack with itself.`);
  }
  const sameSort = visible.filter((c) => (c.rank === "always") === (card.rank === "always"));
  if (card.rank === "always" && sameSort.length >= MAX_ALWAYS_ON) {
    return refuse(`${person.name} already has ${MAX_ALWAYS_ON} always-on conditions. Take one away first.`);
  }
  if (card.rank !== "always" && sameSort.length >= MAX_TEMPORARY) {
    return refuse(`${person.name} is already under ${MAX_TEMPORARY} conditions. End one first, or they stop being a person and become a list of rules.`);
  }
  const body: ConditionBody = {
    name: card.name,
    rank: card.rank,
    must: card.must,
    cant: card.cant,
    endsWhen: card.endsWhen,
    changes: card.changes,
    cause: card.cause,
    target: card.target,
    how: card.how,
    strength: card.strength,
    seen: card.seen,
    since: opts.since,
    origin: opts.origin,
  };
  const id = world.rules.all.add({
    kind: CONDITION,
    personId: person.id,
    storyId: card.storyId ?? null,
    turnId: opts.turnId ?? null,
    runId: opts.runId ?? null,
    sealed: card.seen === "sealed",
    body,
  });
  const entry = world.rules.all.get<ConditionBody>(id, CONDITION);
  return entry ? toCondition(entry, undefined) : null;
}

/** End a condition. Through the open door a sealed one cannot be found, so it cannot be ended by hand. */
export function endCondition(
  ledger: Ledger,
  conditionId: number,
  ending: ConditionEnding & {
    messageId?: number | null;
    turnId?: number | null;
    runId?: number | null;
    /** See listConditions. */
    ignoreRuns?: ReadonlySet<number>;
  },
): boolean {
  const entry = ledger.get<ConditionBody>(conditionId, CONDITION);
  if (!entry || !entry.live) return false;
  const standingEndings = ledger
    .list<EndingBody>(CONDITION_END, { refId: conditionId })
    .filter((e) => !(e.runId !== null && ending.ignoreRuns?.has(e.runId)));
  if (standingEndings.length > 0) return false;
  const body: EndingBody = {
    reason: clean(ending.reason, 300),
    quote: ending.quote,
    until: ending.until,
    origin: ending.origin,
    messageId: ending.messageId ?? null,
  };
  ledger.add({
    kind: CONDITION_END,
    personId: entry.personId,
    storyId: entry.storyId,
    refId: conditionId,
    turnId: ending.turnId ?? null,
    runId: ending.runId ?? null,
    sealed: entry.sealed,
    body,
  });
  return true;
}

/**
 * Takes back the ending one line of a story made, so that the card stands again as if that line had never ended it.
 * Only an ending that names the line is touched: one made by hand, or read from a reply, stays. Returns whether there
 * was one.
 */
export function unendCondition(ledger: Ledger, conditionId: number, messageId: number): boolean {
  const mine = ledger.list<EndingBody>(CONDITION_END, { refId: conditionId }).filter((e) => e.body.origin === "player" && e.body.messageId === messageId);
  for (const e of mine) ledger.remove(e.id);
  return mine.length > 0;
}

/**
 * Gives a card another name, as one line of a story's doing. It is the same card: everything else of it stays, and the
 * name it had comes back when that line is taken back (`unnameCondition`). For a card that counts levels in its name,
 * as the rule book's Exhaustion does. A card that is gone or has ended is left alone. Returns whether it was named.
 */
export function renameCondition(ledger: Ledger, conditionId: number, to: { name: string; reason: string; until: string; messageId: number }): boolean {
  const entry = ledger.get<ConditionBody>(conditionId, CONDITION);
  const name = clean(to.name, 40);
  if (!entry || !entry.live || !name) return false;
  if (ledger.list<EndingBody>(CONDITION_END, { refId: conditionId }).length > 0) return false;
  // Asked twice by the same line, it is named once.
  const newest = ledger.list<NameBody>(CONDITION_NAME, { refId: conditionId }).at(-1);
  if (newest && newest.body.messageId === to.messageId && newest.body.name === name) return false;
  const body: NameBody = { name, reason: clean(to.reason, 300), until: to.until, messageId: to.messageId };
  ledger.add({ kind: CONDITION_NAME, personId: entry.personId, storyId: entry.storyId, refId: conditionId, sealed: entry.sealed, body });
  return true;
}

/** Takes back the name one line of a story gave a card: it has the name it had before that line. Returns whether there was one. */
export function unnameCondition(ledger: Ledger, conditionId: number, messageId: number): boolean {
  const mine = ledger.list<NameBody>(CONDITION_NAME, { refId: conditionId }).filter((e) => e.body.messageId === messageId);
  for (const e of mine) ledger.remove(e.id);
  return mine.length > 0;
}

/** Take a condition away as if it had never been given. */
export function removeCondition(ledger: Ledger, conditionId: number): boolean {
  if (!ledger.get<ConditionBody>(conditionId, CONDITION)) return false;
  return ledger.remove(conditionId);
}

// ---- which one wins ---------------------------------------------------------------

/** Where one person stands: what acts, what waits, and everything that holds them back. */
export interface Standing {
  /** The one condition whose "must" applies in this scene. */
  acting: Condition | null;
  /** Conditions whose "must" waits. Their "can't" still counts. */
  waiting: Condition[];
  /** Always-on conditions, which change how everything else comes out. */
  always: Condition[];
}

/** "Vengeful beats Frightened" for one person: the first name goes before the second, whatever their kinds. */
export type Beats = readonly (readonly [string, string])[];

function rankIndex(rank: ConditionRank): number {
  return RANK_ORDER.indexOf(rank);
}

/**
 * Decide which condition acts. Body before danger, danger before drive, drive
 * before feeling. Ties go to the stronger one, then to the one that has waited
 * longest. A person's own exceptions come before all of that.
 */
export function standing(conditions: readonly Condition[], beats: Beats = []): Standing {
  const live = conditions.filter((c) => c.ended === null);
  const always = live.filter((c) => c.rank === "always");
  const temporary = live.filter((c) => c.rank !== "always");
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  const before = (a: Condition, b: Condition): number => {
    for (const [first, then] of beats) {
      if (same(a.name, first) && same(b.name, then)) return -1;
      if (same(b.name, first) && same(a.name, then)) return 1;
    }
    return rankIndex(a.rank) - rankIndex(b.rank) || b.strength - a.strength || a.id - b.id;
  };
  const ordered = [...temporary].sort(before);
  // A "must" needs something to do. One that only forbids never acts.
  const acting = ordered.find((c) => c.must.trim().length > 0) ?? null;
  return { acting, waiting: ordered.filter((c) => c !== acting), always };
}

// ---- what the narrator is told ----------------------------------------------------

/** A card's words as they go into a line. The first letter is left alone: it may begin a name. */
function words(text: string): string {
  return text.trim().replace(/[.]+$/, "");
}

function about(c: Condition): string {
  return c.target.trim() ? ` (this is about: ${c.target.trim()})` : "";
}

const HOW_OFTEN: Record<1 | 2 | 3, string> = { 1: "Often", 2: "Nearly always", 3: "Always" };

/**
 * One person's lines for the narrator: rules of behaviour only. No condition
 * is named and no cause is given, so the narrator cannot leak a reason it was
 * never told.
 */
export function standingLines(name: string, s: Standing, isPlayer: boolean): string[] {
  const out: string[] = [];
  if (s.acting && !isPlayer) {
    const c = s.acting;
    let line = `- Must, once in this scene and only if it has not been done in it already: ${words(c.must)}${about(c)}.`;
    if (c.how.trim()) line += ` How ${name} does it: ${words(c.how)}.`;
    if (c.strength === 3) line += " It is close to all they can think about.";
    out.push(line);
  }
  for (const c of [s.acting, ...s.waiting]) {
    if (!c || !c.cant.trim()) continue;
    out.push(`- Cannot: ${words(c.cant)}${about(c)}.`);
  }
  if (!isPlayer) {
    for (const c of s.always) {
      let line = `- ${HOW_OFTEN[c.strength]}: ${words(c.changes)}${about(c)}.`;
      if (c.how.trim()) line += ` How ${name} does it: ${words(c.how)}.`;
      out.push(line);
    }
  }
  return out;
}

export interface ConditionLines {
  /** Everything, as the narrator is sent it. */
  text: string;
  /** The same without anything sealed, as the screen may show it. Empty if nothing is left. */
  shown: string;
}

/**
 * The block the narrator is given for the people in the scene. Two renderings
 * are made at once: what is sent, and what the screen may show of it.
 */
export function conditionLines(
  people: readonly { id: number; name: string }[],
  conditions: readonly Condition[],
  playerId: number,
  beatsOf: (personId: number) => Beats = () => [],
): ConditionLines {
  const render = (visible: readonly Condition[]): string => {
    const blocks: string[] = [];
    for (const p of people) {
      const mine = visible.filter((c) => c.personId === p.id);
      if (mine.length === 0) continue;
      const lines = standingLines(p.name, standing(mine, beatsOf(p.id)), p.id === playerId);
      if (lines.length === 0) continue;
      const who = p.id === playerId ? `${p.name} (the player's character; what their body can and cannot do)` : p.name;
      blocks.push(`${who}:\n${lines.join("\n")}`);
    }
    return blocks.length > 0 ? `<conditions>\n${blocks.join("\n")}\n</conditions>` : "";
  };
  return { text: render(conditions), shown: render(conditions.filter((c) => c.seen !== "sealed")) };
}
