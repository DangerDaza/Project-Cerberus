// Dungeons a story comes to: how one is laid out, the narrator's line that brings a party to it, and the words it gets.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDressPrompt, readDress } from "../../src/server/dungeon/dress.ts";
import { dungeonDo } from "../../src/server/dungeon/dungeon.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { HOLDERS, MADE_CREATURES, SIZES, dressed, makeDungeon, noWords, readPlaceTag, withoutPlaceTag, type PlaceCall } from "../../src/shared/dungeon-make.ts";
import { beastWide, faultsOf, roomAt, squaresOfBeast, type DungeonRequest } from "../../src/shared/dungeon.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const CALL: PlaceCall = { name: "The Salt Crypt", stone: "crypt", who: "dead", size: "small", why: "a girl went in and has not come out" };

describe("the plans the app makes", () => {
  const all = HOLDERS.flatMap((who) => SIZES.flatMap((size) => (["crypt", "cave"] as const).flatMap((stone) => [1, 2, 3, 4].map((seed) => makeDungeon("made-x", { ...CALL, who, size, stone }, seed * 104729)))));

  it("can each be played from end to end, and no two are alike", () => {
    for (const d of all) expect(faultsOf(d)).toEqual([]);
    expect(new Set(all.map((d) => JSON.stringify([d.rooms, d.ways]))).size).toBe(all.length);
  });

  it("have a locked door with its key somewhere else, a chest behind whoever leads, and a trap on the way", () => {
    for (const d of all) {
      const lock = d.doors.find((x) => x.needs)!;
      const key = d.things.find((t) => t.act?.gives === lock.needs)!;
      const lead = d.foes.find((f) => f.hard)!;
      const chest = d.things.find((t) => t.look === "chest")!;
      const beyond = d.ways.filter((w) => w.joins.includes(lead.room)).flatMap((w) => w.joins);
      expect(d.ways.find((w) => w.door === lock.id)!.joins).toContain(lead.room);
      expect(roomAt(d, key)!.id).not.toBe(lead.room);
      expect(beyond).toContain(roomAt(d, chest)!.id);
      expect(d.traps.some((t) => !t.on)).toBe(true);
      expect(d.foes.every((f) => f.groups.length > 0)).toBe(true);
    }
  });

  it("are the same for the same line and number, and not for another number", () => {
    expect(makeDungeon("a", CALL, 7)).toEqual(makeDungeon("a", CALL, 7));
    expect(makeDungeon("a", CALL, 7)).not.toEqual(makeDungeon("a", CALL, 8));
  });

  it("hold only creatures of the rule book, with the Experience it gives them and as wide as they are in it", () => {
    for (const c of MADE_CREATURES) {
      const entry = srd().entry(c.id)?.entry;
      if (entry?.kind !== "creature") throw new Error(`${c.id} is not in the book`);
      const { sheet } = sheetFromStatBlock(entry);
      expect([c.id, sheet.challenge?.xp]).toEqual([c.id, c.xp]);
      expect([c.id, entry.sizes.includes("Large")]).toEqual([c.id, beastWide(c.look) === 2]);
    }
    expect(squaresOfBeast({ x: 3, y: 4, look: "ogre" })).toEqual([{ x: 3, y: 4 }, { x: 4, y: 4 }, { x: 3, y: 5 }, { x: 4, y: 5 }]);
  });
});

describe("the narrator's line", () => {
  it("is read however it is written, and comes out of the reply", () => {
    const text = `The stair goes down.\n\n<dungeon name="The Salt Crypt" ground="crypt" who="dead" size="small">a girl went in</dungeon>`;
    expect(readPlaceTag(text)).toEqual({ ...CALL, why: "a girl went in" });
    expect(withoutPlaceTag(text)).toBe("The stair goes down.");
    expect(readPlaceTag(`<dungeon name='Old Mine' ground='mine shaft' who='goblins and an ogre' size='huge'/>`)).toMatchObject({ name: "Old Mine", stone: "cave", who: "goblins", size: "large" });
    expect(readPlaceTag(`<dungeon ground="cave">no name</dungeon>`)).toBeUndefined();
  });

  it("is not shown while it is still being written", () => {
    for (const half of ["<", "<dun", "<dungeon", `<dungeon name="The Sa`, `<dungeon name="The Salt Crypt">why an`]) expect(withoutPlaceTag(`The stair goes down.\n${half}`)).toBe("The stair goes down.");
    expect(withoutPlaceTag("He is <3 years old")).toBe("He is <3 years old");
  });
});

describe("the words of a dungeon", () => {
  const d = makeDungeon("a", CALL, 7);
  const holder = d.things.find((t) => t.act?.gives)!;
  const lock = d.doors.find((x) => x.needs)!;
  const answer = (v: object): string => JSON.stringify(v);

  it("are laid over the plan and change nothing that is played", () => {
    const words = readDress(answer({ key: "the salt key", prize: "a silver censer", rooms: [{ id: "r1", name: "The salt stair", found: "Salt on every step." }], things: [{ id: holder.id, name: "the salt cask", tells: "It is full of salt." }], foes: [{ room: d.foes[0]!.room, comes: "They come out of the salt." }] }), d);
    const now = dressed(d, words);
    expect(faultsOf(now)).toEqual([]);
    expect(now.rooms[0]).toMatchObject({ name: "the salt stair", found: "Salt on every step." });
    // Whoever looks there learns that the key is there, whether the AI said so or not.
    expect(now.things.find((t) => t.id === holder.id)!.act).toMatchObject({ gives: "the salt key", tells: "It is full of salt. Under it lies the salt key.", finds: expect.stringContaining("Salt Key") });
    expect(now.doors.find((x) => x.id === lock.id)).toMatchObject({ needs: "the salt key", tells: expect.stringContaining("the salt key") });
    expect(now.things.find((t) => t.look === "chest")!.act!.finds).toMatch(/^Silver Censer, \d+ GP, \d Potion of Healing$/);
    expect(now.foes[0]).toMatchObject({ comes: "They come out of the salt.", groups: d.foes[0]!.groups });
    const plain = (x: typeof d): unknown => [x.rooms.map(({ x, y, w, h }) => [x, y, w, h]), x.ways, x.traps, x.torches, x.foes.map((f) => f.groups)];
    expect(plain(now)).toEqual(plain(d));
  });

  it("leave out what is for no part of the plan, too long, or would spoil a list of Belongings", () => {
    const words = readDress(answer({ key: "the key, and 40 GP", prize: "a +3 sword", rooms: [{ id: "r99", name: "the hall", found: "It is not there." }, { id: "r1", name: "the hall", found: "x".repeat(900) }], things: [{ id: "out", name: "the sky" }, { id: holder.id, name: "the cask" }], foes: [{ room: "r99", comes: "Nobody." }] }), d);
    expect(words).toEqual(noWords());
    expect(readDress("I would rather not.", d)).toEqual(noWords());
    // What came before an answer was cut off still counts.
    expect(readDress(`{"key": "the salt key", "rooms": [{"id": "r1", "name": "the stair", "found": "Salt."}, {"id": "r2", "na`, d)).toMatchObject({ key: "the salt key", rooms: { r1: { name: "the stair" } } });
  });

  it("are asked for with the whole plan, and what is found where", () => {
    const text = JSON.stringify(buildDressPrompt({ d, style: "", lately: ["They reach the crypt."] }));
    for (const r of d.rooms) expect(text).toContain(`${r.id}: ${r.name}`);
    for (const t of d.things) if (t.id !== "out") expect(text).toContain(`${t.id}, ${t.look}: ${t.name}`);
    expect(text).toContain("It holds the key.");
    expect(text).toContain("They reach the crypt.");
  });
});

describe("in a story", () => {
  let t: TestApp;
  let storyId: number;
  const view = () => t.play.getState(t.world, storyId).dungeon!;
  const say = async (text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const does = (r: DungeonRequest): void => dungeonDo(t.app, t.world, storyId, { ...r }, { writing: () => false, changed: () => {} });
  const COMES = "This comes to a dungeon: The Salt Crypt; who=dead ground=crypt size=small; for a lost girl.";
  const written = (): Promise<unknown> => vi.waitFor(() => expect(t.world.getMeta(`dungeon.plan.${view().ready[0]!.id}`)).toContain('"words"'));

  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    storyId = await startStory(t);
  });
  afterEach(() => t.cleanup());

  it("none can be gone into until the story brings them to one", async () => {
    expect(view()).toMatchObject({ ready: [], now: null });
    await say("We ride on.");
    expect(view().ready).toEqual([]);
    await say(COMES);
    expect(view().ready).toEqual([{ id: expect.stringMatching(/^made-/), name: "The Salt Crypt", about: "a lost girl" }]);
    expect(t.play.getState(t.world, storyId).messages.at(-1)!.text).not.toContain("<dungeon");
  });

  it("the offer goes with the reply that made it", async () => {
    await say(COMES);
    t.play.undo(t.world, storyId);
    expect(view().ready).toEqual([]);
    t.play.redo(t.world, storyId);
    expect(view().ready).toHaveLength(1);
  });

  it("is walked in the story's words, by the plan the server sends", async () => {
    await say(COMES);
    await written();
    const { id } = view().ready[0]!;
    does({ do: "enter", dungeon: id, party: [personId(t.world, "Sarah")] });
    const now = view().now!;
    expect(now.plan).toMatchObject({ id, name: "The Salt Crypt", stone: "crypt" });
    expect(now.plan.rooms.every((r) => r.name.includes("salted"))).toBe(true);
    expect(now.plan.doors.find((x) => x.needs)!.needs).toBe("the salt key");
    expect(faultsOf(now.plan)).toEqual([]);
    expect(t.play.getState(t.world, storyId).messages.at(-1)!.text).toBe("Sam Calloway goes into The Salt Crypt with Sarah.");
    await vi.waitFor(() => expect(view().now!.told).toEqual(["r1"]));
  });

  it("a place that is named again is the same place, and another is another", async () => {
    await say(COMES);
    await written();
    const { id } = view().ready[0]!;
    does({ do: "enter", dungeon: id, party: [] });
    await vi.waitFor(() => expect(view().now!.told).toEqual(["r1"]));
    does({ do: "leave" });
    expect(view().ready).toMatchObject([{ id, again: true }]);
    await say("This comes to a dungeon: salt crypt.");
    expect(view().ready).toMatchObject([{ id, again: true }]);
    await say("This comes to a dungeon: The Wolf Den; who=beasts ground=cave.");
    expect(view().ready.map((r) => r.name)).toEqual(["The Wolf Den"]);
    await say("What now?");
    const heard = standinHeard.findLast((h) => h.all.includes("What now?") && h.all.includes("<dungeons>"))!.all;
    expect(heard).toContain("The Salt Crypt (they have been inside)");
    expect(heard).toContain("The Wolf Den (nobody has gone in yet)");
  });

  it("is offered no more once they have been at other things for a while", async () => {
    await say(COMES);
    for (const n of [1, 2, 3]) await say(`We wait, ${n}.`);
    expect(view().ready).toHaveLength(1);
    await say("We go home.");
    expect(view().ready).toEqual([]);
    await say(COMES);
    expect(view().ready).toHaveLength(1);
  });

  it("is offered no more once the story has moved on to another scene", async () => {
    await say(COMES);
    t.world.createScene(storyId, { place: "The road", storyTime: "2026-03-04T08:00", weather: "" });
    expect(view().ready).toEqual([]);
  });

  it("nothing of it is in a world that is not played the Full way", async () => {
    setSetting(t.world, { mode: "light" });
    await say("We ride on.");
    expect(standinHeard.at(-1)!.all).not.toContain("Coming to a dungeon");
    expect(t.play.getState(t.world, storyId).dungeon).toBeNull();
  });
});
