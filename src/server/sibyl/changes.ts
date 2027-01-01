// What Sibyl suggests, checked, drawn as cards, and put into the world when
// the player keeps it.
//
// The list of things she may do is this file's list and nothing else: a
// change that is not on it, or that names something the world doesn't have,
// never becomes a card, and she says why instead. Everything kept goes in by
// the same functions the Lorebooks page uses, with the same limits.

import { blankFields, cleanFields, entryName, LORE_KNOWN, LORE_LIMITS, sameLink, type LoreBook, type LoreEntry, type LoreFields, type LoreKnown, type LoreLink } from "../../shared/lore.ts";
import type { SibylCard, SibylEdit, SibylKind, SibylRow, SibylState } from "../../shared/sibyl.ts";
import { withoutEnemies } from "../../shared/enemies.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { loreOf } from "../lore/loredb.ts";
import { bringBackFolk, byName, deleteFolk, findFolk, folkRows, folkStamp, isDeletedFolk, isDeletedName, keptFromDeleting, label, nameTrouble, nearName, partOf, readPart, sameName, wordsOf, writeFolk, type FolkKind, type FolkPart } from "./folk.ts";
import { drawSetting, pickSetting, putSetting, readSetting, type Home } from "./settings.ts";
import { bornOf } from "./takeback.ts";

/** The few things of an entry she may set. Everything else about it stays as it is. */
type EntryPart = Partial<Pick<LoreFields, "title" | "content" | "keys" | "always" | "enabled" | "known" | "knowerIds">>;
type BookPart = { name?: string; about?: string; enabled?: boolean; links?: LoreLink[] };

/** Something the world has, by its number and the moment it was made: a number can come round again. */
interface Target {
  id: number;
  born: string;
}

/** A card as it is written down. What it shows is worked out anew while it waits, so that it never shows an old "before". */
export interface StoredCard {
  id: string;
  kind: SibylKind;
  state: SibylState;
  note: string;
  book?: Target;
  /** The card of the new book it goes in. */
  bookCard?: string;
  entry?: Target;
  entryPart?: EntryPart;
  bookPart?: BookPart;
  /** The person or the place it is about. For a new one, once it was kept. */
  folk?: Target;
  folkPart?: FolkPart;
  /** The setting it changes, and to what. */
  setting?: { id: string; to: string };
  /** How it read when it was kept. */
  kept?: { title: string; book: string; rows: SibylRow[] };
}

const isState = (s: SibylState): boolean => s === "waiting" || s === "undone";
/** Whether a card is about a person or a place, and which. */
export const folkOf = (kind: SibylKind): FolkKind | null => (kind.endsWith("_person") ? "person" : kind.endsWith("_place") ? "place" : null);

/** Whether a card can still be kept. */
export const open = (c: StoredCard): boolean => isState(c.state);

const line = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---- reading a suggestion ---------------------------------------------------------------

/** Where a book is to be in use. A name that is nobody's and nothing's is said. */
function linksOf(world: WorldDb, raw: unknown, refuse: (why: string) => void): LoreLink[] {
  const out: LoreLink[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const words = line(item, 300);
    const [, kind, name] = /^(person|story)\s*:\s*(.+)$/i.exec(words) ?? [];
    let link: LoreLink | undefined;
    if (/^(the whole )?world$/i.test(words)) link = { kind: "world" };
    else if (kind && name) {
      const found = kind.toLowerCase() === "person" ? withoutEnemies(world.listPeople()).find((p) => same(p.name, name))?.id : world.listStories().find((s) => same(s.title, name))?.id;
      if (found === undefined) refuse(`There is ${kind.toLowerCase() === "person" ? "nobody" : "no story"} called ${name} here, so the book isn't set to ${kind.toLowerCase() === "person" ? "them" : "it"}.`);
      else link = { kind: kind.toLowerCase() as "person" | "story", id: found };
    } else if (words) refuse(`"${words}" is not a place a book can be put.`);
    if (link && !out.some((l) => sameLink(l, link))) out.push(link);
  }
  return out;
}

function entryPartOf(world: WorldDb, raw: Record<string, unknown>, refuse: (why: string) => void): EntryPart {
  const out: EntryPart = {};
  const text = raw.text ?? raw.content;
  if (typeof raw.title === "string") out.title = line(raw.title, LORE_LIMITS.title);
  if (typeof text === "string") out.content = text.trim().slice(0, LORE_LIMITS.content);
  if (Array.isArray(raw.keys)) out.keys = cleanFields({ keys: raw.keys }).keys;
  if (typeof raw.always === "boolean") out.always = raw.always;
  if (typeof raw.on === "boolean") out.enabled = raw.on;
  if (typeof raw.known === "string" && (LORE_KNOWN as readonly string[]).includes(raw.known)) out.known = raw.known as LoreKnown;
  if (Array.isArray(raw.knowers)) {
    const people = withoutEnemies(world.listPeople());
    out.knowerIds = [];
    for (const k of raw.knowers) {
      const name = line(k, 120);
      const id = people.find((p) => same(p.name, name))?.id;
      if (id === undefined) {
        if (name) refuse(`There is nobody called ${name} here, so they are not among those who know it.`);
      } else if (!out.knowerIds.includes(id)) out.knowerIds.push(id);
    }
  }
  return out;
}

/** Only what would really be different. */
function changedOnly(part: EntryPart, entry: LoreEntry): EntryPart {
  return Object.fromEntries(Object.entries(part).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(entry[k as keyof EntryPart]))) as EntryPart;
}

const wholeNumber = (v: unknown): number | null => {
  const n = typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * Her list of changes as cards, and what became no card with why. `earlier`
 * are the cards of this talk so far: an entry may go in a book she suggested
 * before, and a card may take the place of one that still waits.
 */
export function cardsFrom(world: WorldDb, raws: readonly Record<string, unknown>[], earlier: readonly StoredCard[], nextId: () => string, app: AppDb): { cards: StoredCard[]; refused: string[]; replaced: string[] } {
  const db = loreOf(world);
  const cards: StoredCard[] = [];
  const refused: string[] = [];
  const replaced: string[] = [];
  const refuse = (why: string): void => void (refused.includes(why) || refused.push(why));

  // Books first, so that an entry listed ahead of its book still finds it.
  const inOrder = [...raws.filter((r) => r.do === "make_book"), ...raws.filter((r) => r.do !== "make_book")];
  const waitingBook = (name: string): StoredCard | undefined =>
    cards.find((c) => c.kind === "make_book" && same(c.bookPart?.name ?? "", name)) ?? earlier.findLast((c) => c.kind === "make_book" && open(c) && !replaced.includes(c.id) && same(c.bookPart?.name ?? "", name));
  const bookBy = (v: unknown): LoreBook | undefined => {
    const id = wholeNumber(v);
    if (id !== null) return db.getBook(id);
    const name = line(v, LORE_LIMITS.name);
    return name ? db.listBooks().find((b) => same(b.name, name)) : undefined;
  };
  const waitingFolk = (kind: SibylKind, name: string): StoredCard | undefined =>
    [...cards, ...earlier].find((c) => c.kind === kind && open(c) && !replaced.includes(c.id) && sameName(c.folkPart?.name ?? "", name));
  const target = (label: "LoreBook" | "LoreEntry" | "Person" | "Place", id: number): Target => ({ id, born: bornOf(world, label, id) ?? "" });

  for (const raw of inOrder) {
    const old = typeof raw.instead_of === "string" ? earlier.find((c) => c.id === raw.instead_of && open(c)) : undefined;
    let card: StoredCard | undefined;
    const base = { state: "waiting" as const, note: "" };
    switch (raw.do) {
      case "make_book": {
        const name = line(raw.name, LORE_LIMITS.name);
        if (!name) refuse("A new lorebook had no name.");
        else if (waitingBook(name) && waitingBook(name) !== old) refuse(`The new book ${name} is already among the cards.`);
        else {
          const taken = db.listBooks().some((b) => same(b.name, name));
          card = {
            ...base,
            id: nextId(),
            kind: "make_book",
            bookPart: { name, about: typeof raw.note === "string" ? raw.note.trim().slice(0, LORE_LIMITS.about) : "", links: linksOf(world, raw.in_use ?? ["world"], refuse) },
            note: taken ? "This world already has a book of that name. The new one gets a number after its name." : "",
          };
        }
        break;
      }
      case "make_entry": {
        const part = entryPartOf(world, raw, refuse);
        const called = part.title || part.keys?.[0] || "A new entry";
        // A new book of this talk goes before one the world has: that is the one she means by its name.
        const fresh = wholeNumber(raw.book) === null ? waitingBook(line(raw.book, LORE_LIMITS.name)) : undefined;
        const book = fresh ? undefined : bookBy(raw.book);
        if (!part.content) refuse(`${called} had no text.`);
        else if (!fresh && !book) refuse(`${called} has no book to go in: there is none called ${line(String(raw.book ?? ""), 120) || "that"}.`);
        else {
          const twin = book && part.title && db.listEntries(book.id, { kept: false }).some((e) => same(e.title, part.title!));
          card = {
            ...base,
            id: nextId(),
            kind: "make_entry",
            ...(fresh ? { bookCard: fresh.id } : { book: target("LoreBook", book!.id) }),
            entryPart: { title: "", keys: [], always: false, known: "all", knowerIds: [], ...part },
            note: twin ? "This book already has an entry of that name. Keeping this adds a second one." : "",
          };
        }
        break;
      }
      case "change_entry":
      case "delete_entry": {
        const id = wholeNumber(raw.entry);
        const entry = id === null ? undefined : db.getEntry(id);
        if (!entry) {
          refuse(`There is no entry ${line(String(raw.entry ?? ""), 60)} in this world's lorebooks.`);
          break;
        }
        if (raw.do === "delete_entry") card = { ...base, id: nextId(), kind: "delete_entry", entry: target("LoreEntry", entry.id) };
        else {
          const part = changedOnly(entryPartOf(world, raw, refuse), entry);
          if (part.content === "") refuse(`${entryName(entry)} would be left empty. Deleting it is a card of its own.`);
          else if (Object.keys(part).length === 0) refuse(`${entryName(entry)} is already as suggested.`);
          else card = { ...base, id: nextId(), kind: "change_entry", entry: target("LoreEntry", entry.id), entryPart: part };
        }
        break;
      }
      case "change_book":
      case "delete_book": {
        const book = bookBy(raw.book);
        if (!book) {
          refuse(`There is no lorebook ${line(String(raw.book ?? ""), 120)} in this world.`);
          break;
        }
        if (raw.do === "delete_book") card = { ...base, id: nextId(), kind: "delete_book", book: target("LoreBook", book.id) };
        else {
          const part: BookPart = {};
          const name = line(raw.name, LORE_LIMITS.name);
          if (name && name !== book.name) part.name = name;
          if (typeof raw.on === "boolean" && raw.on !== book.enabled) part.enabled = raw.on;
          if (Array.isArray(raw.in_use)) {
            const links = linksOf(world, raw.in_use, refuse);
            if (links.length !== book.links.length || links.some((l) => !book.links.some((b) => sameLink(b, l)))) part.links = links;
          }
          if (Object.keys(part).length === 0) refuse(`${book.name} is already as suggested.`);
          else card = { ...base, id: nextId(), kind: "change_book", book: target("LoreBook", book.id), bookPart: part };
        }
        break;
      }
      case "make_person":
      case "make_place": {
        const kind = folkOf(raw.do)!;
        const part = readPart(kind, raw);
        const name = part.name ?? "";
        const twin = name ? byName(world, kind, name) : undefined;
        const waits = name ? waitingFolk(raw.do, name) : undefined;
        if (nameTrouble(kind, name)) refuse(nameTrouble(kind, name));
        else if (twin) refuse(`${twin.name} is already in this world, so no second one was suggested.`);
        else if (waits && waits !== old) refuse(`${name} is already among the cards.`);
        else {
          const near = nearName(world, kind, name);
          card = {
            ...base,
            id: nextId(),
            kind: raw.do,
            folkPart: part,
            note: near ? `This world already has ${near}. If that is the same ${kind}, pass this over.` : isDeletedName(world, kind, name) ? `You deleted ${name} before. That one can be put back from the ${kind === "person" ? "People" : "Places"} page.` : "",
          };
        }
        break;
      }
      case "change_person":
      case "change_place":
      case "delete_person":
      case "delete_place": {
        const kind = folkOf(raw.do)!;
        const called = line(raw[kind], 120);
        const found = byName(world, kind, called);
        if (!found) {
          refuse(kind === "person" ? `There is nobody called ${called || "that"} in this world.` : `There is no place called ${called || "that"} in this world.`);
          break;
        }
        if (raw.do.startsWith("delete")) {
          const why = keptFromDeleting(world, kind, found.id);
          if (why) refuse(why);
          else card = { ...base, id: nextId(), kind: raw.do, folk: target(label(kind), found.id) };
          break;
        }
        const now = partOf(kind, found);
        const part = Object.fromEntries(Object.entries(readPart(kind, raw)).filter(([k, v]) => v !== now[k]));
        const other = part.name ? byName(world, kind, part.name) : undefined;
        if (part.name !== undefined && nameTrouble(kind, part.name)) refuse(nameTrouble(kind, part.name));
        else if (other && other.id !== found.id) refuse(`${found.name} can't be called ${other.name}: this world has one of that name.`);
        else if (Object.keys(part).length === 0) refuse(`${found.name} is already as suggested.`);
        else card = { ...base, id: nextId(), kind: raw.do, folk: target(label(kind), found.id), folkPart: part };
        break;
      }
      case "change_setting": {
        const read = readSetting({ app, world }, raw);
        if ("why" in read) refuse(read.why);
        else if (cards.some((c) => c.setting?.id === read.id)) refuse("She suggested the same setting twice. Only the first is here.");
        else {
          card = { ...base, id: nextId(), kind: "change_setting", setting: read };
          // Two that wait for one setting would only undo each other: the newer one stands.
          for (const c of earlier) if (c.setting?.id === read.id && c.state === "waiting" && c !== old) replaced.push(c.id);
        }
        break;
      }
      default:
        refuse(`Sibyl tried something she can't do here${line(raw.do, 60) ? ` ("${line(raw.do, 60)}")` : ""}.`);
    }
    if (!card) continue;
    cards.push(card);
    if (old) {
      replaced.push(old.id);
      // What was to go in a new book that is written anew goes in the new one.
      if (old.kind === "make_book" && card.kind === "make_book") for (const c of [...earlier, ...cards]) if (c.bookCard === old.id) c.bookCard = card.id;
    }
  }
  return { cards, refused, replaced };
}

// ---- drawing a card -----------------------------------------------------------------------

const KNOWN: Record<LoreKnown, string> = { all: "Anyone might", some: "Only", none: "Nobody in the story: it is for the narrator alone" };

interface Now {
  app: AppDb;
  names: Map<number, string>;
  titles: Map<number, string>;
}

export function namesNow(world: WorldDb, app: AppDb): Now {
  return { app, names: new Map(world.listPeople().map((p) => [p.id, p.name])), titles: new Map(world.listStories().map((s) => [s.id, s.title])) };
}

const knownWords = (known: LoreKnown, ids: readonly number[], now: Now): string => (known === "some" ? ids.map((id) => now.names.get(id)).filter(Boolean).join(", ") || "Nobody named yet" : KNOWN[known]);
const usedWords = (links: readonly LoreLink[], now: Now): string =>
  links
    .map((l) => (l.kind === "world" ? "the whole world" : l.kind === "person" ? now.names.get(l.id) : now.titles.has(l.id) ? `the story ${now.titles.get(l.id)}` : undefined))
    .filter(Boolean)
    .join(", ") || "nothing yet: it is on the shelf";
const yes = (b: boolean): string => (b ? "Yes" : "No");
const onOff = (b: boolean): string => (b ? "On" : "Off");

function entryRows(part: EntryPart, was: LoreFields | null, now: Now): SibylRow[] {
  const rows: SibylRow[] = [];
  const add = (label: string, before: string | null, after: string): void => void rows.push({ label, was: before, now: after });
  if (part.title !== undefined && was) add("Title", was.title || "None", part.title || "None");
  if (part.content !== undefined) add("What the narrator is told", was ? was.content : null, part.content);
  if (part.keys !== undefined) add("Keywords", was ? was.keys.join(", ") || "None" : null, part.keys.join(", ") || "None");
  if (part.always !== undefined && (was || part.always)) add("Told with every reply", was ? yes(was.always) : null, yes(part.always));
  if (part.enabled !== undefined && was) add("Switched on", onOff(was.enabled), onOff(part.enabled));
  if (part.known !== undefined || part.knowerIds !== undefined) {
    const after = knownWords(part.known ?? was?.known ?? "all", part.knowerIds ?? was?.knowerIds ?? [], now);
    add("Who knows it", was ? knownWords(was.known, was.knowerIds, now) : null, after);
  }
  return rows;
}

const GONE = "What this was about is no longer in the world.";

/** The world's own copy of what a card is about, if it is still the same one. */
function foundBook(world: WorldDb, t: Target | undefined): LoreBook | undefined {
  return t && bornOf(world, "LoreBook", t.id) === t.born ? loreOf(world).getBook(t.id) : undefined;
}
function foundEntry(world: WorldDb, t: Target | undefined): LoreEntry | undefined {
  return t && bornOf(world, "LoreEntry", t.id) === t.born ? loreOf(world).getEntry(t.id) : undefined;
}

const bookStamp = (b: LoreBook): string => JSON.stringify([b.name, b.enabled, b.links]);
const stampOf = (card: StoredCard, book: LoreBook | undefined, entry: LoreEntry | undefined): string => (entry ? entry.updatedAt : card.kind === "change_book" && book ? bookStamp(book) : card.kind === "delete_book" && book ? `${book.updatedAt} ${book.entryCount}` : "");

/** A card as the screen draws it, with the world as it is now while it waits, and as it was kept after. */
export function viewCard(world: WorldDb, card: StoredCard, all: readonly StoredCard[], now: Now): SibylCard {
  const folk = folkOf(card.kind);
  if (folk) return viewFolk(world, card, folk);
  if (card.setting) return viewSetting({ app: now.app, world }, card, card.setting);
  const db = loreOf(world);
  const entry = foundEntry(world, card.entry);
  const bookCard = card.bookCard ? all.find((c) => c.id === card.bookCard) : undefined;
  const book = foundBook(world, card.book ?? bookCard?.book) ?? (entry ? db.getBook(entry.bookId) : undefined);
  const out: SibylCard = { id: card.id, kind: card.kind, state: card.state, title: "", book: "", rows: [], note: card.note, stuck: "", needs: null, stamp: "", edit: null, at: null };
  if (!open(card) && card.kept) {
    Object.assign(out, card.kept);
    if (card.state === "kept" && !card.kind.startsWith("delete") && (entry || book)) out.at = entry ? { bookId: entry.bookId, entryId: entry.id } : card.kind === "make_entry" ? null : { bookId: book!.id, entryId: null };
    return out;
  }
  out.stamp = stampOf(card, book, entry);
  switch (card.kind) {
    case "make_book":
      out.title = card.bookPart?.name ?? "";
      out.rows = [{ label: "In use for", was: null, now: usedWords(card.bookPart?.links ?? [], now) }, ...(card.bookPart?.about ? [{ label: "A note for yourself", was: null, now: card.bookPart.about }] : [])];
      out.edit = { name: out.title };
      break;
    case "change_book":
      out.title = book?.name ?? "A lorebook";
      if (book) {
        const p = card.bookPart ?? {};
        if (p.name !== undefined) out.rows.push({ label: "Name", was: book.name, now: p.name });
        if (p.enabled !== undefined) out.rows.push({ label: "Switched on", was: onOff(book.enabled), now: onOff(p.enabled) });
        if (p.links !== undefined) out.rows.push({ label: "In use for", was: usedWords(book.links, now), now: usedWords(p.links, now) });
        if (p.name !== undefined) out.edit = { name: p.name };
      } else out.stuck = GONE;
      break;
    case "delete_book":
      out.title = book?.name ?? "A lorebook";
      if (book) {
        const entries = db.listEntries(book.id, { kept: false });
        out.rows = [{ label: entries.length === 1 ? "The entry that goes with it" : `The ${entries.length} entries that go with it`, was: null, now: entries.map((e) => entryName(e)).join("\n") || "None: it is empty" }];
      } else out.stuck = GONE;
      break;
    case "make_entry": {
      const part = card.entryPart ?? {};
      out.title = entryName({ ...blankFields(), ...part });
      out.book = book?.name ?? bookCard?.bookPart?.name ?? "";
      out.rows = entryRows(part, null, now);
      out.edit = editOf(part);
      if (!book) {
        if (bookCard && open(bookCard)) out.needs = bookCard.id;
        else out.stuck = bookCard?.state === "passed" ? `Its book, ${bookCard.bookPart?.name ?? ""}, was passed over.` : "The book it was to go in is no longer in the world.";
      }
      break;
    }
    case "change_entry":
      out.title = entry ? entryName(entry) : "An entry";
      out.book = book?.name ?? "";
      if (entry) {
        out.rows = entryRows(card.entryPart ?? {}, entry, now);
        out.edit = editOf(card.entryPart ?? {});
      } else out.stuck = GONE;
      break;
    case "delete_entry":
      out.title = entry ? entryName(entry) : "An entry";
      out.book = book?.name ?? "";
      if (entry) out.rows = [{ label: "What goes", was: null, now: entry.content || "It is empty." }, { label: "Keywords", was: null, now: entry.keys.join(", ") || "None" }];
      else out.stuck = GONE;
      break;
  }
  return out;
}

/** The same for a setting. */
function viewSetting(home: Home, card: StoredCard, change: { id: string; to: string }): SibylCard {
  const { part, edit, ...drawn } = drawSetting(home, change);
  const out: SibylCard = { id: card.id, kind: card.kind, state: card.state, book: "", needs: null, edit: null, at: null, ...drawn };
  if (!open(card) && card.kept) {
    Object.assign(out, card.kept, { note: "", stuck: "", stamp: "" });
    if (card.state === "kept" && part && part !== "beside a story") out.at = part === "world" ? { page: "about" } : { part };
    return out;
  }
  if (edit) out.edit = { setting: edit };
  return out;
}

/** The same for a person or a place. */
function viewFolk(world: WorldDb, card: StoredCard, kind: FolkKind): SibylCard {
  const out: SibylCard = { id: card.id, kind: card.kind, state: card.state, title: "", book: "", rows: [], note: card.note, stuck: "", needs: null, stamp: "", edit: null, at: null };
  const found = card.folk && bornOf(world, label(kind), card.folk.id) === card.folk.born ? findFolk(world, kind, card.folk.id) : undefined;
  if (!open(card) && card.kept) {
    Object.assign(out, card.kept);
    if (card.state === "kept" && found) out.at = { page: kind === "person" ? "people" : "places" };
    return out;
  }
  const part = card.folkPart ?? {};
  if (card.kind.startsWith("make")) {
    out.title = part.name ?? "";
    out.rows = folkRows(kind, part, null);
    out.edit = { words: wordsOf(kind, part) };
    if (byName(world, kind, out.title)) out.stuck = `This world has ${kind === "person" ? "someone" : "a place"} called ${out.title} now.`;
    return out;
  }
  out.title = found?.name ?? (kind === "person" ? "Someone" : "A place");
  if (!found) {
    out.stuck = GONE;
    return out;
  }
  out.stamp = folkStamp(kind, found);
  if (card.kind.startsWith("change")) {
    out.rows = folkRows(kind, part, found);
    out.edit = { words: wordsOf(kind, part) };
    const other = part.name ? byName(world, kind, part.name) : undefined;
    if (other && other.id !== found.id) out.stuck = `This world has one called ${other.name} now.`;
  } else {
    out.rows = folkRows(kind, partOf(kind, found), null);
    out.stuck = keptFromDeleting(world, kind, found.id);
  }
  return out;
}

function editOf(p: EntryPart): SibylEdit {
  return {
    ...(p.title !== undefined ? { title: p.title } : {}),
    ...(p.content !== undefined ? { text: p.content } : {}),
    ...(p.keys !== undefined ? { keys: p.keys } : {}),
    ...(p.always !== undefined ? { always: p.always } : {}),
    ...(p.known !== undefined || p.knowerIds !== undefined ? { ...(p.known !== undefined ? { known: p.known } : {}), knowerIds: p.knowerIds ?? [] } : {}),
  };
}

/** The player's own hand in a card that still waits. Only what the card was about can be changed in it. */
export function editCard(home: Home, card: StoredCard, raw: unknown): void {
  if (!open(card)) throw new UserError("That card is no longer waiting.", 409);
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (card.bookPart && typeof r.name === "string") {
    const name = line(r.name, LORE_LIMITS.name);
    if (!name) throw new UserError("A lorebook needs a name.");
    card.bookPart = { ...card.bookPart, name };
  }
  if (card.setting && typeof r.setting === "object" && r.setting !== null) {
    const to = pickSetting(home, card.setting.id, (r.setting as { value?: unknown }).value);
    if (to === null) throw new UserError("That is not something this setting can be.");
    card.setting = { ...card.setting, to };
  }
  const folk = folkOf(card.kind);
  if (folk && card.folkPart && Array.isArray(r.words)) {
    const part = card.folkPart;
    const typed = Object.fromEntries(r.words.filter((w): w is { key: string; value: string } => typeof w === "object" && w !== null && typeof w.key === "string" && typeof w.value === "string").map((w) => [w.key, w.value]));
    const clean = readPart(folk, typed);
    if (clean.name !== undefined && part.name !== undefined && nameTrouble(folk, clean.name)) throw new UserError(nameTrouble(folk, clean.name));
    card.folkPart = { ...part, ...Object.fromEntries(Object.entries(clean).filter(([k]) => part[k] !== undefined && k !== "role")) };
  }
  if (card.entryPart) {
    const part = card.entryPart;
    const clean = cleanFields({ title: r.title, content: r.text, keys: r.keys, always: r.always, known: r.known, knowerIds: r.knowerIds }, { ...blankFields(), ...part });
    if (part.content !== undefined && !clean.content.trim()) throw new UserError("An entry needs some text.");
    const next: EntryPart = { ...part };
    if (part.title !== undefined) next.title = clean.title;
    if (part.content !== undefined) next.content = clean.content;
    if (part.keys !== undefined) next.keys = clean.keys;
    if (part.always !== undefined) next.always = clean.always;
    if (part.known !== undefined) next.known = clean.known;
    if (part.knowerIds !== undefined || part.known !== undefined) next.knowerIds = clean.knowerIds;
    card.entryPart = next;
  }
}

// ---- keeping ----------------------------------------------------------------------------------

export const isDelete = (c: StoredCard): boolean => c.kind.startsWith("delete");

/**
 * What the player picked, in the order it has to go in: a new book before its
 * entries, and the new book an entry waits for even when only the entry was
 * picked. Refused whole when something in it can't be kept.
 */
export function inKeepingOrder(picked: readonly StoredCard[], all: readonly StoredCard[]): StoredCard[] {
  if (picked.length > 1 && picked.some(isDelete)) throw new UserError("Something that deletes is kept by itself, not with the rest.");
  const out: StoredCard[] = [];
  const add = (c: StoredCard): void => {
    if (out.includes(c)) return;
    const book = c.bookCard ? all.find((x) => x.id === c.bookCard) : undefined;
    if (book && open(book)) add(book);
    out.push(c);
  };
  for (const c of picked) add(c);
  // Settings last: most are kept outside the world, so nothing that fails may come after them.
  return [...out.filter((c) => !c.setting), ...out.filter((c) => c.setting)];
}

/** Puts one card into the world. `seen` is how the thing stood on the screen the player pressed Keep on. */
export function keepCard(world: WorldDb, card: StoredCard, all: readonly StoredCard[], seen: string | undefined, now: Now): void {
  const db = loreOf(world);
  const view = viewCard(world, card, all, now);
  if (!open(card)) throw new UserError(`${view.title} is no longer waiting.`, 409);
  if (view.stuck) throw new UserError(`${view.title} can't be kept. ${view.stuck}`, 409);
  if (seen !== undefined && seen !== view.stamp) throw new UserError(`${view.title} was changed since this card was drawn. Nothing was kept. The card shows it as it is now: look again, then keep it.`, 409);
  const kept = { title: view.title, book: view.book, rows: view.rows };
  switch (card.kind) {
    case "make_book": {
      const book = db.createBook({ name: card.bookPart?.name ?? "", about: card.bookPart?.about ?? "", links: card.bookPart?.links ?? [] });
      card.book = { id: book.id, born: bornOf(world, "LoreBook", book.id) ?? "" };
      kept.title = book.name;
      break;
    }
    case "change_book": {
      const { links, ...rest } = card.bookPart ?? {};
      if (Object.keys(rest).length > 0) db.updateBook(card.book!.id, rest);
      if (links) db.setLinks(card.book!.id, links);
      break;
    }
    case "make_entry": {
      const bookId = card.book?.id ?? all.find((c) => c.id === card.bookCard)?.book?.id;
      if (bookId === undefined) throw new UserError(`${view.title} has no book to go in.`, 409);
      const entry = db.createEntry(bookId, card.entryPart ?? {});
      card.entry = { id: entry.id, born: bornOf(world, "LoreEntry", entry.id) ?? "" };
      break;
    }
    case "change_entry":
      db.updateEntry(card.entry!.id, card.entryPart ?? {});
      break;
    case "delete_entry":
      db.deleteEntry(card.entry!.id);
      break;
    case "delete_book":
      db.deleteBook(card.book!.id);
      break;
    case "make_person":
    case "make_place": {
      const kind = folkOf(card.kind)!;
      // Kept once more after it was taken back: the same one comes off the deleted list, rather than a second one being made.
      const before = card.folk && bornOf(world, label(kind), card.folk.id) === card.folk.born && isDeletedFolk(world, kind, card.folk.id) ? card.folk.id : null;
      if (before !== null) bringBackFolk(world, kind, before);
      const id = writeFolk(world, kind, before, card.folkPart ?? {});
      card.folk = { id, born: bornOf(world, label(kind), id) ?? "" };
      break;
    }
    case "change_person":
    case "change_place":
      writeFolk(world, folkOf(card.kind)!, card.folk!.id, card.folkPart ?? {});
      break;
    case "change_setting":
      if (!putSetting({ app: now.app, world }, card.setting!.id, card.setting!.to)) throw new UserError(`${view.title} can't be set to that any more.`, 409);
      break;
    case "delete_person":
    case "delete_place":
      deleteFolk(world, folkOf(card.kind)!, card.folk!.id);
      break;
  }
  card.state = "kept";
  card.kept = kept;
}

// ---- telling her of them ------------------------------------------------------------------------

/** A card as she is told of it: in full while it waits, by name once it is settled. */
export function tellCard(card: SibylCard): string {
  const what: Record<SibylKind, string> = { make_book: "new book", change_book: "change to the book", delete_book: "deleting the book", make_entry: "new entry", change_entry: "change to the entry", delete_entry: "deleting the entry", make_person: "new person", change_person: "change to the person", delete_person: "deleting the person", make_place: "new place", change_place: "change to the place", delete_place: "deleting the place", change_setting: "change to the setting" };
  const state: Record<SibylState, string> = { waiting: "waiting, not in the world", kept: "kept, it is in the world now", undone: "kept and then taken back, not in the world", passed: "they passed it over", replaced: "written anew later" };
  const head = `[card ${card.id}: ${what[card.kind]} ${card.title}${card.book ? ` in ${card.book}` : ""}; ${state[card.state]}]`;
  return card.state === "waiting" && !card.kind.startsWith("delete") ? `${head}\n${card.rows.map((r) => `${r.label}: ${r.now}`).join("\n")}` : head;
}
