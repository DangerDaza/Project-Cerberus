// What a world keeps about its people beyond their cards: conditions, phases,
// what was said and what was true, and anything sealed.
//
// It is one kind of thing, the entry. Each entry has a kind, a few plain columns that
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
import type { Graph } from "./graph.ts";
import { counts } from "./live.ts";
import { now } from "./sqlite.ts";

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

/**
 * Every entry of a world that has not been taken away, held in memory. A
 * reply asks after them hundreds of times, and in a long story there are
 * thousands. Sealed bodies are held as they are on disk, scrambled. Both
 * doors share one shelf, and every change is made in the file and here.
 */
class Shelf {
  private readonly db: Graph;
  private byId = new Map<number, EntryRow>();
  private byKind = new Map<string, EntryRow[]>();
  /** How often the graph had taken something back when this was read. */
  private at = -1;

  constructor(db: Graph) {
    this.db = db;
  }

  private ready(): void {
    if (this.at === this.db.takenBack()) return;
    this.byId = new Map();
    this.byKind = new Map();
    for (const row of this.db.things<EntryRow>("Entry", "n.removed_at IS NULL")) this.hold(row);
    this.at = this.db.takenBack();
  }

  private hold(row: EntryRow): void {
    this.byId.set(row.id, row);
    const kind = this.byKind.get(row.kind);
    if (kind) kind.push(row);
    else this.byKind.set(row.kind, [row]);
  }

  ofKind(kind: string): readonly EntryRow[] {
    this.ready();
    return this.byKind.get(kind) ?? [];
  }

  get(id: number): EntryRow | undefined {
    this.ready();
    return this.byId.get(id);
  }

  all(): Iterable<EntryRow> {
    this.ready();
    return this.byId.values();
  }

  add(e: Omit<EntryRow, "id">): number {
    this.ready();
    const id = this.db.create("Entry", { ...e });
    this.hold({ ...e, id });
    return id;
  }

  set(row: EntryRow, change: Partial<Pick<EntryRow, "body" | "sealed">>): void {
    this.db.set("Entry", row.id, change);
    Object.assign(row, change);
  }

  /** Takes an entry away, with everything that refers to it. */
  remove(id: number): void {
    this.ready();
    this.db.setWhere("Entry", { removed_at: now() }, "n.id = $id OR n.ref_id = $id", { id });
    for (const row of [...this.byId.values()]) if (row.id === id || row.ref_id === id) this.byId.delete(row.id);
    for (const [kind, rows] of this.byKind) this.byKind.set(kind, rows.filter((r) => this.byId.has(r.id)));
  }
}

/** One of the two doors onto the entries. */
export class Ledger {
  private readonly db: Graph;
  private readonly shelf: Shelf;
  private readonly scrambler: () => Scrambler;
  /** True for the door that may see sealed entries. */
  readonly seesSealed: boolean;

  constructor(db: Graph, shelf: Shelf, scrambler: () => Scrambler, seesSealed: boolean) {
    this.db = db;
    this.shelf = shelf;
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
      live: counts(this.db, row.turn_id, row.run_id),
      createdAt: row.created_at,
      body: JSON.parse(text) as T,
    };
  }

  add(e: NewEntry): number {
    const sealed = e.sealed === true;
    if (sealed && !this.seesSealed) throw new Error("A sealed entry cannot be written through the open door.");
    const json = JSON.stringify(e.body);
    return this.shelf.add({
      kind: e.kind,
      person_id: e.personId ?? null,
      story_id: e.storyId ?? null,
      ref_id: e.refId ?? null,
      turn_id: e.turnId ?? null,
      run_id: e.runId ?? null,
      sealed: sealed ? 1 : 0,
      body: sealed ? this.scrambler().scramble(json) : json,
      removed_at: null,
      created_at: now(),
    });
  }

  private may(row: EntryRow): boolean {
    return this.seesSealed || row.sealed === 0;
  }

  private counts(row: EntryRow): boolean {
    return counts(this.db, row.turn_id, row.run_id);
  }

  /** An entry this door may see, whether or not its reply still stands. */
  private row(id: number): EntryRow | undefined {
    const row = this.shelf.get(id);
    return row && this.may(row) ? row : undefined;
  }

  list<T>(kind: string, filter: EntryFilter = {}): Entry<T>[] {
    const fits = (value: number | null, wanted: number | undefined): boolean => wanted === undefined || value === wanted;
    return this.shelf
      .ofKind(kind)
      .filter(
        (r) =>
          this.may(r) &&
          fits(r.person_id, filter.personId) &&
          fits(r.story_id, filter.storyId) &&
          fits(r.ref_id, filter.refId) &&
          fits(r.turn_id, filter.turnId) &&
          fits(r.run_id, filter.runId) &&
          (filter.includeDead === true || this.counts(r)),
      )
      .map((r) => this.read<T>(r));
  }

  private ofKinds<T>(kinds: readonly string[], fits: (r: EntryRow) => boolean): Entry<T>[] {
    return [...new Set(kinds)]
      .flatMap((kind) => this.shelf.ofKind(kind).filter((r) => this.may(r) && fits(r) && this.counts(r)))
      .sort((a, b) => a.id - b.id)
      .map((r) => this.read<T>(r));
  }

  /**
   * Every entry of these kinds that belongs to one story and still counts,
   * oldest first.
   */
  listOfStory<T>(kinds: readonly string[], storyId: number): Entry<T>[] {
    return this.ofKinds<T>(kinds, (r) => r.story_id === storyId);
  }

  /**
   * Every entry of these kinds that still counts, in every story, oldest
   * first. The same answer as `listOfStory` for each story in turn, read in
   * one pass: for a caller that needs all of a world's stories at once.
   */
  listOfKinds<T>(kinds: readonly string[]): Entry<T>[] {
    return this.ofKinds<T>(kinds, () => true);
  }

  get<T>(id: number, kind?: string): Entry<T> | undefined {
    const row = this.row(id);
    if (!row || (kind !== undefined && row.kind !== kind)) return undefined;
    return this.read<T>(row);
  }

  /** Replace an entry's body. Whether it is sealed does not change. */
  setBody(id: number, body: object): void {
    const row = this.row(id);
    if (!row) return;
    const json = JSON.stringify(body);
    this.shelf.set(row, { body: row.sealed === 1 ? this.scrambler().scramble(json) : json });
  }

  /**
   * Open a sealed entry for good: its body is written back in plain text and
   * every screen may see it from now on. Only the door that sees sealed
   * entries can do it. There is no way back.
   */
  unseal(id: number): void {
    if (!this.seesSealed) throw new Error("A sealed entry cannot be opened through the open door.");
    const row = this.row(id);
    if (!row || row.sealed !== 1) return;
    this.shelf.set(row, { sealed: 0, body: this.scrambler().unscramble(row.body) });
  }

  /** Every sealed entry of one story, whatever its kind. For opening a story that was sealed. */
  sealedOfStory(storyId: number): number[] {
    if (!this.seesSealed) return [];
    return [...this.shelf.all()].filter((r) => r.sealed === 1 && r.story_id === storyId).map((r) => r.id);
  }

  /** Take an entry away for good, as if it had never been made. Returns whether it was there. */
  remove(id: number): boolean {
    if (!this.row(id)) return false;
    this.shelf.remove(id);
    return true;
  }
}

export class RulesDb {
  /** Everything a screen may be shown. It cannot return a sealed entry. */
  readonly open: Ledger;
  /** Everything, sealed entries included. For the engine only: no web route may use it. */
  readonly all: Ledger;

  constructor(db: Graph, key: () => string) {
    let scrambler: Scrambler | undefined;
    const get = (): Scrambler => (scrambler ??= new Scrambler(Buffer.from(key(), "base64")));
    const shelf = new Shelf(db);
    this.open = new Ledger(db, shelf, get, false);
    this.all = new Ledger(db, shelf, get, true);
  }
}
