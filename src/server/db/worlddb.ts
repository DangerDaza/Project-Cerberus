// One world, one file. Everything a world knows lives here, so backing up a
// world is copying its file.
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
import { RULES_MIGRATION, RulesDb, Scrambler } from "./rulesdb.ts";
import { openDb, now, type Db, type Migration } from "./sqlite.ts";
import { TrackDb } from "./trackdb.ts";

const MIGRATIONS: Migration[] = [
  {
    up: `
      CREATE TABLE meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      ) STRICT;

      CREATE TABLE people (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'cast' CHECK (role IN ('player','cast')),
        summary TEXT NOT NULL DEFAULT '',
        look TEXT NOT NULL DEFAULT '',
        voice TEXT NOT NULL DEFAULT '',
        sample_lines TEXT NOT NULL DEFAULT '',
        want TEXT NOT NULL DEFAULT '',
        refuses TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        private_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE places (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE stories (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        player_id INTEGER NOT NULL REFERENCES people(id),
        opening TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        last_played_at TEXT
      ) STRICT;

      CREATE TABLE scenes (
        id INTEGER PRIMARY KEY,
        story_id INTEGER NOT NULL REFERENCES stories(id),
        seq INTEGER NOT NULL,
        place TEXT NOT NULL DEFAULT '',
        story_time TEXT NOT NULL DEFAULT '',
        weather TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','ended','undone')),
        started_at TEXT NOT NULL,
        ended_at TEXT
      ) STRICT;

      CREATE TABLE scene_cast (
        scene_id INTEGER NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
        person_id INTEGER NOT NULL REFERENCES people(id),
        present INTEGER NOT NULL DEFAULT 1,
        state TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (scene_id, person_id)
      ) STRICT;

      CREATE TABLE turns (
        id INTEGER PRIMARY KEY,
        story_id INTEGER NOT NULL REFERENCES stories(id),
        scene_id INTEGER NOT NULL REFERENCES scenes(id),
        kind TEXT NOT NULL CHECK (kind IN ('opening','send','continue')),
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        undone_at TEXT
      ) STRICT;

      CREATE TABLE messages (
        id INTEGER PRIMARY KEY,
        story_id INTEGER NOT NULL REFERENCES stories(id),
        scene_id INTEGER NOT NULL REFERENCES scenes(id),
        turn_id INTEGER REFERENCES turns(id),
        role TEXT NOT NULL CHECK (role IN ('player','narrator','event')),
        kind TEXT CHECK (kind IN ('scene','cast','dice')),
        text TEXT NOT NULL DEFAULT '',
        data TEXT,
        active_variant_id INTEGER,
        created_at TEXT NOT NULL,
        undone_at TEXT
      ) STRICT;
      CREATE INDEX messages_story ON messages (story_id, id);

      CREATE TABLE variants (
        id INTEGER PRIMARY KEY,
        message_id INTEGER NOT NULL REFERENCES messages(id),
        text TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL CHECK (status IN ('writing','done','stopped','failed')),
        edited INTEGER NOT NULL DEFAULT 0,
        connection_name TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT '',
        stop_reason TEXT NOT NULL DEFAULT '',
        usage TEXT,
        timing TEXT,
        cost_usd REAL,
        failure TEXT,
        prompt TEXT,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX variants_message ON variants (message_id, id);
    `,
  },
  {
    // Step 2: what the world remembers. See memorydb.ts.
    up: `
      CREATE TABLE note_runs (
        id INTEGER PRIMARY KEY,
        story_id INTEGER NOT NULL REFERENCES stories(id),
        kind TEXT NOT NULL CHECK (kind IN ('reply','scene')),
        turn_id INTEGER REFERENCES turns(id),
        message_id INTEGER REFERENCES messages(id),
        variant_id INTEGER REFERENCES variants(id),
        scene_id INTEGER REFERENCES scenes(id),
        status TEXT NOT NULL CHECK (status IN ('writing','done','failed')),
        connection_name TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT '',
        usage TEXT,
        cost_usd REAL,
        failure TEXT,
        rejected TEXT,
        superseded_at TEXT,
        created_at TEXT NOT NULL,
        finished_at TEXT
      ) STRICT;
      CREATE INDEX note_runs_turn ON note_runs (turn_id);

      CREATE TABLE facts (
        id INTEGER PRIMARY KEY,
        story_id INTEGER REFERENCES stories(id),
        scene_id INTEGER REFERENCES scenes(id),
        run_id INTEGER REFERENCES note_runs(id),
        message_id INTEGER REFERENCES messages(id),
        text TEXT NOT NULL,
        about TEXT NOT NULL DEFAULT '[]',
        quote TEXT NOT NULL DEFAULT '',
        since TEXT NOT NULL DEFAULT '',
        pinned INTEGER NOT NULL DEFAULT 0,
        origin TEXT NOT NULL CHECK (origin IN ('notes','player')),
        edited INTEGER NOT NULL DEFAULT 0,
        original_text TEXT,
        removed_at TEXT,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX facts_story ON facts (story_id, id);
      CREATE INDEX facts_run ON facts (run_id);

      CREATE TABLE fact_people (
        fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
        person_id INTEGER NOT NULL REFERENCES people(id),
        PRIMARY KEY (fact_id, person_id)
      ) STRICT;

      CREATE TABLE fact_knowers (
        fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
        person_id INTEGER NOT NULL REFERENCES people(id),
        PRIMARY KEY (fact_id, person_id)
      ) STRICT;

      -- Someone finding out later what was already on record.
      CREATE TABLE fact_learned (
        id INTEGER PRIMARY KEY,
        fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
        person_id INTEGER NOT NULL REFERENCES people(id),
        run_id INTEGER REFERENCES note_runs(id),
        message_id INTEGER REFERENCES messages(id),
        quote TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX fact_learned_fact ON fact_learned (fact_id);

      CREATE TABLE fact_endings (
        id INTEGER PRIMARY KEY,
        fact_id INTEGER NOT NULL REFERENCES facts(id) ON DELETE CASCADE,
        run_id INTEGER REFERENCES note_runs(id),
        message_id INTEGER REFERENCES messages(id),
        until TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL DEFAULT '',
        quote TEXT NOT NULL DEFAULT '',
        origin TEXT NOT NULL CHECK (origin IN ('notes','player')),
        removed_at TEXT,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX fact_endings_fact ON fact_endings (fact_id);

      CREATE TABLE scene_notes (
        scene_id INTEGER PRIMARY KEY REFERENCES scenes(id),
        run_id INTEGER REFERENCES note_runs(id),
        text TEXT NOT NULL DEFAULT '',
        edited INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      -- A run's notes count only while the reply they were read from stands:
      -- not undone, not swapped for another version, not taken again since.
      CREATE VIEW live_runs AS
        SELECT r.id FROM note_runs r
        LEFT JOIN turns t ON t.id = r.turn_id
        LEFT JOIN messages m ON m.id = r.message_id
        WHERE r.status = 'done'
          AND r.superseded_at IS NULL
          AND (r.turn_id IS NULL OR t.undone_at IS NULL)
          AND (r.message_id IS NULL OR (m.undone_at IS NULL AND m.active_variant_id IS r.variant_id));
    `,
  },
  {
    // Words a note is also found by, beyond its own. See recall.ts.
    // This one came with step 2 and worlds saved by step 2 have had it, so it
    // stays ahead of everything step 3 adds.
    up: `
      ALTER TABLE facts ADD COLUMN found_by TEXT NOT NULL DEFAULT '[]';
    `,
  },
  {
    // Step 3: people with rules. See rulesdb.ts.
    up: RULES_MIGRATION,
  },
  {
    // Who said it, for a note that rests on one person's word. See notetaker.ts.
    up: `
      ALTER TABLE facts ADD COLUMN said_by INTEGER REFERENCES people(id);
    `,
  },
  {
    // Step 3b: quests. A quest is a note that is a debt, a promise or a goal,
    // and a later note about the same one points back at the first. See quests.ts.
    up: `
      ALTER TABLE facts ADD COLUMN quest TEXT NOT NULL DEFAULT '';
      ALTER TABLE facts ADD COLUMN quest_of INTEGER REFERENCES facts(id);
    `,
  },
  {
    // Step 5: the world moves. A place says which part of the world it is in,
    // so the app can tell what is close by. A story can be sealed: it is
    // played by the app, and nobody may read it until it is opened. What has
    // happened, plots and big changes are entries in the rules store. See
    // happenings.ts, plots.ts and second.ts.
    up: `
      ALTER TABLE places ADD COLUMN area TEXT NOT NULL DEFAULT '';
      ALTER TABLE stories ADD COLUMN sealed INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    // Step 7: a person can have a picture, shown beside what they say. It has
    // a table of its own so that reading people never reads pictures.
    up: `
      CREATE TABLE person_pictures (
        person_id INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE,
        mime TEXT NOT NULL,
        bytes BLOB NOT NULL,
        stamp TEXT NOT NULL
      );
    `,
  },
];

/** The upgrades a world file goes through, in order. Tests use it to build the file an older Cerberus wrote. */
export const WORLD_MIGRATIONS: readonly Migration[] = MIGRATIONS;

/** People, each with the stamp of their picture and never the picture itself. */
const PEOPLE = "SELECT p.*, COALESCE(pp.stamp, '') AS picture FROM people p LEFT JOIN person_pictures pp ON pp.person_id = p.id";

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
  readonly db: Db;
  /** What the world remembers. */
  readonly memory: MemoryDb;
  /** Conditions, phases, what was said and what was true, and anything sealed. */
  readonly rules: RulesDb;
  /** How each scene has moved since it was set: what the tracker read from the replies. */
  readonly track: TrackDb;

  constructor(id: string, path: string) {
    this.id = id;
    this.db = openDb(path, MIGRATIONS);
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
    return this.db.get<{ value: string }>("SELECT value FROM meta WHERE key = ?", key)?.value ?? "";
  }

  setMeta(key: string, value: string): void {
    this.db.run(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      key,
      value,
    );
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
    const table = kind === "stories" ? "stories" : kind === "people" ? "people" : "places";
    if (!this.db.get<{ id: number }>(`SELECT id FROM ${table} WHERE id = ?`, id)) return false;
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
    const named = (kind: DeletedKind, sql: string): DeletedThing[] =>
      Object.entries(list[kind])
        .flatMap(([id, deletedAt]) => {
          const row = this.db.get<{ name: string }>(sql, Number(id));
          return row ? [{ id: Number(id), name: row.name, deletedAt }] : [];
        })
        .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    return {
      // A story nobody may read yet is never named, deleted or not.
      stories: named("stories", "SELECT title AS name FROM stories WHERE id = ? AND sealed = 0"),
      people: named("people", "SELECT name FROM people WHERE id = ?"),
      places: named("places", "SELECT name FROM places WHERE id = ?"),
    };
  }

  // people and places

  /** Everyone in this world. Someone who was deleted is left out: to the story and to every list, they are not there. */
  listPeople(): Person[] {
    const gone = this.deletedIds("people");
    const colours = this.colours();
    return this.db
      .all<PersonRow>(`${PEOPLE} ORDER BY p.id`)
      .filter((r) => !gone.has(r.id))
      .map((r) => toPerson(r, colours[r.id]));
  }

  getPerson(id: number): Person | undefined {
    if (this.deletedIds("people").has(id)) return undefined;
    const r = this.db.get<PersonRow>(`${PEOPLE} WHERE p.id = ?`, id);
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
    return this.db.get<{ bytes: Uint8Array; stamp: string }>("SELECT bytes, stamp FROM person_pictures WHERE person_id = ?", personId);
  }

  /** Gives a person a picture, in place of any they had. Answers with its stamp, or nothing when there is no such person. */
  setPicture(personId: number, mime: string, bytes: Uint8Array): string | undefined {
    if (!this.getPerson(personId)) return undefined;
    const stamp = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
    this.db.run(
      `INSERT INTO person_pictures (person_id, mime, bytes, stamp) VALUES (?, ?, ?, ?)
       ON CONFLICT (person_id) DO UPDATE SET mime = excluded.mime, bytes = excluded.bytes, stamp = excluded.stamp`,
      personId,
      mime,
      bytes,
      stamp,
    );
    return stamp;
  }

  clearPicture(personId: number): void {
    this.db.run("DELETE FROM person_pictures WHERE person_id = ?", personId);
  }

  createPerson(p: PersonInput): Person {
    const { lastId } = this.db.run(
      `INSERT INTO people (name, role, summary, look, voice, sample_lines, want, refuses, notes, private_notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.name.trim(),
      p.role,
      p.summary.trim(),
      p.look.trim(),
      p.voice.trim(),
      p.sampleLines.trim(),
      p.want.trim(),
      p.refuses.trim(),
      p.notes.trim(),
      p.privateNotes.trim(),
      now(),
    );
    this.setColour(lastId, p.colour);
    return this.getPerson(lastId)!;
  }

  updatePerson(id: number, p: PersonInput): Person | undefined {
    if (this.deletedIds("people").has(id)) return undefined;
    this.db.run(
      `UPDATE people SET name = ?, role = ?, summary = ?, look = ?, voice = ?, sample_lines = ?, want = ?, refuses = ?, notes = ?, private_notes = ?
       WHERE id = ?`,
      p.name.trim(),
      p.role,
      p.summary.trim(),
      p.look.trim(),
      p.voice.trim(),
      p.sampleLines.trim(),
      p.want.trim(),
      p.refuses.trim(),
      p.notes.trim(),
      p.privateNotes.trim(),
      id,
    );
    this.setColour(id, p.colour);
    return this.getPerson(id);
  }

  listPlaces(): Place[] {
    const gone = this.deletedIds("places");
    return this.db.all<Place>("SELECT id, name, description, area FROM places ORDER BY id").filter((p) => !gone.has(p.id));
  }

  createPlace(p: PlaceInput): Place {
    const { lastId } = this.db.run(
      "INSERT INTO places (name, description, area, created_at) VALUES (?, ?, ?, ?)",
      p.name.trim(),
      p.description.trim(),
      (p.area ?? "").trim(),
      now(),
    );
    return this.db.get<Place>("SELECT id, name, description, area FROM places WHERE id = ?", lastId)!;
  }

  updatePlace(id: number, p: PlaceInput): Place | undefined {
    if (this.deletedIds("places").has(id)) return undefined;
    this.db.run("UPDATE places SET name = ?, description = ?, area = ? WHERE id = ?", p.name.trim(), p.description.trim(), (p.area ?? "").trim(), id);
    return this.db.get<Place>("SELECT id, name, description, area FROM places WHERE id = ?", id);
  }

  // stories and scenes

  /**
   * The stories of this world. A sealed story is left out unless it is asked
   * for: nothing that reaches a screen may list it.
   */
  listStories(opts: { sealed?: "hide" | "all" } = {}): StorySummary[] {
    const gone = this.deletedIds("stories");
    return this.db
      .all<StoryRow & { scene_count: number; reply_count: number }>(
        `SELECT s.*,
           (SELECT COUNT(*) FROM scenes WHERE story_id = s.id AND status != 'undone') AS scene_count,
           (SELECT COUNT(*) FROM messages WHERE story_id = s.id AND role = 'narrator' AND undone_at IS NULL) AS reply_count
         FROM stories s ${opts.sealed === "all" ? "" : "WHERE s.sealed = 0"} ORDER BY COALESCE(s.last_played_at, s.created_at) DESC`,
      )
      .filter((r) => !gone.has(r.id))
      .map((r) => ({
        id: r.id,
        title: r.title,
        playerId: r.player_id,
        createdAt: r.created_at,
        lastPlayedAt: r.last_played_at,
        sceneCount: r.scene_count,
        replyCount: r.reply_count,
      }));
  }

  /** A story of this world. A deleted one is not there, to anything that asks. */
  getStory(id: number): StoryRow | undefined {
    if (this.deletedIds("stories").has(id)) return undefined;
    return this.db.get<StoryRow>("SELECT * FROM stories WHERE id = ?", id);
  }

  createStory(title: string, playerId: number, opening: string): StoryRow {
    const { lastId } = this.db.run(
      "INSERT INTO stories (title, player_id, opening, created_at) VALUES (?, ?, ?, ?)",
      title.trim(),
      playerId,
      opening.trim(),
      now(),
    );
    return this.getStory(lastId)!;
  }

  /**
   * The stories someone is played in, whether or not they are on any list:
   * a person who is played in a story can't be deleted from under it.
   */
  storiesPlayedBy(personId: number): { id: number; title: string; sealed: boolean; deleted: boolean }[] {
    const gone = this.deletedIds("stories");
    return this.db
      .all<{ id: number; title: string; sealed: number }>("SELECT id, title, sealed FROM stories WHERE player_id = ? ORDER BY id", personId)
      .map((r) => ({ id: r.id, title: r.title, sealed: r.sealed === 1, deleted: gone.has(r.id) }));
  }

  /** Who is played in a story, deleted or not. Nothing when there is no such story. */
  playerOf(storyId: number): number | undefined {
    return this.db.get<{ player_id: number }>("SELECT player_id FROM stories WHERE id = ?", storyId)?.player_id;
  }

  /** Give a story another title. Says whether there was such a story. */
  renameStory(id: number, title: string): boolean {
    if (!this.getStory(id)) return false;
    this.db.run("UPDATE stories SET title = ? WHERE id = ?", title.trim(), id);
    return true;
  }

  /** Seal a story, or open it again. A sealed story is played by the app and listed nowhere. */
  setStorySealed(id: number, sealed: boolean): void {
    this.db.run("UPDATE stories SET sealed = ? WHERE id = ?", sealed ? 1 : 0, id);
  }

  /** The ids of the stories nobody may read yet. */
  sealedStoryIds(): Set<number> {
    return new Set(this.db.all<{ id: number }>("SELECT id FROM stories WHERE sealed = 1").map((r) => r.id));
  }

  touchStory(id: number): void {
    this.db.run("UPDATE stories SET last_played_at = ? WHERE id = ?", now(), id);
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
      .all<SceneRow>("SELECT * FROM scenes WHERE story_id = ? AND status != 'undone' ORDER BY seq", storyId)
      .map((r) => this.sceneNow(r));
  }

  getScene(id: number): Scene | undefined {
    const r = this.db.get<SceneRow>("SELECT * FROM scenes WHERE id = ?", id);
    return r ? this.sceneNow(r) : undefined;
  }

  /** A scene as its own row has it: what was set by hand, before anything the tracker read. */
  rawScene(id: number): Scene | undefined {
    const r = this.db.get<SceneRow>("SELECT * FROM scenes WHERE id = ?", id);
    return r ? toScene(r) : undefined;
  }

  /** The story a scene belongs to. */
  sceneStoryId(sceneId: number): number | undefined {
    return this.db.get<{ story_id: number }>("SELECT story_id FROM scenes WHERE id = ?", sceneId)?.story_id;
  }

  currentScene(storyId: number): Scene | undefined {
    const r = this.db.get<SceneRow>(
      "SELECT * FROM scenes WHERE story_id = ? AND status != 'undone' ORDER BY seq DESC LIMIT 1",
      storyId,
    );
    return r ? this.sceneNow(r) : undefined;
  }

  createScene(storyId: number, input: SceneInput): Scene {
    const seq =
      (this.db.get<{ m: number | null }>(
        "SELECT MAX(seq) AS m FROM scenes WHERE story_id = ? AND status != 'undone'",
        storyId,
      )?.m ?? 0) + 1;
    const { lastId } = this.db.run(
      "INSERT INTO scenes (story_id, seq, place, story_time, weather, started_at) VALUES (?, ?, ?, ?, ?, ?)",
      storyId,
      seq,
      input.place.trim(),
      input.storyTime.trim(),
      input.weather.trim(),
      now(),
    );
    return this.getScene(lastId)!;
  }

  updateScene(id: number, input: SceneInput): void {
    this.db.run(
      "UPDATE scenes SET place = ?, story_time = ?, weather = ? WHERE id = ?",
      input.place.trim(),
      input.storyTime.trim(),
      input.weather.trim(),
      id,
    );
  }

  setSceneStatus(id: number, status: "open" | "ended" | "undone"): void {
    this.db.run(
      "UPDATE scenes SET status = ?, ended_at = ? WHERE id = ?",
      status,
      status === "ended" ? now() : null,
      id,
    );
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
        "SELECT person_id, present, state FROM scene_cast WHERE scene_id = ? ORDER BY rowid",
        sceneId,
      )
      .filter((r) => !gone.has(r.person_id))
      .map((r) => ({ personId: r.person_id, present: r.present === 1, state: r.state }));
  }

  rawCastMember(sceneId: number, personId: number): CastMember | undefined {
    return this.rawCast(sceneId).find((c) => c.personId === personId);
  }

  setCastMember(sceneId: number, personId: number, present: boolean, state: string): void {
    this.db.run(
      `INSERT INTO scene_cast (scene_id, person_id, present, state) VALUES (?, ?, ?, ?)
       ON CONFLICT (scene_id, person_id) DO UPDATE SET present = excluded.present, state = excluded.state`,
      sceneId,
      personId,
      present ? 1 : 0,
      state.trim(),
    );
  }

  removeCastMember(sceneId: number, personId: number): void {
    this.db.run("DELETE FROM scene_cast WHERE scene_id = ? AND person_id = ?", sceneId, personId);
  }

  /** Everyone who has ever been in a scene of this story, in order of first appearance. */
  storyCastIds(storyId: number): number[] {
    const ids = this.db
      .all<{ person_id: number }>(
        `SELECT sc.person_id FROM scene_cast sc JOIN scenes s ON s.id = sc.scene_id
         WHERE s.story_id = ? GROUP BY sc.person_id ORDER BY MIN(sc.rowid)`,
        storyId,
      )
      .map((r) => r.person_id);
    // Someone the tracker read arriving has been in the story too.
    for (const id of this.track.arrivals(storyId)) if (!ids.includes(id)) ids.push(id);
    return ids;
  }

  // turns, messages and versions

  createTurn(storyId: number, sceneId: number, kind: TurnRow["kind"], note: string): TurnRow {
    const { lastId } = this.db.run(
      "INSERT INTO turns (story_id, scene_id, kind, note, created_at) VALUES (?, ?, ?, ?, ?)",
      storyId,
      sceneId,
      kind,
      note.trim(),
      now(),
    );
    return this.getTurn(lastId)!;
  }

  getTurn(id: number): TurnRow | undefined {
    return this.db.get<TurnRow>("SELECT * FROM turns WHERE id = ?", id);
  }

  /** Every turn of a story that has not been undone, oldest first. */
  listTurns(storyId: number): TurnRow[] {
    return this.db.all<TurnRow>("SELECT * FROM turns WHERE story_id = ? AND undone_at IS NULL ORDER BY id", storyId);
  }

  lastTurn(storyId: number): TurnRow | undefined {
    return this.db.get<TurnRow>(
      "SELECT * FROM turns WHERE story_id = ? AND undone_at IS NULL ORDER BY id DESC LIMIT 1",
      storyId,
    );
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
    const { lastId } = this.db.run(
      `INSERT INTO messages (story_id, scene_id, turn_id, role, kind, text, data, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      m.storyId,
      m.sceneId,
      m.turnId,
      m.role,
      m.kind ?? null,
      m.text ?? "",
      m.data === undefined ? null : JSON.stringify(m.data),
      now(),
    );
    return this.getMessage(lastId)!;
  }

  getMessage(id: number): MessageRow | undefined {
    return this.db.get<MessageRow>("SELECT * FROM messages WHERE id = ?", id);
  }

  /** The story as it stands: every message that has not been undone, oldest first. */
  listMessages(storyId: number): MessageRow[] {
    return this.db.all<MessageRow>(
      "SELECT * FROM messages WHERE story_id = ? AND undone_at IS NULL ORDER BY id",
      storyId,
    );
  }

  turnMessages(turnId: number): MessageRow[] {
    return this.db.all<MessageRow>("SELECT * FROM messages WHERE turn_id = ? AND undone_at IS NULL ORDER BY id", turnId);
  }

  /** Events that have happened since the last reply and belong to the next one. */
  pendingEvents(storyId: number): MessageRow[] {
    return this.db.all<MessageRow>(
      "SELECT * FROM messages WHERE story_id = ? AND turn_id IS NULL AND undone_at IS NULL ORDER BY id",
      storyId,
    );
  }

  adoptPendingEvents(storyId: number, turnId: number): void {
    this.db.run("UPDATE messages SET turn_id = ? WHERE story_id = ? AND turn_id IS NULL AND undone_at IS NULL", turnId, storyId);
  }

  setMessageText(id: number, text: string): void {
    this.db.run("UPDATE messages SET text = ? WHERE id = ?", text, id);
  }

  markMessageUndone(id: number): void {
    this.db.run("UPDATE messages SET undone_at = ? WHERE id = ?", now(), id);
  }

  deleteMessage(id: number): void {
    this.db.run("DELETE FROM variants WHERE message_id = ?", id);
    this.db.run("DELETE FROM messages WHERE id = ?", id);
  }

  markTurnUndone(id: number): void {
    const t = now();
    this.db.run("UPDATE turns SET undone_at = ? WHERE id = ?", t, id);
    this.db.run("UPDATE messages SET undone_at = ? WHERE turn_id = ? AND undone_at IS NULL", t, id);
  }

  /** The opposite of `markMessageUndone`, for an event that belongs to no turn yet. False when there was nothing to bring back. */
  restoreMessage(id: number): boolean {
    return this.db.run("UPDATE messages SET undone_at = NULL WHERE id = ? AND turn_id IS NULL AND undone_at IS NOT NULL", id).changes > 0;
  }

  /** The opposite of `markTurnUndone`: the turn is part of the story again, with the lines that were taken off with it. */
  restoreTurn(id: number): boolean {
    const turn = this.db.get<{ undone_at: string | null }>("SELECT undone_at FROM turns WHERE id = ?", id);
    if (!turn || turn.undone_at === null) return false;
    this.db.run("UPDATE messages SET undone_at = NULL WHERE turn_id = ? AND undone_at = ?", id, turn.undone_at);
    this.db.run("UPDATE turns SET undone_at = NULL WHERE id = ?", id);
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
    const { lastId } = this.db.run(
      `INSERT INTO variants (message_id, text, status, edited, connection_name, model, prompt, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      v.messageId,
      v.text ?? "",
      v.status,
      v.edited ? 1 : 0,
      v.connectionName ?? "",
      v.model ?? "",
      v.prompt === undefined ? null : JSON.stringify(v.prompt),
      now(),
    );
    return this.getVariant(lastId)!;
  }

  getVariant(id: number): VariantRow | undefined {
    return this.db.get<VariantRow>("SELECT * FROM variants WHERE id = ?", id);
  }

  listVariants(messageId: number): VariantRow[] {
    return this.db.all<VariantRow>("SELECT * FROM variants WHERE message_id = ? ORDER BY id", messageId);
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
      `SELECT v.id, v.message_id, v.status, v.edited, v.connection_name, v.model, v.stop_reason, v.usage, v.timing, v.cost_usd, v.failure
         FROM variants v JOIN messages m ON m.id = v.message_id
        WHERE m.story_id = ? AND m.undone_at IS NULL
        ORDER BY v.id`,
      storyId,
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
    this.db.run(
      `UPDATE variants SET text = ?, status = ?, stop_reason = ?, usage = ?, timing = ?, cost_usd = ?, failure = ?
       WHERE id = ?`,
      f.text,
      f.status,
      f.stopReason ?? "",
      f.usage ? JSON.stringify(f.usage) : null,
      f.timing ? JSON.stringify(f.timing) : null,
      f.costUsd ?? null,
      f.failure ? JSON.stringify(f.failure) : null,
      id,
    );
  }

  /** Show this version of a narrator message. */
  activateVariant(messageId: number, variantId: number): void {
    const v = this.getVariant(variantId);
    if (!v || v.message_id !== messageId) return;
    this.db.run("UPDATE messages SET active_variant_id = ?, text = ? WHERE id = ?", variantId, v.text, messageId);
  }

  /** A reply that was still being written when the app stopped can never finish. */
  failInterruptedVariants(failure: Failure): number {
    const rows = this.db.all<{ id: number }>("SELECT id FROM variants WHERE status = 'writing'");
    for (const r of rows) {
      this.db.run("UPDATE variants SET status = 'failed', failure = ? WHERE id = ?", JSON.stringify(failure), r.id);
    }
    return rows.length;
  }

  totalCostUsd(): number {
    return this.db.get<{ t: number | null }>("SELECT SUM(cost_usd) AS t FROM variants")?.t ?? 0;
  }
}

