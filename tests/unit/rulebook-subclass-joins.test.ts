// What a world's own subclass does with the rules the app came to play itself: the Beasts and spells of a Wild Shape,
// armour that is worn, a hit that is answered before the turn goes on, a roll mended the moment it fails, a Bardic
// Inspiration die somebody holds, and the ability chosen with a spell (docs/rulebook.md R76). All of them are made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { armorClassOf, trainingOf } from "../../src/shared/rulebook-armor.ts";
import { classPicks } from "../../src/shared/rulebook-picks.ts";
import { readSubclass, readSubclassFile, subclassFile, type OwnSubclass } from "../../src/shared/rulebook-subclass.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { answerHit, answersNow } from "../../src/server/rulebook/answer.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { heldNow } from "../../src/server/rulebook/menders.ts";
import { mendRoll, mendView } from "../../src/server/rulebook/mend.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { importSubclasses } from "../../src/server/rulebook/subclasses.ts";
import { usesNow, vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { bellRinger, drumMajor, inkWitness, mossWarden } from "../helpers/subclass.ts";

const wrong = (from: OwnSubclass, change: (f: OwnSubclass["features"][number]) => void): string => {
  const s = structuredClone(from);
  change(s.features[0]!);
  return readSubclass(s).error ?? "nothing was said";
};

it("comes back from a file as it went in, and is refused when it does not hold together", () => {
  for (const s of [mossWarden, drumMajor, inkWitness]) expect(readSubclassFile(subclassFile(s))).toEqual({ subclass: s });
  expect(wrong(mossWarden, (f) => (f.gives!.shapes!.most = { level: 0.5 }))).toContain("goes by level");
  expect(wrong(mossWarden, (f) => (f.gives!.armor = ["tin" as never]))).toContain("should be one of");
  expect(wrong(mossWarden, (f) => delete f.uses![0]!.mends)).toContain("added to none");
  expect(wrong(mossWarden, (f) => (f.uses![0]!.roll!.count = 5))).toContain("one to four dice");
  expect(wrong(drumMajor, (f) => (f.uses![0]!.who = "any"))).toContain("Bardic Inspiration die");
  expect(wrong(drumMajor, (f) => (f.uses![1]!.does = "heal"))).toContain("Bardic Inspiration die");
});

describe("armour", () => {
  const who = (own: OwnSubclass, level = 3) => ({ character: { cls: `class:${own.cls}`, level, own }, scores: { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 16 } });
  it("is trained with from the level that gives it", () => {
    expect(trainingOf(who(mossWarden) as never)).toMatchObject({ light: true, medium: true, heavy: false, shield: true });
    expect(trainingOf(who(mossWarden, 2) as never)).toMatchObject({ medium: false });
    expect(trainingOf(who(drumMajor) as never)).toMatchObject({ light: true, medium: true, heavy: false, shield: true });
  });
  it("gives way to an Armor Class of its own when none is on, and no Shield", () => {
    const ac = (worn: { armor: string; shield: boolean }): number => armorClassOf(who(drumMajor) as never, worn).ac;
    expect(ac({ armor: "", shield: false })).toBe(16);
    expect(ac({ armor: "", shield: true })).toBe(15);
    expect(ac({ armor: "Leather Armor", shield: false })).toBe(14);
  });
});

it("offers a Druid the bigger Beasts, by the level that allows them", () => {
  const forms = (level: number, own?: OwnSubclass): string[] =>
    classPicks({ cls: "druid", level, sub: false, picks: {}, proficient: () => true, skills: [], ...(own ? { own } : {}) }, { weapons: [], spells: [] })
      .filter((p) => p.id === "forms")
      .flatMap((p) => p.options.map((o) => o.name.replace(/ \(.*/, "")));
  expect(forms(3)).not.toContain("Dire Wolf");
  expect(forms(3, mossWarden)).toContain("Dire Wolf");
  expect(forms(3, mossWarden)).not.toContain("Polar Bear");
  expect(forms(6, mossWarden)).toContain("Polar Bear");
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
    importSubclasses(t.world, [bellRinger, mossWarden, drumMajor, inkWitness].map((s) => ({ name: s.name, text: subclassFile(s) })));
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const vitals = (hpMax: number, initiative: number, ac = 10) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true });
  const blow = (name: string, kind = "Slashing") => ({ name, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind }], rider: "" });
  /** Sam first, then Sarah, then Walter. */
  const brawl = async (own: OwnSubclass, level: number, spells: string[] = [], more: object = {}, picks: object | null = null): Promise<number> => {
    const casting = { ability: "wis", level, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) };
    const character = { cls: `class:${own.cls}`, level, species: null, background: null, choices: picks, path: { id: own.id, picks: {} } };
    setSheet(t.world, sam(), { scores: { str: 16, dex: 14, con: 14, int: 10, wis: 16, cha: 16 }, proficiency: 3, vitals: vitals(40, 9, 12), attacks: [blow("Mace")], casting, character, ...more } as never);
    setSheet(t.world, sarah(), { vitals: vitals(30, 5, 12), attacks: [blow("Staff", "Bludgeoning")] } as never);
    setSheet(t.world, walter(), { vitals: vitals(200, 1), attacks: [blow("Fists", "Bludgeoning")] } as never);
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    t.play.send(t.world, storyId, { text: "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, storyId);
    offMap(t.world, storyId);
    return storyId;
  };
  const next = (s: number, n = 1): void => {
    for (let i = 0; i < n; i++) fightDo(t.world, s, { do: "next" }, quiet);
  };
  const hit = (s: number, by: number, at: number, attack: string): DiceRoll => attackWith(t.world, s, { personId: by, targetId: at, attack, extras: [] }, quiet);
  const use = (s: number, action: string, more: object = {}): DiceRoll => useFeature(t.world, s, { personId: sam(), action, ...more }, quiet);
  const hp = (s: number, who: number): number => standingIn(t.world, s, who).standing.hp;
  const spent = (s: number, id: string): number => usesNow(t.world, s, sam())!.state.spent[id] ?? 0;
  const reaction = (s: number, who: number): boolean => turnLeftNow(t.world, s, who)?.left.reaction ?? true;

  it("casts the subclass's own spells in a Beast's form, and no other", async () => {
    const s = await brawl(mossWarden, 6, ["Entangle", "Cure Wounds"]);
    use(s, "wild-shape", { choice: "creature:wolf" });
    next(s, 3);
    expect(() => castSpell(t.world, s, { personId: sam(), spell: "Entangle", targets: [walter()], slot: 1 }, quiet)).toThrow();
    castSpell(t.world, s, { personId: sam(), spell: "Cure Wounds", targets: [sam()], slot: 1 }, quiet);
  });

  it("adds a die to a saving throw or an attack that failed, for whom it says", async () => {
    const s = await brawl(mossWarden, 3);
    bookDice.d20 = () => 2;
    rollCheckNow(t.world, s, { personId: sam(), kind: "check", ability: "str", skill: "", dc: 9 }, quiet);
    expect(mendView(t.world, s)).toEqual([]);
    rollCheckNow(t.world, s, { personId: sarah(), kind: "save", ability: "str", skill: "", dc: 7 }, quiet);
    expect(mendView(t.world, s)).toMatchObject([{ how: "own-sap", by: sam(), label: "Sap: add 1d4 + 1, from Sam Calloway" }]);
    hit(s, sam(), walter(), "Mace");
    expect(hp(s, walter())).toBe(200);
    mendRoll(t.world, s, { ...mendView(t.world, s)[0]! }, quiet);
    expect(hp(s, walter())).toBe(200 - 7);
  });

  it("stops the turn at a hit it can answer, and works on the blow as it landed", async () => {
    const s = await brawl(bellRinger, 3);
    next(s, 2);
    bookDice.d20 = () => 9;
    // An enemy's turn the app plays stops at the hit.
    fightDo(t.world, s, { do: "play", personId: walter() }, quiet);
    const hurt = [sam(), sarah()].find((x) => hp(s, x) < (x === sam() ? 40 : 30))!;
    expect(hurt).toBe(sam());
    expect(fightNow(t.world, s)!.turn).toBe(walter());
    const offer = answersNow(t.world, s)!;
    expect(offer.answers.map((a) => a.id)).toEqual(expect.arrayContaining(["own-rim", "own-dodge", "own-dull"]));
    // 9 + 5 against 12 and 4 more.
    answerHit(t.world, s, { answer: "own-rim", personId: sam() }, quiet);
    expect(hp(s, sam())).toBe(40);
    expect(reaction(s, sam())).toBe(false);
  });

  it("asks how much of a pool answers a hit", async () => {
    const s = await brawl(inkWitness, 3);
    next(s, 2);
    bookDice.d20 = () => 15;
    hit(s, walter(), sam(), "Fists");
    expect(answersNow(t.world, s)!.answers.filter((a) => a.id === "own-blot").map((a) => a.amount)).toEqual([1, 2, 3]);
    expect(() => answerHit(t.world, s, { answer: "own-blot", personId: sam(), amount: 4 }, quiet)).toThrow();
    answerHit(t.world, s, { answer: "own-blot", personId: sam(), amount: 2 }, quiet);
    expect(hp(s, sam())).toBe(37);
    expect(spent(s, "own-ink")).toBe(2);
  });

  it("throws the Bardic Inspiration die somebody holds, for their own Reaction, and it is gone", async () => {
    const s = await brawl(drumMajor, 3);
    use(s, "bardic-inspiration", { target: sarah() });
    expect(heldNow(t.world, s)).toMatchObject([{ personId: sarah(), by: sam() }]);
    next(s, 2);
    bookDice.d20 = () => 9;
    hit(s, walter(), sarah(), "Fists");
    expect(answersNow(t.world, s)!.answers).toMatchObject([{ id: "own-guard", personId: sam() }]);
    answerHit(t.world, s, { answer: "own-guard", personId: sam() }, quiet);
    expect(hp(s, sarah())).toBe(30);
    expect(heldNow(t.world, s)).toEqual([]);
    expect([reaction(s, sarah()), reaction(s, sam())]).toEqual([false, true]);
  });

  it("throws it on a hit the holder has just landed, as the same type of damage", async () => {
    const s = await brawl(drumMajor, 3);
    expect(() => use(s, "own-beat", { target: walter() })).toThrow("hit that has just landed");
    use(s, "bardic-inspiration", { target: sarah() });
    expect(() => use(s, "own-beat", { target: walter() })).toThrow("hit that has just landed");
    next(s);
    hit(s, sarah(), walter(), "Staff");
    expect(use(s, "own-beat", { target: walter() }).use!.dieOf).toBe(sarah());
    expect(hp(s, walter())).toBe(200 - 7 - 4);
    expect(heldNow(t.world, s)).toEqual([]);
    expect(() => use(s, "own-beat", { target: walter() })).toThrow("hit that has just landed");
  });

  it("holds what goes only with no armour on to what the sheet says is worn", async () => {
    let s = await brawl(drumMajor, 3, [], { worn: { armor: "Leather Armor", shield: false } });
    const ids = (): string[] => usesView(t.world, s).flatMap((u) => u.actions).map((a) => a.id);
    expect(ids()).not.toContain("own-spin");
    expect(sheetOf(t.world, sam()).attacks!.map((a) => a.name)).not.toContain("Drumstick");
    s = await brawl(drumMajor, 3, [], { worn: { armor: "", shield: false } });
    expect(ids()).toContain("own-spin");
    expect(sheetOf(t.world, sam()).attacks!.map((a) => a.name)).toContain("Drumstick");
  });

  it("goes by the ability that was chosen with the spell, and asks for none", async () => {
    const s = await brawl(inkWitness, 3, ["Hex"]);
    castSpell(t.world, s, { personId: sam(), spell: "Hex", targets: [walter()], slot: 1, choice: "Dexterity" }, quiet);
    use(s, "own-deeper", { target: walter() });
    expect(lastingNow(t.world, s).find((g) => g.what === "jinxed")).toMatchObject({ personId: walter(), ability: "dex" });
  });

  it("plays a bigger Beast with its own numbers", async () => {
    const s = await brawl(mossWarden, 6, [], {}, { method: "own", scores: { str: 10, dex: 14, con: 14, int: 10, wis: 16, cha: 10 }, picks: { forms: ["creature:polar-bear"] } });
    use(s, "wild-shape", { choice: "creature:polar-bear" });
    expect(vitalsNow(t.world, s, sam()).ac).toBe(12);
  });
});
