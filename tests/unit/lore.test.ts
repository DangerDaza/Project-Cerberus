// Lorebooks in a world: kept in the world's file, told to the narrator when
// they bear on the moment, and reached through the app's addresses.
// Every book here is made up for the test. The stand-in writes the replies.

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Hono } from "hono";
import type { LoreBookView, LoreEntry, LoreSince, LoreTouch, LoreTry, LoreView } from "../../src/shared/lore.ts";
import { LORE_LIMITS, LORE_SINCE_LIMITS } from "../../src/shared/lore.ts";
import { createApp } from "../../src/server/app.ts";
import { LoreDb, loreOf } from "../../src/server/lore/loredb.ts";
import { SINCE_HEAD, knowLine, sinceBlock } from "../../src/server/lore/lore.ts";
import { blankSt, readLoreFile } from "../../src/server/lore/sillytavern.ts";
import { LORE_WORDS, splitLoreWords } from "../../src/server/lore/words.ts";
import { usePromptEdits } from "../../src/server/edited.ts";
import { PROMPT_LIST } from "../../src/server/promptlist.ts";
import { StandInEmbedder } from "../../src/server/memory/embedder.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

vi.setConfig({ testTimeout: 30_000 });

let t: TestApp;
let api: Hono;

function begin(opts: Parameters<typeof makeTestApp>[0] = {}): void {
  t = makeTestApp(opts);
  t.connect({});
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
}

afterEach(() => t?.cleanup());

async function say(storyId: number, text: string, note = ""): Promise<void> {
  await t.play.prepare(t.world, storyId, { action: "send", text, note });
  t.play.send(t.world, storyId, { text, note });
  await t.play.settled(t.world, storyId);
}

/** The prompt the newest reply was written from, part by part. */
function sent(storyId: number): { system: { label: string; text: string; cached: boolean }[]; tail: { label: string; text: string }[] } {
  const state = t.play.getState(t.world, storyId);
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
  return { system: view.system, tail: view.messages.at(-1)?.parts ?? [] };
}

const part = (storyId: number, label: string): string => {
  const p = sent(storyId);
  return [...p.system, ...p.tail].find((x) => x.label === label)?.text ?? "";
};

/** A book in use for the whole world, with the entries given. */
function book(name: string, entries: Partial<LoreEntry>[], links: Parameters<ReturnType<typeof loreOf>["setLinks"]>[1] = [{ kind: "world" }]): number {
  const lore = loreOf(t.world);
  const made = lore.createBook({ name, links: [...links] });
  for (const e of entries) lore.createEntry(made.id, e);
  return made.id;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
  const res = await api.request(`http://localhost/api/worlds/${t.world.id}/lore${path}`, {
    method,
    headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as T };
}

describe("what the narrator is told from the books", () => {
  it("is nothing at all in a world without books", async () => {
    begin();
    const storyId = await startStory(t);
    await say(storyId, "I put the kettle on.");
    const p = sent(storyId);
    expect(p.system.map((x) => x.label)).not.toContain("The lorebooks");
    expect(p.tail.map((x) => x.label)).not.toContain("From the lorebooks");
  });

  it("is an entry whose keyword was just said, ahead of memory, and not one whose keyword was not", async () => {
    begin();
    book("The harbour", [
      { title: "Lanterns", keys: ["lantern"], content: "The harbour lanterns burn whale oil and gutter in an east wind." },
      { title: "The tide gate", keys: ["tide gate"], content: "The tide gate shuts at dusk." },
    ]);
    const storyId = await startStory(t);
    await say(storyId, "I light the lantern by the door.");
    const lore = part(storyId, "From the lorebooks");
    expect(lore).toContain("<lore>");
    expect(lore).toContain("The harbour lanterns burn whale oil");
    expect(lore).not.toContain("tide gate shuts");
    // The title is for finding the entry again. It is never sent.
    expect(lore).not.toContain("Lanterns\n");
    expect(lore).toContain("the story is right");
    const labels = sent(storyId).tail.map((x) => x.label);
    if (labels.includes("From memory")) expect(labels.indexOf("From the lorebooks")).toBeLessThan(labels.indexOf("From memory"));
    // Next reply, nothing said about it: it is gone again.
    await say(storyId, "I sit down.");
    expect(part(storyId, "From the lorebooks")).toBe("");
  });

  it("keeps an always-on entry with the world's description, the same from reply to reply", async () => {
    begin();
    book("The law", [
      { always: true, place: "world", content: "Magic is outlawed in the city, and informers are paid." },
      { always: true, place: "last", content: "Write the weather into every scene." },
    ]);
    const storyId = await startStory(t);
    await say(storyId, "I put the kettle on.");
    const first = sent(storyId);
    expect(first.system.map((x) => x.label)).toEqual(expect.arrayContaining(["The world", "The lorebooks", "The cast"]));
    const labels = first.system.map((x) => x.label);
    expect(labels.indexOf("The lorebooks")).toBe(labels.indexOf("The world") + 1);
    expect(labels.indexOf("The cast")).toBe(labels.indexOf("The lorebooks") + 1);
    expect(part(storyId, "The lorebooks")).toContain("Magic is outlawed");
    expect(part(storyId, "Lore to keep in mind")).toContain("Write the weather into every scene.");
    const tail = first.tail.map((x) => x.label);
    expect(tail.indexOf("Lore to keep in mind")).toBeLessThan(tail.indexOf("For this reply only"));
    await say(storyId, "I sit down.");
    expect(sent(storyId).system.find((x) => x.label === "The lorebooks")?.text).toBe(first.system.find((x) => x.label === "The lorebooks")?.text);
  });

  it("says the same words once, however many books hold them", async () => {
    begin();
    const FLOODS = "Harrowgate floods every spring.";
    const LAW = "Magic is outlawed in the city.";
    book("Hers", [
      { always: true, place: "world", content: LAW },
      { keys: ["kettle"], content: FLOODS },
      { keys: ["kettle"], content: "The kettle was her mother's." },
    ]);
    book("The same again, from somewhere else", [
      { always: true, place: "world", content: LAW },
      { always: true, content: LAW },
      { keys: ["kettle"], content: FLOODS },
      { always: true, place: "last", content: LAW },
    ]);
    const storyId = await startStory(t);
    await say(storyId, "I put the kettle on.");
    const times = (label: string, text: string): number => part(storyId, label).split(text).length - 1;
    expect(times("The lorebooks", LAW)).toBe(1);
    expect(times("From the lorebooks", LAW)).toBe(0);
    expect(times("From the lorebooks", FLOODS)).toBe(1);
    expect(times("From the lorebooks", "The kettle was her mother's.")).toBe(1);
    // What is kept for last is there to be heard again.
    expect(times("Lore to keep in mind", LAW)).toBe(1);
    // Both books are still down as told, so an entry that rests or stays is counted as before.
    expect(loreOf(t.world).toldLast(storyId)).toHaveLength(7);
  });

  it("says who knows an entry", async () => {
    begin();
    const nine = personId(t.world, "Nine Coins");
    book("Secrets", [
      { keys: ["cellar"], known: "none", content: "There is a second door behind the cellar shelves." },
      { keys: ["cellar"], known: "some", knowerIds: [nine], content: "The cellar key hangs under the stairs." },
      { keys: ["cellar"], content: "The cellar floods in spring." },
    ]);
    const storyId = await startStory(t);
    await say(storyId, "I go down to the cellar.");
    const lore = part(storyId, "From the lorebooks");
    expect(lore).toContain("second door behind the cellar shelves.\n(Nobody in the story knows this.");
    expect(lore).toContain("The cellar key hangs under the stairs.\n(Here, only Nine Coins knows this.)");
    // What everybody knows carries no remark.
    expect(lore).toContain("The cellar floods in spring.\n</lore>");
    const names = new Map([[1, "Ada"], [2, "Bo"], [3, "Cy"]]);
    expect(knowLine({ known: "some", knowerIds: [1, 2] }, [1, 2, 3], names)).toBe("(Here, only Ada and Bo know this.)");
    expect(knowLine({ known: "some", knowerIds: [9] }, [1, 2], names)).toBe("(Nobody here knows this.)");
    expect(knowLine({ known: "some", knowerIds: [1, 2] }, [1, 2], names)).toBe("(Everyone here knows this. It is not common knowledge.)");
    expect(knowLine({ known: "all", knowerIds: [] }, [1], names)).toBe("");
  });

  it("uses a person's book only while they are in the scene, and fills in the names", async () => {
    begin();
    const nine = personId(t.world, "Nine Coins");
    book("Hers", [{ always: true, place: "world", content: "{{char}} never lets {{user}} see the ledger." }], [{ kind: "person", id: nine }]);
    const withHer = await startStory(t, ["Nine Coins"]);
    await say(withHer, "I look around.");
    // A person's book cannot stay with the world's description: it is told with the reply.
    expect(part(withHer, "The lorebooks")).toBe("");
    expect(part(withHer, "From the lorebooks")).toContain("Nine Coins never lets Sam Calloway see the ledger.");
    const alone = await startStory(t, []);
    await say(alone, "I look around.");
    expect(part(alone, "From the lorebooks")).toBe("");
  });

  it("uses a story's book in that story only, and a book on the shelf nowhere", async () => {
    begin();
    const one = await startStory(t);
    const two = await startStory(t);
    book("This story", [{ keys: ["kettle"], content: "The kettle was her mother's." }], [{ kind: "story", id: one }]);
    book("Shelf", [{ keys: ["kettle"], content: "Nothing reads this." }], []);
    await say(one, "I fill the kettle.");
    await say(two, "I fill the kettle.");
    expect(part(one, "From the lorebooks")).toContain("her mother's");
    expect(part(one, "From the lorebooks")).not.toContain("Nothing reads this");
    expect(part(two, "From the lorebooks")).toBe("");
  });

  it("tells nothing from a book or an entry that is switched off", async () => {
    begin();
    const off = book("Off", [{ keys: ["kettle"], content: "From a book that is off." }]);
    loreOf(t.world).updateBook(off, { enabled: false });
    book("On", [{ keys: ["kettle"], enabled: false, content: "From an entry that is off." }]);
    const storyId = await startStory(t);
    await say(storyId, "I fill the kettle.");
    expect(part(storyId, "From the lorebooks")).toBe("");
  });

  it("finds a keyword in the private note and in who is in the scene", async () => {
    begin();
    book("People", [
      { keys: ["Nine Coins"], content: "Nine Coins counts her change twice." },
      { keys: ["smugglers"], content: "Smugglers use the old culvert." },
    ]);
    const storyId = await startStory(t);
    await say(storyId, "I sit down.", "Bring the smugglers into it.");
    const lore = part(storyId, "From the lorebooks");
    expect(lore).toContain("counts her change twice");
    expect(lore).toContain("old culvert");
  });

  it("brings in an entry named by another entry that is told", async () => {
    begin();
    book("Chain", [
      { keys: ["kettle"], content: "The kettle came from Orrin's stall." },
      { keys: ["Orrin"], content: "Orrin sells stolen copper." },
    ]);
    const storyId = await startStory(t);
    await say(storyId, "I fill the kettle.");
    expect(part(storyId, "From the lorebooks")).toContain("stolen copper");
  });

  it("holds lore to the room the world gives it", async () => {
    begin();
    book("Long", [
      { keys: ["kettle"], order: 900, content: `First. ${"word ".repeat(60)}` },
      { keys: ["kettle"], order: 10, content: `Second. ${"word ".repeat(60)}` },
    ]);
    loreOf(t.world).setSettings({ budget: 100 });
    const storyId = await startStory(t);
    await say(storyId, "I fill the kettle.");
    const lore = part(storyId, "From the lorebooks");
    expect(lore).toContain("First.");
    expect(lore).not.toContain("Second.");
  });
});

describe("staying and resting, counted in messages of the story", () => {
  it("keeps an entry for the messages it stays, then lets it go", async () => {
    begin();
    book("Alarm", [{ keys: ["alarm"], sticky: 2, content: "The alarm bell rings until someone climbs the tower." }]);
    const storyId = await startStory(t);
    await say(storyId, "I sound the alarm.");
    expect(part(storyId, "From the lorebooks")).toContain("alarm bell");
    await say(storyId, "I run.");
    expect(part(storyId, "From the lorebooks")).toContain("alarm bell");
    await say(storyId, "I hide.");
    expect(part(storyId, "From the lorebooks")).toBe("");
  });

  it("rests an entry after it was told, and counts nothing from a reply that was taken back", async () => {
    begin();
    book("Bell", [{ keys: ["bell"], cooldown: 50, content: "The bell is cracked." }]);
    const storyId = await startStory(t);
    await say(storyId, "I ring the bell.");
    expect(part(storyId, "From the lorebooks")).toContain("cracked");
    await say(storyId, "I ring the bell again.");
    expect(part(storyId, "From the lorebooks")).toBe("");
    // Take both back. The story was never told it, so it can come up.
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    await say(storyId, "I ring the bell.");
    expect(part(storyId, "From the lorebooks")).toContain("cracked");
  });

  it("another version of a reply is told again, and does not count twice", async () => {
    begin();
    book("Bell", [{ keys: ["bell"], cooldown: 50, content: "The bell is cracked." }]);
    const storyId = await startStory(t);
    await say(storyId, "I ring the bell.");
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(part(storyId, "From the lorebooks")).toContain("cracked");
    const rows = t.world.db.all<{ how: string }>("SELECT how FROM lore_told WHERE story_id = ?", storyId);
    expect(rows).toEqual([{ how: "key" }]);
    expect(loreOf(t.world).toldLast(storyId)).toHaveLength(1);
  });
});

describe("found by meaning", () => {
  const entries = [
    { title: "Pip", keys: ["Pip"], content: "The neighbour keeps a terrier that bites strangers." },
    { keys: ["gate"], content: "The gate squeaks at night." },
    { keys: ["shed"], content: "The shed roof leaks." },
    { keys: ["lamp"], content: "The lamp on the stairs flickers." },
    { keys: ["bus"], content: "The bus stops at the corner." },
    { keys: ["clock"], content: "The clock runs slow." },
  ];

  it("hands over an entry that shares no keyword with what was said", async () => {
    begin({ embedder: new StandInEmbedder() });
    t.app.setMeaning({ ...t.app.getMeaning(), enabled: true });
    book("Street", entries);
    const storyId = await startStory(t);
    await t.play.lore.meaning.catchUp(t.world);
    await say(storyId, "Where did that hound go?");
    const lore = part(storyId, "From the lorebooks");
    expect(lore).toContain("terrier that bites strangers");
    expect(lore).not.toContain("squeaks");
    expect(t.world.db.all("SELECT entry_id FROM lore_meaning")).toHaveLength(6);
  });

  it("stays out of it when the world says keywords only, or when search by meaning is off", async () => {
    begin({ embedder: new StandInEmbedder() });
    book("Street", entries);
    const storyId = await startStory(t);
    await say(storyId, "Where did that hound go?");
    expect(part(storyId, "From the lorebooks")).toBe("");
    t.app.setMeaning({ ...t.app.getMeaning(), enabled: true });
    loreOf(t.world).setSettings({ meaning: "off" });
    await t.play.lore.meaning.catchUp(t.world);
    await say(storyId, "Where did that hound go, I wonder?");
    expect(part(storyId, "From the lorebooks")).toBe("");
    // Marked entries only: none is marked.
    loreOf(t.world).setSettings({ meaning: "marked" });
    await t.play.lore.meaning.catchUp(t.world);
    await say(storyId, "Has anyone seen the hound?");
    expect(part(storyId, "From the lorebooks")).toBe("");
  });

  it("makes a fingerprint again when an entry's words change, and drops it when the entry goes", async () => {
    begin({ embedder: new StandInEmbedder() });
    t.app.setMeaning({ ...t.app.getMeaning(), enabled: true });
    const id = book("Street", entries);
    await t.play.lore.meaning.catchUp(t.world);
    const first = loreOf(t.world).listEntries(id)[0]!;
    const before = t.world.db.get<{ of_text: string }>("SELECT of_text FROM lore_meaning WHERE entry_id = ?", first.id)?.of_text;
    loreOf(t.world).updateEntry(first.id, { content: "The neighbour keeps a goose." });
    await t.play.lore.meaning.catchUp(t.world);
    expect(t.world.db.get<{ of_text: string }>("SELECT of_text FROM lore_meaning WHERE entry_id = ?", first.id)?.of_text).not.toBe(before);
    loreOf(t.world).deleteEntry(first.id);
    await t.play.lore.meaning.catchUp(t.world);
    expect(t.world.db.all("SELECT entry_id FROM lore_meaning")).toHaveLength(5);
  });
});

describe("the world keeps its books", () => {
  it("in its own file, so a backup carries them", async () => {
    begin();
    const id = book("The harbour", [{ title: "Lanterns", keys: ["lantern"], content: "They burn whale oil." }]);
    loreOf(t.world).setSettings({ scanDepth: 5 });
    const backup = t.worlds.backup(t.world.id)!;
    const back = t.worlds.restore(backup.bytes);
    const books = loreOf(back).listBooks();
    expect(books.map((b) => b.name)).toEqual(["The harbour"]);
    expect(books[0]?.links).toEqual([{ kind: "world" }]);
    expect(loreOf(back).listEntries(books[0]!.id)[0]).toMatchObject({ title: "Lanterns", keys: ["lantern"] });
    expect(loreOf(back).getSettings().scanDepth).toBe(5);
    expect(id).toBeGreaterThan(0);
  });

  it("gives every entry a number in its book that is never given twice", () => {
    begin();
    const lore = loreOf(t.world);
    const b = lore.createBook({ name: "Numbers" });
    const one = lore.createEntry(b.id, { content: "one" });
    const two = lore.createEntry(b.id, { content: "two" });
    lore.deleteEntry(two.id);
    const three = lore.createEntry(b.id, { content: "three" });
    expect([one.uid, two.uid, three.uid]).toEqual([0, 1, 2]);
  });

  it("copies an entry below itself, moves one to another book, and keeps the order asked for", () => {
    begin();
    const lore = loreOf(t.world);
    const a = lore.createBook({ name: "A" });
    const b = lore.createBook({ name: "B" });
    const one = lore.createEntry(a.id, { title: "one" });
    const two = lore.createEntry(a.id, { title: "two" });
    const copy = lore.copyEntry(one.id);
    expect(lore.listEntries(a.id).map((e) => e.title)).toEqual(["one", "one", "two"]);
    expect(copy.uid).toBe(2);
    lore.moveEntry(two.id, b.id);
    expect(lore.listEntries(a.id).map((e) => e.title)).toEqual(["one", "one"]);
    expect(lore.listEntries(b.id).map((e) => e.title)).toEqual(["two"]);
    lore.reorder(a.id, [copy.id]);
    expect(lore.listEntries(a.id).map((e) => e.id)).toEqual([copy.id, one.id]);
  });

  it("never gives two books the same name", () => {
    begin();
    const lore = loreOf(t.world);
    expect(lore.createBook({ name: "Harbour" }).name).toBe("Harbour");
    expect(lore.createBook({ name: "harbour" }).name).toBe("harbour (2)");
  });
});

describe("a book brought in before SillyTavern's list of who an entry is for was read", () => {
  const saltInn = (): Uint8Array => new Uint8Array(readFileSync(new URL("../fixtures/sillytavern/Salt Inn.json", import.meta.url)));
  const person = (name: string): number => t.world.createPerson({ name, role: "cast", summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" }).id;
  const setBody = (entryId: number, change: Record<string, unknown>): void => {
    const row = t.world.db.get<{ body: string }>("SELECT body FROM lore_entries WHERE id = ?", entryId)!;
    t.world.db.run("UPDATE lore_entries SET body = ? WHERE id = ?", JSON.stringify({ ...(JSON.parse(row.body) as Record<string, unknown>), ...change }), entryId);
  };
  /** The book as that version kept it: both entries down as for anyone, and the world not yet marked as read again. */
  const asItWasKept = (): number => {
    const lore = loreOf(t.world);
    const { book } = lore.importBook(readLoreFile(saltInn(), "Salt Inn.json"), "Salt Inn.json");
    for (const e of lore.listEntries(book.id)) setBody(e.id, { who: "any", whoIds: [], whoMissing: [] });
    t.world.setMeta("lore_filters_read", "");
    return book.id;
  };
  const whoOf = (lore: LoreDb, bookId: number) => lore.listEntries(bookId).map((e) => [e.title, e.who, e.whoIds, e.whoMissing]);

  it("is read once more when its world is next opened, and goes back out with its filter whole", () => {
    begin();
    const mira = person("Mira Holt");
    const bookId = asItWasKept();
    expect(whoOf(loreOf(t.world), bookId)).toEqual([
      ["The ledger", "any", [], []],
      ["ferry", "any", [], []],
    ]);
    // Left like that, the characters would be taken off the filter on the way out.
    const spoiled = loreOf(t.world).exportBook(bookId).data as { entries: Record<string, { characterFilter: { type: string }[] }> };
    expect(Object.values(spoiled.entries).flatMap((e) => e.characterFilter.map((i) => i.type))).toEqual(["tag", "persona"]);

    const later = new LoreDb(t.world);
    expect(whoOf(later, bookId)).toEqual([
      ["The ledger", "only", [mira], []],
      ["ferry", "never", [mira], []],
    ]);
    const file = JSON.parse(Buffer.from(saltInn()).toString("utf8")) as { entries: Record<string, { characterFilter: unknown }> };
    const out = later.exportBook(bookId).data as { entries: Record<string, { characterFilter: unknown }> };
    expect(Object.values(out.entries).map((e) => e.characterFilter)).toEqual(Object.values(file.entries).map((e) => e.characterFilter));
  });

  it("waits for someone who is nobody in this world yet", () => {
    begin();
    const bookId = asItWasKept();
    expect(whoOf(new LoreDb(t.world), bookId)).toEqual([
      ["The ledger", "only", [], ["Mira Holt"]],
      ["ferry", "never", [], ["Mira Holt"]],
    ]);
  });

  it("is done once, so an entry opened to anyone afterwards stays open", () => {
    begin();
    const bookId = asItWasKept();
    const later = new LoreDb(t.world);
    expect(t.world.getMeta("lore_filters_read")).toBe("1");
    later.updateEntry(later.listEntries(bookId)[0]!.id, { who: "any", whoIds: [], whoMissing: [] });
    expect(whoOf(new LoreDb(t.world), bookId)[0]).toEqual(["The ledger", "any", [], []]);
  });

  it("leaves alone an entry somebody had already kept to people of their own choosing", () => {
    begin();
    const tomas = person("Tomas Reed");
    const bookId = asItWasKept();
    setBody(loreOf(t.world).listEntries(bookId)[0]!.id, { who: "only", whoIds: [tomas], whoMissing: [] });
    expect(whoOf(new LoreDb(t.world), bookId)).toEqual([
      ["The ledger", "only", [tomas], []],
      ["ferry", "never", [], ["Mira Holt"]],
    ]);
  });

  it("changes nothing in a book of this app's own, or in one whose filter was the older record of names", () => {
    begin();
    const lore = loreOf(t.world);
    const own = lore.createBook({ name: "Own" });
    lore.createEntry(own.id, { title: "open", content: "x" });
    const older = { entries: { 0: { ...blankSt(0), comment: "older", key: ["a"], content: "b", characterFilter: { isExclude: false, names: ["Mira Holt"], tags: [] } } } };
    const { book } = lore.importBook(readLoreFile(new Uint8Array(Buffer.from(JSON.stringify(older))), "Older.json"), "Older.json");
    setBody(lore.listEntries(book.id)[0]!.id, { who: "any", whoIds: [], whoMissing: [] });
    t.world.setMeta("lore_filters_read", "");
    const later = new LoreDb(t.world);
    expect(whoOf(later, own.id)).toEqual([["open", "any", [], []]]);
    expect(whoOf(later, book.id)).toEqual([["older", "any", [], []]]);
  });
});

describe("the words lore is told with", () => {
  afterEach(() => usePromptEdits({}));

  it("are one of the prompts Settings lists, and a person's own version is what the narrator reads", async () => {
    expect(PROMPT_LIST.find((p) => p.id === "lore")?.theDefault).toBe(LORE_WORDS);
    begin();
    const storyId = await startStory(t);
    book("Harrowgate", [
      { always: true, place: "world", content: "Harrowgate floods every spring." },
      { keys: ["ferry"], content: "The ferry runs on the hour." },
      { keys: ["ferry"], place: "last", content: "The ferryman never gives change." },
    ]);

    await say(storyId, "I walk down to the ferry.");
    expect(part(storyId, "The lorebooks")).toContain("the story is right");
    expect(part(storyId, "From the lorebooks")).toContain("because it bears on this moment");
    expect(part(storyId, "Lore to keep in mind")).toContain("to keep in mind as you write this reply");

    usePromptEdits({ lore: "MY WORLD WORDS\n\n---\n\nMY REPLY WORDS\n---\nMY LAST WORDS" });
    await say(storyId, "I ask when the ferry leaves.");
    expect(part(storyId, "The lorebooks")).toBe("MY WORLD WORDS\n\nHarrowgate floods every spring.");
    expect(part(storyId, "From the lorebooks")).toContain("MY REPLY WORDS\n\nThe ferry runs on the hour.");
    expect(part(storyId, "From the lorebooks")).not.toContain("because it bears on this moment");
    expect(part(storyId, "Lore to keep in mind")).toContain("MY LAST WORDS\n\nThe ferryman never gives change.");
  });

  it("fall back to the default for a part whose line of dashes was lost", () => {
    begin();
    const whole = splitLoreWords(LORE_WORDS);
    expect(whole.world).toMatch(/^# What the world's lorebooks say/);
    expect(whole.last).toBe("From the world's lorebooks, to keep in mind as you write this reply:");
    const one = splitLoreWords("Only this.");
    expect(one).toEqual({ world: "Only this.", reply: whole.reply, last: whole.last });
    expect(splitLoreWords("A\n---\n\n---\nC")).toEqual({ world: "A", reply: whole.reply, last: "C" });
  });
});

describe("a person or a story that was deleted and can be put back", () => {
  it("keeps the book that was theirs, unseen, and it is theirs again when they are back", async () => {
    begin();
    const storyId = await startStory(t);
    const nine = personId(t.world, "Nine Coins");
    const lore = loreOf(t.world);
    const id = book("Her kitchen", [{ always: true, content: "The good knives are kept in the left drawer." }], [{ kind: "person", id: nine }, { kind: "story", id: storyId }]);

    t.world.setDeleted("people", nine, true);
    const while_ = (await call<LoreView>("GET", "")).json;
    expect(while_.people.map((p) => p.id)).not.toContain(nine);
    expect(while_.gone.people).toEqual([{ id: nine, name: "Nine Coins" }]);

    // The page cannot see her, so what it sends does not name her. She keeps the book all the same.
    await call("PATCH", `/books/${id}`, { links: [{ kind: "world" }] });
    expect(lore.requireBook(id).links).toEqual(expect.arrayContaining([{ kind: "world" }, { kind: "person", id: nine }]));
    expect(lore.requireBook(id).links).not.toContainEqual({ kind: "story", id: storyId });

    t.world.setDeleted("people", nine, false);
    const after = (await call<LoreView>("GET", "")).json;
    expect(after.gone.people).toEqual([]);
    expect(after.books.find((b) => b.id === id)?.links).toContainEqual({ kind: "person", id: nine });
  });

  it("keeps them in an entry that is saved meanwhile, and in the file the book is saved as", async () => {
    begin();
    await startStory(t);
    const nine = personId(t.world, "Nine Coins");
    const lore = loreOf(t.world);
    const id = book("What she knows", [{ keys: ["cellar"], content: "The cellar door sticks.", known: "some", knowerIds: [nine], who: "only", whoIds: [nine] }]);
    const entry = lore.listEntries(id)[0]!;

    t.world.setDeleted("people", nine, true);
    const saved = (await call<{ entry: LoreEntry }>("PATCH", `/entries/${entry.id}`, { content: "The cellar door sticks in wet weather.", knowerIds: [nine], whoIds: [nine] })).json.entry;
    expect(saved.knowerIds).toEqual([nine]);
    expect(saved.whoIds).toEqual([nine]);

    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/lore/books/${id}/export`, { headers: { host: "localhost:42070" } });
    const file = (await res.json()) as { entries: Record<string, { characterFilter?: { names?: string[] } }> };
    expect(Object.values(file.entries)[0]?.characterFilter?.names).toEqual(["Nine Coins"]);

    // Somebody who was never in this world is still left out.
    const stray = (await call<{ entry: LoreEntry }>("PATCH", `/entries/${entry.id}`, { knowerIds: [nine, 987654] })).json.entry;
    expect(stray.knowerIds).toEqual([nine]);
  });
});

describe("an entry that keeps up with the story", () => {
  const BRIDGE = "The one way over the burn is a plank footbridge behind the mill.";
  /** A note in memory, as the note-taker or the player would leave it. */
  const note = (text: string, since = "", storyId: number | null = null): number =>
    t.world.memory.addFact({ storyId, sceneId: null, runId: null, messageId: null, text, about: [], aboutIds: [], knowerIds: [], quote: "", since, origin: "player" });
  const bridgeBook = (): LoreEntry => {
    const id = book("The mill", [{ title: "The burn", keys: ["burn"], content: BRIDGE }]);
    return loreOf(t.world).listEntries(id)[0]!;
  };
  const keepUp = (): void => {
    loreOf(t.world).setSettings({ sinceThen: true });
  };

  it("is switched off until the world says otherwise: a line can be kept, and is not told", async () => {
    begin();
    const lore = loreOf(t.world);
    expect(lore.getSettings().sinceThen).toBe(false);
    const entry = bridgeBook();
    lore.addSince(entry.id, { text: "The footbridge was cut down. There is no way over now." });
    const storyId = await startStory(t);
    await say(storyId, "I walk down to the burn.");
    expect(part(storyId, "From the lorebooks")).toContain(BRIDGE);
    expect(part(storyId, "From the lorebooks")).not.toContain("cut down");
    expect(lore.sinceInForce("2026-03-03T19:40").size).toBe(0);
  });

  it("tells a line with its entry, under words that say it is newer, and before who knows it", async () => {
    begin();
    keepUp();
    const lore = loreOf(t.world);
    const id = book("The mill", [{ title: "The burn", keys: ["burn"], content: BRIDGE, known: "none" }]);
    const entry = lore.listEntries(id)[0]!;
    lore.addSince(entry.id, { text: "The footbridge was cut down. There is no way over now.", since: "2026-03-01T09:00" });
    lore.addSince(entry.id, { text: "A rope has been strung across where it stood." });
    const storyId = await startStory(t);
    await say(storyId, "I walk down to the burn.");
    const told = part(storyId, "From the lorebooks");
    expect(told).toContain(
      [BRIDGE, SINCE_HEAD, "- Since Sunday 1 March 2026, 9:00 am: The footbridge was cut down. There is no way over now.", "- A rope has been strung across where it stood.", "(Nobody in the story knows this."].join("\n"),
    );
    // The entry's own words are left as they were.
    expect(lore.requireEntry(entry.id).content).toBe(BRIDGE);
    // The lines count towards the room the entry takes.
    const tokens = lore.toldLast(storyId).find((x) => x.entryId === entry.id)!.tokens;
    expect(tokens).toBeGreaterThan(Math.ceil(BRIDGE.length / 4) + 20);
  });

  it("holds a line back from a story whose clock has not reached it", async () => {
    begin();
    keepUp();
    const lore = loreOf(t.world);
    const entry = bridgeBook();
    // The story begins on 3 March 2026 at 7:40 pm.
    lore.addSince(entry.id, { text: "The footbridge burned.", since: "2026-03-03T19:40" });
    lore.addSince(entry.id, { text: "A stone bridge was built in its place.", since: "2026-06-01T12:00" });
    const storyId = await startStory(t);
    await say(storyId, "I walk down to the burn.");
    const told = part(storyId, "From the lorebooks");
    expect(told).toContain("The footbridge burned.");
    expect(told).not.toContain("stone bridge");
    expect([...lore.sinceInForce("2026-03-03T19:39").values()].flat()).toHaveLength(0);
    expect([...lore.sinceInForce("2026-06-01T12:00").values()].flat().map((x) => x.text)).toEqual(["The footbridge burned.", "A stone bridge was built in its place."]);
    // A date in words holds nothing back, and neither does a story with no clock to go by.
    lore.addSince(entry.id, { text: "The mill wheel stopped.", since: "the winter of the flood" });
    expect([...lore.sinceInForce("2026-03-03T19:39").values()].flat().map((x) => x.text)).toEqual(["The mill wheel stopped."]);
    expect([...lore.sinceInForce("").values()].flat()).toHaveLength(3);
  });

  it("takes a line from a note in memory, with the note's words and date, and follows the note from then on", async () => {
    begin();
    keepUp();
    const lore = loreOf(t.world);
    const entry = bridgeBook();
    const storyId = await startStory(t);
    const factId = note("Sam cut the footbridge loose and it fell into the burn.", "2026-03-03T19:40", storyId);
    const line = lore.addSince(entry.id, { factId });
    expect(line).toMatchObject({ text: "Sam cut the footbridge loose and it fell into the burn.", since: "2026-03-03T19:40", factId, storyTitle: "A quiet night", state: "told" });
    // The same note is not put under the entry twice.
    expect(() => lore.addSince(entry.id, { factId })).toThrow("already under this entry");

    await say(storyId, "I walk down to the burn.");
    expect(part(storyId, "From the lorebooks")).toContain("- Since Tuesday 3 March 2026, 7:40 pm: Sam cut the footbridge loose and it fell into the burn.");

    // The story moves on again: the note has ended, so the line is no longer told. It is kept, and says why.
    t.world.memory.endFact({ factId, runId: null, messageId: null, until: "2026-03-04T08:00", reason: "A new bridge was built.", quote: "", origin: "player" });
    expect(lore.sinceOf(entry.id)[0]!.state).toBe("ended");
    await say(storyId, "I look at the burn again.");
    expect(part(storyId, "From the lorebooks")).toContain(BRIDGE);
    expect(part(storyId, "From the lorebooks")).not.toContain(SINCE_HEAD);
  });

  it("says what its note says now: a note that is put right puts its line right", () => {
    begin();
    keepUp();
    const lore = loreOf(t.world);
    const entry = bridgeBook();
    const factId = note("The footbrige is gone.", "2026-03-03T19:40");
    lore.addSince(entry.id, { factId, text: "Words of my own.", since: "1900-01-01" });
    // With a note, the line is the note: nothing else can be written in its place.
    expect(lore.sinceOf(entry.id)[0]).toMatchObject({ text: "The footbrige is gone.", since: "2026-03-03T19:40" });
    t.world.db.run("UPDATE facts SET text = ?, since = ? WHERE id = ?", "The footbridge is gone.", "2026-03-05T08:00", factId);
    expect(lore.sinceOf(entry.id)[0]).toMatchObject({ text: "The footbridge is gone.", since: "2026-03-05T08:00" });
    // Its date is the note's too, so it is held back from a story set before it.
    expect(lore.sinceInForce("2026-03-04T12:00").size).toBe(0);
    expect(lore.sinceInForce("2026-03-05T08:00").get(entry.id)?.[0]?.text).toBe("The footbridge is gone.");
  });

  it("stops telling a line whose note was taken out of memory, and tells it again when the note is put back", () => {
    begin();
    keepUp();
    const lore = loreOf(t.world);
    const entry = bridgeBook();
    const factId = note("The footbridge is gone.");
    lore.addSince(entry.id, { factId });
    expect(lore.sinceInForce("").get(entry.id)).toHaveLength(1);
    t.world.memory.removeFact(factId);
    expect(lore.sinceOf(entry.id)[0]!.state).toBe("undone");
    expect(lore.sinceInForce("").size).toBe(0);
    t.world.memory.restoreFact(factId);
    expect(lore.sinceOf(entry.id)[0]!.state).toBe("told");
    expect(lore.sinceInForce("").get(entry.id)).toHaveLength(1);
  });

  it("does not tell a line from a story that is deleted for now, and never takes one from a sealed story", async () => {
    begin();
    keepUp();
    const lore = loreOf(t.world);
    const entry = bridgeBook();
    const storyId = await startStory(t);
    const factId = note("The footbridge is gone.", "", storyId);
    lore.addSince(entry.id, { factId });
    t.world.setDeleted("stories", storyId, true);
    expect(lore.sinceOf(entry.id)[0]!.state).toBe("away");
    expect(lore.sinceInForce("").size).toBe(0);
    t.world.setDeleted("stories", storyId, false);
    expect(lore.sinceOf(entry.id)[0]!.state).toBe("told");

    // What a sealed story holds is nobody's to read, so none of its notes can be put under an entry,
    // and a line taken before the story was sealed is neither shown nor told from then on.
    t.world.db.run("UPDATE stories SET sealed = 1 WHERE id = ?", storyId);
    const hidden = note("The miller is dead.", "", storyId);
    expect(() => lore.addSince(entry.id, { factId: hidden })).toThrow("not in this world's memory");
    expect(() => lore.addSince(entry.id, { factId: 99_999 })).toThrow("not in this world's memory");
    expect(lore.sinceOf(entry.id)).toEqual([]);
    expect(lore.sinceInForce("").size).toBe(0);
  });

  it("needs words, keeps to its limits, and goes when its entry or its book goes", () => {
    begin();
    const lore = loreOf(t.world);
    const entry = bridgeBook();
    expect(() => lore.addSince(entry.id, {})).toThrow("Write what has changed.");
    expect(() => lore.addSince(entry.id, { text: "   " })).toThrow("Write what has changed.");
    expect(() => lore.addSince(99_999, { text: "x" })).toThrow();
    const long = lore.addSince(entry.id, { text: "x".repeat(2000), since: "y".repeat(200) });
    expect(long.text).toHaveLength(LORE_SINCE_LIMITS.text);
    expect(long.since).toHaveLength(LORE_SINCE_LIMITS.since);
    for (let i = 1; i < LORE_SINCE_LIMITS.lines; i += 1) lore.addSince(entry.id, { text: `Change ${i}.` });
    expect(() => lore.addSince(entry.id, { text: "One too many." })).toThrow(`up to ${LORE_SINCE_LIMITS.lines} lines`);
    expect(lore.deleteSince(long.id)).toBe(entry.id);
    expect(() => lore.deleteSince(long.id)).toThrow();
    expect(lore.sinceOf(entry.id)).toHaveLength(LORE_SINCE_LIMITS.lines - 1);

    const count = (): number => t.world.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM lore_since")!.n;
    lore.deleteEntry(entry.id);
    expect(count()).toBe(0);
    const again = bridgeBook();
    lore.addSince(again.id, { text: "Gone." });
    lore.deleteBook(again.bookId);
    expect(count()).toBe(0);
  });

  it("words the lines oldest first, each with its date where it has one", () => {
    begin();
    expect(sinceBlock([])).toBe("");
    expect(sinceBlock([{ text: " The door is red. ", since: "2026-03-03" }, { text: "The sign is down.", since: "" }, { text: "The well is dry.", since: "the dry summer" }])).toBe(
      [SINCE_HEAD, "- Since Tuesday 3 March 2026: The door is red.", "- The sign is down.", "- Since the dry summer: The well is dry."].join("\n"),
    );
  });

  it("is reached through the page's addresses: read with what memory says, added by hand or from a note, and taken away", async () => {
    begin();
    const entry = bridgeBook();
    const factId = note("The burn froze over.", "2026-01-10T08:00");
    const first = await call<{ touches: LoreTouch[]; since: LoreSince[] }>("GET", `/entries/${entry.id}/touches`);
    expect(first.json.touches.map((x) => x.factId)).toEqual([factId]);
    expect(first.json.since).toEqual([]);

    const byHand = await call<{ since: LoreSince[] }>("POST", `/entries/${entry.id}/since`, { text: "The footbridge was cut down.", since: "2026-03-01T09:00" });
    expect(byHand.status).toBe(200);
    expect(byHand.json.since).toMatchObject([{ text: "The footbridge was cut down.", since: "2026-03-01T09:00", factId: null, state: "told" }]);
    const fromNote = await call<{ since: LoreSince[] }>("POST", `/entries/${entry.id}/since`, { factId });
    expect(fromNote.json.since.map((x) => x.text)).toEqual(["The footbridge was cut down.", "The burn froze over."]);
    expect((await call<{ error: string }>("POST", `/entries/${entry.id}/since`, { factId })).status).toBe(400);
    expect((await call<{ error: string }>("POST", `/entries/${entry.id}/since`, { text: "" })).status).toBe(400);

    const after = await call<{ since: LoreSince[] }>("DELETE", `/since/${byHand.json.since[0]!.id}`);
    expect(after.json.since.map((x) => x.text)).toEqual(["The burn froze over."]);
    expect((await call<{ error: string }>("DELETE", "/since/99999")).status).toBe(404);

    // The switch is one of the world's ways of reading its books.
    const set = await call<LoreView>("PUT", "/settings", { sinceThen: true });
    expect(set.json.settings.sinceThen).toBe(true);
  });
});

describe("the addresses the page talks to", () => {
  const file = {
    entries: {
      "0": { ...blankSt(0), key: ["well"], comment: "The well", content: "The well is dry.", characterFilter: { isExclude: false, names: ["Nine Coins", "Somebody Else"], tags: [] } },
      "1": { ...blankSt(1), key: ["mill"], content: "The mill burned.", position: 4, depth: 6, extra: "kept" },
    },
  };

  async function upload(name: string, bytes: string, more = ""): Promise<{ status: number; json: { view: LoreView; book: LoreBookView; error?: string } }> {
    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/lore/import?name=${encodeURIComponent(name)}${more}`, {
      method: "POST",
      headers: { host: "localhost:42070", "content-type": "application/octet-stream" },
      body: bytes,
    });
    return { status: res.status, json: (await res.json()) as { view: LoreView; book: LoreBookView } };
  }

  it("bring a SillyTavern file in whole, say what differs, and send it back out as it came", async () => {
    begin();
    const res = await upload("Old Town.json", JSON.stringify(file));
    expect(res.status).toBe(200);
    const { book, entries, report } = res.json.book;
    expect(book).toMatchObject({ name: "Old Town", origin: "sillytavern", entryCount: 2, links: [{ kind: "world" }] });
    expect(report?.usedBy).toBe("It is in use for the whole world.");
    const notes = report?.notes.map((n) => n.text).join("\n") ?? "";
    expect(notes).toContain("1 entry sat at a depth inside the chat");
    expect(notes).toContain("1 entry is kept to characters who are nobody in this world: Somebody Else");
    // A name the file gave that is someone here became that person.
    expect(entries[0]).toMatchObject({ who: "only", whoIds: [personId(t.world, "Nine Coins")], whoMissing: ["Somebody Else"] });
    expect(entries[1]?.kept.join(" ")).toContain("6 deep inside the chat");
    const out = await api.request(`http://localhost/api/worlds/${t.world.id}/lore/books/${book.id}/export`, { headers: { host: "localhost:42070" } });
    expect(out.headers.get("content-disposition")).toBe('attachment; filename="Old Town.json"');
    expect(JSON.parse(await out.text())).toEqual(file);
  });

  it("put a card's book to use for the person who bears the card's name", async () => {
    begin();
    const card = { spec: "chara_card_v2", data: { name: "Nine Coins", character_book: { entries: [{ id: 0, keys: ["ledger"], content: "{{char}} keeps two ledgers.", enabled: true, insertion_order: 5, extensions: {} }] } } };
    const res = await upload("nine.json", JSON.stringify(card));
    expect(res.json.book.book).toMatchObject({ name: "Nine Coins", origin: "card", links: [{ kind: "person", id: personId(t.world, "Nine Coins") }] });
    expect(res.json.book.report?.usedBy).toContain("while Nine Coins is in the scene");
  });

  it("put a card's book to use for the person it is brought in for, whatever the card calls them", async () => {
    begin();
    const sam = personId(t.world, "Sam Calloway");
    const card = { spec: "chara_card_v2", data: { name: "Somebody Else", character_book: { name: "Their book", entries: [{ id: 0, keys: ["ledger"], content: "{{char}} keeps two ledgers.", enabled: true, insertion_order: 5, extensions: {} }] } } };
    const res = await upload("else.json", JSON.stringify(card), `&person=${sam}`);
    expect(res.json.book.book).toMatchObject({ name: "Their book", links: [{ kind: "person", id: sam }] });
    // Somebody who is nobody here is not a person a book can be for: the card's own name decides, and failing that the whole world.
    const stray = await upload("else.json", JSON.stringify(card), "&person=987654");
    expect(stray.json.book.book.links).toEqual([{ kind: "world" }]);
  });

  it("refuse a file that is larger than a book may be, whatever it says of its own size", async () => {
    begin();
    const big = new Uint8Array(LORE_LIMITS.fileBytes + 1).fill(32);
    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/lore/import?name=big.json`, {
      method: "POST",
      headers: { host: "localhost:42070", "content-type": "application/octet-stream", "content-length": "10" },
      body: big,
    });
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: string }).error).toContain("too large");
    expect(loreOf(t.world).listBooks()).toEqual([]);
  });

  it("refuse a file that is not a book, in plain words, and keep nothing of it", async () => {
    begin();
    const res = await upload("notes.json", JSON.stringify({ hello: 1 }));
    expect(res.status).toBe(400);
    expect(res.json.error).toMatch(/no entries/);
    expect(loreOf(t.world).listBooks()).toHaveLength(0);
  });

  it("make, change and remove books and entries", async () => {
    begin();
    const made = await call<{ view: LoreView; book: LoreBookView }>("POST", "/books", { name: "Harbour" });
    const bookId = made.json.book.book.id;
    expect(made.json.view.books.map((b) => b.name)).toEqual(["Harbour"]);
    expect((await call("POST", "/books", { name: "  " })).status).toBe(400);

    const withEntry = await call<{ entry: LoreEntry; book: LoreBookView }>("POST", `/books/${bookId}/entries`, {});
    const entryId = withEntry.json.entry.id;
    expect(withEntry.json.entry).toMatchObject({ title: "", enabled: true, place: "reply", order: 100, chance: 100 });

    // Saved as it is typed: one setting at a time, the rest left alone.
    await call("PATCH", `/entries/${entryId}`, { title: "Lanterns", keys: ["lantern", "lamp"] });
    const patched = await call<{ entry: LoreEntry }>("PATCH", `/entries/${entryId}`, { content: "They burn whale oil.", sticky: 3 });
    expect(patched.json.entry).toMatchObject({ title: "Lanterns", keys: ["lantern", "lamp"], content: "They burn whale oil.", sticky: 3 });
    expect(patched.json.entry.tokens).toBe(5);

    const linked = await call<{ book: LoreBookView }>("PATCH", `/books/${bookId}`, { links: [{ kind: "world" }, { kind: "person", id: 99999 }, { kind: "story", id: 99999 }] });
    expect(linked.json.book.book.links).toEqual([{ kind: "world" }]);

    const copied = await call<{ book: LoreBookView }>("POST", `/entries/${entryId}/copy`, {});
    expect(copied.json.book.entries).toHaveLength(2);
    const allOff = await call<{ book: LoreBookView }>("POST", `/books/${bookId}/all`, { enabled: false });
    expect(allOff.json.book.book.onCount).toBe(0);

    const gone = await call<{ book: LoreBookView }>("DELETE", `/entries/${entryId}`);
    expect(gone.json.book.entries).toHaveLength(1);
    const none = await call<LoreView>("DELETE", `/books/${bookId}`);
    expect(none.json.books).toEqual([]);
    expect((await call("GET", `/books/${bookId}`)).status).toBe(404);
  });

  it("change how books are read in this world", async () => {
    begin();
    const res = await call<LoreView>("PUT", "/settings", { scanDepth: 6, budget: 1200, wholeWords: false, nonsense: 1 });
    expect(res.json.settings).toMatchObject({ scanDepth: 6, budget: 1200, wholeWords: false, recursive: true });
  });

  it("try a line against the books without playing anything", async () => {
    begin();
    book("Harbour", [
      { title: "Lanterns", keys: ["lantern"], content: "They burn whale oil." },
      { title: "Fog", keys: ["lantern"], cooldown: 5, delay: 400, content: "Fog." },
    ]);
    const storyId = await startStory(t);
    const res = await call<LoreTry>("POST", "/try", { text: "I light the lantern.", storyId });
    expect(res.json.told.map((l) => [l.title, l.why])).toEqual([["Lanterns", 'The keyword "lantern" was said.']]);
    expect(res.json.held.map((l) => [l.title, l.why])).toEqual([["Fog", "It came up, and the story is not yet 400 messages long."]]);
    expect(res.json.meaning).toBe(false);
    // Nothing was played and nothing written down.
    expect(t.world.db.all("SELECT id FROM lore_told")).toHaveLength(0);
    const nowhere = await call<LoreTry>("POST", "/try", { text: "A lantern.", storyId: null });
    expect(nowhere.json.told).toHaveLength(1);
  });

  it("show what the newest reply was told", async () => {
    begin();
    book("Harbour", [{ title: "Lanterns", keys: ["lantern"], content: "They burn whale oil." }]);
    const storyId = await startStory(t);
    await say(storyId, "I light the lantern.");
    const view = (await call<LoreView>("GET", "")).json;
    expect(view.last).toMatchObject({ storyId, told: [{ how: "key", tokens: 5 }], tokens: 5 });
    expect(view.people.some((p) => p.name === "Nine Coins")).toBe(true);
    await say(storyId, "I sit.");
    expect((await call<LoreView>("GET", "")).json.last).toBeNull();
  });

  it("copy a book into another world, where it arrives in use for nothing", async () => {
    begin();
    const id = book("Harbour", [{ title: "Lanterns", keys: ["lantern"], who: "only", whoIds: [personId(t.world, "Nine Coins")], content: "They burn whale oil." }]);
    const other = t.worlds.create({ name: "Elsewhere", premise: "", style: "" });
    const res = await call<{ worldId: string; name: string; bookId: number }>("POST", `/books/${id}/copy`, { worldId: other.id });
    expect(res.json).toMatchObject({ worldId: other.id, name: "Harbour" });
    const there = loreOf(other);
    expect(there.listBooks()[0]).toMatchObject({ name: "Harbour", links: [] });
    // Nobody of that name lives there, so the name is kept for when someone does.
    expect(there.listEntries(res.json.bookId)[0]).toMatchObject({ who: "only", whoIds: [], whoMissing: ["Nine Coins"] });
  });

  it("show the memory notes that speak of what an entry is about", async () => {
    begin();
    const id = book("Harbour", [{ title: "Lanterns", keys: ["lantern"], content: "They burn whale oil." }]);
    const entry = loreOf(t.world).listEntries(id)[0]!;
    const note = (text: string): number =>
      t.world.memory.addFact({ storyId: null, sceneId: null, runId: null, messageId: null, text, about: [], aboutIds: [], knowerIds: [], quote: "", since: "", origin: "player" });
    note("The harbour lantern was smashed in the storm.");
    note("The kettle is blue.");
    const res = await call<{ touches: { text: string }[] }>("GET", `/entries/${entry.id}/touches`);
    expect(res.json.touches.map((x) => x.text)).toEqual(["The harbour lantern was smashed in the storm."]);
  });
});
