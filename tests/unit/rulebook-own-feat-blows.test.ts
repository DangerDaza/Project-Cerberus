// What a world's own feat does to a blow and a shot: damage types, Critical Hits, the weapon's own dice and properties,
// cover and range, Loading, and armor (docs/rulebook.md R189). The feats here are made up.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { armorClassOf } from "../../src/shared/rulebook-armor.ts";
import { propertiesOf } from "../../src/shared/rulebook-mastery.ts";
import { featFile, readOwnFeat } from "../../src/shared/rulebook-own-feat.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { characterOf } from "../../src/shared/rulebook-levels.ts";
import { makerPlan, startChoices, type MakerBook } from "../../src/shared/rulebook-maker.ts";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { importFeats } from "../../src/server/rulebook/ownfeats.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { blowFeats, nettleHand } from "../helpers/feats.ts";

const book = srd();
const tables: MakerBook = { armor: book.ofKind("armor") as ArmorEntry[], weapons: book.ofKind("weapon") as WeaponEntry[], spells: book.ofKind("spell") as SpellEntry[], feats: blowFeats };
const fighter = (book.ofKind("class") as ClassEntry[]).find((c) => c.id === "class:fighter")!;
const criminal = (book.ofKind("background") as BackgroundEntry[]).find((b) => b.name === "Criminal")!;
const orc = (book.ofKind("species") as SpeciesEntry[]).find((s) => s.name === "Orc")!;

it("knows the properties of the book's weapons as its table has them", () => {
  for (const w of book.ofKind("weapon") as WeaponEntry[]) {
    const has = propertiesOf({ name: w.name });
    for (const p of ["Heavy", "Versatile", "Light", "Finesse", "Thrown", "Two-Handed", "Reach", "Loading"]) expect([w.name, p, has.includes(p)]).toEqual([w.name, p, w.properties.some((x) => (typeof x === "string" ? x : (x as { name: string }).name).startsWith(p))]);
  }
  expect(propertiesOf({ name: "Longsword (two hands)" })).toContain("Two-Handed");
});

it("refuses what does not hold together", () => {
  const wrong = (change: (x: any) => void): string => {
    const f = structuredClone(nettleHand) as any;
    change(f.features[0].hits);
    return readOwnFeat(f).error ?? "nothing was said";
  };
  expect(wrong((h) => (h[2].roll = { count: 1, sides: 6 }))).toContain("not both");
  expect(wrong((h) => (h[1] = { ...h[1], when: "riposte", crit: true }))).toContain("goes with a hit");
  expect(wrong((h) => (h[3].lacks = ["Shiny"]))).toContain("should be one of");
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 15;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
    importFeats(t.world, blowFeats.map((f) => ({ name: `${f.id}.json`, text: featFile(f) })));
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });
  const sam = (): number => personId(t.world, "Sam Calloway");
  const walter = (): number => personId(t.world, "Walter Brask");
  const vitals = (hpMax: number, initiative: number, ac = 10) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true });
  const arm = (name: string, sides: number, kind = "Slashing", reach = "melee") => ({ name, reach, span: reach === "melee" ? "reach 5 ft." : "range 80/320 ft.", bonus: 5, damage: [{ count: 1, sides, plus: 3, kind }], rider: "" });
  const setUp = async (feat: string, more: Record<string, unknown> = {}, foe: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: { str: 16, dex: 16, con: 14, int: 10, wis: 10, cha: 10 }, proficiency: 2, vitals: vitals(40, 9, 12), attacks: [arm("Longsword", 8), arm("Greatsword", 6), arm("Light Crossbow", 8, "Piercing", "ranged"), arm("Hand Crossbow", 6, "Piercing", "ranged")], remade: true, ...more, character: characterOf(fighter, 5, criminal, orc, { ...startChoices(makerPlan(fighter, 5, criminal, orc, tables)), feats: { 4: { id: `own-feat:${feat}` } } }) } as never);
    setSheet(t.world, walter(), { vitals: vitals(200, 1), attacks: [arm("Fists", 4, "Bludgeoning")], ...foe } as never);
    const storyId = await startStory(t, ["Walter Brask"]);
    t.play.send(t.world, storyId, { text: "This comes to blows: against Walter Brask; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, storyId);
    offMap(t.world, storyId);
    return storyId;
  };
  const hit = (storyId: number, by: number, at: number, attack: string, more: Record<string, unknown> = {}): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, ...more }, { writing: false });
  const total = (r: DiceRoll): number => r.attack!.damage.reduce((n, d) => n + d.total, 0);
  const stings = ["own-feat-redo", "own-feat-slow", "own-feat-deep", "own-feat-lone"];
  const next = (storyId: number): void => void fightDo(t.world, storyId, { do: "next" }, { writing: false });

  it("throws a low die again, once a turn, and only with that kind of damage", async () => {
    const storyId = await setUp("nettle-hand");
    const dice = [2, 7];
    bookDice.die = () => dice.shift() ?? 8;
    // 2 is thrown again and shows 7; and 2 more for one hand.
    const first = hit(storyId, sam(), walter(), "Longsword", { extras: stings });
    expect(first.attack!.damage[0]!.dice).toEqual([7]);
    expect(total(first)).toBe(12);
    expect(first.attack!.because.join(" ")).toContain("a 2 on a d8 is thrown again, and shows 7");
    const later = [2, 7];
    bookDice.die = () => later.shift() ?? 8;
    expect(hit(storyId, sam(), walter(), "Longsword", { extras: stings }).attack!.damage[0]!.dice).toEqual([2]);
  });

  it("is not used up by a die that fell well, and takes nothing from a weapon in two hands or of another kind", async () => {
    const storyId = await setUp("nettle-hand");
    bookDice.die = () => 6;
    const great = hit(storyId, sam(), walter(), "Greatsword", { extras: stings });
    expect(total(great)).toBe(9);
    expect(great.attack!.extras?.includes("own-feat-redo") ?? false).toBe(false);
    const dice = [1, 5];
    bookDice.die = () => dice.shift() ?? 6;
    expect(hit(storyId, sam(), walter(), "Longsword", { extras: stings }).attack!.damage[0]!.dice).toEqual([5]);
  });

  it("adds one die to a Critical Hit, maims, and gives an attack after it", async () => {
    const storyId = await setUp("nettle-hand");
    const after = () => useFeature(t.world, storyId, { personId: sam(), action: "own-feat-after" }, { writing: false });
    hit(storyId, sam(), walter(), "Longsword", { extras: stings });
    expect(after).toThrow("Critical Hit");
    bookDice.d20 = () => 20;
    bookDice.die = () => 5;
    // Two dice and 3, one die more that is not doubled, and 2 for one hand.
    expect(total(hit(storyId, sam(), walter(), "Longsword", { extras: stings }))).toBe(20);
    after();
    bookDice.d20 = () => 15;
    hit(storyId, sam(), walter(), "Longsword", { extras: stings });
    expect(() => hit(storyId, sam(), walter(), "Longsword")).toThrow();
    next(storyId);
    const back = hit(storyId, walter(), sam(), "Fists");
    expect(back.attack!.because.join(" ")).toContain("Disadvantage");
    expect(back.attack!.dice).toHaveLength(2);
  });

  it("leaves alone who is more than one size larger", async () => {
    const storyId = await setUp("nettle-hand", {}, { size: "huge" });
    expect(hit(storyId, sam(), walter(), "Longsword", { extras: stings }).own![0]!.done.find((d) => d.id === "own-feat-slow")!.says).toContain("too large");
  });

  it("shoots past cover, from afar and beside an enemy, and again without loading", async () => {
    let storyId = await setUp("far-shooter");
    const far = { how: "ranged", cover: "half", longRange: true, close: false, crowded: true };
    const shot = hit(storyId, sam(), walter(), "Light Crossbow", far);
    expect(shot.attack).toMatchObject({ ac: 10, mode: "normal" });
    expect(shot.attack!.because.join(" ")).toContain("Far Shooter");
    expect(() => hit(storyId, sam(), walter(), "Light Crossbow", far)).not.toThrow();
    storyId = await setUp("barrel-back");
    expect(hit(storyId, sam(), walter(), "Light Crossbow", far).attack).toMatchObject({ ac: 12, mode: "disadvantage" });
    expect(() => hit(storyId, sam(), walter(), "Light Crossbow", far)).toThrow("loaded again");
  });

  it("has a spell with an attack roll reach farther, and no other", async () => {
    const casting = { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: ["Fire Bolt", "Sacred Flame", "Shocking Grasp"].map((name) => ({ name, per: 0, asLevel: 0 })) };
    const storyId = await setUp("far-caster", { casting });
    const spells = castingView(t.world, storyId).find((c) => c.personId === sam())!.spells;
    expect(JSON.stringify(spells.find((s) => s.name === "Fire Bolt"))).toContain("180 feet");
    expect(JSON.stringify(spells.find((s) => s.name === "Sacred Flame"))).toContain("60 feet");
    expect(JSON.stringify(spells.find((s) => s.name === "Shocking Grasp"))).toContain("Touch");
  });

  it("takes some off a blow in Heavy armor, and counts 3 of the Dexterity modifier in Medium", async () => {
    let storyId = await setUp("barrel-back", { worn: { armor: "Chain Mail", shield: false } });
    next(storyId);
    hit(storyId, walter(), sam(), "Fists");
    // 4 and 3, less a Proficiency Bonus of 2.
    expect(standingIn(t.world, storyId, sam()).standing.hp).toBe(35);
    expect(armorClassOf(sheetOf(t.world, sam()) as never, { armor: "Breastplate", shield: false }).ac).toBe(17);
    storyId = await setUp("nettle-hand", { worn: { armor: "Chain Mail", shield: false } });
    next(storyId);
    hit(storyId, walter(), sam(), "Fists");
    expect(standingIn(t.world, storyId, sam()).standing.hp).toBe(33);
    expect(armorClassOf(sheetOf(t.world, sam()) as never, { armor: "Breastplate", shield: false }).ac).toBe(16);
  });
});
