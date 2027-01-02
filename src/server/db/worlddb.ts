// One world, one file, kept as a graph: things, and the links between them
// (graphschema.ts). Everything a world knows lives here.
//
// Every row that a reply causes carries that reply's turn id. Undo marks the
// turn and everything tagged with it as undone; nothing is ever lost by
// accident, and later steps (memory notes, conditions, the heads' points) hang
// their own rows on the same turn id.

import { createHash } from "node:crypto";
import { cleanHex } from "../../shared/colour.ts";
import type {
  CastMember,
  Deleted,
  DeletedThing,
  EventKind,
  Failure,
  MessageRole,
  Person,
  PersonInput,
  Place,
  PlaceInput,
  Scene,
  SceneInput,
  StorySummary,
  Timing,
  Usage,
  VariantStatus,
  WorldInput,
} from "../../shared/types.ts";
import { MemoryDb } from "./memorydb.ts";
import type { Graph } from "./graph.ts";
import { openWorldGraph } from "./graphworld.ts";
import { RulesDb, Scrambler } from "./rulesdb.ts";
import { runCounts } from "./live.ts";
import { now } from "./sqlite.ts";
import { namesIn, renamed, runsIn, sizeOf, upFrom, withInside, type PlaceRow } from "./places.ts";
import { UserError } from "../errors.ts";
import { TrackDb } from "./trackdb.ts";

// ---- row shapes ------------------------------------------------------------

interface PersonRow {
  id: number;
  name: string;
  role: "player" | "cast";
  summary: string;
  look: string;
  voice: string;
  sample_lines: string;
  want: string;
  refuses: string;
  notes: string;
  private_notes: string;
  /** The stamp of their picture, or empty. */
  picture: string;
}

interface SceneRow {
  id: number;
  story_id: number;
  seq: number;
  place: string;
  story_time: string;
  weather: string;
  status: "open" | "ended" | "undone";
}

export interface StoryRow {
  id: number;
  title: string;
  player_id: number;
  opening: string;
  created_at: string;
  last_played_at: string | null;
  /** 1 while the app plays this story and nobody may read it. */
  sealed: number;
}

export interface TurnRow {
  id: number;
  story_id: number;
  scene_id: number;
  kind: "opening" | "send" | "continue";
  note: string;
  created_at: string;
  undone_at: string | null;
}

export interface MessageRow {
  id: number;
  story_id: number;
  scene_id: number;
  turn_id: number | null;
  role: MessageRole;
  kind: EventKind | null;
  text: string;
  data: string | null;
  active_variant_id: number | null;
  created_at: string;
  undone_at: string | null;
}

export interface VariantRow {
  id: number;
  message_id: number;
  text: string;
  status: VariantStatus;
  edited: number;
  connection_name: string;
  model: string;
  stop_reason: string;
  usage: string | null;
  timing: string | null;
  cost_usd: number | null;
  failure: string | null;
  prompt: string | null;
  created_at: string;
}

/** A version of a reply without its words and without the prompt saved with it. */
export type VariantFacts = Omit<VariantRow, "text" | "prompt" | "created_at">;
const VARIANT_FACTS = ["id", "message_id", "status", "edited", "connection_name", "model", "stop_reason", "usage", "timing", "cost_usd", "failure"] as const satisfies readonly (keyof VariantFacts)[];

/** Pictures and the like are kept as text, since the graph takes no bytes from here. */
export const toText = (bytes: Uint8Array): string => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
export const fromText = (kept: string): Uint8Array => new Uint8Array(Buffer.from(kept, "base64"));


/** A person's card as it is kept. */
const written = (p: PersonInput) => ({
  name: p.name.trim(),
  role: p.role,
  summary: p.summary.trim(),
  look: p.look.trim(),
  voice: p.voice.trim(),
  sample_lines: p.sampleLines.trim(),
  want: p.want.trim(),
  refuses: p.refuses.trim(),
  notes: p.notes.trim(),
  private_notes: p.privateNotes.trim(),
});

function toPerson(r: PersonRow, colour = ""): Person {
  return {
    id: r.id,
    name: r.name,
    role: r.role,
    summary: r.summary,
    look: r.look,
    voice: r.voice,
    sampleLines: r.sample_lines,
    want: r.want,
    refuses: r.refuses,
    notes: r.notes,
    privateNotes: r.private_notes,
    picture: r.picture,
    colour,
  };
}

function toScene(r: SceneRow): Scene {
  return {
    id: r.id,
    seq: r.seq,
    place: r.place,
    storyTime: r.story_time,
    weather: r.weather,
    status: r.status === "ended" ? "ended" : "open",
  };
}

export function parseJson<T>(text: string | null): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** The kinds of thing a world can have deleted and put back. */
export type DeletedKind = keyof Deleted;
const DELETED_KINDS: readonly DeletedKind[] = ["stories", "people", "places"];
const NOTHING_DELETED: ReadonlySet<number> = new Set<number>();

// ---- the world -------------------------------------------------------------

export class WorldDb {
  readonly id: string;
  readonly db: Graph;
  /** What the world remembers. */
  readonly memory: MemoryDb;
  /** Conditions, phases, what was said and what was true, and anything sealed. */
  readonly rules: RulesDb;
  /** How each scene has moved since it was set: what the tracker read from the replies. */
  readonly track: TrackDb;

  constructor(id: string, path: string) {
    this.id = id;
    this.db = openWorldGraph(path);
    this.memory = new MemoryDb(this.db);
    this.rules = new RulesDb(this.db, () => this.sealKey());
    this.track = new TrackDb(this.db, this.rules);
  }

  /** The key sealed entries are scrambled with. Made the first time it is needed. */
  private sealKey(): string {
    let key = this.getMeta("seal_key");
    if (!key) {
      key = Scrambler.newKey();
      this.setMeta("seal_key", key);
    }
    return key;
  }

  close(): void {
    this.db.close();
  }

  // meta

  getMeta(key: string): string {
    return this.db.things<{ value: string }>("Meta", "n.key = $key", { key }, "n.key")[0]?.value ?? "";
  }

  setMeta(key: string, value: string): void {
    this.db.run(["Meta"], "MERGE (n:Meta {key: $key}) SET n.value = $value", { key, value });
  }

  getWorldInput(): WorldInput {
    return { name: this.getMeta("name"), premise: this.getMeta("premise"), style: this.getMeta("style"), presetId: this.getMeta("preset") };
  }

  setWorldInput(input: WorldInput): void {
    this.db.transaction(() => {
      this.setMeta("name", input.name.trim());
      this.setMeta("premise", input.premise.trim());
      this.setMeta("style", input.style.trim());
      if (input.presetId !== undefined) this.setMeta("preset", input.presetId.trim());
    });
  }

  // deleted, and able to come back
  //
  // Deleting a story, a person or a place takes nothing out of the file. It is
  // written down here as deleted, and from then on the lists and look-ups above
  // and below leave it out, so to the screens and to the narrator it is gone.
  // Putting it back crosses it off this list again. It is kept as one line of
  // meta, not as a column, so that a world's file keeps the same layout.

  private deletedList(): Record<DeletedKind, Record<string, string>> {
    const kept = parseJson<Partial<Record<DeletedKind, Record<string, string>>>>(this.getMeta("deleted") || null) ?? {};
    const of = (kind: DeletedKind): Record<string, string> => {
      const list = kept[kind];
      return list && typeof list === "object" ? list : {};
    };
    return { stories: of("stories"), people: of("people"), places: of("places") };
  }

  /** The ids of what was deleted, of one kind. */
  deletedIds(kind: DeletedKind): ReadonlySet<number> {
    // Asked on nearly every read, so the common answer, "nothing", costs one small look-up.
    const raw = this.getMeta("deleted");
    if (!raw) return NOTHING_DELETED;
    return new Set(Object.keys(this.deletedList()[kind]).map(Number));
  }

  /** Mark something deleted, or put it back. Says whether there was such a thing. */
  setDeleted(kind: DeletedKind, id: number, deleted: boolean): boolean {
    if (!this.db.has(kind === "stories" ? "Story" : kind === "people" ? "Person" : "Place", id)) return false;
    const list = this.deletedList();
    if (deleted) list[kind][String(id)] ??= now();
    else delete list[kind][String(id)];
    const empty = DELETED_KINDS.every((k) => Object.keys(list[k]).length === 0);
    this.setMeta("deleted", empty ? "" : JSON.stringify(list));
    return true;
  }

  /** What was deleted and can be put back, the latest first. */
  listDeleted(): Deleted {
    const list = this.deletedList();
    const named = (kind: DeletedKind, nameOf: (id: number) => string | undefined): DeletedThing[] =>
      Object.entries(list[kind])
        .flatMap(([id, deletedAt]) => {
          const name = nameOf(Number(id));
          return name === undefined ? [] : [{ id: Number(id), name, deletedAt }];
        })
        .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    return {
      // A story nobody may read yet is never named, deleted or not.
      stories: named("stories", (id) => {
        const story = this.db.thing<StoryRow>("Story", id);
        return story?.sealed === 0 ? story.title : undefined;
      }),
      people: named("people", (id) => this.db.thing<PersonRow>("Person", id)?.name),
      places: named("places", (id) => this.db.thing<Place>("Place", id)?.name),
    };
  }

  // people and places

  /** Everyone in this world. Someone who was deleted is left out: to the story and to every list, they are not there. */
  listPeople(): Person[] {
    const gone = this.deletedIds("people");
    const colours = this.colours();
    return this.db
      .things<PersonRow>("Person")
      .filter((r) => !gone.has(r.id))
      .map((r) => toPerson(r, colours[r.id]));
  }

  getPerson(id: number): Person | undefined {
    if (this.deletedIds("people").has(id)) return undefined;
    const r = this.db.thing<PersonRow>("Person", id);
    return r ? toPerson(r, this.colours()[r.id]) : undefined;
  }

  /** The colours people were given, by their number. Kept with the world's own few words, so a person's record is as it always was. */
  private colours(): Record<string, string> {
    const kept = parseJson<unknown>(this.getMeta("colours") || null);
    const out: Record<string, string> = {};
    if (typeof kept !== "object" || kept === null) return out;
    for (const [id, value] of Object.entries(kept)) {
      const colour = cleanHex(value);
      if (colour) out[id] = colour;
    }
    return out;
  }

  /** Gives someone a colour, or hands the picking back to the app when it is empty. Left out, nothing changes. */
  private setColour(id: number, colour: string | undefined): void {
    if (colour === undefined) return;
    const kept = this.colours();
    const next = cleanHex(colour) ?? "";
    if ((kept[id] ?? "") === next) return;
    if (next) kept[id] = next;
    else delete kept[id];
    this.setMeta("colours", Object.keys(kept).length === 0 ? "" : JSON.stringify(kept));
  }

  /** A person's picture as it was saved, or nothing when they have none. */
  getPicture(personId: number): { bytes: Uint8Array; stamp: string } | undefined {
    const kept = this.db.thing<{ bytes: string }>("PersonPicture", personId);
    return kept && { bytes: fromText(kept.bytes), stamp: this.db.thing<PersonRow>("Person", personId)?.picture ?? "" };
  }

  /** Gives a person a picture, in place of any they had. Answers with its stamp, or nothing when there is no such person. */
  setPicture(personId: number, mime: string, bytes: Uint8Array): string | undefined {
    if (!this.getPerson(personId)) return undefined;
    const stamp = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
    this.db.transaction(() => {
      this.db.put("PersonPicture", personId, { mime, bytes: toText(bytes) });
      this.db.set("Person", personId, { picture: stamp });
    });
    return stamp;
  }

  clearPicture(personId: number): void {
    this.db.transaction(() => {
      this.db.remove("PersonPicture", personId);
      if (this.db.has("Person", personId)) this.db.set("Person", personId, { picture: "" });
    });
  }

  createPerson(p: PersonInput): Person {
    const lastId = this.db.create("Person", { ...written(p), created_at: now() });
    this.setColour(lastId, p.colour);
    return this.getPerson(lastId)!;
  }

  updatePerson(id: number, p: PersonInput): Person | undefined {
    if (this.deletedIds("people").has(id)) return undefined;
    this.db.set("Person", id, written(p));
    this.setColour(id, p.colour);
    return this.getPerson(id);
  }

  /** Whether a place counts: one a story made up does while a reply it was found in stands. */
  private stands(p: PlaceRow): boolean {
    const runs = runsIn(p.found_in);
    return runs.length === 0 || runs.some((r) => runCounts(this.db, r));
  }

  /** Every place of this world, whatever its size. One that a reply made up counts while that reply stands. */
  allPlaces(): Place[] {
    const gone = this.deletedIds("places");
    const links = this.db.all<{ id: number; inside: number }>("MATCH (a:Place)-[:INSIDE]->(b:Place) RETURN a.id AS id, b.id AS inside");
    return withInside(this.db.things<PlaceRow>("Place").filter((p) => !gone.has(p.id) && this.stands(p)), links);
  }

  /**
   * The places a story is told of. One that is there only to hold others, a
   * city or a region nothing is written about, is not among them: it would
   * tell nobody anything, and "an alley in Dunmarch" is not Dunmarch.
   */
  listPlaces(): Place[] {
    return this.allPlaces().filter((p) => p.size === "" || p.description.trim() !== "");
  }

  /** The messages a place was found in, for one that a story made up. */
  placeFrom(id: number): number[] {
    return runsIn(this.db.thing<PlaceRow>("Place", id)?.found_in ?? "").flatMap((run) => this.db.thing<{ id: number; message_id: number | null }>("NoteRun", run)?.message_id ?? []);
  }

  /**
   * A place that one reading of a reply found. Was it found before, in a reply
   * that was undone or in another version of this one, then it is that place
   * again, so that whatever was linked to it still is.
   */
  foundPlace(p: PlaceInput, runId: number): Place {
    return this.db.transaction(() => {
      const gone = this.deletedIds("places");
      const before = this.db.things<PlaceRow>("Place").find((x) => !gone.has(x.id) && !this.stands(x) && x.name.toLowerCase() === p.name.trim().toLowerCase());
      if (!before) return this.createPlace(p, runId);
      this.db.set("Place", before.id, { found_in: [...runsIn(before.found_in), runId].join(","), description: p.description.trim() || before.description, size: sizeOf(p.size) || before.size });
      return this.allPlaces().find((x) => x.id === before.id)!;
    });
  }

  /** The names of the places that were deleted, each with those it had before. */
  deletedPlaces(): { name: string; formerly: string[] }[] {
    const gone = this.deletedIds("places");
    return gone.size === 0 ? [] : this.db.things<PlaceRow>("Place").filter((p) => gone.has(p.id)).map((p) => ({ name: p.name, formerly: namesIn(p.formerly) }));
  }

  /** Puts a place inside another, or in the world itself. */
  private putInside(id: number, inside: number | null): void {
    if (inside !== null) {
      const byId = new Map(this.allPlaces().map((p) => [p.id, p]));
      const outer = byId.get(inside);
      if (!outer) throw new UserError("The place it should be inside is no longer there.", 404);
      if (upFrom(byId, inside).some((p) => p.id === id)) throw new UserError(`${outer.name} is inside it already, so it can't be the other way round too.`);
    }
    this.db.unlink("INSIDE", id, null);
    if (inside !== null) this.db.link("INSIDE", id, inside);
  }

  /** `runId` is the reading of a reply that found it, for a place a story made up. */
  createPlace(p: PlaceInput, runId: number | null = null): Place {
    return this.db.transaction(() => {
      const id = this.db.create("Place", { name: p.name.trim(), description: p.description.trim(), area: (p.area ?? "").trim(), size: sizeOf(p.size), found_in: runId === null ? "" : String(runId), created_at: now() });
      if (p.inside != null) this.putInside(id, p.inside);
      return this.allPlaces().find((x) => x.id === id)!;
    });
  }

  /** Changed by hand, a place a story made up is the player's own from then on, and stays whatever becomes of the reply. */
  updatePlace(id: number, p: PlaceInput, opts: { byApp?: boolean } = {}): Place | undefined {
    if (this.deletedIds("places").has(id)) return undefined;
    return this.db.transaction(() => {
      const was = this.allPlaces().find((x) => x.id === id);
      if (!was) return undefined;
      const name = p.name.trim();
      const kept = this.db.thing<PlaceRow>("Place", id)!.formerly;
      this.db.set("Place", id, { formerly: name === was.name ? kept : renamed(kept, was.name, name), name, description: p.description.trim(), area: (p.area ?? was.area).trim(), size: p.size === undefined ? was.size : sizeOf(p.size), ...(opts.byApp ? {} : { found_in: "" }) });
      if (p.inside !== undefined && p.inside !== was.inside) this.putInside(id, p.inside);
      return this.allPlaces().find((x) => x.id === id);
    });
  }

  // stories and scenes

  /**
   * The stories of this world. A sealed story is left out unless it is asked
   * for: nothing that reaches a screen may list it.
   */
  listStories(opts: { sealed?: "hide" | "all" } = {}): StorySummary[] {
    const gone = this.deletedIds("stories");
    const counted = (cypher: string): Map<number, number> => new Map(this.db.all<{ id: number; n: number }>(cypher).map((r) => [r.id, r.n]));
    const scenes = counted("MATCH (n:Scene) WHERE n.status <> 'undone' RETURN n.story_id AS id, count(*) AS n");
    const replies = counted("MATCH (n:Message) WHERE n.role = 'narrator' AND n.undone_at IS NULL RETURN n.story_id AS id, count(*) AS n");
    return this.db
      .things<StoryRow>("Story", opts.sealed === "all" ? "" : "n.sealed = 0", {}, "coalesce(n.last_played_at, n.created_at) DESC, n.id")
      .filter((r) => !gone.has(r.id))
      .map((r) => ({
        id: r.id,
        title: r.title,
        playerId: r.player_id,
        createdAt: r.created_at,
        lastPlayedAt: r.last_played_at,
        sceneCount: scenes.get(r.id) ?? 0,
        replyCount: replies.get(r.id) ?? 0,
      }));
  }

  /** A story of this world. A deleted one is not there, to anything that asks. */
  getStory(id: number): StoryRow | undefined {
    if (this.deletedIds("stories").has(id)) return undefined;
    return this.db.thing<StoryRow>("Story", id);
  }

  createStory(title: string, playerId: number, opening: string): StoryRow {
    const lastId = this.db.create("Story", { title: title.trim(), player_id: playerId, opening: opening.trim(), created_at: now() });
    return this.getStory(lastId)!;
  }

  /**
   * The stories someone is played in, whether or not they are on any list:
   * a person who is played in a story can't be deleted from under it.
   */
  storiesPlayedBy(personId: number): { id: number; title: string; sealed: boolean; deleted: boolean }[] {
    const gone = this.deletedIds("stories");
    return this.db
      .things<StoryRow>("Story", "n.player_id = $personId", { personId })
      .map((r) => ({ id: r.id, title: r.title, sealed: r.sealed === 1, deleted: gone.has(r.id) }));
  }

  /** Who is played in a story, deleted or not. Nothing when there is no such story. */
  playerOf(storyId: number): number | undefined {
    return this.db.thing<StoryRow>("Story", storyId)?.player_id;
  }

  /** Give a story another title. Says whether there was such a story. */
  renameStory(id: number, title: string): boolean {
    if (!this.getStory(id)) return false;
    this.db.set("Story", id, { title: title.trim() });
    return true;
  }

  /** Seal a story, or open it again. A sealed story is played by the app and listed nowhere. */
  setStorySealed(id: number, sealed: boolean): void {
    this.db.set("Story", id, { sealed: sealed ? 1 : 0 });
  }

  /** The ids of the stories nobody may read yet. */
  sealedStoryIds(): Set<number> {
    return new Set(this.db.all<{ id: number }>("MATCH (n:Story) WHERE n.sealed = 1 RETURN n.id AS id ORDER BY id").map((r) => r.id));
  }

  touchStory(id: number): void {
    this.db.set("Story", id, { last_played_at: now() });
  }

  /**
   * A scene as it stands now: what was set by hand, and over it everything
   * the tracker has read from the replies since. Nothing the tracker read is
   * written into the scene's row, so undoing a reply takes its changes along.
   */
  private sceneNow(r: SceneRow): Scene {
    const scene = toScene(r);
    const now = this.track.facts(r.story_id, r.id, scene);
    return { ...scene, place: now.place, storyTime: now.storyTime, weather: now.weather };
  }

  listScenes(storyId: number): Scene[] {
    return this.db
      .things<SceneRow>("Scene", "n.story_id = $storyId AND n.status <> 'undone'", { storyId }, "n.seq")
      .map((r) => this.sceneNow(r));
  }

  getScene(id: number): Scene | undefined {
    const r = this.db.thing<SceneRow>("Scene", id);
    return r ? this.sceneNow(r) : undefined;
  }

  /** A scene as its own row has it: what was set by hand, before anything the tracker read. */
  rawScene(id: number): Scene | undefined {
    const r = this.db.thing<SceneRow>("Scene", id);
    return r ? toScene(r) : undefined;
  }

  /** The story a scene belongs to. */
  sceneStoryId(sceneId: number): number | undefined {
    return this.db.get<{ story_id: number }>("MATCH (n:Scene {id: $sceneId}) RETURN n.story_id AS story_id", { sceneId })?.story_id;
  }

  currentScene(storyId: number): Scene | undefined {
    const r = this.db.things<SceneRow>("Scene", "n.story_id = $storyId AND n.status <> 'undone'", { storyId }, "n.seq DESC LIMIT 1")[0];
    return r ? this.sceneNow(r) : undefined;
  }

  createScene(storyId: number, input: SceneInput): Scene {
    const last = this.db.get<{ m: number | null }>("MATCH (n:Scene) WHERE n.story_id = $storyId AND n.status <> 'undone' RETURN max(n.seq) AS m", { storyId })?.m ?? 0;
    const lastId = this.db.create("Scene", {
      story_id: storyId,
      seq: last + 1,
      place: input.place.trim(),
      story_time: input.storyTime.trim(),
      weather: input.weather.trim(),
      started_at: now(),
    });
    return this.getScene(lastId)!;
  }

  updateScene(id: number, input: SceneInput): void {
    this.db.set("Scene", id, { place: input.place.trim(), story_time: input.storyTime.trim(), weather: input.weather.trim() });
  }

  setSceneStatus(id: number, status: "open" | "ended" | "undone"): void {
    this.db.set("Scene", id, { status, ended_at: status === "ended" ? now() : null });
  }

  /**
   * Who is in a scene, as it stands now: the scene's own record, and over it
   * the comings and goings the tracker read from the replies. Someone deleted
   * is in no scene, until they are put back.
   */
  listCast(sceneId: number): CastMember[] {
    const rows = this.rawCast(sceneId);
    const storyId = this.sceneStoryId(sceneId);
    if (storyId === undefined) return rows;
    const gone = this.deletedIds("people");
    return this.track.cast(storyId, sceneId, rows).filter((c) => !gone.has(c.personId));
  }

  getCastMember(sceneId: number, personId: number): CastMember | undefined {
    return this.listCast(sceneId).find((c) => c.personId === personId);
  }

  /** Who is in a scene as its own record has it, before anything the tracker read. Someone deleted is left out. */
  rawCast(sceneId: number): CastMember[] {
    const gone = this.deletedIds("people");
    return this.db
      .all<{ person_id: number; present: number; state: string }>(
        "MATCH (p:Person)-[r:IN_SCENE]->(s:Scene {id: $sceneId}) RETURN p.id AS person_id, r.present AS present, r.state AS state, r.ord AS ord ORDER BY ord",
        { sceneId },
      )
      .filter((r) => !gone.has(r.person_id))
      .map((r) => ({ personId: r.person_id, present: r.present === 1, state: r.state }));
  }

  rawCastMember(sceneId: number, personId: number): CastMember | undefined {
    return this.rawCast(sceneId).find((c) => c.personId === personId);
  }

  setCastMember(sceneId: number, personId: number, present: boolean, state: string): void {
    const there = this.db.get("MATCH (:Person {id: $personId})-[r:IN_SCENE]->(:Scene {id: $sceneId}) RETURN r.ord AS ord", { personId, sceneId }) !== undefined;
    this.db.link("IN_SCENE", personId, sceneId, { ...(there ? {} : { ord: this.db.nextOrd("IN_SCENE") }), present: present ? 1 : 0, state: state.trim() });
  }

  removeCastMember(sceneId: number, personId: number): void {
    this.db.unlink("IN_SCENE", personId, sceneId);
  }

  /** Everyone who has ever been in a scene of this story, in order of first appearance. */
  storyCastIds(storyId: number): number[] {
    const ids = this.db
      .all<{ person_id: number }>(
        "MATCH (p:Person)-[r:IN_SCENE]->(s:Scene) WHERE s.story_id = $storyId RETURN p.id AS person_id, min(r.ord) AS first ORDER BY first",
        { storyId },
      )
      .map((r) => r.person_id);
    // Someone the tracker read arriving has been in the story too.
    for (const id of this.track.arrivals(storyId)) if (!ids.includes(id)) ids.push(id);
    return ids;
  }

  // turns, messages and versions

  createTurn(storyId: number, sceneId: number, kind: TurnRow["kind"], note: string): TurnRow {
    const lastId = this.db.create("Turn", { story_id: storyId, scene_id: sceneId, kind, note: note.trim(), created_at: now() });
    return this.getTurn(lastId)!;
  }

  /** What was typed in the note box with each turn of a story that had something typed in it. */
  turnNotes(storyId: number): Map<number, string> {
    const rows = this.db.all<{ id: number; note: string }>("MATCH (n:Turn) WHERE n.story_id = $storyId AND n.note <> '' RETURN n.id AS id, n.note AS note", { storyId });
    return new Map(rows.map((r) => [r.id, r.note]));
  }

  getTurn(id: number): TurnRow | undefined {
    return this.db.thing<TurnRow>("Turn", id);
  }

  /** Every turn of a story that has not been undone, oldest first. */
  listTurns(storyId: number): TurnRow[] {
    return this.db.things<TurnRow>("Turn", "n.story_id = $storyId AND n.undone_at IS NULL", { storyId });
  }

  lastTurn(storyId: number): TurnRow | undefined {
    return this.db.things<TurnRow>("Turn", "n.story_id = $storyId AND n.undone_at IS NULL", { storyId }, "n.id DESC LIMIT 1")[0];
  }

  addMessage(m: {
    storyId: number;
    sceneId: number;
    turnId: number | null;
    role: MessageRole;
    kind?: EventKind | null;
    text?: string;
    data?: unknown;
  }): MessageRow {
    const lastId = this.db.create("Message", {
      story_id: m.storyId,
      scene_id: m.sceneId,
      turn_id: m.turnId,
      role: m.role,
      kind: m.kind ?? null,
      text: m.text ?? "",
      data: m.data === undefined ? null : JSON.stringify(m.data),
      created_at: now(),
    });
    return this.getMessage(lastId)!;
  }

  getMessage(id: number): MessageRow | undefined {
    return this.db.thing<MessageRow>("Message", id);
  }

  /** The story as it stands: every message that has not been undone, oldest first. */
  listMessages(storyId: number): MessageRow[] {
    return this.db.things<MessageRow>("Message", "n.story_id = $storyId AND n.undone_at IS NULL", { storyId });
  }

  turnMessages(turnId: number): MessageRow[] {
    return this.db.things<MessageRow>("Message", "n.turn_id = $turnId AND n.undone_at IS NULL", { turnId });
  }

  /** Events that have happened since the last reply and belong to the next one. */
  pendingEvents(storyId: number): MessageRow[] {
    return this.db.things<MessageRow>("Message", "n.story_id = $storyId AND n.turn_id IS NULL AND n.undone_at IS NULL", { storyId });
  }

  adoptPendingEvents(storyId: number, turnId: number): void {
    this.db.setWhere("Message", { turn_id: turnId }, "n.story_id = $storyId AND n.turn_id IS NULL AND n.undone_at IS NULL", { storyId });
  }

  /** The opposite of `adoptPendingEvents`, for these lines: they wait for the next reply again. */
  releaseEvents(ids: readonly number[]): void {
    for (const id of ids) this.db.set("Message", id, { turn_id: null });
  }

  setMessageText(id: number, text: string): void {
    this.db.set("Message", id, { text });
  }

  /** What a line holds, written anew while the line is still being made. */
  setMessageData(id: number, data: unknown): void {
    this.db.set("Message", id, { data: JSON.stringify(data) });
  }

  markMessageUndone(id: number): void {
    this.db.set("Message", id, { undone_at: now() });
  }

  deleteMessage(id: number): void {
    this.db.removeWhere("Variant", "n.message_id = $id", { id });
    this.db.remove("Message", id);
  }

  markTurnUndone(id: number): void {
    const t = now();
    this.db.set("Turn", id, { undone_at: t });
    this.db.setWhere("Message", { undone_at: t }, "n.turn_id = $id AND n.undone_at IS NULL", { id });
  }

  /** The opposite of `markMessageUndone`, for an event that belongs to no turn yet. False when there was nothing to bring back. */
  restoreMessage(id: number): boolean {
    return this.db.setWhere("Message", { undone_at: null }, "n.id = $id AND n.turn_id IS NULL AND n.undone_at IS NOT NULL", { id }) > 0;
  }

  /** The opposite of `markTurnUndone`: the turn is part of the story again, with the lines that were taken off with it. */
  restoreTurn(id: number): boolean {
    const turn = this.getTurn(id);
    if (!turn || turn.undone_at === null) return false;
    this.db.setWhere("Message", { undone_at: null }, "n.turn_id = $id AND n.undone_at = $at", { id, at: turn.undone_at });
    this.db.set("Turn", id, { undone_at: null });
    return true;
  }

  addVariant(v: {
    messageId: number;
    text?: string;
    status: VariantStatus;
    edited?: boolean;
    connectionName?: string;
    model?: string;
    prompt?: unknown;
  }): VariantRow {
    const lastId = this.db.create("Variant", {
      message_id: v.messageId,
      text: v.text ?? "",
      status: v.status,
      edited: v.edited ? 1 : 0,
      connection_name: v.connectionName ?? "",
      model: v.model ?? "",
      prompt: v.prompt === undefined ? null : JSON.stringify(v.prompt),
      created_at: now(),
    });
    return this.getVariant(lastId)!;
  }

  getVariant(id: number): VariantRow | undefined {
    return this.db.thing<VariantRow>("Variant", id);
  }

  listVariants(messageId: number): VariantRow[] {
    return this.db.things<VariantRow>("Variant", "n.message_id = $messageId", { messageId });
  }

  /**
   * Every version of every reply in a story, by reply, oldest first, for
   * showing the story. Without each version's words and without the prompt
   * saved with it: the prompt alone is tens of thousands of letters, a story
   * is asked for several times for every reply, and nothing that lists a
   * story reads either.
   */
  storyVariants(storyId: number): Map<number, VariantFacts[]> {
    const rows = this.db.all<VariantFacts>(
      `MATCH (m:Message), (v:Variant) WHERE v.message_id = m.id AND m.story_id = $storyId AND m.undone_at IS NULL
       RETURN ${VARIANT_FACTS.map((c) => `v.${c} AS ${c}`).join(", ")} ORDER BY id`,
      { storyId },
    );
    const out = new Map<number, VariantFacts[]>();
    for (const r of rows) {
      const list = out.get(r.message_id);
      if (list) list.push(r);
      else out.set(r.message_id, [r]);
    }
    return out;
  }

  finishVariant(
    id: number,
    f: {
      text: string;
      status: VariantStatus;
      stopReason?: string;
      usage?: Usage | null;
      timing?: Timing | null;
      costUsd?: number | null;
      failure?: Failure | null;
    },
  ): void {
    this.db.set("Variant", id, {
      text: f.text,
      status: f.status,
      stop_reason: f.stopReason ?? "",
      usage: f.usage ? JSON.stringify(f.usage) : null,
      timing: f.timing ? JSON.stringify(f.timing) : null,
      cost_usd: f.costUsd ?? null,
      failure: f.failure ? JSON.stringify(f.failure) : null,
    });
  }

  /** Show this version of a narrator message. */
  activateVariant(messageId: number, variantId: number): void {
    const v = this.getVariant(variantId);
    if (!v || v.message_id !== messageId) return;
    this.db.set("Message", messageId, { active_variant_id: variantId, text: v.text });
  }

  /** A reply that was still being written when the app stopped can never finish. */
  failInterruptedVariants(failure: Failure): number {
    return this.db.setWhere("Variant", { status: "failed", failure: JSON.stringify(failure) }, "n.status = 'writing'");
  }

  totalCostUsd(): number {
    return this.db.get<{ t: number | null }>("MATCH (n:Variant) RETURN sum(n.cost_usd) AS t")?.t ?? 0;
  }
}

