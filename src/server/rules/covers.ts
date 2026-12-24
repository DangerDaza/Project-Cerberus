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

import { LIAR_SKILLS, MAX_COVERS, type Cover, type CoverCard, type CoverInput, type CoverOut, type LiarSkill, type Telling } from "../../shared/rules.ts";
import type { Entry, Ledger } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";

const COVER = "cover";
const TELLING = "telling";
const COVER_OUT = "cover_out";

interface CoverBody extends CoverCard {
  skill: LiarSkill;
}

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
}

function clean(text: unknown, max: number): string {
  return typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

export function checkSkill(raw: unknown): LiarSkill {
  return LIAR_SKILLS.includes(raw as LiarSkill) ? (raw as LiarSkill) : "ordinary";
}

/** Checks covers that came from outside and puts them in shape. Throws in plain words if they cannot be used. */
export function checkCovers(raw: readonly CoverInput[]): CoverInput[] {
  if (!Array.isArray(raw)) throw new UserError("What a person hides must be a list.");
  if (raw.length > MAX_COVERS) {
    throw new UserError(`A person can hide at most ${MAX_COVERS} things. With more, they stop being someone with a secret and become someone who lies about everything.`);
  }
  return raw.map((c, i): CoverInput => {
    const card: CoverInput = {
      matter: clean(c?.matter, 160),
      truth: clean(c?.truth, 400),
      because: clean(c?.because, 240),
      story: clean(c?.story, 400),
      admits: clean(c?.admits, 300),
    };
    if (typeof c?.id === "number") card.id = c.id;
    const which = raw.length > 1 ? `Thing ${i + 1}` : "It";
    if (!card.matter) throw new UserError(`${which} needs to say what it is about, in words that give nothing away.`);
    if (!card.truth) throw new UserError(`${which} needs to say what is really so.`);
    if (!card.story) throw new UserError(`${which} needs the answer they give instead. Without one the narrator would have to make it up, and would make up a different one each time.`);
    return card;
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
  const b = entry.body;
  return {
    id: entry.id,
    personId: entry.personId ?? 0,
    matter: b.matter,
    truth: b.truth,
    because: b.because,
    story: b.story,
    admits: b.admits,
    skill: checkSkill(b.skill),
    tellings,
    out: out ? { quote: out.body.quote, reason: out.body.reason, at: out.body.at, origin: out.body.origin } : null,
    sealed: entry.sealed,
  };
}

/** What people hide, through one of the two doors. Through the open door, sealed ones are not there at all. */
export function listCovers(ledger: Ledger, opts: ReadOptions = {}): CoverState[] {
  return ledger
    .list<CoverBody>(COVER, opts.personId === undefined ? {} : { personId: opts.personId })
    .map((e) => stateOf(ledger, e, opts))
    .filter((c) => opts.includeOut === true || c.out === null);
}

/** What the screen may be told of a cover. */
export function toCover(c: CoverState): Cover {
  const { sealed: _sealed, ...rest } = c;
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
  const mine = ledger
    .list<CoverBody>(COVER, { personId })
    .filter((e) => e.sealed === !opts.byHand);
  const keep = new Set<number>();
  for (const card of cards) {
    const { id, ...fields } = card;
    const body: CoverBody = { ...fields, skill: level };
    const existing = id === undefined ? undefined : mine.find((e) => e.id === id);
    if (existing) {
      ledger.setBody(existing.id, body);
      keep.add(existing.id);
    } else {
      keep.add(world.rules.all.add({ kind: COVER, personId, sealed: !opts.byHand, body }));
    }
  }
  for (const e of mine) if (!keep.has(e.id)) ledger.remove(e.id);
  return listCovers(ledger, { personId, includeOut: true }).filter((c) => c.sealed === !opts.byHand);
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

// ---- what the readers are shown ---------------------------------------------------

/** A cover as a reader that may know the truth is shown it. */
export interface OpenCover {
  id: number;
  personId: number;
  matter: string;
  story: string;
  /** Details they have added since, which they keep to. */
  added: string[];
  truth: string;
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

/** The covers a passage could touch: those of the people present whose truth is not out. */
export function coversToCheck(covers: readonly CoverState[], presentIds: readonly number[]): OpenCover[] {
  return covers
    .filter((c) => c.out === null && presentIds.includes(c.personId))
    .map((c) => ({ id: c.id, personId: c.personId, matter: c.matter, story: c.story, added: addedTo(c), truth: c.truth }));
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
  const lines = [`${name}, about ${c.matter.trim().replace(/[.]+$/, "")}:`, `- Their answer: ${sentence(c.story)}`];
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
        if (c.personId !== p.id || c.out !== null) continue;
        blocks.push(coverLinesOf(p.name, c, strainOf(p.id)));
      }
    }
    return blocks.length > 0 ? `<says>\n${blocks.join("\n")}\n</says>` : "";
  };
  // What the screen may show is worked out from what the screen may know: a
  // sealed condition must not show through in how a visible answer is given.
  return { text: render(covers, strain.sent), shown: render(covers.filter((c) => !c.sealed), strain.shown) };
}
