// What a world's own subclass adds to a Sneak Attack, how it answers any attack, what it swears against one at a time,
// and spells in place of attacks (docs/rulebook.md R67). Both subclasses here are made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AttackRoll } from "../../src/shared/rulebook-attack.ts";
import { readSubclass, readSubclassFile, subclassFile, type OwnSubclass } from "../../src/shared/rulebook-subclass.ts";
import { lastingOf } from "../../src/shared/rulebook-lasting.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { importSubclasses, ownSubclasses } from "../../src/server/rulebook/subclasses.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { alleyFox, gateWarden } from "../helpers/subclass.ts";

const wrong = (from: OwnSubclass, change: (f: OwnSubclass["features"][number]) => void): string => {
  const s = structuredClone(from);
  change(s.features[0]!);
  return readSubclass(s).error ?? "nothing was said";
};

it("comes back from a file as it went in, and is refused when it does not hold together", () => {
  for (const s of [alleyFox, gateWarden]) expect(readSubclassFile(subclassFile(s))).toEqual({ subclass: s });
  expect(wrong(alleyFox, (f) => (f.hits![0]!.ticks = ["thunder" as never]))).toContain("should be one of");
  expect(wrong(alleyFox, (f) => (f.uses![0]!.follows = "nothing"))).toContain("nothing");
  expect(wrong(alleyFox, (f) => (f.uses![0]!.does = "heal"))).toContain("only damage passes Resistance by");
  expect(wrong(alleyFox, (f) => (f.whiles![0]!.on = "sunset"))).not.toBe("nothing was said");
  expect(wrong(gateWarden, (f) => (f.uses![2]!.who = "other"))).toContain("only Hit Points for several are divided");
  expect(wrong(gateWarden, (f) => (f.uses![1]!.passes = "loved" as never))).toContain("should be one of");
});

it("passes something on for what was left of it, and keeps it on one at a time", () => {
  const given = (personId: number, more = {}) => ({ what: "sworn", personId, who: "x", by: 1, source: "Name", until: "minute", alone: true, ...more }) as const;
  const start = { fight: { type: "start", turn: 1 } };
  const turn = (round: number) => ({ fight: { type: "turn", turn: 1, round } });
  const on = (...lines: object[]): number[] => lastingOf([start, ...lines] as never).map((g) => g.personId);
  expect(on({ gives: [given(2)] }, { gives: [given(3)] })).toEqual([3]);
  expect(on({ gives: [given(2)] }, turn(8), { gives: [given(3, { passed: true })] }, turn(10))).toEqual([3]);
  expect(on({ gives: [given(2)] }, turn(8), { gives: [given(3, { passed: true })] }, turn(11))).toEqual([]);
  expect(on({ gives: [given(2)] }, turn(8), { gives: [given(3)] }, turn(11))).toEqual([3]);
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
    importSubclasses(t.world, [alleyFox, gateWarden].map((s) => ({ name: s.name, text: subclassFile(s) })));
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
  const brawl = async (cls: string, path: string, level: number, spells: string[] = []): Promise<number> => {
    const casting = spells.length === 0 ? {} : { casting: { ability: "cha", level, slots: [4, 2, 0, 0, 0, 0, 0, 0, 0], pact: null, saveDc: null, attack: null, spells: spells.map((name) => ({ name, level: 1 })) } };
    setSheet(t.world, sam(), { scores: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 16 }, proficiency: Math.ceil(level / 4) + 1, vitals: vitals(100, 9), attacks: [blow("Longsword"), blow("Shortbow", "ranged")], ...casting, character: { cls: `class:${cls}`, level, species: null, background: null, choices: null, path: { id: path, picks: {} } } } as never);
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
  /** Sam's blow at Walter with Advantage, which is what lets a Sneak Attack be when nobody stands beside him. */
  const sure = (s: number, attack: string, extras: string[]): AttackRoll => attackWith(t.world, s, { personId: sam(), targetId: walter(), attack, extras, advantage: true }, { writing: false }).attack!;
  const use = (s: number, action: string, more: object = {}): DiceRoll => useFeature(t.world, s, { personId: sam(), action, ...more }, { writing: false });
  const hp = (s: number, who: number): number => standingIn(t.world, s, who).standing.hp;
  const lasts = (s: number): string[] => lastingNow(t.world, s).map((g) => `${g.what} ${g.who}`);

  it("doubles a Sneak Attack in the first round after a failed saving throw, and gives nothing without one", async () => {
    const s = await brawl("rogue", "alley-fox", 3);
    expect(vitalsNow(t.world, s, sam()).speed).toBe(45);
    // In the first round nobody stands beside Walter yet: it is the Advantage that lets a Sneak Attack be.
    sure(s, "Shortbow", ["sneak-attack", "own-pounce"]);
    // 4 + 3 and 2d6 of Sneak Attack, twice.
    expect(hp(s, walter())).toBe(300 - 30);
    next(s, 3);
    expect(vitalsNow(t.world, s, sam()).speed).toBe(30);
    sure(s, "Shortbow", ["sneak-attack", "own-pounce"]);
    expect(hp(s, walter())).toBe(300 - 45);
  });

  it("gives another attack with a hit, once a turn for a whole group", async () => {
    const s = await brawl("rogue", "alley-fox", 3);
    hit(s, sam(), walter(), "Longsword", ["own-bite"]);
    expect(hp(s, walter())).toBe(300 - 11);
    hit(s, sam(), walter(), "Fox Tooth", ["own-nip"]);
    expect(hp(s, walter())).toBe(300 - 11 - 6);
    expect(() => hit(s, sam(), walter(), "Longsword")).toThrow();
    next(s, 3);
    hit(s, sam(), walter(), "Longsword", ["own-nip"]);
    expect(hp(s, walter())).toBe(300 - 11 - 6 - 7);
  });

  it("follows the saving throw of a Cunning Strike, with damage Resistance does nothing against", async () => {
    const s = await brawl("rogue", "alley-fox", 5);
    expect(() => use(s, "own-sting", { target: walter() })).toThrow("goes with something else");
    sure(s, "Shortbow", ["sneak-attack", "cunning-strike"]);
    use(s, "cunning-strike-save", { target: walter(), choice: "trip" });
    const before = hp(s, walter());
    use(s, "own-sting", { target: walter() });
    expect(hp(s, walter())).toBe(before - 4);
  });

  it("swears against one at a time, and passes it on only when that one is down", async () => {
    const s = await brawl("paladin", "gate-warden", 5);
    use(s, "own-name", { target: walter() });
    use(s, "own-name", { target: sarah() });
    expect(lasts(s)).toEqual(["sworn Sarah"]);
    expect(() => use(s, "own-name-on", { target: walter() })).toThrow("is down");
    bookDice.die = () => 40;
    expect(hit(s, sam(), sarah(), "Longsword").mode).toBe("advantage");
    use(s, "own-name-on", { target: walter() });
    expect(lasts(s)).toEqual(["sworn Walter Brask"]);
  });

  it("answers an attack on anybody, only by whoever was named, and once for a Reaction", async () => {
    const s = await brawl("paladin", "gate-warden", 5);
    next(s, 2);
    bookDice.d20 = () => 2;
    hit(s, walter(), sarah(), "Fists");
    expect(() => hit(s, sam(), walter(), "Longsword", ["own-grudge"], true)).toThrow();
    next(s);
    use(s, "own-name", { target: walter() });
    next(s, 2);
    hit(s, walter(), sarah(), "Fists");
    bookDice.d20 = () => 12;
    expect(hit(s, sam(), walter(), "Longsword", ["own-grudge"], true).hit).toBe(true);
    expect(() => hit(s, sam(), walter(), "Longsword", ["own-grudge"], true)).toThrow();
  });

  it("strikes back in the same Reaction when the blow missed for it, and not when it still hit", async () => {
    const s = await brawl("paladin", "gate-warden", 5);
    next(s, 2);
    hit(s, walter(), sarah(), "Fists");
    use(s, "own-bar", { target: sarah() });
    expect(hp(s, sarah())).toBe(30);
    expect(hit(s, sam(), walter(), "Longsword", ["own-bar-back"], true).hit).toBe(true);
    expect(() => hit(s, sam(), walter(), "Longsword", ["own-bar-back"], true)).toThrow();
    next(s, 3);
    bookDice.d20 = () => 18;
    hit(s, walter(), sarah(), "Fists");
    use(s, "own-bar", { target: sarah() });
    expect(() => hit(s, sam(), walter(), "Longsword", ["own-bar-back"], true)).toThrow();
  });

  it("makes a miss a hit once a turn", async () => {
    const s = await brawl("paladin", "gate-warden", 5);
    bookDice.d20 = () => 1;
    expect(hit(s, sam(), walter(), "Longsword", ["own-surely"]).hit).toBe(true);
    expect(hit(s, sam(), walter(), "Longsword", ["own-surely"]).hit).toBe(false);
  });

  it("divides Hit Points among several, as said or evenly", async () => {
    const s = await brawl("paladin", "gate-warden", 5);
    use(s, "own-wine", { targets: [sam(), sarah()] });
    expect([sam(), sarah()].map((p) => standingIn(t.world, s, p).standing.temp)).toEqual([4, 3]);
    bookDice.die = () => 6;
    for (const who of [sam(), sarah()]) {
      next(s, 2);
      hit(s, walter(), who, "Fists");
      next(s);
    }
    const hurt = [sam(), sarah()].map((p) => hp(s, p));
    expect(() => use(s, "own-bread", { share: [{ personId: sam(), amount: 9 }, { personId: sarah(), amount: 4 }] })).toThrow("more were given");
    use(s, "own-bread", { share: [{ personId: sam(), amount: 2 }, { personId: sarah(), amount: 3 }] });
    expect([sam(), sarah()].map((p) => hp(s, p))).toEqual([hurt[0]! + 2, hurt[1]! + 3]);
  });

  it("casts a spell in place of an attack, and another with a Bonus Action", async () => {
    const s = await brawl("paladin", "gate-warden", 5, ["Guiding Bolt", "Bless"]);
    const cast = (spell: string): DiceRoll => castSpell(t.world, s, { personId: sam(), spell, level: 1, slot: 1, targets: [spell === "Bless" ? sarah() : walter()] } as never, { writing: false });
    cast("Guiding Bolt");
    hit(s, sam(), walter(), "Longsword");
    expect(() => hit(s, sam(), walter(), "Longsword")).toThrow("Attack action holds 2 attacks");
    next(s, 3);
    hit(s, sam(), walter(), "Longsword");
    hit(s, sam(), walter(), "Longsword");
    use(s, "own-haste");
    cast("Guiding Bolt");
    expect(() => cast("Guiding Bolt")).toThrow();
  });

  it("keeps a spell as the book spells it, whichever apostrophe the file has", () => {
    const kept = ownSubclasses(t.world).find((x) => x.id === "gate-warden")!;
    expect(kept.features[0]!.gives!.spells![0]![1]).toHaveLength(1);
    expect(kept.features[0]!.gives!.spells![0]![1][0]!.replace("\u2019", "'")).toBe("Hunter's Mark");
  });
});
