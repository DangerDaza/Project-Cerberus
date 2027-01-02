// Places inside places, up to the world: what may be inside what, how far word
// goes, what a new name keeps, and an AI's answer about where places lie.

import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { Backups } from "../../src/server/backups.ts";
import { upFrom } from "../../src/server/db/places.ts";
import { allBonds, listFactions } from "../../src/server/links/bonds.ts";
import { deathViews } from "../../src/server/links/deaths.ts";
import { applyPlaces, NO_CONTINENT, NO_REGION, placeOnce, readPlaces } from "../../src/server/links/placing.ts";
import { linkByHand, pagesOf, placePast, visited, webView } from "../../src/server/links/web.ts";
import { addByHand, findPlace, happeningEntries, momentOf, ringOf } from "../../src/server/rules/happenings.ts";
import { loreOf } from "../../src/server/lore/loredb.ts";
import type { Place, PlaceInput, PlaceSize, WorldDetail } from "../../src/shared/types.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  standinHeard.length = 0;
});
afterEach(() => t.cleanup());

const add = (name: string, more: Partial<PlaceInput> = {}): number => t.world.createPlace({ name, description: "", ...more }).id;
const at = (name: string): Place => t.world.allPlaces().find((p) => p.name === name)!;
/** From a place up to the outermost, by name. */
const up = (name: string): string[] => upFrom(new Map(t.world.allPlaces().map((p) => [p.id, p])), at(name).id).map((p) => p.name);
const change = (name: string, more: Partial<PlaceInput>): Place => t.world.updatePlace(at(name).id, { name, description: at(name).description, ...more })!;
const say = async (storyId: number, text: string): Promise<void> => {
  t.play.send(t.world, storyId, { text, note: "" });
  await t.play.settled(t.world, storyId);
};

/** A room in a hall in a city, and another city in the same region. */
function ladder(): void {
  const land = add("The Eastmarch", { size: "region", inside: add("Oru", { size: "continent" }) });
  const city = add("Dunholt", { size: "city", inside: land });
  add("The sick room", { description: "Cots.", inside: add("The Bell House", { size: "site", inside: city }) });
  add("The fish market", { description: "Loud.", inside: city });
  add("The salt gate", { description: "Shut.", inside: add("Farrow", { size: "city", inside: land }) });
  add("The stump wood", { description: "Dark.", inside: land });
}

describe("places inside places", () => {
  it("go up from a room to the continent, and a level can be skipped", () => {
    ladder();
    expect(up("The sick room")).toEqual(["The sick room", "The Bell House", "Dunholt", "The Eastmarch", "Oru"]);
    expect(up("The stump wood")).toEqual(["The stump wood", "The Eastmarch", "Oru"]);
  });

  it("are in one place at most, and never in a ring", () => {
    ladder();
    change("The fish market", { inside: at("Farrow").id });
    expect(up("The fish market")).toEqual(["The fish market", "Farrow", "The Eastmarch", "Oru"]);
    expect(() => change("Dunholt", { inside: at("The sick room").id })).toThrow(/inside it already/);
    expect(() => change("Dunholt", { inside: at("Dunholt").id })).toThrow();
    expect(() => change("Dunholt", { inside: 9999 })).toThrow(/no longer there/);
    expect(up("Dunholt")).toEqual(["Dunholt", "The Eastmarch", "Oru"]);
    change("Dunholt", { inside: null });
    expect(up("The sick room")).toEqual(["The sick room", "The Bell House", "Dunholt"]);
  });

  it("keep what a change says nothing about", () => {
    ladder();
    t.world.updatePlace(at("Dunholt").id, { name: "Dunholt", description: "Smoky." });
    expect(at("Dunholt")).toMatchObject({ size: "city", inside: at("The Eastmarch").id, description: "Smoky." });
  });

  it("lie in the world itself while the place around them is deleted", () => {
    ladder();
    const city = at("Dunholt").id;
    t.world.setDeleted("places", city, true);
    expect(up("The Bell House")).toEqual(["The Bell House"]);
  });

  it("are not told of when they only hold others", () => {
    ladder();
    const told = t.world.listPlaces().map((p) => p.name);
    expect(told).toContain("The sick room");
    for (const name of ["Oru", "The Eastmarch", "Dunholt", "The Bell House"]) expect(told).not.toContain(name);
    expect(findPlace(t.world.listPlaces(), "An alley in Dunholt")).toBeUndefined();
    change("Dunholt", { description: "A smoky river town." });
    expect(t.world.listPlaces().map((p) => p.name)).toContain("Dunholt");
  });

  it("come back whole from a backup", () => {
    ladder();
    change("Dunholt", { name: "Dunmere" });
    const copy = t.worlds.restore(t.worlds.backup(t.world.id)!.bytes);
    expect(copy.allPlaces()).toEqual(t.world.allPlaces());
  });

  it("are on the web, with the world they are in", () => {
    ladder();
    const web = webView(t.app, t.world);
    expect(web.name).toBe(t.world.getWorldInput().name);
    expect(web.places.find((p) => p.name === "The sick room")!.inside).toBe(at("The Bell House").id);
  });
});

describe("how far word goes", () => {
  const ring = async (scene: string, where: string): Promise<string> => {
    const s = t.play.createStory(t.world, { title: "Far", playerId: personId(t.world, "Sam Calloway"), scene: { place: scene, storyTime: "2031-06-01 10:00", weather: "" }, castIds: [], opening: "A day." });
    await t.play.settled(t.world, s);
    const h = addByHand(t.world, { what: "A bell cracked.", who: "A stranger", where, when: "2031-05-30 10:00", size: "small" });
    return ringOf(happeningEntries(t.world.rules.open).find((e) => e.id === h)!, momentOf(t.world, s, [])!, t.world.listPlaces());
  };
  it("is the same round a whole city, whatever hall or room it happened in", async () => {
    ladder();
    const near = await ring("The fish market", "The sick room");
    const far = await ring("The fish market", "The salt gate");
    expect(near).not.toBe(far);
    expect(await ring("The fish market", "The stump wood")).toBe(far);
  });
  it("counts the part of the world written on a place that is in no other", () => {
    add("A quay", { description: "Wet.", area: "Port Ash" });
    expect(at("A quay").part).toBe("Port Ash");
    ladder();
    expect(at("The sick room").part).toBe("Dunholt");
    expect(at("The salt gate").part).toBe("Farrow");
  });
});

describe("a new name", () => {
  it("keeps everything that happened there under the old one", async () => {
    t.world.createPerson({ name: "Edda Roe", role: "cast", summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" });
    const kitchen = add("The kitchen at home", { description: "Warm." });
    const s = await startStory(t, ["Sarah", "Edda Roe"]);
    await say(s, "Sarah kills Edda Roe.");
    addByHand(t.world, { what: "The stove burst.", who: "Nobody", where: "The kitchen at home", when: "2026-03-01 10:00", size: "small" });
    const lines = (): string[] => placePast(t.world, kitchen).lines.map((l) => l.text);
    const before = lines();
    expect(before.join("\n")).toContain("Edda Roe died here");
    expect(before.join("\n")).toContain("The stove burst");

    change("The kitchen at home", { name: "The galley" });
    expect(lines()).toEqual(before);
    expect(visited(t.world)).not.toContain("The kitchen at home");
    expect(deathViews(t.world, s)).toHaveLength(1);
    expect(findPlace(t.world.listPlaces(), "The kitchen at home")!.id).toBe(kitchen);

    change("The galley", { name: "The scullery" });
    expect(at("The scullery").formerly).toEqual(["The kitchen at home", "The galley"]);
    expect(lines()).toEqual(before);
    // Back to a name it had: that is its name again, and not a former one.
    change("The scullery", { name: "The galley" });
    expect(at("The galley").formerly).toEqual(["The kitchen at home", "The scullery"]);
  });

  it("gives the old one up to a place that is called so now", () => {
    add("The mill", { description: "Old." });
    change("The mill", { name: "The granary" });
    add("The mill", { description: "New." });
    expect(findPlace(t.world.listPlaces(), "The mill")!.description).toBe("New.");
  });
});

describe("an AI's answer about where places lie", () => {
  const answer = (v: object): string => JSON.stringify({ new: [], places: [], seats: [], lands: false, ...v });
  const spot = (name: string, inside = "", size: PlaceSize | string = ""): object => ({ name, size, inside });

  it("is believed only for names that are written somewhere, and never for the world itself", () => {
    const found = readPlaces(answer({ new: [spot("Dunholt", "", "city"), spot("Madeupton", "", "city"), spot("Testland", "", "region")], places: [spot("The sick room", "Dunholt"), spot("Nowhere")] }), [{ name: "The sick room" }], "The bells of Dunholt ring over Testland.", "Testland: a trial")!;
    expect(found.fresh.map((s) => s.name)).toEqual(["Dunholt"]);
    expect(found.places.map((s) => s.name)).toEqual(["The sick room"]);
    expect(readPlaces("I can't say.", [], "")).toBeNull();
  });

  it("builds the whole ladder, names what has no name for now, and finds nothing more the second time", () => {
    add("The sick room", { description: "Cots." });
    add("The stump wood", { description: "Dark." });
    linkByHand(t.world, { type: "MEMBER", kind: "member", from: personId(t.world, "Sarah"), toName: "The Bell Guild" });
    const found = readPlaces(answer({ new: [spot("the Bell House", "Dunholt", "site"), spot("Dunholt", "", "city")], places: [spot("The sick room", "The Bell House"), spot("The stump wood")], seats: [{ faction: "Bell Guild", place: "The Bell House" }], lands: true }), t.world.allPlaces(), "the Bell House, Dunholt")!;
    expect(applyPlaces(t.world, found).made).toEqual(["The Bell House", "Dunholt", NO_REGION, NO_CONTINENT]);
    expect(up("The sick room")).toEqual(["The sick room", "The Bell House", "Dunholt", NO_REGION, NO_CONTINENT]);
    expect(up("The stump wood")).toEqual(["The stump wood", NO_REGION, NO_CONTINENT]);
    const seat = allBonds(t.world).find((b) => b.type === "SEAT")!;
    expect([seat.from.id, seat.to.id]).toEqual([listFactions(t.world)[0]!.id, at("The Bell House").id]);

    const once = t.world.allPlaces();
    const again = readPlaces(answer({ new: [spot("Dunholt", "", "city")], places: [spot("The sick room", "The Bell House"), spot("The stump wood")], lands: true }), once, "Dunholt")!;
    expect(applyPlaces(t.world, again)).toEqual({ placed: 0, made: [] });
    expect(t.world.allPlaces()).toEqual(once);
  });

  it("uses the region and continent once they have real names, and moves nothing that was put somewhere", () => {
    add("The sick room", { description: "Cots." });
    const first = readPlaces(answer({ places: [spot("The sick room")], lands: true }), t.world.allPlaces(), "")!;
    applyPlaces(t.world, first);
    change(NO_REGION, { name: "The Eastmarch" });
    add("The fish market", { description: "Loud." });
    const hall = add("A barn", { size: "site" });
    add("A loft", { description: "Hay.", inside: hall });
    const more = readPlaces(answer({ places: [spot("The fish market"), spot("A loft", "The fish market")], lands: true }), t.world.allPlaces(), "")!;
    expect(applyPlaces(t.world, more).made).toEqual([]);
    expect(up("The fish market")).toEqual(["The fish market", "The Eastmarch", NO_CONTINENT]);
    expect(at("A loft").inside).toBe(hall);
  });

  it("is never given what calls itself a spoiler, so no name in it can turn up on the web", () => {
    const book = loreOf(t.world).createBook({ name: "Secrets" } as never);
    for (const title of ["Roads", "SPOILERS, narrator only"]) loreOf(t.world).createEntry(book.id, { title, keys: ["road"], content: `About ${title}.` } as never);
    const lore = pagesOf(t.world).lore.join("\n");
    expect(lore).toContain("About Roads.");
    expect(lore).not.toMatch(/spoiler/i);
  });

  it("never turns the order of things round", () => {
    ladder();
    const found = readPlaces(answer({ places: [spot("Oru", "The sick room"), spot("The Eastmarch", "Dunholt")] }), t.world.allPlaces(), "")!;
    expect(applyPlaces(t.world, found).placed).toBe(0);
    expect(up("The sick room")).toHaveLength(5);
  });
});

describe("working it out", () => {
  let hono: Hono;
  let backups: Backups;
  beforeEach(() => {
    backups = new Backups({ app: t.app, worlds: t.worlds, dataDir: t.dir, busy: () => false });
    hono = createApp({ app: t.app, worlds: t.worlds, play: t.play, webDir: null, version: "test", backups: { backups } } as never);
  });
  afterEach(() => backups.stop());
  const post = (path: string, body?: unknown, method = "POST"): Promise<Response> =>
    Promise.resolve(hono.request(`/api/worlds/${t.world.id}${path}`, { method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
  const asked = (): number => standinHeard.filter((h) => h.job === "The rules for what is inside what").length;

  it("keeps a copy first, then puts each place where it is written to be", async () => {
    add("The sick room", { description: "The sick room is inside the city of Dunholt. There are lands beyond." });
    const res = await post("/places/work-out");
    expect(res.status).toBe(200);
    const r = (await res.json()) as { placed: number; made: string[]; backup: boolean; world: WorldDetail };
    expect(r.made).toContain("Dunholt");
    expect(r.backup).toBe(true);
    expect(up("The sick room")).toEqual(["The sick room", "Dunholt", NO_REGION, NO_CONTINENT]);
    expect(r.world.places.some((p) => p.name === "Dunholt")).toBe(true);
  });

  it("changes nothing when the copy can't be made", async () => {
    add("The sick room", { description: "The sick room is inside the city of Dunholt." });
    const before = t.world.allPlaces();
    await placeOnce(t.app, t.world, () => {
      throw new Error("The disk is full");
    });
    expect(asked()).toBe(1);
    expect(t.world.allPlaces()).toEqual(before);
  });

  it("happens by itself once after a reply, and never for a world somebody has put in order", async () => {
    add("The sick room", { description: "The sick room is inside the city of Dunholt." });
    const s = await startStory(t);
    await say(s, "Hello.");
    await expect.poll(() => at("The sick room").inside).not.toBeNull();
    await say(s, "Hello again.");
    expect(asked()).toBe(1);
  });

  it("is refused for a ring, and a new name goes through the page's own way", async () => {
    ladder();
    const id = at("Dunholt").id;
    expect((await post(`/places/${id}`, { name: "Dunholt", description: "", inside: at("The sick room").id }, "PUT")).status).toBe(400);
    const res = await post(`/places/${id}`, { name: "Dunmere", description: "" }, "PUT");
    expect(res.status).toBe(200);
    expect(at("Dunmere")).toMatchObject({ size: "city", formerly: ["Dunholt"] });
  });
});
