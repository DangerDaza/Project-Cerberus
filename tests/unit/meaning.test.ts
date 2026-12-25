// Search by meaning: finding a note by what it says when the question uses
// none of its words.
//
// These tests use a stand-in for the model. It knows a handful of made-up
// groups of words that mean the same ("dog", "terrier", "hound") and nothing
// else, which is enough to test everything around the model: that the word
// search is never overruled, that a reply is never held up or harmed, that
// fingerprints are kept with the world and made again when a note changes.
// How well a real model finds things is measured by `npm run meaning-test`.

import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Hono } from "hono";
import type { Fact, MeaningStatus } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { BUILTIN_MODELS, BuiltinEmbedder, ConnectionEmbedder, fingerprints, MeaningError, prefixesFor, StandInEmbedder, type Embedder } from "../../src/server/memory/embedder.ts";
import { Meaning } from "../../src/server/memory/fingerprints.ts";
import { alike, MEANING_RULE, standingOut, unit } from "../../src/server/memory/meaning.ts";
import { MEMORY_LINES, recall } from "../../src/server/memory/recall.ts";
import { Remote } from "../../src/server/remote/remote.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

// On a Windows disk each test that plays through the app takes three to five
// seconds (measured on the owner's PC), where a Linux one takes a tenth of
// that. The usual five seconds is too close to that to be a fair limit.
vi.setConfig({ testTimeout: 30_000 });

// ---- the arithmetic ---------------------------------------------------------------

describe("comparing fingerprints", () => {
  it("brings a fingerprint to length one, and leaves an empty one empty", () => {
    const v = unit([3, 4]);
    expect(v[0]).toBeCloseTo(0.6);
    expect(v[1]).toBeCloseTo(0.8);
    expect([...unit([0, 0])]).toEqual([0, 0]);
    expect([...unit([Number.NaN, 1])]).toEqual([0, 0]);
  });

  it("says how alike two are, and never compares fingerprints of different sizes", () => {
    expect(alike(unit([1, 0]), unit([1, 0]))).toBeCloseTo(1);
    expect(alike(unit([1, 0]), unit([0, 1]))).toBeCloseTo(0);
    expect(alike(unit([1, 0]), unit([1, 0, 0]))).toBe(0);
  });
});

describe("which notes stand out by meaning", () => {
  const ordinary = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [i + 1, 0.1 + (i % 5) * 0.01]);

  it("takes the note that is far closer than the rest, and none of the ordinary ones", () => {
    const closeness = new Map<number, number>([...ordinary(40), [99, 0.7]]);
    expect(standingOut(closeness, new Set())).toEqual([99]);
  });

  it("takes nothing when every note is about as close as every other", () => {
    expect(standingOut(new Map(ordinary(40)), new Set(), { lines: 6, standsOut: 3 })).toEqual([]);
    expect(standingOut(new Map([[1, 0.4], [2, 0.4], [3, 0.4]]), new Set())).toEqual([]);
  });

  it("leaves out what the word search already chose, but still judges against it", () => {
    const closeness = new Map<number, number>([...ordinary(40), [98, 0.7], [99, 0.69]]);
    expect(standingOut(closeness, new Set([98]))).toEqual([99]);
  });

  it("never takes more than the rule allows, closest first", () => {
    const closeness = new Map<number, number>([...ordinary(200), [301, 0.9], [302, 0.8], [303, 0.85]]);
    expect(standingOut(closeness, new Set(), { lines: 2, standsOut: 1.5 })).toEqual([301, 303]);
    expect(standingOut(closeness, new Set(), { lines: 0, standsOut: 1.5 })).toEqual([]);
  });

  it("has nothing to say about a single note", () => {
    expect(standingOut(new Map([[1, 0.9]]), new Set())).toEqual([]);
  });
});

// ---- beside the word search -------------------------------------------------------

function fact(id: number, text: string): Fact {
  return {
    id,
    text,
    about: [],
    foundBy: [],
    saidById: null,
    quest: "",
    questOf: null,
    aboutIds: [],
    knowerIds: [1],
    since: "2026-03-03T19:40",
    ended: null,
    pinned: false,
    origin: "notes",
    edited: false,
    removed: false,
    live: true,
    source: { storyId: 1, storyTitle: "Test", sceneSeq: 1, messageId: 1000 + id, turnId: 500 + id, quote: text },
    createdAt: "2026-12-24T00:00:00Z",
  };
}

describe("the word search with meaning beside it", () => {
  const things = ["canal", "collar", "poster", "towpath", "fence", "yard", "kettle", "plates", "shed", "ladder"];
  const record: Fact[] = [
    ...Array.from({ length: 60 }, (_, i) => fact(i + 1, `Someone stood by the ${things[i % things.length]} near the lock on day ${i + 1}.`)),
    fact(100, "Aldous Verne drove a milk float for twenty years."),
  ];
  const ask = { facts: record, storyId: 1, presentIds: [1], place: "", storyTime: "2026-03-09T10:00", contextText: "", inViewMessageIds: new Set<number>(), limit: MEMORY_LINES };
  const question = "What did the old man do for a living?";

  it("by words alone does not find a note that shares no word with the question", () => {
    const got = recall({ ...ask, recentText: question });
    expect(got.map((r) => r.fact.id)).not.toContain(100);
    expect(got.every((r) => r.by === "words")).toBe(true);
  });

  it("adds the note that stands out by meaning, marked as found that way", () => {
    const meaning = new Map<number, number>(record.map((f) => [f.id, f.id === 100 ? 0.62 : 0.1 + (f.id % 7) * 0.01]));
    const got = recall({ ...ask, recentText: question, meaning });
    expect(got.find((r) => r.fact.id === 100)?.by).toBe("meaning");
  });

  it("never takes away a note the words chose: everything they chose is still there, in its place", () => {
    const asked = "Who stood by the canal near the lock?";
    const words = recall({ ...ask, recentText: asked });
    expect(words.length).toBe(MEMORY_LINES);
    const meaning = new Map<number, number>(record.map((f) => [f.id, f.id === 100 ? 0.62 : 0.1 + (f.id % 7) * 0.01]));
    const both = recall({ ...ask, recentText: asked, meaning });
    const kept = both.filter((r) => r.by === "words");
    expect(kept.map((r) => r.fact.id)).toEqual(words.map((r) => r.fact.id));
    expect(both.length).toBeGreaterThan(MEMORY_LINES);
    expect(both.length).toBeLessThanOrEqual(MEMORY_LINES + MEANING_RULE.lines);
  });

  it("is exactly the word search when there is no closeness to go by", () => {
    const plain = recall({ ...ask, recentText: question });
    expect(recall({ ...ask, recentText: question, meaning: null })).toEqual(plain);
    expect(recall({ ...ask, recentText: question, meaning: new Map() })).toEqual(plain);
  });

  it("never brings back a note that is over, removed, or about to be reread anyway", () => {
    const meaning = new Map<number, number>(record.map((f) => [f.id, f.id === 100 ? 0.62 : 0.1]));
    const gone = record.map((f) => (f.id === 100 ? { ...f, removed: true } : f));
    expect(recall({ ...ask, facts: gone, recentText: question, meaning }).map((r) => r.fact.id)).not.toContain(100);
    const over = record.map((f) => (f.id === 100 ? { ...f, ended: { since: "2026-03-05T10:00", by: null } as unknown as Fact["ended"] } : f));
    expect(recall({ ...ask, facts: over, recentText: question, meaning }).map((r) => r.fact.id)).not.toContain(100);
    expect(recall({ ...ask, recentText: question, meaning, inViewMessageIds: new Set([1100]) }).map((r) => r.fact.id)).not.toContain(100);
  });
});

// ---- what makes the fingerprints --------------------------------------------------

describe("reading fingerprints out of a model's answer", () => {
  const tensor = (dims: number[], data: number[]) => ({ dims, data: Float32Array.from(data) });

  it("takes them ready-made when the model hands them over", () => {
    const got = fingerprints({ sentence_embedding: tensor([2, 2], [3, 4, 0, 5]) }, {}, 2);
    expect([...got[0]!].map((n) => Math.round(n * 10) / 10)).toEqual([0.6, 0.8]);
    expect([...got[1]!]).toEqual([0, 1]);
  });

  it("otherwise averages over the pieces of each text, leaving the padding out", () => {
    // Two texts of three pieces, two numbers each. The second text's last piece is padding.
    const hidden = tensor([2, 3, 2], [1, 0, 1, 0, 1, 0, /* second */ 0, 2, 0, 2, 50, 50]);
    const mask = { dims: [2, 3], data: BigInt64Array.from([1n, 1n, 1n, 1n, 1n, 0n]) };
    const got = fingerprints({ last_hidden_state: hidden }, { attention_mask: mask }, 2);
    expect([...got[0]!]).toEqual([1, 0]);
    expect([...got[1]!]).toEqual([0, 1]);
  });

  it("says so when the answer is in no form it knows", () => {
    expect(() => fingerprints({}, {}, 1)).toThrow(MeaningError);
  });
});

describe("the stand-in for a model", () => {
  it("puts words of one made-up group close together and unrelated words apart", async () => {
    const e = new StandInEmbedder();
    const [terrier, kettle] = await e.notes(["The neighbour keeps a terrier.", "The kettle is blue."]);
    const q = await e.question("Where did that hound go?");
    expect(alike(q, terrier!)).toBeGreaterThan(0.3);
    expect(alike(q, kettle!)).toBeLessThan(0.1);
  });
});

describe("what a model expects in front of a question", () => {
  it("knows the models that need something, by a piece of their name", () => {
    expect(prefixesFor("nomic-embed-text:latest")).toEqual({ question: "search_query: ", note: "search_document: " });
    expect(prefixesFor("mxbai-embed-large").question).toBe("Represent this sentence for searching relevant passages: ");
    expect(prefixesFor("mxbai-embed-large").note).toBe("");
  });

  it("puts nothing in front for a model it does not know", () => {
    expect(prefixesFor("some-new-model")).toEqual({ question: "", note: "" });
  });
});

describe("fingerprints through a connection", () => {
  let server: Server | undefined;
  const heard: { url: string; auth: string; body: { model: string; input: string[] } }[] = [];

  async function service(answer: (input: string[]) => { status: number; body: unknown }): Promise<string> {
    heard.length = 0;
    server = createServer((req, res) => {
      let raw = "";
      req.on("data", (c: Buffer) => (raw += c.toString()));
      req.on("end", () => {
        const body = JSON.parse(raw) as { model: string; input: string[] };
        heard.push({ url: req.url ?? "", auth: req.headers.authorization ?? "", body });
        const a = answer(body.input);
        res.writeHead(a.status, { "content-type": "application/json" });
        res.end(JSON.stringify(a.body));
      });
    });
    await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  }

  afterEach(async () => {
    await new Promise<void>((done) => (server ? server.close(() => done()) : done()));
    server = undefined;
  });

  it("asks the service the OpenAI way, with the model's own words in front, and reads the answer in order", async () => {
    // Answered out of order on purpose: the index says which is which.
    const base = await service((input) => ({ status: 200, body: { data: input.map((_, i) => ({ index: i, embedding: [i + 1, 0] })).reverse() } }));
    const e = new ConnectionEmbedder({ name: "Local", baseUrl: base, apiKey: "sk-secret-key", model: "nomic-embed-text" });
    const notes = await e.notes(["first note", "second note"]);
    expect(notes).toHaveLength(2);
    expect([...notes[0]!]).toEqual([1, 0]);
    await e.question("what was said");
    expect(heard[0]!.url).toBe("/v1/embeddings");
    expect(heard[0]!.auth).toBe("Bearer sk-secret-key");
    expect(heard[0]!.body).toEqual({ model: "nomic-embed-text", input: ["search_document: first note", "search_document: second note"] });
    expect(heard[1]!.body.input).toEqual(["search_query: what was said"]);
    expect(e.id).toBe(`connection:${base}:nomic-embed-text`);
  });

  it("says in plain words what went wrong, and never shows the key", async () => {
    const base = await service(() => ({ status: 401, body: { error: "bad key sk-secret-key" } }));
    const e = new ConnectionEmbedder({ name: "Local", baseUrl: base, apiKey: "sk-secret-key", model: "m" });
    const err = await e.question("x").catch((x: unknown) => x);
    expect(err).toBeInstanceOf(MeaningError);
    expect((err as Error).message).toContain("HTTP 401");
    expect((err as Error).message).not.toContain("sk-secret-key");
  });

  it("refuses an answer that is not a fingerprint for every text", async () => {
    const base = await service(() => ({ status: 200, body: { data: [] } }));
    const e = new ConnectionEmbedder({ name: "Local", baseUrl: base, apiKey: "", model: "m" });
    await expect(e.notes(["a"])).rejects.toThrow(/form Cerberus does not know/);
  });

  it("says so when the service cannot be reached", async () => {
    const e = new ConnectionEmbedder({ name: "Local", baseUrl: "http://127.0.0.1:9/v1", apiKey: "", model: "m" });
    await expect(e.question("x")).rejects.toThrow(/could not be reached/);
  });
});

describe("the built-in model", () => {
  it("is not there until it has been downloaded, and is never fetched by being used", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cerberus-models-"));
    try {
      const e = new BuiltinEmbedder({ model: BUILTIN_MODELS[0]!, modelsDir: dir });
      expect(e.downloaded()).toBe(false);
      await expect(e.question("x")).rejects.toThrow(MeaningError);
      expect(existsSync(join(dir, BUILTIN_MODELS[0]!.id))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("counts as downloaded only when every one of its files is there, wherever a download or a hand put them", () => {
    for (const model of BUILTIN_MODELS) {
      for (const under of [model.revision, ""]) {
        const dir = mkdtempSync(join(tmpdir(), "cerberus-models-"));
        try {
          const e = new BuiltinEmbedder({ model, modelsDir: dir });
          const base = join(dir, model.id, under);
          // A download that was cut short: every file but the last.
          for (const f of model.files.slice(0, -1)) {
            mkdirSync(dirname(join(base, f)), { recursive: true });
            writeFileSync(join(base, f), "x");
          }
          expect(e.downloaded()).toBe(false);
          expect(e.folder()).toBeNull();
          mkdirSync(dirname(join(base, model.files.at(-1)!)), { recursive: true });
          writeFileSync(join(base, model.files.at(-1)!), "x");
          expect(e.downloaded()).toBe(true);
          expect(e.folder()).toBe(base);
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }
    }
  });

  it("names what made a fingerprint by model, version and form, so two kinds are never mixed", () => {
    const ids = BUILTIN_MODELS.map((m) => new BuiltinEmbedder({ model: m, modelsDir: "/nowhere" }).id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toMatch(/^builtin:.+@[0-9a-f]{8}:(fp32|q8)$/);
  });

  // The real thing, for whoever has a model on disk: CERBERUS_TEST_MODELS=<folder> npm test
  // Every model found in that folder is tried, whether a download put it there or a hand did.
  const models = process.env.CERBERUS_TEST_MODELS;
  it.skipIf(!models)("finds by meaning with a real model", async () => {
    const there = BUILTIN_MODELS.map((model) => new BuiltinEmbedder({ model, modelsDir: models! })).filter((e) => e.downloaded());
    expect(there.length).toBeGreaterThan(0);
    for (const e of there) {
      const [signalman, kettle] = await e.notes(["He was a signalman on the railway for thirty years.", "The kettle in the kitchen is blue."]);
      const q = await e.question("What work did he do before he retired?");
      expect(alike(q, signalman!), e.model.id).toBeGreaterThan(alike(q, kettle!));
    }
  });
});

// ---- in the app -------------------------------------------------------------------

let t: TestApp;
afterEach(() => t?.cleanup());

function begin(opts: { embedder?: Embedder; waitMs?: number; modelsDir?: string } = { embedder: new StandInEmbedder() }): void {
  t = makeTestApp(opts);
  t.connect({});
}

function switchOn(): void {
  t.app.setMeaning({ ...t.app.getMeaning(), enabled: true });
}

async function say(storyId: number, text: string, opts: { unprepared?: boolean } = {}): Promise<void> {
  if (!opts.unprepared) await t.play.prepare(t.world, storyId, { action: "send", text, note: "" });
  t.play.send(t.world, storyId, { text, note: "" });
  await t.play.settled(t.world, storyId);
  await t.play.meaning.settled();
}

async function nextScene(storyId: number, place: string, storyTime: string): Promise<void> {
  t.play.endScene(t.world, storyId, { scene: { place, storyTime, weather: "" }, castIds: [personId(t.world, "Nine Coins")] });
  await t.play.settled(t.world, storyId);
}

function memoryBlock(storyId: number): string {
  const state = t.play.getState(t.world, storyId);
  const last = state.messages.filter((m) => m.role === "narrator").at(-1)!;
  const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
  const all = [...view.system.map((p) => p.text), ...view.messages.flatMap((m) => m.parts.map((p) => p.text))].join("\n");
  // The rules name the block too, so take the block itself: the last one, on lines of its own.
  const at = all.lastIndexOf("<memory>\n");
  return at < 0 ? "" : all.slice(at, all.indexOf("</memory>", at) + "</memory>".length);
}

/** A story with a handful of notes from scenes that are no longer sent word for word. */
async function storyWithOldNotes(): Promise<number> {
  const storyId = await startStory(t);
  await say(storyId, "The neighbour keeps a terrier called Pip. The kettle is blue. The gate squeaks at night. The shed roof leaks. The lamp on the stairs flickers.");
  await say(storyId, "The rent is due on Friday. The bus stops at the corner. The cellar smells of damp. The clock runs slow.");
  await nextScene(storyId, "The yard", "2026-03-04T08:00");
  await nextScene(storyId, "The back lane", "2026-03-05T08:00");
  await nextScene(storyId, "The corner shop", "2026-03-06T08:00");
  return storyId;
}

function rowsSaved(): number {
  const has = t.world.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'fact_meaning'")!.n;
  return has === 0 ? -1 : t.world.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM fact_meaning")!.n;
}

describe("search by meaning while playing", () => {
  it("is off until switched on: nothing is fingerprinted, nothing is added to a world's file, replies go by words", async () => {
    begin();
    const storyId = await storyWithOldNotes();
    await say(storyId, "Where did that hound go?");
    expect(memoryBlock(storyId)).not.toContain("terrier");
    expect(rowsSaved()).toBe(-1);
    expect(t.play.meaning.service()).toEqual({ state: "off", detail: "Search by meaning is switched off." });
  });

  it("switched on, hands the narrator a note that shares no word with what was said", async () => {
    begin();
    switchOn();
    const storyId = await storyWithOldNotes();
    await say(storyId, "Where did that hound go?");
    expect(memoryBlock(storyId)).toContain("- The neighbour keeps a terrier called Pip.");
    // And not everything: the notes about nothing of the kind stay out.
    expect(memoryBlock(storyId)).not.toContain("kettle");
    expect(t.play.meaning.service().state).toBe("on");
    expect((await t.play.meaning.status()).last).toMatchObject({ inTime: true, used: true, added: 1 });
  });

  it("keeps a fingerprint for every note in the world's own file, and makes none twice", async () => {
    let made = 0;
    const inner = new StandInEmbedder();
    const counting: Embedder = {
      id: inner.id,
      notes: (texts) => {
        made += texts.length;
        return inner.notes(texts);
      },
      question: (text) => inner.question(text),
    };
    begin({ embedder: counting });
    switchOn();
    const storyId = await storyWithOldNotes();
    const notes = t.world.memory.listFacts().length;
    expect(notes).toBeGreaterThanOrEqual(9);
    expect(rowsSaved()).toBe(notes);
    expect(made).toBe(notes);
    expect(t.play.meaning.coverage(t.world)).toEqual({ notes, ready: notes });

    // Asked again, and after the app has forgotten what it held in memory: read back from the file, not made again.
    t.play.meaning.forget(t.world.id);
    await t.play.meaning.catchUp(t.world);
    await say(storyId, "Where did that hound go?");
    expect(memoryBlock(storyId)).toContain("terrier");
    expect(made).toBe(t.world.memory.listFacts().length);
  });

  it("fingerprints a note again when its words are changed by hand", async () => {
    begin();
    switchOn();
    const storyId = await storyWithOldNotes();
    const kettle = t.world.memory.listFacts().find((f) => f.text.includes("kettle"))!;
    const before = t.world.db.get<{ of_text: string }>("SELECT of_text FROM fact_meaning WHERE fact_id = ?", kettle.id)!.of_text;
    t.world.memory.updateFact(kettle.id, { text: "The old spaniel sleeps by the stove.", about: kettle.about, aboutIds: kettle.aboutIds, knowerIds: kettle.knowerIds, since: kettle.since, pinned: kettle.pinned });
    await t.play.meaning.catchUp(t.world);
    const after = t.world.db.get<{ of_text: string }>("SELECT of_text FROM fact_meaning WHERE fact_id = ?", kettle.id)!.of_text;
    expect(after).not.toBe(before);
    await say(storyId, "Where did that hound go?");
    expect(memoryBlock(storyId)).toContain("spaniel");
  });

  it("never compares fingerprints made by two different models: a change of model starts over", async () => {
    begin({ modelsDir: undefined });
    const connection = t.app.listConnections()[0]!;
    t.app.setMeaning({ enabled: true, engine: "connection", builtinModel: "", connectionId: connection.id, connectionModel: "" });
    const storyId = await storyWithOldNotes();
    const notes = t.world.memory.listFacts().length;
    expect(t.world.db.all<{ made_by: string }>("SELECT DISTINCT made_by FROM fact_meaning").map((r) => r.made_by)).toEqual(["standin:1"]);

    // Another engine: one that is not there. What the first one made is of no use to it.
    t.app.setMeaning({ ...t.app.getMeaning(), engine: "builtin" });
    await say(storyId, "Where did that hound go?");
    expect(memoryBlock(storyId)).not.toContain("terrier");
    expect(t.play.meaning.service().state).toBe("failed");

    // Back to the first: its fingerprints are still in the file.
    t.app.setMeaning({ ...t.app.getMeaning(), engine: "connection" });
    expect(t.play.meaning.coverage(t.world).ready).toBe(notes);
  });

  it("a reply asked for without getting ready first simply goes by its words", async () => {
    begin();
    switchOn();
    const storyId = await storyWithOldNotes();
    await say(storyId, "Where did that hound go?", { unprepared: true });
    expect(memoryBlock(storyId)).not.toContain("terrier");
    const state = t.play.getState(t.world, storyId);
    expect(state.messages.at(-1)!.role).toBe("narrator");
    expect(state.messages.at(-1)!.text.length).toBeGreaterThan(0);
  });

  it("does not wait for a slow model: the reply starts by words alone, and the next one has it", async () => {
    const inner = new StandInEmbedder();
    let delay = 300;
    const slow: Embedder = {
      id: inner.id,
      notes: (texts) => inner.notes(texts),
      question: (text) => new Promise((done) => setTimeout(() => done(inner.question(text)), delay)),
    };
    begin({ embedder: slow, waitMs: 30 });
    switchOn();
    const storyId = await storyWithOldNotes();
    const started = performance.now();
    await t.play.prepare(t.world, storyId, { action: "send", text: "Where did that hound go?", note: "" });
    expect(performance.now() - started).toBeLessThan(250);
    t.play.send(t.world, storyId, { text: "Where did that hound go?", note: "" });
    await t.play.settled(t.world, storyId);
    expect(memoryBlock(storyId)).not.toContain("terrier");
    expect((await t.play.meaning.status()).last).toMatchObject({ inTime: false, used: false });

    // Another version of the same reply, a moment later: the fingerprint has arrived by now.
    await new Promise((done) => setTimeout(done, 350));
    delay = 0;
    await t.play.prepare(t.world, storyId, { action: "regenerate" });
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(memoryBlock(storyId)).toContain("terrier");
  });

  it("a model that fails never stops or harms a reply, and Settings says what went wrong", async () => {
    const broken: Embedder = {
      id: "broken:1",
      notes: () => Promise.reject(new MeaningError("The model fell over.")),
      question: () => Promise.reject(new MeaningError("The model fell over.")),
    };
    begin({ embedder: broken });
    switchOn();
    const storyId = await storyWithOldNotes();
    await say(storyId, "Where did that hound go?");
    const state = t.play.getState(t.world, storyId);
    expect(state.messages.at(-1)!.variant?.status).toBe("done");
    expect(t.play.meaning.service()).toEqual({ state: "failed", detail: "The model fell over." });
  });

  it("works for Continue and for another version of a reply as well", async () => {
    begin();
    switchOn();
    const storyId = await storyWithOldNotes();
    await say(storyId, "Where did that hound go?");
    await t.play.prepare(t.world, storyId, { action: "regenerate" });
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(memoryBlock(storyId)).toContain("terrier");

    // Continue answers to the narrator's own last reply, and to the private note beside it.
    // What it finds there depends on that reply, so the test only checks that it had fingerprints to go by.
    await t.play.prepare(t.world, storyId, { action: "continue", note: "Bring the puppy back into it." });
    expect((await t.play.meaning.status()).last?.used).toBe(false);
    t.play.continueStory(t.world, storyId, { note: "Bring the puppy back into it." });
    await t.play.settled(t.world, storyId);
    expect((await t.play.meaning.status()).last).toMatchObject({ inTime: true, used: true });
  });

  it("getting ready never throws, whatever it is asked", async () => {
    begin();
    switchOn();
    await expect(t.play.prepare(t.world, 999, { action: "send", text: "x", note: "" })).resolves.toBeUndefined();
    const storyId = await startStory(t);
    await expect(t.play.prepare(t.world, storyId, { action: "send", text: "", note: "" })).resolves.toBeUndefined();
    await expect(t.play.prepare(t.world, storyId, { action: "regenerate" })).resolves.toBeUndefined();
  });

  it("travels with a backup of the world, and a world without it opens as it always did", async () => {
    begin();
    switchOn();
    await storyWithOldNotes();
    const notes = t.world.memory.listFacts().length;
    const restored = t.worlds.restore(t.worlds.backup(t.world.id)!.bytes);
    expect(t.play.meaning.coverage(restored)).toEqual({ notes, ready: notes });
  });
});

describe("search by meaning in Settings", () => {
  let api: Hono;
  async function call<T>(method: string, path: string, body?: unknown, app: Hono = api): Promise<{ status: number; json: T }> {
    const res = await app.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  }
  function serve(opts: Parameters<typeof makeTestApp>[0] = {}): void {
    t = makeTestApp(opts);
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  }

  it("starts switched off, and lists the models it could use with their size and licence", async () => {
    serve();
    const { json } = await call<MeaningStatus>("GET", "/api/meaning");
    expect(json.job).toEqual({ enabled: false, engine: "builtin", builtinModel: "", connectionId: null, connectionModel: "" });
    expect(json.state).toBe("off");
    expect(json.models.length).toBeGreaterThan(0);
    for (const m of json.models) {
      expect(m.megabytes).toBeGreaterThan(0);
      expect(m.licence).not.toBe("");
      expect(m.downloaded).toBe(false);
    }
  });

  it("switched on with no model downloaded, says so instead of pretending to work", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cerberus-models-"));
    try {
      serve({ modelsDir: dir });
      const { json } = await call<MeaningStatus>("PUT", "/api/meaning", { enabled: true, engine: "builtin", builtinModel: "", connectionId: null, connectionModel: "" });
      expect(json.job.enabled).toBe(true);
      expect(json.state).toBe("failed");
      expect(json.detail).toContain("has not been downloaded yet");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("can use a connection in place of the built-in model, and says why Claude cannot be one", async () => {
    serve();
    const standin = t.app.listConnections()[0]!;
    const on = await call<MeaningStatus>("PUT", "/api/meaning", { enabled: true, engine: "connection", connectionId: standin.id, connectionModel: "" });
    expect(on.json.state).toBe("starting");
    const claude = t.app.createConnection({ name: "Claude", kind: "anthropic", baseUrl: "", apiKey: "k", defaultModel: "", refusalFallback: false });
    const no = await call<MeaningStatus>("PUT", "/api/meaning", { enabled: true, engine: "connection", connectionId: claude.id, connectionModel: "x" });
    expect(no.json.state).toBe("failed");
    expect(no.json.detail).toContain("Claude offers no fingerprints");
    expect((await call("PUT", "/api/meaning", { enabled: true, engine: "connection", connectionId: 999 })).status).toBe(404);
  });

  it("forgets a connection that is deleted", async () => {
    serve();
    const standin = t.app.listConnections()[0]!;
    await call("PUT", "/api/meaning", { enabled: true, engine: "connection", connectionId: standin.id, connectionModel: "" });
    t.app.deleteConnection(standin.id);
    expect(t.app.getMeaning().connectionId).toBeNull();
    expect(t.play.meaning.service().state).toBe("failed");
  });

  it("the Memory page's search box is told which notes are close in meaning, and nothing while it is off", async () => {
    serve({ embedder: new StandInEmbedder() });
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "The neighbour keeps a terrier called Pip. The kettle is blue. The gate squeaks at night. The shed roof leaks. The lamp on the stairs flickers.", note: "" });
    await t.play.settled(t.world, storyId);
    const ask = (text: string) => call<{ on: boolean; ids: number[] }>("POST", `/api/worlds/${t.world.id}/memory/alike`, { text });

    expect((await ask("Where did that hound go?")).json).toEqual({ on: false, ids: [] });
    expect(rowsSaved()).toBe(-1);

    switchOn();
    const terrier = t.world.memory.listFacts().find((f) => f.text.includes("terrier"))!;
    expect((await ask("Where did that hound go?")).json).toEqual({ on: true, ids: [terrier.id] });
    // Too little typed to mean anything, and a question close to nothing.
    expect((await ask("ho")).json.ids).toEqual([]);
    expect((await ask("Seventeen purple umbrellas.")).json.ids).toEqual([]);
    // A note that was removed can still be found: the page decides what it shows.
    t.world.memory.removeFact(terrier.id);
    expect((await ask("Where did that hound go?")).json.ids).toEqual([terrier.id]);
  });

  it("downloads only a model it knows, only into its own folder, and never from another device", async () => {
    serve();
    // Started without a folder for models: nothing can be fetched.
    expect((await call<{ error: string }>("POST", "/api/meaning/download", { model: BUILTIN_MODELS[0]!.id })).json.error).toContain("without a folder for models");
    expect((await call<{ error: string }>("POST", "/api/meaning/download", { model: "someone/else" })).status).toBe(400);
    const outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote: new Remote(t.app), door: "outside" });
    const res = await outside.request("http://localhost/api/meaning/download", {
      method: "POST",
      headers: { host: "localhost:42071", "content-type": "application/json" },
      body: JSON.stringify({ model: BUILTIN_MODELS[0]!.id }),
    });
    expect([401, 403]).toContain(res.status);
  });
});

describe("the service by itself", () => {
  it("answers nothing for a text it was never asked to get ready", async () => {
    begin();
    switchOn();
    const storyId = await storyWithOldNotes();
    const meaning = new Meaning(t.app, { embedder: new StandInEmbedder() });
    expect(meaning.closeness(t.world, "Where did that hound go?")).toBeNull();
    await meaning.prepare(t.world, "Where did that hound go?");
    const closeness = meaning.closeness(t.world, "Where did that hound go?")!;
    const terrier = t.world.memory.listFacts().find((f) => f.text.includes("terrier"))!;
    expect(closeness.get(terrier.id)).toBeGreaterThan(0.3);
    expect(meaning.closeness(t.world, "Something else entirely.")).toBeNull();
    expect(storyId).toBeGreaterThan(0);
  });
});
