// What a world's own subclass does to a blow after it was rolled, what follows a spell, castings without a slot, and
// attacks of its own (docs/rulebook.md R65). The subclass here is made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AttackRoll } from "../../src/shared/rulebook-attack.ts";
import { readSubclass, readSubclassFile, subclassFile, type OwnSubclass } from "../../src/shared/rulebook-subclass.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { importSubclasses } from "../../src/server/rulebook/subclasses.ts";
import { mendRoll, mendView } from "../../src/server/rulebook/mend.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { usesNow, vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { bellRinger } from "../helpers/subclass.ts";

const wrong = (change: (s: OwnSubclass) => void): string => {
  const s = structuredClone(bellRinger);
  change(s);
  return readSubclass(s).error ?? "nothing was said";
};

it("comes back from a file as it went in, and is refused when it does not hold together", () => {
  expect(readSubclassFile(subclassFile(bellRinger))).toEqual({ subclass: bellRinger });
  const use = (s: OwnSubclass, id: string) => s.features[0]!.uses!.find((u) => u.id === id)!;
  expect(wrong((s) => (use(s, "dodge").roll = { count: 1, sides: 6 }))).toContain("rolls nothing");
  expect(wrong((s) => delete use(s, "rim").answers)).toContain("blow that has just landed");
  expect(wrong((s) => delete use(s, "soak").cost!.most)).toContain("a pool of points");
  expect(wrong((s) => (use(s, "ring-on").after!.schools = ["Bells"]))).toContain("should be one of Abjuration");
  expect(wrong((s) => (s.features[0]!.gives!.strikes![0]!.on = "sun"))).toContain("nothing begins that");
  expect(wrong((s) => (s.features[0]!.leans![0]!.floor = 10))).toContain("Initiative can only have Advantage");
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
    importSubclasses(t.world, [{ name: "a", text: subclassFile(bellRinger) }]);
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const scores = { str: 16, dex: 12, con: 14, int: 10, wis: 16, cha: 10 };
  const vitals = (hpMax: number, initiative: number, ac = 10) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true });
  const blow = (name: string, sides: number) => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides, plus: 3, kind: "Slashing" }], rider: "" });
  const ringer = (level = 3, foe = 1): void => {
    const casting = { ability: "wis", level, slots: [4, 2], pact: null, dc: null, attack: null, spells: [{ name: "Sacred Flame", per: 0, asLevel: 0 }] };
    setSheet(t.world, sam(), { scores, proficiency: 2, vitals: vitals(40, 9, 12), attacks: [blow("Mace", 6)], casting, character: { cls: "class:cleric", level, species: null, background: null, choices: null, path: { id: "bell-ringer", picks: {} } } } as never);
    setSheet(t.world, sarah(), { vitals: vitals(30, 5, 12), attacks: [blow("Staff", 6)] } as never);
    setSheet(t.world, walter(), { vitals: vitals(200, foe), attacks: [blow("Fists", 4)] } as never);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const said = (storyId: number, back = 1): string => state(storyId).messages.at(-back)!.text;
  const brawl = async (): Promise<number> => {
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    t.play.send(t.world, storyId, { text: "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, storyId);
    offMap(t.world, storyId);
    return storyId;
  };
  const next = (storyId: number, times = 1): void => {
    for (let i = 0; i < times; i++) fightDo(t.world, storyId, { do: "next" }, { writing: false });
  };
  const hit = (storyId: number, by: number, at: number, attack: string, extras: string[] = []): AttackRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, extras }, { writing: false }).attack!;
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action, ...more }, { writing: false });
  const standing = (storyId: number, who: number) => standingIn(t.world, storyId, who).standing;
  const spent = (storyId: number, id: string): number => usesNow(t.world, storyId, sam())!.state.spent[id] ?? 0;

  const cast = (storyId: number, more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: sam(), spell: "Guiding Bolt", targets: [walter()], ...more }, { writing: false });
  /** Walter's turn, and his fists at somebody. */
  const struck = async (at: () => number, d20 = 15): Promise<number> => {
    ringer();
    const storyId = await brawl();
    next(storyId, 2);
    bookDice.d20 = () => d20;
    hit(storyId, walter(), at(), "Fists");
    return storyId;
  };

  it("has a blow rolled again with Disadvantage, for somebody else too", async () => {
    // 15 + 5 against 12, and then a 4: 9 is a miss.
    const storyId = await struck(sarah);
    expect(standing(storyId, sarah()).hp).toBe(23);
    bookDice.d20 = () => 4;
    use(storyId, "own-clang", { target: sarah() });
    expect(standing(storyId, sarah()).hp).toBe(30);
    expect(said(storyId)).toContain("The attack misses.");
    expect(spent(storyId, "own-toll")).toBe(1);
  });

  it("leaves a blow as it was when the second die is no lower, or it had Disadvantage already", async () => {
    const storyId = await struck(sam);
    bookDice.d20 = () => 19;
    use(storyId, "own-clang", { target: sam() });
    expect(standing(storyId, sam()).hp).toBe(33);
    expect(said(storyId)).toContain("The attack hits all the same.");
    expect(() => use(storyId, "own-dodge")).toThrow();
  });

  it("holds a blow against more Armor Class", async () => {
    // 10 + 5 is 15: under 12 + 4. 15 + 5 is not.
    const under = await struck(sam, 10);
    use(under, "own-rim");
    expect(standing(under, sam()).hp).toBe(40);
  });

  it("does not turn a 20", async () => {
    const storyId = await struck(sam, 20);
    const hp = standing(storyId, sam()).hp;
    use(storyId, "own-rim");
    expect(standing(storyId, sam()).hp).toBe(hp);
  });

  it("makes a hit a miss, or halves it", async () => {
    let storyId = await struck(sam);
    use(storyId, "own-dodge");
    expect(standing(storyId, sam()).hp).toBe(40);
    storyId = await struck(sam);
    use(storyId, "own-dull");
    expect(standing(storyId, sam()).hp).toBe(37);
  });

  it("spends points of a pool, each worth what it says", async () => {
    const storyId = await struck(sarah);
    next(storyId);
    expect(use(storyId, "own-soak", { target: sarah(), amount: 5 }).use!.dice).toBeUndefined();
    expect(standing(storyId, sarah()).hp).toBe(28);
    expect(spent(storyId, "own-echo")).toBe(5);
  });

  it("follows a spell of its school that took a slot, in the same turn", async () => {
    ringer();
    const storyId = await brawl();
    expect(() => use(storyId, "own-ring-on", { target: sarah() })).toThrow("follows a spell of theirs");
    cast(storyId, { free: true });
    expect(() => use(storyId, "own-ring-on", { target: sarah() })).toThrow("follows a spell of theirs");
    next(storyId, 3);
    cast(storyId);
    use(storyId, "own-ring-on", { target: sarah() });
    expect(standing(storyId, sarah()).temp).toBe(5);
    next(storyId, 3);
    expect(() => use(storyId, "own-ring-on", { target: sarah() })).toThrow("follows a spell of theirs");
  });

  it("casts a spell without a slot as often as it says", async () => {
    ringer();
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    const bolt = () => castingView(t.world, storyId)[0]!.spells.find((s) => s.name === "Guiding Bolt")!;
    expect(bolt().free).toBe(2);
    cast(storyId, { free: true });
    cast(storyId, { free: true });
    expect(bolt().free).toBe(0);
    expect(() => cast(storyId, { free: true })).toThrow("without a spell slot 2 times already");
  });

  it("has an attack of its own, with the numbers of the level, while what it waits for is on", async () => {
    ringer(10);
    expect(sheetOf(t.world, sam()).attacks!.find((a) => a.name === "Bell Note")).toMatchObject({ name: "Bell Note", bonus: 5, damage: [{ count: 2, sides: 8, plus: 3, kind: "Thunder" }] });
    const storyId = await brawl();
    expect(() => hit(storyId, sam(), walter(), "Bell Note")).toThrow("only there while Peal is on");
    use(storyId, "own-peal");
    expect(hit(storyId, sam(), walter(), "Bell Note").damage[0]).toMatchObject({ kind: "Thunder", total: 11 });
  });

  it("is better in the first round, against whoever has not had a turn, and first to act", async () => {
    ringer(3, 1);
    const storyId = await brawl();
    expect(fightNow(t.world, storyId)!.fighters[0]!).toMatchObject({ name: "Sam Calloway", mode: "advantage" });
    const first = hit(storyId, sam(), walter(), "Mace", ["own-first"]);
    expect(first.mode).toBe("advantage");
    expect(first.damage).toHaveLength(2);
    next(storyId, 3);
    const later = hit(storyId, sam(), walter(), "Mace", ["own-first"]);
    expect(later.mode).toBe("normal");
    expect(later.damage).toHaveLength(1);
  });

  it("has back with a Short Rest what a later level says", () => {
    ringer(3);
    expect(usesNow(t.world, 0, sam())!.resources.find((r) => r.id === "own-toll")!.back).toBe("long");
    ringer(6);
    expect(usesNow(t.world, 0, sam())!.resources.find((r) => r.id === "own-toll")!.back).toBe("short");
  });

  it("goes with something else used in the same turn, once for each time", async () => {
    const storyId = await struck(sarah);
    expect(() => use(storyId, "own-after-toll", { target: sarah() })).toThrow("goes with something else");
    use(storyId, "own-clang", { target: sarah() });
    use(storyId, "own-after-toll", { target: sarah() });
    // A 4, twice over.
    expect(standing(storyId, sarah()).temp).toBe(8);
    expect(() => use(storyId, "own-after-toll", { target: sarah() })).toThrow("goes with something else");
  });

  it("ends what lasts only as long as another thing of its own, and drops what a later level replaces", async () => {
    ringer(3);
    const storyId = await brawl();
    use(storyId, "own-low");
    use(storyId, "own-peal");
    use(storyId, "own-chime");
    expect(vitalsNow(t.world, storyId, sam()).ac).toBe(13);
    use(storyId, "own-peal-end");
    expect(usesNow(t.world, storyId, sam())!.state.on).toEqual([]);
    ringer(6);
    expect(() => use(storyId, "own-low")).toThrow("not something their class");
  });

  it("changes the type of an attack's own damage, and hinders the next saving throw against a spell of theirs", async () => {
    ringer();
    const storyId = await brawl();
    expect(hit(storyId, sam(), walter(), "Mace", ["own-ringing:Radiant"]).damage.map((d) => d.kind)).toEqual(["Radiant"]);
    const saved = (): string => cast(storyId, { spell: "Sacred Flame" }).cast!.results[0]!.save!.mode;
    expect(saved()).toBe("disadvantage");
    next(storyId, 3);
    expect(saved()).toBe("normal");
  });

  it("burdens the saving throws of others against what deals one kind of damage", async () => {
    ringer();
    const storyId = await brawl();
    use(storyId, "own-peal");
    use(storyId, "own-chime");
    expect(cast(storyId, { spell: "Sacred Flame" }).cast!.results[0]!.save!.mode).toBe("disadvantage");
  });

  it("makes an attack of its own with a Bonus Action, once for nothing as it begins, and one only after another", async () => {
    ringer();
    const storyId = await brawl();
    expect(() => hit(storyId, sam(), walter(), "Echo")).toThrow("right after an attack with Clapper");
    use(storyId, "own-peal");
    hit(storyId, sam(), walter(), "Clapper");
    hit(storyId, sam(), walter(), "Clapper");
    expect(() => hit(storyId, sam(), walter(), "Echo")).toThrow("Bonus Action is used");
    hit(storyId, sam(), walter(), "Mace");
    next(storyId, 3);
    hit(storyId, sam(), walter(), "Clapper");
    expect(() => hit(storyId, sam(), walter(), "Clapper")).toThrow("Bonus Action is used");
  });

  it("leaves a condition for a minute, saved against as each of their turns ends, and one that a blow ends", async () => {
    ringer();
    const storyId = await brawl();
    bookDice.d20 = () => 2;
    expect(use(storyId, "own-daze", { target: walter() }).gives).toMatchObject([{ what: "frightened", until: "minute", save: { ability: "wis" } }, { what: "exposed", until: "minute", hurt: true }]);
    const lasts = (): string[] => lastingNow(t.world, storyId).map((g) => g.what);
    bookDice.d20 = () => 15;
    next(storyId);
    expect(hit(storyId, sarah(), walter(), "Staff", []).mode).toBe("advantage");
    expect(lasts()).toEqual(["frightened"]);
    next(storyId, 2);
    expect(lasts()).toEqual([]);
  });

  it("asks a saving throw of whoever dealt the blow, and gives as much back", async () => {
    let storyId = await struck(sam);
    const at = standing(storyId, sam()).hp;
    bookDice.d20 = () => 19;
    use(storyId, "own-stare");
    expect(standing(storyId, sam()).hp).toBe(at);
    storyId = await struck(sam);
    bookDice.d20 = () => 2;
    use(storyId, "own-stare");
    expect(standing(storyId, sam()).hp).toBe(40);
    storyId = await struck(sam);
    const foe = standing(storyId, walter()).hp;
    const hurt = 40 - standing(storyId, sam()).hp;
    use(storyId, "own-return");
    expect(foe - standing(storyId, walter()).hp).toBe(Math.floor(hurt / 2));
  });

  it("offers a die for a check the moment it fails, and spends nothing when it is not enough", async () => {
    ringer();
    const storyId = await brawl();
    const ids = (): string[] => usesView(t.world, storyId).flatMap((u) => u.actions).map((a) => a.id);
    expect(ids()).not.toContain("own-recall");
    expect(() => use(storyId, "own-recall")).toThrow("not something their class");
    const check = (dc: number) => rollCheckNow(t.world, storyId, { personId: sam(), kind: "check", ability: "str", skill: "", dc }, { writing: false });
    const mend = (): void => mendRoll(t.world, storyId, { ...mendView(t.world, storyId).find((o) => o.how === "own-recall")! }, { writing: false });
    bookDice.d20 = () => 5;
    check(25);
    expect(mendView(t.world, storyId).map((o) => [o.how, o.label, o.by])).toEqual([["own-help", "Help Along: add 1d6", undefined], ["own-recall", "Recall: add 1d8", undefined]]);
    mend();
    expect(spent(storyId, "own-echo")).toBe(0);
    check(10);
    mend();
    expect(said(storyId)).toContain("Recall");
    expect(spent(storyId, "own-echo")).toBe(1);
    expect(mendView(t.world, storyId)).toEqual([]);
  });

  it("reads what dice came to from a table, keeps one of a group on, and ends it when they cannot act", async () => {
    ringer();
    const storyId = await brawl();
    const on = (): string[] => usesNow(t.world, storyId, sam())!.state.on;
    expect(use(storyId, "own-omen").use!.name).toBe("Omen");
    expect(said(storyId)).toContain("high note");
    expect(on()).toEqual(["own-high"]);
    expect(vitalsNow(t.world, storyId, sam()).ac).toBe(15);
    bookDice.die = () => 2;
    use(storyId, "own-omen");
    expect(on()).toEqual(["own-low"]);
    expect(vitalsNow(t.world, storyId, sam()).ac).toBe(12);
    bookDice.die = () => 100;
    next(storyId, 2);
    hit(storyId, walter(), sam(), "Fists");
    expect(on()).toEqual([]);
  });

  it("ends a condition for two things at once, helps somebody else's failed check, and brings back the dead", async () => {
    ringer();
    const storyId = await brawl();
    bookDice.d20 = () => 2;
    const check = (who: number): boolean => rollCheckNow(t.world, storyId, { personId: who, kind: "check", ability: "str", skill: "", dc: 4 }, { writing: false }).check!.success;
    // Nobody helps the other side of a fight.
    expect(check(walter())).toBe(false);
    expect(mendView(t.world, storyId)).toEqual([]);
    expect(check(sarah())).toBe(false);
    const offers = mendView(t.world, storyId);
    expect(offers).toMatchObject([{ personId: sarah(), how: "own-help", by: sam(), label: "Help Along: add 1d6, from Sam Calloway" }]);
    expect(() => mendRoll(t.world, storyId, { ...offers[0]!, by: walter() }, { writing: false })).toThrow("failed just now");
    mendRoll(t.world, storyId, { ...offers[0]! }, { writing: false });
    expect(said(storyId)).toContain("succeeds after all");
    expect(turnLeftNow(t.world, storyId, sam())!.left.reaction).toBe(false);
    expect(turnLeftNow(t.world, storyId, sarah())?.left.reaction ?? true).toBe(true);
    // One Reaction a round.
    expect(check(sarah())).toBe(false);
    expect(mendView(t.world, storyId)).toEqual([]);
    use(storyId, "own-daze", { target: walter() });
    next(storyId, 3);
    use(storyId, "own-clear", { target: walter(), choice: "frightened" });
    expect([spent(storyId, "own-toll"), spent(storyId, "own-echo")]).toEqual([1, 3]);
    expect(lastingNow(t.world, storyId).map((g) => g.what)).toEqual(["exposed"]);
    expect(() => use(storyId, "own-wake", { target: sarah() })).toThrow("not dead");
  });

  it("lets one cantrip take the place of an attack", async () => {
    ringer();
    const storyId = await brawl();
    cast(storyId, { spell: "Sacred Flame" });
    hit(storyId, sam(), walter(), "Mace");
    expect(() => hit(storyId, sam(), walter(), "Mace")).toThrow("Attack action holds 2 attacks");
    next(storyId, 3);
    cast(storyId, { spell: "Sacred Flame" });
    expect(() => cast(storyId, { spell: "Sacred Flame" })).toThrow();
  });
});
