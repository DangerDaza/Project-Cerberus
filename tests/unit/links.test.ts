// The web of a world: links between people, places, factions and things, read
// from replies and from a world's own pages; what the narrator is told of
// them; who would want an answer for a death; and what someone or somewhere
// has been through.

import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { allBonds, bondsIn, listFactions, removeBond, whoHas } from "../../src/server/links/bonds.ts";
import { deathViews } from "../../src/server/links/deaths.ts";
import { getLinks, getThings, linkByHand, linkLines, personPast, placePast, revengePlot, setLinks, setThings, sentenceOf, visited, visitedPast, syncPacks, webView, workOut } from "../../src/server/links/web.ts";
import { whoTalks } from "../../src/server/links/near.ts";
import { loreOf } from "../../src/server/lore/loredb.ts";
import { listPlots } from "../../src/server/rules/plots.ts";
import type { PersonInput } from "../../src/shared/types.ts";
import type { WebView } from "../../src/shared/links.ts";
import { setGoods } from "../../src/server/rulebook/goods.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { recordsIn } from "../helpers/held.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const SAM = "Sam Calloway";
const SARAH = "Sarah";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  standinHeard.length = 0;
});
afterEach(() => t.cleanup());

const id = (name: string): number => personId(t.world, name);
const add = (name: string, more: Partial<PersonInput> = {}): number =>
  t.world.createPerson({ name, role: "cast", summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "", ...more }).id;
const say = async (storyId: number, text: string): Promise<void> => {
  t.play.send(t.world, storyId, { text, note: "" });
  await t.play.settled(t.world, storyId);
};
const told = (): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.last;
const lines = (storyId: number): string[] => bondsIn(t.world, storyId).map((b) => sentenceOf(b));
const other = async (scene: { place: string; storyTime: string }, cast: number[] = []): Promise<number> => {
  const storyId = t.play.createStory(t.world, { title: "The other story", playerId: id(SAM), scene: { ...scene, weather: "" }, castIds: cast, opening: "An ordinary day." });
  await t.play.settled(t.world, storyId);
  return storyId;
};
const nextScene = async (storyId: number, place: string, storyTime: string, cast: number[]): Promise<void> => {
  t.play.endScene(t.world, storyId, { scene: { place, storyTime, weather: "" }, castIds: cast });
  await t.play.settled(t.world, storyId);
};

describe("links read from a reply", () => {
  it("are kept, told to the narrator, and gone with Undo", async () => {
    add("Edda Roe");
    add("Bram Roe");
    const s = await startStory(t, [SARAH, "Edda Roe"]);
    await say(s, "Edda Roe is Bram Roe's sister. Edda Roe carries a rusty mace. Bram Roe belongs to the Lantern Guild.");
    expect(lines(s)).toEqual(expect.arrayContaining(["Edda Roe is family of Bram Roe (sister)", "Edda Roe carries rusty mace", "Bram Roe belongs to The Lantern Guild"]));
    await say(s, "Hello again.");
    expect(told()).toContain("Edda Roe is family of Bram Roe (sister)");
    expect(told()).toContain("carries rusty mace");
    t.play.undo(t.world, s);
    t.play.undo(t.world, s);
    expect(lines(s)).toEqual([]);
    expect(listFactions(t.world)).toEqual([]);
  });

  it("end when the story ends them, and an undone ending gives the link back", async () => {
    add("Edda Roe");
    const s = await startStory(t, [SARAH, "Edda Roe"]);
    await say(s, "Edda Roe is a friend of Sarah.");
    await say(s, "Edda Roe is no longer a friend of Sarah.");
    expect(lines(s)).toEqual([]);
    t.play.undo(t.world, s);
    expect(lines(s)).toEqual(["Edda Roe is a friend of Sarah"]);
  });

  it("move a thing from hand to hand as the same thing, in every story", async () => {
    add("Edda Roe");
    const s = await startStory(t, [SARAH, "Edda Roe"]);
    await say(s, "Edda Roe carries a rusty mace. Sam Calloway wields a mace.");
    expect(whoHas(t.world, "mace").map((b) => b.from.name).sort()).toEqual(["Edda Roe", SAM]);
    expect(whoHas(t.world, "maces").map((b) => b.from.name).sort()).toEqual(["Edda Roe", SAM]);
    const before = whoHas(t.world, "rusty mace")[0]!.to.id;
    await say(s, "Edda Roe gives the rusty mace to Sarah.");
    expect(whoHas(t.world, "rusty mace").map((b) => [b.from.name, b.to.id])).toEqual([[SARAH, before]]);
    t.play.undo(t.world, s);
    expect(whoHas(t.world, "rusty mace").map((b) => b.from.name)).toEqual(["Edda Roe"]);
  });

  it("need a quote that is in the reply", async () => {
    t.connect({ model: "stand-in-bad-notes" });
    const s = await startStory(t);
    await say(s, "Sarah carries a mace.");
    expect(allBonds(t.world)).toEqual([]);
  });

  it("are not asked for when both Relationships and Inventory are switched off", async () => {
    setLinks(t.app, false);
    setThings(t.app, false);
    const s = await startStory(t);
    await say(s, "Sarah carries a mace.");
    expect(allBonds(t.world)).toEqual([]);
    expect(standinHeard.some((h) => h.job === "The rules for keeping links")).toBe(false);
  });

  it("keep what people have with Relationships off, and who is what to whom with Inventory off", async () => {
    add("Edda Roe");
    add("Bram Roe");
    setLinks(t.app, false);
    const s = await startStory(t, [SARAH, "Edda Roe"]);
    await say(s, "Edda Roe is Bram Roe's sister. Edda Roe carries a rusty mace.");
    // Inventory works with Relationships off: the thing is kept, the tie is not.
    expect(lines(s)).toEqual(["Edda Roe carries rusty mace"]);
    await say(s, "Hello again.");
    expect(told()).toContain("carries rusty mace");
    expect(told()).not.toContain("How the people here are tied");
    // And the other way round: the tie is kept, a new thing is not, and the narrator is told of no belongings.
    setLinks(t.app, true);
    setThings(t.app, false);
    await say(s, "Edda Roe is Bram Roe's sister. Sarah carries a mace.");
    expect(lines(s)).toEqual(expect.arrayContaining(["Edda Roe is family of Bram Roe (sister)"]));
    expect(lines(s).some((l) => l.startsWith("Sarah carries"))).toBe(false);
    await say(s, "Hello once more.");
    expect(told()).toContain("Edda Roe is family of Bram Roe (sister)");
    expect(told()).not.toContain("What they have on them");
  });

  it("have two switches that never move together, and a world from when they were one keeps how it stood", () => {
    expect([getLinks(t.app), getThings(t.app)]).toEqual([true, true]);
    setLinks(t.app, false);
    expect([getLinks(t.app), getThings(t.app)]).toEqual([false, true]);
    setThings(t.app, false);
    setLinks(t.app, true);
    expect([getLinks(t.app), getThings(t.app)]).toEqual([true, false]);
    // Only the old switch was ever set, and it was off: both are off, as the one was.
    const old = makeTestApp();
    try {
      old.app.setSetting("links.on", false);
      expect([getLinks(old.app), getThings(old.app)]).toEqual([false, false]);
    } finally {
      old.cleanup();
    }
  });

  it("reach another story once its clock has come to them", async () => {
    add("Edda Roe");
    const s = await startStory(t, [SARAH, "Edda Roe"]);
    await nextScene(s, "The end of the row", "2031-05-10 10:00", [id(SARAH), id("Edda Roe")]);
    await say(s, "Edda Roe is a friend of Sarah.");
    const early = await other({ place: "The end of the row", storyTime: "2031-05-01 10:00" }, [id("Edda Roe")]);
    const late = await other({ place: "The end of the row", storyTime: "2031-06-01 10:00" }, [id("Edda Roe")]);
    expect(lines(early)).toEqual([]);
    expect(lines(late)).toEqual(["Edda Roe is a friend of Sarah"]);
  });
});

describe("links worked out before play", () => {
  it("come from the open pages, never from a private note or a lore entry kept from people, and one taken away stays away", async () => {
    add("Edda Roe", { summary: "Edda Roe is Bram Roe's sister.", privateNotes: "Edda Roe is an enemy of Sarah." });
    add("Bram Roe", { notes: "Bram Roe carries a hand axe." });
    const lore = loreOf(t.world);
    const book = lore.createBook({ name: "Roes" });
    lore.createEntry(book.id, { title: "Open", content: "Bram Roe works for Sarah." });
    lore.createEntry(book.id, { title: "Kept", content: "Edda Roe loves Sarah.", known: "none" });
    expect(await workOut(t.app, t.world)).toBe(3);
    const sentences = allBonds(t.world).map(sentenceOf).sort();
    expect(sentences).toEqual(["Bram Roe carries hand axe", "Bram Roe works for Sarah", "Edda Roe is family of Bram Roe (sister)"]);
    const asked = standinHeard.filter((h) => h.job === "The rules for a world's first links").map((h) => h.last).join("\n");
    expect(asked).not.toContain("enemy of Sarah");
    expect(asked).not.toContain("Edda Roe loves");
    removeBond(t.world, allBonds(t.world).find((b) => b.kind === "family")!.key);
    expect(await workOut(t.app, t.world)).toBe(0);
    expect(allBonds(t.world).some((b) => b.kind === "family")).toBe(false);
  });

  it("keep only what the two switches ask for, and are not worked out with both off", async () => {
    add("Edda Roe", { summary: "Edda Roe is Bram Roe's sister." });
    add("Bram Roe", { notes: "Bram Roe carries a hand axe." });
    setThings(t.app, false);
    expect(await workOut(t.app, t.world)).toBe(1);
    expect(allBonds(t.world).map(sentenceOf)).toEqual(["Edda Roe is family of Bram Roe (sister)"]);
    setLinks(t.app, false);
    await expect(workOut(t.app, t.world)).rejects.toThrow("Relationships and Inventory are both switched off");
    setThings(t.app, true);
    expect(await workOut(t.app, t.world)).toBe(1);
    expect(allBonds(t.world).map(sentenceOf).sort()).toEqual(["Bram Roe carries hand axe", "Edda Roe is family of Bram Roe (sister)"]);
  });
});

describe("the way between two people", () => {
  it("is told when someone who is not here joins them", async () => {
    const edda = add("Edda Roe");
    const bram = add("Bram Roe");
    const s = await startStory(t, [SARAH, "Edda Roe"]);
    linkByHand(t.world, { type: "TIE", kind: "family", from: edda, to: bram });
    linkByHand(t.world, { type: "TIE", kind: "enemy", from: bram, to: id(SARAH) });
    expect(linkLines(t.world, s, [id(SARAH), edda])).toContain("Bram Roe is an enemy of Sarah");
  });
});

describe("a death", () => {
  const setUp = async (): Promise<{ s: number; edda: number; bram: number; far: number }> => {
    const edda = add("Edda Roe");
    const bram = add("Bram Roe");
    const far = add("Old Tam");
    const s = await startStory(t, [SARAH, "Edda Roe"]);
    await nextScene(s, "The end of the row", "2031-05-10 10:00", [id(SARAH), edda]);
    linkByHand(t.world, { type: "TIE", kind: "family", from: bram, to: edda, words: "brother" });
    linkByHand(t.world, { type: "TIE", kind: "friend", from: far, to: edda });
    linkByHand(t.world, { type: "TIE", kind: "friend", from: bram, to: id(SARAH) });
    return { s, edda, bram, far };
  };
  const avengers = (s: number) => Object.fromEntries(deathViews(t.world, s)[0]!.avengers.map((a) => [a.name, a]));

  it("is wanted answered by those close to the one who died, once word could have come to them along the links", async () => {
    const { s, bram, far } = await setUp();
    add("A Stranger");
    await say(s, "Sam Calloway kills Edda Roe.");
    const now = avengers(s);
    expect(Object.keys(now).sort()).toEqual(["Bram Roe", "Old Tam"]);
    expect(now["Bram Roe"]).toMatchObject({ heard: false, strength: 3, knowsWho: false });
    expect(now["Old Tam"]!.how).toContain("nobody they know has it to tell");
    // Sarah saw it and is a friend of Bram: a day on, he has it. Tam knows nobody who has.
    await nextScene(s, "The end of the row", "2031-05-12 10:00", [id(SARAH), bram]);
    const later = avengers(s);
    expect(later["Bram Roe"]).toMatchObject({ heard: true, knowsWho: true, how: "had it from Sarah" });
    expect(later["Old Tam"]!.heard).toBe(false);
    expect(linkLines(t.world, s, [id(SARAH), bram])).toContain("Bram Roe (family of Edda Roe (brother)) knows that Edda Roe is dead, and knows it was Sam Calloway");
    expect(() => revengePlot(t.world, deathViews(t.world, s)[0]!.id, far)).toThrow(/not heard/);
    revengePlot(t.world, deathViews(t.world, s)[0]!.id, bram);
    expect(listPlots(t.world).map((p) => p.title)).toContain("Bram Roe and the death of Edda Roe");
  });

  it("nobody saw is known to nobody", async () => {
    const { s, edda, bram } = await setUp();
    await nextScene(s, "The end of the row", "2031-05-11 10:00", [edda]);
    await say(s, "Sam Calloway kills Edda Roe.");
    // The note-taker's own record says who was there and knows; nobody else was.
    await nextScene(s, "The end of the row", "2031-08-11 10:00", [bram]);
    expect(Object.values(avengers(s)).every((a) => !a.heard)).toBe(true);
    expect(linkLines(t.world, s, [bram])).not.toContain("dead");
  });

  it("goes with Undo", async () => {
    const { s } = await setUp();
    await say(s, "Sam Calloway kills Edda Roe.");
    expect(deathViews(t.world, s)).toHaveLength(1);
    t.play.undo(t.world, s);
    expect(deathViews(t.world, s)).toEqual([]);
  });
});

describe("what they lived through", () => {
  it("is remembered by someone met again in another story, and only what they know", async () => {
    const edda = add("Edda Roe");
    const s = await startStory(t, [SARAH, "Edda Roe"]);
    await nextScene(s, "The end of the row", "2031-05-10 10:00", [id(SARAH), edda]);
    await say(s, "Sam Calloway pulled Edda Roe out of the burning mill.");
    const b = await other({ place: "The end of the row", storyTime: "2031-06-01 10:00" }, [edda]);
    await say(b, "Good morning.");
    expect(told()).toMatch(/pulled Edda Roe out of the burning mill/);
    // Someone who was not there brings nothing of it.
    const tam = add("Old Tam");
    const c = await other({ place: "The end of the row", storyTime: "2031-06-01 10:00" }, [tam]);
    await say(c, "Good morning.");
    expect(told()).not.toContain("<before>");
  });

  it("is on a person's and a place's page, across stories, and a sealed story is on neither", async () => {
    const edda = add("Edda Roe");
    const s = await startStory(t, [SARAH, "Edda Roe"]);
    await nextScene(s, "The end of the row", "2031-05-10 10:00", [id(SARAH), edda]);
    await say(s, "Edda Roe broke a window at the end of the row.");
    const b = await other({ place: "The end of the row", storyTime: "2031-06-01 10:00" }, [edda]);
    await say(b, "Edda Roe mended the window herself.");
    const place = t.world.listPlaces().find((p) => p.name === "The end of the row")!.id;
    const texts = (v: { lines: { text: string }[] }): string => v.lines.map((l) => l.text).join("\n");
    expect(texts(personPast(t.world, edda))).toMatch(/broke a window[\s\S]*mended the window/);
    expect(texts(placePast(t.world, place))).toMatch(/broke a window[\s\S]*mended the window/);
    expect(new Set(placePast(t.world, place).lines.map((l) => l.storyId))).toEqual(new Set([s, b]));
    // A place no list has is remembered under the name the story gave it.
    expect(visited(t.world)).toEqual(["The kitchen at home"]);
    expect(visitedPast(t.world, "the kitchen at home").lines.length).toBeGreaterThan(0);
    t.world.db.set("Story", b, { sealed: 1 });
    for (const v of [personPast(t.world, edda), placePast(t.world, place)]) {
      expect(texts(v)).toContain("broke a window");
      expect(texts(v)).not.toContain("mended the window");
      expect(v.lines.some((l) => l.storyId === b)).toBe(false);
    }
  });
});

describe("talk", () => {
  it("passes only between people who have something to do with each other", async () => {
    const edda = add("Edda Roe");
    const bram = add("Bram Roe");
    const tam = add("Old Tam");
    await startStory(t, ["Edda Roe"]);
    linkByHand(t.world, { type: "TIE", kind: "family", from: edda, to: bram });
    linkByHand(t.world, { type: "MEMBER", kind: "member", from: bram, toName: "Lantern Guild" });
    linkByHand(t.world, { type: "MEMBER", kind: "member", from: tam, toName: "The Lantern Guild" });
    const talks = whoTalks(t.world);
    expect([talks(edda, bram), talks(bram, tam), talks(edda, tam)]).toEqual([true, true, false]);
  });
});

describe("a backup", () => {
  it("brings every link back, and what was made of them", async () => {
    const edda = add("Edda Roe");
    const bram = add("Bram Roe");
    const s = await startStory(t, [SARAH, "Edda Roe", "Bram Roe"]);
    linkByHand(t.world, { type: "MEMBER", kind: "member", from: bram, toName: "Lantern Guild" });
    await say(s, "Edda Roe is Bram Roe's sister. Edda Roe carries a rusty mace. Sarah kills Bram Roe.");
    const back = t.worlds.restore(t.worlds.backup(t.world.id)!.bytes);
    expect(recordsIn(back)).toEqual(recordsIn(t.world));
    expect(allBonds(back).map(sentenceOf)).toEqual(allBonds(t.world).map(sentenceOf));
    expect(allBonds(back).length).toBeGreaterThanOrEqual(3);
    expect(deathViews(back, s)).toEqual(deathViews(t.world, s));
    expect(whoHas(back, "mace").map((b) => b.from.id)).toEqual([edda]);
  });
});

describe("a pack kept by the rule book", () => {
  it("is links as well, in step with the pack", () => {
    const edda = add("Edda Roe");
    setSetting(t.world, { mode: "light" });
    setGoods(t.world, edda, "a mace, 2 torches");
    syncPacks(t.world);
    expect(allBonds(t.world).map((b) => [sentenceOf(b), b.words]).sort()).toEqual([["Edda Roe carries mace", ""], ["Edda Roe carries torches (2 of them)", "2 of them"]].sort());
    setGoods(t.world, edda, "a torch");
    syncPacks(t.world);
    expect(whoHas(t.world, "mace").filter((b) => !b.ended)).toEqual([]);
    expect(whoHas(t.world, "torch").filter((b) => !b.ended)).toHaveLength(1);
  });
});

describe("the page", () => {
  it("shows the web, mends a link, and answers who has a thing", async () => {
    const edda = add("Edda Roe");
    const hono: Hono = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    const call = async <T>(method: string, at: string, body?: unknown): Promise<{ status: number; body: T }> => {
      const r = await hono.request(`/api/worlds/${t.world.id}/web${at}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) });
      return { status: r.status, body: (await r.json()) as T };
    };
    const made = await call<WebView>("POST", "/links", { type: "HOLDS", kind: "wields", from: edda, toName: "a rusty mace" });
    expect(made.body.bonds.map(sentenceOf)).toEqual(["Edda Roe wields rusty mace"]);
    expect((await call("POST", "/links", { type: "TIE", kind: "family", from: edda, to: edda })).status).toBe(400);
    const key = made.body.bonds[0]!.key;
    expect((await call<WebView>("PUT", `/links/${key}`, { words: "her grandfather's" })).body.bonds[0]!.words).toBe("her grandfather's");
    expect((await call<{ links: unknown[] }>("GET", "/has?q=mace")).body.links).toHaveLength(1);
    expect((await call<WebView>("DELETE", `/links/${key}`)).body.bonds).toEqual([]);
    expect((await call("GET", "/person/999999")).status).toBe(404);
    expect(webView(t.app, t.world).people.length).toBeGreaterThan(1);
  });
});

describe("the stories on the picture", () => {
  it("are the open ones, with who and where they were about, and never a sealed or deleted one", async () => {
    const edda = add("Edda Roe");
    const s = await startStory(t, [SARAH]);
    const hidden = await other({ place: "Nowhere on any list", storyTime: "2026-03-04T10:00" }, [edda]);
    const shown = () => webView(t.app, t.world).stories;
    expect(shown().map((x) => x.id).sort()).toEqual([s, hidden].sort());
    expect(shown().find((x) => x.id === s)!.people.sort()).toEqual([id(SAM), id(SARAH)].sort());
    expect(shown().find((x) => x.id === hidden)!.people).toContain(edda);
    t.world.setStorySealed(hidden, true);
    expect(shown().map((x) => x.id)).toEqual([s]);
    expect(shown().flatMap((x) => x.people)).not.toContain(edda);
    expect(JSON.stringify(webView(t.app, t.world))).not.toContain("The other story");
  });
});
