// Sibyl: what she is told, how her answer is read, and that nothing reaches a
// world before it is kept, or stays in it once it is taken back.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import { createApp } from "../../src/server/app.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { loreOf } from "../../src/server/lore/loredb.ts";
import { inWorld } from "../../src/server/atworld.ts";
import { lookUp, readSibyl, SIBYL_RULES_LABEL } from "../../src/server/sibyl/asking.ts";
import { THEMES } from "../../src/shared/theme-list.ts";
import { getSetting, PARTS, putSetting, SETTING_IDS, drawSetting } from "../../src/server/sibyl/settings.ts";
import { SETTINGS_GROUPS } from "../../src/web/screens/settingsOrder.ts";
import type { LoreFields } from "../../src/shared/lore.ts";
import type { SibylCard, SibylUndone, SibylView } from "../../src/shared/sibyl.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: Hono;

beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());

async function call<T = SibylView>(path: string, body?: unknown, method = "POST"): Promise<{ status: number; json: T & { error?: string } }> {
  const res = await api.request(`http://localhost/api/worlds/${t.world.id}/sibyl${path}`, {
    method: body === undefined && method === "POST" && path === "" ? "GET" : method,
    headers: { host: "localhost:42070", "content-type": "application/json" },
    ...(method === "GET" || path === "" ? {} : { body: JSON.stringify(body ?? {}) }),
  });
  return { status: res.status, json: (await res.json()) as T & { error?: string } };
}

/** Has her answer with this, and gives back her cards. */
async function suggests(changes: Record<string, unknown>[], say = "Here."): Promise<SibylCard[]> {
  const sent = await call("/ask", { text: JSON.stringify({ say, changes }) });
  expect(sent.status).toBe(200);
  await t.play.sibyl.settled(t.world);
  return last().cards;
}
const view = (): SibylView => t.play.sibyl.view(t.world);
const last = (): SibylView["turns"][number] => view().turns.at(-1)!;
const keep = (...cards: SibylCard[]) => call("/keep", { cards: cards.map((c) => ({ id: c.id, stamp: c.stamp })) });
const undo = (lot: number, changed = "ask") => call<SibylUndone>("/undo", { lot, changed });
const lot = (): number => view().turns.flatMap((x) => x.lots).at(-1)!.id;

/** Every book, entry and line that hangs on them, as the world's file has them. */
function everything(): string {
  const db = t.world.db;
  const books = db.things<Record<string, unknown>>("LoreBook").map(({ updated_at: _u, next_uid: _n, ...b }) => b);
  const entries = db.things("LoreEntry");
  return JSON.stringify([books, entries, db.things("LoreTold"), db.things("LoreSince"), loreOf(t.world).listBooks().map((b) => [b.id, b.links])], null, 1);
}

function book(name: string, entries: Partial<LoreFields>[]): { id: number; entries: number[] } {
  const lore = loreOf(t.world);
  const b = lore.createBook({ name, links: [{ kind: "world" }, { kind: "person", id: personId(t.world, "Sarah") }] });
  return { id: b.id, entries: entries.map((e) => lore.createEntry(b.id, e).id) };
}

describe("reading her answer", () => {
  it("takes an object in a fence, plain words as something said, and nothing that is broken", () => {
    expect(readSibyl('Sure.\n```json\n{"say":"Hello","changes":[{"do":"make_book"},"stray"]}\n```')).toEqual({ say: "Hello", changes: [{ do: "make_book" }], look: [], show: [] });
    expect(readSibyl("Which guild do you mean?")?.say).toBe("Which guild do you mean?");
    expect(readSibyl('{"say": "I have')).toBeNull();
    expect(readSibyl("{ not json }")).toBeNull();
    expect(readSibyl("  ")).toBeNull();
  });
});

describe("suggesting, keeping and taking back", () => {
  it("writes nothing to the lorebooks until a card is kept, and Undo puts everything back as it was", async () => {
    book("The street", [{ title: "Lamps", content: "The lamps are lit at dusk.", keys: ["lamp"] }]);
    const start = everything();
    await call("/ask", { text: "Make a guild book." });
    await t.play.sibyl.settled(t.world);
    const cards = last().cards;
    expect(cards.map((c) => c.kind)).toEqual(["make_book", "make_entry", "make_entry", "make_entry"]);
    expect(cards.every((c) => c.state === "waiting")).toBe(true);
    expect(cards[1]).toMatchObject({ title: "Ranks", book: "The Lamplighters' Guild", needs: cards[0]!.id });
    expect(everything()).toBe(start);

    expect((await keep(...cards)).status).toBe(200);
    const made = loreOf(t.world).listBooks().find((b) => b.name === "The Lamplighters' Guild")!;
    expect(made.links).toEqual([{ kind: "world" }]);
    expect(loreOf(t.world).listEntries(made.id).map((e) => [e.title, e.known])).toEqual([["Ranks", "all"], ["The hall", "all"], ["What it hides", "none"]]);
    expect(last().cards[1]).toMatchObject({ state: "kept", at: { bookId: made.id } });

    expect((await undo(lot())).json).toMatchObject({ clashes: [], left: [] });
    expect(everything()).toBe(start);
    expect(last().cards.every((c) => c.state === "undone")).toBe(true);
    // It can still be kept after all.
    expect((await keep(last().cards[2]!)).status).toBe(200);
    expect(loreOf(t.world).listBooks().filter((b) => b.name === "The Lamplighters' Guild")).toHaveLength(1);
  });

  it("makes the new book an entry waits for when only the entry is kept", async () => {
    const cards = await suggests([{ do: "make_entry", book: "Bells", title: "The bell", text: "It rings at nine.", keys: ["bell"] }, { do: "make_book", name: "Bells", in_use: ["person:Sarah"] }]);
    const entry = cards.find((c) => c.kind === "make_entry")!;
    await keep(entry);
    const b = loreOf(t.world).listBooks().find((x) => x.name === "Bells")!;
    expect(b.links).toEqual([{ kind: "person", id: personId(t.world, "Sarah") }]);
    expect(b.entryCount).toBe(1);
    expect(last().cards.every((c) => c.state === "kept")).toBe(true);
  });

  it("shows before and after of a change, and changes only what the card says", async () => {
    const b = book("The street", [{ title: "Lamps", content: "Lit at dusk.", keys: ["lamp"], sticky: 3, order: 70 }]);
    const start = everything();
    const [card] = await suggests([{ do: "change_entry", entry: b.entries[0], text: "Lit at dusk, and put out at dawn.", keys: ["lamp"] }]);
    expect(card!.rows).toEqual([{ label: "What the narrator is told", was: "Lit at dusk.", now: "Lit at dusk, and put out at dawn." }]);
    await keep(card!);
    expect(loreOf(t.world).getEntry(b.entries[0]!)).toMatchObject({ content: "Lit at dusk, and put out at dawn.", keys: ["lamp"], sticky: 3, order: 70 });
    await undo(lot());
    expect(everything()).toBe(start);
  });

  it("brings a deleted book back with everything that hung on it", async () => {
    const b = book("The street", [{ title: "Lamps", content: "Lit at dusk.", keys: ["lamp"] }, { title: "Cats", content: "Three of them." }]);
    const storyId = await startStory(t);
    loreOf(t.world).addSince(b.entries[0]!, { text: "The last lamp is broken." });
    t.world.db.create("LoreTold", { story_id: storyId, turn_id: 1, entry_id: b.entries[0]!, at_count: 1, how: "key", tokens: 5 });
    const start = everything();
    const cards = await suggests([{ do: "delete_book", book: b.id }, { do: "make_book", name: "Other" }]);
    const gone = cards.find((c) => c.kind === "delete_book")!;
    expect(gone.rows[0]!.now).toBe("Lamps\nCats");
    // Never swept along with the rest.
    expect((await keep(...cards)).status).toBe(400);
    expect(everything()).toBe(start);
    await keep(gone);
    expect(t.world.db.things("LoreEntry")).toHaveLength(0);
    await undo(lot());
    expect(everything()).toBe(start);
  });

  it("brings a deleted entry back under another number when its own was given away", async () => {
    const b = book("The street", [{ title: "Lamps", content: "Lit at dusk." }]);
    const [card] = await suggests([{ do: "delete_entry", entry: b.entries[0] }]);
    await keep(card!);
    t.world.db.insert("LoreEntry", { id: b.entries[0]!, book_id: b.id, uid: 99, title: "Newer", content: "Mine.", created_at: "2030-01-01", updated_at: "2030-01-01" });
    await undo(lot());
    expect(loreOf(t.world).listEntries(b.id).map((e) => e.title).sort()).toEqual(["Lamps", "Newer"]);
  });

  it("asks before it takes back something changed by hand since, and does as it is told", async () => {
    const b = book("The street", [{ title: "Lamps", content: "Lit at dusk." }]);
    const lore = loreOf(t.world);
    for (const choice of ["leave", "back"] as const) {
      lore.updateEntry(b.entries[0]!, { content: "Lit at dusk." });
      const [card] = await suggests([{ do: "change_entry", entry: b.entries[0], text: "Lit by the guild." }]);
      await keep(card!);
      lore.updateEntry(b.entries[0]!, { content: "Lit by my own hand." });
      const asked = (await undo(lot())).json;
      expect(asked.clashes).toEqual([{ title: "Lamps", now: "Lamps\nLit by my own hand.", back: "Lamps\nLit at dusk." }]);
      expect(lore.getEntry(b.entries[0]!)!.content).toBe("Lit by my own hand.");
      const done = (await undo(lot(), choice)).json;
      expect(lore.getEntry(b.entries[0]!)!.content).toBe(choice === "leave" ? "Lit by my own hand." : "Lit at dusk.");
      expect(done.left).toHaveLength(choice === "leave" ? 1 : 0);
    }
  });

  it("puts back when a book was last changed, unless it was changed again since", async () => {
    const b = book("The street", [{ title: "Lamps", content: "Lit at dusk." }]);
    const time = (): string => loreOf(t.world).listBooks().find((x) => x.id === b.id)!.updatedAt;
    const was = time();
    for (const change of [{ do: "change_entry", entry: b.entries[0], text: "Lit by the guild." }, { do: "make_entry", book: b.id, title: "Cats", text: "Many." }]) {
      await new Promise((r) => setTimeout(r, 5));
      const [card] = await suggests([change]);
      await keep(card!);
      expect(time()).not.toBe(was);
      await undo(lot());
      expect(time()).toBe(was);
    }
    const [card] = await suggests([{ do: "change_entry", entry: b.entries[0], text: "Lit by the guild." }]);
    await keep(card!);
    await new Promise((r) => setTimeout(r, 5));
    loreOf(t.world).createEntry(b.id, { title: "Mine", content: "My own." });
    const mine = time();
    await undo(lot());
    expect(time()).toBe(mine);
  });

  it("leaves a book she made that holds an entry of the player's own", async () => {
    const cards = await suggests([{ do: "make_book", name: "Bells" }, { do: "make_entry", book: "Bells", title: "The bell", text: "It rings." }]);
    await keep(...cards);
    const b = loreOf(t.world).listBooks().find((x) => x.name === "Bells")!;
    loreOf(t.world).createEntry(b.id, { title: "Mine", content: "My own." });
    const done = (await undo(lot())).json;
    expect(done.left[0]).toContain("Bells was left");
    expect(loreOf(t.world).listEntries(b.id).map((e) => e.title)).toEqual(["Mine"]);
  });

  it("will not keep a card over a change made since it was drawn", async () => {
    const b = book("The street", [{ title: "Lamps", content: "Lit at dusk." }]);
    const [card] = await suggests([{ do: "change_entry", entry: b.entries[0], text: "Lit by the guild." }]);
    await new Promise((r) => setTimeout(r, 5));
    loreOf(t.world).updateEntry(b.entries[0]!, { content: "Mine." });
    expect((await keep(card!)).status).toBe(409);
    expect(loreOf(t.world).getEntry(b.entries[0]!)!.content).toBe("Mine.");
    // Drawn again it shows what is there now, and can be kept.
    expect(last().cards[0]!.rows[0]!.was).toBe("Mine.");
    expect((await keep(last().cards[0]!)).status).toBe(200);
  });
});

describe("what never becomes a card", () => {
  it("is said, with why, and the rest still comes", async () => {
    const b = book("The street", [{ title: "Lamps", content: "Lit at dusk.", keys: ["lamp"] }]);
    const cards = await suggests([
      { do: "set_key", value: "x" },
      { do: "make_entry", book: "Nowhere", title: "Lost", text: "Text." },
      { do: "make_entry", book: b.id, title: "Empty" },
      { do: "change_entry", entry: 9999, text: "x" },
      { do: "change_entry", entry: b.entries[0], text: "Lit at dusk." },
      { do: "make_entry", book: b.id, title: "Cats", text: "Three.", known: "some", knowers: ["Sarah", "Nobody Here"] },
    ]);
    expect(cards.map((c) => c.title)).toEqual(["Cats"]);
    expect(cards[0]!.rows.at(-1)).toEqual({ label: "Who knows it", was: null, now: "Sarah" });
    expect(last().refused).toHaveLength(6);
    expect(last().refused.join(" ")).toMatch(/can't do here.*Nowhere.*no text.*9999.*already as suggested.*Nobody Here/);
  });
});

describe("changing a card", () => {
  it("by hand, only in what it is about", async () => {
    const b = book("The street", [{ title: "Lamps", content: "Lit at dusk." }]);
    const [card] = await suggests([{ do: "change_entry", entry: b.entries[0], text: "Lit by the guild." }]);
    expect((await call(`/cards/${card!.id}`, { text: "Lit by the watch.", title: "Not asked" }, "PATCH")).status).toBe(200);
    await keep(last().cards[0]!);
    expect(loreOf(t.world).getEntry(b.entries[0]!)).toMatchObject({ title: "Lamps", content: "Lit by the watch." });
    expect((await call(`/cards/${card!.id}`, { text: "Late." }, "PATCH")).status).toBe(409);
  });

  it("by asking: the new card takes the old one's place, and a new book keeps its entries", async () => {
    const [bells, bell] = await suggests([{ do: "make_book", name: "Bells" }, { do: "make_entry", book: "Bells", title: "The bell", text: "It rings." }]);
    const [chimes] = await suggests([{ do: "make_book", name: "Chimes", instead_of: bells!.id }]);
    const first = view().turns[1]!;
    expect(first.cards[0]!.state).toBe("replaced");
    expect(first.cards[1]).toMatchObject({ id: bell!.id, needs: chimes!.id, book: "Chimes" });
  });

  it("by passing it over, and back again", async () => {
    const [card] = await suggests([{ do: "make_book", name: "Bells" }]);
    await call("/pass", { cards: [card!.id] });
    expect(last().cards[0]!.state).toBe("passed");
    expect((await keep(card!)).status).toBe(409);
    await call("/pass", { cards: [card!.id], back: true });
    expect(last().cards[0]!.state).toBe("waiting");
  });
});

describe("what she is sent", () => {
  const sent = (): string => standinHeard.filter((h) => h.job === SIBYL_RULES_LABEL).map((h) => h.all).join("\n");

  it("is never the player's own notes, a note on a book, or anything sealed", async () => {
    standinHeard.length = 0;
    const sarah = t.world.listPeople().find((p) => p.name === "Sarah")!;
    t.world.updatePerson(sarah.id, { ...sarah, notes: "Keeps the lamp room.", privateNotes: "PRIVATE-NOTE" });
    loreOf(t.world).createBook({ name: "Shelf", about: "BOOK-NOTE", links: [] });
    const storyId = await startStory(t);
    t.world.rules.all.add({ kind: "cover", personId: sarah.id, storyId, sealed: true, body: { real: "SEALED-SECRET" } });
    t.world.db.create("Story", { ...t.world.db.thing<Record<string, never>>("Story", storyId)!, title: "SEALED-STORY", sealed: 1 });
    await call("/ask", { text: '{"look":[{"person":"sarah"},{"place":"none"},{"find":"canary"},{"book":1}]} THEN {"say":"Seen."}' });
    await t.play.sibyl.settled(t.world);
    expect(last().text).toBe("Seen.");
    expect(sent()).toContain("Keeps the lamp room.");
    expect(sent()).not.toMatch(/PRIVATE-NOTE|BOOK-NOTE|SEALED-SECRET|SEALED-STORY/);
    // And a secret is not found by looking for its very words.
    expect(lookUp(t.world, [{ find: "SEALED-SECRET" }])).toContain("no entry has it");
  });

  it("holds what was said before, and how each card ended", async () => {
    const [card] = await suggests([{ do: "make_book", name: "Bells" }]);
    await keep(card!);
    standinHeard.length = 0;
    await call("/ask", { text: "Thank you." });
    await t.play.sibyl.settled(t.world);
    expect(sent()).toContain("new book Bells; kept, it is in the world now");
    expect(sent()).toMatch(/## Book \d+: Bells\nIn use for the whole world/);
    expect(last()).toMatchObject({ text: "You said: Thank you.", cards: [] });
  });
});

describe("when it goes wrong", () => {
  it("says so under what was asked, and can be asked again", async () => {
    for (const [model, words] of [["stand-in-fails", /./], ["stand-in-refuses", /declined/], ["stand-in-unreadable-notes", /could not be read/]] as const) {
      t.app.setSibyl({ connectionId: null, model, effort: "medium" });
      await call("/clear");
      await call("/ask", { text: "Make a guild book." });
      await t.play.sibyl.settled(t.world);
      expect(last()).toMatchObject({ from: "you", cards: [] });
      expect(last().trouble).toMatch(words);
    }
    t.app.setSibyl({ connectionId: null, model: "", effort: "medium" });
    expect((await call("/again")).status).toBe(200);
    await t.play.sibyl.settled(t.world);
    expect(view().turns).toHaveLength(2);
    expect(view().turns[0]!.trouble).toBe("");
    expect(last().cards).toHaveLength(4);
  });

  it("can be stopped, and takes one question at a time", async () => {
    process.env.CERBERUS_STANDIN_DELAY_MS = "200";
    await call("/ask", { text: "Make a guild book." });
    expect(view().busy).toBe(true);
    expect((await call("/ask", { text: "And another." })).status).toBe(409);
    expect((await call("/stop")).json).toMatchObject({ busy: false });
    expect(last().trouble).toContain("You stopped it");
    process.env.CERBERUS_STANDIN_DELAY_MS = "0";
  });

  it("says that no AI is connected", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), connectionId: null });
    expect(view().ready).toBe(false);
    const res = await call("/ask", { text: "Hello" });
    expect(res.status).toBe(409);
    expect(res.json.error).toContain("No AI is set up");
  });
});

it("keeps her AI apart from the narrator's, and goes back to it when her connection is deleted", async () => {
  const own = t.app.createConnection({ name: "Own", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
  const res = await api.request("http://localhost/api/sibyl", { method: "PUT", headers: { host: "localhost:42070", "content-type": "application/json" }, body: JSON.stringify({ connectionId: own.id, model: "stand-in", effort: "high" }) });
  expect(((await res.json()) as { sibyl: unknown }).sibyl).toEqual({ connectionId: own.id, model: "stand-in", effort: "high" });
  t.app.deleteConnection(own.id);
  expect(t.app.getSibyl().connectionId).toBeNull();
});

describe("people and places", () => {
  const people = (): string => JSON.stringify([t.world.listPeople(), t.world.listPlaces()]);

  it("makes someone and somewhere when they are kept, and takes them back the way the pages delete", async () => {
    const start = people();
    const cards = await suggests([
      { do: "make_person", name: "Tilda Brack", summary: "Keeps the inn.", look: "Tall.", want: "A quiet year.", privateNotes: "planted", picture: "x" },
      { do: "make_place", name: "The Long Table", area: "Dockside", description: "An inn." },
    ]);
    expect(cards.map((c) => c.title)).toEqual(["Tilda Brack", "The Long Table"]);
    expect(people()).toBe(start);
    await keep(...cards);
    const made = t.world.listPeople().find((p) => p.name === "Tilda Brack")!;
    expect(made).toMatchObject({ role: "cast", summary: "Keeps the inn.", want: "A quiet year.", privateNotes: "", picture: "" });
    expect(t.world.listPlaces().find((p) => p.name === "The Long Table")).toMatchObject({ area: "Dockside", description: "An inn." });
    expect((await undo(lot())).json.left).toEqual([]);
    expect(people()).toBe(start);
    expect(t.world.listDeleted().people.map((p) => p.name)).toContain("Tilda Brack");
    // Kept again, it is the same one and not a second.
    await keep(...last().cards);
    expect(t.world.listPeople().filter((p) => p.name === "Tilda Brack").map((p) => p.id)).toEqual([made.id]);
    expect(t.world.listDeleted().people).toEqual([]);
  });

  it("suggests nobody the world has, and says so when a name is close to one", async () => {
    const cards = await suggests([
      { do: "make_person", name: "  sarah " },
      { do: "make_person", name: "Calloway" },
      { do: "make_person", name: "New One" },
      { do: "make_person", name: "New One" },
      { do: "make_person", name: "Br[a]d" },
      { do: "make_person" },
    ]);
    expect(cards.map((c) => c.title)).toEqual(["Calloway", "New One"]);
    expect(cards[0]!.note).toContain("already has Sam Calloway");
    expect(last().refused.join(" ")).toMatch(/Sarah is already in this world.*New One is already among the cards.*square brackets.*needs a name/);
  });

  it("changes only the lines she was asked to, and puts those back and no others", async () => {
    const id = personId(t.world, "Sarah");
    const whole = t.world.getPerson(id)!;
    const { id: _i, picture: _p, colour: _c, ...input } = whole;
    t.world.updatePerson(id, { ...input, privateNotes: "MINE" });
    const before = t.world.getPerson(id)!;
    const [card] = await suggests([{ do: "change_person", person: "Sarah", want: "To be left alone.", privateNotes: "gone", summary: before.summary }]);
    expect(card!.rows.map((r) => r.label)).toEqual(["What they want"]);
    await keep(card!);
    expect(t.world.getPerson(id)).toEqual({ ...before, want: "To be left alone." });
    // A private note written since is the player's, is no clash, and stays.
    t.world.updatePerson(id, { ...t.world.getPerson(id)!, privateNotes: "MINE TOO" });
    expect((await undo(lot())).json.clashes).toEqual([]);
    expect(t.world.getPerson(id)).toEqual({ ...before, privateNotes: "MINE TOO" });
  });

  it("asks before it takes back what was changed by hand, and refuses a card drawn before such a change", async () => {
    const id = personId(t.world, "Sarah");
    const was = t.world.getPerson(id)!;
    const [card] = await suggests([{ do: "change_person", person: "Sarah", want: "Hers." }]);
    t.world.updatePerson(id, { ...was, look: "Mine." });
    expect((await keep(card!)).status).toBe(409);
    expect(t.world.getPerson(id)!.want).toBe(was.want);
    await keep(last().cards[0]!);
    t.world.updatePerson(id, { ...t.world.getPerson(id)!, want: "Mine too." });
    expect((await undo(lot())).json.clashes[0]).toMatchObject({ title: "Sarah" });
    const done = (await undo(lot(), "leave")).json;
    expect(done.left).toEqual(["Sarah was left as it is now."]);
    expect(t.world.getPerson(id)!.want).toBe("Mine too.");
  });

  it("deletes by itself, brings back whole, and never the one who is played", async () => {
    await startStory(t);
    const cards = await suggests([{ do: "delete_person", person: "Sarah" }, { do: "delete_person", person: "Sam Calloway" }, { do: "make_place", name: "Elsewhere" }]);
    expect(last().refused[0]).toContain("is who you play");
    expect((await keep(...cards)).status).toBe(400);
    const start = people();
    await keep(cards[0]!);
    expect(t.world.listPeople().some((p) => p.name === "Sarah")).toBe(false);
    await undo(lot());
    expect(people()).toBe(start);
  });

  it("leaves someone she made who is played in a story by now", async () => {
    const [card] = await suggests([{ do: "make_person", name: "Ivo", role: "player" }]);
    await keep(card!);
    const storyId = t.play.createStory(t.world, { title: "Ivo's", playerId: personId(t.world, "Ivo"), scene: { place: "Here", storyTime: "", weather: "" }, castIds: [], opening: "" });
    await t.play.settled(t.world, storyId);
    expect((await undo(lot())).json.left[0]).toContain("Ivo was left");
    expect(personId(t.world, "Ivo")).toBeGreaterThan(0);
    expect(last().cards[0]!.state).toBe("kept");
  });

  it("lets the player change a line first, and no line that was not in the card", async () => {
    const [card] = await suggests([{ do: "make_person", name: "Ivo", want: "Gold." }]);
    const words = [...card!.edit!.words!.map((w) => (w.key === "want" ? { ...w, value: "Silver." } : w)), { key: "look", value: "sneaked" }, { key: "privateNotes", value: "sneaked" }];
    expect((await call(`/cards/${card!.id}`, { words }, "PATCH")).status).toBe(200);
    await keep(last().cards[0]!);
    expect(t.world.getPerson(personId(t.world, "Ivo"))).toMatchObject({ want: "Silver.", look: "", privateNotes: "" });
  });

  it("is shown the latest of a story that the player can read, and no other", async () => {
    const id = await startStory(t);
    const title = t.world.getStory(typeof id === "number" ? id : t.world.listStories()[0]!.id)!.title;
    expect(lookUp(t.world, [{ story: title }])).toContain(`The story ${title}`);
    const at = t.world.listStories()[0]!.id;
    t.world.db.set("Story", at, { sealed: 1 });
    expect(lookUp(t.world, [{ story: title }])).toBe(`There is no story called ${title}.`);
  });
});

describe("settings", () => {
  const home = () => ({ app: t.app, world: t.world });
  /** What the narrator is set to in her world. */
  const narrates = () => inWorld(t.world, () => t.app.getNarrator());
  const set = (setting: string, to: unknown) => ({ do: "change_setting", setting, to });

  it("changes a setting only when its card is kept, and Undo sets it back", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), minWords: 250, maxWords: 450 });
    const narrator = narrates();
    const [card] = await suggests([set("reply_length", "40-90 words")]);
    expect(card).toMatchObject({ kind: "change_setting", title: "Length of a reply", rows: [{ label: "In this world", was: "250 to 450 words", now: "40 to 90 words" }] });
    expect(narrates()).toEqual(narrator);
    expect((await keep(card!)).status).toBe(200);
    expect(narrates()).toEqual({ ...narrator, minWords: 40, maxWords: 90 });
    expect(last().cards[0]).toMatchObject({ state: "kept", at: { part: "narrator" } });
    expect((await undo(lot())).json).toMatchObject({ clashes: [], left: [] });
    expect(narrates()).toEqual(narrator);
    expect(last().cards[0]!.state).toBe("undone");
  });

  it("can set every setting on her list to everything its page offers, and back", () => {
    for (const id of SETTING_IDS) {
      const was = getSetting(home(), id);
      const edit = drawSetting(home(), { id, to: was }).edit!;
      const values = edit.options?.map(([v]) => v) ?? (edit.range ? [`${edit.min} to ${edit.max}`, `${edit.max} to ${edit.max}`] : [String(edit.min), String(edit.max)]);
      expect(edit.options === undefined || values.includes(was), `${id} is at ${was}`).toBe(true);
      const others = JSON.stringify(SETTING_IDS.filter((x) => x !== id).map((x) => getSetting(home(), x)));
      for (const v of values) {
        expect(putSetting(home(), id, v), `${id} to ${v}`).toBe(true);
        expect(getSetting(home(), id)).toBe(v);
      }
      expect(JSON.stringify(SETTING_IDS.filter((x) => x !== id).map((x) => getSetting(home(), x))), `${id} moved another`).toBe(others);
      putSetting(home(), id, was);
      expect(getSetting(home(), id)).toBe(was);
    }
  });

  it("says on the card whether a setting is this world's or every world's, and is right", () => {
    const other = { app: t.app, world: t.worlds.create({ name: "Elsewhere", premise: "", style: "" }) };
    for (const id of SETTING_IDS) {
      const was = getSetting(home(), id);
      const edit = drawSetting(home(), { id, to: was }).edit!;
      const to = edit.options?.map(([v]) => v).find((v) => v !== was) ?? (edit.range ? `${edit.min} to ${edit.max}` : was === String(edit.min) ? String(edit.max) : String(edit.min));
      const label = drawSetting(home(), { id, to }).rows[0]!.label;
      putSetting(home(), id, to);
      expect(getSetting(other, id) === to, `${id}: ${label}`).toBe(label === "In every world");
      putSetting(home(), id, was);
    }
  });

  it("refuses what is not on the list, a value the page doesn't offer, and one it already has", async () => {
    const start = JSON.stringify([t.app.listConnections(), t.app.getNarrator()]);
    const cards = await suggests([set("api_key", "x"), set("narrator_model", "other"), set("phone_link", "on"), set("reply_length", "endless"), set("reply_length", "90 to 40"), set("reply_length", "5 to 90"), set("reply_length", "90 to 5000"), set("evilRest", 1000), set("evilRest", 4.5), set("links", getSetting(home(), "links"))]);
    expect(cards).toEqual([]);
    expect(last().refused).toHaveLength(10);
    expect(last().refused.join(" ")).toContain("already set");
    expect(JSON.stringify([t.app.listConnections(), t.app.getNarrator()])).toBe(start);
  });

  it("never tells her a key or an address of a connection", async () => {
    const made = t.app.listConnections()[0]!;
    t.app.updateConnection(made.id, { name: made.name, kind: made.kind, defaultModel: "", apiKey: "sk-very-secret-1234", baseUrl: "http://10.9.8.7:1" });
    await suggests([]);
    const heard = JSON.stringify(standinHeard.at(-1));
    expect(heard).toContain("reply_length");
    expect(heard).toContain(THEMES.find((x) => x.id === "bone")!.about);
    expect(heard).not.toMatch(/sk-very|1234|10\.9\.8\.7/);
  });

  it("will not keep over a change by hand, and asks before Undo loses one", async () => {
    const [card] = await suggests([set("ideas", true)]);
    const other = { ...card!, stamp: "on" };
    expect((await keep(other)).status).toBe(409);
    expect(getSetting(home(), "ideas")).toBe("off");

    const [length] = await suggests([set("reply_length", "40-90 words")]);
    await keep(length!);
    putSetting(home(), "reply_length", "250 to 450");
    const asked = await undo(lot());
    expect(asked.json.clashes).toEqual([{ title: "Length of a reply", now: "250 to 450 words", back: "120 to 220 words" }]);
    expect(getSetting(home(), "reply_length")).toBe("250 to 450");
    expect((await undo(lot(), "leave")).json.left).toEqual(["Length of a reply was left as it is now."]);
    expect(getSetting(home(), "reply_length")).toBe("250 to 450");
  });

  it("puts settings back when something else in the same lot can't be kept", async () => {
    const cards = await suggests([set("ideas", "on"), set("left_off", "on")]);
    // The second was switched on by hand meanwhile, so the whole lot is refused.
    putSetting(home(), "left_off", "on");
    expect((await keep(...cards)).status).toBe(409);
    expect(getSetting(home(), "ideas")).toBe("off");
    expect(last().cards.every((c) => c.state === "waiting")).toBe(true);
  });

  it("lets the newer card for a setting stand, and the player pick another value in it", async () => {
    await suggests([set("evilRest", 15)]);
    const [card] = await suggests([set("evilRest", 20), set("evilRest", 25)]);
    expect(view().turns[1]!.cards[0]!.state).toBe("replaced");
    expect((await call(`/cards/${card!.id}`, { setting: { value: "900" } }, "PATCH")).status).toBe(400);
    expect((await call(`/cards/${card!.id}`, { setting: { value: "22" } }, "PATCH")).status).toBe(200);
    await keep(last().cards[0]!);
    expect(inWorld(t.world, () => t.app.getTuning().evilRest)).toBe(22);
  });

  it("sets this world's preset and no other's, by its name", async () => {
    const second = t.worlds.create({ name: "Elsewhere", premise: "", style: "" });
    const [card] = await suggests([set("preset", "A told tale")]);
    expect(card!.rows[0]).toMatchObject({ label: "In this world", was: "None", now: "A told tale" });
    await keep(card!);
    expect(t.world.getMeta("preset")).toMatch(/^builtin:/);
    expect(second.getMeta("preset")).toBe("");
    await undo(lot());
    expect(t.world.getMeta("preset")).toBe("");
  });

  it("shows the way to what she can't change, and knows every part of Settings", async () => {
    expect(PARTS.map(([id]) => id)).toEqual(SETTINGS_GROUPS.flatMap((g) => g.parts.map(([id]) => id)));
    await call("/ask", { text: JSON.stringify({ say: "That is under Comfort.", changes: [], show: ["comfort", "nowhere"] }) });
    await t.play.sibyl.settled(t.world);
    expect(last()).toMatchObject({ text: "That is under Comfort.", parts: ["comfort"], cards: [] });
  });
});
