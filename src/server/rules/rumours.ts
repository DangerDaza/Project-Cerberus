// What is going round: rumours, with what is really so kept beside each.
//
// The owner wants false rumours and people who misremember, on one
// condition: it is tracked. So a rumour here is a record, not a mood. It says
// what it is about, how it was first told, what is really so, who started
// it, and for every person who has heard it, which telling they heard and
// from whom.
//
// It moves by rules, not by anyone's judgement:
//
//   1. When a scene ends, each rumour passes from one person who has heard
//      it to one who has not. Dice pick who.
//   2. On the way it may bend. Dice decide whether, and in which of three
//      ways: it gets bigger, it gains someone to blame, or a detail changes.
//      An AI is asked only to word the bent telling, and code refuses
//      wording that is no longer about the same thing. A telling never gets
//      truer by being passed on.
//   3. The narrator is never told what is really so, nor how a telling
//      stands against it. It is told that one person present has heard one
//      thing, and from whom, and may have them bring it up.
//   4. Whether the player's character has heard it is read out of the story
//      afterwards, with a quote, like everything else that is written down.
//
// A rumour written by hand can be seen and changed. One the app makes is
// sealed: nothing of it reaches a screen except what someone says out loud
// in the story.

import { whoTalks } from "../links/near.ts";
import { edited } from "../edited.ts";
import { MAX_RUMOURS, type BendKind, type Rumour, type RumourCard, type RumourHeard, type RumourInput, type RumourVersion } from "../../shared/rules.ts";
import type { Prompt } from "../ai/types.ts";
import type { Entry, Ledger } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { flatten, words } from "../memory/words.ts";
import type { CoverLines } from "./covers.ts";

const RUMOUR = "rumour";
const VERSION = "rumour_version";
const HOLDER = "rumour_holder";
const HEARD = "rumour_heard";
const OFFER = "rumour_offer";
/** Talk the app started that has died down. It points at the rumour, and belongs to the reading of the reply that crowded it out. */
const REST = "rumour_rest";

/** How many replies one person's telling is put in front of the narrator in, unless the talk comes to it. */
export const MAX_RUMOUR_OFFERS = 2;
/** How many tellings the narrator is handed for one reply. */
export const MAX_HEARD_LINES = 3;
/** How many times one rumour can bend along one chain of tellers. */
export const MAX_BENDS = 2;

const BENDS: readonly BendKind[] = ["bigger", "blame", "detail"];

interface VersionBody {
  text: string;
  from: number | null;
  bend: BendKind | null;
  /** The scene that had just begun when it was passed on. Taking that scene back takes this back. */
  scene?: number;
}

interface HolderBody {
  rumourId: number;
  fromId: number | null;
  scene?: number;
}

interface HeardBody {
  rumourId: number;
  fromId: number | null;
  quote: string;
  at: string;
  messageId: number | null;
}

/** A rumour as the engine sees it. */
export interface RumourState extends Rumour {
  sealed: boolean;
  /** For talk the app started from what a story showed said: that story. Null for one written by hand. */
  storyId: number | null;
  /** How many replies each person's telling has been offered to the narrator in, by "version:person". */
  offers: Record<string, number>;
  /** For each time it was heard: the message that showed it. */
  heardIn: (number | null)[];
  /** For talk the app started: the claim is one that changes how people treat someone. Such talk is the last to die down. */
  grave: boolean;
  /** For talk the app started: the reading of a reply that started it. Readings are numbered in the order they were made, across every story of the world. */
  runId: number | null;
  /** It has died down. Only ever true when the reader asked for resting talk as well. */
  resting: boolean;
}

function clean(text: unknown, max: number): string {
  return typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function sentence(text: string): string {
  const t = text.trim();
  return /[.!?…"”']$/.test(t) ? t : `${t}.`;
}

function shared(a: Iterable<string>, b: ReadonlySet<string>): number {
  let n = 0;
  for (const w of new Set(a)) if (b.has(w)) n++;
  return n;
}

/**
 * Checks a rumour that came from outside and puts it in shape. Throws in plain words if it cannot be used.
 * `shown`: a story showed it said, so a character someone plays may be the one who started it.
 */
export function checkRumour(world: WorldDb, raw: RumourInput, opts: { shown?: boolean } = {}): RumourInput {
  const about = clean(raw?.about, 160);
  const text = clean(raw?.text, 300);
  if (!about) throw new UserError("Say what the rumour is about, in words that take no side.");
  if (!text) throw new UserError("Say how the rumour is told.");
  const known = new Map(world.listPeople().map((p) => [p.id, p]));
  const sourceId = typeof raw?.sourceId === "number" && known.has(raw.sourceId) ? raw.sourceId : null;
  if (sourceId !== null && known.get(sourceId)?.role === "player" && !opts.shown) {
    throw new UserError("A character you play does not start a rumour by a rule. Say it in the story instead.");
  }
  const holderIds = [...new Set(Array.isArray(raw?.holderIds) ? raw.holderIds : [])].filter(
    (id) => typeof id === "number" && id !== sourceId && known.get(id)?.role === "cast",
  );
  if (sourceId === null && holderIds.length === 0) throw new UserError("Say who has heard it, or who started it. A rumour nobody has heard goes nowhere.");
  const truth = clean(raw?.truth, 400);
  return { about, text, truth, sourceId, sourceKnows: raw?.sourceKnows === true && sourceId !== null && truth !== "", holderIds };
}

interface ReadOptions {
  /** Read as if these note-taking runs had never happened. */
  ignoreRuns?: ReadonlySet<number>;
  /**
   * Read as if this note-taking run, which is still being written, were
   * already in. What a run writes counts for nothing until the run is done,
   * so one reading that starts three pieces of talk would otherwise count
   * the room three times over without seeing its own.
   */
  withRun?: number;
  /** Talk that has died down as well, each marked as resting. For looking back: nothing that passes talk on or brings it up asks for this. */
  withResting?: boolean;
}

/** What is going round, through one of the two doors. Through the open door, sealed ones are not there at all. */
export function listRumours(ledger: Ledger, opts: ReadOptions = {}): RumourState[] {
  /** What the run still being written has put down of one kind, which no ordinary reading sees yet. */
  const unfinished = <T>(kind: string): Entry<T>[] => (opts.withRun === undefined ? [] : ledger.list<T>(kind, { runId: opts.withRun, includeDead: true }).filter((e) => !e.live));
  // Talk that has died down is no longer going round: nobody passes it on or brings it up.
  const resting = new Set(
    [...ledger.list(REST), ...unfinished(REST)]
      .filter((e) => !(e.runId !== null && opts.ignoreRuns?.has(e.runId)))
      .map((e) => e.refId),
  );
  type Card = RumourCard & { grave?: boolean };
  return [...ledger.list<Card>(RUMOUR), ...unfinished<Card>(RUMOUR)].filter((e) => opts.withResting === true || !resting.has(e.id)).map((e) => {
    const b = e.body;
    const base: RumourVersion["standing"] = b.truth.trim() ? "false" : "true";
    const offers: Record<string, number> = {};
    const heard: RumourHeard[] = [];
    const heardIn: (number | null)[] = [];
    const entries = ledger.list<VersionBody>(VERSION, { refId: e.id });
    const versions: RumourVersion[] = entries.map((v) => {
      const holders = ledger.list<HolderBody>(HOLDER, { refId: v.id }).map((h) => ({ personId: h.personId ?? 0, fromId: h.body.fromId, passed: h.body.scene !== undefined }));
      for (const o of ledger.list(OFFER, { refId: v.id })) {
        const key = `${v.id}:${o.personId ?? 0}`;
        offers[key] = (offers[key] ?? 0) + 1;
      }
      for (const h of ledger.list<HeardBody>(HEARD, { refId: v.id })) {
        if (h.runId !== null && opts.ignoreRuns?.has(h.runId)) continue;
        heard.push({ storyId: h.storyId ?? 0, versionId: v.id, fromId: h.body.fromId, quote: h.body.quote, at: h.body.at });
        heardIn.push(h.body.messageId);
      }
      return {
        id: v.id,
        text: v.body.text,
        fromVersionId: v.body.from,
        bend: v.body.bend,
        // The first telling stands as the author said. Anything bent out of a true one is no longer true.
        standing: v.body.from === null ? base : base === "true" ? "bent" : "false",
        holders,
      };
    });
    return { id: e.id, about: b.about, text: b.text, truth: b.truth, sourceId: b.sourceId, sourceKnows: b.sourceKnows, versions, heard, sealed: e.sealed, storyId: e.storyId, offers, heardIn, grave: b.grave === true, runId: e.runId, resting: resting.has(e.id) };
  });
}

/** A rumour as a screen may be given it. Only ever built from the open door. */
export function toRumour(r: RumourState): Rumour {
  const { sealed: _sealed, storyId: _storyId, offers: _offers, heardIn: _heardIn, grave: _grave, runId: _runId, resting: _resting, ...rest } = r;
  return rest;
}

/** Start a rumour. Written by hand it can be seen; made by the app it is sealed. */
export function addRumour(world: WorldDb, raw: RumourInput, opts: { byHand: boolean; runId?: number; storyId?: number; grave?: boolean }): number {
  // Written by hand, a played character cannot be made the source: that would put words in their mouth.
  // One the app starts comes from what a story showed them say, and nobody played ever passes talk on by the dice.
  const input = checkRumour(world, raw, { shown: !opts.byHand });
  const ledger = opts.byHand ? world.rules.open : world.rules.all;
  if (opts.byHand && listRumours(ledger).length >= MAX_RUMOURS) {
    throw new UserError(`A world can have ${MAX_RUMOURS} rumours written by hand. Take one away first.`);
  }
  const sealed = !opts.byHand;
  return world.db.transaction(() => {
    const { holderIds, ...card } = input;
    // One the app started belongs to the reading of the reply that showed it said: undo the reply and it is gone.
    const body = opts.grave === true && !opts.byHand ? { ...card, grave: true } : card;
    const id = ledger.add({ kind: RUMOUR, personId: card.sourceId, storyId: opts.storyId ?? null, runId: opts.runId ?? null, sealed, body });
    const first: VersionBody = { text: card.text, from: null, bend: null };
    const versionId = ledger.add({ kind: VERSION, refId: id, sealed, body: first });
    // Whoever started it has it too, from nobody.
    const hold = (personId: number, fromId: number | null): void => {
      const body: HolderBody = { rumourId: id, fromId };
      ledger.add({ kind: HOLDER, personId, refId: versionId, sealed, body });
    };
    if (card.sourceId !== null) hold(card.sourceId, null);
    for (const personId of holderIds) hold(personId, card.sourceId);
    return id;
  });
}

/** How many rumours the app keeps going at once that it started itself. */
export const MAX_APP_RUMOURS = 8;

/** The thing claimed, out of a note that says someone said it. Null when the note is not of that shape. */
export function claimOf(note: string): string | null {
  const m = /\b(?:says?|said|tells? [^.]+?|told [^.]+?|claims?|claimed|swears?|swore) that (.+)$/i.exec(note.trim());
  const claim = m?.[1]?.trim() ?? "";
  return claim.split(/\s+/).length >= 3 ? claim.charAt(0).toUpperCase() + claim.slice(1) : null;
}

/**
 * Words that make a claim about someone a grave one, whatever its reader
 * called it: that they killed, hurt, robbed or cheated someone, or broke the
 * law. Idle talk about who was late is not this.
 */
const GRAVE_WORDS =
  /\b(?:kill(?:ed|s|ing)?|murder(?:ed|s|ing|er)?|drown(?:ed|s|ing)?|stabb(?:ed|ing)|strangl(?:ed|es|ing)|poison(?:ed|s|ing)?|smother(?:ed|s|ing)?|hang(?:ed|ing)|shot|beat(?:en|s|ing)?|dead|died|bur(?:ied|ies|y)|st(?:ole|olen|eals?|ealing)|robb(?:ed|ing|ery)|rob|thie(?:f|ves)|theft|cheat(?:ed|s|ing)?|swindl(?:ed|es|ing)|forg(?:ed|es|ing|ery)|brib(?:ed|es|ing|e)|smuggl(?:ed|es|ing|er)|poach(?:ed|es|ing|er)|betray(?:ed|s|ing)?|blackmail(?:ed|s|ing)?|set fire|arson|kidnapp(?:ed|ing)|abduct(?:ed|s|ing)|rap(?:ed|es|ing))\b/i;

/** Whether a claim is grave going by its words alone. It backs the reader up when it does not say. */
export function graveByWords(claim: string): boolean {
  return GRAVE_WORDS.test(claim);
}

/** How many pieces of talk one reading of one reply may start. */
export const MAX_TALK_PER_READING = 2;

/**
 * How many readings a piece of plain talk is left to go round before newer
 * plain talk may send it to rest. Readings are counted across every story of
 * the world, one for each reply read.
 */
export const TALK_LIFE = 24;

/**
 * Which talk makes room for a new claim when the app's eight are all going
 * round: the lower the number, the sooner it goes to rest, and null is talk
 * this claim may not send to rest at all.
 *
 *   0  plain talk that a player has already heard: it has done its work
 *   1  plain talk nobody has heard, once it has had its time (or at once, for a grave claim)
 *   2  grave talk that a player has heard, for a grave claim only
 *   3  grave talk nobody has heard, for a grave claim only
 *
 * So a grave claim always finds room, plain talk never sends grave talk to
 * rest, and plain talk does not chase other plain talk out before it has had
 * a chance to travel. Nothing a reading started is sent to rest by that same
 * reading.
 */
export function restRank(r: Pick<RumourState, "grave" | "heard" | "runId">, by: { grave: boolean; runId: number }): number | null {
  if (r.runId === by.runId) return null;
  const heard = r.heard.length > 0;
  if (!r.grave) {
    if (heard) return 0;
    return by.grave || r.runId === null || by.runId - r.runId >= TALK_LIFE ? 1 : null;
  }
  if (!by.grave) return null;
  return heard ? 2 : 3;
}

/**
 * Talk the app starts itself. A story showed one person telling others
 * something about someone who is not the speaker, on their word alone. That is how a false story gets
 * about: the record never takes it for true (notetaker.ts), and here it
 * becomes something those who heard it may pass on. It is sealed, so no
 * screen shows it; it is heard in a story or not at all.
 *
 * The app keeps only so much talk going. When there is no room, old talk
 * dies down to let the new in, in the order `restRank` gives, and never talk
 * that someone playing is being told now. Without this the first handful of
 * remarks in a story would hold every place for good, and the lie told in
 * the third scene would go nowhere. What dies down belongs to the reading of
 * the reply that crowded it out: undo that reply and it is going round again.
 *
 * Returns the rumour, or null when the note is not the makings of one.
 */
export function startTalk(
  world: WorldDb,
  t: { storyId: number; runId: number; turnId?: number; note: string; saidById: number; aboutIds: readonly number[]; knowerIds: readonly number[]; grave?: boolean },
): number | null {
  const claim = claimOf(t.note);
  if (!claim) return null;
  const people = world.listPeople();
  const firstName = (id: number): string => (people.find((p) => p.id === id)?.name ?? "").trim().split(/\s+/)[0] ?? "";
  // It has to name the one it is about. "She was at the mill all night" is nothing anyone could pass on.
  const subjects = t.aboutIds.filter((id) => id !== t.saidById && firstName(id).length > 1 && claim.toLowerCase().includes(firstName(id).toLowerCase()));
  const hearers = [...new Set(t.knowerIds.filter((id) => id !== t.saidById))];
  if (subjects.length === 0 || hearers.length === 0) return null;
  const all = world.rules.all;
  // With what this same reading has already started or let die down: none of that counts yet for anyone else.
  const going = listRumours(all, { withRun: t.runId });
  if (going.some((r) => flatten(r.text) === flatten(claim) || r.versions.some((v) => flatten(v.text) === flatten(claim)))) return null;
  const grave = t.grave === true || graveByWords(claim);
  const own = going.filter((r) => r.sealed && r.storyId !== null);
  // One reading starts only so much talk. Without this, the notes of one reply
  // send each other to rest in turn and none of it ever goes anywhere.
  if (own.filter((r) => r.runId === t.runId).length >= MAX_TALK_PER_READING) return null;
  let crowdedOut: RumourState | undefined;
  if (own.length >= MAX_APP_RUMOURS) {
    // What the narrator was handed for this very reply may be about to be written down as heard.
    const offeredNow = new Set(t.turnId === undefined ? [] : all.list(OFFER, { turnId: t.turnId }).map((o) => o.refId));
    crowdedOut = own
      .map((r) => ({ r, rank: restRank(r, { grave, runId: t.runId }) }))
      .filter((x) => x.rank !== null && !x.r.versions.some((v) => offeredNow.has(v.id)))
      .sort((a, b) => a.rank! - b.rank! || a.r.id - b.r.id)[0]?.r;
    if (!crowdedOut) return null;
  }
  const speaker = people.find((p) => p.id === t.saidById)?.name ?? "someone";
  try {
    return world.db.transaction(() => {
      if (crowdedOut) all.add({ kind: REST, storyId: t.storyId, refId: crowdedOut.id, runId: t.runId, sealed: true, body: {} });
      return addRumour(
        world,
        {
          about: `what is said about ${subjects.map((id) => people.find((p) => p.id === id)?.name ?? "").filter(Boolean).join(" and ")}`,
          text: claim,
          truth: `Not known. Nothing a story has shown bears it out: it rests on ${speaker}'s word.`,
          sourceId: t.saidById,
          sourceKnows: false,
          holderIds: hearers,
        },
        { byHand: false, runId: t.runId, storyId: t.storyId, grave },
      );
    });
  } catch {
    return null;
  }
}

/**
 * Change a rumour written by hand: what it is about, how it is first told,
 * what is really so, and who had heard it at the start. Tellings it has
 * grown since stay as they are.
 */
export function updateRumour(world: WorldDb, id: number, raw: RumourInput): boolean {
  const ledger = world.rules.open;
  const entry = ledger.get<RumourCard>(id, RUMOUR);
  if (!entry) return false;
  const input = checkRumour(world, raw);
  return world.db.transaction(() => {
    const { holderIds, ...card } = input;
    ledger.setBody(id, card);
    const first = ledger.list<VersionBody>(VERSION, { refId: id }).find((v) => v.body.from === null);
    if (!first) return true;
    ledger.setBody(first.id, { ...first.body, text: card.text });
    // Only those who had it from the start are the author's to change. Whoever
    // it reached since, in the story, keeps it.
    const start = ledger.list<HolderBody>(HOLDER, { refId: first.id }).filter((h) => h.body.scene === undefined);
    const wanted = new Map<number, number | null>(holderIds.map((p) => [p, card.sourceId]));
    if (card.sourceId !== null) wanted.set(card.sourceId, null);
    for (const h of start) {
      const personId = h.personId ?? 0;
      if (!wanted.has(personId)) ledger.remove(h.id);
      else if (h.body.fromId !== wanted.get(personId)) ledger.setBody(h.id, { ...h.body, fromId: wanted.get(personId) ?? null });
    }
    const everyone = new Set(
      ledger
        .list<VersionBody>(VERSION, { refId: id })
        .flatMap((v) => ledger.list<HolderBody>(HOLDER, { refId: v.id }))
        .map((h) => h.personId ?? 0),
    );
    for (const [personId, fromId] of wanted) {
      if (everyone.has(personId)) continue;
      const body: HolderBody = { rumourId: id, fromId };
      ledger.add({ kind: HOLDER, personId, refId: first.id, sealed: false, body });
    }
    return true;
  });
}

/** Take a rumour away as if nobody had ever said it. */
export function removeRumour(ledger: Ledger, id: number): boolean {
  if (!ledger.get(id, RUMOUR)) return false;
  for (const v of ledger.list(VERSION, { refId: id, includeDead: true })) ledger.remove(v.id);
  return ledger.remove(id);
}

// ---- passing it on ------------------------------------------------------------------

/** What the one who words a bent telling is asked. */
export interface BendAsk {
  about: string;
  /** The telling as the teller has it. */
  text: string;
  bend: BendKind;
  /** For "blame": the name it must now point at. */
  blame: string;
}

export interface PassOptions {
  storyId: number;
  /** The scene that has just begun. Taking it back takes the passing back. */
  sceneId: number;
  /** A die: a whole number from 0 up to, but not including, n. */
  roll: (n: number) => number;
  /** Words a bent telling. Null when it could not: the telling then passes on as it is. */
  reword: (ask: BendAsk) => Promise<string | null>;
  /** Asked after the wording comes back: the scene may have been taken back meanwhile. */
  stillStands: () => boolean;
}

/**
 * Whether a bent telling may stand: it is new, it is short, it is still about
 * the same thing, and if it blames someone it names the one the dice picked.
 */
export function acceptBend(ask: BendAsk, answer: string | null): string | null {
  const text = clean(answer, 300);
  // The same words again are no change, whatever was done to the full stop.
  const bare = (t: string): string => flatten(t).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (!text || bare(text) === bare(ask.text)) return null;
  const before = new Set(words(`${ask.about} ${ask.text}`));
  if (shared(words(text), before) < 2) return null;
  if (ask.bend === "blame") {
    const first = ask.blame.trim().split(/\s+/)[0] ?? "";
    if (!first || !flatten(text).includes(flatten(first))) return null;
  }
  return text;
}

/**
 * A scene of this story has ended: each rumour passes from one person in the
 * story who has heard it to one they know who has not, and may bend on the way. The
 * player's character is never handed one by this: they hear it in the story
 * or not at all. Returns how many passed.
 */
export async function passOn(world: WorldDb, opts: PassOptions): Promise<number> {
  const all = world.rules.all;
  const people = new Map(world.listPeople().map((p) => [p.id, p]));
  const cast = world.storyCastIds(opts.storyId).filter((id) => people.get(id)?.role === "cast");
  // Someone the app keeps a secret for is never picked as the one to blame:
  // right or wrong, it would point the story at them.
  const guarded = new Set(all.list("cover").filter((e) => e.sealed).map((e) => e.personId ?? 0));
  // Nobody hears it from someone they have nothing to do with.
  const talks = whoTalks(world);
  let passed = 0;
  for (const r of listRumours(all)) {
    const holding = new Map<number, RumourVersion>();
    for (const v of r.versions) for (const h of v.holders) holding.set(h.personId, v);
    const fresh = cast.filter((id) => !holding.has(id));
    const tellers = cast.filter((id) => holding.has(id) && fresh.some((other) => talks(id, other)));
    if (tellers.length === 0) continue;
    const teller = tellers[opts.roll(tellers.length)]!;
    const listeners = fresh.filter((id) => talks(teller, id));
    const listener = listeners[opts.roll(listeners.length)]!;
    const version = holding.get(teller)!;
    let depth = 0;
    for (let v: RumourVersion | undefined = version; v && v.fromVersionId !== null; v = r.versions.find((x) => x.id === v!.fromVersionId)) depth += 1;

    let versionId = version.id;
    let bent: { text: string; bend: BendKind } | null = null;
    if (depth < MAX_BENDS && opts.roll(2) === 1) {
      let bend = BENDS[opts.roll(BENDS.length)]!;
      const blamable = cast.filter((id) => id !== teller && id !== listener && id !== r.sourceId && !guarded.has(id));
      let blame = "";
      if (bend === "blame") {
        if (blamable.length === 0) bend = "bigger";
        else blame = people.get(blamable[opts.roll(blamable.length)]!)?.name ?? "";
      }
      const ask: BendAsk = { about: r.about, text: version.text, bend, blame };
      const text = acceptBend(ask, await opts.reword(ask).catch(() => null));
      if (!opts.stillStands()) return passed;
      if (text) bent = { text, bend };
    }
    world.db.transaction(() => {
      if (bent) {
        const body: VersionBody = { text: bent.text, from: version.id, bend: bent.bend, scene: opts.sceneId };
        versionId = all.add({ kind: VERSION, refId: r.id, sealed: r.sealed, body });
      }
      const held: HolderBody = { rumourId: r.id, fromId: teller, scene: opts.sceneId };
      all.add({ kind: HOLDER, personId: listener, refId: versionId, sealed: r.sealed, body: held });
    });
    passed += 1;
  }
  return passed;
}

/** Take back everything that was passed on when a scene began that has itself been taken back. */
export function unpass(all: Ledger, sceneId: number): void {
  for (const h of all.list<HolderBody>(HOLDER)) if (h.body.scene === sceneId) all.remove(h.id);
  for (const v of all.list<VersionBody>(VERSION)) if (v.body.scene === sceneId) all.remove(v.id);
}

/** Whether any rumour is going round in this world at all. */
export function anyRumours(all: Ledger): boolean {
  return all.list(RUMOUR).length > 0;
}

// ---- wording a bent telling -----------------------------------------------------------

export const GRAPEVINE_RULES_LABEL = "The grapevine's rules";

export const GRAPEVINE_RULES = `A piece of talk is passing from one person to another in a long-running story, and it changes a little on the way. You are given what it is about, how the teller has it, and the one way it changes. Write how the next person has it: one or two plain sentences, as someone would say it to a neighbour.

Change it in the one way you are told and in no other.
- bigger: one thing in it grows. A number, an amount, the harm done, how long it took, how many saw it.
- blame: it now says who was behind it, or why. You are given the name. Put that name to it as people do, as something said, not something proven.
- detail: one detail turns into a near neighbour of itself. Another day, another street, another thing of the same kind, the wrong one of two people. The rest stays.

Keep it about the same thing and the same people. Do not make it more accurate, do not add doubt or a moral, and do not say that it is a rumour.

Your answer is the new telling and nothing else.`;

export function buildBendPrompt(ask: BendAsk): Prompt {
  const lines = [`What it is about: ${ask.about}`, `How the teller has it: ${ask.text}`, `How it changes: ${ask.bend}${ask.bend === "blame" ? `. The name: ${ask.blame}` : ""}`];
  return {
    system: [{ label: GRAPEVINE_RULES_LABEL, text: edited("grapevine", GRAPEVINE_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The telling", text: lines.join("\n") }] }],
  };
}

// ---- what the narrator is told --------------------------------------------------------

/** One person's telling, put in front of the narrator for one reply. */
export interface HeardOffer {
  versionId: number;
  personId: number;
}

export interface HeardMoment {
  storyId: number;
  playerId: number;
  presentIds: readonly number[];
  /** What the player just wrote, with their private note. */
  player: string;
}

/** The telling each person holds, with who they had it from. */
function holdingsOf(r: RumourState): Map<number, { version: RumourVersion; fromId: number | null }> {
  const out = new Map<number, { version: RumourVersion; fromId: number | null }>();
  for (const v of r.versions) for (const h of v.holders) out.set(h.personId, { version: v, fromId: h.fromId });
  return out;
}

/**
 * The talk some of the people present have heard, for one reply.
 *
 * What the player's character has not had from anyone in that form is news:
 * one person is handed it to bring up, for a couple of replies, and then it
 * rests. When the talk itself comes to a rumour, everyone present who has
 * heard it is listed with their own telling, whether or not they have told
 * it before: asked about it, each must answer as the record has them, and
 * not as the narrator would guess. Never what is really so, and never how a
 * telling stands against it.
 */
export function heardLines(people: readonly { id: number; name: string }[], rumours: readonly RumourState[], m: HeardMoment): CoverLines & { offered: HeardOffer[] } {
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const player = nameOf.get(m.playerId) ?? "the player's character";
  const said = new Set(words(m.player));
  const pick = (visible: readonly RumourState[]): { line: string; offer: HeardOffer }[] => {
    const found: { line: string; offer: HeardOffer; near: boolean; grave: boolean; offers: number; id: number }[] = [];
    for (const r of visible) {
      const mine = r.heard.filter((h) => h.storyId === m.storyId);
      const holdings = holdingsOf(r);
      const here = m.presentIds
        .filter((id) => id !== m.playerId && holdings.has(id))
        .map((id) => {
          const h = holdings.get(id)!;
          return {
            id,
            ...h,
            offers: r.offers[`${h.version.id}:${id}`] ?? 0,
            // A telling the player's character has had already, from anyone, is not news.
            news: !mine.some((x) => x.versionId === h.version.id),
            told: mine.some((x) => x.versionId === h.version.id && x.fromId === id),
          };
        })
        .sort((a, b) => a.offers - b.offers || a.id - b.id);
      const near = here.some((t) => shared(words(`${r.about} ${t.version.text}`), said) >= 2);
      // Out of the blue, one person brings it up. Asked about, everyone here has their say.
      const tellers = near ? here : here.filter((t) => t.news && t.offers < MAX_RUMOUR_OFFERS).slice(0, 1);
      for (const t of tellers) {
        const name = nameOf.get(t.id) ?? "Someone";
        const from = t.fromId === null ? "" : (nameOf.get(t.fromId) ?? "");
        const telling = sentence(t.version.text);
        let line =
          t.id === r.sourceId
            ? `- ${name} says this as something they know for themselves: ${telling}`
            : `- ${name} has heard this and takes it for true: ${telling} ${from ? `${name} had it from ${from}.` : `${name} could not say who first told it.`}`;
        if (t.told) line += ` ${name} has told ${player} this already and keeps to it.`;
        found.push({ line, offer: { versionId: t.version.id, personId: t.id }, near, grave: r.grave, offers: t.offers, id: r.id });
      }
    }
    // What the talk has come to goes first; then a grave thing before idle talk; then whatever has been put forward least.
    return found.sort((a, b) => Number(b.near) - Number(a.near) || Number(b.grave) - Number(a.grave) || a.offers - b.offers || a.id - b.id).slice(0, MAX_HEARD_LINES);
  };
  const render = (picked: { line: string }[]): string => (picked.length > 0 ? `<heard>\n${picked.map((p) => p.line).join("\n")}\n</heard>` : "");
  const sent = pick(rumours);
  return { text: render(sent), shown: render(pick(rumours.filter((r) => !r.sealed))), offered: sent.map((p) => p.offer) };
}

/** Write down that these tellings were put in front of the narrator for the reply of this turn. Once per turn. */
export function recordHeardOffers(all: Ledger, turnId: number, offered: readonly HeardOffer[]): void {
  for (const o of offered) {
    const version = all.get(o.versionId, VERSION);
    if (!version || !version.live) continue;
    if (all.list(OFFER, { refId: o.versionId, turnId }).some((e) => e.personId === o.personId)) continue;
    all.add({ kind: OFFER, personId: o.personId, refId: o.versionId, turnId, sealed: version.sealed, body: {} });
  }
}

// ---- what the reader is shown ---------------------------------------------------------

/** A telling the narrator was handed for a reply, as the reader that checks the reply is shown it. */
export interface OpenRumour {
  /** The number the reader answers with: one for each person and telling. */
  id: number;
  versionId: number;
  personId: number;
  text: string;
}

/** The tellings that were put in front of the narrator for the reply of this turn. */
export function offeredRumours(all: Ledger, turnId: number): OpenRumour[] {
  const out: OpenRumour[] = [];
  for (const o of all.list(OFFER, { turnId })) {
    const version = o.refId === null ? undefined : all.get<VersionBody>(o.refId, VERSION);
    if (!version || !version.live) continue;
    out.push({ id: o.id, versionId: version.id, personId: o.personId ?? 0, text: version.body.text });
  }
  return out;
}

export interface HeardInput {
  versionId: number;
  /** Who told it. */
  fromId: number;
  storyId: number;
  /** The player's character, who heard it. */
  playerId: number;
  quote: string;
  at: string;
  messageId: number | null;
  runId: number | null;
  ignoreRuns?: ReadonlySet<number>;
}

/**
 * Write down that the story showed the player's character being told one
 * telling of a rumour by one person. Once per telling, teller and story:
 * after that it is theirs, and nobody is handed that telling as news again.
 * Returns whether it is one a screen may see.
 */
export function recordHeard(all: Ledger, h: HeardInput): { visible: boolean } | null {
  const version = all.get<VersionBody>(h.versionId, VERSION);
  if (!version || !version.live || version.refId === null) return null;
  const rumour = listRumours(all, { ignoreRuns: h.ignoreRuns }).find((r) => r.id === version.refId);
  if (!rumour || rumour.heard.some((x) => x.storyId === h.storyId && x.versionId === h.versionId && x.fromId === h.fromId)) return null;
  const body: HeardBody = { rumourId: rumour.id, fromId: h.fromId, quote: h.quote, at: h.at, messageId: h.messageId };
  all.add({ kind: HEARD, personId: h.playerId, storyId: h.storyId, refId: h.versionId, runId: h.runId, sealed: rumour.sealed, body });
  return { visible: !rumour.sealed };
}
