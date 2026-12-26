// What people carry: reading it as it is typed or written, the sums, and a
// pack that follows the story through Undo, another version and a hand edit.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import {
  coinWords,
  coinsTold,
  goodsWords,
  heldGoods,
  readGoods,
  readGoodsTags,
  readThing,
  shortOf,
  sumGoods,
  thingKey,
  withoutGoodsTags,
  type Goods,
} from "../../src/shared/rulebook-goods.ts";
import { hoursBetween } from "../../src/shared/time.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { answerGoods, changeGoods, goodsOf, setGoods, startingGoods } from "../../src/server/rulebook/goods.ts";
import { setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("reading what someone carries", () => {
  it("reads a count before or after, and money by the book's table", () => {
    expect(readThing("a silver key")).toEqual({ name: "silver key", count: 1 });
    expect(readThing("3 torches")).toEqual({ name: "torches", count: 3 });
    expect(readThing("Rations x5")).toEqual({ name: "Rations", count: 5 });
    expect(readThing("Longsword")).toEqual({ name: "Longsword", count: 1 });
    expect(readThing("12 GP")).toEqual({ copper: 1200 });
    expect(readThing("5sp")).toEqual({ copper: 50 });
    expect(readThing("twelve gold pieces")).toEqual({ copper: 1200 });
    expect(readThing("a gold coin")).toEqual({ copper: 100 });
    // A ring of gold is a ring, and no money.
    expect(readThing("a gold ring")).toEqual({ name: "gold ring", count: 1 });
    expect(readThing("  ")).toBeUndefined();
  });

  it("reads a list, and a comma inside a number parts nothing", () => {
    expect(readGoods("Rope, 2 torches; 1,200 GP\nand a torch")).toEqual({ things: [{ name: "Rope", count: 1 }, { name: "torches", count: 3 }], copper: 120000 });
  });

  it("knows one thing by its name, one or many", () => {
    for (const [a, b] of [["a Torch", "torches"], ["Knife", "knives"], ["flask of oil", "Flasks of oil"], ["Potion of Healing", "2 Potions of Healing".slice(2)]] as const) expect(thingKey(a), a).toBe(thingKey(b));
    expect(thingKey("glass")).not.toBe(thingKey("gla"));
    expect(thingKey("silver key")).not.toBe(thingKey("iron key"));
  });

  it("adds up changes, shows nothing below nothing, and says what is short", () => {
    const sum = sumGoods([readGoods("2 torches, 3 SP"), { things: [{ name: "torch", count: -3 }], copper: -50 }]);
    expect(sum).toEqual({ things: [{ name: "torches", count: -1 }], copper: -20 });
    expect(heldGoods(sum)).toEqual({ things: [], copper: 0 });
    const held = readGoods("2 torches, 3 SP");
    expect(shortOf(held, readGoods("a torch, 3 SP"))).toBe("");
    expect(shortOf(held, readGoods("3 torches"))).toBe("3 torches, only 2");
    expect(shortOf(held, readGoods("1 GP"))).toBe("1 GP, only 3 SP");
  });

  it("says money one way to the player and another to the narrator", () => {
    expect(coinWords(1234)).toBe("12 GP, 3 SP, 4 CP");
    expect(coinsTold(1230)).toBe("12 gold and 3 silver coins");
    expect(coinsTold(100)).toBe("1 gold coin");
    expect(goodsWords(readGoods("Rope, 2 torches, 1 GP"), true)).toBe("Rope, 2 torches and 1 gold coin");
  });

  it("takes the narrator's lines out of a reply, half written ones too", () => {
    const text = 'He slides it over.\n\n<gets who="Sam Calloway">a silver key; 12 GP</gets>\n<gives>1 torch</gives>';
    expect(withoutGoodsTags(text)).toBe("He slides it over.");
    expect(readGoodsTags(text)).toEqual([
      { who: "Sam Calloway", way: "gets", goods: { things: [{ name: "silver key", count: 1 }], copper: 1200 } },
      { who: "", way: "gives", goods: { things: [{ name: "torch", count: 1 }], copper: 0 } },
    ]);
    for (const half of ["<ge", "<gets who=", '<gets who="Sam">a sil', "<giv"]) expect(withoutGoodsTags(`He nods.\n\n${half}`), half).toBe("He nods.");
    expect(withoutGoodsTags("a < b and c")).toBe("a < b and c");
  });

  it("counts the hours between two story times", () => {
    expect(hoursBetween("2026-03-03T19:40", "2026-03-04T07:40")).toBe(12);
    expect(hoursBetween("2026-03-03T19:40", "")).toBeNull();
  });
});

describe("a pack in a world played by the rule book", () => {
  let t: TestApp;
  let api: Hono;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  });
  afterEach(() => t.cleanup());

  const sam = (): number => personId(t.world, "Sam Calloway");
  const has = (): Goods => goodsOf(t.world, sam());
  const words = (): string => goodsWords(has());
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const ready = async (): Promise<number> => {
    setSetting(t.world, { mode: "light" });
    return startStory(t);
  };
  const sent = (storyId: number): string => {
    const reply = state(storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, reply.id, reply.variant!.id);
    return [...view.system, ...view.messages.flatMap((m) => m.parts)].map((p) => p.text).join("\n");
  };

  it("is nothing in a world without the rule book, and the narrator is told nothing", async () => {
    const storyId = await startStory(t);
    expect(state(storyId).rulebook).toBeNull();
    expect(sent(storyId)).not.toContain("<carried>");
    expect(sent(storyId)).not.toContain("What people carry");
    expect(() => changeGoods(t.world, storyId, { personId: sam(), gains: "a key" }, { writing: false })).toThrow(/not played by the rule book/);
  });

  it("changes by the player's word, is told to the narrator, and comes back with Undo", async () => {
    const storyId = await ready();
    setGoods(t.world, sam(), "Rope\n2 torches\n10 GP");
    changeGoods(t.world, storyId, { personId: sam(), gains: "a silver key", loses: "torch, 3 GP" }, { writing: false });
    expect(words()).toBe("Rope, torches, silver key and 7 GP");
    expect(state(storyId).messages.at(-1)!.text).toBe("Sam Calloway now carries, besides what they had: silver key. Sam Calloway no longer has: torch and 3 gold coins.");
    expect(() => changeGoods(t.world, storyId, { personId: sam(), loses: "20 GP" }, { writing: false })).toThrow(/only 7 GP/);
    await say(storyId, "I look at the key.");
    expect(sent(storyId)).toContain("<carried>\nSam Calloway: Rope, torches, silver key and 7 gold coins.\n</carried>");
    // The change belongs to the reply that came after it, and goes with it.
    t.play.undo(t.world, storyId);
    expect(words()).toBe("Rope, 2 torches and 10 GP");
  });

  it("asks before what the narrator wrote counts, and forgets it with the reply or another version", async () => {
    const storyId = await ready();
    setGoods(t.world, sam(), "Rope");
    await say(storyId, "This changes hands: Sam Calloway gets a silver key; 12 GP.");
    const reply = state(storyId).messages.at(-1)!;
    expect(reply.text).not.toContain("<gets");
    expect(words()).toBe("Rope");
    const offer = state(storyId).rulebook!.goodsOffers![0]!;
    expect(offer).toMatchObject({ who: "Sam Calloway", way: "gets", goods: { copper: 1200 } });
    answerGoods(t.world, storyId, offer.id, true);
    expect(words()).toBe("Rope, silver key and 12 GP");
    expect(state(storyId).rulebook!.goodsOffers).toEqual([]);
    expect(() => answerGoods(t.world, storyId, offer.id, true)).toThrow(/no longer waiting/);

    t.play.undo(t.world, storyId);
    expect(words()).toBe("Rope");
    t.play.redo(t.world, storyId);
    expect(words()).toBe("Rope, silver key and 12 GP");

    // Another version of the reply is another telling: nothing of the first one counts, and it asks for itself.
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(words()).toBe("Rope");
    const again = state(storyId).rulebook!.goodsOffers![0]!;
    expect(again.id).not.toBe(offer.id);
    answerGoods(t.world, storyId, again.id, false);
    expect(words()).toBe("Rope");
  });

  it("keeps a list written by hand, and still gives back what is undone after it", async () => {
    const storyId = await ready();
    changeGoods(t.world, storyId, { personId: sam(), gains: "10 GP" }, { writing: false });
    setGoods(t.world, sam(), "Lantern\n4 GP");
    expect(words()).toBe("Lantern and 4 GP");
    t.play.undo(t.world, storyId);
    // The ten gold never came: the hand-written list is less by them, and nothing shows below nothing.
    expect(words()).toBe("Lantern");
  });

  it("starts with the equipment the steps gave, until a list is written", () => {
    setSetting(t.world, { mode: "light" });
    const none = { method: "array" as const, scores: { str: 15, dex: 13, con: 14, int: 8, wis: 10, cha: 12 }, raise: null, improvements: [], classSkills: [], speciesSkill: null, expertise: [], tools: [], cantrips: [], spells: [], subclass: false, picks: {} };
    const equipped = { cls: "class:fighter", level: 1, background: null, species: null, choices: { ...none, equipment: ["A"] } };
    setSheet(t.world, sam(), { ...sheetOf(t.world, sam()), character: equipped });
    const start = startingGoods(t.world, sam());
    expect(start.things.length).toBeGreaterThan(2);
    expect(start.things.map((x) => x.name).join()).toMatch(/Chain Mail|Greatsword/);
    expect(has()).toEqual(start);
    setGoods(t.world, sam(), "");
    expect(has()).toEqual({ things: [], copper: 0 });
  });

  it("answers at its addresses", async () => {
    const storyId = await ready();
    const call = async <T,>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> => {
      const res = await api.request(`http://localhost/api/worlds/${t.world.id}${path}`, {
        method,
        headers: { host: "localhost:42070", "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, json: (await res.json()) as T };
    };
    expect((await call("PUT", `/people/${sam()}/goods`, { text: "Rope" })).status).toBe(200);
    expect((await call<Goods>("GET", `/people/${sam()}/goods`)).json).toEqual({ things: [{ name: "Rope", count: 1 }], copper: 0 });
    const got = await call<PlayState>("POST", `/stories/${storyId}/goods`, { personId: sam(), gains: "2 GP" });
    expect(got.json.rulebook!.goods!.find((g) => g.own)).toMatchObject({ copper: 200 });
    expect((await call("POST", `/stories/${storyId}/goods`, { personId: sam() })).status).toBe(400);
  });

  it("offers to end the scene once the story is somewhere else, or hours on, and a reply was written in it", async () => {
    const storyId = await ready();
    expect(state(storyId).moved).toBeNull();
    const scene = (): { place: string; storyTime: string; weather: string } => {
      const s = state(storyId).scene;
      return { place: s.place, storyTime: s.storyTime, weather: s.weather };
    };
    t.play.updateScene(t.world, storyId, { ...scene(), place: "The kitchen at home, by the window" });
    expect(state(storyId).moved).toBeNull();
    t.play.updateScene(t.world, storyId, { ...scene(), place: "Hollin's corner shop" });
    expect(state(storyId).moved).toEqual({ by: "place", from: "The kitchen at home", to: "Hollin's corner shop" });
    t.play.updateScene(t.world, storyId, { ...scene(), place: "The kitchen at home", storyTime: "2026-03-04T07:00" });
    expect(state(storyId).moved).toMatchObject({ by: "time" });
    t.play.endScene(t.world, storyId, { scene: { place: "The yard", storyTime: "2026-03-04T07:10", weather: "Rain" }, castIds: [] });
    await t.play.settled(t.world, storyId);
    expect(state(storyId).moved).toBeNull();
  });
});
