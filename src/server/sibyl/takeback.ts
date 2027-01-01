// Taking back what was kept from Sibyl, exactly.
//
// Before anything is kept, every book and entry it touches is copied whole,
// with what hangs on it, and once more after. Taking it back puts the copies
// from before in place again, so a deleted book returns with every entry,
// every "since then" line and every record of when it was told. The copies
// stand in the world's own file, so they travel with it.
//
// A thing that is no longer as it was kept was changed by someone since.
// Then nothing is taken back until the player has seen both and said which.

import type { Value } from "../db/graph.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { entryName } from "../../shared/lore.ts";
import type { SibylClash } from "../../shared/sibyl.ts";
import { loreOf } from "../lore/loredb.ts";
import { bringBackFolk, copyFolk, folkMark, folkWords, isDeletedFolk, keptFromDeleting, writeFolk, type FolkCopy, type FolkKind } from "./folk.ts";

type Row = Record<string, Value>;
type Label = "LoreBook" | "LoreEntry" | "Person" | "Place";

interface EntryCopy {
  row: Row;
  told: Row[];
  since: Row[];
}
interface BookCopy {
  row: Row;
  stories: number[];
  people: number[];
}

/** The books and entries a lot is about, as they stood. Null for one that was not there. */
export interface Copies {
  books: Record<string, BookCopy | null>;
  entries: Record<string, EntryCopy | null>;
  /** Left out in a lot from before she made any. */
  person?: Record<string, FolkCopy | null>;
  place?: Record<string, FolkCopy | null>;
  /** When each book of the world was last changed. A book's time moves with its entries, so a book nothing else was done to is here too. */
  times: Record<string, string>;
}
const FOLK = ["person", "place"] as const satisfies readonly FolkKind[];

/** When a thing was made: with its number, what tells it from another that was given the same number later. */
export function bornOf(world: WorldDb, label: Label, id: number): string | undefined {
  const row = world.db.thing<Row>(label, id);
  return row ? String(row.created_at) : undefined;
}

function copyEntry(world: WorldDb, id: number): EntryCopy | null {
  const row = world.db.thing<Row>("LoreEntry", id);
  if (!row) return null;
  return { row, told: world.db.things<Row>("LoreTold", "n.entry_id = $id", { id }), since: world.db.things<Row>("LoreSince", "n.entry_id = $id", { id }) };
}

function copyBook(world: WorldDb, id: number): BookCopy | null {
  const row = world.db.thing<Row>("LoreBook", id);
  if (!row) return null;
  const linked = (kind: "FOR_STORY" | "FOR_PERSON", to: "Story" | "Person"): number[] =>
    world.db.all<{ id: number }>(`MATCH (b:LoreBook {id: $id})-[:${kind}]->(x:${to}) RETURN x.id AS id ORDER BY id`, { id }).map((r) => r.id);
  return { row, stories: linked("FOR_STORY", "Story"), people: linked("FOR_PERSON", "Person") };
}

const timesOf = (world: WorldDb): Record<string, string> => Object.fromEntries(world.db.things<Row>("LoreBook").map((b) => [String(b.id), String(b.updated_at)]));

export function copiesOf(world: WorldDb, ids: { books: Iterable<number>; entries: Iterable<number>; person: Iterable<number>; place: Iterable<number> }): Copies {
  const out: Copies = { books: {}, entries: {}, person: {}, place: {}, times: timesOf(world) };
  for (const kind of FOLK) for (const id of ids[kind]) out[kind]![id] = copyFolk(world, kind, id);
  for (const id of ids.books) out.books[id] = copyBook(world, id);
  for (const id of ids.entries) out.entries[id] = copyEntry(world, id);
  return out;
}

export const entriesOf = (world: WorldDb, bookId: number): number[] => world.db.things<{ id: number }>("LoreEntry", "n.book_id = $bookId", { bookId }).map((r) => r.id);

// ---- what is compared ------------------------------------------------------------------------

// What a player can change by hand. When it was told, and where it stands in the list, is not that.
const ENTRY_PARTS = ["title", "content", "enabled", "body", "book_id"] as const;
const BOOK_PARTS = ["name", "about", "enabled", "for_world"] as const;

const pick = (row: Row, parts: readonly string[]): Row => Object.fromEntries(parts.map((p) => [p, row[p] ?? null]));
const entryMark = (e: EntryCopy | null): string => (e ? JSON.stringify([pick(e.row, ENTRY_PARTS), e.row.created_at]) : "");
const bookMark = (b: BookCopy | null): string => (b ? JSON.stringify([pick(b.row, BOOK_PARTS), b.stories, b.people, b.row.created_at]) : "");
const isSame = (a: { row: Row } | null, b: { row: Row } | null): boolean => a?.row.created_at === b?.row.created_at;

const entryWords = (e: EntryCopy | null): string => {
  if (!e) return "";
  const body = parseJson<{ keys?: string[] }>(String(e.row.body));
  return [String(e.row.title), String(e.row.content), body?.keys?.length ? `Keywords: ${body.keys.join(", ")}` : "", e.row.enabled === 1 ? "" : "Switched off"].filter(Boolean).join("\n");
};
const entryTitle = (e: EntryCopy): string => entryName({ title: String(e.row.title), content: String(e.row.content), keys: parseJson<{ keys?: string[] }>(String(e.row.body))?.keys ?? [] });
const bookWords = (b: BookCopy): string => {
  const used = [b.row.for_world === 1 ? "the whole world" : "", b.stories.length ? `${b.stories.length === 1 ? "1 story" : `${b.stories.length} stories`}` : "", b.people.length ? `${b.people.length === 1 ? "1 person" : `${b.people.length} people`}` : ""].filter(Boolean);
  return [String(b.row.name), b.row.enabled === 1 ? "Switched on" : "Switched off", `In use for ${used.join(", ") || "nothing yet"}`, String(b.row.about)].filter(Boolean).join("\n");
};

/** What was changed by hand since it was kept, so that taking it back would lose that. */
export function clashesOf(world: WorldDb, before: Copies, after: Copies): SibylClash[] {
  const out: SibylClash[] = [];
  for (const [id, was] of Object.entries(after.entries)) {
    const now = copyEntry(world, Number(id));
    // Nothing was there after, or it is gone by now: nothing of anyone's can be lost.
    if (!was || !now || !isSame(was, now) || entryMark(was) === entryMark(now)) continue;
    const back = before.entries[id] ?? null;
    out.push({ title: entryTitle(now), now: entryWords(now), back: back ? entryWords(back) : "It would be gone." });
  }
  for (const [id, was] of Object.entries(after.books)) {
    const now = copyBook(world, Number(id));
    if (!was || !now || !isSame(was, now) || bookMark(was) === bookMark(now)) continue;
    const back = before.books[id] ?? null;
    out.push({ title: String(now.row.name), now: bookWords(now), back: back ? bookWords(back) : "It would be gone." });
  }
  for (const kind of FOLK) {
    for (const [id, was] of Object.entries(after[kind] ?? {})) {
      const now = copyFolk(world, kind, Number(id));
      // One that is deleted has nothing of the player's to lose: it can be put back from its page with all of it.
      if (!was || !now || now.born !== was.born || now.deleted || folkMark(was) === folkMark(now)) continue;
      const back = before[kind]?.[id] ?? null;
      // Already as taking it back would make it: put back by hand, say.
      if (back && folkMark(back) === folkMark(now)) continue;
      out.push({ title: now.part.name ?? "", now: folkWords(kind, now), back: back ? folkWords(kind, back) : "It would be deleted." });
    }
  }
  return out;
}

// ---- putting back ------------------------------------------------------------------------------

/** A thing that came back under another number, because its own had been given to something else. */
export interface Moved {
  books: Map<number, number>;
  entries: Map<number, number>;
}

/** Puts a copy in again under its own number, or under a new one where that is taken. */
function putIn(world: WorldDb, label: Label | "LoreTold" | "LoreSince", row: Row): number {
  const id = Number(row.id);
  if (!world.db.has(label, id)) {
    world.db.insert(label, row);
    return id;
  }
  const { id: _id, ...rest } = row;
  return world.db.create(label, rest);
}

/**
 * Takes a lot back. `leaveChanged` leaves alone what was changed by hand
 * since. What could not be taken back, or was left, is said.
 */
export function takeBack(world: WorldDb, before: Copies, after: Copies, leaveChanged: boolean): { left: string[]; moved: Moved } {
  const left: string[] = [];
  const moved: Moved = { books: new Map(), entries: new Map() };
  const lore = loreOf(world);
  const times = timesOf(world);
  world.db.transaction(() => {
    // Entries that were made go first, so that a book that was made is empty when its turn comes.
    for (const [key, was] of Object.entries(after.entries)) {
      const id = Number(key);
      if (before.entries[key] || !was) continue;
      const now = copyEntry(world, id);
      if (!now || !isSame(was, now)) continue;
      if (leaveChanged && entryMark(was) !== entryMark(now)) left.push(`${entryTitle(now)} was left as it is now.`);
      else lore.deleteEntry(id);
    }
    for (const [key, back] of Object.entries(before.books)) {
      const id = Number(key);
      const now = copyBook(world, id);
      const was = after.books[key] ?? null;
      if (!back) {
        if (!now || !isSame(was, now)) continue;
        const inIt = entriesOf(world, id).length;
        if (inIt > 0) left.push(`The book ${String(now.row.name)} was left, because it holds ${inIt === 1 ? "an entry" : `${inIt} entries`} that came later.`);
        else if (leaveChanged && bookMark(was) !== bookMark(now)) left.push(`The book ${String(now.row.name)} was left as it is now.`);
        else lore.deleteBook(id);
        continue;
      }
      let at = id;
      if (!now || !isSame(back, now)) {
        // It was deleted: if that was not by this lot, the player did it, and it stays deleted.
        if (was) {
          left.push(`The book ${String(back.row.name)} was deleted since, so it was left.`);
          continue;
        }
        at = putIn(world, "LoreBook", back.row);
        if (at !== id) moved.books.set(id, at);
      } else if (leaveChanged && bookMark(was) !== bookMark(now)) {
        left.push(`The book ${String(now.row.name)} was left as it is now.`);
        continue;
      } else if (bookMark(back) === bookMark(now)) continue;
      else world.db.set("LoreBook", id, pick(back.row, [...BOOK_PARTS, "updated_at"]));
      world.db.unlink("FOR_STORY", at, null);
      world.db.unlink("FOR_PERSON", at, null);
      for (const s of back.stories) world.db.link("FOR_STORY", at, s);
      for (const p of back.people) world.db.link("FOR_PERSON", at, p);
    }
    for (const [key, back] of Object.entries(before.entries)) {
      const id = Number(key);
      if (!back) continue;
      const now = copyEntry(world, id);
      const was = after.entries[key] ?? null;
      if (now && isSame(back, now)) {
        if (leaveChanged && entryMark(was) !== entryMark(now)) left.push(`${entryTitle(now)} was left as it is now.`);
        // Where it is now is where it stays: only what was written in it goes back.
        else world.db.set("LoreEntry", id, pick(back.row, ["title", "content", "enabled", "body", "updated_at"]));
        continue;
      }
      if (was) {
        left.push(`${entryTitle(back)} was deleted since, so it was left.`);
        continue;
      }
      const bookId = moved.books.get(Number(back.row.book_id)) ?? Number(back.row.book_id);
      if (!world.db.has("LoreBook", bookId)) {
        left.push(`${entryTitle(back)} could not come back: its book is no longer in the world.`);
        continue;
      }
      const at = putIn(world, "LoreEntry", { ...back.row, book_id: bookId });
      if (at !== id) moved.entries.set(id, at);
      for (const t of back.told) putIn(world, "LoreTold", { ...t, entry_id: at });
      for (const s of back.since) putIn(world, "LoreSince", { ...s, entry_id: at });
    }
    for (const kind of FOLK) for (const [key, was] of Object.entries(after[kind] ?? {})) backFolk(world, kind, Number(key), before[kind]?.[key] ?? null, was, leaveChanged, left);
    // A book that nobody has touched since was last changed when it was before.
    for (const [key, at] of Object.entries(before.times)) {
      if (times[key] !== undefined && times[key] === after.times[key] && times[key] !== at) world.db.set("LoreBook", Number(key), { updated_at: at });
    }
  });
  return { left, moved };
}

/**
 * One person or place as they were. Someone who was made is deleted the way
 * the People page deletes, and never wiped: a story may have met them by now.
 */
function backFolk(world: WorldDb, kind: FolkKind, id: number, back: FolkCopy | null, was: FolkCopy | null, leaveChanged: boolean, left: string[]): void {
  const now = copyFolk(world, kind, id);
  if (!now || !was || now.born !== was.born) return;
  const name = now.part.name ?? "";
  if (now.deleted && !was.deleted) {
    if (back) left.push(`${name} was deleted since, so that was left.`);
    return;
  }
  if (leaveChanged && folkMark(was) !== folkMark(now) && !(back && folkMark(back) === folkMark(now))) {
    left.push(`${name} was left as it is now.`);
    return;
  }
  if (!back) {
    const why = keptFromDeleting(world, kind, id);
    if (why) left.push(`${name} was left. ${why}`);
    else world.setDeleted(kind === "person" ? "people" : "places", id, true);
    return;
  }
  if (isDeletedFolk(world, kind, id)) bringBackFolk(world, kind, id);
  writeFolk(world, kind, id, back.part);
}
