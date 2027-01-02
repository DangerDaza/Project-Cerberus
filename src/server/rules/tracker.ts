// The tracker: how things stand in a story right now, and in the world
// around it. One record, two views.
//
// The scene view sits with the story: the time, the place, the weather, who
// is here and what can be seen of each of them. It is brought up to date
// after every reply by a reader of its own (tracker-reader.ts), and whoever
// is playing can correct any of it by hand, or fix a line so the reader
// leaves it alone.
//
// The world view is a page of its own: where every person was last seen,
// across every story of the world, laid out by how far from the story they
// are, with the plots that are moving and the news that has come in.
//
// How the two fit with undo, with other versions of a reply and with changes
// by hand is in the notes at the top of db/trackdb.ts. The short of it:
// nothing the reader finds is written into a scene's own row, so nothing has
// to be put back when a reply is taken back.
//
// Nothing sealed reaches either view. A story nobody may read yet is not
// looked at for sightings, sealed plots are not listed, and the reader is
// never given anything sealed to begin with.

import { flatten } from "../../shared/quote.ts";
import { formatStoryTime, isLater, isStoryDate } from "../../shared/time.ts";
import {
  FACT_LABEL,
  LINE_LABEL,
  OWN_FIELD_LIMITS,
  PERSON_LINES,
  PLACE_STATE,
  PLACE_STATE_LABEL,
  SCENE_FACTS,
  TRACK_LIMITS,
  ownKey,
  type LineInput,
  type LockInput,
  type OwnField,
  type PersonLine,
  type PersonNow,
  type PlaceNow,
  type SceneFact,
  type SceneNow,
  type Sighting,
  type TrackChange,
  type TrackRead,
  type TrackedValue,
  type WorldNow,
} from "../../shared/tracker.ts";
import type { CastMember, DiceRoll, Scene, SceneInput } from "../../shared/types.ts";
import type { SceneEventData } from "../../shared/events.ts";
import type { UnreadReply } from "../db/trackdb.ts";
import { parseJson, type MessageRow, type TurnRow, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import type { PassagePiece } from "../memory/notetaker.ts";
import { changesView, findPlace, isPlace, linked, storyArea } from "./happenings.ts";
import { listPlots } from "./plots.ts";
import type { TrackerFound, TrackerInput } from "./tracker-reader.ts";

const FACT_KEY: Record<SceneFact, "storyTime" | "place" | "weather"> = { time: "storyTime", place: "place", weather: "weather" };
const isFact = (what: string): what is SceneFact => (SCENE_FACTS as readonly string[]).includes(what);
const isLine = (what: string): what is PersonLine => (PERSON_LINES as readonly string[]).includes(what);

// ---- fields of a world's own ----------------------------------------------------------

/** The fields this world has the tracker keep beside its own. */
export function ownFields(world: WorldDb): OwnField[] {
  try {
    const v: unknown = JSON.parse(world.getMeta("tracker_fields") || "[]");
    if (!Array.isArray(v)) return [];
    return v.filter(
      (f): f is OwnField =>
        typeof f === "object" && f !== null && typeof (f as OwnField).id === "number" && typeof (f as OwnField).name === "string" && ((f as OwnField).about === "scene" || (f as OwnField).about === "person"),
    );
  } catch {
    return [];
  }
}

/**
 * Set the fields of a world's own. One that is kept keeps its number, so what
 * the tracker holds under it stays; a new one gets a number never used before.
 */
export function setOwnFields(world: WorldDb, raw: unknown): OwnField[] {
  if (!Array.isArray(raw)) throw new UserError("That is not a list of fields.");
  if (raw.length > OWN_FIELD_LIMITS.fields) throw new UserError(`The scene tracker keeps at most ${OWN_FIELD_LIMITS.fields} fields of your own.`);
  const had = new Map(ownFields(world).map((f) => [f.id, f]));
  let next = Math.max(Number(world.getMeta("tracker_fields_next")) || 1, ...[...had.keys()].map((id) => id + 1));
  const out: OwnField[] = [];
  for (const item of raw) {
    const f = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const name = typeof f.name === "string" ? f.name.replace(/\s+/g, " ").trim().slice(0, OWN_FIELD_LIMITS.name) : "";
    if (!name) throw new UserError("Give every field a name.");
    if (out.some((o) => flatten(o.name) === flatten(name))) throw new UserError(`Two fields are called "${name}". Give each its own name.`);
    if ([...Object.values(FACT_LABEL), ...Object.values(LINE_LABEL), "Doing", "Look", "Seems"].some((l) => flatten(l) === flatten(name))) {
      throw new UserError(`The scene tracker already keeps "${name}" by itself. Call your field something else.`);
    }
    const about = f.about === "person" ? "person" : "scene";
    const hint = typeof f.hint === "string" ? f.hint.replace(/\s+/g, " ").trim().slice(0, OWN_FIELD_LIMITS.hint) : "";
    const kept = typeof f.id === "number" ? had.get(f.id) : undefined;
    // A field that changes from the scene's to each person's is a new field: what it held does not fit.
    const id = kept && kept.about === about && !out.some((o) => o.id === kept.id) ? kept.id : next++;
    out.push({ id, name, about, hint });
  }
  world.db.transaction(() => {
    world.setMeta("tracker_fields", JSON.stringify(out));
    world.setMeta("tracker_fields_next", String(next));
  });
  return out;
}

// ---- how a place itself stands --------------------------------------------------------

/** How one place has been left, with where that came from. */
export interface PlaceState extends TrackedValue {
  /** The place, by its listed name where it has one. */
  place: string;
}

/**
 * How each place itself stands, as one story sees it: what any story of the
 * world that may be read has shown of it, or been told by hand, the newest
 * holding. A place belongs to the world, so a window broken in one story is
 * broken in the next. Two things are left out: what a story that nobody may
 * read yet has shown, and what another story shows at a time this story has
 * not reached. With `before`, as this story had it just before that place in it.
 *
 * By the place's name, flattened: ask with `placeKey`.
 */
export function placeStates(world: WorldDb, storyId: number, before?: number): Map<string, PlaceState> {
  const places = world.listPlaces();
  const story = world.getStory(storyId);
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const stories = world.listStories().map((st) => st.id);
  if (story && !stories.includes(storyId)) stories.push(storyId);
  const items: { place: string; when: string; id: number; origin: TrackedValue["origin"]; text: string; quote: string; lock: boolean }[] = [];
  for (const id of stories) {
    for (const e of world.track.stands(id)) {
      if (id === storyId && before !== undefined && e.body.at >= before) continue;
      const row = world.rawScene(e.body.sceneId);
      const when = row ? world.track.clockAt(id, e.body.sceneId, row, e.body.at) : "";
      // Another story's tomorrow has not happened here yet.
      if (id !== storyId && isStoryDate(when) && isStoryDate(clock) && isLater(when, clock)) continue;
      items.push({ place: e.body.place ?? "", when, id: e.id, origin: e.body.origin, text: e.body.value, quote: e.body.quote, lock: e.body.lock === "on" });
    }
  }
  // By story time where both have one, otherwise in the order they were written down.
  items.sort((a, b) => (isStoryDate(a.when) && isStoryDate(b.when) && a.when.trim() !== b.when.trim() ? (isLater(a.when, b.when) ? 1 : -1) : a.id - b.id));
  const out = new Map<string, PlaceState>();
  for (const item of items) {
    const key = placeKey(places, item.place);
    const was = out.get(key);
    const byHand = item.origin === "hand";
    if (!byHand && was?.locked) continue;
    out.set(key, { place: findPlace(places, item.place)?.name ?? item.place.trim(), text: item.text, origin: item.origin, locked: byHand ? item.lock : false, quote: item.quote });
  }
  // A state that was cleared says nothing, unless it is fixed that way.
  for (const [key, value] of out) if (!value.text.trim() && !value.locked) out.delete(key);
  return out;
}

/** The name a place's state is kept under: its listed name where it has one, flattened. */
export function placeKey(places: readonly { name: string }[], name: string): string {
  return flatten(findPlace(places as Parameters<typeof findPlace>[0], name)?.name ?? name);
}

// ---- the reader's side ----------------------------------------------------------------

/** The rest a reply tells of: the first one of its turn that moved the clock, by its line. */
function restBefore(world: WorldDb, turnId: number, messageId: number): number | undefined {
  return world.turnMessages(turnId).find((m) => m.id < messageId && m.kind === "dice" && ((parseJson<DiceRoll>(m.data)?.rest?.hours ?? 0) > 0))?.id;
}

/**
 * What the reader is shown for one reply: how things stood just before it,
 * and the passage. Null when the reply's scene is gone.
 */
export function trackerInput(world: WorldDb, storyId: number, turn: TurnRow, message: MessageRow, passage: PassagePiece[]): TrackerInput | null {
  const story = world.getStory(storyId);
  const row = world.rawScene(turn.scene_id);
  if (!story || !row) return null;
  const facts = world.track.facts(storyId, row.id, row, message.id);
  // A rest has put its hours on the clock already. The reader is told the time from before it, and what it reads counts from there.
  const rest = restBefore(world, turn.id, message.id);
  const clock = rest === undefined ? facts.storyTime : world.track.facts(storyId, row.id, row, rest).storyTime;
  const lines = world.track.lines(storyId, row.id, message.id);
  // What is fixed is taken as it is now: fixing something after a reply still holds when that reply is read again.
  const now = world.track.lines(storyId, row.id);
  const before = new Map<number | null, Record<string, { text: string; locked: boolean }>>();
  for (const about of new Set([...lines.keys(), ...now.keys()])) {
    const out: Record<string, { text: string; locked: boolean }> = {};
    for (const key of new Set([...Object.keys(lines.get(about) ?? {}), ...Object.keys(now.get(about) ?? {})])) {
      out[key] = { text: lines.get(about)?.[key]?.text ?? "", locked: now.get(about)?.[key]?.locked === true };
    }
    before.set(about, out);
  }
  const joined = world.track.joinedIn(storyId, row.id, turn.id).filter((id) => id !== story.player_id);
  // How each place stood before the passage. What is fixed is taken as it is now, like the lines.
  const fixedNow = placeStates(world, storyId);
  const stood = placeStates(world, storyId, message.id);
  const stands = [...new Set([...stood.keys(), ...fixedNow.keys()])].map((key) => ({
    place: (stood.get(key) ?? fixedNow.get(key))!.place,
    text: stood.get(key)?.text ?? "",
    locked: fixedNow.get(key)?.locked === true,
  }));
  return {
    people: world.listPeople().map((p) => ({ id: p.id, name: p.name })),
    places: world.listPlaces().map((p) => p.name),
    stands,
    playerId: story.player_id,
    before: {
      seq: row.seq,
      place: facts.place,
      storyTime: clock,
      weather: facts.weather,
      // Whoever this reply put in the scene for speaking was not there before it. The reader is told so, and asked whether they really came.
      presentIds: world.track
        .cast(storyId, row.id, world.rawCast(row.id), message.id)
        .filter((c) => c.present && !joined.includes(c.personId))
        .map((c) => c.personId),
      joinedIds: joined,
      lines: before,
    },
    locked: world.track.facts(storyId, row.id, row).locked,
    fields: ownFields(world),
    passage,
  };
}

/** Write down what the reader found in one reply. It counts for as long as that reading of the reply does. */
export function recordReading(world: WorldDb, storyId: number, reading: { runId: number; turn: TurnRow; messageId: number }, found: TrackerFound): void {
  const { stands, ...rest } = found;
  // What was found about the place itself is about the place the scene is in once the reply is over.
  const row = stands ? world.rawScene(reading.turn.scene_id) : undefined;
  const place = stands && row ? (found.facts.find((f) => f.fact === "place")?.value ?? world.track.facts(storyId, row.id, row, reading.messageId).place) : "";
  const since = restBefore(world, reading.turn.id, reading.messageId);
  world.track.record(
    storyId,
    { sceneId: reading.turn.scene_id, runId: reading.runId, turnId: reading.turn.id, messageId: reading.messageId, ...(since === undefined ? {} : { since }) },
    stands && place.trim() ? { ...rest, stands: { ...stands, place: findPlace(world.listPlaces(), place)?.name ?? place.trim() } } : rest,
  );
}

// ---- replies read late ---------------------------------------------------------------

/** The replies of the scene the story is in that have their notes and that the tracker has not read, oldest first. */
export function unreadReplies(world: WorldDb, storyId: number): UnreadReply[] {
  const scene = world.currentScene(storyId);
  return scene ? world.track.unread(storyId, scene.id) : [];
}

/** Where and when a scene began, as the story's own record of its opening has it. */
function sceneBegan(world: WorldDb, sceneId: number): SceneInput | null {
  const row = world.db.get<{ data: string | null }>("MATCH (n:Message) WHERE n.scene_id = $sceneId AND n.kind = 'scene' RETURN n.id AS id, n.data AS data ORDER BY id LIMIT 1", { sceneId });
  try {
    const start = row?.data ? (JSON.parse(row.data) as SceneEventData).start : undefined;
    return start && typeof start.place === "string" && typeof start.storyTime === "string" && typeof start.weather === "string" ? start : null;
  } catch {
    return null;
  }
}

/**
 * Called before replies from earlier in a scene are read late. A fact that
 * the scene holds differently from how the scene began, with no record of
 * when it was changed, was changed by hand before such records were kept.
 * Nothing says where in the scene that was, so it is written down as changed
 * now: it stands over everything read from earlier in the scene, and only a
 * reply after this moment moves it. Gives back the facts it did that for.
 */
export function holdUnrecorded(world: WorldDb, storyId: number): SceneFact[] {
  const scene = world.currentScene(storyId);
  const row = scene ? world.rawScene(scene.id) : undefined;
  const began = scene ? sceneBegan(world, scene.id) : null;
  if (!scene || !row || !began) return [];
  const known = world.track.byHand(storyId, scene.id);
  const held: SceneFact[] = [];
  world.db.transaction(() => {
    for (const fact of SCENE_FACTS) {
      const key = FACT_KEY[fact];
      if (known.has(fact) || row[key].trim() === began[key].trim()) continue;
      world.track.handFact(storyId, scene.id, fact, { value: row[key], rowWas: began[key], locked: false });
      held.push(fact);
    }
  });
  return held;
}

// ---- the scene view -------------------------------------------------------------------

function minutesWords(minutes: number): string {
  if (minutes < 60) return `${minutes} min later`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""} later`;
  const days = Math.floor(minutes / 1440);
  return `${days} ${days === 1 ? "day" : "days"} later`;
}

/** What the reader's newest reading changed, in words. */
function readOf(world: WorldDb, storyId: number, fields: readonly OwnField[]): TrackRead {
  const last = world.track.newestReply(storyId);
  const read = last === null ? null : world.track.readOf(storyId, last);
  if (!read || read.runId === null) return { state: "none", changes: [], rejected: [] };
  const { changes, here } = world.track.changesOf(storyId, read.runId);
  const name = (id: number | null): string => (id === null ? "" : (world.getPerson(id)?.name ?? ""));
  const fieldName = (key: string): string => fields.find((f) => ownKey(f.id) === key)?.name ?? "";
  const out: TrackChange[] = [];
  // Someone who has been deleted since is not there, to this list as to every other.
  const gone = (id: number | null): boolean => id !== null && !world.getPerson(id);
  for (const c of changes) {
    const b = c.body;
    if (gone(c.personId)) continue;
    if (b.field === "time") out.push({ about: FACT_LABEL.time, text: b.move && "minutes" in b.move ? minutesWords(b.move.minutes) : formatStoryTime(b.value), quote: b.quote });
    else if (isFact(b.field)) out.push({ about: FACT_LABEL[b.field], text: b.value, quote: b.quote });
    else if (b.field === PLACE_STATE) out.push({ about: b.place ?? FACT_LABEL.place, text: `${PLACE_STATE_LABEL}: ${b.value}`, quote: b.quote });
    else if (isLine(b.field)) out.push({ about: name(c.personId), text: `${LINE_LABEL[b.field]}: ${b.value}`, quote: b.quote });
    else if (fieldName(b.field)) out.push({ about: c.personId === null ? fieldName(b.field) : name(c.personId), text: c.personId === null ? b.value : `${fieldName(b.field)}: ${b.value}`, quote: b.quote });
  }
  for (const h of here) if (!gone(h.personId)) out.push({ about: name(h.personId), text: h.body.apart ? "Only heard, not in the scene." : h.body.here ? "Came into the scene." : "Left the scene.", quote: h.body.quote });
  return { state: "read", changes: out, rejected: read.rejected };
}

/** The scene view of a story: how things stand where it is. */
export function sceneNow(world: WorldDb, storyId: number): SceneNow | null {
  const story = world.getStory(storyId);
  const scene = world.currentScene(storyId);
  const row = scene ? world.rawScene(scene.id) : undefined;
  if (!story || !scene || !row) return null;
  const facts = world.track.facts(storyId, scene.id, row);
  const lines = world.track.lines(storyId, scene.id);
  const moves = world.track.moves(storyId, scene.id);
  const fields = ownFields(world);
  const ownOf = (about: number | null, kind: OwnField["about"]): Record<string, TrackedValue> => {
    const kept = lines.get(about) ?? {};
    const out: Record<string, TrackedValue> = {};
    for (const f of fields) if (f.about === kind && kept[ownKey(f.id)]) out[ownKey(f.id)] = kept[ownKey(f.id)]!;
    return out;
  };
  const people: PersonNow[] = world.listCast(scene.id).map((c) => {
    const kept = lines.get(c.personId) ?? {};
    const mine: Partial<Record<PersonLine, TrackedValue>> = {};
    for (const l of PERSON_LINES) if (kept[l]) mine[l] = kept[l];
    const move = moves.get(c.personId);
    return {
      personId: c.personId,
      name: world.getPerson(c.personId)?.name ?? "",
      present: c.present,
      player: c.personId === story.player_id,
      lines: mine,
      own: ownOf(c.personId, "person"),
      moved: move ? { here: move.here, quote: move.quote } : null,
    };
  });
  people.sort((a, b) => Number(b.player) - Number(a.player) || Number(b.present) - Number(a.present));
  return {
    sceneId: scene.id,
    seq: scene.seq,
    place: facts.place,
    storyTime: facts.storyTime,
    weather: facts.weather,
    moved: facts.moved,
    locked: facts.locked,
    fields,
    own: ownOf(null, "scene"),
    stands: standsAt(world, storyId, facts.place),
    people,
    read: readOf(world, storyId, fields),
    // Whether they are being read right now is known to whoever does the reading, and added there.
    behind: { unread: world.track.unread(storyId, scene.id).length, reading: null, said: "" },
  };
}

/** How the place of that name itself stands, as this story sees it. Null when nothing is kept about it. */
function standsAt(world: WorldDb, storyId: number, place: string): TrackedValue | null {
  if (!place.trim()) return null;
  const found = placeStates(world, storyId).get(placeKey(world.listPlaces(), place));
  return found ? { text: found.text, origin: found.origin, locked: found.locked, quote: found.quote } : null;
}

/**
 * Tells what someone was doing before the last fight of this scene ended. A
 * fight is played between two replies, so nobody has read what it changed,
 * and whoever was charging is not charging any more. A line set by hand stands.
 */
function beforeLastFight(world: WorldDb, storyId: number, sceneId: number): (personId: number, doing: TrackedValue) => boolean {
  const end = world.listMessages(storyId).findLast((m) => {
    if (m.scene_id !== sceneId || m.kind !== "dice" || !m.data?.includes('"fight"')) return false;
    try {
      return (JSON.parse(m.data) as DiceRoll).fight?.type === "end";
    } catch {
      return false;
    }
  });
  if (!end) return () => false;
  const then = world.track.lines(storyId, sceneId, end.id);
  return (personId, doing) => {
    const was = then.get(personId)?.doing;
    return doing.origin === "tracker" && was !== undefined && was.text === doing.text && was.quote === doing.quote;
  };
}

/**
 * What the narrator is told about how the people here are, for this reply:
 * what each is doing and how they look, and the fields of the world's own.
 * How someone "seems" is left out on purpose: told a mood, a narrator keeps
 * writing that mood. Empty when the tracker holds nothing.
 */
export function standingLines(world: WorldDb, storyId: number): string {
  const now = sceneNow(world, storyId);
  if (!now) return "";
  const over = beforeLastFight(world, storyId, now.sceneId);
  const out: string[] = [];
  if (now.stands?.text.trim()) out.push(`${now.place.trim() || "This place"}, as it has been left: ${now.stands.text.trim()}`);
  for (const f of now.fields) {
    const v = f.about === "scene" ? now.own[ownKey(f.id)] : undefined;
    if (v?.text.trim()) out.push(`${f.name}: ${v.text.trim()}`);
  }
  for (const p of now.people) {
    if (!p.present) continue;
    const bits: string[] = [];
    if (!p.player && p.lines.doing?.text.trim() && !over(p.personId, p.lines.doing)) bits.push(p.lines.doing.text.trim().replace(/[.]+$/, ""));
    if (!p.player && p.lines.look?.text.trim()) bits.push(`looks: ${p.lines.look.text.trim().replace(/[.]+$/, "")}`);
    for (const f of now.fields) {
      const v = f.about === "person" ? p.own[ownKey(f.id)] : undefined;
      if (v?.text.trim()) bits.push(`${f.name.toLowerCase()}: ${v.text.trim().replace(/[.]+$/, "")}`);
    }
    if (bits.length > 0) out.push(`${p.name}: ${bits.join("; ")}.`);
  }
  return out.join("\n");
}

// ---- changes by hand ------------------------------------------------------------------

/**
 * The facts of a scene, set by hand. Only what was really changed is written:
 * a fact left as it was shown keeps following the story.
 */
export function changeScene(world: WorldDb, storyId: number, input: SceneInput): void {
  const scene = world.currentScene(storyId);
  const row = scene ? world.rawScene(scene.id) : undefined;
  if (!scene || !row) return;
  const locked = world.track.facts(storyId, scene.id, row).locked;
  world.db.transaction(() => {
    const next: SceneInput = { place: row.place, storyTime: row.storyTime, weather: row.weather };
    for (const fact of SCENE_FACTS) {
      const key = FACT_KEY[fact];
      const value = input[key].trim();
      if (value === scene[key].trim()) continue;
      world.track.handFact(storyId, scene.id, fact, { value, rowWas: row[key], locked: locked.includes(fact) });
      next[key] = value;
    }
    world.updateScene(scene.id, next);
  });
}

function sceneOf(world: WorldDb, storyId: number): { scene: Scene; row: Scene; cast: CastMember[] } {
  const scene = world.currentScene(storyId);
  const row = scene ? world.rawScene(scene.id) : undefined;
  if (!scene || !row) throw new UserError("That story has no scene.", 404);
  return { scene, row, cast: world.listCast(scene.id) };
}

/** Which line a change by hand is about, checked: a line the tracker keeps, about someone in the scene or the scene itself. */
function lineOf(world: WorldDb, cast: readonly CastMember[], what: string, personId: number | undefined): { key: string; personId: number | null } {
  if (isLine(what)) {
    if (personId === undefined || !cast.some((c) => c.personId === personId)) throw new UserError("That person isn't in this scene.", 404);
    return { key: what, personId };
  }
  const field = ownFields(world).find((f) => ownKey(f.id) === what);
  if (!field) throw new UserError("The scene tracker keeps no such line.", 404);
  if (field.about === "scene") return { key: what, personId: null };
  if (personId === undefined || !cast.some((c) => c.personId === personId)) throw new UserError("That person isn't in this scene.", 404);
  return { key: what, personId };
}

/** Write a line by hand. It stands until a later reply changes it, or for good when it is fixed. */
export function setLine(world: WorldDb, storyId: number, input: LineInput): void {
  const { scene, cast } = sceneOf(world, storyId);
  if (String(input.line) === PLACE_STATE) {
    if (!scene.place.trim()) throw new UserError("This scene has no place yet. Give it one first.");
    const state = String(input.text ?? "").replace(/\s+/g, " ").trim().slice(0, TRACK_LIMITS.stands);
    const had = standsAt(world, storyId, scene.place);
    if ((had?.text ?? "") === state) return;
    world.track.setStands(storyId, scene.id, scene.place, { text: state, locked: had?.locked === true });
    return;
  }
  const { key, personId } = lineOf(world, cast, String(input.line), input.personId);
  const text = String(input.text ?? "").replace(/\s+/g, " ").trim().slice(0, TRACK_LIMITS.line);
  const was = world.track.lines(storyId, scene.id).get(personId)?.[key];
  if ((was?.text ?? "") === text) return;
  world.track.setLine(storyId, scene.id, personId, key, { text, locked: was?.locked === true, origin: "hand" });
}

/** Fix a fact or a line as it stands, so the reader leaves it alone, or let it go again. */
export function setLock(world: WorldDb, storyId: number, input: LockInput): void {
  const { scene, row, cast } = sceneOf(world, storyId);
  const locked = input.locked === true;
  const what = String(input.what);
  if (what === PLACE_STATE) {
    if (!scene.place.trim()) throw new UserError("This scene has no place yet. Give it one first.");
    const had = standsAt(world, storyId, scene.place);
    if ((had?.locked === true) === locked) return;
    world.track.setStands(storyId, scene.id, scene.place, { text: had?.text ?? "", locked });
    return;
  }
  if (isFact(what)) {
    const key = FACT_KEY[what];
    if (world.track.facts(storyId, scene.id, row).locked.includes(what) === locked) return;
    world.db.transaction(() => {
      // From here on the scene's own row holds it: what the reader had found until now is written in.
      world.track.handFact(storyId, scene.id, what, { value: scene[key], rowWas: row[key], locked });
      world.updateScene(scene.id, { place: row.place, storyTime: row.storyTime, weather: row.weather, [key]: scene[key] });
    });
    return;
  }
  const { key, personId } = lineOf(world, cast, what, input.personId);
  const was = world.track.lines(storyId, scene.id).get(personId)?.[key];
  if ((was?.locked === true) === locked) return;
  world.track.setLine(storyId, scene.id, personId, key, { text: was?.text ?? "", locked, origin: "hand" });
}

/**
 * When a scene ends: what carries into the next one. How someone looks goes
 * with them when the next scene is on the same day; what they were doing and
 * how they seemed belonged to the scene that ended. The fields of the world's
 * own always carry: nobody said they are about one scene.
 */
export function carryOver(world: WorldDb, storyId: number, from: Scene, next: Scene, ids: readonly number[]): void {
  const lines = world.track.lines(storyId, from.id);
  if (lines.size === 0) return;
  const sameDay = !isStoryDate(from.storyTime) || !isStoryDate(next.storyTime) || from.storyTime.slice(0, 10) === next.storyTime.slice(0, 10);
  const own = new Set(ownFields(world).map((f) => ownKey(f.id)));
  const carry = (about: number | null): void => {
    for (const [key, value] of Object.entries(lines.get(about) ?? {})) {
      const goes = own.has(key) || (key === "look" && sameDay);
      if (!goes || (!value.text.trim() && !value.locked)) continue;
      world.track.setLine(storyId, next.id, about, key, value.locked ? { text: value.text, locked: true, origin: "hand" } : { text: value.text, locked: false, origin: "carried" });
    }
  };
  carry(null);
  for (const id of ids) carry(id);
}

// ---- the world view -------------------------------------------------------------------

interface Seen extends Sighting {
  sceneId: number;
}

/** Whether sighting `a` is newer than `b`: by story time where both have one, else by which scene began later. */
function newer(a: Seen, b: Seen): boolean {
  if (a.there !== b.there) return a.there;
  if (isStoryDate(a.when) && isStoryDate(b.when) && a.when.trim() !== b.when.trim()) return isLater(a.when, b.when) || !isLater(b.when, a.when) && a.sceneId > b.sceneId;
  return a.sceneId > b.sceneId;
}

/**
 * Where each person was last seen, in any story of this world that may be
 * read. Someone still in a scene that is going on is there now. Someone who
 * left, or whose scene ended, was last seen where and when that scene then stood.
 */
export function lastSeen(world: WorldDb, forStoryId: number): Map<number, Sighting> {
  const best = new Map<number, Seen>();
  for (const story of world.listStories()) {
    const scenes = world.listScenes(story.id);
    for (const scene of scenes) {
      const row = world.rawScene(scene.id);
      if (!row) continue;
      const lines = world.track.lines(story.id, scene.id);
      for (const c of world.listCast(scene.id)) {
        let place = scene.place;
        let when = scene.storyTime;
        if (!c.present) {
          const left = world.track.leftAt(story.id, scene.id, c.personId);
          if (left) {
            // Read leaving in a reply: the place as it was before that reply moved anything, the clock as it stood after.
            place = world.track.facts(story.id, scene.id, row, left.byTracker ? left.at : left.at + 1).place;
            when = world.track.clockAt(story.id, scene.id, row, left.at);
          }
        }
        const seen: Seen = {
          personId: c.personId,
          name: world.getPerson(c.personId)?.name ?? "",
          place,
          when,
          there: c.present && scene.status === "open",
          doing: c.present && scene.status === "open" && c.personId !== story.playerId ? (lines.get(c.personId)?.doing?.text ?? "") : "",
          story: story.id === forStoryId ? "" : story.title,
          sceneId: scene.id,
        };
        const had = best.get(c.personId);
        if (!had || newer(seen, had)) best.set(c.personId, seen);
      }
    }
  }
  const out = new Map<number, Sighting>();
  for (const [id, s] of best) out.set(id, { personId: s.personId, name: s.name, place: s.place, when: s.when, there: s.there, doing: s.doing, story: s.story });
  return out;
}

/** The world view of one story: everything the tracker holds, laid out by how far from the story it is. */
export function worldNow(world: WorldDb, storyId: number): WorldNow | null {
  const story = world.getStory(storyId);
  const here = sceneNow(world, storyId);
  if (!story || !here) return null;
  const places = world.listPlaces();
  const area = linked(world) ? storyArea(world, storyId, places) : "";
  const hereIds = new Set(here.people.filter((p) => p.present).map((p) => p.personId));
  const seen = [...lastSeen(world, storyId).values()].filter((s) => !hereIds.has(s.personId));
  const news = changesView(world, storyId).moved;
  const placed = new Set<number>();
  const at = (name: string): Sighting[] => {
    const found = seen.filter((s) => !placed.has(s.personId) && s.place.trim() && findPlace(places, s.place)?.name === name);
    for (const s of found) placed.add(s.personId);
    return found;
  };
  const states = placeStates(world, storyId);
  const all: PlaceNow[] = places.map((p) => ({
    name: p.name,
    area: p.part,
    state: states.get(flatten(p.name))?.text.trim() ?? "",
    people: at(p.name),
    lately: news.filter((n) => isPlace(p, n.where)).slice(0, 3).map((n) => ({ what: n.what, when: n.when })),
  }));
  // A place the story named itself, which is not on the world's list, is still a place once something is kept about it.
  // A place that was deleted from the list stays off this page, whatever is kept about it.
  const listed = new Set([...places, ...world.listDeleted().places].map((p) => flatten(p.name)));
  for (const [key, st] of states) {
    if (listed.has(key) || !st.text.trim() || key === flatten(here.place)) continue;
    const found = seen.filter((sg) => !placed.has(sg.personId) && flatten(sg.place) === key);
    for (const sg of found) placed.add(sg.personId);
    all.push({ name: st.place, area: "", state: st.text.trim(), people: found, lately: [] });
  }
  const hereName = findPlace(places, here.place)?.name;
  const isNear = (p: PlaceNow): boolean => p.name === hereName || (area !== "" && flatten(p.area) === area);
  const busy = (p: PlaceNow): number => p.people.length + p.lately.length;
  const near = all.filter(isNear).sort((a, b) => Number(b.name === hereName) - Number(a.name === hereName) || busy(b) - busy(a));
  const far = all.filter((p) => !isNear(p)).sort((a, b) => busy(b) - busy(a));
  const known = new Set([...hereIds, ...seen.map((s) => s.personId)]);
  return {
    world: { id: world.id, name: world.getMeta("name") || world.id },
    story: { id: story.id, title: story.title },
    here,
    area: places.find((p) => p.name === hereName)?.part ?? "",
    near,
    far,
    elsewhere: seen.filter((s) => !placed.has(s.personId)),
    unseen: world
      .listPeople()
      .filter((p) => !known.has(p.id) && p.id !== story.player_id)
      .map((p) => p.name),
    plots: linked(world)
      ? listPlots(world).map((p) => ({
          id: p.id,
          title: p.title,
          where: p.where,
          done: p.done,
          steps: p.steps.length,
          state: p.state,
          next: p.state === "moving" ? (p.dates[p.done] ?? "") : "",
        }))
      : [],
    news,
  };
}
