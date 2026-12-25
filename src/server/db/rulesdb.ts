// What a world keeps about its people beyond their cards: conditions, phases,
// what was said and what was true, and anything sealed.
//
// It is one table of entries. Each entry has a kind, a few plain columns that
// say whose it is and which reply caused it, and a body. Three rules:
//
//   1. An entry belongs to the reply that caused it. If code decided it before
//      the reply was written it carries the turn; if it was read out of the
//      reply afterwards it carries the note-taking run. Undo the reply, or swap
//      it for another version, and the entry stops counting at once, and counts
//      again if the reply comes back. Nothing is deleted to make that happen.
//   2. A sealed entry's body is scrambled on disk, so opening the world's file
//      by accident spoils nothing. This guards against accidents, not against
//      someone who wants to look: the key is in the same file, so that a backup
//      still opens.
//   3. There are two doors. `open` is everything a screen may be shown; it
//      cannot return a sealed entry, whatever it is asked. `all` is for the
//      parts of the app that decide what happens. No web route may use `all`.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { now, type Db, type Param } from "./sqlite.ts";

export const RULES_MIGRATION = `
  CREATE TABLE entries (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    person_id INTEGER REFERENCES people(id),
    story_id INTEGER REFERENCES stories(id),
    ref_id INTEGER REFERENCES entries(id),
    turn_id INTEGER REFERENCES turns(id),
    run_id INTEGER REFERENCES note_runs(id),
    sealed INTEGER NOT NULL DEFAULT 0,
    body TEXT NOT NULL DEFAULT '{}',
    removed_at TEXT,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX entries_kind ON entries (kind, person_id);
  CREATE INDEX entries_ref ON entries (ref_id);
  CREATE INDEX entries_turn ON entries (turn_id);

  -- An entry counts while it has not been taken away and the reply that
  -- caused it still stands.
  CREATE VIEW live_entries AS
    SELECT e.id FROM entries e
    LEFT JOIN turns t ON t.id = e.turn_id
    WHERE e.removed_at IS NULL
      AND (e.turn_id IS NULL OR t.undone_at IS NULL)
      AND (e.run_id IS NULL OR e.run_id IN (SELECT id FROM live_runs));
`;

interface EntryRow {
  id: number;
  kind: string;
  person_id: number | null;
  story_id: number | null;
  ref_id: number | null;
  turn_id: number | null;
  run_id: number | null;
  sealed: number;
  body: string;
  removed_at: string | null;
  created_at: string;
  live: number;
}

/** One entry, with its body read back into the shape that was stored. */
export interface Entry<T> {
  id: number;
  kind: string;
  personId: number | null;
  storyId: number | null;
  refId: number | null;
  turnId: number | null;
  runId: number | null;
  sealed: boolean;
  /** False when the reply that caused it has been undone or swapped out. */
  live: boolean;
  createdAt: string;
  body: T;
}

export interface NewEntry {
  kind: string;
  personId?: number | null;
  storyId?: number | null;
  refId?: number | null;
  /** Set when code decided this before a reply was written. */
  turnId?: number | null;
  /** Set when this was read out of a reply afterwards. */
  runId?: number | null;
  sealed?: boolean;
  body: object;
}

export interface EntryFilter {
  personId?: number;
  storyId?: number;
  refId?: number;
  turnId?: number;
  runId?: number;
  /** Also return entries whose reply was undone or swapped out. Off by default. */
  includeDead?: boolean;
}

const SCRAMBLED = "s1:";

/** Scrambles and unscrambles sealed bodies. See rule 2 at the top of this file. */
export class Scrambler {
  private readonly key: Buffer;

  constructor(key: Buffer) {
    this.key = key;
  }

  static newKey(): string {
    return randomBytes(32).toString("base64");
  }

  scramble(text: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
    return SCRAMBLED + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
  }

  unscramble(stored: string): string {
    if (!stored.startsWith(SCRAMBLED)) return stored;
    const raw = Buffer.from(stored.slice(SCRAMBLED.length), "base64");
    const decipher = createDecipheriv("aes-256-gcm", this.key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  }
}

/** One of the two doors onto the entries. */
export class Ledger {
  private readonly db: Db;
  private readonly scrambler: () => Scrambler;
  /** True for the door that may see sealed entries. */
  readonly seesSealed: boolean;

  constructor(db: Db, scrambler: () => Scrambler, seesSealed: boolean) {
    this.db = db;
    this.scrambler = scrambler;
    this.seesSealed = seesSealed;
  }

  private read<T>(row: EntryRow): Entry<T> {
    const text = row.sealed === 1 ? this.scrambler().unscramble(row.body) : row.body;
    return {
      id: row.id,
      kind: row.kind,
      personId: row.person_id,
      storyId: row.story_id,
      refId: row.ref_id,
      turnId: row.turn_id,
      runId: row.run_id,
      sealed: row.sealed === 1,
      live: row.live === 1,
      createdAt: row.created_at,
      body: JSON.parse(text) as T,
    };
  }

  add(e: NewEntry): number {
    const sealed = e.sealed === true;
    if (sealed && !this.seesSealed) throw new Error("A sealed entry cannot be written through the open door.");
    const json = JSON.stringify(e.body);
    return this.db.run(
      `INSERT INTO entries (kind, person_id, story_id, ref_id, turn_id, run_id, sealed, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      e.kind,
      e.personId ?? null,
      e.storyId ?? null,
      e.refId ?? null,
      e.turnId ?? null,
      e.runId ?? null,
      sealed ? 1 : 0,
      sealed ? this.scrambler().scramble(json) : json,
      now(),
    ).lastId;
  }

  private select(where: string[], params: Param[], includeDead: boolean): EntryRow[] {
    const clauses = ["e.removed_at IS NULL", ...where];
    if (!this.seesSealed) clauses.push("e.sealed = 0");
    if (!includeDead) clauses.push("e.id IN (SELECT id FROM live_entries)");
    return this.db.all<EntryRow>(
      `SELECT e.*, (e.id IN (SELECT id FROM live_entries)) AS live FROM entries e WHERE ${clauses.join(" AND ")} ORDER BY e.id`,
      ...params,
    );
  }

  list<T>(kind: string, filter: EntryFilter = {}): Entry<T>[] {
    const where = ["e.kind = ?"];
    const params: Param[] = [kind];
    const add = (column: string, value: number | undefined): void => {
      if (value === undefined) return;
      where.push(`e.${column} = ?`);
      params.push(value);
    };
    add("person_id", filter.personId);
    add("story_id", filter.storyId);
    add("ref_id", filter.refId);
    add("turn_id", filter.turnId);
    add("run_id", filter.runId);
    return this.select(where, params, filter.includeDead === true).map((r) => this.read<T>(r));
  }

  /**
   * Every entry of these kinds that belongs to one story and still counts,
   * oldest first. It answers the same question as `list`, for a caller that
   * asks it very often: an entry is looked up against the reply that caused
   * it one at a time, so the cost goes with this story's entries and not with
   * every entry in the world.
   */
  listOfStory<T>(kinds: readonly string[], storyId: number): Entry<T>[] {
    if (kinds.length === 0) return [];
    const rows = this.db.all<EntryRow>(
      `SELECT e.*, 1 AS live FROM entries e
       WHERE e.kind IN (${kinds.map(() => "?").join(", ")}) AND e.story_id = ? AND e.removed_at IS NULL
         ${this.seesSealed ? "" : "AND e.sealed = 0"}
         AND (e.turn_id IS NULL OR EXISTS (SELECT 1 FROM turns t WHERE t.id = e.turn_id AND t.undone_at IS NULL))
         AND (e.run_id IS NULL OR EXISTS (SELECT 1 FROM live_runs r WHERE r.id = e.run_id))
       ORDER BY e.id`,
      ...kinds,
      storyId,
    );
    return rows.map((r) => this.read<T>(r));
  }

  /**
   * Every entry of these kinds that still counts, in every story, oldest
   * first. The same answer as `listOfStory` for each story in turn, read in
   * one pass: for a caller that needs all of a world's stories at once.
   */
  listOfKinds<T>(kinds: readonly string[]): Entry<T>[] {
    if (kinds.length === 0) return [];
    const rows = this.db.all<EntryRow>(
      `SELECT e.*, 1 AS live FROM entries e
       WHERE e.kind IN (${kinds.map(() => "?").join(", ")}) AND e.removed_at IS NULL
         ${this.seesSealed ? "" : "AND e.sealed = 0"}
         AND (e.turn_id IS NULL OR EXISTS (SELECT 1 FROM turns t WHERE t.id = e.turn_id AND t.undone_at IS NULL))
         AND (e.run_id IS NULL OR EXISTS (SELECT 1 FROM live_runs r WHERE r.id = e.run_id))
       ORDER BY e.id`,
      ...kinds,
    );
    return rows.map((r) => this.read<T>(r));
  }

  get<T>(id: number, kind?: string): Entry<T> | undefined {
    const row = this.select(["e.id = ?"], [id], true)[0];
    if (!row || (kind !== undefined && row.kind !== kind)) return undefined;
    return this.read<T>(row);
  }

  /** Replace an entry's body. Whether it is sealed does not change. */
  setBody(id: number, body: object): void {
    const row = this.select(["e.id = ?"], [id], true)[0];
    if (!row) return;
    const json = JSON.stringify(body);
    this.db.run("UPDATE entries SET body = ? WHERE id = ?", row.sealed === 1 ? this.scrambler().scramble(json) : json, id);
  }

  /**
   * Open a sealed entry for good: its body is written back in plain text and
   * every screen may see it from now on. Only the door that sees sealed
   * entries can do it. There is no way back.
   */
  unseal(id: number): void {
    if (!this.seesSealed) throw new Error("A sealed entry cannot be opened through the open door.");
    const row = this.select(["e.id = ?"], [id], true)[0];
    if (!row || row.sealed !== 1) return;
    this.db.run("UPDATE entries SET sealed = 0, body = ? WHERE id = ?", this.scrambler().unscramble(row.body), id);
  }

  /** Every sealed entry of one story, whatever its kind. For opening a story that was sealed. */
  sealedOfStory(storyId: number): number[] {
    if (!this.seesSealed) return [];
    return this.db.all<{ id: number }>("SELECT id FROM entries WHERE sealed = 1 AND story_id = ? AND removed_at IS NULL", storyId).map((r) => r.id);
  }

  /** Take an entry away for good, as if it had never been made. Returns whether it was there. */
  remove(id: number): boolean {
    if (!this.select(["e.id = ?"], [id], true)[0]) return false;
    this.db.run("UPDATE entries SET removed_at = ? WHERE id = ? OR ref_id = ?", now(), id, id);
    return true;
  }
}

export class RulesDb {
  /** Everything a screen may be shown. It cannot return a sealed entry. */
  readonly open: Ledger;
  /** Everything, sealed entries included. For the engine only: no web route may use it. */
  readonly all: Ledger;

  constructor(db: Db, key: () => string) {
    let scrambler: Scrambler | undefined;
    const get = (): Scrambler => (scrambler ??= new Scrambler(Buffer.from(key(), "base64")));
    this.open = new Ledger(db, get, false);
    this.all = new Ledger(db, get, true);
  }
}
