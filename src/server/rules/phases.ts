// Phases: who a person is for a stretch of the story.
//
// A person with phases is played from the phase they are in and nothing else.
// The narrator is never shown an earlier or a later one, so it cannot play
// ahead, and cannot hint at what it was not told. Three rules:
//
//   1. Phases only go forward, one at a time. (Only the app's own Knife may
//      skip ahead, when the truth comes out before the middle was reached.)
//   2. A move takes hold when the scene it happened in has ended. Until then
//      the person carries on as they were.
//   3. A person has one set of phases. Written by hand, it replaces a sealed
//      set without a word; the app never seals one over a set written by hand.

import { MAX_PHASES, MIN_PHASES, type Arc, type PhaseCard, type PhaseMove } from "../../shared/rules.ts";
import type { Entry, Ledger } from "../db/rulesdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";

const ARC = "arc";
const PHASE_MOVE = "phase_move";

interface ArcBody {
  phases: PhaseCard[];
}

interface MoveBody {
  to: number;
  reason: string;
  quote: string;
  origin: PhaseMove["origin"];
  messageId: number | null;
  /** The scene it happened in. It takes hold when that scene has ended. Null: at once. */
  sceneId: number | null;
  /** Story time, as the scene's clock read. */
  at: string;
}

/** An arc as the engine sees it: what the screen gets, and what only the engine may use. */
export interface ArcState extends Arc {
  sealed: boolean;
  /** Scenes in which a move happened that has since taken hold. */
  movedInScenes: number[];
}

function clean(text: unknown, max: number): string {
  return typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Checks phases that came from outside and puts them in shape. Throws in plain words if they cannot be used. */
export function checkPhases(raw: readonly PhaseCard[]): PhaseCard[] {
  if (!Array.isArray(raw)) throw new UserError("Phases must be a list.");
  if (raw.length < MIN_PHASES) throw new UserError(`A person needs at least ${MIN_PHASES} phases. With one, nothing ever changes.`);
  if (raw.length > MAX_PHASES) throw new UserError(`A person can have at most ${MAX_PHASES} phases.`);
  const phases = raw.map((p, i): PhaseCard => {
    const last = i === raw.length - 1;
    const card: PhaseCard = {
      name: clean(p?.name, 40),
      wants: clean(p?.wants, 240),
      does: clean(p?.does, 400),
      ifAsked: clean(p?.ifAsked, 240),
      movesOnWhen: last ? "" : clean(p?.movesOnWhen, 240),
    };
    const which = `Phase ${i + 1}`;
    if (!card.name) throw new UserError(`${which} needs a name.`);
    if (!card.does) throw new UserError(`${which} needs to say what they do. A mood alone gives the narrator nothing to play.`);
    if (!last && !card.movesOnWhen) throw new UserError(`${which} needs to say what moves them on. Without it they never leave it.`);
    return card;
  });
  const names = new Set(phases.map((p) => p.name.toLowerCase()));
  if (names.size !== phases.length) throw new UserError("Give each phase its own name.");
  return phases;
}

interface ReadOptions {
  personId?: number;
  /**
   * Read as if these note-taking runs had never happened. Used while a reply's
   * notes are being taken again, when the first reading still counts but is
   * about to be replaced.
   */
  ignoreRuns?: ReadonlySet<number>;
}

function stateOf(world: WorldDb, ledger: Ledger, entry: Entry<ArcBody>, opts: ReadOptions): ArcState {
  const phases = entry.body.phases;
  const lastIndex = Math.max(0, phases.length - 1);
  let current = 0;
  let next: PhaseMove | null = null;
  const movedInScenes: number[] = [];
  const moves = ledger
    .list<MoveBody>(PHASE_MOVE, { refId: entry.id })
    .filter((m) => !(m.runId !== null && opts.ignoreRuns?.has(m.runId)));
  for (const m of moves) {
    const scene = m.body.sceneId === null ? undefined : world.getScene(m.body.sceneId);
    const status = m.body.sceneId === null ? "ended" : (scene?.status ?? "undone");
    // A move made in a scene that was itself taken back never happened.
    if (status === "undone") continue;
    const to = Math.min(m.body.to, lastIndex);
    if (status === "ended") {
      if (to > current) {
        current = to;
        if (m.body.sceneId !== null) movedInScenes.push(m.body.sceneId);
      }
    } else if (next === null || to > next.to) {
      // If two are waiting, the one that goes furthest is where they will stand.
      next = { id: m.id, to, reason: m.body.reason, quote: m.body.quote, origin: m.body.origin };
    }
  }
  if (next !== null && next.to <= current) next = null;
  return { id: entry.id, personId: entry.personId ?? 0, phases, current, next, sealed: entry.sealed, movedInScenes };
}

/** Everyone's phases, through one of the two doors. Through the open door, sealed ones are not there at all. */
export function listArcs(world: WorldDb, ledger: Ledger, opts: ReadOptions = {}): ArcState[] {
  const entries = ledger.list<ArcBody>(ARC, opts.personId === undefined ? {} : { personId: opts.personId });
  // One set per person. If two ever exist, the newest counts.
  const newest = new Map<number, Entry<ArcBody>>();
  for (const e of entries) newest.set(e.personId ?? 0, e);
  return [...newest.values()].map((e) => stateOf(world, ledger, e, opts));
}

/** What the screen may be told of an arc. */
export function toArc(a: ArcState): Arc {
  return { id: a.id, personId: a.personId, phases: a.phases, current: a.current, next: a.next };
}

/**
 * Give a person their phases, or replace the ones they have. By hand, a breach
 * of the rules is said out loud. By the app, null comes back and nothing changes.
 */
export function setArc(world: WorldDb, personId: number, raw: readonly PhaseCard[], opts: { byHand: boolean }): ArcState | null {
  const person = world.getPerson(personId);
  if (!person) throw new UserError("That person isn't in this world.", 404);
  if (person.role === "player") {
    if (!opts.byHand) return null;
    throw new UserError(`${person.name} is a character you play. Who they become is yours to decide as you go, so they cannot be given phases.`);
  }
  const phases = checkPhases(raw);
  const all = world.rules.all;
  const existing = all.list<ArcBody>(ARC, { personId });
  const written = existing.filter((e) => !e.sealed);
  const sealed = existing.filter((e) => e.sealed);
  if (opts.byHand) {
    // The player's hand wins, and nothing says that anything was there.
    for (const e of sealed) all.remove(e.id);
    const keep = written.at(-1);
    if (keep) all.setBody(keep.id, { phases } satisfies ArcBody);
    else all.add({ kind: ARC, personId, body: { phases } satisfies ArcBody });
  } else {
    if (written.length > 0) return null;
    const keep = sealed.at(-1);
    if (keep) all.setBody(keep.id, { phases } satisfies ArcBody);
    else all.add({ kind: ARC, personId, sealed: true, body: { phases } satisfies ArcBody });
  }
  return listArcs(world, all, { personId })[0] ?? null;
}

/** Take a person's phases away. Through the open door a sealed set cannot be found, so it stays. */
export function removeArc(ledger: Ledger, personId: number): boolean {
  let removed = false;
  for (const e of ledger.list<ArcBody>(ARC, { personId })) removed = ledger.remove(e.id) || removed;
  return removed;
}

export interface MoveOptions {
  reason: string;
  quote: string;
  origin: PhaseMove["origin"];
  messageId?: number | null;
  /** The scene it happened in. Null makes it take hold at once. */
  sceneId: number | null;
  /** Story time, as the scene's clock reads. */
  at: string;
  /** Set when code decided it before a reply was written. */
  turnId?: number | null;
  /** Set when it was read out of a reply. */
  runId?: number | null;
  ignoreRuns?: ReadonlySet<number>;
  /** The phase to move to, for the app's Knife. Left out: the next one. */
  to?: number;
}

/**
 * Move a person on to their next phase. It takes hold when the scene ends.
 * Returns false when there is nowhere to go, or a move is already waiting.
 */
export function movePhase(world: WorldDb, ledger: Ledger, arcId: number, m: MoveOptions): boolean {
  const entry = ledger.get<ArcBody>(arcId, ARC);
  if (!entry || !entry.live) return false;
  const state = stateOf(world, ledger, entry, { ignoreRuns: m.ignoreRuns });
  const to = Math.min(m.to ?? state.current + 1, state.phases.length - 1);
  if (to <= state.current) return false;
  // One move waits at a time, unless this one is told to go further than the one waiting.
  if (state.next !== null && (m.to === undefined || to <= state.next.to)) return false;
  const body: MoveBody = {
    to,
    reason: clean(m.reason, 300),
    quote: m.quote,
    origin: m.origin,
    messageId: m.messageId ?? null,
    sceneId: m.sceneId,
    at: m.at,
  };
  ledger.add({
    kind: PHASE_MOVE,
    personId: entry.personId,
    refId: arcId,
    turnId: m.turnId ?? null,
    runId: m.runId ?? null,
    sealed: entry.sealed,
    body,
  });
  return true;
}

/** Take back the move that is waiting for the scene to end. */
export function takeBackMove(world: WorldDb, ledger: Ledger, arcId: number): boolean {
  const entry = ledger.get<ArcBody>(arcId, ARC);
  if (!entry || !entry.live) return false;
  const next = stateOf(world, ledger, entry, {}).next;
  return next !== null && ledger.remove(next.id);
}

// ---- what the note-taker and the keeper are asked ----------------------------------

/** What would move a person on, as a judge of the passage is shown it. */
export interface PhaseTrigger {
  /** The arc's id. */
  id: number;
  personId: number;
  movesOnWhen: string;
}

/** The turning points that could be reached now, for the people given. */
export function triggersOf(arcs: readonly ArcState[], presentIds: readonly number[]): PhaseTrigger[] {
  const out: PhaseTrigger[] = [];
  for (const a of arcs) {
    if (!presentIds.includes(a.personId) || a.next !== null) continue;
    const phase = a.phases[a.current];
    if (!phase || a.current >= a.phases.length - 1 || !phase.movesOnWhen.trim()) continue;
    out.push({ id: a.id, personId: a.personId, movesOnWhen: phase.movesOnWhen });
  }
  return out;
}

// ---- what the narrator is told ----------------------------------------------------

function words(text: string): string {
  return text.trim().replace(/[.]+$/, "");
}

/** One person's lines: the phase they are in, and nothing of any other. */
export function phaseLinesOf(a: ArcState): string[] {
  const p = a.phases[a.current];
  if (!p) return [];
  const out: string[] = [];
  if (p.wants.trim()) out.push(`- Wants, at this point: ${words(p.wants)}.`);
  out.push(`- What they do: ${words(p.does)}.`);
  if (p.ifAsked.trim()) out.push(`- If asked what is wrong, or why they are acting this way, they answer along these lines: ${words(p.ifAsked)}.`);
  return out;
}

export interface PhaseLines {
  /** Everything, as the narrator is sent it. */
  text: string;
  /** The same without anything sealed, as the screen may show it. Empty if nothing is left. */
  shown: string;
}

/** The block the narrator is given for the people in the scene who have phases. */
export function phaseLines(people: readonly { id: number; name: string }[], arcs: readonly ArcState[]): PhaseLines {
  const render = (visible: readonly ArcState[]): string => {
    const blocks: string[] = [];
    for (const p of people) {
      const arc = visible.find((a) => a.personId === p.id);
      if (!arc) continue;
      const lines = phaseLinesOf(arc);
      if (lines.length > 0) blocks.push(`${p.name}:\n${lines.join("\n")}`);
    }
    return blocks.length > 0 ? `<now>\n${blocks.join("\n")}\n</now>` : "";
  };
  return { text: render(arcs), shown: render(arcs.filter((a) => !a.sealed)) };
}
