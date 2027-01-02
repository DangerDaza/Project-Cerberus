// Places a story makes up, kept as places of the world: which, when, and for how long.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { allBonds } from "../../src/server/links/bonds.ts";
import { isNamed, NEW_PLACE_RULES_LABEL, placeCalled, setNewPlaces } from "../../src/server/links/newplaces.ts";
import { placeOnce } from "../../src/server/links/placing.ts";
import { keepVisited, placePast, setLinks, setThings, visited } from "../../src/server/links/web.ts";
import type { Place } from "../../src/shared/types.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

const LANTERN = "The Crooked Lantern";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  standinHeard.length = 0;
});
afterEach(() => t.cleanup());

const say = async (storyId: number, text: string): Promise<void> => {
  t.play.send(t.world, storyId, { text, note: "" });
  await t.play.settled(t.world, storyId);
};
const called = (name: string): Place | undefined => t.world.allPlaces().find((p) => p.name === name);

describe("a place a story makes up", () => {
  it("is kept at once when the scene is there, with what it is and what it is inside", async () => {
    const town = t.world.createPlace({ name: "Dunholt", description: "", size: "city" });
    const s = await startStory(t);
    await say(s, `There is a place called ${LANTERN}, a tavern with a green door inside Dunholt.`);
    expect(called(LANTERN)).toBeUndefined();
    await say(s, `We are at ${LANTERN}, a tavern with a green door inside Dunholt. Sarah lives at ${LANTERN}.`);
    expect(called(LANTERN)).toMatchObject({ description: "a tavern with a green door", inside: town.id, part: "Dunholt" });
    expect(allBonds(t.world).filter((b) => b.type === "HOME").map((b) => [b.from.name, b.kind, b.to.name])).toEqual([["Sarah", "lives", LANTERN]]);
  });

  it("is kept the second time it is named, and never twice", async () => {
    const s = await startStory(t);
    await say(s, `There is a place called ${LANTERN}.`);
    await say(s, "Nothing much happens.");
    expect(called(LANTERN)).toBeUndefined();
    await say(s, `There is a place called ${LANTERN}.`);
    expect(called(LANTERN)).toBeDefined();
    await say(s, "We are at The Lantern.");
    await say(s, `We are at ${LANTERN}.`);
    expect(t.world.allPlaces().filter((p) => /lantern/i.test(p.name))).toHaveLength(1);
  });

  it("goes with Undo and comes back with the reply, but stays once it was changed by hand", async () => {
    const s = await startStory(t);
    await say(s, `We are at ${LANTERN}.`);
    t.play.undo(t.world, s);
    expect(called(LANTERN)).toBeUndefined();
    await say(s, `We are at ${LANTERN}.`);
    const place = called(LANTERN)!;
    t.world.updatePlace(place.id, { name: place.name, description: "Mine now." });
    t.play.undo(t.world, s);
    expect(called(LANTERN)?.description).toBe("Mine now.");
  });

  it("belongs to the version of the reply that is shown", async () => {
    const s = await startStory(t);
    await say(s, `We are at ${LANTERN}.`);
    const first = called(LANTERN)!.id;
    t.play.regenerate(t.world, s);
    await t.play.settled(t.world, s);
    expect(t.world.allPlaces().filter((p) => p.name === LANTERN).map((p) => p.id)).toEqual([first]);
    t.play.chooseVariant(t.world, s, t.world.listMessages(s).findLast((m) => m.role === "narrator")!.id, 0);
    await t.play.settled(t.world, s);
    expect(t.world.allPlaces().filter((p) => p.name === LANTERN).map((p) => p.id)).toEqual([first]);
  });

  it("is the same place when its reply is edited, so that later links to it hold", async () => {
    const s = await startStory(t);
    await say(s, `We are at ${LANTERN}.`);
    const first = called(LANTERN)!.id;
    const reply = t.world.listMessages(s).findLast((m) => m.role === "narrator")!.id;
    await say(s, `Sarah lives at ${LANTERN}.`);
    t.play.editMessage(t.world, s, reply, "The room is quiet.");
    await t.play.settled(t.world, s);
    expect(called(LANTERN)?.id).toBe(first);
    expect(allBonds(t.world).filter((b) => b.type === "HOME" && !b.ended).map((b) => b.to.name)).toEqual([LANTERN]);
  });

  it("does not keep an older world's own places from being sorted once", async () => {
    for (const name of ["Dunholt", "The sick room"]) t.world.createPlace({ name, description: name === "Dunholt" ? "" : "The sick room is inside the city of Dunholt." });
    const s = await startStory(t);
    await say(s, `We are at ${LANTERN} inside Dunholt.`);
    expect(called(LANTERN)?.inside).toBe(called("Dunholt")!.id);
    await placeOnce(t.app, t.world, () => {});
    expect(called("The sick room")?.part).toBe("Dunholt");
    expect(called(LANTERN)?.part).toBe("Dunholt");
  });

  it("stays deleted", async () => {
    const s = await startStory(t);
    await say(s, `We are at ${LANTERN}.`);
    t.world.setDeleted("places", called(LANTERN)!.id, true);
    await say(s, `We are at ${LANTERN}.`);
    await say(s, "We are at The Lantern.");
    expect(t.world.allPlaces().some((p) => /lantern/i.test(p.name))).toBe(false);
  });

  it("is not asked for with the switch off, or while Relationships and Inventory both are", async () => {
    setNewPlaces(t.app, false);
    const s = await startStory(t);
    await say(s, `We are at ${LANTERN}.`);
    expect(called(LANTERN)).toBeUndefined();
    setNewPlaces(t.app, true);
    setLinks(t.app, false);
    setThings(t.app, false);
    await say(s, `We are at ${LANTERN}.`);
    expect(called(LANTERN)).toBeUndefined();
  });

  it("rides along with either of the two: Inventory alone is enough", async () => {
    setLinks(t.app, false);
    const s = await startStory(t);
    await say(s, `We are at ${LANTERN}.`);
    expect(called(LANTERN)).toBeDefined();
  });

  it("is never kept out of a story nobody may read yet", async () => {
    const s = await startStory(t);
    t.world.db.set("Story", s, { sealed: 1 });
    await say(s, `We are at ${LANTERN}.`);
    expect(called(LANTERN)).toBeUndefined();
  });
});

describe("a name", () => {
  it("is a name, and not words for somewhere", () => {
    for (const n of [LANTERN, "Eel Market", "Dunholt", "the Foundry", "Mother Hesk's", "L'Hirondelle", "Élan House"]) expect(isNamed(n), n).toBe(true);
    for (const n of ["an alley", "the kitchen", "a house by the river", "An alley in Dunholt", "the yard behind the Lantern", "his room"]) expect(isNamed(n), n).toBe(false);
  });

  it("means the same place shorter or longer, and not a neighbour's", () => {
    const places = [{ name: LANTERN }, { name: "Dunholt" }, { name: "The Foundry, common hall" }];
    expect(placeCalled(places, "the Lantern")?.name).toBe(LANTERN);
    expect(placeCalled(places, "Crooked Lantern")?.name).toBe(LANTERN);
    expect(placeCalled([{ name: "The Lantern" }], LANTERN)?.name).toBe("The Lantern");
    for (const n of ["Old Dunholt", "Dunholt Gate", "The Foundry", "Lantern Row", "the"]) expect(placeCalled(places, n), n).toBeUndefined();
  });
});

describe("places stories have been to already", () => {
  it("are added only when ticked, with their past", async () => {
    const s = await startStory(t);
    await say(s, "We go to the old lock.");
    await say(s, "We go to the wash-house.");
    const before = visited(t.world);
    expect(before.length).toBeGreaterThanOrEqual(2);
    const hono = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    const post = (names: unknown) => hono.request(`/api/worlds/${t.world.id}/places/visited`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ names }) });
    expect((await post(["Nowhere at all"])).status).toBe(400);
    expect((await post([before[0]])).status).toBe(200);
    expect(visited(t.world)).toEqual(before.slice(1));
    expect(placePast(t.world, called(before[0]!)!.id).lines.length).toBeGreaterThan(0);
    expect(keepVisited(t.world, [before[1], before[1]])).toBe(1);
  });
});

it("the rules for it go out with the links, in one request", async () => {
  const s = await startStory(t);
  const calls = (): number => standinHeard.filter((h) => h.job === "The rules for keeping links").length;
  const was = calls();
  await say(s, "Hello.");
  expect(calls() - was).toBe(1);
  expect(NEW_PLACE_RULES_LABEL).not.toBe("The rules for keeping links");
});
