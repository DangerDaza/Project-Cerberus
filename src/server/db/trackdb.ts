// What the tracker holds about a story: how the facts of each scene have moved
// since they were last set by hand, who has come and gone, and a few lines
// about how each person is.
//
// None of it is written into a scene's own row. A scene's row holds what was
// set by hand, and every change the tracker read from a reply is an entry that
// belongs to the reading of that reply. How things stand is worked out from
// the two each time it is asked. Three rules follow from that:
//
//   1. Undo a reply, or swap it for another version, and what the tracker read
//      from it stops counting at once, and counts again if the reply comes
//      back. Nothing is deleted or put back to make that happen.
//   2. Every entry says where in the story it belongs: the narrator's message
//      it was read from, or, for a change by hand, the newest message there
//      was when it was made. Entries are laid over a row in that order, so a
//      reading that arrives late never overrules something set after it.
//   3. What is set by hand stands until a later reply changes it. A fact or a
//      line that is fixed by hand stands until it is let go.
//
// The clock is kept as moves, not as times: "forty minutes went by", "it is
// the next morning". A move is counted from wherever the clock stands when it
// is laid on, so readings can come and go in any order and the sum stays right.

import { addDays, addHours, hoursBetween, isLater, isStoryDate } from "../../shared/time.ts";
import { PLACE_STATE, SCENE_FACTS, type SceneFact, type TrackOrigin, type TrackedValue } from "../../shared/tracker.ts";
import type { CastEventData } from "../../shared/events.ts";
import type { CastMember } from "../../shared/types.ts";
import type { Entry, Ledger, RulesDb } from "./rulesdb.ts";
import type { Graph } from "./graph.ts";
import { liveRuns } from "./live.ts";

/** A fact of a scene or a line about a person, changed. */
export const TRACK = "track";
/** Someone arriving or leaving, as the tracker read it. */
export const TRACK_HERE = "track_here";
/** That a reply was read by the tracker, and what it reported that was not believed. */
export const TRACK_READ = "track_read";

/** How a reply moved the clock: by an amount, or to a named time of day some days on. */
export type TimeMove = { minutes: number } | { days: number; clock: string };

export interface TrackBody {
  sceneId: number;
  /** Where in the story it belongs. See rule 2 at the top of this file. */
  at: number;
  origin: TrackOrigin;
  /** "time", "place", "weather", or the name of a line about a person. */
  field: string;
  /** The new words. For the clock set by hand, the story time it was set to. */
  value: string;
  /** For the clock as a reply moved it. */
  move?: TimeMove;
  /** The line of the story that showed it. Empty for a change by hand. */
  quote: string;
  messageId: number | null;
  /** Only on a change by hand: whether it is fixed from here on. */
  lock?: "on" | "off";
  /** Only on a fact of the scene changed by hand: what its row held before. */
  rowWas?: string;
  /** Only on the clock as a reply moved it, when a rest came just before that reply: the rest's line. The move counts from before it. */
  since?: number;
  /** Only on the clock as a rest moved it: read from the rest's own line and never written down here. */
  rest?: { hours: number; from: string; told: boolean };
  /** Only on how a place itself stands: the place it is about, as the scene named it then. */
  place?: string;
}

export interface HereBody {
  sceneId: number;
  at: number;
  /** The turn of the reply it was read from. */
  turn: number;
  here: boolean;
  quote: string;
  messageId: number | null;
  /**
   * Set when the reader found that someone who speaks in the reply is only
   * heard, over a telephone or the like, and is not where the scene is. The
   * reply had put them in the scene for speaking; this takes that back.
   */
  apart?: boolean;
}

export interface ReadBody {
  sceneId: number;
  at: number;
  rejected: { text: string; reason: string; quote?: string }[];
}

/** The three facts of a scene, as its row or the tracker has them. */
export interface SceneFacts {
  place: string;
  storyTime: string;
  weather: string;
}

/** The facts of a scene as they stand, with what the tracker did to get there. */
export interface FactsNow extends SceneFacts {
  /** For each fact the tracker has moved since it was last set by hand: the line that showed the newest move. */
  moved: Partial<Record<SceneFact, string>>;
  locked: SceneFact[];
}

const FACT_OF: Record<SceneFact, keyof SceneFacts> = { time: "storyTime", place: "place", weather: "weather" };
const isFact = (field: string): field is SceneFact => (SCENE_FACTS as readonly string[]).includes(field);

const hasClock = (storyTime: string): boolean => /T\d{2}:\d{2}/.test(storyTime);

/**
 * The clock after a move, or "" when the move changes nothing: the clock is
 * words and not a date, the move goes nowhere, or it would go backwards.
 * A clock that keeps only the day moves only by whole days.
 */
export function moveClock(storyTime: string, move: TimeMove): string {
  const now = storyTime.trim();
  if (!isStoryDate(now)) return "";
  let next = "";
  if ("minutes" in move) {
    if (!Number.isFinite(move.minutes) || move.minutes <= 0) return "";
    if (hasClock(now)) next = addHours(now, move.minutes / 60);
    else {
      const days = Math.floor(move.minutes / 1440);
      next = days > 0 ? addDays(now, days).slice(0, 10) : "";
    }
  } else {
    if (!Number.isInteger(move.days) || move.days < 0 || !/^\d{2}:\d{2}$/.test(move.clock)) return "";
    if (!hasClock(now)) next = move.days > 0 ? addDays(now, move.days).slice(0, 10) : "";
    else {
      const day = (days: number): string => `${addDays(`${now.slice(0, 10)}T00:00`, days).slice(0, 10)}T${move.clock}`;
      next = day(move.days);
      // "By midnight", said in the evening, names a time early in the day after.
      if (move.days === 0 && !isLater(next, now) && move.clock < "06:00") next = day(1);
    }
  }
  return next && isLater(next, now) ? next : "";
}

/**
 * The clock after a rest. Settling down counts as part of it: up to an hour the clock had gone on since the rest began
 * is not counted twice. A clock found further on, by a reply that was read late, has the whole rest still before it;
 * unless the narrator said what hour the rest began.
 */
export function restClock(storyTime: string, rest: NonNullable<TrackBody["rest"]>): string {
  const now = storyTime.trim();
  if (!isStoryDate(now) || !hasClock(now)) return "";
  const gone = hoursBetween(rest.from, now);
  return gone !== null && (rest.told || gone <= 1) ? addHours(rest.from, rest.hours) : addHours(now, rest.hours);
}

interface CastEvent {
  id: number;
  turnId: number | null;
  auto: boolean;
  /** Whether they were in the scene before this event. Null when they were not on its list at all. */
  was: boolean | null;
  /** The coming or going of the same person in the same scene before this one. */
  prev?: CastEvent;
}

/** Who stands where in one scene, once what the reader found is laid over the story's own record. */
interface Standing {
  /** The story's own newest coming or going of each person, without those the reader found were only a voice. */
  events: Map<number, CastEvent>;
  /** The newest coming or going the reader found for each person. */
  newest: Map<number, Entry<HereBody>>;
  /** People a reply put in the scene for speaking, who were only heard: whether they were in it before. Null: not on its list. */
  onlyHeard: Map<number, boolean | null>;
}

type AnyEntry = Entry<TrackBody | HereBody | ReadBody>;

/** A reply that stands and has its notes, which the tracker has not read. */
export interface UnreadReply {
  /** The notes of the reply. What the tracker reads from it belongs to them, like any reading. */
  runId: number;
  turnId: number;
  messageId: number;
  variantId: number;
}

interface StoryTrack {
  version: number;
  storyId: number;
  changes: Map<number, Entry<TrackBody>[]>;
  here: Map<number, Entry<HereBody>[]>;
  reads: Entry<ReadBody>[];
  /** The newest coming or going of each person in each scene that the story itself records. Read when first asked for. */
  castEvents: Map<number, Map<number, CastEvent>> | null;
  /**
   * The clock of a scene after each of its moves, worked out once. A long
   * scene has hundreds of moves, and its clock is asked for many times over
   * (once for everything the story has kept a time of), so the sum is not
   * done again from the start each time.
   */
  clocks: Map<string, { value: string; quote: string }[]>;
  /** The changes of one fact in one scene, picked out once. */
  ofFact: Map<string, Entry<TrackBody>[]>;
  /** The clock as rests moved it, by scene, read from the story's own lines. Read when first asked for. */
  rests: Map<number, Entry<TrackBody>[]> | null;
  /** The replies of a scene the tracker has not read, found once. */
  unread: Map<number, UnreadReply[]>;
}

/** By hand comes after a reading at the same place in the story: it was made with that reply on the screen. */
const rank = (origin: TrackOrigin): number => (origin === "hand" ? 1 : 0);

function inOrder<T extends { at: number }>(a: Entry<T>, b: Entry<T>, ra = 0, rb = 0): number {
  return a.body.at - b.body.at || ra - rb || a.id - b.id;
}

/**
 * Whether what the tracker read of someone coming or going still stands
 * against the story's own record of them. The later of the two holds. An
 * event of the same reply came first: someone spoke, and then walked out.
 */
function holds(events: Map<number, CastEvent> | undefined, k: Entry<HereBody>): boolean {
  const event = k.personId === null ? undefined : events?.get(k.personId);
  return !event || event.id < k.body.at || (event.auto && event.turnId === k.body.turn);
}

export class TrackDb {
  private readonly db: Graph;
  private readonly rules: RulesDb;
  private readonly cache = new Map<number, StoryTrack>();
  /** What the tracker holds about every story that may be read, by story, as one pass over the world found it. */
  private open: { version: number; byStory: Map<number, AnyEntry[]> } | null = null;

  constructor(db: Graph, rules: RulesDb) {
    this.db = db;
    this.rules = rules;
  }

  private sealedStory(storyId: number): boolean {
    return this.db.get<{ sealed: number }>("MATCH (n:Story {id: $storyId}) RETURN n.sealed AS sealed", { storyId })?.sealed === 1;
  }

  /** A story nobody may read yet keeps its tracker sealed too. Every other story's is open. */
  private ledger(storyId: number): { ledger: Ledger; sealed: boolean } {
    const sealed = this.sealedStory(storyId);
    return { ledger: sealed ? this.rules.all : this.rules.open, sealed };
  }

  /** Everything the tracker holds about one story, read once and kept until something is written. */
  private load(storyId: number): StoryTrack {
    const version = this.db.version();
    const have = this.cache.get(storyId);
    if (have && have.version === version) return have;
    let entries: AnyEntry[];
    if (this.sealedStory(storyId)) entries = this.rules.all.listOfStory<TrackBody | HereBody | ReadBody>([TRACK, TRACK_HERE, TRACK_READ], storyId);
    else {
      // How a place stands is asked of every open story of the world, so they are read together: one pass, not one for each.
      if (!this.open || this.open.version !== version) {
        const byStory = new Map<number, AnyEntry[]>();
        for (const e of this.rules.open.listOfKinds<TrackBody | HereBody | ReadBody>([TRACK, TRACK_HERE, TRACK_READ])) {
          if (e.storyId === null) continue;
          const list = byStory.get(e.storyId);
          if (list) list.push(e);
          else byStory.set(e.storyId, [e]);
        }
        this.open = { version, byStory };
      }
      entries = this.open.byStory.get(storyId) ?? [];
    }
    const changes = new Map<number, Entry<TrackBody>[]>();
    const here = new Map<number, Entry<HereBody>[]>();
    const reads: Entry<ReadBody>[] = [];
    const push = <T extends { sceneId: number }>(map: Map<number, Entry<T>[]>, e: Entry<T>): void => {
      const list = map.get(e.body.sceneId);
      if (list) list.push(e);
      else map.set(e.body.sceneId, [e]);
    };
    for (const e of entries) {
      if (e.kind === TRACK) push(changes, e as Entry<TrackBody>);
      else if (e.kind === TRACK_HERE) push(here, e as Entry<HereBody>);
      else reads.push(e as Entry<ReadBody>);
    }
    for (const list of changes.values()) list.sort((a, b) => inOrder(a, b, rank(a.body.origin), rank(b.body.origin)));
    for (const list of here.values()) list.sort((a, b) => inOrder(a, b));
    const loaded: StoryTrack = { version, storyId, changes, here, reads, castEvents: null, clocks: new Map(), ofFact: new Map(), rests: null, unread: new Map() };
    this.cache.set(storyId, loaded);
    return loaded;
  }

  /** The story's own record of who came and went, read the first time it is needed: another story asked only how its places stand never needs it. */
  private castEvents(t: StoryTrack): Map<number, Map<number, CastEvent>> {
    if (t.castEvents) return t.castEvents;
    const castEvents = new Map<number, Map<number, CastEvent>>();
    for (const m of this.db.all<{ id: number; scene_id: number; turn_id: number | null; data: string | null }>(
      "MATCH (n:Message) WHERE n.story_id = $storyId AND n.kind = 'cast' AND n.undone_at IS NULL RETURN n.id AS id, n.scene_id AS scene_id, n.turn_id AS turn_id, n.data AS data ORDER BY id",
      { storyId: t.storyId },
    )) {
      let data: CastEventData | null = null;
      try {
        data = m.data ? (JSON.parse(m.data) as CastEventData) : null;
      } catch {
        data = null;
      }
      if (!data || typeof data.personId !== "number") continue;
      const scene = castEvents.get(m.scene_id) ?? new Map<number, CastEvent>();
      const prev = scene.get(data.personId);
      const event: CastEvent = { id: m.id, turnId: m.turn_id, auto: data.auto === true, was: data.before ? data.before.present === true : null };
      if (prev) event.prev = prev;
      scene.set(data.personId, event);
      castEvents.set(m.scene_id, scene);
    }
    t.castEvents = castEvents;
    return castEvents;
  }

  /**
   * The clock as each rest of the rule book moved it (docs/rulebook.md R176). It is read back from the rest's own line,
   * so a rest that is taken back takes its hours with it.
   */
  private restsOf(t: StoryTrack): Map<number, Entry<TrackBody>[]> {
    if (t.rests) return t.rests;
    const rests = new Map<number, Entry<TrackBody>[]>();
    for (const m of this.db.all<{ id: number; scene_id: number; data: string | null }>(
      "MATCH (n:Message) WHERE n.story_id = $storyId AND n.kind = 'dice' AND n.undone_at IS NULL AND n.data CONTAINS '\"rest\":{' RETURN n.id AS id, n.scene_id AS scene_id, n.data AS data ORDER BY id",
      { storyId: t.storyId },
    )) {
      const rest = (JSON.parse(m.data ?? "{}") as { rest?: { hours?: number; from?: string; told?: true } }).rest;
      if (!rest || !(typeof rest.hours === "number" && rest.hours > 0)) continue;
      const body: TrackBody = { sceneId: m.scene_id, at: m.id, origin: "tracker", field: "time", value: "", quote: "", messageId: m.id, rest: { hours: rest.hours, from: rest.from ?? "", told: rest.told === true } };
      rests.set(m.scene_id, [...(rests.get(m.scene_id) ?? []), { id: 0, body } as Entry<TrackBody>]);
    }
    t.rests = rests;
    return rests;
  }

  /** Whether the tracker has read any reply of a story from this place in it on. */
  readFrom(storyId: number, at: number): boolean {
    return this.load(storyId).reads.some((r) => r.body.at >= at);
  }

  /** The newest reply of a story that still stands, without reading the story to find it. */
  newestReply(storyId: number): number | null {
    return this.db.get<{ id: number }>("MATCH (n:Message) WHERE n.story_id = $storyId AND n.role = 'narrator' AND n.undone_at IS NULL RETURN n.id AS id ORDER BY id DESC LIMIT 1", { storyId })?.id ?? null;
  }

  /** Where a change made now belongs: after everything the story holds so far. */
  private nowAt(storyId: number): number {
    return this.db.get<{ m: number | null }>("MATCH (n:Message) WHERE n.story_id = $storyId RETURN max(n.id) AS m", { storyId })?.m ?? 0;
  }

  // ---- how things stand ---------------------------------------------------------------

  /**
   * The facts of a scene as they stand: its row, and over it what the tracker
   * has read since each was last set by hand. With `before`, as they stood
   * just before that place in the story.
   */
  facts(storyId: number, sceneId: number, row: SceneFacts, before?: number): FactsNow {
    const track = this.load(storyId);
    const all = track.changes.get(sceneId) ?? [];
    const out: FactsNow = { ...row, moved: {}, locked: [] };
    const rests = this.restsOf(track).get(sceneId) ?? [];
    if (all.length === 0 && rests.length === 0) return out;
    for (const fact of SCENE_FACTS) {
      const key = FACT_OF[fact];
      let mine = track.ofFact.get(`${sceneId}|${fact}`);
      if (!mine) track.ofFact.set(`${sceneId}|${fact}`, (mine = [...all.filter((e) => e.body.field === fact), ...(fact === "time" ? rests : [])].sort((a, b) => inOrder(a, b, rank(a.body.origin), rank(b.body.origin)))));
      if (mine.length === 0) continue;
      const seen = before === undefined ? mine : mine.filter((e) => e.body.at < before);
      // What the row held at that moment: a later change by hand wrote over it, and says what was there.
      const later = before === undefined ? undefined : mine.find((e) => e.body.origin === "hand" && e.body.at >= before && e.body.rowWas !== undefined);
      let value = later?.body.rowWas ?? row[key];
      let from = 0;
      let locked = false;
      seen.forEach((e, i) => {
        if (e.body.origin !== "hand") return;
        from = i + 1;
        locked = e.body.lock === "on";
      });
      let quote = "";
      if (!locked && fact === "time") {
        // The moves are in the story's order, so those seen are the first of them: the clock after each is kept.
        const key = `${sceneId}|${from}|${value}`;
        let walk = track.clocks.get(key);
        if (!walk) track.clocks.set(key, (walk = []));
        for (let i = walk.length; i < seen.length - from; i++) {
          const prev = walk[i - 1] ?? { value, quote: "" };
          const e = mine[from + i];
          // A reply that tells of a rest is read from the clock as it stood before that rest, whose hours are on it already.
          const since = e?.body.since;
          const at = since === undefined ? -1 : mine.slice(from).findIndex((x) => x.body.at >= since);
          const base = at < 0 ? prev.value : at === 0 ? value : (walk[at - 1]?.value ?? prev.value);
          const moved = e?.body.rest ? restClock(prev.value, e.body.rest) : e?.body.move ? moveClock(base, e.body.move) : "";
          const next = moved && isLater(moved, prev.value) ? moved : "";
          walk.push(next ? { value: next, quote: e?.body.quote ?? "" } : prev);
        }
        const last = walk[seen.length - from - 1];
        if (last) ({ value, quote } = last);
      } else if (!locked) {
        for (const e of seen.slice(from)) {
          if (!e.body.value.trim()) continue;
          value = e.body.value;
          quote = e.body.quote;
        }
      }
      out[key] = value;
      if (quote) out.moved[fact] = quote;
      if (locked) out.locked.push(fact);
    }
    return out;
  }

  /** The clock of a scene as it stood right after one place in the story. */
  clockAt(storyId: number, sceneId: number, row: SceneFacts, at: number): string {
    return this.facts(storyId, sceneId, row, at + 1).storyTime;
  }

  /**
   * The comings and goings of one scene, the story's own and the reader's,
   * with one thing settled first: someone a reply put in the scene because
   * they speak in it, whom the reader found to be only a voice, was never
   * brought in by that reply. With `before`, as things stood just before that
   * place in the story.
   */
  private standing(t: StoryTrack, sceneId: number, before?: number): Standing {
    const events = new Map(this.castEvents(t).get(sceneId));
    const newest = new Map<number, Entry<HereBody>>();
    const voices = new Map<number, Set<number>>();
    for (const e of t.here.get(sceneId) ?? []) {
      if (e.personId === null || (before !== undefined && e.body.at >= before)) continue;
      if (e.body.apart) {
        const turns = voices.get(e.personId) ?? new Set<number>();
        turns.add(e.body.turn);
        voices.set(e.personId, turns);
      } else newest.set(e.personId, e);
    }
    const onlyHeard = new Map<number, boolean | null>();
    for (const [personId, turns] of voices) {
      let event = events.get(personId);
      let was: boolean | null | undefined;
      // Each reply that had them speak from afar is set aside, back to the last thing that really happened.
      while (event && event.auto && event.turnId !== null && turns.has(event.turnId)) {
        was = event.was;
        event = event.prev;
      }
      if (was === undefined) continue;
      if (event) events.set(personId, event);
      else events.delete(personId);
      onlyHeard.set(personId, was);
    }
    return { events, newest, onlyHeard };
  }

  /**
   * Who is in a scene: its own record, and over it what the tracker read of
   * people coming and going. Whichever is later in the story holds. Someone
   * the tracker read arriving, who is not on the scene's record, is added.
   * Someone who was only heard is not there for having spoken.
   */
  cast(storyId: number, sceneId: number, rows: readonly CastMember[], before?: number): CastMember[] {
    const t = this.load(storyId);
    if ((t.here.get(sceneId) ?? []).length === 0) return [...rows];
    const { events, newest, onlyHeard } = this.standing(t, sceneId, before);
    const out: CastMember[] = [];
    for (const r of rows) {
      let row = r;
      if (onlyHeard.has(r.personId)) {
        const was = onlyHeard.get(r.personId);
        // Not on the scene's list before they were heard: not on it now, unless the reader has since seen them come.
        if (was === null || was === undefined) continue;
        row = { ...r, present: was };
      }
      const k = newest.get(row.personId);
      out.push(k && holds(events, k) ? { ...row, present: k.body.here } : row);
    }
    const listed = new Set(out.map((r) => r.personId));
    for (const [personId, k] of newest) {
      // Someone the story showed arriving is in the scene's list from then on, and away once it showed them going.
      if (!listed.has(personId) && holds(events, k)) out.push({ personId, present: k.body.here, state: "" });
    }
    return out;
  }

  /** The newest coming or going the tracker read for each person in a scene, where it still holds. */
  moves(storyId: number, sceneId: number): Map<number, { here: boolean; quote: string; at: number }> {
    const { events, newest } = this.standing(this.load(storyId), sceneId);
    const out = new Map<number, { here: boolean; quote: string; at: number }>();
    for (const [personId, e] of newest) {
      if (holds(events, e)) out.set(personId, { here: e.body.here, quote: e.body.quote, at: e.body.at });
    }
    return out;
  }

  /** The people a reply put in a scene because they speak in it, in the order it did. */
  joinedIn(storyId: number, sceneId: number, turnId: number): number[] {
    const out: number[] = [];
    for (const [personId, event] of this.castEvents(this.load(storyId)).get(sceneId) ?? []) {
      if (event.auto && event.turnId === turnId) out.push(personId);
    }
    return out;
  }

  /**
   * Where in the story someone who is no longer in a scene went: the reply
   * the tracker read them leaving in, or the story's own record of it.
   * `byTracker` says which. Null when neither says they left.
   */
  leftAt(storyId: number, sceneId: number, personId: number): { at: number; byTracker: boolean } | null {
    const { events, newest } = this.standing(this.load(storyId), sceneId);
    const move = newest.get(personId);
    if (move && holds(events, move)) return move.body.here ? null : { at: move.body.at, byTracker: true };
    const event = events.get(personId);
    return event ? { at: event.id, byTracker: false } : null;
  }

  /** Everyone the tracker read arriving in a scene of this story, in the order it read them. */
  arrivals(storyId: number): number[] {
    const out: number[] = [];
    for (const list of this.load(storyId).here.values()) {
      for (const e of list) if (e.body.here && !e.body.apart && e.personId !== null && !out.includes(e.personId)) out.push(e.personId);
    }
    return out;
  }

  /**
   * Everything the tracker keeps in lines: about each person in a scene
   * (under their id) and about the scene itself (under null). The newest of
   * each stands, whoever set it. A line fixed by hand is not changed by a
   * reading until it is let go. With `before`, as they stood just before that
   * place in the story.
   */
  lines(storyId: number, sceneId: number, before?: number): Map<number | null, Record<string, TrackedValue>> {
    const out = new Map<number | null, Record<string, TrackedValue>>();
    for (const e of this.load(storyId).changes.get(sceneId) ?? []) {
      // How a place stands belongs to the place, not to this scene: see `stands`.
      if (isFact(e.body.field) || e.body.field === PLACE_STATE) continue;
      if (before !== undefined && e.body.at >= before) continue;
      const about = out.get(e.personId) ?? {};
      const was = about[e.body.field];
      const byHand = e.body.origin === "hand";
      if (!byHand && was?.locked) continue;
      about[e.body.field] = { text: e.body.value, origin: e.body.origin, locked: byHand ? e.body.lock === "on" : false, quote: e.body.quote };
      out.set(e.personId, about);
    }
    // A line that was cleared says nothing, unless it is fixed that way.
    for (const about of out.values()) {
      for (const [key, value] of Object.entries(about)) if (!value.text.trim() && !value.locked) delete about[key];
    }
    return out;
  }

  /** The tracker's reading of one reply, if it still counts: the newest one of the message it was read from. */
  /**
   * Everything this story has shown or been told about how places themselves
   * stand, in the order it belongs in the story. Which of it holds for a place
   * is worked out across stories, by whoever asks.
   */
  stands(storyId: number): Entry<TrackBody>[] {
    const out: Entry<TrackBody>[] = [];
    for (const list of this.load(storyId).changes.values()) for (const e of list) if (e.body.field === PLACE_STATE && e.body.place?.trim()) out.push(e);
    return out.sort((a, b) => inOrder(a, b, rank(a.body.origin), rank(b.body.origin)));
  }

  readOf(storyId: number, messageId: number): { runId: number | null; rejected: { text: string; reason: string; quote?: string }[] } | null {
    const read = this.load(storyId).reads.filter((r) => r.body.at === messageId).at(-1);
    return read ? { runId: read.runId, rejected: read.body.rejected } : null;
  }

  /**
   * The replies of a scene that the tracker has not read, oldest first. Only
   * replies that stand as they are shown and have their notes: a reading
   * belongs to the notes of its reply, so a reply without notes has nothing
   * for one to belong to.
   */
  unread(storyId: number, sceneId: number): UnreadReply[] {
    const t = this.load(storyId);
    const have = t.unread.get(sceneId);
    if (have) return have;
    const read = new Set(t.reads.map((r) => r.body.at));
    const live = liveRuns(this.db);
    const out = this.db
      .all<UnreadReply>(
        `MATCH (r:NoteRun), (t:Turn) WHERE t.id = r.turn_id AND r.kind = 'reply' AND r.story_id = $storyId AND t.scene_id = $sceneId AND r.message_id IS NOT NULL
         RETURN r.id AS runId, r.turn_id AS turnId, r.message_id AS messageId, r.variant_id AS variantId ORDER BY messageId`,
        { storyId, sceneId },
      )
      .filter((r) => live.has(r.runId))
      .filter((r) => !read.has(r.messageId));
    t.unread.set(sceneId, out);
    return out;
  }

  /**
   * Every line this story wrote down about its people and its scenes, and
   * every coming and going the tracker read in it, in the story's order. For
   * the page of how things came to be. A story nobody may read yet gives
   * nothing: its tracker is sealed with it.
   */
  past(storyId: number): { lines: Entry<TrackBody>[]; here: Entry<HereBody>[] } {
    if (this.sealedStory(storyId)) return { lines: [], here: [] };
    const t = this.load(storyId);
    const lines: Entry<TrackBody>[] = [];
    for (const list of t.changes.values()) for (const e of list) if (!isFact(e.body.field) && e.body.field !== PLACE_STATE) lines.push(e);
    lines.sort((a, b) => inOrder(a, b, rank(a.body.origin), rank(b.body.origin)));
    const here = [...t.here.values()].flat().sort((a, b) => inOrder(a, b));
    return { lines, here };
  }

  /** The facts of a scene that there is a record of having been set by hand. */
  byHand(storyId: number, sceneId: number): Set<SceneFact> {
    const out = new Set<SceneFact>();
    for (const e of this.load(storyId).changes.get(sceneId) ?? []) if (e.body.origin === "hand" && isFact(e.body.field)) out.add(e.body.field);
    return out;
  }

  /** The places a scene has been in, the newest first, down to the one it began in. */
  placesOf(storyId: number, sceneId: number, row: SceneFacts): string[] {
    const out: string[] = [];
    let locked = false;
    let first = row.place;
    let found = false;
    for (const e of this.load(storyId).changes.get(sceneId) ?? []) {
      if (e.body.field !== "place") continue;
      if (e.body.origin === "hand") {
        locked = e.body.lock === "on";
        // A change by hand wrote over the row. The first of them says what the scene began as.
        if (!found && e.body.rowWas !== undefined) [first, found] = [e.body.rowWas, true];
      } else if (locked) continue;
      out.push(e.body.value);
    }
    return [...out.reverse(), row.place, first];
  }

  /** Every change one reading made, as it was written down. */
  changesOf(storyId: number, runId: number): { changes: Entry<TrackBody>[]; here: Entry<HereBody>[] } {
    const t = this.load(storyId);
    return {
      changes: [...t.changes.values()].flat().filter((e) => e.runId === runId),
      here: [...t.here.values()].flat().filter((e) => e.runId === runId),
    };
  }

  // ---- writing ------------------------------------------------------------------------

  /**
   * Write down what one reading of a reply changed. It belongs to that
   * reading: it counts for as long as the reading does.
   */
  record(
    storyId: number,
    reading: { sceneId: number; runId: number; turnId: number; messageId: number; /** The rest that came just before it, by its line. */ since?: number },
    found: {
      facts: { fact: SceneFact; value: string; move?: TimeMove; quote: string; messageId: number | null }[];
      /** `personId` null is a line about the scene itself. */
      lines: { personId: number | null; line: string; text: string; quote: string; messageId: number | null }[];
      here: { personId: number; here: boolean; quote: string; messageId: number | null; apart?: boolean }[];
      /** How the place the scene is in at the end of the reply has itself been left. */
      stands?: { place: string; text: string; quote: string; messageId: number | null };
      rejected: { text: string; reason: string; quote?: string }[];
    },
  ): void {
    const { ledger, sealed } = this.ledger(storyId);
    const base = { storyId, runId: reading.runId, sealed };
    const at = reading.messageId;
    for (const f of found.facts) {
      const body: TrackBody = { sceneId: reading.sceneId, at, origin: "tracker", field: f.fact, value: f.value, quote: f.quote, messageId: f.messageId };
      if (f.move) body.move = f.move;
      if (f.move && reading.since !== undefined) body.since = reading.since;
      ledger.add({ ...base, kind: TRACK, body });
    }
    for (const l of found.lines) {
      const body: TrackBody = { sceneId: reading.sceneId, at, origin: "tracker", field: l.line, value: l.text, quote: l.quote, messageId: l.messageId };
      ledger.add(l.personId === null ? { ...base, kind: TRACK, body } : { ...base, kind: TRACK, personId: l.personId, body });
    }
    for (const h of found.here) {
      const body: HereBody = { sceneId: reading.sceneId, at, turn: reading.turnId, here: h.here, quote: h.quote, messageId: h.messageId };
      if (h.apart) body.apart = true;
      ledger.add({ ...base, kind: TRACK_HERE, personId: h.personId, body });
    }
    if (found.stands?.place.trim()) {
      const st = found.stands;
      const body: TrackBody = { sceneId: reading.sceneId, at, origin: "tracker", field: PLACE_STATE, value: st.text, quote: st.quote, messageId: st.messageId, place: st.place };
      ledger.add({ ...base, kind: TRACK, body });
    }
    const read: ReadBody = { sceneId: reading.sceneId, at, rejected: found.rejected };
    ledger.add({ ...base, kind: TRACK_READ, body: read });
  }

  /** How a place itself stands, written or fixed by hand from a scene of this story. */
  setStands(storyId: number, sceneId: number, place: string, set: { text: string; locked: boolean }): void {
    const { ledger, sealed } = this.ledger(storyId);
    const body: TrackBody = { sceneId, at: this.nowAt(storyId), origin: "hand", field: PLACE_STATE, value: set.text, quote: "", messageId: null, lock: set.locked ? "on" : "off", place };
    ledger.add({ kind: TRACK, storyId, sealed, body });
  }

  /**
   * A fact of a scene, set or fixed by hand. The caller writes the new value
   * into the scene's row: from here on the row is where it starts from.
   */
  handFact(storyId: number, sceneId: number, fact: SceneFact, set: { value: string; rowWas: string; locked: boolean }): void {
    const { ledger, sealed } = this.ledger(storyId);
    const body: TrackBody = {
      sceneId,
      at: this.nowAt(storyId),
      origin: "hand",
      field: fact,
      value: set.value,
      quote: "",
      messageId: null,
      lock: set.locked ? "on" : "off",
      rowWas: set.rowWas,
    };
    ledger.add({ kind: TRACK, storyId, sealed, body });
  }

  /** A line about a person or about the scene (person null), written or fixed by hand, or carried in from the scene before. */
  setLine(storyId: number, sceneId: number, personId: number | null, line: string, set: { text: string; locked: boolean; origin: "hand" | "carried" }): void {
    const { ledger, sealed } = this.ledger(storyId);
    const body: TrackBody = { sceneId, at: this.nowAt(storyId), origin: set.origin, field: line, value: set.text, quote: "", messageId: null };
    if (set.origin === "hand") body.lock = set.locked ? "on" : "off";
    ledger.add(personId === null ? { kind: TRACK, storyId, sealed, body } : { kind: TRACK, storyId, personId, sealed, body });
  }
}
