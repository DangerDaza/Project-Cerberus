// Story intros: read from a file, kept by a world, and opened with. And the
// lorebooks set to a story. Every card and book here is made up.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { LoreView } from "../../src/shared/lore.ts";
import { INTRO_LIMITS, introWords, readIntroFile, type Intro } from "../../src/shared/stintro.ts";
import type { PlayState, WorldDetail } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { loreOf } from "../../src/server/lore/loredb.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const card = readFileSync(new URL("../fixtures/sillytavern/Mira Holt.json", import.meta.url));
const bytes = (v: unknown): Uint8Array => new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));
const readOk = (b: Uint8Array, name = "x.json") => {
  const r = readIntroFile(b, name);
  if (!r.ok) throw new Error(r.why);
  return r;
};

describe("reading intros from a file", () => {
  it("takes a card's first message and every other one, as written", () => {
    const { intros } = readOk(card);
    expect(intros.map((i) => i.title)).toEqual(["Mira Holt, intro 1", "Mira Holt, intro 2", "Mira Holt, intro 3"]);
    expect(intros.every((i) => i.from === "Mira Holt")).toBe(true);
    expect(intros[0]!.text).toContain("{{user}}");
  });

  it("takes a text file as one intro, named after the file", () => {
    expect(readOk(bytes("Rain on the pier.\r\n\r\nNobody waits."), "The_pier.txt").intros).toEqual([{ title: "The pier", text: "Rain on the pier.\n\nNobody waits.", from: "" }]);
  });

  it("says what a wrong file is, and never throws", () => {
    const why = (b: Uint8Array): string => {
      const r = readIntroFile(b, "x");
      return r.ok ? "" : r.why;
    };
    expect(why(bytes({ entries: {} }))).toContain("lorebook");
    expect(why(bytes({ spec: "chara_card_v2", data: { name: "Ada", first_mes: " " } }))).toContain("no first message");
    expect(why(bytes(""))).toContain("empty");
    expect(why(new Uint8Array([1, 2, 0, 255, 254]))).toContain("not plain text");
  });

  it("cuts one that is too long and says so, and names marks nobody fills in", () => {
    const { intros, said } = readOk(bytes(`{{random::a::b}} ${"a".repeat(INTRO_LIMITS.text)}`), "long.txt");
    expect(intros[0]!.text).toHaveLength(INTRO_LIMITS.text);
    expect(said.join(" ")).toContain("cut there");
    expect(said.join(" ")).toContain("{{random}}");
  });
});

describe("an intro's words", () => {
  const intro = { title: "", from: "Mira Holt", text: '{{char}} looks up.\n\n"Late again, {{user}}."' };
  it("fills in the names, and gives the card's own character their lines when they live here", () => {
    expect(introWords(intro, { playerName: "Sam", people: ["Sam", "Mira Holt"] })).toBe('Mira Holt looks up.\n\n[Mira Holt] "Late again, Sam."');
    expect(introWords(intro, { playerName: "Sam", people: ["Sam"] })).toBe('Mira Holt looks up.\n\n"Late again, Sam."');
  });
  it("never has the player's own character speak a quote for them", () => {
    expect(introWords(intro, { playerName: "Mira Holt", people: ["Mira Holt"] })).not.toContain("[");
  });
});

describe("in a world", () => {
  let t: TestApp;
  let api: Hono;
  beforeEach(() => {
    t = makeTestApp();
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  });
  afterEach(() => t.cleanup());

  const ask = async <T>(method: string, path: string, body?: unknown, status = 200): Promise<T> => {
    const res = await api.request(`/api/worlds/${t.world.id}${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : body instanceof Uint8Array ? new Blob([body as BlobPart]) : JSON.stringify(body) });
    expect(res.status, await res.clone().text()).toBe(status);
    return (await res.json()) as T;
  };
  const add = (intros: unknown) => ask<{ added: Intro[]; had: Intro[]; world: WorldDetail }>("POST", "/intros", { intros });
  const sam = () => t.world.listPeople().find((p) => p.role === "player")!;
  const begin = async (more: Record<string, unknown>): Promise<number> =>
    (await ask<{ storyId: number }>("POST", "/stories", { title: "The inn", playerId: sam().id, scene: { place: "The inn", storyTime: "", weather: "" }, castIds: [], opening: "", ...more })).storyId;
  const versions = (storyId: number): string[] => {
    const m = t.world.listMessages(storyId).find((x) => x.role === "narrator")!;
    return t.world.listVariants(m.id).map((v) => v.text);
  };

  it("keeps a list: adding, not adding twice, changing, deleting", async () => {
    const first = await add(readOk(card).intros);
    expect(first.added).toHaveLength(3);
    expect(new Set(first.added.map((i) => i.set)).size).toBe(1);
    const again = await add(readOk(card).intros);
    expect([again.added.length, again.had.length, again.world.intros.length]).toEqual([0, 3, 3]);
    const id = first.added[0]!.id;
    expect((await ask<WorldDetail>("PUT", `/intros/${id}`, { title: "By the ledger", text: "Changed." })).intros[0]).toMatchObject({ title: "By the ledger", text: "Changed.", from: "Mira Holt" });
    expect((await ask<WorldDetail>("DELETE", `/intros/${id}`)).intros).toHaveLength(2);
    // A number is never given out a second time.
    const last = Math.max(...first.added.map((i) => i.id));
    await ask("DELETE", `/intros/${last}`);
    expect((await add([{ title: "", text: "New." }])).added[0]!.id).toBeGreaterThan(last);
    await ask("DELETE", `/intros/${id}`, undefined, 404);
    await ask("POST", "/intros", { intros: [{ title: "x", text: " " }] }, 400);
  });

  it("opens a story word for word with no AI connected, the picked one first and its others as versions", async () => {
    const { added } = await add(readOk(card).intros);
    const storyId = await begin({ introId: added[1]!.id });
    const words = versions(storyId);
    expect(words).toHaveLength(3);
    expect(words[0]).toBe("The ledger is shut when you come in.");
    expect(words.join("\n")).toContain(`You are late, ${sam().name}`);
    expect(words.join("\n")).not.toContain("{{");
    const state = await ask<PlayState>("GET", `/stories/${storyId}`);
    const reply = state.messages.find((m) => m.role === "narrator")!;
    expect(reply.text).toBe(words[0]);
    // Another of them can be switched to.
    t.play.chooseVariant(t.world, storyId, reply.id, 1);
    expect(t.world.getMessage(reply.id)!.text).toBe(words[1]);
  });

  it("tells the narrator the opening once, as the first reply, and hands it over whole when it is to be written anew", async () => {
    t.connect({});
    const { added } = await add([{ title: "Pier", text: "Rain on the pier, and one lamp lit." }]);
    const storyId = await begin({ introId: added[0]!.id });
    const promptOf = (): string => {
      const m = t.world.listMessages(storyId).filter((x) => x.role === "narrator").at(-1)!;
      return JSON.stringify(t.play.promptView(t.world, storyId, m.id, t.world.listVariants(m.id).at(-1)!.id));
    };
    t.play.send(t.world, storyId, { text: "I walk out on it.", note: "" });
    await t.play.settled(t.world, storyId);
    expect(promptOf().split("one lamp lit").length - 1).toBe(1);
    t.play.undo(t.world, storyId);
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(promptOf()).toContain("Begin the story here. Rain on the pier, and one lamp lit.");
    expect(versions(storyId)).toHaveLength(2);
  });

  it("refuses an intro that is gone, and leaves no story behind", async () => {
    const before = t.world.listStories().length;
    await ask("POST", "/stories", { title: "x", playerId: sam().id, scene: {}, castIds: [], opening: "", introId: 99 }, 404);
    expect(t.world.listStories()).toHaveLength(before);
  });

  it("has a book on for the story it was set to and for no other, from the first reply on", async () => {
    const lore = loreOf(t.world);
    const book = lore.createBook({ name: "The well", links: [] });
    lore.createEntry(book.id, { title: "Well", content: "The well hums.", always: true });
    lore.updateBook(book.id, { enabled: false });
    const one = await begin({ bookIds: [book.id] });
    const two = await begin({});
    expect(lore.requireBook(book.id)).toMatchObject({ enabled: true, links: [{ kind: "story", id: one }] });
    expect(lore.activeEntries(one, []).length).toBe(1);
    expect(lore.activeEntries(two, []).length).toBe(0);

    const kept = lore.createBook({ name: "Mine", links: [{ kind: "person", id: sam().id }] });
    await ask<LoreView>("PUT", `/lore/stories/${two}`, { bookIds: [kept.id, book.id] });
    await ask<LoreView>("PUT", `/lore/stories/${two}`, { bookIds: [book.id] });
    expect(lore.requireBook(kept.id).links).toEqual([{ kind: "person", id: sam().id }]);
    expect(lore.requireBook(book.id).links).toHaveLength(2);
    // Switched off, it is not on, and saving the others does not take its place away.
    lore.updateBook(book.id, { enabled: false });
    await ask<LoreView>("PUT", `/lore/stories/${two}`, { bookIds: [] });
    expect(lore.requireBook(book.id).links).toHaveLength(2);
    await ask("PUT", "/lore/stories/999", { bookIds: [] }, 404);
  });

  it("brings a lorebook in for one story, and not for the whole world", async () => {
    const file = bytes({ entries: { "0": { uid: 0, key: ["bell"], content: "No clapper.", comment: "Bell" } } });
    const storyId = await begin({});
    const links = async (q: string) => (await ask<{ book: { book: { links: unknown[] } } }>("POST", `/lore/import?name=a.json${q}`, file)).book.book.links;
    expect(await links("")).toEqual([{ kind: "world" }]);
    expect(await links(`&story=${storyId}`)).toEqual([{ kind: "story", id: storyId }]);
    expect(await links("&story=new")).toEqual([]);
    await ask("POST", "/lore/import?name=a.json&story=999", file, 404);
  });
});
