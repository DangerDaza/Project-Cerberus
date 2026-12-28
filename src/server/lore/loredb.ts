// Where a world keeps its lorebooks: in the world's own file.
//
// A book belongs to one world and travels with it, so a backup of a world
// carries its books and bringing a world back brings them too. A book that
// is wanted in a second world is copied there, or sent out as a file and
// brought in.
//
// The tables are made the first time a world's books are asked for, the way
// the fingerprints for search by meaning are, and not by a numbered change
// to the world file: several pieces of Cerberus are being built side by
// side and each numbered change has to be the next number. A world file
// from before lorebooks simply gains the tables, empty.
//
// Nothing here decides what the narrator is told. That is lore.ts.

import type { LoreBook, LoreEntry, LoreFields, LoreHow, LoreLink, LoreReport, LoreSettings, LoreSince, LoreTold } from "../../shared/lore.ts";
import { DEFAULT_LORE_SETTINGS, LORE_LIMITS, LORE_SINCE_LIMITS, aboutTokens, blankFields, cleanFields, cleanSettings, entryName, sameLink } from "../../shared/lore.ts";
import { hasCome } from "../../shared/time.ts";
import type { Db } from "../db/sqlite.ts";
import { now } from "../db/sqlite.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { parseJson } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import type { BookToWrite, PortableFields, ReadBook } from "./sillytavern.ts";
import { fileNameFor, fromSt, keptLines, writeLoreFile } from "./sillytavern.ts";

type Rec = Record<string, unknown>;

/** The mark a world carries once who its entries are for has been read as SillyTavern writes it today. */
const FILTERS_READ = "lore_filters_read";

const TABLES = `
  CREATE TABLE IF NOT EXISTS lore_books (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    about TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    origin TEXT NOT NULL DEFAULT 'cerberus',
    original TEXT,
    report TEXT,
    sort INTEGER NOT NULL DEFAULT 0,
    next_uid INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS lore_entries (
    id INTEGER PRIMARY KEY,
    book_id INTEGER NOT NULL,
    uid INTEGER NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    body TEXT NOT NULL DEFAULT '{}',
    original TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (book_id, uid)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS lore_entries_book ON lore_entries (book_id, sort, id);
  CREATE TABLE IF NOT EXISTS lore_links (
    book_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    ref_id INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (book_id, kind, ref_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS lore_told (
    id INTEGER PRIMARY KEY,
    story_id INTEGER NOT NULL,
    turn_id INTEGER NOT NULL,
    entry_id INTEGER NOT NULL,
    at_count INTEGER NOT NULL,
    how TEXT NOT NULL,
    tokens INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE INDEX IF NOT EXISTS lore_told_story ON lore_told (story_id, entry_id);
  CREATE INDEX IF NOT EXISTS lore_told_turn ON lore_told (turn_id);
  CREATE TABLE IF NOT EXISTS lore_since (
    id INTEGER PRIMARY KEY,
    entry_id INTEGER NOT NULL,
    text TEXT NOT NULL,
    since TEXT NOT NULL DEFAULT '',
    fact_id INTEGER,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS lore_since_entry ON lore_since (entry_id, id);
`;

interface SinceRow {
  id: number;
  entry_id: number;
  text: string;
  since: string;
  fact_id: number | null;
  created_at: string;
}

interface BookRow {
  id: number;
  name: string;
  about: string;
  enabled: number;
  origin: string;
  original: string | null;
  report: string | null;
  sort: number;
  next_uid: number;
  updated_at: string;
  entry_count: number;
  on_count: number;
  letters: number;
}

interface EntryRow {
  id: number;
  book_id: number;
  uid: number;
  sort: number;
  title: string;
  content: string;
  enabled: number;
  body: string;
  original: string | null;
  updated_at: string;
}

const BOOKS = `
  SELECT b.*,
    (SELECT COUNT(*) FROM lore_entries e WHERE e.book_id = b.id) AS entry_count,
    (SELECT COUNT(*) FROM lore_entries e WHERE e.book_id = b.id AND e.enabled = 1) AS on_count,
    (SELECT COALESCE(SUM(LENGTH(e.content)), 0) FROM lore_entries e WHERE e.book_id = b.id AND e.enabled = 1) AS letters
  FROM lore_books b`;

function origin(v: string): LoreBook["origin"] {
  return v === "sillytavern" || v === "card" ? v : "cerberus";
}

/** An entry's settings without the three that have columns of their own. */
function bodyOf(f: LoreFields): string {
  const { title: _t, content: _c, enabled: _e, ...rest } = f;
  return JSON.stringify(rest);
}

/** One line of what a reply was told, as it is written down. */
export interface ToldRow {
  entryId: number;
  how: LoreHow;
  tokens: number;
  /** It came up now, and is not only staying from before. */
  fresh: boolean;
}

/** An entry with the book it is in and who that book belongs to, as the matching wants it. */
export interface ActiveEntry {
  entry: LoreEntry;
  book: { id: number; name: string; origin: LoreBook["origin"] };
  /** The people this book is in use for who are here now. Empty when it is in use for the world or the story. */
  forPeople: number[];
  /** True when the book is in use only because one of those people is here. */
  personOnly: boolean;
}

export class LoreDb {
  private readonly world: WorldDb;
  private readonly db: Db;

  constructor(world: WorldDb) {
    this.world = world;
    this.db = world.db;
    this.db.exec(TABLES);
    if (this.world.getMeta(FILTERS_READ) !== "1") this.readFiltersAgain();
  }

  /**
   * SillyTavern writes who an entry is for as a list now, with a state to
   * each item. Before that list was read here, such an entry came in as one
   * for anyone, with nothing said. Its own record was kept beside it, so it
   * is read once more: an entry still down as for anyone, whose record now
   * says otherwise, is kept to whom the record says. Left that way it would
   * be told to everyone, and would go back out with the characters taken off
   * its filter, since what is stored would count as a change made here.
   *
   * Done once in a world and then marked, so that an entry someone opens to
   * anyone afterwards stays open.
   */
  private readFiltersAgain(): void {
    this.db.transaction(() => {
      const rows = this.db.all<{ id: number; body: string; original: string }>("SELECT id, body, original FROM lore_entries WHERE original IS NOT NULL");
      const people = this.byName();
      for (const r of rows) {
        const original = parseJson<Rec>(r.original);
        // Only the list was misread. The older record of names was read from the start.
        if (!original || !Array.isArray(original.characterFilter)) continue;
        const body = parseJson<Rec>(r.body) ?? {};
        const stored = cleanFields(body, blankFields());
        if (stored.who !== "any" || stored.whoIds.length > 0 || stored.whoMissing.length > 0) continue;
        const read = fromSt(original).fields;
        if (read.who === "any") continue;
        const now = this.fromPortable(read, people);
        this.db.run("UPDATE lore_entries SET body = ? WHERE id = ?", JSON.stringify({ ...body, who: now.who, whoIds: now.whoIds, whoMissing: now.whoMissing }), r.id);
      }
      this.world.setMeta(FILTERS_READ, "1");
    });
  }

  // ---- how books are read in this world ---------------------------------------------

  getSettings(): LoreSettings {
    return cleanSettings(parseJson<unknown>(this.world.getMeta("lore") || null), DEFAULT_LORE_SETTINGS);
  }

  setSettings(change: unknown): LoreSettings {
    const next = cleanSettings(change, this.getSettings());
    this.world.setMeta("lore", JSON.stringify(next));
    return next;
  }

  // ---- books ------------------------------------------------------------------------

  private linksOf(): Map<number, LoreLink[]> {
    const out = new Map<number, LoreLink[]>();
    for (const r of this.db.all<{ book_id: number; kind: string; ref_id: number }>("SELECT book_id, kind, ref_id FROM lore_links ORDER BY kind, ref_id")) {
      const link: LoreLink | null = r.kind === "world" ? { kind: "world" } : r.kind === "story" ? { kind: "story", id: r.ref_id } : r.kind === "person" ? { kind: "person", id: r.ref_id } : null;
      if (!link) continue;
      const list = out.get(r.book_id);
      if (list) list.push(link);
      else out.set(r.book_id, [link]);
    }
    return out;
  }

  private toBook(r: BookRow, links: Map<number, LoreLink[]>): LoreBook {
    return {
      id: r.id,
      name: r.name,
      about: r.about,
      enabled: r.enabled === 1,
      links: links.get(r.id) ?? [],
      origin: origin(r.origin),
      entryCount: r.entry_count,
      onCount: r.on_count,
      tokens: Math.ceil(r.letters / 4),
      updatedAt: r.updated_at,
    };
  }

  listBooks(): LoreBook[] {
    const links = this.linksOf();
    return this.db.all<BookRow>(`${BOOKS} ORDER BY b.sort, b.id`).map((r) => this.toBook(r, links));
  }

  getBook(id: number): LoreBook | undefined {
    const r = this.db.get<BookRow>(`${BOOKS} WHERE b.id = ?`, id);
    return r ? this.toBook(r, this.linksOf()) : undefined;
  }

  requireBook(id: number): LoreBook {
    const book = this.getBook(id);
    if (!book) throw new UserError("That lorebook doesn't exist in this world.", 404);
    return book;
  }

  /** A name no other book of this world has, starting from the one asked for. */
  private freeName(wanted: string, exceptId = 0): string {
    const base = wanted.replace(/\s+/g, " ").trim().slice(0, LORE_LIMITS.name) || "A lorebook";
    const taken = new Set(this.db.all<{ name: string }>("SELECT name FROM lore_books WHERE id != ?", exceptId).map((r) => r.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; ; n++) {
      const name = `${base.slice(0, LORE_LIMITS.name - 6)} (${n})`;
      if (!taken.has(name.toLowerCase())) return name;
    }
  }

  createBook(input: { name: string; about?: string; links?: LoreLink[] }): LoreBook {
    const count = this.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM lore_books")?.n ?? 0;
    if (count >= LORE_LIMITS.books) throw new UserError(`A world holds up to ${LORE_LIMITS.books} lorebooks.`);
    const at = now();
    const sort = (this.db.get<{ n: number | null }>("SELECT MAX(sort) AS n FROM lore_books")?.n ?? 0) + 1;
    const { lastId } = this.db.run(
      "INSERT INTO lore_books (name, about, sort, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
      this.freeName(input.name),
      (input.about ?? "").slice(0, LORE_LIMITS.about),
      sort,
      at,
      at,
    );
    if (input.links) this.setLinks(lastId, input.links);
    return this.requireBook(lastId);
  }

  updateBook(id: number, change: { name?: string; about?: string; enabled?: boolean }): LoreBook {
    const book = this.requireBook(id);
    if (change.name !== undefined && !change.name.trim()) throw new UserError("A lorebook needs a name.");
    const name = change.name === undefined ? book.name : this.freeName(change.name, id);
    this.db.run(
      "UPDATE lore_books SET name = ?, about = ?, enabled = ?, updated_at = ? WHERE id = ?",
      name,
      (change.about ?? book.about).slice(0, LORE_LIMITS.about),
      (change.enabled ?? book.enabled) ? 1 : 0,
      now(),
      id,
    );
    return this.requireBook(id);
  }

  /**
   * The people and stories that were deleted and can still be put back. A
   * story nobody may read yet is never named.
   */
  gone(): { people: { id: number; name: string }[]; stories: { id: number; title: string }[] } {
    const deleted = this.world.listDeleted();
    return {
      people: deleted.people.map((p) => ({ id: p.id, name: p.name })),
      stories: deleted.stories.map((s) => ({ id: s.id, title: s.name })),
    };
  }

  /**
   * Where a book is in use. Places that are nothing in this world are left
   * out. A book kept for a story or a person who was deleted stays kept for
   * them whatever is sent: the page cannot see them, so it cannot have meant
   * to take the book from them, and they may be put back.
   */
  setLinks(id: number, links: readonly LoreLink[]): LoreBook {
    const book = this.requireBook(id);
    const goneStories = this.world.deletedIds("stories");
    const gonePeople = this.world.deletedIds("people");
    const unseen = book.links.filter((l) => (l.kind === "story" && goneStories.has(l.id)) || (l.kind === "person" && gonePeople.has(l.id)));
    const real: LoreLink[] = [];
    for (const l of links) {
      if (l.kind === "story" && !this.world.getStory(l.id)) continue;
      if (l.kind === "person" && !this.world.getPerson(l.id)) continue;
      if (!real.some((r) => sameLink(r, l))) real.push(l);
    }
    for (const l of unseen) if (!real.some((r) => sameLink(r, l))) real.push(l);
    this.db.transaction(() => {
      this.db.run("DELETE FROM lore_links WHERE book_id = ?", id);
      for (const l of real) this.db.run("INSERT INTO lore_links (book_id, kind, ref_id) VALUES (?, ?, ?)", id, l.kind, l.kind === "world" ? 0 : l.id);
      this.db.run("UPDATE lore_books SET updated_at = ? WHERE id = ?", now(), id);
    });
    return this.requireBook(id);
  }

  /**
   * Exactly these books are on for this story. Where else a book is in use
   * stays as it is. A book that was switched off is switched on when it is
   * picked, and one that is set to the story but switched off keeps its place
   * there when it is not picked, since nothing of it is told either way.
   */
  setForStory(storyId: number, bookIds: readonly number[]): void {
    if (!this.world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
    const wanted = new Set(bookIds);
    const link: LoreLink = { kind: "story", id: storyId };
    this.db.transaction(() => {
      for (const book of this.listBooks()) {
        const has = book.links.some((l) => sameLink(l, link));
        const on = has && book.enabled;
        if (wanted.has(book.id) === on) continue;
        if (on) this.setLinks(book.id, book.links.filter((l) => !sameLink(l, link)));
        else {
          if (!has) this.setLinks(book.id, [...book.links, link]);
          if (!book.enabled) this.updateBook(book.id, { enabled: true });
        }
      }
    });
  }

  deleteBook(id: number): void {
    this.requireBook(id);
    this.db.transaction(() => {
      this.db.run("DELETE FROM lore_told WHERE entry_id IN (SELECT id FROM lore_entries WHERE book_id = ?)", id);
      this.db.run("DELETE FROM lore_since WHERE entry_id IN (SELECT id FROM lore_entries WHERE book_id = ?)", id);
      this.db.run("DELETE FROM lore_entries WHERE book_id = ?", id);
      this.db.run("DELETE FROM lore_links WHERE book_id = ?", id);
      this.db.run("DELETE FROM lore_books WHERE id = ?", id);
    });
  }

  reportOf(id: number): LoreReport | null {
    return parseJson<LoreReport>(this.db.get<{ report: string | null }>("SELECT report FROM lore_books WHERE id = ?", id)?.report ?? null);
  }

  // ---- entries ----------------------------------------------------------------------

  private toEntry(r: EntryRow, withKept: boolean): LoreEntry {
    const fields = cleanFields({ ...(parseJson<Rec>(r.body) ?? {}), title: r.title, content: r.content, enabled: r.enabled === 1 }, blankFields());
    return {
      ...fields,
      id: r.id,
      bookId: r.book_id,
      uid: r.uid,
      sort: r.sort,
      tokens: aboutTokens(r.content),
      kept: withKept ? keptLines(parseJson<Rec>(r.original), r.content) : [],
      updatedAt: r.updated_at,
    };
  }

  listEntries(bookId: number, opts: { kept?: boolean } = {}): LoreEntry[] {
    return this.db.all<EntryRow>("SELECT * FROM lore_entries WHERE book_id = ? ORDER BY sort, id", bookId).map((r) => this.toEntry(r, opts.kept !== false));
  }

  getEntry(id: number): LoreEntry | undefined {
    const r = this.db.get<EntryRow>("SELECT * FROM lore_entries WHERE id = ?", id);
    return r ? this.toEntry(r, true) : undefined;
  }

  requireEntry(id: number): LoreEntry {
    const entry = this.getEntry(id);
    if (!entry) throw new UserError("That entry doesn't exist in this world.", 404);
    return entry;
  }

  /**
   * People an entry names who are nobody here are quietly left out of it.
   * Someone who was deleted and can be put back is still somebody: the entry
   * keeps them, so it is theirs again when they come back.
   */
  private real(f: LoreFields): LoreFields {
    const here = new Set([...this.world.listPeople().map((p) => p.id), ...this.world.deletedIds("people")]);
    return { ...f, knowerIds: f.knowerIds.filter((id) => here.has(id)), whoIds: f.whoIds.filter((id) => here.has(id)) };
  }

  private insertEntry(bookId: number, fields: LoreFields, original: Rec | null, uid: number | null, sort: number | null): number {
    const count = this.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM lore_entries WHERE book_id = ?", bookId)?.n ?? 0;
    if (count >= LORE_LIMITS.entries) throw new UserError(`A lorebook holds up to ${LORE_LIMITS.entries} entries.`);
    const book = this.db.get<{ next_uid: number }>("SELECT next_uid FROM lore_books WHERE id = ?", bookId);
    if (!book) throw new UserError("That lorebook doesn't exist in this world.", 404);
    const at = now();
    const number = uid ?? book.next_uid;
    const place = sort ?? (this.db.get<{ n: number | null }>("SELECT MAX(sort) AS n FROM lore_entries WHERE book_id = ?", bookId)?.n ?? -1) + 1;
    const { lastId } = this.db.run(
      "INSERT INTO lore_entries (book_id, uid, sort, title, content, enabled, body, original, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      bookId,
      number,
      place,
      fields.title,
      fields.content,
      fields.enabled ? 1 : 0,
      bodyOf(fields),
      original ? JSON.stringify(original) : null,
      at,
      at,
    );
    // A number is never given twice in one book, even after its entry is gone.
    this.db.run("UPDATE lore_books SET next_uid = MAX(next_uid, ?), updated_at = ? WHERE id = ?", number + 1, at, bookId);
    return lastId;
  }

  createEntry(bookId: number, change: unknown = {}): LoreEntry {
    this.requireBook(bookId);
    const id = this.db.transaction(() => this.insertEntry(bookId, this.real(cleanFields(change, blankFields())), null, null, null));
    return this.requireEntry(id);
  }

  updateEntry(id: number, change: unknown): LoreEntry {
    const entry = this.requireEntry(id);
    const next = this.real(cleanFields(change, entry));
    const at = now();
    this.db.transaction(() => {
      this.db.run(
        "UPDATE lore_entries SET title = ?, content = ?, enabled = ?, body = ?, updated_at = ? WHERE id = ?",
        next.title,
        next.content,
        next.enabled ? 1 : 0,
        bodyOf(next),
        at,
        id,
      );
      this.db.run("UPDATE lore_books SET updated_at = ? WHERE id = ?", at, entry.bookId);
    });
    return this.requireEntry(id);
  }

  deleteEntry(id: number): void {
    const entry = this.requireEntry(id);
    this.db.transaction(() => {
      this.db.run("DELETE FROM lore_told WHERE entry_id = ?", id);
      this.db.run("DELETE FROM lore_since WHERE entry_id = ?", id);
      this.db.run("DELETE FROM lore_entries WHERE id = ?", id);
      this.db.run("UPDATE lore_books SET updated_at = ? WHERE id = ?", now(), entry.bookId);
    });
  }

  /** A second copy of an entry, just below it, or at the end of another book. */
  copyEntry(id: number, toBookId?: number): LoreEntry {
    const entry = this.requireEntry(id);
    const row = this.db.get<{ original: string | null }>("SELECT original FROM lore_entries WHERE id = ?", id);
    const target = toBookId ?? entry.bookId;
    this.requireBook(target);
    const { id: _id, bookId: _b, uid: _u, sort: _s, tokens: _t, kept: _k, updatedAt: _a, ...fields } = entry;
    const newId = this.db.transaction(() => {
      if (target === entry.bookId) this.db.run("UPDATE lore_entries SET sort = sort + 1 WHERE book_id = ? AND sort > ?", target, entry.sort);
      return this.insertEntry(target, fields, parseJson<Rec>(row?.original ?? null), null, target === entry.bookId ? entry.sort + 1 : null);
    });
    return this.requireEntry(newId);
  }

  /** Take an entry out of its book and put it at the end of another. */
  moveEntry(id: number, toBookId: number): LoreEntry {
    const entry = this.requireEntry(id);
    if (toBookId === entry.bookId) return entry;
    const copy = this.db.transaction(() => {
      const made = this.copyEntry(id, toBookId);
      // What the stories were told of it follows it to its new book.
      this.db.run("UPDATE lore_told SET entry_id = ? WHERE entry_id = ?", made.id, id);
      this.db.run("DELETE FROM lore_entries WHERE id = ?", id);
      return made;
    });
    return copy;
  }

  /** Put a book's entries in the order given. Entries not named keep their order, after the ones that are. */
  reorder(bookId: number, ids: readonly number[]): void {
    this.requireBook(bookId);
    const have = this.db.all<{ id: number }>("SELECT id FROM lore_entries WHERE book_id = ? ORDER BY sort, id", bookId).map((r) => r.id);
    const asked = ids.filter((x, i) => have.includes(x) && ids.indexOf(x) === i);
    const order = [...asked, ...have.filter((x) => !asked.includes(x))];
    this.db.transaction(() => {
      order.forEach((entryId, i) => this.db.run("UPDATE lore_entries SET sort = ? WHERE id = ?", i, entryId));
      this.db.run("UPDATE lore_books SET updated_at = ? WHERE id = ?", now(), bookId);
    });
  }

  /** Switch every entry of a book on or off at once. */
  setAll(bookId: number, enabled: boolean): void {
    this.requireBook(bookId);
    const at = now();
    this.db.run("UPDATE lore_entries SET enabled = ?, updated_at = ? WHERE book_id = ?", enabled ? 1 : 0, at, bookId);
    this.db.run("UPDATE lore_books SET updated_at = ? WHERE id = ?", at, bookId);
  }

  // ---- files in and out -------------------------------------------------------------

  private byName(): Map<string, number> {
    const out = new Map<string, number>();
    // The first person of a name keeps it, should two share one.
    for (const p of this.world.listPeople()) if (!out.has(p.name.trim().toLowerCase())) out.set(p.name.trim().toLowerCase(), p.id);
    return out;
  }

  /** A file's entry made into one of this world's: names become the people who bear them. */
  private fromPortable(p: PortableFields, people: Map<string, number>): LoreFields {
    const { whoNames, knowerNames, ...rest } = p;
    const whoIds: number[] = [];
    const whoMissing: string[] = [];
    for (const name of whoNames) {
      const id = people.get(name.trim().toLowerCase());
      if (id === undefined) whoMissing.push(name);
      else if (!whoIds.includes(id)) whoIds.push(id);
    }
    const knowerIds = knowerNames.map((n) => people.get(n.trim().toLowerCase())).filter((x): x is number => x !== undefined);
    return cleanFields({ ...rest, whoIds, whoMissing, knowerIds: [...new Set(knowerIds)] }, blankFields());
  }

  private toPortable(f: LoreFields, names: Map<number, string>): PortableFields {
    const { whoIds, whoMissing, knowerIds, ...rest } = f;
    const named = (ids: number[]): string[] => ids.map((id) => names.get(id)).filter((n): n is string => n !== undefined);
    return { ...rest, whoNames: [...named(whoIds), ...whoMissing], knowerNames: named(knowerIds) };
  }

  /**
   * Keep a book that was read from a file. It is put to use for the person
   * it is brought in for, when one is named (a card brought in as a person
   * brings its book with it). Otherwise it is for the person who bears the
   * card's name if there is one, and for the whole world if not. Nothing
   * already here is touched.
   */
  importBook(read: ReadBook, fileName: string, forPersonId?: number, forStory?: number | "new"): { book: LoreBook; report: LoreReport } {
    const people = this.byName();
    const named = read.cardName ? people.get(read.cardName.trim().toLowerCase()) : people.get(read.name.trim().toLowerCase());
    const owner = forPersonId !== undefined && this.world.getPerson(forPersonId) ? forPersonId : named;
    const ownerName = owner === undefined ? "" : (this.world.getPerson(owner)?.name ?? "");
    const story = typeof forStory === "number" ? this.world.getStory(forStory) : undefined;
    // Brought in for a story, it is that story's and nobody else's. One that has not begun yet takes it from the shelf as it begins.
    const links: LoreLink[] = story ? [{ kind: "story", id: story.id }] : forStory !== undefined ? [] : [owner === undefined ? { kind: "world" } : { kind: "person", id: owner }];
    const notes = [...read.notes];
    const missing = new Map<string, number>();
    const id = this.db.transaction(() => {
      const book = this.createBook({ name: read.name, about: read.about, links });
      this.db.run("UPDATE lore_books SET origin = ?, original = ? WHERE id = ?", read.origin, JSON.stringify(read.original), book.id);
      read.entries.forEach((e, i) => {
        const fields = this.fromPortable(e.fields, people);
        for (const name of fields.whoMissing) missing.set(name, (missing.get(name) ?? 0) + 1);
        this.insertEntry(book.id, fields, e.original, e.uid, i);
      });
      return book.id;
    });
    if (missing.size > 0) {
      const names = [...missing.keys()];
      const touched = [...missing.values()].reduce((a, b) => a + b, 0);
      notes.push({
        text: `${touched === 1 ? "1 entry is" : `${touched} entries are`} kept to characters who are nobody in this world: ${names.slice(0, 12).join(", ")}${names.length > 12 ? " and more" : ""}. An entry told only for such a character is never told. Add a person of that name and bring the book in again, or change the entry.`,
        count: touched,
      });
    }
    const report: LoreReport = {
      from: read.origin,
      fileName: fileName.slice(0, 200),
      entries: read.entries.length,
      usedBy: story
        ? `It came in for the story “${story.title}”, and is in use there.`
        : forStory !== undefined
        ? "It came in for a story that was about to begin."
        : ownerName
        ? `It is in use while ${ownerName} is in the scene, because the ${read.cardName ? "card" : "book"} bears that name.`
        : "It is in use for the whole world.",
      notes,
    };
    this.db.run("UPDATE lore_books SET report = ? WHERE id = ?", JSON.stringify(report), id);
    return { book: this.requireBook(id), report };
  }

  private toWrite(id: number): BookToWrite {
    const book = this.requireBook(id);
    const row = this.db.get<{ original: string | null }>("SELECT original FROM lore_books WHERE id = ?", id);
    // A file names everyone an entry is kept to, the deleted too: left out, the entry would read as kept to nobody.
    const names = new Map([...this.world.listPeople().map((p): [number, string] => [p.id, p.name]), ...this.gone().people.map((p): [number, string] => [p.id, p.name])]);
    const rows = this.db.all<EntryRow>("SELECT * FROM lore_entries WHERE book_id = ? ORDER BY sort, id", id);
    return {
      name: book.name,
      about: book.about,
      origin: book.origin,
      original: parseJson<Rec>(row?.original ?? null),
      entries: rows.map((r) => {
        const { id: _i, bookId: _b, uid: _u, sort: _s, tokens: _t, kept: _k, updatedAt: _a, ...fields } = this.toEntry(r, false);
        return { uid: r.uid, fields: this.toPortable(fields, names), original: parseJson<Rec>(r.original) };
      }),
    };
  }

  /** A book as a SillyTavern lorebook file. */
  exportBook(id: number): { fileName: string; data: Rec } {
    const book = this.toWrite(id);
    return { fileName: fileNameFor(book.name), data: writeLoreFile(book) };
  }

  /**
   * Copy a book into another world. People are matched by name there. Where
   * it is in use does not carry over: it arrives on the shelf.
   */
  copyTo(id: number, other: LoreDb): LoreBook {
    const book = this.toWrite(id);
    const people = other.byName();
    return other.db.transaction(() => {
      const made = other.createBook({ name: book.name, about: book.about, links: [] });
      other.db.run("UPDATE lore_books SET origin = ?, original = ?, report = ? WHERE id = ?", book.origin, book.original ? JSON.stringify(book.original) : null, this.db.get<{ report: string | null }>("SELECT report FROM lore_books WHERE id = ?", id)?.report ?? null, made.id);
      book.entries.forEach((e, i) => other.insertEntry(made.id, other.fromPortable(e.fields, people), e.original, e.uid, i));
      return other.requireBook(made.id);
    });
  }

  // ---- what the stories were told ---------------------------------------------------

  /** Write down what one reply was told. A second version of the reply replaces what the first wrote. */
  recordTold(storyId: number, turnId: number, atCount: number, told: readonly ToldRow[]): void {
    this.db.transaction(() => {
      this.db.run("DELETE FROM lore_told WHERE turn_id = ?", turnId);
      for (const t of told) {
        this.db.run("INSERT INTO lore_told (story_id, turn_id, entry_id, at_count, how, tokens) VALUES (?, ?, ?, ?, ?, ?)", storyId, turnId, t.entryId, atCount, t.how, t.tokens);
      }
    });
  }

  /**
   * For each entry, how many messages the story had when it last came up
   * afresh. A reply that was taken back does not count, and neither does
   * the reply being written again.
   */
  lastFresh(storyId: number, exceptTurnId: number | null): Map<number, number> {
    const rows = this.db.all<{ entry_id: number; at: number }>(
      `SELECT t.entry_id, MAX(t.at_count) AS at FROM lore_told t JOIN turns ON turns.id = t.turn_id
       WHERE t.story_id = ? AND turns.undone_at IS NULL AND t.turn_id != ? AND t.how != 'sticky' GROUP BY t.entry_id`,
      storyId,
      exceptTurnId ?? 0,
    );
    return new Map(rows.map((r) => [r.entry_id, r.at]));
  }

  /** What the newest reply of a story was told. */
  toldLast(storyId: number): LoreTold[] {
    const turn = this.db.get<{ turn_id: number }>(
      `SELECT t.turn_id FROM lore_told t JOIN turns ON turns.id = t.turn_id
       WHERE t.story_id = ? AND turns.undone_at IS NULL ORDER BY t.turn_id DESC LIMIT 1`,
      storyId,
    );
    if (!turn) return [];
    // Only if that is still the story's newest reply: otherwise the newest was told nothing.
    const newest = this.db.get<{ id: number }>("SELECT id FROM turns WHERE story_id = ? AND undone_at IS NULL ORDER BY id DESC LIMIT 1", storyId);
    if (!newest || newest.id !== turn.turn_id) return [];
    return this.db
      .all<{ entryId: number; bookId: number; how: LoreHow; tokens: number; title: string; content: string; body: string; bookName: string }>(
        `SELECT t.entry_id AS entryId, e.book_id AS bookId, t.how, t.tokens, e.title, e.content, e.body, b.name AS bookName
         FROM lore_told t JOIN lore_entries e ON e.id = t.entry_id JOIN lore_books b ON b.id = e.book_id
         WHERE t.turn_id = ? ORDER BY t.id`,
        turn.turn_id,
      )
      .map((r) => {
        const keys = parseJson<Rec>(r.body)?.keys;
        const title = entryName({ title: r.title, content: r.content, keys: Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string") : [] });
        return { entryId: r.entryId, bookId: r.bookId, how: r.how, tokens: r.tokens, title, bookName: r.bookName };
      });
  }

  // ---- since then --------------------------------------------------------------------

  private toSince(r: SinceRow): LoreSince | null {
    let state: LoreSince["state"] = "told";
    let storyTitle = "";
    let text = r.text;
    let since = r.since;
    if (r.fact_id !== null) {
      // A line taken from a note follows its note: its words and its date as they are now, and whether it still holds.
      const fact = this.world.memory.getFact(r.fact_id);
      // A story that has been sealed since takes its lines with it: they are neither shown nor told.
      if (fact?.source && this.world.sealedStoryIds().has(fact.source.storyId)) return null;
      storyTitle = fact?.source?.storyTitle ?? "";
      if (fact && !fact.removed) {
        text = fact.text.trim().slice(0, LORE_SINCE_LIMITS.text) || r.text;
        since = fact.since.trim().slice(0, LORE_SINCE_LIMITS.since);
      }
      if (!fact || fact.removed || !fact.live) state = "undone";
      else if (fact.source && this.world.deletedIds("stories").has(fact.source.storyId)) state = "away";
      else if (fact.ended !== null) state = "ended";
    }
    return { id: r.id, entryId: r.entry_id, text, since, factId: r.fact_id, storyTitle, state, createdAt: r.created_at };
  }

  /** The lines under an entry that say what a story has changed since, oldest first. */
  sinceOf(entryId: number): LoreSince[] {
    return this.db
      .all<SinceRow>("SELECT * FROM lore_since WHERE entry_id = ? ORDER BY id", entryId)
      .map((r) => this.toSince(r))
      .filter((x): x is LoreSince => x !== null);
  }

  /**
   * Adds a line under an entry. With a note's id, the line is that note: its
   * words and its date, and it follows the note from then on.
   */
  addSince(entryId: number, input: unknown): LoreSince {
    this.requireEntry(entryId);
    const r = input !== null && typeof input === "object" ? (input as Rec) : {};
    const count = this.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM lore_since WHERE entry_id = ?", entryId)?.n ?? 0;
    if (count >= LORE_SINCE_LIMITS.lines) throw new UserError(`An entry holds up to ${LORE_SINCE_LIMITS.lines} lines of what has changed since. Delete one, or write the change into the entry itself.`);
    let text = typeof r.text === "string" ? r.text.trim() : "";
    let since = typeof r.since === "string" ? r.since.trim() : "";
    let factId: number | null = null;
    if (typeof r.factId === "number" && Number.isInteger(r.factId)) {
      const fact = this.world.memory.getFact(r.factId);
      // A sealed story's notes are nobody's to read, so none of them can be put under an entry.
      if (!fact || fact.removed || (fact.source && this.world.sealedStoryIds().has(fact.source.storyId))) throw new UserError("That note is not in this world's memory any more.", 404);
      if (this.db.get("SELECT 1 FROM lore_since WHERE entry_id = ? AND fact_id = ?", entryId, fact.id)) throw new UserError("That note is already under this entry.");
      factId = fact.id;
      text = fact.text.trim();
      since = fact.since.trim();
    }
    if (!text) throw new UserError("Write what has changed.");
    const { lastId } = this.db.run(
      "INSERT INTO lore_since (entry_id, text, since, fact_id, created_at) VALUES (?, ?, ?, ?, ?)",
      entryId,
      text.slice(0, LORE_SINCE_LIMITS.text),
      since.slice(0, LORE_SINCE_LIMITS.since),
      factId,
      now(),
    );
    return this.toSince(this.db.get<SinceRow>("SELECT * FROM lore_since WHERE id = ?", lastId)!)!;
  }

  /** Takes a line away. Gives back the entry it was under. */
  deleteSince(id: number): number {
    const row = this.db.get<SinceRow>("SELECT * FROM lore_since WHERE id = ?", id);
    if (!row) throw new UserError("That line doesn't exist in this world.", 404);
    this.db.run("DELETE FROM lore_since WHERE id = ?", id);
    return row.entry_id;
  }

  /**
   * The lines in force for a story whose clock reads `storyTime`, by entry. A
   * line dated later than that has not happened yet there. Nothing at all
   * when the world has entries not keep up with the story.
   */
  sinceInForce(storyTime: string): Map<number, LoreSince[]> {
    const out = new Map<number, LoreSince[]>();
    if (!this.getSettings().sinceThen) return out;
    for (const r of this.db.all<SinceRow>("SELECT * FROM lore_since ORDER BY entry_id, id")) {
      const line = this.toSince(r);
      if (!line || line.state !== "told" || !hasCome(line.since, storyTime)) continue;
      const list = out.get(line.entryId);
      if (list) list.push(line);
      else out.set(line.entryId, [line]);
    }
    return out;
  }

  // ---- for a reply ------------------------------------------------------------------

  /** Whether this world has any book at all. Asked first, so a world without lore pays nothing. */
  hasBooks(): boolean {
    return this.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM lore_books WHERE enabled = 1")?.n !== 0;
  }

  /**
   * Every entry that is switched on, of every book in use for this story
   * and the people now in its scene. Books in their order, entries in theirs.
   */
  activeEntries(storyId: number | null, presentIds: readonly number[]): ActiveEntry[] {
    const here = new Set(presentIds);
    const out: ActiveEntry[] = [];
    for (const book of this.listBooks()) {
      if (!book.enabled || book.onCount === 0) continue;
      const general = book.links.some((l) => l.kind === "world" || (l.kind === "story" && l.id === storyId));
      const forPeople = book.links.filter((l): l is { kind: "person"; id: number } => l.kind === "person" && here.has(l.id)).map((l) => l.id);
      if (!general && forPeople.length === 0) continue;
      const rows = this.db.all<EntryRow>("SELECT * FROM lore_entries WHERE book_id = ? AND enabled = 1 ORDER BY sort, id", book.id);
      for (const r of rows) {
        out.push({ entry: this.toEntry(r, false), book: { id: book.id, name: book.name, origin: book.origin }, forPeople, personOnly: !general });
      }
    }
    return out;
  }

  /** Every entry that is switched on in a book that is switched on, whatever it is in use for. For the fingerprints. */
  allOn(): { id: number; title: string; content: string; byMeaning: boolean }[] {
    return this.db
      .all<{ id: number; title: string; content: string; body: string }>(
        "SELECT e.id, e.title, e.content, e.body FROM lore_entries e JOIN lore_books b ON b.id = e.book_id WHERE e.enabled = 1 AND b.enabled = 1 ORDER BY e.id",
      )
      .map((r) => ({ id: r.id, title: r.title, content: r.content, byMeaning: parseJson<Rec>(r.body)?.byMeaning === true }));
  }
}

const made = new WeakMap<WorldDb, LoreDb>();

/** A world's lorebooks. */
export function loreOf(world: WorldDb): LoreDb {
  let lore = made.get(world);
  if (!lore) {
    lore = new LoreDb(world);
    made.set(world, lore);
  }
  return lore;
}
