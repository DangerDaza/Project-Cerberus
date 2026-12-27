// A fight the narrator calls: how its line is read, how the app makes it a
// fight, what is said in it, and the short telling that stands for it after.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Hono } from "hono";
import { readFightTag, withoutFightTag } from "../../src/shared/rulebook-call.ts";
import { foldFights, type FightEvent } from "../../src/shared/rulebook-fight.ts";
import type { PlayState, StoryMessage } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { edited } from "../../src/server/edited.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { blockFor } from "../../src/server/rulebook/callfight.ts";
import { fightDo, fightNow, linesToTakeBack, writeTalk } from "../../src/server/rulebook/fight.ts";
import { plainFought, readFought, readTalk, TALK_RULES } from "../../src/server/rulebook/fightwords.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, listSheets, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

describe("the narrator's line", () => {
  it("is read however the narrator writes the numbers", () => {
    const read = readFightTag('He draws.\n<fight against="Goblin Warrior x3, two guards, the guard captain, Sable (Spy), 2 wolves" beside="Nettle" surprised="Nettle and Sable">an ambush at the ford</fight>');
    expect(read).toEqual({
      against: [
        { name: "Goblin Warrior", count: 3, block: "" },
        { name: "guards", count: 2, block: "" },
        { name: "guard captain", count: 1, block: "" },
        { name: "Sable", count: 1, block: "Spy" },
        { name: "wolves", count: 2, block: "" },
      ],
      beside: [{ name: "Nettle", count: 1, block: "" }],
      surprised: ["Nettle", "Sable"],
      why: "an ambush at the ford",
    });
    expect(readFightTag('<fight against="Thug (Tough) x2"/>')?.against).toEqual([{ name: "Thug", count: 2, block: "Tough" }]);
    expect(readFightTag("<fight>a brawl</fight>")).toBeUndefined();
    expect(readFightTag("A fight is on.")).toBeUndefined();
  });

  it("is never shown, not even half written", () => {
    expect(withoutFightTag('He draws.\n\n<fight against="Sarah">a brawl</fight>')).toBe("He draws.");
    for (const half of ["<", "<fi", "<fight", '<fight against="Sar', '<fight against="Sarah">a bra']) expect(withoutFightTag(`He draws.\n${half}`)).toBe("He draws.");
    expect(withoutFightTag("Two < three, and the fighter stays.")).toBe("Two < three, and the fighter stays.");
  });
});

describe("who they fight as", () => {
  it("is the creature given, the one they are, or the nearest the book has", () => {
    const as = (name: string, block = "", summary = ""): string => blockFor(srd(), { name, block }, summary).name;
    expect(as("Sable", "Spy")).toBe("Spy");
    expect(as("goblins")).toBe("Goblin Warrior");
    expect(as("wolves")).toBe("Wolf");
    expect(as("city watchmen")).toBe("Guard");
    expect(as("dock pirates")).toBe("Pirate");
    expect(as("Oskar", "", "A sellsword and enforcer for the docks.")).toBe("Tough");
    expect(as("Oskar")).toBe("Bandit");
  });
});

describe("a fold", () => {
  const line = (fight?: FightEvent, scene = false) => ({ fight, scene });
  const start: FightEvent = { type: "start", fighters: [], turn: 1, skipped: [] };
  it("hides what a telling stands for, and nothing of a fight without one", () => {
    const told = [line(), line(start), line(), line({ type: "end", outcome: "won", summary: "It was short." }), line()];
    const read = (l: (typeof told)[number]) => ({ scene: l.scene, dice: { fight: l.fight } });
    expect([...foldFights(told, read).hidden]).toEqual([told[1], told[2]]);
    expect(foldFights(told, read).blows.get(told[3]!)).toEqual([told[1], told[2]]);
    expect(foldFights([line(start), line(), line({ type: "end" })], read).hidden.size).toBe(0);
    expect(foldFights([line(start), line()], read).hidden.size).toBe(0);
  });
});

describe("answers in a fight", () => {
  const ask = { beside: [{ personId: 1, name: "Nettle Reed" }, { personId: 2, name: "Bob" }], against: [{ personId: 9, name: "Goblin 1" }] } as unknown as Parameters<typeof readTalk>[1];
  it("come only from those beside the player, two at most, each short", () => {
    const wrote = { answers: [{ who: "Goblin 1", says: "Hah!" }, { who: "nettle", says: '"On it!"', target: "goblin 1" }, { who: "Nettle Reed", says: "Again" }, { who: "Bob", says: `${"Run. ".repeat(60)}`, target: "the king" }] };
    const read = readTalk(`Here you go:\n${JSON.stringify(wrote)}`, ask);
    expect(read[0]).toEqual({ personId: 1, who: "Nettle Reed", says: "On it!", targetId: 9 });
    expect(read).toHaveLength(2);
    expect(read[1]!.says.length).toBeLessThanOrEqual(180);
    expect(read[1]!.targetId).toBeUndefined();
    expect(readTalk("no", ask)).toEqual([]);
    expect(readTalk('{"answers": "x"}', ask)).toEqual([]);
  });
});

describe("a called fight in a story", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = falls(18, 10);
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const fightOf = (storyId: number) => fightNow(t.world, storyId);
  const reply = (storyId: number): StoryMessage => state(storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
  const base = (storyId: number): string => `/api/worlds/${t.world.id}/stories/${storyId}/book/fight`;
  const post = async (storyId: number, path: string, body: unknown = {}): Promise<{ status: number; json: PlayState & { error?: string } }> => {
    const res = await api.request(`http://localhost${base(storyId)}${path}`, { method: "POST", headers: { host: "localhost:42070", "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, json: (await res.json()) as PlayState & { error?: string } };
  };
  it("begins by itself: whoever is missing is brought in with the book's numbers, and Initiative is rolled", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    await say(storyId, "I step out. This comes to blows: against Goblin Warrior x2, Walter Brask (Tough); beside Sarah; surprised Sarah; for an ambush at the gate.");
    expect(reply(storyId).text).not.toContain("<fight");
    const fight = fightOf(storyId)!;
    expect(fight.fighters.map((f) => [f.name, f.side]).sort()).toEqual([
      ["Goblin Warrior 2", "against"],
      ["Goblin Warrior", "against"],
      ["Sam Calloway", "with"],
      ["Sarah", "with"],
      ["Walter Brask", "against"],
    ]);
    expect(fight.fighters.find((f) => f.name === "Sarah")?.surprised).toBe(true);
    expect(standingIn(t.world, storyId, personId(t.world, "Goblin Warrior")).standing.hp).toBe(10);
    expect(listSheets(t.world)[walter()]?.vitals?.hpMax).toBeGreaterThan(20);
    expect(state(storyId).rulebook?.fight).toBeTruthy();
    expect(state(storyId).rulebook?.fightCall).toBeNull();
    // A second fight cannot be called while this one is on.
    await say(storyId, "This comes to blows: against Wolf; for wolves.");
    expect(fightOf(storyId)!.fighters.some((f) => f.name === "Wolf")).toBe(false);
  });

  it("is only called in a world played the Full way", async () => {
    setSetting(t.world, { mode: "light" });
    const storyId = await startStory(t, ["Sarah"]);
    await say(storyId, "This comes to blows: against Goblin Warrior; for a brawl.");
    expect(fightOf(storyId)).toBeNull();
    expect(reply(storyId).text).not.toContain("<fight");
  });

  it("goes with the reply that called it while nothing has happened in it, and holds the reply once something has", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    await say(storyId, "This comes to blows: against Goblin Warrior x2; for a brawl.");
    const people = t.world.listPeople().length;
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    // Written again, it calls the same fight: the same two goblins stand in it.
    expect(fightOf(storyId)!.fighters.filter((f) => f.side === "against")).toHaveLength(2);
    expect(t.world.listPeople()).toHaveLength(people);
    fightDo(t.world, storyId, { do: "next" }, { writing: false });
    expect(() => t.play.regenerate(t.world, storyId)).toThrow(/has been played/);
    expect(() => t.play.chooseVariant(t.world, storyId, reply(storyId).id, 0)).toThrow(/has been played/);
  });

  it("waits on a card once it is taken back, and can be begun again or let go", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    await say(storyId, "This comes to blows: against Goblin Warrior; for a brawl.");
    t.play.undo(t.world, storyId);
    expect(fightOf(storyId)).toBeNull();
    const call = state(storyId).rulebook!.fightCall!;
    expect(call).toMatchObject({ why: "a brawl", against: ["Goblin Warrior"] });
    expect((await post(storyId, `/called/${call.id}`, { yes: true })).status).toBe(200);
    expect(fightOf(storyId)!.fighters.filter((f) => f.side === "against")).toHaveLength(1);
    t.play.undo(t.world, storyId);
    expect((await post(storyId, `/called/${call.id}`, { yes: false })).json.rulebook?.fightCall).toBeNull();
    expect((await post(storyId, `/called/${call.id}`, { yes: true })).status).toBe(409);
  });

  /** Sam and Sarah against Walter, with Sam's turn first. */
  const brawl = async (): Promise<number> => {
    const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
    const attacks = [{ name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" }];
    setSheet(t.world, sam(), { vitals: vitals(20, 9), attacks });
    setSheet(t.world, sarah(), { vitals: vitals(20, 5), attacks });
    setSheet(t.world, walter(), { vitals: vitals(20, 1), attacks });
    bookDice.d20 = () => 10;
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    expect(fightOf(storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const act = (storyId: number, body: Record<string, unknown>): void => fightDo(t.world, storyId, body, { writing: false });

  it("lets the player talk to those beside them, and one told whom to go for goes for them", async () => {
    const storyId = await brawl();
    const goblin = async (): Promise<void> => {
      const { status, json } = await post(storyId, "/talk", { text: "Sarah, take Walter Brask!" });
      expect(status).toBe(200);
      const talk = json.messages.at(-1)!.dice!.talk!;
      expect(talk).toEqual({ who: "Sam Calloway", you: "Sarah, take Walter Brask!", answers: [{ personId: sarah(), who: "Sarah", says: "On Walter Brask!", targetId: walter() }] });
    };
    await goblin();
    expect((await post(storyId, "/talk", { text: "x".repeat(200) })).status).toBe(400);
    expect((await post(storyId, "/talk", { text: "  " })).status).toBe(400);
    // Nobody answers: nothing is kept.
    t.connect({ model: "stand-in-unreadable-notes" });
    const count = state(storyId).messages.length;
    expect((await post(storyId, "/talk", { text: "Anyone?" })).status).toBe(502);
    expect(state(storyId).messages).toHaveLength(count);
  });

  it("plays only the turn it was asked to play", async () => {
    const storyId = await brawl();
    expect(() => act(storyId, { do: "play", personId: walter() })).toThrow(/passed already/);
    act(storyId, { do: "next", personId: sam() });
    expect(() => act(storyId, { do: "next", personId: sam() })).toThrow(/passed already/);
    expect(fightOf(storyId)!.turn).toBe(sarah());
  });

  it("takes back the player's last move with everything the enemies did after it, and never the beginning", async () => {
    const storyId = await brawl();
    expect(linesToTakeBack(t.world, storyId)).toBe(0);
    expect((await post(storyId, "/back")).status).toBe(409);
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    act(storyId, { do: "next" });
    act(storyId, { do: "next" });
    const before = standingIn(t.world, storyId, walter()).standing.hp;
    expect(fightOf(storyId)!.turn).toBe(walter());
    act(storyId, { do: "play" });
    expect(fightOf(storyId)!.turn).toBe(sam());
    // Walter's whole turn, and Sarah's passing of hers.
    await post(storyId, "/back");
    expect(fightOf(storyId)!.turn).toBe(sarah());
    expect(standingIn(t.world, storyId, walter()).standing.hp).toBe(before);
    await post(storyId, "/back");
    expect(fightOf(storyId)!.turn).toBe(sam());
    await post(storyId, "/back");
    expect(standingIn(t.world, storyId, walter()).standing.hp).toBe(20);
    expect((await post(storyId, "/back")).status).toBe(409);
    expect(fightOf(storyId)).toBeTruthy();
  });

  it("is told in short when it is over, and the narrator reads that and none of the rolls", async () => {
    const storyId = await brawl();
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    writeTalk(t.world, storyId, { who: "Sam Calloway", you: "Stay down!", answers: [{ personId: sarah(), who: "Sarah", says: "He won't." }] });
    changeHitPoints(t.world, storyId, { personId: walter(), action: "damage", amount: 40 }, { writing: false });
    expect((await post(storyId, "/finish", { outcome: "nonsense" })).status).toBe(400);
    const { status, json } = await post(storyId, "/finish", { outcome: "won", words: "We let him crawl away." });
    expect(status).toBe(200);
    expect(json.rulebook?.fight).toBeNull();
    const end = json.messages.at(-1)!;
    expect(end.dice!.fight).toMatchObject({ type: "end", outcome: "won" });
    expect(end.text).toContain("We let him crawl away.");
    expect((await post(storyId, "/finish", { outcome: "won" })).status).toBe(409);

    await say(storyId, "I sit down.");
    const prompt = JSON.stringify(t.play.promptView(t.world, storyId, reply(storyId).id, reply(storyId).variant!.id));
    expect(prompt).toContain("<fought>");
    expect(prompt).toContain("We let him crawl away.");
    expect(prompt).not.toContain("Stay down!");
    expect(prompt).not.toMatch(/They act in this order: Sam/);
  });

  it("is read for who died and what changed hands as it was told, without its rolls", async () => {
    const storyId = await brawl();
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    changeHitPoints(t.world, storyId, { personId: walter(), action: "damage", amount: 40 }, { writing: false });
    await post(storyId, "/finish", { outcome: "won", words: "Walter Brask dies on the floor." });
    const ask = vi.spyOn(t.play.notes as unknown as { ask(job: unknown, prompt: unknown, maxTokens: number, keep?: { as: string }): Promise<unknown> }, "ask");
    await say(storyId, "I sit down.");
    const read = ask.mock.calls.filter((c) => c[3]?.as === "links").map((c) => JSON.stringify(c[1]));
    ask.mockRestore();
    expect(read).toHaveLength(1);
    expect(read[0]).toContain("A fight, in short:");
    expect(read[0]).toContain("Walter Brask dies on the floor.");
    expect(read[0]).not.toContain("Dice:");
  });

  it("is told by the app itself when no AI does, and Undo puts the fight back on", async () => {
    const storyId = await brawl();
    t.connect({ model: "stand-in-unreadable-notes" });
    const { json } = await post(storyId, "/finish", { outcome: "fled" });
    const text = json.messages.at(-1)!.text;
    expect(text).toContain("Sam Calloway");
    expect(text).not.toMatch(/\d/);
    t.play.undo(t.world, storyId);
    expect(fightOf(storyId)).toBeTruthy();
  });

  it("reads a telling as plain words, and has one of its own", () => {
    expect(readFought(" The fight was short.\n")).toBe("The fight was short.");
    const own = plainFought({ name: "Sam", outcome: "lost", words: "", why: "a brawl", people: [{ name: "Sam", side: "with", own: true, words: "down" }] });
    expect(own).toContain("Sam");
    expect(edited("fightTalk", TALK_RULES)).toBe(TALK_RULES);
  });
});
