// A fight the narrator calls: how its line is read, how the app makes it a
// fight, what is said in it, and the short telling that stands for it after.

import { feetLeft } from "../../src/shared/rulebook-turn.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Hono } from "hono";
import { readFightTag, withoutFightTag } from "../../src/shared/rulebook-call.ts";
import { foldFights, type FightEvent } from "../../src/shared/rulebook-fight.ts";
import type { PlayState, StoryMessage } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { edited } from "../../src/server/edited.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { blockFor } from "../../src/server/rulebook/callfight.ts";
import { fightDo, fightNow, linesToTakeBack, writeTalk } from "../../src/server/rulebook/fight.ts";
import { plainFought, readFought, readTalk, TALK_RULES } from "../../src/server/rulebook/fightwords.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { changeGoods, goodsOf } from "../../src/server/rulebook/goods.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, listSheets, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { readTell } from "../../src/server/rulebook/tellwords.ts";
import { stanceOf } from "../../src/shared/rulebook-tell.ts";
import { offMap } from "../helpers/offmap.ts";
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

describe("what the narrator makes of a move", () => {
  const people = [{ personId: 1, name: "Nettle Reed" }, { personId: 9, name: "Goblin 1" }];
  const read = (o: unknown) => readTell(`Here:\n${JSON.stringify(o)}`, people);
  it("is read as deeds, places and a roll with what follows either way", () => {
    expect(
      read({
        says: "Nettle dives.",
        where: [{ who: "nettle", place: "behind the cart.", cover: "half" }],
        roll: { who: "Nettle Reed", kind: "check", ability: "Dexterity", skill: "Stealth", difficulty: "hard", yes: { says: "Unseen.", next: [{ who: "Nettle Reed", way: "Advantage" }] }, no: { says: "Seen.", does: [{ do: "hurt", who: "Nettle Reed", dice: "2d6+1", kind: "Bludgeoning" }] } },
      }),
    ).toMatchObject({
      places: [{ who: 1, place: "behind the cart", cover: "half" }],
      roll: { who: 1, ability: "dex", dc: 20, yes: { next: [{ who: 1, way: "advantage" }] }, no: { does: [{ do: "hurt", who: 1, count: 2, sides: 6, plus: 1 }] } },
    });
  });
  it("is not used at all when a part of it names nobody, or asks for what the app cannot do", () => {
    expect(read({ says: "It falls.", does: [{ do: "attack", who: "Nettle Reed", target: "The King", with: "Dagger" }] })).toBeNull();
    expect(read({ says: "It falls.", does: [{ do: "kill", who: "Goblin 1" }] })).toBeNull();
    expect(read({ says: "It falls.", does: [{ do: "hurt", who: "Goblin 1", dice: "40d12" }] })).toBeNull();
    expect(read({ says: "You try.", roll: { who: "Nettle Reed", ability: "Luck", difficulty: "easy" } })).toBeNull();
    expect(readTell("You try.", people)).toBeNull();
    expect(read({ says: "" })).toBeNull();
  });
  it("counts until it is used up, the turn comes round, or the fight ends", () => {
    const tell = { tell: { who: "", you: "", says: "", places: [{ personId: 1, who: "N", place: "up the stairs", cover: "none" as const }], next: [{ personId: 1, who: "N", way: "advantage" as const }], guard: [{ personId: 1, who: "N" }] } };
    expect(stanceOf([tell]).guard.has(1)).toBe(true);
    const later = stanceOf([tell, { attack: { personId: 1 } }, { fight: { type: "turn", turn: 1, round: 2, skipped: [] } as unknown as FightEvent }]);
    expect([later.next.size, later.guard.size, later.places.size]).toEqual([0, 0, 1]);
    expect(stanceOf([tell, { fight: { type: "end" } }]).places.size).toBe(0);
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
    offMap(t.world, storyId);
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

  it("is on a map drawn from the story, and the world's next ones are not once a fight was told to go without", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    await say(storyId, "I step out. This comes to blows: against Goblin Warrior x2; beside Sarah; for an ambush at the ford.");
    const board = boardNow(t.world, storyId)!;
    expect(board.ground.id).toBe("story");
    expect(board.stands.map((s) => s.personId).sort()).toEqual(fightOf(storyId)!.fighters.map((f) => f.personId).sort());
    fightDo(t.world, storyId, { do: "map", ground: "none" }, { writing: false });
    expect(boardNow(t.world, storyId)).toBeNull();
    fightDo(t.world, storyId, { do: "end" }, { writing: false });
    await say(storyId, "This comes to blows: against Wolf; for wolves at the gate.");
    expect(fightOf(storyId)!.fighters.some((f) => f.name === "Wolf")).toBe(true);
    expect(boardNow(t.world, storyId)).toBeNull();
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
    offMap(t.world, storyId);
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

  it("does what the player tells the narrator: a fallen friend is kept from dying by a roll, and stands up only by healing", async () => {
    const storyId = await brawl();
    const down = (): string => standingIn(t.world, storyId, sarah()).standing.state;
    setSheet(t.world, sarah(), { ...listSheets(t.world)[sarah()], vitals: { ...listSheets(t.world)[sarah()]!.vitals!, deathSaves: true } });
    changeHitPoints(t.world, storyId, { personId: sarah(), action: "damage", amount: 20 }, { writing: false });
    const begun = down();
    expect(["dying", "out"]).toContain(begun);

    // The roll fails: nothing changes. It succeeds: they are no longer dying, and still not awake.
    bookDice.d20 = () => 2;
    expect((await post(storyId, "/tell", { text: "I give Sarah first aid" })).status).toBe(200);
    expect(down()).toBe(begun);
    // The action went on it, and there is no second one this turn.
    expect((await post(storyId, "/tell", { text: "I give Sarah first aid" })).json.error).toMatch(/action is used/);
    const round = (): void => {
      act(storyId, { do: "next" });
      while (fightOf(storyId)!.turn !== sam()) act(storyId, { do: "next" });
    };
    round();
    bookDice.d20 = () => 15;
    const { json } = await post(storyId, "/tell", { text: "I give Sarah first aid" });
    expect(json.messages.some((m) => m.dice?.tell?.says.includes("Only healing"))).toBe(true);
    expect(["dying", "up"]).not.toContain(down());

    // No potion is carried: it is said, and nobody is healed by words.
    round();
    const without = await post(storyId, "/tell", { text: "I pour a potion into Sarah" });
    expect(without.json.messages.at(-1)!.dice!.tell!.missed).toHaveLength(1);
    expect(standingIn(t.world, storyId, sarah()).standing.hp).toBe(0);
    changeGoods(t.world, storyId, { personId: sam(), gains: "Potion of Healing" }, { writing: false });
    round();
    await post(storyId, "/tell", { text: "I pour a potion into Sarah" });
    expect(standingIn(t.world, storyId, sarah()).standing.hp).toBe(10);
    expect(goodsOf(t.world, sam()).things).toHaveLength(0);

    // All of one telling is taken back in one press.
    await post(storyId, "/back");
    expect(standingIn(t.world, storyId, sarah()).standing.hp).toBe(0);
    expect(goodsOf(t.world, sam()).things).toHaveLength(1);
  });

  it("strikes when told to, on their own turn only, and where someone stands counts", async () => {
    const storyId = await brawl();
    const told = await post(storyId, "/tell", { text: "I strike Walter Brask" });
    expect(told.json.messages.at(-1)!.dice!.attack).toMatchObject({ personId: sam() });
    expect(standingIn(t.world, storyId, walter()).standing.hp).toBeLessThan(20);

    // The Help action takes the action the blow took: it is said, and nothing is left on Walter.
    const spent = await post(storyId, "/tell", { text: "I help Sarah against Walter Brask" });
    expect(spent.json.messages.at(-1)!.dice!.tell!.missed?.[0]).toMatch(/Sam Calloway: .*action is used/);
    expect(lastingNow(t.world, storyId).filter((g) => g.what === "distracted")).toHaveLength(0);
    const all = (): void => [1, 2, 3].forEach(() => act(storyId, { do: "next" }));
    all();
    await post(storyId, "/tell", { text: "I help Sarah against Walter Brask" });
    act(storyId, { do: "next" });
    attackWith(t.world, storyId, { personId: sarah(), targetId: walter(), attack: "Fists" }, { writing: false });
    expect(state(storyId).messages.at(-1)!.text).toContain("the higher of");
    all();
    attackWith(t.world, storyId, { personId: sarah(), targetId: walter(), attack: "Fists" }, { writing: false });
    expect(state(storyId).messages.at(-1)!.text).not.toContain("the higher of");

    await post(storyId, "/tell", { text: "I get behind the barrel" });
    expect(stanceNow(t.world, storyId).places.get(sarah())).toMatchObject({ place: "behind the barrel", cover: "half" });
    act(storyId, { do: "next" });
    const late = await post(storyId, "/tell", { text: "I strike Walter Brask" });
    expect(late.status).toBe(409);
    expect(late.json.error).toMatch(/Walter Brask's turn/);
  });

  it("holds as many attacks as the class gives, one action and one Reaction, and Undo gives them back", async () => {
    const storyId = await brawl();
    const fists = (who: number, at: number): unknown => attackWith(t.world, storyId, { personId: who, targetId: at, attack: "Fists" }, { writing: false });
    fists(sam(), walter());
    expect(() => fists(sam(), walter())).toThrow(/holds one attack/);
    // Off their turn nobody strikes without an opening.
    expect(() => fists(walter(), sam())).toThrow(/not their turn/);
    await post(storyId, "/back");
    fists(sam(), walter());
    // Outside a fight nobody counts.
    act(storyId, { do: "end" });
    fists(sam(), walter());
    fists(sam(), walter());
  });

  it("has a mastery happen by itself: Graze on a miss, Vex, Sap, Slow and Topple after a hit", async () => {
    const storyId = await brawl();
    const armed = (...names: string[]): void => {
      const sheet = listSheets(t.world)[sam()]!;
      setSheet(t.world, sam(), { ...sheet, scores: { ...sheet.scores, str: 16 }, attacks: names.map((name) => ({ name, reach: "melee" as const, span: "", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Slashing" as const }], rider: `Mastery, ${name}: as the book has it.` })) });
    };
    const last = () => state(storyId).messages.at(-1)!;
    const strike = (die: number, attack: string) => {
      bookDice.d20 = () => die;
      attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack }, { writing: false });
      return last();
    };
    const round = (): void => [1, 2, 3].forEach(() => act(storyId, { do: "next" }));
    const hp = (): number => standingIn(t.world, storyId, walter()).standing.hp;
    armed("Graze", "Vex", "Sap", "Topple", "Slow");

    // A miss still takes the ability modifier, and the narrator is told so.
    const missed = strike(2, "Graze");
    expect(missed.dice!.attack!.hit).toBe(false);
    expect(hp()).toBe(17);
    expect(missed.text).toMatch(/misses\. Graze: .* takes Slashing damage/);

    round();
    expect(strike(12, "Vex").text).toContain("Vex: Sam Calloway has Advantage");
    round();
    expect(strike(12, "Sap").dice!.attack!.mode).toBe("advantage");
    act(storyId, { do: "next" });
    act(storyId, { do: "next" });
    attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, { writing: false });
    expect(last().dice!.attack!.mode).toBe("disadvantage");
    changeHitPoints(t.world, storyId, { personId: walter(), action: "heal", amount: 20 }, { writing: false });
    act(storyId, { do: "next" });
    strike(8, "Topple");
    expect(last().dice!.attack!.mastery!.save).toMatchObject({ dc: 13, success: false });
    expect(stanceNow(t.world, storyId).prone.has(walter())).toBe(true);
    // Sarah strikes at someone on the ground, who is up again on his own turn.
    act(storyId, { do: "next" });
    attackWith(t.world, storyId, { personId: sarah(), targetId: walter(), attack: "Fists" }, { writing: false });
    expect(last().dice!.attack!.mode).toBe("advantage");
    act(storyId, { do: "next" });
    expect(stanceNow(t.world, storyId).prone.size).toBe(0);
  });

  const classed = (who: number, cls: string, level: number): void => {
    const sheet = listSheets(t.world)[who]!;
    setSheet(t.world, who, { ...sheet, character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores: sheet.scores, subclass: level >= 3 } } as never });
  };

  it("lets a Rogue hide, run or take aim for the Bonus Action, and only where the book lets them", async () => {
    const storyId = await brawl();
    classed(sam(), "rogue", 3);
    const use = (action: string, choice?: string) => useFeature(t.world, storyId, { personId: sam(), action, choice }, { writing: false });
    const round = (): void => [1, 2, 3].forEach(() => act(storyId, { do: "next" }));
    const why = (id: string): string => state(storyId).rulebook!.uses!.find((u) => u.personId === sam())!.actions.find((a) => a.id === id)!.why;

    expect(() => use("cunning-action", "Hide")).toThrow("There is nothing to hide behind, and no fog or darkness that no enemy sees into. Tell the narrator where they go first.");
    use("steady-aim");
    expect(why("cunning-action")).toMatch(/Bonus Action is used/);
    expect(() => use("cunning-action", "Dash")).toThrow(/Bonus Action is used/);
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    expect(state(storyId).messages.at(-1)!.dice!.attack).toMatchObject({ mode: "advantage" });

    round();
    use("cunning-action", "Dash");
    round();
    const place = { who: "Sam Calloway", you: "", says: "", places: [{ personId: sam(), who: "Sam Calloway", place: "behind the oven", cover: "three-quarters" as const }] };
    t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "x", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell: place, spends: { personId: sam(), costs: [], feet: 10 } } });
    expect(why("steady-aim")).toMatch(/have moved/);
    bookDice.d20 = () => 19;
    use("cunning-action", "Hide");
    expect(state(storyId).messages.at(-1)!.text).toContain("Check for Sam Calloway, Dexterity (Stealth): d20 rolled 19");
    expect(stanceNow(t.world, storyId).hidden.has(sam())).toBe(true);
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    expect(state(storyId).messages.at(-1)!.dice!.attack!.because).toContain("Hidden: Advantage.");
    expect(stanceNow(t.world, storyId).hidden.size).toBe(0);
    act(storyId, { do: "end" });
    expect(() => use("cunning-action", "Dash")).toThrow(/Only in a fight/);
  });

  it("lets a Berserker strike back at who hurt them, once, outside what the turn holds", async () => {
    const storyId = await brawl();
    const strike = (by: number, at: number, back: boolean) => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists", back }, { writing: false });
    act(storyId, { do: "next" });
    act(storyId, { do: "next" });
    strike(walter(), sam(), false);
    expect(() => strike(sam(), walter(), true)).toThrow(/no Retaliation/);
    classed(sam(), "barbarian", 10);
    act(storyId, { do: "next" });
    strike(sam(), walter(), true);
    expect(linesToTakeBack(t.world, storyId)).toBe(1);
    // It cost nothing of the turn that has begun since: both attacks of the action are still there.
    expect(() => strike(sam(), walter(), true)).toThrow(/answers a blow at once/);
    strike(sam(), walter(), false);
    strike(sam(), walter(), false);
    expect(() => strike(sam(), walter(), false)).toThrow(/2 attacks/);
  });

  it("has an enemy strike at whoever leaves their reach, once a round, unless they slip away or stay close", async () => {
    const storyId = await brawl();
    const tell = async (text: string): Promise<StoryMessage[]> => {
      const before = state(storyId).messages.length;
      const { status, json } = await post(storyId, "/tell", { text });
      expect(status).toBe(200);
      return json.messages.slice(before);
    };
    const round = (): void => [1, 2, 3].forEach(() => act(storyId, { do: "next" }));
    const hit = (by: number, at: number): unknown => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, { writing: false });
    const beside = (): boolean => stanceNow(t.world, storyId).near.get(sam())?.has(walter()) === true;
    const hp = (): number => standingIn(t.world, storyId, sam()).standing.hp;

    // Nobody is beside anybody yet.
    expect(await tell("I get behind the cart")).toHaveLength(1);
    hit(sam(), walter());
    expect(beside()).toBe(true);
    round();
    expect((await tell("I stay close to Walter Brask behind the cart")).some((m) => m.dice?.attack)).toBe(false);
    expect(beside()).toBe(true);
    round();
    expect((await tell("I slip away behind the barrel")).some((m) => m.dice?.attack)).toBe(false);
    expect(beside()).toBe(false);

    round();
    hit(sam(), walter());
    const lines = await tell("I get behind the cart");
    expect(lines.map((m) => (m.dice?.attack ? "blow" : "told"))).toEqual(["told", "blow", "told"]);
    expect(lines[1]!.text).toMatch(/^An Opportunity Attack, as Sam Calloway leaves their reach\. Attack roll for Walter Brask/);
    expect(hp()).toBeLessThan(20);
    expect(beside()).toBe(false);
    // One press takes back the move and the blow it cost.
    await post(storyId, "/back");
    expect([hp(), beside()]).toEqual([20, true]);

    // Brought down before they get away: they are where they were.
    changeHitPoints(t.world, storyId, { personId: sam(), action: "damage", amount: 19 }, { writing: false });
    const fell = await tell("I get behind the gate");
    expect(fell.at(-1)!.text).toContain("brought down before they get away");
    expect(stanceNow(t.world, storyId).places.get(sam())?.place).not.toBe("behind the gate");
  });

  /** Sarah hides someone with Greater Invisibility, when her turn comes. */
  const hides = (storyId: number, who: number): void => {
    const spells = ["Greater Invisibility"].map((name) => ({ name, per: 0, asLevel: 0 }));
    setSheet(t.world, sarah(), { ...listSheets(t.world)[sarah()]!, scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 }, proficiency: 3, casting: { ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells } });
    for (let n = 0; n < 6 && fightOf(storyId)!.turn !== sarah(); n++) act(storyId, { do: "next" });
    castSpell(t.world, storyId, { personId: sarah(), spell: "Greater Invisibility", targets: [who] }, { writing: false });
  };

  it("gives no enemy a blow at someone Invisible who leaves their reach", async () => {
    // playing-the-game/combat/opportunity-attacks: "You can make an Opportunity Attack when a creature that you can see leaves your reach."
    const storyId = await brawl();
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    expect(stanceNow(t.world, storyId).near.get(sam())?.has(walter())).toBe(true);
    hides(storyId, sam());
    [1, 2].forEach(() => act(storyId, { do: "next" }));
    expect(fightOf(storyId)!.turn).toBe(sam());
    const before = state(storyId).messages.length;
    const { status, json } = await post(storyId, "/tell", { text: "I get behind the cart" });
    expect(status).toBe(200);
    // Seen, this move cost a blow (the test above): unseen, it is only told.
    expect((json.messages as StoryMessage[]).slice(before).map((m) => (m.dice?.attack ? "blow" : "told"))).toEqual(["told"]);
    expect(stanceNow(t.world, storyId).near.get(sam())?.has(walter())).not.toBe(true);
  });

  it("offers nobody a blow at an enemy who runs unseen", async () => {
    const storyId = await brawl();
    act(storyId, { do: "end" });
    await say(storyId, "This comes to blows: against Walter Brask, Goblin Warrior; beside Sarah; for a brawl in the yard.");
    offMap(t.world, storyId);
    for (let n = 0; n < 6 && fightOf(storyId)!.turn !== sam(); n++) act(storyId, { do: "next" });
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    hides(storyId, walter());
    fightDo(t.world, storyId, { do: "leave", personId: walter() }, { writing: false, ran: true });
    expect(fightOf(storyId)!.fighters.some((f) => f.personId === walter())).toBe(false);
    expect(() => attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists", back: true }, { writing: false })).toThrow("Walter Brask is Invisible, and an Opportunity Attack is for someone Sam Calloway can see leave.");
  });

  it("has an enemy make no Opportunity Attack at whoever charmed them", async () => {
    // rules-glossary/rules-definitions/charmed-condition: "You can't attack the charmer or target the charmer with damaging abilities or magical effects."
    const storyId = await brawl();
    const spells = ["Charm Person"].map((name) => ({ name, per: 0, asLevel: 0 }));
    setSheet(t.world, sam(), { ...listSheets(t.world)[sam()]!, scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 }, proficiency: 3, casting: { ability: "wis", level: 3, slots: [4, 2], pact: null, dc: null, attack: null, spells } });
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    [1, 2, 3].forEach(() => act(storyId, { do: "next" }));
    expect(fightOf(storyId)!.turn).toBe(sam());
    castSpell(t.world, storyId, { personId: sam(), spell: "Charm Person", targets: [walter()] }, { writing: false });
    expect(lastingNow(t.world, storyId).some((g) => g.what === "charmed" && g.personId === walter() && g.by === sam())).toBe(true);
    expect(stanceNow(t.world, storyId).near.get(sam())?.has(walter())).toBe(true);
    const before = state(storyId).messages.length;
    const { status, json } = await post(storyId, "/tell", { text: "I get behind the cart" });
    expect(status).toBe(200);
    // Uncharmed, this move cost a blow (two tests above): charmed, he lets them go.
    expect((json.messages as StoryMessage[]).slice(before).some((m) => m.dice?.attack)).toBe(false);
    expect(stanceNow(t.world, storyId).near.get(sam())?.has(walter())).not.toBe(true);
    expect(lastingNow(t.world, storyId).some((g) => g.what === "charmed" && g.personId === walter())).toBe(true);
  });

  it("does a hold the player tells it: whoever is held stays where they are, and nobody is held by a word alone", async () => {
    const storyId = await brawl();
    const kept = bookDice.d20;
    bookDice.d20 = () => 2;
    try {
      const tell = (text: string) => post(storyId, "/tell", { text });
      const { status, json } = await tell("I grab Walter Brask");
      expect(status).toBe(200);
      expect(json.messages.some((m) => m.dice?.use?.action === "grapple" && m.dice.spends?.costs[0] === "attack")).toBe(true);
      expect(stanceNow(t.world, storyId).near.get(sam())?.has(walter())).toBe(true);
      for (let n = 0; n < 4 && fightOf(storyId)!.turn !== walter(); n++) act(storyId, { do: "next" });
      // Held, he gets behind nothing.
      await tell("Walter Brask gets behind the cart");
      expect(stanceNow(t.world, storyId).places.get(walter())?.place ?? "").not.toBe("behind the cart");
      for (let n = 0; n < 4 && fightOf(storyId)!.turn !== sam(); n++) act(storyId, { do: "next" });
      const free = await tell("I let go of Walter Brask");
      expect(free.json.messages.some((m) => m.dice?.lifts?.some((l) => l.personId === walter()))).toBe(true);
    } finally {
      bookDice.d20 = kept;
    }
  });

  it("lets a Champion move half their Speed after a Critical Hit, with no opening for anyone, and only at once", async () => {
    const storyId = await brawl();
    setSheet(t.world, sam(), { ...listSheets(t.world)[sam()]!, features: ["remarkable-athlete"] });
    const swing = (d20: number): void => {
      bookDice.d20 = () => d20;
      attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
      bookDice.d20 = () => 10;
    };
    const feet = (): number => feetLeft(turnLeftNow(t.world, storyId, sam())!.left, 30);
    const tell = async (text: string): Promise<StoryMessage[]> => (await post(storyId, "/tell", { text })).json.messages;
    const blows = (list: StoryMessage[]): number => list.filter((m) => m.dice?.attack?.personId === walter()).length;

    swing(20);
    expect(state(storyId).messages.at(-1)!.text).toContain("Remarkable Athlete: Sam Calloway can move half their Speed at once");
    expect(feet()).toBe(45);
    // The stand-in's move is 15 feet: all of it is the step, and none of the turn's own.
    expect(blows(await tell("I get behind the cart"))).toBe(0);
    expect(feet()).toBe(30);
    await post(storyId, "/back");
    expect(feet()).toBe(45);

    // An ordinary hit gives nothing, and the step is gone once something else was done.
    await post(storyId, "/back");
    swing(10);
    expect(feet()).toBe(30);
    expect(blows(await tell("I get behind the cart"))).toBe(1);
  });

  it("offers a blow at an enemy who runs, for the Reaction", async () => {
    const storyId = await brawl();
    act(storyId, { do: "end" });
    await say(storyId, "This comes to blows: against Walter Brask, Goblin Warrior; beside Sarah; for a brawl in the yard.");
    offMap(t.world, storyId);
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    const back = (by: number) => attackWith(t.world, storyId, { personId: by, targetId: walter(), attack: "Fists", back: true }, { writing: false });
    await post(storyId, "/tell", { text: "I scare Walter Brask" });
    expect(fightOf(storyId)!.fighters.some((f) => f.personId === walter())).toBe(false);
    expect(() => back(sarah())).toThrow(/no Retaliation/);
    back(sam());
    expect(state(storyId).messages.at(-1)!.text).toMatch(/^An Opportunity Attack, as Walter Brask turns to run/);
    expect(() => back(sam())).toThrow(/Reaction is used/);
  });

  it("plays a Multiattack whole, and holds whoever makes one by hand to it", async () => {
    const storyId = await brawl();
    const claw = { name: "Claw", reach: "melee" as const, span: "", bonus: 5, damage: [{ count: 1, sides: 4, plus: 0, kind: "Slashing" as const }], rider: "" };
    const says = "The beast makes one Bite attack and two Claw attacks.";
    for (const who of [walter(), sam()]) setSheet(t.world, who, { ...listSheets(t.world)[who]!, attacks: [claw, { ...claw, name: "Bite" }, { ...claw, name: "Kick" }], multiattack: says });
    const strike = (attack: string) => attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack }, { writing: false });
    strike("Bite");
    expect(() => strike("Bite")).toThrow(/no Bite left/);
    strike("Claw");
    strike("Claw");
    expect(() => strike("Claw")).toThrow(/Multiattack is all made/);
    act(storyId, { do: "next" });
    act(storyId, { do: "next" });
    const before = state(storyId).messages.length;
    act(storyId, { do: "play" });
    expect(state(storyId).messages.slice(before).flatMap((m) => m.dice?.attack?.name ?? []).sort()).toEqual(["Bite", "Claw", "Claw"]);
    // What is no part of it is an action of one attack.
    strike("Kick");
    expect(() => strike("Claw")).toThrow(/holds one attack/);
  });

  it("keeps nothing when the narrator's answer cannot be read, or the telling is too long", async () => {
    const storyId = await brawl();
    t.connect({ model: "stand-in-unreadable-notes" });
    const count = state(storyId).messages.length;
    expect((await post(storyId, "/tell", { text: "I climb the shelf" })).status).toBe(502);
    expect((await post(storyId, "/tell", { text: "x".repeat(401) })).status).toBe(400);
    expect((await post(storyId, "/tell", { text: " " })).status).toBe(400);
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
    // The one thing done in it so far: it was taken off its map.
    expect(linesToTakeBack(t.world, storyId)).toBe(1);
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
    // Then it is on the map it began on again, and what began it stays.
    expect((await post(storyId, "/back")).status).toBe(200);
    expect(boardNow(t.world, storyId)).not.toBeNull();
    expect(linesToTakeBack(t.world, storyId)).toBe(0);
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
