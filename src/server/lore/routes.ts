// The addresses the Lorebooks page talks to.
//
// Kept apart from app.ts, which only mounts them, so that this piece can be
// read by itself.

import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { LoreBookView, LoreLink, LoreView } from "../../shared/lore.ts";
import { LORE_LIMITS } from "../../shared/lore.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import type { Lore } from "./lore.ts";
import { loreOf } from "./loredb.ts";
import { readLoreFile } from "./sillytavern.ts";

export interface LoreRouteDeps {
  /** The world an address names, or a refusal in plain words. */
  world: (c: Context) => WorldDb;
  /** A number out of an address. */
  id: (c: Context, name: string) => number;
  /** Another world of this app, to copy a book into. */
  otherWorld: (id: string) => WorldDb | undefined;
  lore: Lore;
}

type Body = Record<string, unknown>;

async function body(c: Context): Promise<Body> {
  try {
    const b: unknown = await c.req.json();
    if (b && typeof b === "object" && !Array.isArray(b)) return b as Body;
  } catch {
    // fall through
  }
  throw new UserError("The request was not understood.");
}

function linksFrom(raw: unknown, world: WorldDb): LoreLink[] {
  if (!Array.isArray(raw)) return [];
  const open = new Set(world.listStories().map((s) => s.id));
  const out: LoreLink[] = [];
  for (const l of raw.slice(0, 200)) {
    if (!l || typeof l !== "object") continue;
    const { kind, id } = l as { kind?: unknown; id?: unknown };
    if (kind === "world") out.push({ kind: "world" });
    // A story that nobody may read yet is not a place a book can be put.
    else if (kind === "story" && typeof id === "number" && open.has(id)) out.push({ kind: "story", id });
    else if (kind === "person" && typeof id === "number" && Number.isInteger(id)) out.push({ kind: "person", id });
  }
  return out;
}

export function loreRoutes(hono: Hono, deps: LoreRouteDeps): void {
  const { world, id, lore } = deps;
  const at = "/api/worlds/:world/lore";

  const bookView = (w: WorldDb, bookId: number): LoreBookView => {
    const db = loreOf(w);
    return { book: db.requireBook(bookId), entries: db.listEntries(bookId), report: db.reportOf(bookId) };
  };
  const both = (w: WorldDb, bookId: number): { view: LoreView; book: LoreBookView } => ({ view: lore.view(w), book: bookView(w, bookId) });
  /** After any change: entries that are new or reworded get their fingerprints in the background. */
  const changed = (w: WorldDb): void => {
    lore.warm(w);
  };

  hono.get(at, (c) => c.json(lore.view(world(c))));

  hono.put(`${at}/settings`, async (c) => {
    const w = world(c);
    loreOf(w).setSettings(await body(c));
    changed(w);
    return c.json(lore.view(w));
  });

  hono.post(`${at}/try`, async (c) => {
    const w = world(c);
    const b = await body(c);
    const text = typeof b.text === "string" ? b.text.slice(0, 8000) : "";
    const storyId = typeof b.storyId === "number" && Number.isInteger(b.storyId) ? b.storyId : null;
    return c.json(await lore.tryOut(w, { text, storyId }));
  });

  // ---- books ------------------------------------------------------------------------

  hono.post(`${at}/books`, async (c) => {
    const w = world(c);
    const b = await body(c);
    const name = typeof b.name === "string" ? b.name.trim() : "";
    if (!name) throw new UserError("A lorebook needs a name.");
    const book = loreOf(w).createBook({ name, about: typeof b.about === "string" ? b.about : "", links: linksFrom(b.links, w) });
    return c.json(both(w, book.id));
  });

  /** A SillyTavern lorebook, or a character card that carries one, as the file itself. */
  // The file is stopped while it is still arriving if it is too large, whatever it said of its own size.
  const fileTooBig = bodyLimit({
    maxSize: LORE_LIMITS.fileBytes,
    onError: (c) => c.json({ error: "That file is too large to be a lorebook or a character card." }, 413),
  });
  hono.post(`${at}/import`, fileTooBig, async (c) => {
    const w = world(c);
    const declared = Number(c.req.header("content-length") ?? "0");
    if (declared > LORE_LIMITS.fileBytes) throw new UserError("That file is too large to be a lorebook or a character card.", 413);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    // What the request said of its own size is not taken on trust: what arrived is counted too.
    if (bytes.byteLength > LORE_LIMITS.fileBytes) throw new UserError("That file is too large to be a lorebook or a character card.", 413);
    const fileName = (c.req.query("name") ?? "").slice(0, 200) || "lorebook.json";
    const read = readLoreFile(bytes, fileName);
    // A card that was just brought in as a person names that person, whatever they were called on saving.
    const person = Number(c.req.query("person") ?? "");
    // "new" is a story that is being set up and has no number yet.
    const story = c.req.query("story");
    const forStory = story === undefined ? undefined : story === "new" ? story : Number(story);
    if (typeof forStory === "number" && !w.listStories().some((s) => s.id === forStory)) throw new UserError("That story doesn't exist in this world.", 404);
    const { book } = loreOf(w).importBook(read, fileName, Number.isInteger(person) && person > 0 ? person : undefined, forStory);
    changed(w);
    return c.json(both(w, book.id));
  });

  /** The books set to one story: exactly the ones named. */
  hono.put(`${at}/stories/:story`, async (c) => {
    const w = world(c);
    const storyId = id(c, "story");
    // One nobody may read yet is refused first, whatever was sent.
    if (!w.listStories().some((s) => s.id === storyId)) throw new UserError("That story doesn't exist in this world.", 404);
    const ids = (await body(c)).bookIds;
    if (!Array.isArray(ids)) throw new UserError("The request was not understood.");
    loreOf(w).setForStory(storyId, ids.filter((x): x is number => typeof x === "number" && Number.isInteger(x)));
    changed(w);
    return c.json(lore.view(w));
  });

  hono.get(`${at}/books/:book`, (c) => c.json(bookView(world(c), id(c, "book"))));

  hono.patch(`${at}/books/:book`, async (c) => {
    const w = world(c);
    const bookId = id(c, "book");
    const b = await body(c);
    const db = loreOf(w);
    const change: { name?: string; about?: string; enabled?: boolean } = {};
    if (typeof b.name === "string") change.name = b.name;
    if (typeof b.about === "string") change.about = b.about;
    if (typeof b.enabled === "boolean") change.enabled = b.enabled;
    db.updateBook(bookId, change);
    if ("links" in b) db.setLinks(bookId, linksFrom(b.links, w));
    changed(w);
    return c.json(both(w, bookId));
  });

  hono.delete(`${at}/books/:book`, (c) => {
    const w = world(c);
    loreOf(w).deleteBook(id(c, "book"));
    changed(w);
    return c.json(lore.view(w));
  });

  hono.get(`${at}/books/:book/export`, (c) => {
    const { fileName, data } = loreOf(world(c)).exportBook(id(c, "book"));
    return c.body(JSON.stringify(data, null, 4), 200, {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${fileName}"`,
    });
  });

  /** Copy a book into another world. It arrives there on the shelf, in use for nothing yet. */
  hono.post(`${at}/books/:book/copy`, async (c) => {
    const w = world(c);
    const b = await body(c);
    const other = typeof b.worldId === "string" ? deps.otherWorld(b.worldId) : undefined;
    if (!other) throw new UserError("That world doesn't exist.", 404);
    const copy = loreOf(w).copyTo(id(c, "book"), loreOf(other));
    changed(other);
    return c.json({ worldId: other.id, worldName: other.getMeta("name") || other.id, bookId: copy.id, name: copy.name });
  });

  hono.post(`${at}/books/:book/all`, async (c) => {
    const w = world(c);
    const bookId = id(c, "book");
    loreOf(w).setAll(bookId, (await body(c)).enabled === true);
    changed(w);
    return c.json(both(w, bookId));
  });

  hono.post(`${at}/books/:book/order`, async (c) => {
    const w = world(c);
    const bookId = id(c, "book");
    const ids = (await body(c)).ids;
    loreOf(w).reorder(bookId, Array.isArray(ids) ? ids.filter((x): x is number => typeof x === "number" && Number.isInteger(x)).slice(0, LORE_LIMITS.entries) : []);
    return c.json(bookView(w, bookId));
  });

  // ---- entries ----------------------------------------------------------------------

  hono.post(`${at}/books/:book/entries`, async (c) => {
    const w = world(c);
    const bookId = id(c, "book");
    const entry = loreOf(w).createEntry(bookId, await body(c));
    changed(w);
    return c.json({ ...both(w, bookId), entry });
  });

  hono.patch(`${at}/entries/:entry`, async (c) => {
    const w = world(c);
    const entry = loreOf(w).updateEntry(id(c, "entry"), await body(c));
    changed(w);
    return c.json({ entry, book: loreOf(w).requireBook(entry.bookId) });
  });

  hono.delete(`${at}/entries/:entry`, (c) => {
    const w = world(c);
    const db = loreOf(w);
    const entry = db.requireEntry(id(c, "entry"));
    db.deleteEntry(entry.id);
    changed(w);
    return c.json(both(w, entry.bookId));
  });

  hono.post(`${at}/entries/:entry/copy`, async (c) => {
    const w = world(c);
    const entry = loreOf(w).copyEntry(id(c, "entry"));
    changed(w);
    return c.json({ ...both(w, entry.bookId), entry });
  });

  hono.post(`${at}/entries/:entry/move`, async (c) => {
    const w = world(c);
    const b = await body(c);
    const db = loreOf(w);
    const from = db.requireEntry(id(c, "entry"));
    if (typeof b.bookId !== "number" || !Number.isInteger(b.bookId)) throw new UserError("Choose the book to move it to.");
    db.moveEntry(from.id, b.bookId);
    changed(w);
    return c.json(both(w, from.bookId));
  });

  // What memory says of an entry, and the lines under it that say what a story has changed since.
  hono.get(`${at}/entries/:entry/touches`, (c) => {
    const w = world(c);
    const entryId = id(c, "entry");
    return c.json({ touches: lore.touches(w, entryId), since: loreOf(w).sinceOf(entryId) });
  });

  hono.post(`${at}/entries/:entry/since`, async (c) => {
    const w = world(c);
    const db = loreOf(w);
    const entryId = id(c, "entry");
    db.addSince(entryId, await body(c));
    return c.json({ since: db.sinceOf(entryId) });
  });

  hono.delete(`${at}/since/:since`, (c) => {
    const db = loreOf(world(c));
    const entryId = db.deleteSince(id(c, "since"));
    return c.json({ since: db.sinceOf(entryId) });
  });
}
