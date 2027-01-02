// Turns the party takes for itself (docs/rulebook.md R179): what somebody on the player's side does when the app plays
// them, and why.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { changeGoods } from "../../src/server/rulebook/goods.ts";
import { getSetting, setSetting } from "../../src/server/rulebook/light.ts";
import { choose, d20Chance, fellChance, guardWorth, harmWorth, healWorth, slotWorth, type Choice } from "../../src/shared/rulebook-choose.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
let f: SpellFight;

/** A Druid of level 3, and the toad's like: big, slow to fall, with a grip on whoever it bites. */
const DRUID = {
  scores: { str: 8, dex: 12, con: 14, int: 14, wis: 17, cha: 10 },
  proficiency: 2,
  vitals: vitals(24, { ac: 14 }),
  attacks: [{ ...blow("Sickle", 4), bonus: 1, damage: [{ count: 1, sides: 4, plus: -1, kind: "Slashing" }] }, { ...blow("Quarterstaff", 6, "Bludgeoning"), bonus: 1, damage: [{ count: 1, sides: 6, plus: -1, kind: "Bludgeoning" }] }],
};
const casting = (spells: string[], slots = [4, 2]): object => ({ ability: "wis", level: 3, slots: [...slots, 0, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });
const KNOWS = ["Guidance", "Produce Flame", "Shillelagh", "Cure Wounds", "Entangle", "Faerie Fire", "Healing Word", "Moonbeam"];
const TOAD = { vitals: vitals(39, { ac: 11 }), attacks: [{ ...blow("Bite", 6, "Piercing"), bonus: 4, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }, { count: 2, sides: 4, plus: 0, kind: "Poison" }] }] };

const hurt = (who: number, amount: number): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount }, quiet);
/** Walter Brask has hold of somebody. */
const holds = (who: number): void => {
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives: [{ what: "grappled", personId: who, who: "Sarah", by: f.walter, source: "Grapple", until: "fight", bound: true, escape: 12 }] };
  f.t.world.addMessage({ storyId: f.storyId, sceneId: f.t.world.currentScene(f.storyId)!.id, turnId: null, role: "event", kind: "dice", text: "Walter Brask has hold of Sarah.", data });
};
/** Sarah's turn, played, and what came of it: the lines from the first of it to the one that passes the turn on. */
const plays = (): { text: string; dice: DiceRoll }[] => {
  const before = f.lines().length;
  f.play();
  return f.lines().slice(before);
};
const why = (lines: { dice: DiceRoll }[]): string[] => lines.flatMap((l) => (l.dice.tell?.thinks ? [l.dice.tell.says] : []));

beforeEach(() => {
  f = spellFight([]);
  f.sheet("walter", TOAD);
});
afterEach(() => f.done());

describe("a Druid in the grip of something big", () => {
  it("heals herself when another bite could bring her down, and says so without a number", async () => {
    f.sheet("sarah", { ...DRUID, casting: casting(KNOWS) });
    await f.begin();
    hurt(f.sarah, 16);
    hurt(f.walter, 22);
    holds(f.sarah);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah heals themselves: another blow could bring them down."]);
    expect(lines.some((l) => l.dice.cast?.spell === "Cure Wounds")).toBe(true);
    expect(why(lines)[0]).not.toMatch(/\d/);
  });

  it("whole, she does not swing a Sickle at it", async () => {
    f.sheet("sarah", { ...DRUID, casting: casting(KNOWS) });
    await f.begin();
    holds(f.sarah);
    f.until(f.sarah);
    const lines = plays();
    expect(lines.some((l) => l.text.includes("with Sickle"))).toBe(false);
  });

  it("with no spell worth casting, she tries to get free", async () => {
    f.sheet("sarah", { ...DRUID });
    await f.begin();
    holds(f.sarah);
    f.until(f.sarah);
    const lines = plays();
    expect(lines.some((l) => l.text.includes("tries to get out of"))).toBe(true);
  });
});

describe("what else they think of", () => {
  const sword = blow("Longsword");
  it("goes for whoever they were told to, and for whoever is nearly down when nobody told them", async () => {
    f.sheet("sarah", { attacks: [sword] });
    await f.begin();
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah goes for Walter Brask."]);
    expect(lines.at(-1)!.dice.fight?.type).toBe("turn");
  });

  it("drinks what they carry when the next blow could bring them down, and still strikes with their action", async () => {
    f.sheet("sarah", { attacks: [sword] });
    await f.begin();
    changeGoods(f.t.world, f.storyId, { personId: f.sarah, gains: "Potion of Healing" }, quiet);
    hurt(f.sarah, 53);
    f.d20s(10);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toHaveLength(1);
    expect(lines.some((l) => l.text.includes("drinks a Potion of Healing"))).toBe(true);
    expect(lines.some((l) => l.dice.attack)).toBe(true);
    expect(f.hp(f.sarah)).toBeGreaterThan(7);
  });

  it("goes to somebody who is dying before anything else, with a spell where they have one", async () => {
    f.sheet("sarah", { ...DRUID, casting: casting(["Healing Word", "Produce Flame"]) });
    await f.begin();
    hurt(f.sam, 60);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah goes to Sam Calloway, who is down."]);
    expect(f.hp(f.sam)).toBeGreaterThan(0);
  });

  it("stops the bleeding where they have no magic for it", async () => {
    f.sheet("sarah", { attacks: [sword] });
    setSetting(f.t.world, { ownMayDie: true });
    await f.begin();
    hurt(f.sam, 60);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah kneels by Sam Calloway, who is dying."]);
    expect(lines.some((l) => l.text.includes("Medicine"))).toBe(true);
  });

  it("holds on to a spell they concentrate on, and casts no second one that would end it", async () => {
    f.sheet("sarah", { ...DRUID, casting: casting(["Moonbeam", "Faerie Fire"]) });
    f.sheet("walter", { ...TOAD, vitals: vitals(200, { ac: 11 }) });
    await f.begin();
    f.until(f.sarah);
    plays();
    const first = f.holding(f.sarah);
    expect(["Moonbeam", "Faerie Fire"]).toContain(first);
    f.until(f.sarah);
    const lines = plays();
    expect(lines.filter((l) => l.dice.cast && l.dice.cast.spell !== first)).toEqual([]);
    expect(f.holding(f.sarah)).toBe(first);
  });

  it("moves a Moonbeam onto whoever is out of it", async () => {
    f.sheet("sarah", { ...DRUID, casting: casting(["Moonbeam"]) });
    f.sheet("walter", { ...TOAD, vitals: vitals(200, { ac: 11 }) });
    await f.begin();
    f.until(f.sarah);
    plays();
    f.play();
    f.until(f.sarah);
    expect(f.whats(f.walter)).not.toContain("within");
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah moves Moonbeam onto Walter Brask."]);
    expect(lines.some((l) => l.dice.cast?.spell === "Moonbeam")).toBe(true);
  });

  it("rolls a Flaming Sphere at somebody for a Bonus Action, and has their action still: never at who is right beside them", async () => {
    f.sheet("sarah", { ...DRUID, attacks: [blow("Shortbow", 6, "Piercing", "ranged")], casting: casting(["Flaming Sphere"]) });
    f.sheet("walter", { ...TOAD, vitals: vitals(200, { ac: 11 }) });
    await f.begin("open");
    f.put(f.sam, 2, 2);
    f.put(f.sarah, 8, 8);
    f.put(f.walter, 9, 8);
    f.until(f.sarah);
    f.cast("Flaming Sphere", [], { area: { x: 12, y: 12 } }, f.sarah);
    f.next();
    f.until(f.sarah);
    f.put(f.sarah, 8, 8);
    f.put(f.walter, 9, 8);
    expect(why(plays())).not.toContain("Sarah rolls the sphere at Walter Brask.");
    f.until(f.sarah);
    f.put(f.sarah, 8, 3);
    f.put(f.walter, 12, 8);
    const lines = plays();
    expect(why(lines)).toContain("Sarah rolls the sphere at Walter Brask.");
    const rolled = lines.find((l) => l.dice.cast?.spell === "Flaming Sphere")!;
    expect(rolled.dice.cast!.results.map((r) => [r.targetId, !!r.save])).toEqual([[f.walter, true]]);
    expect(lines.some((l) => l.dice.attack)).toBe(true);
  });

  it("an enemy goes by the plain rules, and says no reason", async () => {
    await f.begin();
    f.until(f.walter);
    expect(why(plays())).toEqual([]);
  });

  it("one press of Take it back takes the whole turn, and it is theirs again", async () => {
    f.sheet("sarah", { attacks: [sword] });
    await f.begin();
    f.until(f.sarah);
    const before = f.lines().length;
    plays();
    f.takeBack();
    expect(f.lines()).toHaveLength(before);
    expect(f.left(f.sarah).actions).toBe(1);
  });

  it("a world has them act for themselves unless it was asked not to", () => {
    expect(getSetting(f.t.world).partyActs).toBe(true);
    expect(setSetting(f.t.world, { partyActs: false }).partyActs).toBe(false);
    expect(setSetting(f.t.world, { mode: "full" }).partyActs).toBe(false);
  });
});

describe("on a map", () => {
  const bow = blow("Shortbow", 6, "Piercing", "ranged");
  const at = (who: number) => f.t.play.getState(f.t.world, f.storyId).rulebook!.map!.stands.find((s) => s.personId === who)!;
  const feet = (a: number, b: number): number => Math.max(Math.abs(at(a).x - at(b).x), Math.abs(at(a).y - at(b).y)) * 5;

  it("an archer shoots, and is farther off when they are done", async () => {
    f.sheet("sarah", { attacks: [bow] });
    f.sheet("walter", { attacks: [blow("Club")], vitals: vitals(200, { speed: 20 }) });
    await f.begin("open");
    f.put(f.sarah, 9, 8);
    f.put(f.sam, 3, 14);
    f.put(f.walter, 9, 4);
    f.until(f.sarah);
    const before = feet(f.sarah, f.walter);
    const lines = plays();
    expect(lines.some((l) => l.text.includes("with Shortbow"))).toBe(true);
    expect(feet(f.sarah, f.walter)).toBeGreaterThan(before);
  });

  it("whoever is badly hurt and at arm's length gets away with care", async () => {
    f.sheet("sarah", { attacks: [blow("Dagger", 4, "Piercing")] });
    f.sheet("walter", { attacks: [{ ...blow("Maul", 12), damage: [{ count: 3, sides: 12, plus: 2, kind: "Bludgeoning" }] }], vitals: vitals(200, { speed: 20 }) });
    await f.begin("open");
    f.put(f.sarah, 9, 5);
    f.put(f.sam, 3, 14);
    f.put(f.walter, 9, 4);
    hurt(f.sarah, 52);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah falls back: another blow could bring them down."]);
    expect(lines.some((l) => l.dice.tell?.slips)).toBe(true);
    expect(feet(f.sarah, f.walter)).toBeGreaterThan(25);
  });

  it("a healthy fighter with a blade stays where the fight is", async () => {
    f.sheet("sarah", { attacks: [blow("Longsword")] });
    await f.begin("open");
    f.put(f.sarah, 9, 5);
    f.put(f.walter, 9, 4);
    f.until(f.sarah);
    plays();
    expect(feet(f.sarah, f.walter)).toBe(5);
  });

  it("throws no Fireball where it would catch a friend for one enemy", async () => {
    f.sheet("sarah", { ...DRUID, casting: { ...casting(["Fireball", "Fire Bolt"], [4, 3]), level: 5, slots: [4, 3, 2, 0, 0, 0, 0, 0, 0] } });
    f.sheet("walter", { attacks: [blow("Club")], vitals: vitals(30) });
    f.sheet("sam", { vitals: vitals(20), attacks: [blow("Longsword")] });
    await f.begin("open");
    f.put(f.sarah, 9, 14);
    f.put(f.sam, 9, 5);
    f.put(f.walter, 9, 4);
    f.until(f.sarah);
    plays();
    expect(f.hp(f.sam)).toBe(20);
  });
});

describe("a friend in trouble", () => {
  it("draws somebody off a friend who is badly hurt", async () => {
    f.sheet("sarah", { attacks: [blow("Longsword")] });
    f.sheet("walter", { attacks: [{ ...blow("Maul", 12), damage: [{ count: 2, sides: 12, plus: 2, kind: "Bludgeoning" }] }], vitals: vitals(200) });
    await f.begin();
    f.hit(f.sam, f.walter);
    hurt(f.sam, 50);
    f.until(f.sarah);
    expect(why(plays())).toEqual(["Sarah goes for Walter Brask, to draw them off Sam Calloway."]);
  });

  it("never leaves the player's character behind", async () => {
    f.sheet("sarah", { attacks: [blow("Dagger", 4, "Piercing")] });
    f.sheet("walter", { attacks: [{ ...blow("Maul", 12), damage: [{ count: 3, sides: 12, plus: 2, kind: "Bludgeoning" }] }], vitals: vitals(200) });
    await f.begin();
    hurt(f.sarah, 52);
    f.until(f.sarah);
    expect(why(plays()).join()).not.toContain("runs");
  });

  it("runs from a lost fight once the player's character is dead and nobody is left to save", async () => {
    f.sheet("sarah", { attacks: [blow("Dagger", 4, "Piercing")] });
    f.sheet("walter", { attacks: [{ ...blow("Maul", 12), damage: [{ count: 3, sides: 12, plus: 2, kind: "Bludgeoning" }] }], vitals: vitals(200) });
    setSetting(f.t.world, { ownMayDie: true });
    await f.begin();
    hurt(f.sarah, 52);
    hurt(f.sam, 400);
    f.until(f.sarah);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah runs: nobody is left to save, and the fight is lost."]);
    expect(lines.some((l) => l.dice.fight?.type === "leave")).toBe(true);
  });
});

describe("the scale", () => {
  const at = (hp: number, deals: number, chance = 0.6) => ({ hp, max: 24, output: 6, incoming: [{ chance, deals }] });

  it("knows how likely some blows bring somebody down", () => {
    expect(fellChance(30, [{ chance: 1, deals: 10 }])).toBe(0);
    expect(fellChance(5, [{ chance: 0.5, deals: 20 }])).toBeCloseTo(0.5);
    expect(fellChance(0, [])).toBe(1);
  });

  it("knows a d20", () => {
    expect(d20Chance(5, 15, "normal")).toBeCloseTo(0.55);
    expect(d20Chance(5, 15, "advantage")).toBeGreaterThan(0.75);
    expect(d20Chance(0, 40, "normal")).toBeCloseTo(0.05);
    expect(d20Chance(1, 12, "normal", false)).toBeCloseTo(0.5);
  });

  it("heals whoever could drop, gets up whoever is down, and leaves a scratch", () => {
    expect(healWorth(at(8, 10), 11)).toBeGreaterThan(healWorth(at(20, 10), 4));
    expect(healWorth(at(0, 10), 5)).toBeGreaterThan(healWorth(at(8, 10), 5));
    expect(healWorth(at(24, 10), 11)).toBe(0);
  });

  it("likes the blow that ends it, keeps big slots for what lasts, and guards only the badly hurt", () => {
    const blows = [{ chance: 0.7, deals: 8 }];
    expect(harmWorth({ hp: 6, output: 10 }, blows)).toBeGreaterThan(harmWorth({ hp: 40, output: 10 }, blows));
    expect(slotWorth(3, 10)).toBeGreaterThan(slotWorth(3, 200));
    expect(slotWorth(0, 10)).toBe(0);
    expect(guardWorth(at(20, 22))).toBe(0);
    expect(guardWorth(at(8, 10))).toBeGreaterThan(0);
  });

  it("makes ready first, but not where something better needs the same part of the turn", () => {
    const one = (key: string, worth: number, takes: Choice["takes"], first?: true): Choice => ({ key, worth, takes, says: "", ...(first ? { first } : {}) });
    expect(choose([one("hit", 9, "action"), one("rage", 3, "bonus", true)])?.key).toBe("rage");
    expect(choose([one("hit", 9, "action"), one("rage", 3, "bonus", true), one("heal", 8, "bonus")])?.key).toBe("hit");
    expect(choose([one("scratch", 0.1, "action")])).toBeUndefined();
  });
});
