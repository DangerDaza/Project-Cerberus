// What a world's own subclass does to spells and to dice: a ward that spells fill, dice known beforehand, a table of what
// may happen, other ways to cast, and rolls made plain (docs/rulebook.md R69). Both subclasses here are made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AttackRoll } from "../../src/shared/rulebook-attack.ts";
import { readSubclass, readSubclassFile, subclassFile, type OwnSubclass } from "../../src/shared/rulebook-subclass.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { importSubclasses } from "../../src/server/rulebook/subclasses.ts";
import { usesNow, vitalsNow } from "../../src/server/rulebook/used.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { tideClerk, weatherVane } from "../helpers/subclass.ts";

const wrong = (from: OwnSubclass, change: (f: OwnSubclass["features"][number]) => void): string => {
  const s = structuredClone(from);
  change(s.features[0]!);
  return readSubclass(s).error ?? "nothing was said";
};

it("comes back from a file as it went in, and is refused when it does not hold together", () => {
  for (const s of [tideClerk, weatherVane]) expect(readSubclassFile(subclassFile(s))).toEqual({ subclass: s });
  expect(wrong(tideClerk, (f) => (f.uses![3]!.draws = { from: "break" }))).toContain("keeps no dice");
  expect(wrong(tideClerk, (f) => (f.gives!.ward!.count = "table"))).toContain("begins empty");
  expect(wrong(tideClerk, (f) => (f.gives!.casts![0]!.hurt = undefined))).toContain("a Reaction answers something");
  expect(wrong(tideClerk, (f) => (f.uses![4]!.after = undefined))).toContain("after a spell");
  expect(wrong(tideClerk, (f) => (f.uses![1]!.back!.each = true))).not.toBe("nothing was said");
  expect(wrong(weatherVane, (f) => (f.uses![7]!.gives![0]!.ability = undefined))).toContain("of which ability");
  expect(wrong(weatherVane, (f) => (f.gives!.points!.id = "ink"))).toContain("ink");
  expect(wrong(weatherVane, (f) => (f.leans![2]!.better = true))).toContain("lowest number");
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 9;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
    importSubclasses(t.world, [tideClerk, weatherVane].map((s) => ({ name: s.name, text: subclassFile(s) })));
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const vitals = (hpMax: number, initiative: number, resist: string[] = []) => ({ hpMax, ac: 10, speed: 30, initiative, resist, immune: [], vulnerable: [], deathSaves: true });
  const blow = (name: string, reach = "melee") => ({ name, reach, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Slashing" }], rider: "" });
  const brawl = async (cls: string, path: string, level: number, spells: string[]): Promise<number> => {
    const casting = spells.length === 0 ? {} : { casting: { ability: cls === "wizard" ? "int" : "cha", level, slots: [4, 2, 2, 0, 0, 0, 0, 0, 0], pact: null, saveDc: null, attack: null, spells: spells.map((name) => ({ name, level: 1 })) } };
    setSheet(t.world, sam(), { scores: { str: 16, dex: 14, con: 14, int: 16, wis: 10, cha: 16 }, proficiency: Math.ceil(level / 4) + 1, vitals: vitals(100, 9), attacks: [blow("Longsword"), blow("Shortbow", "ranged")], ...casting, character: { cls: `class:${cls}`, level, species: null, background: null, choices: null, path: { id: path, picks: {} } } } as never);
    setSheet(t.world, sarah(), { vitals: vitals(30, 5), attacks: [blow("Staff")] } as never);
    setSheet(t.world, walter(), { vitals: vitals(300, 1, ["Poison"]), attacks: [blow("Fists")] } as never);
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    t.play.send(t.world, storyId, { text: "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, storyId);
    offMap(t.world, storyId);
    return storyId;
  };
  const next = (s: number, n = 1): void => {
    for (let i = 0; i < n; i++) fightDo(t.world, s, { do: "next" }, { writing: false });
  };
  const hit = (s: number, by: number, at: number, attack: string, extras: string[] = [], back = false): AttackRoll => attackWith(t.world, s, { personId: by, targetId: at, attack, extras, ...(back ? { back } : {}) }, { writing: false }).attack!;
  const use = (s: number, action: string, more: object = {}): DiceRoll => useFeature(t.world, s, { personId: sam(), action, ...more }, { writing: false });
  const hp = (s: number, who: number): number => standingIn(t.world, s, who).standing.hp;
  const lasts = (s: number): string[] => lastingNow(t.world, s).map((g) => `${g.what} ${g.who}`);

  const cast = (s: number, spell: string, more: object = {}): DiceRoll => castSpell(t.world, s, { personId: sam(), spell, targets: [walter()], ...more }, { writing: false });
  const save = (s: number, who: number, ability: string): DiceRoll => rollCheckNow(t.world, s, { personId: who, kind: "save", ability, dc: 12 }, { writing: false });
  const left = (s: number, id: string): number => {
    const now = usesNow(t.world, s, sam())!;
    return now.resources.find((r) => r.id === id)!.max - (now.state.spent[id] ?? 0);
  };
  const slots = (s: number): number[] => castingView(t.world, s).find((c) => c.personId === sam())!.slots.map((x) => x.left);

  it("makes a ward with the first spell of its school and mends it with the next, and the ward takes a blow", async () => {
    const s = await brawl("wizard", "tide-clerk", 5, ["Mage Armor", "Fireball"]);
    expect(left(s, "own-wall")).toBe(0);
    expect(() => use(s, "own-mend")).toThrow();
    cast(s, "Mage Armor", { targets: [sam()] });
    expect(left(s, "own-wall")).toBe(13);
    next(s, 2);
    bookDice.d20 = () => 19;
    // 4 + 3, all of it on the wall.
    hit(s, walter(), sam(), "Fists");
    expect(hp(s, sam())).toBe(93);
    use(s, "own-break", { target: sam() });
    expect(hp(s, sam())).toBe(100);
    expect(left(s, "own-wall")).toBe(6);
    expect(() => use(s, "own-break", { target: sam() })).toThrow();
    next(s);
    use(s, "own-mend");
    expect(left(s, "own-wall")).toBe(8);
    expect(slots(s)).toEqual([2, 2, 2]);
    next(s, 2);
    hit(s, walter(), sarah(), "Fists");
    use(s, "own-break", { target: sarah() });
    expect(hp(s, sarah())).toBe(30);
    expect(left(s, "own-wall")).toBe(1);
    // Mended by the next spell of its school: 2 for each level of the slot.
    next(s);
    cast(s, "Mage Armor", { targets: [sam()], slot: 2 });
    expect(left(s, "own-wall")).toBe(5);
    fightDo(t.world, s, { do: "end" }, { writing: false });
    takeRest(t.world, s, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    expect(left(s, "own-wall")).toBe(0);
  });

  it("keeps dice for later, and one of them is somebody's next roll", async () => {
    const s = await brawl("wizard", "tide-clerk", 5, ["Fire Bolt"]);
    const told = [17, 2];
    bookDice.die = (sides) => (sides === 20 ? told.shift()! : 4);
    expect(() => use(s, "own-as-written", { target: sam(), choice: "17-0" })).toThrow("No die that was kept is left");
    use(s, "own-read");
    use(s, "own-as-written", { target: walter(), choice: "2-1" });
    expect(lasts(s)).toEqual(["foretold Walter Brask"]);
    expect(save(s, walter(), "wis").check!.dice).toEqual([2]);
    expect(lasts(s)).toEqual([]);
    expect(() => use(s, "own-as-written", { target: sam(), choice: "17-0" })).toThrow("once a turn");
    next(s, 3);
    use(s, "own-as-written", { target: sam(), choice: "17-0" });
    expect(cast(s, "Fire Bolt").cast!.results[0]!.attack!.dice).toEqual([17]);
    next(s, 3);
    expect(() => use(s, "own-as-written", { target: sam(), choice: "17-0" })).toThrow("No die that was kept is left");
    expect(() => use(s, "own-read")).toThrow();
  });

  it("casts a spell another way: at once after another, as a Reaction, or with a Bonus Action", async () => {
    const s = await brawl("wizard", "tide-clerk", 5, ["Hold Person", "Fire Bolt", "Minor Illusion"]);
    expect(slots(s)).toEqual([4, 2, 2]);
    cast(s, "Hold Person", { targets: [sarah()] });
    // Free of slot and action, and only right after it.
    cast(s, "Misty Step", { targets: [] });
    expect(slots(s)).toEqual([4, 1, 2]);
    use(s, "own-vanish");
    expect(lasts(s)).toContain("invisible Sam Calloway");
    expect(() => use(s, "own-splash")).toThrow("once a turn");
    expect(() => cast(s, "Misty Step", { targets: [] })).toThrow();
    next(s, 1);
    expect(() => cast(s, "Misty Step", { targets: [] })).toThrow();
    next(s, 2);
    cast(s, "Minor Illusion", { targets: [] });
    cast(s, "Fire Bolt");
    next(s, 2);
    bookDice.d20 = () => 19;
    hit(s, walter(), sam(), "Fists");
    cast(s, "Misty Step", { targets: [] });
    expect(slots(s)).toEqual([4, 0, 2]);
    use(s, "own-splash");
    expect(standingIn(t.world, s, sam()).standing.temp).toBe(4);
  });

  it("answers one blow with one spell, in the turn that follows it as well", async () => {
    const s = await brawl("wizard", "tide-clerk", 5, ["Fire Bolt"]);
    next(s, 2);
    bookDice.d20 = () => 19;
    hit(s, walter(), sam(), "Fists");
    next(s);
    const way = () => castingView(t.world, s).find((c) => c.personId === sam())!.spells.find((x) => x.name === "Misty Step")!.way;
    expect(way()).toMatchObject({ answers: true, costs: ["slot"] });
    const line = cast(s, "Misty Step", { targets: [] });
    expect(line.own![0]!.done).toHaveLength(1);
    expect(way()?.answers).toBeUndefined();
  });

  it("casts a spell with no slot while something lasts, in its usual time", async () => {
    const s = await brawl("wizard", "tide-clerk", 5, ["Mage Armor"]);
    cast(s, "Mage Armor", { targets: [sam()] });
    expect(() => cast(s, "See Invisibility", { targets: [sam()] })).toThrow();
    next(s, 3);
    cast(s, "See Invisibility", { targets: [sam()] });
    expect(slots(s)).toEqual([3, 2, 2]);
  });

  it("ends what hides them with the first thing they do to anyone", async () => {
    const s = await brawl("wizard", "tide-clerk", 5, ["Hold Person", "Minor Illusion"]);
    cast(s, "Hold Person");
    cast(s, "Misty Step", { targets: [] });
    use(s, "own-vanish");
    cast(s, "Minor Illusion", { targets: [] });
    expect(lasts(s)).not.toContain("invisible Sam Calloway");
  });

  it("keeps them hidden through what others do", async () => {
    const s = await brawl("wizard", "tide-clerk", 5, ["Hold Person"]);
    cast(s, "Hold Person");
    cast(s, "Misty Step", { targets: [] });
    use(s, "own-vanish");
    next(s, 1);
    expect(lasts(s)).toContain("invisible Sam Calloway");
    hit(s, sarah(), walter(), "Staff");
    expect(lasts(s)).toContain("invisible Sam Calloway");
  });

  it("brings a lower spell slot back after a spell, and only then", async () => {
    const s = await brawl("wizard", "tide-clerk", 5, ["Hold Person", "Mage Armor"]);
    cast(s, "Mage Armor", { targets: [sam()] });
    expect(() => use(s, "own-ebb-back", { choice: "slot-1" })).toThrow("follows a spell");
    next(s, 3);
    cast(s, "Hold Person");
    expect(() => use(s, "own-ebb-back", { choice: "slot-2" })).toThrow();
    use(s, "own-ebb-back", { choice: "slot-1" });
    expect(slots(s)).toEqual([4, 1, 2]);
    fightDo(t.world, s, { do: "end" }, { writing: false });
    // With no fight on it follows only the last thing that happened.
    expect(() => use(s, "own-ebb-back", { choice: "slot-2" })).toThrow("follows a spell");
    cast(s, "Mage Armor", { targets: [sam()] });
    cast(s, "Hold Person", { slot: 3 });
    use(s, "own-ebb-back", { choice: "slot-2" });
    expect(slots(s)).toEqual([3, 2, 1]);
  });

  it("halves the damage of spells for whoever they run off", async () => {
    const s = await brawl("wizard", "tide-clerk", 14, ["Fireball"]);
    bookDice.d20 = () => 2;
    const r = cast(s, "Fireball", { targets: [sam(), walter()] }).cast!.results;
    expect(r[0]!.save!.mode).toBe("advantage");
    // 8d6 of 4 each.
    expect([hp(s, sam()), hp(s, walter())]).toEqual([100 - 16, 300 - 32]);
  });

  it("helps one roll and is used up by it", async () => {
    const s = await brawl("sorcerer", "weather-vane", 6, ["Fire Bolt"]);
    use(s, "own-gust");
    const a = cast(s, "Fire Bolt").cast!.results[0]!.attack!;
    expect(a.mode).toBe("advantage");
    expect(usesNow(t.world, s, sam())!.state.on).toEqual([]);
    expect(save(s, sam(), "wis").check!.mode).toBe("normal");
  });

  it("makes a roll plain, and takes Advantage from attacks against them", async () => {
    const s = await brawl("sorcerer", "weather-vane", 6, ["Fire Bolt"]);
    use(s, "own-becalm");
    bookDice.d20 = () => 3;
    // A 3 counts as 10.
    expect(cast(s, "Fire Bolt").cast!.results[0]!.attack).toMatchObject({ dice: [10], hit: true });
    next(s, 2);
    bookDice.d20 = () => 9;
    expect(hit(s, walter(), sam(), "Fists", [], false).mode).toBe("normal");
    next(s);
    use(s, "own-chill", { target: walter(), choice: "wis" });
    expect(save(s, walter(), "wis").check!.mode).toBe("disadvantage");
    expect(save(s, walter(), "str").check!.mode).toBe("normal");
    next(s, 1);
    use(s, "own-still-air", { target: walter() });
    expect(save(s, walter(), "wis").check!.mode).toBe("normal");
    expect(save(s, walter(), "wis").check!.mode).toBe("disadvantage");
    next(s, 1);
    expect(hit(s, walter(), sam(), "Fists").mode).toBe("disadvantage");
  });

  it("casts for points, turns the damage and adds to it once a turn", async () => {
    const s = await brawl("sorcerer", "weather-vane", 6, ["Fireball", "Fire Bolt"]);
    cast(s, "Hold Person", { points: true });
    expect(slots(s)).toEqual([4, 2, 2]);
    expect(left(s, "sorcery-points")).toBe(4);
    expect(() => cast(s, "Fireball", { points: true })).toThrow("nothing but a spell slot");
    next(s, 3);
    bookDice.d20 = () => 2;
    // 8d6 of 4 each, and 3 more on the first of them.
    cast(s, "Fireball", { targets: [walter(), sarah()] });
    expect([hp(s, walter()), hp(s, sarah())]).toEqual([300 - 35, 0]);
    next(s, 3);
    const line = cast(s, "Fireball", { turned: true });
    expect(line.cast!.results[0]!.damage.map((d) => [d.kind, d.total])).toEqual([["Psychic", 32]]);
  });

  it("throws on a table twice and takes one, or says which it is", async () => {
    const s = await brawl("sorcerer", "weather-vane", 6, ["Fireball"]);
    expect(() => use(s, "own-vane")).toThrow("follows a spell");
    cast(s, "Fireball");
    const winds = [4, 15];
    bookDice.die = (sides) => (sides === 20 ? winds.shift()! : 4);
    use(s, "own-vane");
    use(s, "own-wind", { choice: "4-0" });
    expect(vitalsNow(t.world, s, sam()).vulnerable).toEqual(["Lightning"]);
    expect(() => use(s, "own-wind", { choice: "15-1" })).toThrow("No die that was kept is left");
    expect(() => use(s, "own-name-wind", { choice: "20" })).toThrow("Say what is to happen");
    use(s, "own-name-wind", { choice: "19" });
  });

  it("fills dice by what is spent, brings someone back up, and gives a blow of one kind back", async () => {
    const s = await brawl("sorcerer", "weather-vane", 6, []);
    use(s, "own-trim", { amount: 3 });
    expect([left(s, "own-sails"), left(s, "sorcery-points")]).toEqual([3, 3]);
    next(s, 3);
    use(s, "own-trim", { amount: 2 });
    expect(left(s, "own-sails")).toBe(2);
    expect(() => use(s, "own-second-breath", { target: sarah() })).toThrow();
    next(s, 2);
    bookDice.d20 = () => 19;
    bookDice.die = () => 100;
    hit(s, walter(), sam(), "Fists");
    expect(hp(s, sam())).toBe(0);
    expect(() => use(s, "own-backwash")).toThrow();
    use(s, "own-second-breath", { target: sam() });
    expect(hp(s, sam())).toBe(50);
  });
});
