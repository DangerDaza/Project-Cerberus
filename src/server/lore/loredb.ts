// Where a world keeps its lorebooks: in the world's own file.
//
// A book belongs to one world and travels with it, so a backup of a world
// carries its books and bringing a world back brings them too. A book that
// is wanted in a second world is copied there, or sent out as a file and
// brought in.
//
// Nothing here decides what the narrator is told. That is lore.ts.

import type { LoreBook, LoreEntry, LoreFields, LoreHow, LoreLink, LoreReport, LoreSettings, LoreSince, LoreTold } from "../../shared/lore.ts";
import { DEFAULT_LORE_SETTINGS, LORE_LIMITS, LORE_SINCE_LIMITS, aboutTokens, blankFields, cleanFields, cleanSettings, entryName, sameLink } from "../../shared/lore.ts";
import { hasCome } from "../../shared/time.ts";
import type { Graph } from "../db/graph.ts";
import { undoneTurns } from "../db/live.ts";
import { now } from "../db/sqlite.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { parseJson } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import type { BookToWrite, PortableFields, ReadBook } from "./sillytavern.ts";
import { fileNameFor, fromSt, keptLines, writeLoreFile } from "./sillytavern.ts";

type Rec = Record<string, unknown>;

/** The mark a world carries once who its entries are for has been read as SillyTavern writes it today. */
const FILTERS_READ = "lore_filters_read";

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
  for_world: number;
  updated_at: string;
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

/** How much is in a book: its entries, those switched on, and the letters of those. */
interface Held {
  all: number;
  on: number;
  letters: number;
}

const IN_ORDER = "n.sort, n.id";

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
  private readonly db: Graph;

  constructor(world: WorldDb) {
    this.world = world;
    this.db = world.db;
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
      const rows = this.db.things<EntryRow>("LoreEntry", "n.original IS NOT NULL");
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
        this.db.set("LoreEntry", r.id, { body: JSON.stringify({ ...body, who: now.who, whoIds: now.whoIds, whoMissing: now.whoMissing }) });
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
    const add = (bookId: number, link: LoreLink): void => {
      const list = out.get(bookId);
      if (list) list.push(link);
      else out.set(bookId, [link]);
    };
    for (const r of this.db.all<{ book: number; id: number }>("MATCH (b:LoreBook)-[:FOR_PERSON]->(p:Person) RETURN b.id AS book, p.id AS id ORDER BY id")) add(r.book, { kind: "person", id: r.id });
    for (const r of this.db.all<{ book: number; id: number }>("MATCH (b:LoreBook)-[:FOR_STORY]->(s:Story) RETURN b.id AS book, s.id AS id ORDER BY id")) add(r.book, { kind: "story", id: r.id });
    for (const r of this.db.all<{ book: number }>("MATCH (b:LoreBook) WHERE b.for_world = 1 RETURN b.id AS book")) add(r.book, { kind: "world" });
    return out;
  }

  private held(): Map<number, Held> {
    const out = new Map<number, Held>();
    for (const e of this.db.all<{ book: number; enabled: number; content: string }>("MATCH (n:LoreEntry) RETURN n.book_id AS book, n.enabled AS enabled, n.content AS content")) {
      let h = out.get(e.book);
      if (!h) out.set(e.book, (h = { all: 0, on: 0, letters: 0 }));
      h.all++;
      if (e.enabled !== 1) continue;
      h.on++;
      h.letters += e.content.length;
    }
    return out;
  }

  private toBook(r: BookRow, links: Map<number, LoreLink[]>, held: Map<number, Held>): LoreBook {
    const h = held.get(r.id);
    return {
      id: r.id,
      name: r.name,
      about: r.about,
      enabled: r.enabled === 1,
      links: links.get(r.id) ?? [],
      origin: origin(r.origin),
      entryCount: h?.all ?? 0,
      onCount: h?.on ?? 0,
      tokens: Math.ceil((h?.letters ?? 0) / 4),
      updatedAt: r.updated_at,
    };
  }

  listBooks(): LoreBook[] {
    const books = this.db.things<BookRow>("LoreBook", "", {}, IN_ORDER);
    if (books.length === 0) return [];
    const links = this.linksOf();
    const held = this.held();
    return books.map((r) => this.toBook(r, links, held));
  }

  getBook(id: number): LoreBook | undefined {
    const r = this.db.thing<BookRow>("LoreBook", id);
    return r ? this.toBook(r, this.linksOf(), this.held()) : undefined;
  }

  requireBook(id: number): LoreBook {
    const book = this.getBook(id);
    if (!book) throw new UserError("That lorebook doesn't exist in this world.", 404);
    return book;
  }

  /** A name no other book of this world has, starting from the one asked for. */
  private freeName(wanted: string, exceptId = 0): string {
    const base = wanted.replace(/\s+/g, " ").trim().slice(0, LORE_LIMITS.name) || "A lorebook";
    const taken = new Set(this.db.all<{ name: string }>("MATCH (n:LoreBook) WHERE n.id <> $exceptId RETURN n.name AS name", { exceptId }).map((r) => r.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; ; n++) {
      const name = `${base.slice(0, LORE_LIMITS.name - 6)} (${n})`;
      if (!taken.has(name.toLowerCase())) return name;
    }
  }

  createBook(input: { name: string; about?: string; links?: LoreLink[] }): LoreBook {
    const count = this.db.get<{ n: number }>("MATCH (n:LoreBook) RETURN count(*) AS n")?.n ?? 0;
    if (count >= LORE_LIMITS.books) throw new UserError(`A world holds up to ${LORE_LIMITS.books} lorebooks.`);
    const at = now();
    const sort = (this.db.get<{ n: number | null }>("MATCH (n:LoreBook) RETURN max(n.sort) AS n")?.n ?? 0) + 1;
    const lastId = this.db.create("LoreBook", {
      name: this.freeName(input.name),
      about: (input.about ?? "").slice(0, LORE_LIMITS.about),
      sort,
      created_at: at,
      updated_at: at,
    });
    if (input.links) this.setLinks(lastId, input.links);
    return this.requireBook(lastId);
  }

  updateBook(id: number, change: { name?: string; about?: string; enabled?: boolean }): LoreBook {
    const book = this.requireBook(id);
    if (change.name !== undefined && !change.name.trim()) throw new UserError("A lorebook needs a name.");
    const name = change.name === undefined ? book.name : this.freeName(change.name, id);
    this.db.set("LoreBook", id, {
      name,
      about: (change.about ?? book.about).slice(0, LORE_LIMITS.about),
      enabled: (change.enabled ?? book.enabled) ? 1 : 0,
      updated_at: now(),
    });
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
      this.db.unlink("FOR_STORY", id, null);
      this.db.unlink("FOR_PERSON", id, null);
      for (const l of real) if (l.kind !== "world") this.db.link(l.kind === "story" ? "FOR_STORY" : "FOR_PERSON", id, l.id);
      this.db.set("LoreBook", id, { for_world: real.some((l) => l.kind === "world") ? 1 : 0, updated_at: now() });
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
      const entries = this.entryIds(id);
      this.db.removeWhere("LoreTold", "n.entry_id IN $entries", { entries });
      this.db.removeWhere("LoreSince", "n.entry_id IN $entries", { entries });
      this.db.removeWhere("LoreEntry", "n.book_id = $id", { id });
      this.db.remove("LoreBook", id);
    });
  }

  private entryIds(bookId: number): number[] {
    return this.db.all<{ id: number }>("MATCH (n:LoreEntry) WHERE n.book_id = $bookId RETURN n.id AS id, n.sort AS sort ORDER BY sort, id", { bookId }).map((r) => r.id);
  }

  private touchBook(id: number, at = now()): void {
    this.db.set("LoreBook", id, { updated_at: at });
  }

  reportOf(id: number): LoreReport | null {
    return parseJson<LoreReport>(this.db.thing<BookRow>("LoreBook", id)?.report ?? null);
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
    return this.db.things<EntryRow>("LoreEntry", "n.book_id = $bookId", { bookId }, IN_ORDER).map((r) => this.toEntry(r, opts.kept !== false));
  }

  getEntry(id: number): LoreEntry | undefined {
    const r = this.db.thing<EntryRow>("LoreEntry", id);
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
    const count = this.db.get<{ n: number }>("MATCH (n:LoreEntry) WHERE n.book_id = $bookId RETURN count(*) AS n", { bookId })?.n ?? 0;
    if (count >= LORE_LIMITS.entries) throw new UserError(`A lorebook holds up to ${LORE_LIMITS.entries} entries.`);
    const book = this.db.thing<BookRow>("LoreBook", bookId);
    if (!book) throw new UserError("That lorebook doesn't exist in this world.", 404);
    const at = now();
    const number = uid ?? book.next_uid;
    const place = sort ?? (this.db.get<{ n: number | null }>("MATCH (n:LoreEntry) WHERE n.book_id = $bookId RETURN max(n.sort) AS n", { bookId })?.n ?? -1) + 1;
    const lastId = this.db.create("LoreEntry", {
      book_id: bookId,
      uid: number,
      sort: place,
      title: fields.title,
      content: fields.content,
      enabled: fields.enabled ? 1 : 0,
      body: bodyOf(fields),
      original: original ? JSON.stringify(original) : null,
      created_at: at,
      updated_at: at,
    });
    // A number is never given twice in one book, even after its entry is gone.
    this.db.set("LoreBook", bookId, { next_uid: Math.max(book.next_uid, number + 1), updated_at: at });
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
      this.db.set("LoreEntry", id, { title: next.title, content: next.content, enabled: next.enabled ? 1 : 0, body: bodyOf(next), updated_at: at });
      this.touchBook(entry.bookId, at);
    });
    return this.requireEntry(id);
  }

  deleteEntry(id: number): void {
    const entry = this.requireEntry(id);
    this.db.transaction(() => {
      this.db.removeWhere("LoreTold", "n.entry_id = $id", { id });
      this.db.removeWhere("LoreSince", "n.entry_id = $id", { id });
      this.db.remove("LoreEntry", id);
      this.touchBook(entry.bookId);
    });
  }

  /** A second copy of an entry, just below it, or at the end of another book. */
  copyEntry(id: number, toBookId?: number): LoreEntry {
    const entry = this.requireEntry(id);
    const row = this.db.thing<EntryRow>("LoreEntry", id);
    const target = toBookId ?? entry.bookId;
    this.requireBook(target);
    const { id: _id, bookId: _b, uid: _u, sort: _s, tokens: _t, kept: _k, updatedAt: _a, ...fields } = entry;
    const newId = this.db.transaction(() => {
      if (target === entry.bookId) this.db.run(["LoreEntry"], "MATCH (n:LoreEntry) WHERE n.book_id = $target AND n.sort > $after SET n.sort = n.sort + 1", { target, after: entry.sort });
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
      this.db.setWhere("LoreTold", { entry_id: made.id }, "n.entry_id = $id", { id });
      this.db.remove("LoreEntry", id);
      return made;
    });
    return copy;
  }

  /** Put a book's entries in the order given. Entries not named keep their order, after the ones that are. */
  reorder(bookId: number, ids: readonly number[]): void {
    this.requireBook(bookId);
    const have = this.entryIds(bookId);
    const asked = ids.filter((x, i) => have.includes(x) && ids.indexOf(x) === i);
    const order = [...asked, ...have.filter((x) => !asked.includes(x))];
    this.db.transaction(() => {
      order.forEach((entryId, i) => this.db.set("LoreEntry", entryId, { sort: i }));
      this.touchBook(bookId);
    });
  }

  /** Switch every entry of a book on or off at once. */
  setAll(bookId: number, enabled: boolean): void {
    this.requireBook(bookId);
    const at = now();
    this.db.setWhere("LoreEntry", { enabled: enabled ? 1 : 0, updated_at: at }, "n.book_id = $bookId", { bookId });
    this.touchBook(bookId, at);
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
      this.db.set("LoreBook", book.id, { origin: read.origin, original: JSON.stringify(read.original) });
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
    this.db.set("LoreBook", id, { report: JSON.stringify(report) });
    return { book: this.requireBook(id), report };
  }

  private toWrite(id: number): BookToWrite {
    const book = this.requireBook(id);
    const row = this.db.thing<BookRow>("LoreBook", id);
    // A file names everyone an entry is kept to, the deleted too: left out, the entry would read as kept to nobody.
    const names = new Map([...this.world.listPeople().map((p): [number, string] => [p.id, p.name]), ...this.gone().people.map((p): [number, string] => [p.id, p.name])]);
    const rows = this.db.things<EntryRow>("LoreEntry", "n.book_id = $id", { id }, IN_ORDER);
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
      other.db.set("LoreBook", made.id, {
        origin: book.origin,
        original: book.original ? JSON.stringify(book.original) : null,
        report: this.db.thing<BookRow>("LoreBook", id)?.report ?? null,
      });
      book.entries.forEach((e, i) => other.insertEntry(made.id, other.fromPortable(e.fields, people), e.original, e.uid, i));
      return other.requireBook(made.id);
    });
  }

  // ---- what the stories were told ---------------------------------------------------

  /** Write down what one reply was told. A second version of the reply replaces what the first wrote. */
  recordTold(storyId: number, turnId: number, atCount: number, told: readonly ToldRow[]): void {
    this.db.transaction(() => {
      this.db.removeWhere("LoreTold", "n.turn_id = $turnId", { turnId });
      for (const t of told) {
        this.db.create("LoreTold", { story_id: storyId, turn_id: turnId, entry_id: t.entryId, at_count: atCount, how: t.how, tokens: t.tokens });
      }
    });
  }

  /**
   * For each entry, how many messages the story had when it last came up
   * afresh. A reply that was taken back does not count, and neither does
   * the reply being written again.
   */
  lastFresh(storyId: number, exceptTurnId: number | null): Map<number, number> {
    const undone = undoneTurns(this.db);
    const out = new Map<number, number>();
    for (const t of this.db.all<{ entry: number; turn: number; at: number }>(
      "MATCH (n:LoreTold) WHERE n.story_id = $storyId AND n.how <> 'sticky' RETURN n.entry_id AS entry, n.turn_id AS turn, n.at_count AS at",
      { storyId },
    )) {
      if (t.turn === exceptTurnId || undone.has(t.turn)) continue;
      out.set(t.entry, Math.max(out.get(t.entry) ?? 0, t.at));
    }
    return out;
  }

  /** What the newest reply of a story was told. */
  toldLast(storyId: number): LoreTold[] {
    // Of the story's newest reply only: an earlier one that was told something says nothing about this one.
    const newest = this.world.lastTurn(storyId);
    if (!newest) return [];
    return this.db
      .all<{ entryId: number; bookId: number; how: LoreHow; tokens: number; title: string; content: string; body: string; bookName: string }>(
        `MATCH (t:LoreTold), (e:LoreEntry), (b:LoreBook) WHERE t.turn_id = $turnId AND e.id = t.entry_id AND b.id = e.book_id
         RETURN t.id AS id, t.entry_id AS entryId, e.book_id AS bookId, t.how AS how, t.tokens AS tokens, e.title AS title, e.content AS content, e.body AS body, b.name AS bookName ORDER BY id`,
        { turnId: newest.id },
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
      .things<SinceRow>("LoreSince", "n.entry_id = $entryId", { entryId })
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
    const count = this.db.get<{ n: number }>("MATCH (n:LoreSince) WHERE n.entry_id = $entryId RETURN count(*) AS n", { entryId })?.n ?? 0;
    if (count >= LORE_SINCE_LIMITS.lines) throw new UserError(`An entry holds up to ${LORE_SINCE_LIMITS.lines} lines of what has changed since. Delete one, or write the change into the entry itself.`);
    let text = typeof r.text === "string" ? r.text.trim() : "";
    let since = typeof r.since === "string" ? r.since.trim() : "";
    let factId: number | null = null;
    if (typeof r.factId === "number" && Number.isInteger(r.factId)) {
      const fact = this.world.memory.getFact(r.factId);
      // A sealed story's notes are nobody's to read, so none of them can be put under an entry.
      if (!fact || fact.removed || (fact.source && this.world.sealedStoryIds().has(fact.source.storyId))) throw new UserError("That note is not in this world's memory any more.", 404);
      if (this.db.things("LoreSince", "n.entry_id = $entryId AND n.fact_id = $factId", { entryId, factId: fact.id }).length > 0) throw new UserError("That note is already under this entry.");
      factId = fact.id;
      text = fact.text.trim();
      since = fact.since.trim();
    }
    if (!text) throw new UserError("Write what has changed.");
    const lastId = this.db.create("LoreSince", {
      entry_id: entryId,
      text: text.slice(0, LORE_SINCE_LIMITS.text),
      since: since.slice(0, LORE_SINCE_LIMITS.since),
      fact_id: factId,
      created_at: now(),
    });
    return this.toSince(this.db.thing<SinceRow>("LoreSince", lastId)!)!;
  }

  /** Takes a line away. Gives back the entry it was under. */
  deleteSince(id: number): number {
    const row = this.db.thing<SinceRow>("LoreSince", id);
    if (!row) throw new UserError("That line doesn't exist in this world.", 404);
    this.db.remove("LoreSince", id);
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
    for (const r of this.db.things<SinceRow>("LoreSince", "", {}, "n.entry_id, n.id")) {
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
    return this.db.get<{ n: number }>("MATCH (n:LoreBook) WHERE n.enabled = 1 RETURN count(*) AS n")?.n !== 0;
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
      const rows = this.db.things<EntryRow>("LoreEntry", "n.book_id = $bookId AND n.enabled = 1", { bookId: book.id }, IN_ORDER);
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
        "MATCH (e:LoreEntry), (b:LoreBook) WHERE b.id = e.book_id AND e.enabled = 1 AND b.enabled = 1 RETURN e.id AS id, e.title AS title, e.content AS content, e.body AS body ORDER BY id",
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
