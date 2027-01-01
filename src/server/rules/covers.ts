// What a person hides, and what they say instead.
//
// The narrator is never told that anyone lies. It is told what one person
// answers on one matter, and nothing of what is really so: it cannot confess,
// hint at or smirk about a truth it was never given. On every other subject
// that person is played from their card, so there is nothing to lie about.
// The four questions a careful liar asks are answered by how this is built:
//
//   1. Would the truth hurt them? Only on the matters listed. Nothing else is
//      touched, so nothing else gets a lie.
//   2. Could the asker see or check it right now? Then they own up to the
//      harmless part and no more. (A clumsy or cornered one does not.)
//   3. Does it clash with what they said before? There is one answer per
//      matter, and anything they add to it is written down and kept to.
//   4. Can they leave it out? They never raise it, and say nothing of it
//      until they are asked outright.
//
// After each reply a reader that may know the truth checks what was said
// about each matter against the answer: told, added to, strayed from, or out.
//
// Because the narrator is never told what is really so, it cannot be left to
// decide what there is to find. So that is written down beforehand: what can
// be found, where, and the ordinary explanation anyone would give for it.
// The narrator is told of one only when the story is at that place. Where
// nothing is written, nothing turns up: while the person is away, nobody
// present can settle the matter either way. Proof is a thing to find that has
// no ordinary explanation, and finding it is what brings the truth out.

import {
  LIAR_SKILLS,
  MAX_CLUES,
  MAX_COVERS,
  type Clue,
  type ClueCard,
  type ClueInput,
  type Cover,
  type CoverCard,
  type CoverInput,
  type CoverOut,
  type Doubt,
  type LiarSkill,
  type Telling,
} from "../../shared/rules.ts";
import type { Entry, Ledger } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { words } from "../memory/words.ts";
import { windup } from "./windup.ts";

const COVER = "cover";
const TELLING = "telling";
export const COVER_OUT = "cover_out";
const CLUE = "clue";
const CLUE_FOUND = "clue_found";
const DOUBT = "doubt";

interface FoundBody {
  quote: string;
  at: string;
  messageId: number | null;
}

interface DoubtBody {
  quote: string;
  detail: string;
  at: string;
  messageId: number | null;
}

interface CoverBody extends CoverCard {
  skill: LiarSkill;
  /**
   * A lesser thing the same person hides, written by the app as the story
   * went: what they say about one thing they did. It is only brought up when
   * the talk comes to it. See knife.ts.
   */
  minor?: boolean;
  /** The scene that had just begun when the app wrote it. Taking that scene back takes this back. */
  scene?: number;
  /** For a lesser thing: the hidden thing it belongs to. When that one is out, so is this. */
  of?: number;
}

type ClueBody = ClueCard & { scene?: number };

const CLUE_OFFER = "clue_offer";
/** How many replies in a row a thing that comes by itself is offered to the narrator before it is let go. */
export const MAX_OFFERS = 2;

interface TellingBody {
  how: Telling["how"];
  quote: string;
  detail: string;
  toIds: number[];
  at: string;
  forced: boolean;
  messageId: number | null;
}

interface OutBody extends CoverOut {
  messageId: number | null;
}

/** A cover as the engine sees it. */
export interface CoverState extends Cover {
  sealed: boolean;
  /** A lesser thing, brought up only when the talk comes to it. */
  minor: boolean;
  /** For things that come by themselves: how many replies each has been offered to the narrator in. */
  offers: Record<number, number>;
}

function clean(text: unknown, max: number): string {
  return typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

export function checkSkill(raw: unknown): LiarSkill {
  return LIAR_SKILLS.includes(raw as LiarSkill) ? (raw as LiarSkill) : "ordinary";
}

/** Checks covers that came from outside and puts them in shape. Throws in plain words if they cannot be used. */
const COVER_SIZES = { matter: 160, truth: 700, because: 240, story: 400, admits: 300, does: 300 };
const CLUE_SIZES = { what: 300, where: 160, innocent: 300 };

export function checkCovers(raw: readonly CoverInput[]): CoverInput[] {
  if (!Array.isArray(raw)) throw new UserError("What a person hides must be a list.");
  if (raw.length > MAX_COVERS) {
    throw new UserError(`A person can hide at most ${MAX_COVERS} things. With more, they stop being someone with a secret and become someone who lies about everything.`);
  }
  return raw.map((c, i): CoverInput => {
    const card: CoverInput = {
      matter: clean(c?.matter, COVER_SIZES.matter),
      truth: clean(c?.truth, COVER_SIZES.truth),
      because: clean(c?.because, COVER_SIZES.because),
      story: clean(c?.story, COVER_SIZES.story),
      admits: clean(c?.admits, COVER_SIZES.admits),
    };
    if (typeof c?.id === "number") card.id = c.id;
    const which = raw.length > 1 ? `Thing ${i + 1}` : "It";
    for (const key of ["does", "orElse"] as const) {
      const line = clean(c?.[key], COVER_SIZES.does);
      if (!line) continue;
      const lead = windup(line);
      if (lead) throw new UserError(`${which} says "${lead}" in what they do once it is out. Write it as done, so that nobody can stop it: "He burns the warehouse down", not "he tries to burn it down".`);
      card[key] = line;
    }
    if (card.orElse && !card.does) throw new UserError(`${which} has a second line for once it is out, and no first one.`);
    if (!card.matter) throw new UserError(`${which} needs to say what it is about, in words that give nothing away.`);
    if (!card.truth) throw new UserError(`${which} needs to say what is really so.`);
    if (!card.story) throw new UserError(`${which} needs the answer they give instead. Without one the narrator would have to make it up, and would make up a different one each time.`);
    if (c?.clues !== undefined) card.clues = checkClues(c.clues);
    return card;
  });
}

/** What would be cut off if this were kept, in words, or "" when all of it fits. For what an AI wrote: nobody sees the cut. */
export function tooLong(card: Record<string, unknown>, clues: readonly Record<string, unknown>[]): string {
  const over = (o: Record<string, unknown>, sizes: Record<string, number>): string | undefined => Object.keys(sizes).find((k) => clean(o[k], Infinity).length > sizes[k]!);
  const key = over(card, COVER_SIZES);
  if (key) return `"${key}" is too long and would be cut off. Say it in fewer words.`;
  for (const [i, c] of clues.entries()) {
    const k = over(c ?? {}, CLUE_SIZES);
    if (k) return `"${k}" of clue ${i + 1} is too long and would be cut off. Say it in fewer words.`;
  }
  return "";
}

/** Checks what can be found about one hidden thing. Throws in plain words if it cannot be used. */
export function checkClues(raw: readonly ClueInput[]): ClueInput[] {
  if (!Array.isArray(raw)) throw new UserError("What can be found must be a list.");
  if (raw.length > MAX_CLUES) throw new UserError(`At most ${MAX_CLUES} things can be found about one hidden thing.`);
  return raw.map((c, i): ClueInput => {
    const proof = c?.proof === true;
    const clue: ClueInput = { what: clean(c?.what, CLUE_SIZES.what), where: clean(c?.where, CLUE_SIZES.where), innocent: proof ? "" : clean(c?.innocent, CLUE_SIZES.innocent), proof };
    if (c?.comes === true) clue.comes = true;
    if (proof && clean(c?.holds, 900)) clue.holds = clean(c?.holds, 900);
    if (typeof c?.id === "number") clue.id = c.id;
    const which = raw.length > 1 ? `Thing to find ${i + 1}` : "The thing to find";
    if (!clue.what) throw new UserError(`${which} needs to say what is found.`);
    if (!clue.where) throw new UserError(`${which} needs to say where it is. Without a place the story can never come across it.`);
    if (!proof && !clue.innocent) {
      throw new UserError(`${which} needs an ordinary explanation. If it has none it settles the matter, so mark it as proof.`);
    }
    return clue;
  });
}

interface ReadOptions {
  personId?: number;
  /** Also return covers whose truth has come out. */
  includeOut?: boolean;
  /** Read as if these note-taking runs had never happened. */
  ignoreRuns?: ReadonlySet<number>;
}

function stateOf(ledger: Ledger, entry: Entry<CoverBody>, opts: ReadOptions): CoverState {
  const ignored = (e: { runId: number | null }): boolean => e.runId !== null && opts.ignoreRuns?.has(e.runId) === true;
  const tellings: Telling[] = ledger
    .list<TellingBody>(TELLING, { refId: entry.id })
    .filter((t) => !ignored(t))
    .map((t) => ({ id: t.id, how: t.body.how, quote: t.body.quote, detail: t.body.detail, toIds: t.body.toIds, at: t.body.at, forced: t.body.forced }));
  const out = ledger.list<OutBody>(COVER_OUT, { refId: entry.id }).find((o) => !ignored(o));
  const offers: Record<number, number> = {};
  const clues: Clue[] = ledger.list<ClueBody>(CLUE, { refId: entry.id }).map((c) => {
    const found = ledger.list<FoundBody>(CLUE_FOUND, { refId: c.id }).find((f) => !ignored(f));
    if (c.body.comes === true) offers[c.id] = ledger.list(CLUE_OFFER, { refId: c.id }).length;
    return {
      id: c.id,
      what: c.body.what,
      where: c.body.where,
      innocent: c.body.innocent,
      proof: c.body.proof === true,
      comes: c.body.comes === true,
      ...(c.body.holds ? { holds: c.body.holds } : {}),
      found: found ? { quote: found.body.quote, at: found.body.at } : null,
    };
  });
  const doubts: Doubt[] = ledger
    .list<DoubtBody>(DOUBT, { refId: entry.id })
    .filter((d) => !ignored(d))
    .map((d) => ({ id: d.id, quote: d.body.quote, detail: d.body.detail, at: d.body.at }));
  const b = entry.body;
  return {
    id: entry.id,
    personId: entry.personId ?? 0,
    matter: b.matter,
    truth: b.truth,
    because: b.because,
    story: b.story,
    admits: b.admits,
    ...(b.does ? { does: b.does } : {}),
    ...(b.orElse ? { orElse: b.orElse } : {}),
    skill: checkSkill(b.skill),
    tellings,
    clues,
    doubts,
    out: out ? { quote: out.body.quote, reason: out.body.reason, at: out.body.at, origin: out.body.origin } : null,
    sealed: entry.sealed,
    minor: b.minor === true,
    offers,
  };
}

/** What people hide, through one of the two doors. Through the open door, sealed ones are not there at all. */
export function listCovers(ledger: Ledger, opts: ReadOptions = {}): CoverState[] {
  const entries = ledger.list<CoverBody>(COVER, opts.personId === undefined ? {} : { personId: opts.personId });
  const states = entries.map((e) => stateOf(ledger, e, opts));
  // A lesser thing is one part of what the same person hides above all. Once
  // that is out there is nothing left to keep up about its parts: the person
  // would otherwise go on giving the old answer about each of them.
  entries.forEach((e, i) => {
    const c = states[i]!;
    if (!c.minor || c.out !== null) return;
    const main = e.body.of !== undefined ? states.find((m) => m.id === e.body.of) : states.find((m) => m.personId === c.personId && m.sealed && !m.minor);
    if (main?.out) c.out = main.out;
  });
  return states.filter((c) => opts.includeOut === true || c.out === null);
}

/** What the screen may be told of a cover. */
export function toCover(c: CoverState): Cover {
  const { sealed: _sealed, minor: _minor, offers: _offers, ...rest } = c;
  return rest;
}

/**
 * Write what a person hides, or replace what they hide. A cover sent with its
 * id is changed and keeps what was told of it; one that is left out is taken
 * away. By hand this touches only what the screen can see, and written by the
 * app only what is sealed, so the two never show each other.
 */
export function setCovers(world: WorldDb, personId: number, raw: readonly CoverInput[], skill: unknown, opts: { byHand: boolean }): CoverState[] {
  const person = world.getPerson(personId);
  if (!person) throw new UserError("That person isn't in this world.", 404);
  if (person.role === "player") {
    throw new UserError(`${person.name} is a character you play, and you decide what they say. Only other people can be given something to hide.`);
  }
  const cards = checkCovers(raw);
  const level = checkSkill(skill);
  const ledger = opts.byHand ? world.rules.open : world.rules.all;
  // The lesser things the app writes as the story goes are not part of this list, and stay.
  const mine = ledger
    .list<CoverBody>(COVER, { personId })
    .filter((e) => e.sealed === !opts.byHand && e.body.minor !== true);
  const keep = new Set<number>();
  for (const card of cards) {
    const { id, clues, ...fields } = card;
    const body: CoverBody = { ...fields, skill: level };
    const existing = id === undefined ? undefined : mine.find((e) => e.id === id);
    const coverId = existing ? existing.id : world.rules.all.add({ kind: COVER, personId, sealed: !opts.byHand, body });
    if (existing) ledger.setBody(existing.id, body);
    keep.add(coverId);
    if (clues === undefined) continue;
    // The same rule one level down: a clue sent with its id is changed and
    // stays found if it was; one that is left out is taken away.
    const had = ledger.list<ClueCard>(CLUE, { refId: coverId });
    const kept = new Set<number>();
    for (const { id: clueId, ...clue } of clues) {
      const same = clueId === undefined ? undefined : had.find((e) => e.id === clueId);
      if (same) ledger.setBody(same.id, clue);
      kept.add(same ? same.id : world.rules.all.add({ kind: CLUE, personId, refId: coverId, sealed: !opts.byHand, body: clue }));
    }
    for (const e of had) if (!kept.has(e.id)) ledger.remove(e.id);
  }
  for (const e of mine) if (!keep.has(e.id)) ledger.remove(e.id);
  return listCovers(ledger, { personId, includeOut: true }).filter((c) => c.sealed === !opts.byHand && !c.minor);
}

/**
 * For the app, as the story goes: one more thing that can be found about a
 * hidden thing, and, if given, what the person says about that one thing.
 * Both are sealed, and both go when the scene they were written after is
 * taken back. Returns the new clue's id.
 */
export function plant(
  all: Ledger,
  coverId: number,
  clue: ClueCard,
  about: { matter: string; truth: string; story: string } | null,
  sceneId: number,
): { clueId: number; minorId: number | null } | null {
  const entry = all.get<CoverBody>(coverId, COVER);
  if (!entry || !entry.live || entry.personId === null) return null;
  const [checked] = checkClues([clue]);
  if (!checked) return null;
  const body: ClueBody = { ...checked, scene: sceneId };
  const clueId = all.add({ kind: CLUE, personId: entry.personId, refId: coverId, sealed: true, body });
  let minorId: number | null = null;
  if (about && clean(about.matter, 160) && clean(about.truth, 400) && clean(about.story, 400)) {
    const minor: CoverBody = {
      matter: clean(about.matter, 160),
      truth: clean(about.truth, 400),
      because: "",
      story: clean(about.story, 400),
      admits: "",
      skill: checkSkill(entry.body.skill),
      minor: true,
      scene: sceneId,
      of: coverId,
    };
    minorId = all.add({ kind: COVER, personId: entry.personId, sealed: true, body: minor });
  }
  return { clueId, minorId };
}

/** Take back everything the app planted after a scene that has itself been taken back. */
export function unplant(all: Ledger, sceneId: number): void {
  for (const e of all.list<ClueBody>(CLUE)) if (e.body.scene === sceneId) all.remove(e.id);
  for (const e of all.list<CoverBody>(COVER)) if (e.body.scene === sceneId) all.remove(e.id);
}

/**
 * The covers that had something offered to the narrator for the reply of this
 * turn. Whatever words the narrator then used, the reply is read for them.
 */
export function offeredCovers(all: Ledger, turnId: number): Set<number> {
  const out = new Set<number>();
  for (const o of all.list(CLUE_OFFER, { turnId })) {
    const clue = o.refId === null ? undefined : all.get<ClueBody>(o.refId, CLUE);
    if (clue?.refId != null) out.add(clue.refId);
  }
  return out;
}

/** Write down that these things were offered to the narrator for the reply of this turn. Once per turn. */
export function recordOffers(all: Ledger, turnId: number, clueIds: readonly number[]): void {
  for (const clueId of clueIds) {
    const entry = all.get<ClueBody>(clueId, CLUE);
    if (!entry || !entry.live) continue;
    if (all.list(CLUE_OFFER, { refId: clueId, turnId }).length > 0) continue;
    all.add({ kind: CLUE_OFFER, personId: entry.personId, refId: clueId, turnId, sealed: entry.sealed, body: {} });
  }
}

/** Take one cover away as if it had never been written. */
export function removeCover(ledger: Ledger, coverId: number): boolean {
  if (!ledger.get<CoverBody>(coverId, COVER)) return false;
  return ledger.remove(coverId);
}

export interface TellingInput {
  how: Telling["how"];
  quote: string;
  detail: string;
  toIds: number[];
  at: string;
  forced: boolean;
  messageId: number | null;
  /** The note-taking run that read it out of a reply. */
  runId: number | null;
}

/** Write down one time the story showed them speaking about it. */
export function recordTelling(ledger: Ledger, coverId: number, t: TellingInput): boolean {
  const entry = ledger.get<CoverBody>(coverId, COVER);
  if (!entry || !entry.live) return false;
  const body: TellingBody = {
    how: t.how,
    quote: t.quote,
    detail: t.how === "told" ? "" : clean(t.detail, 200),
    toIds: t.toIds,
    at: t.at,
    forced: t.how === "against" && t.forced,
    messageId: t.messageId,
  };
  ledger.add({ kind: TELLING, personId: entry.personId, refId: coverId, runId: t.runId, sealed: entry.sealed, body });
  return true;
}

/** The truth has come out. Returns false if it already had, or the cover is not there. */
export function coverOut(
  ledger: Ledger,
  coverId: number,
  out: CoverOut & { messageId?: number | null; runId?: number | null; ignoreRuns?: ReadonlySet<number> },
): boolean {
  const entry = ledger.get<CoverBody>(coverId, COVER);
  if (!entry || !entry.live) return false;
  const standing = ledger.list<OutBody>(COVER_OUT, { refId: coverId }).filter((o) => !(o.runId !== null && out.ignoreRuns?.has(o.runId)));
  if (standing.length > 0) return false;
  const body: OutBody = { quote: out.quote, reason: clean(out.reason, 300), at: out.at, origin: out.origin, messageId: out.messageId ?? null };
  ledger.add({ kind: COVER_OUT, personId: entry.personId, refId: coverId, runId: out.runId ?? null, sealed: entry.sealed, body });
  return true;
}

/** Take back "the truth is out", if it was said by hand. One the story showed is taken back by undoing the reply. */
export function coverBackIn(ledger: Ledger, coverId: number): boolean {
  const out = ledger.list<OutBody>(COVER_OUT, { refId: coverId }).find((o) => o.body.origin === "player");
  return out ? ledger.remove(out.id) : false;
}

export interface FoundInput {
  quote: string;
  at: string;
  messageId: number | null;
  runId: number | null;
  ignoreRuns?: ReadonlySet<number>;
}

/**
 * The story showed the player's character finding it. Returns which cover it
 * belongs to and whether it settles the matter, or null if it was not there
 * or had been found already.
 */
export function recordFound(ledger: Ledger, clueId: number, f: FoundInput): { coverId: number; proof: boolean; what: string } | null {
  const entry = ledger.get<ClueCard>(clueId, CLUE);
  if (!entry || !entry.live || entry.refId === null) return null;
  const standing = ledger.list<FoundBody>(CLUE_FOUND, { refId: clueId }).filter((o) => !(o.runId !== null && f.ignoreRuns?.has(o.runId)));
  if (standing.length > 0) return null;
  const body: FoundBody = { quote: f.quote, at: f.at, messageId: f.messageId };
  ledger.add({ kind: CLUE_FOUND, personId: entry.personId, refId: clueId, runId: f.runId, sealed: entry.sealed, body });
  return { coverId: entry.refId, proof: entry.body.proof === true, what: entry.body.what };
}

/** The story showed something against their answer that was not among the things to find. */
export function recordDoubt(ledger: Ledger, coverId: number, d: { quote: string; detail: string; at: string; messageId: number | null; runId: number | null }): boolean {
  const entry = ledger.get<CoverBody>(coverId, COVER);
  if (!entry || !entry.live) return false;
  const body: DoubtBody = { quote: d.quote, detail: clean(d.detail, 200), at: d.at, messageId: d.messageId };
  ledger.add({ kind: DOUBT, personId: entry.personId, refId: coverId, runId: d.runId, sealed: entry.sealed, body });
  return true;
}

// ---- when the story comes near it -------------------------------------------------

function shared(a: Iterable<string>, b: ReadonlySet<string>): number {
  let n = 0;
  for (const w of new Set(a)) if (b.has(w)) n++;
  return n;
}

/**
 * Whether a text touches what a cover is about: by two of its words, or by one
 * of them and the person's name. What is really so counts among its words,
 * because only code reads this, and a search for the truth should be noticed
 * even when nobody has said a word of the answer yet.
 */
export function touches(c: CoverState, name: string, text: ReadonlySet<string>, context: ReadonlySet<string> = text): boolean {
  const nameWords = new Set(words(name));
  const own = words([c.matter, c.story, c.truth, ...addedTo(c)].join(" ")).filter((w) => !nameWords.has(w));
  const n = shared(own, text);
  if (n >= 2) return true;
  return n >= 1 && [...nameWords].some((w) => text.has(w) || context.has(w));
}

/** Whether the story is where a clue is: at least half the words of its place are in play. */
export function isAt(clue: ClueCard, scene: ReadonlySet<string>): boolean {
  const place = new Set(words(clue.where));
  return place.size > 0 && shared(place, scene) >= Math.ceil(place.size / 2);
}

// ---- what the readers are shown ---------------------------------------------------

/** A cover as a reader that may know the truth is shown it. */
export interface OpenCover {
  id: number;
  personId: number;
  matter: string;
  story: string;
  /** Details they have added since, which they keep to. */
  added: string[];
  /**
   * What they own up to when the matter can be seen or checked on the spot.
   * Empty when their card sets nothing, and for a clumsy liar, who owns up to
   * nothing: the narrator is not told it for them either.
   */
  admits: string;
  truth: string;
  /** Whether the person is in the scene. Someone who is away cannot say anything about it. */
  here: boolean;
  /** What can still be found about it. */
  clues: { id: number; what: string; where: string }[];
}

/** Details added to the answer in the story so far, oldest first, each once. */
function addedTo(c: Cover): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of c.tellings) {
    if (t.how !== "added" || !t.detail.trim()) continue;
    const key = t.detail.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t.detail.trim());
  }
  return out;
}

/**
 * The covers a passage could touch, whose truth is not out: those of the
 * people present, and those of people who are away when the passage comes
 * near the matter or near something that can be found about it.
 */
export function coversToCheck(
  covers: readonly CoverState[],
  presentIds: readonly number[],
  passage: { text: string; nameOf: (personId: number) => string; offered?: ReadonlySet<number> } = { text: "", nameOf: () => "" },
): OpenCover[] {
  const said = new Set(words(passage.text));
  return covers
    .filter((c) => c.out === null)
    .filter((c) => {
      // Something of it was put in front of the narrator for this very reply.
      if (passage.offered?.has(c.id)) return true;
      // A lesser thing is read for only when the passage comes to it.
      if (presentIds.includes(c.personId)) return !c.minor || touches(c, passage.nameOf(c.personId), said);
      if (said.size === 0) return false;
      if (touches(c, passage.nameOf(c.personId), said)) return true;
      return c.clues.some((k) => k.found === null && shared(words(`${k.what} ${k.where}`), said) >= 2);
    })
    .map((c) => ({
      id: c.id,
      personId: c.personId,
      matter: c.matter,
      story: c.story,
      added: addedTo(c),
      admits: c.skill === "clumsy" ? "" : c.admits.trim(),
      truth: c.truth,
      here: presentIds.includes(c.personId),
      clues: c.clues.filter((k) => k.found === null).map((k) => ({ id: k.id, what: k.what, where: k.where })),
    }));
}

// ---- what the narrator is told ----------------------------------------------------

function sentence(text: string): string {
  const t = text.trim();
  return /[.!?…"”']$/.test(t) ? t : `${t}.`;
}

/** What wears a person down so far that they cannot keep a story straight, and what corners them. */
export interface Strain {
  /** They get one detail wrong. */
  wornDown: boolean;
  /** They give their answer even against plain evidence. */
  cornered: boolean;
}

const NO_STRAIN: Strain = { wornDown: false, cornered: false };

/**
 * How far the conditions a person is under get in the way of keeping a story
 * straight. Exhausted people slip; cornered ones deny what is in plain sight.
 */
export function strainFrom(conditions: readonly { personId: number; name: string; ended: unknown }[], personId: number): Strain {
  const live = conditions.filter((c) => c.personId === personId && c.ended === null).map((c) => c.name.trim().toLowerCase());
  return { wornDown: live.includes("exhausted"), cornered: live.includes("cornered") };
}

/**
 * One cover's lines for the narrator. The answer, what was added to it, and
 * what to do when it can be checked. Never the truth, and never the word "lie".
 */
export function coverLinesOf(name: string, c: Cover, strain: Strain): string {
  const head = `${name}, about ${c.matter.trim().replace(/[.]+$/, "")}:`;
  // Once it is out there is no answer left to keep to, and the narrator has
  // to know what came out to play the person from here.
  if (c.out !== null) return `${head}\n- It has come out, and they no longer deny it: ${sentence(c.truth)}`;
  const lines = [head, `- Their answer: ${sentence(c.story)}`];
  const added = addedTo(c);
  if (added.length > 0) lines.push(`- They have since added, and keep to it: ${added.map(sentence).join(" ")}`);
  if (c.skill === "clumsy" || strain.cornered) {
    lines.push("- They give this answer even when what is in plain sight says otherwise.");
  } else if (c.admits.trim()) {
    lines.push(`- If what is asked about can be seen or checked on the spot, they own up to this much and no more: ${sentence(c.admits)}`);
  } else {
    lines.push("- If what is asked about can be seen or checked on the spot, they do not deny it. They say as little as they can and move the talk on.");
  }
  if (strain.wornDown) lines.push("- They are in no state to keep it straight. If it comes up now, one small detail comes out different from how they have told it.");
  return lines.join("\n");
}

export interface CoverLines {
  /** Everything, as the narrator is sent it. */
  text: string;
  /** The same without anything sealed, as the screen may show it. Empty if nothing is left. */
  shown: string;
}

/**
 * The block the narrator is given for the people in the scene. Two renderings
 * are made at once: what is sent, and what the screen may show of it.
 */
export function coverLines(
  people: readonly { id: number; name: string }[],
  covers: readonly CoverState[],
  strain: { sent: (personId: number) => Strain; shown: (personId: number) => Strain } = { sent: () => NO_STRAIN, shown: () => NO_STRAIN },
): CoverLines {
  const render = (visible: readonly CoverState[], strainOf: (personId: number) => Strain): string => {
    const blocks: string[] = [];
    for (const p of people) {
      for (const c of visible) {
        if (c.personId !== p.id) continue;
        blocks.push(coverLinesOf(p.name, c, strainOf(p.id)));
      }
    }
    return blocks.length > 0 ? `<says>\n${blocks.join("\n")}\n</says>` : "";
  };
  // What the screen may show is worked out from what the screen may know: a
  // sealed condition must not show through in how a visible answer is given.
  return { text: render(covers, strain.sent), shown: render(covers.filter((c) => !c.sealed), strain.shown) };
}

// ---- what the narrator is told about the place ------------------------------------

/** Where the story is as a reply is about to be written. */
export interface Moment {
  place: string;
  presentIds: readonly number[];
  /** What the player just wrote, with their private note. */
  player: string;
  /** The reply before it, for the drift of the talk. */
  before: string;
}

/** How the line for a proof goes on when it says what the proof shows. The tests look for these words. */
export const SHOWS = "Found, it shows this and nothing else:";

/**
 * What this place holds that bears on something hidden. For each hidden thing
 * whose truth is not out: a clue, if the story is where one is; otherwise, if
 * the person is away and the talk has come to the matter, one line that says
 * nobody here can settle it. Never what is really so.
 */
export function hereLines(
  people: readonly { id: number; name: string }[],
  covers: readonly CoverState[],
  m: Moment,
): CoverLines & { offered: number[] } {
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const player = new Set(words(m.player));
  const before = new Set(words(m.before));
  const scene = new Set(words([m.place, ...m.presentIds.map((id) => nameOf.get(id) ?? ""), m.player].join(" ")));
  const atHand = new Set(words([m.place, m.player].join(" ")));
  const offered: number[] = [];
  const render = (visible: readonly CoverState[], note: boolean): string => {
    const lines: string[] = [];
    for (const c of visible) {
      if (c.out !== null) continue;
      const open = c.clues.filter((k) => k.found === null);
      // Proof says what it shows, so that nobody has to make up what the
      // letter says: what was written for it, or else what is really so. It
      // is said only when the proof is within reach of a hand: it comes by
      // itself, or the story stands where it is, or the player's own words
      // go there. Someone who has it on them being in the room is not that.
      // It is kept to the one line, so that a test can tell it from a leak.
      const shows = (k: Clue): string => (k.comes === true || isAt(k, atHand) ? (k.holds?.trim() || c.truth.trim()).replace(/\s+/g, " ") : "");
      const rest = (k: Clue): string =>
        k.proof
          ? `There is no ordinary explanation for it.${shows(k) ? ` ${SHOWS} ${sentence(shows(k))}` : ""}`
          : `If anyone remarks on it, the ordinary explanation is: ${sentence(k.innocent)}`;
      // What comes by itself is offered for a couple of replies, wherever the story is, and then let go.
      const coming = open.filter((k) => k.comes === true && (c.offers[k.id] ?? 0) < MAX_OFFERS);
      for (const k of coming) {
        lines.push(`- Comes up (${k.where.trim().replace(/[.]+$/, "")}): ${sentence(k.what)} ${rest(k)}`);
        if (note) offered.push(k.id);
      }
      const near = open.filter((k) => k.comes !== true && isAt(k, scene));
      for (const k of near) {
        lines.push(`- Can be found (${k.where.trim().replace(/[.]+$/, "")}): ${sentence(k.what)} ${rest(k)}`);
        if (note) offered.push(k.id);
      }
      const name = nameOf.get(c.personId) ?? "";
      if (coming.length + near.length > 0 || !name || m.presentIds.includes(c.personId)) continue;
      if (!touches(c, name, player, before)) continue;
      // A lesser thing is about something that happened, and must not name who is behind it.
      const who = c.minor ? "" : `${name} is not here. `;
      lines.push(`- About ${c.matter.trim().replace(/[.]+$/, "")}: ${who}Nobody present saw for themselves, and nothing in this place shows it either way.`);
    }
    return lines.length > 0 ? `<here>\n${lines.join("\n")}\n</here>` : "";
  };
  return { text: render(covers, true), shown: render(covers.filter((c) => !c.sealed), false), offered };
}
