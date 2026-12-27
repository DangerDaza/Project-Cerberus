// What a weapon asks of whoever holds it: a Heavy weapon in hands too weak for it, two hands or a free one with a
// Shield on, and a piece of ammunition for every shot. Each rule is held against the rule book's own sentence, then
// played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock, WeaponEntry } from "../../src/shared/rulebook.ts";
import { PLAIN_ATTACK, attackFromWeapon, attacksOf, planAttack, type Attack } from "../../src/shared/rulebook-attack.ts";
import type { Goods } from "../../src/shared/rulebook-goods.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import {
  HEAVY_SCORE,
  WIELDED,
  ammoIn,
  ammoWords,
  backWords,
  firesOf,
  gatherLine,
  gatherable,
  handsFor,
  heavyWhy,
  pieces,
  shieldProblem,
  shotWhy,
  shotWords,
  takesWhy,
  wielding,
  type ShotLine,
} from "../../src/shared/rulebook-wield.ts";
import { attackWith, strongestAttack } from "../../src/server/rulebook/attack.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { gatherShots, goodsOf, setGoods } from "../../src/server/rulebook/goods.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string =>
  JSON.stringify(blocksOf(id))
    .replace(/\u2019/g, "'")
    .replace(/\u2013/g, "-")
    .replace(/\*/g, "");
const weapons = book.ofKind("weapon") as WeaponEntry[];
const weapon = (name: string): WeaponEntry => weapons.find((w) => w.name === name) ?? fail(`no weapon ${name}`);

const SCORES = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const sheetWith = (scores: Partial<typeof SCORES> = {}, more: Partial<Sheet> = {}): Sheet => ({ scores: { ...SCORES, ...scores }, proficiency: 2, skills: [], expertise: [], saves: [], tools: [], ...more });
const attackOf = (name: string, sheet: Sheet = sheetWith(), twoHands = false): Attack => attackFromWeapon(weapon(name), sheet, { proficient: true, twoHands });
const NO_PACK = { kept: false, things: [] };

describe("what a weapon asks, by the book", () => {
  it("is what the rule book says of a Heavy weapon, of two hands and of ammunition", () => {
    expect(words("equipment/weapons/properties/heavy")).toContain(
      "You have Disadvantage on attack rolls with a Heavy weapon if it's a Melee weapon and your Strength score isn't at least 13 or if it's a Ranged weapon and your Dexterity score isn't at least 13.",
    );
    expect(HEAVY_SCORE).toBe(13);
    expect(words("equipment/weapons/properties/two-handed")).toContain("A Two-Handed weapon requires two hands when you attack with it.");
    const ammunition = words("equipment/weapons/properties/ammunition");
    expect(ammunition).toContain("You can use a weapon that has the Ammunition property to make a ranged attack only if you have ammunition to fire from it.");
    expect(ammunition).toContain("Each attack expends one piece of ammunition. Drawing the ammunition is part of the attack (you need a free hand to load a one-handed weapon).");
    expect(ammunition).toContain("After a fight, you can spend 1 minute to recover half the ammunition (round down) you used in the fight; the rest is lost.");
    // A Shield is wielded, and the hand that wields it is not free.
    expect(words("equipment/armor/one-at-a-time")).toContain("wield only one Shield at a time");
    expect(words("magic-items/magic-items-a-z/animated-shield")).toContain("as if you were wielding it, leaving your hands free");
  });

  it("lists every weapon of the book that is Heavy, Two-Handed or fires ammunition, as the Weapons table has it", () => {
    const fromBook = weapons
      .map((w) => ({
        name: w.name,
        ranged: /Ranged/.test(w.category),
        heavy: w.properties.includes("Heavy"),
        two: w.properties.some((p) => p.startsWith("Two-Handed")),
        fires: w.properties.map((p) => /^Ammunition \(Range [^;]+; (\w+)\)$/.exec(p)?.[1]).find(Boolean) ?? "",
        loading: w.properties.includes("Loading"),
      }))
      .filter((w) => w.heavy || w.two || w.fires);
    const byName = <T extends { name: string }>(list: readonly T[]): T[] => [...list].sort((a, b) => a.name.localeCompare(b.name));
    expect(byName(WIELDED)).toEqual(byName(fromBook));
    // Every weapon with the Ammunition property is a Ranged weapon, and nothing is Loading without firing something.
    expect(WIELDED.filter((w) => w.fires).every((w) => w.ranged)).toBe(true);
    expect(WIELDED.filter((w) => w.loading).every((w) => w.fires)).toBe(true);
  });

  it("gives a Heavy weapon Disadvantage in hands too weak for it, by Strength for a Melee weapon and Dexterity for a Ranged one", () => {
    const sword = attackOf("Greatsword");
    expect(heavyWhy(sheetWith({ str: 12 }), sword)).toBe("Heavy: a Greatsword asks for a Strength of 13, and theirs is 12. Disadvantage.");
    expect(heavyWhy(sheetWith({ str: 13 }), sword)).toBe("");
    // A weak arm with a steady eye: the Greatsword goes by Strength alone.
    expect(heavyWhy(sheetWith({ str: 8, dex: 18 }), sword)).toContain("Strength of 13, and theirs is 8");
    const bow = attackOf("Longbow");
    expect(heavyWhy(sheetWith({ str: 18, dex: 12 }), bow)).toBe("Heavy: a Longbow asks for a Dexterity of 13, and theirs is 12. Disadvantage.");
    expect(heavyWhy(sheetWith({ str: 8, dex: 13 }), bow)).toBe("");
    expect(heavyWhy(sheetWith({ dex: 9 }), attackOf("Heavy Crossbow"))).toContain("a Heavy Crossbow asks for a Dexterity of 13");
    // Nothing for a weapon that is not Heavy, for an attack that is no weapon of the book, and for a stat block's attack.
    expect(heavyWhy(sheetWith({ str: 3 }), attackOf("Longsword"))).toBe("");
    expect(heavyWhy(sheetWith({ str: 3 }), { name: "Bite" })).toBe("");
    expect(heavyWhy(sheetWith({ str: 3 }, { challenge: { rating: "1/2", xp: 100 } } as Partial<Sheet>), sword)).toBe("");
  });

  it("rolls it with Disadvantage, and says why", () => {
    const weak = sheetWith({ str: 10 });
    const sword = attackOf("Greatsword", weak);
    const plan = planAttack(sword, [], [], 12, PLAIN_ATTACK, { heavy: heavyWhy(weak, sword) });
    expect(plan.mode).toBe("disadvantage");
    expect(plan.because).toContain("Heavy: a Greatsword asks for a Strength of 13, and theirs is 10. Disadvantage.");
    expect(planAttack(sword, [], [], 12, PLAIN_ATTACK, {}).mode).toBe("normal");
    // Advantage from somewhere else and the weapon's weight come to one die.
    expect(planAttack(sword, [], [], 12, { ...PLAIN_ATTACK, advantage: true }, { heavy: heavyWhy(weak, sword) }).mode).toBe("normal");
  });

  it("says on the sheet that the app rolls it so, on a sheet from before too", () => {
    const sword = attackOf("Greataxe", sheetWith({ str: 12 }));
    expect(sword.rider).toContain("Heavy, and their Strength is under 13: every attack with it is rolled with Disadvantage.");
    const old = { ...sword, rider: "Heavy, Two-Handed. Heavy, and their Strength is under 13: tick Disadvantage on every attack with it." };
    expect(attacksOf(sheetWith({ str: 12 }, { attacks: [old] }))[0]?.rider).toBe("Heavy, Two-Handed. Heavy, and their Strength is under 13: every attack with it is rolled with Disadvantage.");
  });

  it("knows how many hands an attack takes", () => {
    expect(handsFor(attackOf("Greatsword"), "melee")).toBe("two");
    expect(handsFor(attackOf("Greatclub"), "melee")).toBe("two");
    expect(handsFor(attackOf("Longsword"), "melee")).toBe("");
    expect(handsFor(attackOf("Longsword", sheetWith(), true), "melee")).toBe("two");
    expect(handsFor(attackOf("Shortbow"), "ranged")).toBe("two");
    expect(handsFor(attackOf("Light Crossbow"), "ranged")).toBe("two");
    // A one-handed weapon that fires something is loaded with the other hand.
    expect(handsFor(attackOf("Hand Crossbow"), "ranged")).toBe("loads");
    expect(handsFor(attackOf("Sling"), "ranged")).toBe("loads");
    // A weapon thrown is drawn and thrown with one hand.
    expect(handsFor(attackOf("Javelin"), "ranged")).toBe("");
    expect(handsFor(attackOf("Spear", sheetWith(), true), "ranged")).toBe("");
    expect(handsFor(attackOf("Dart"), "ranged")).toBe("");
    expect(handsFor({ name: "Bite", damage: [] }, "melee")).toBe("");
  });

  it("lets nobody with a Shield on use two hands, or load", () => {
    const shielded = sheetWith({}, { worn: { armor: "", shield: true } });
    expect(shieldProblem(shielded, attackOf("Greatsword"), "melee", "Sam")).toBe("Sam has a Shield on, and a Greatsword is used with two hands. The Shield comes off on their sheet, where it says what they wear.");
    expect(shieldProblem(shielded, attackOf("Longsword", sheetWith(), true), "melee", "Sam")).toContain("a Longsword is used with two hands");
    expect(shieldProblem(shielded, attackOf("Longbow"), "ranged", "Sam")).toContain("a Longbow is used with two hands");
    expect(shieldProblem(shielded, attackOf("Hand Crossbow"), "ranged", "Sam")).toBe("Sam has a Shield on, and a Hand Crossbow is loaded with a free hand. The Shield comes off on their sheet, where it says what they wear.");
    expect(shieldProblem(shielded, attackOf("Longsword"), "melee", "Sam")).toBe("");
    expect(shieldProblem(shielded, attackOf("Javelin"), "ranged", "Sam")).toBe("");
    expect(shieldProblem(sheetWith(), attackOf("Greatsword"), "melee", "Sam")).toBe("");
    expect(shieldProblem(sheetWith({}, { worn: { armor: "Chain Mail", shield: false } }), attackOf("Longbow"), "ranged", "Sam")).toBe("");
  });

  it("knows what each weapon fires, and finds it among what someone carries", () => {
    expect(firesOf(attackOf("Longbow"), "ranged")).toEqual({ ammo: "Arrow", weapon: "Longbow" });
    expect(firesOf(attackOf("Hand Crossbow"), "ranged")).toEqual({ ammo: "Bolt", weapon: "Hand Crossbow" });
    expect(firesOf(attackOf("Blowgun"), "ranged")).toEqual({ ammo: "Needle", weapon: "Blowgun" });
    expect(firesOf(attackOf("Sling"), "ranged")).toEqual({ ammo: "Bullet", weapon: "Sling" });
    expect(firesOf(attackOf("Javelin"), "ranged")).toBeUndefined();
    expect(firesOf(attackOf("Longsword"), "melee")).toBeUndefined();

    const things = (...list: [string, number][]): { name: string; count: number }[] => list.map(([name, count]) => ({ name, count }));
    expect(ammoIn(things(["Rope", 1], ["Arrows", 20]), "Arrow", "Longbow")?.name).toBe("Arrows");
    expect(ammoIn(things(["Silvered Arrows", 3]), "Arrow", "Shortbow")?.name).toBe("Silvered Arrows");
    expect(ammoIn(things(["arrow", 1]), "Arrow", "Shortbow")?.name).toBe("arrow");
    expect(ammoIn(things(["Arrows", 0]), "Arrow", "Longbow")).toBeUndefined();
    expect(ammoIn(things(["Quiver", 1], ["Bolts", 20]), "Arrow", "Longbow")).toBeUndefined();
    // The word a thing is counted in decides: a case for bolts and a bolt of cloth are no bolts.
    expect(ammoIn(things(["Crossbow Bolt Case", 1], ["Bolt of cloth", 2]), "Bolt", "Light Crossbow")).toBeUndefined();
    expect(ammoIn(things(["Crossbow Bolts", 12]), "Bolt", "Light Crossbow")?.name).toBe("Crossbow Bolts");
    expect(ammoIn(things(["Needles", 50]), "Needle", "Blowgun")?.name).toBe("Needles");
    // A Sling's bullets are not a firearm's.
    expect(ammoIn(things(["Firearm Bullets", 10], ["Sling Bullets", 20]), "Bullet", "Sling")?.name).toBe("Sling Bullets");
    expect(ammoIn(things(["Sling Bullets", 20], ["Firearm Bullets", 10]), "Bullet", "Pistol")?.name).toBe("Firearm Bullets");
    expect(ammoIn(things(["Sling Bullets", 20]), "Bullet", "Musket")).toBeUndefined();
    expect(ammoIn(things(["Bullets", 4]), "Bullet", "Musket")?.name).toBe("Bullets");
    expect(ammoIn(things(["Bullets", 4]), "Bullet", "Sling")?.name).toBe("Bullets");
    // The book's own table names them with a comma (equipment/adventuring-gear/ammunition-varies).
    expect(ammoIn(things(["Bullets, Firearm", 10], ["Bullets, Sling", 20]), "Bullet", "Sling")?.name).toBe("Bullets, Sling");
    expect(ammoIn(things(["Bullets, Sling", 20], ["Bullets, Firearm", 10]), "Bullet", "Musket")?.name).toBe("Bullets, Firearm");
    expect(ammoIn(things(["Bullets, Sling", 20]), "Bullet", "Pistol")).toBeUndefined();
  });

  it("puts it together for one attack", () => {
    const bow = attackOf("Longbow");
    const archer = sheetWith({ dex: 14 });
    // Nothing was ever written down for them: nothing is counted.
    expect(wielding(archer, bow, "ranged", "Sam", NO_PACK)).toEqual({ cannot: "", heavy: "" });
    const shot = wielding(archer, bow, "ranged", "Sam", { kept: true, things: [{ name: "Arrows", count: 20 }] });
    expect(shot).toEqual({ cannot: "", heavy: "", shot: { thing: "Arrows", ammo: "Arrow", left: 19 } });
    expect(takesWhy(shot.shot!)).toBe("It takes one arrow: they have 20.");
    expect(shotWhy(shot.shot!)).toBe("One arrow is spent: 19 arrows left.");
    expect(shotWhy({ thing: "Arrows", ammo: "Arrow", left: 1 })).toBe("One arrow is spent: 1 arrow left.");
    expect(shotWhy({ thing: "Arrows", ammo: "Arrow", left: 0 })).toBe("One arrow is spent: no arrows left.");
    expect(ammoWords("Bolt", 2)).toBe("2 bolts");
    expect(wielding(archer, bow, "ranged", "Sam", { kept: true, things: [{ name: "Rope", count: 1 }] }).cannot).toBe(
      "Sam has no arrows for the Longbow. Each shot takes one of what they carry: it is written down under Belongings.",
    );
    // A Shield comes first, and the weight is said either way.
    const weak = sheetWith({ dex: 10 }, { worn: { armor: "", shield: true } });
    const both = wielding(weak, bow, "ranged", "Sam", { kept: true, things: [] });
    expect(both.cannot).toContain("has a Shield on");
    expect(both.heavy).toContain("a Longbow asks for a Dexterity of 13");
    // A blow by hand takes nothing.
    expect(wielding(archer, attackOf("Longsword"), "melee", "Sam", { kept: true, things: [] })).toEqual({ cannot: "", heavy: "" });
  });

  it("gives back half of what was shot in the fight that ended last, rounded down, once", () => {
    const shot = (personId: number, thing = "Arrows"): ShotLine => ({ type: "shot", personId, thing });
    const fight: ShotLine[] = [{ type: "start" }, shot(1), shot(1), shot(2), shot(1), shot(1), shot(1), shot(1, "Bolts")];
    // While it is on, nothing.
    expect(gatherable(fight, 1)).toEqual([]);
    const over: ShotLine[] = [...fight, { type: "end" }];
    expect(gatherable(over, 1)).toEqual([
      { thing: "Arrows", shot: 5, back: 2 },
      { thing: "Bolts", shot: 1, back: 0 },
    ]);
    expect(gatherable(over, 2)).toEqual([{ thing: "Arrows", shot: 1, back: 0 }]);
    expect(gatherable(over, 3)).toEqual([]);
    // Gathered, it gives no more; somebody else's is still theirs to gather.
    expect(gatherable([...over, { type: "gathered", personId: 1 }], 1)).toEqual([]);
    expect(gatherable([...over, { type: "gathered", personId: 1 }], 2)).toEqual([{ thing: "Arrows", shot: 1, back: 0 }]);
    // A shot outside a fight is not gathered, and a new fight leaves the last one's behind.
    expect(gatherable([shot(1), shot(1)], 1)).toEqual([]);
    expect(gatherable([...over, shot(1), shot(1)], 1)).toEqual([
      { thing: "Arrows", shot: 5, back: 2 },
      { thing: "Bolts", shot: 1, back: 0 },
    ]);
    expect(gatherable([...over, { type: "start" }, shot(1), shot(1), { type: "end" }], 1)).toEqual([{ thing: "Arrows", shot: 2, back: 1 }]);

    expect(pieces(1, "Arrows")).toBe("1 Arrow");
    expect(pieces(7, "Arrows")).toBe("7 Arrows");
    expect(pieces(1, "Glass")).toBe("1 Glass");
    const list = [
      { thing: "Arrows", shot: 7, back: 3 },
      { thing: "Bolts", shot: 2, back: 1 },
    ];
    expect(shotWords(list)).toBe("7 Arrows and 2 Bolts");
    expect(backWords(list)).toBe("3 Arrows and 1 Bolt");
    expect(gatherLine("Sam", list)).toBe("Sam spends a minute gathering what was shot in the fight: of 7 Arrows and 2 Bolts, 3 Arrows and 1 Bolt can be used again. The rest is lost.");
  });
});

describe("what a weapon asks, in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 15;
    bookDice.die = () => 3;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const vitals = { hpMax: 200, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
  const carried = (): Goods => goodsOf(t.world, sam());
  const arrows = (): number => carried().things.find((x) => x.name === "Arrows")?.count ?? 0;
  const ready = async (scores: Partial<typeof SCORES> = {}, more: Record<string, unknown> = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    const sheet = sheetWith({ str: 16, dex: 16, ...scores });
    const attacks = [attackOf("Greatsword", sheet), attackOf("Longsword", sheet), attackOf("Longsword", sheet, true), attackOf("Longbow", sheet), attackOf("Hand Crossbow", sheet), attackOf("Javelin", sheet)];
    setSheet(t.world, sam(), { ...sheet, vitals, attacks, ...more });
    setSheet(t.world, sarah(), { ...sheetWith(), vitals });
    return startStory(t, ["Sarah"]);
  };
  const attack = (storyId: number, name: string, how: "melee" | "ranged" = "melee") => attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: name, how }, quiet).attack!;

  it("rolls a Heavy weapon with Disadvantage for the weak, and says so on the line", async () => {
    const storyId = await ready({ str: 10, dex: 12 });
    const blow = attack(storyId, "Greatsword");
    expect(blow.mode).toBe("disadvantage");
    expect(blow.dice).toHaveLength(2);
    expect(blow.because).toContain("Heavy: a Greatsword asks for a Strength of 13, and theirs is 10. Disadvantage.");
    const shot = attack(storyId, "Longbow", "ranged");
    expect(shot.mode).toBe("disadvantage");
    expect(shot.because).toContain("Heavy: a Longbow asks for a Dexterity of 13, and theirs is 12. Disadvantage.");
    // A Longsword is not Heavy.
    expect(attack(storyId, "Longsword").mode).toBe("normal");
  });

  it("rolls it as any other for someone strong enough", async () => {
    const storyId = await ready({ str: 13, dex: 13 });
    // The shot first: after a blow by hand the two stand together, and a shot has Disadvantage for that.
    expect(attack(storyId, "Longbow", "ranged").mode).toBe("normal");
    expect(attack(storyId, "Greatsword").mode).toBe("normal");
  });

  it("refuses what takes two hands, or a hand to load, while a Shield is on", async () => {
    const storyId = await ready({}, { worn: { armor: "", shield: true } });
    expect(() => attack(storyId, "Greatsword")).toThrow("Sam Calloway has a Shield on, and a Greatsword is used with two hands. The Shield comes off on their sheet, where it says what they wear.");
    expect(() => attack(storyId, "Longsword (two hands)")).toThrow("a Longsword is used with two hands");
    expect(() => attack(storyId, "Longbow", "ranged")).toThrow("a Longbow is used with two hands");
    expect(() => attack(storyId, "Hand Crossbow", "ranged")).toThrow("a Hand Crossbow is loaded with a free hand");
    // One hand is enough for these.
    expect(attack(storyId, "Longsword").name).toBe("Longsword");
    expect(attack(storyId, "Javelin", "ranged").how).toBe("ranged");
    expect(attack(storyId, "Unarmed Strike").name).toBe("Unarmed Strike");
  });

  it("counts nothing for someone nothing was ever written down for", async () => {
    const storyId = await ready();
    const shot = attack(storyId, "Longbow", "ranged");
    expect(shot.shot).toBeUndefined();
    expect(shot.because.join(" ")).not.toContain("spent");
    expect(carried()).toEqual({ things: [], copper: 0 });
  });

  it("takes a piece of ammunition with every shot, refuses the shot when none is left, and gives it back with Undo", async () => {
    const storyId = await ready();
    setGoods(t.world, sam(), "2 Arrows\nRope");
    const first = attack(storyId, "Longbow", "ranged");
    expect(first.shot).toBe("Arrows");
    expect(first.because).toContain("One arrow is spent: 1 arrow left.");
    expect(arrows()).toBe(1);
    // A blow by hand and a thrown weapon take nothing.
    attack(storyId, "Longsword");
    attack(storyId, "Javelin", "ranged");
    expect(arrows()).toBe(1);
    const second = attack(storyId, "Longbow", "ranged");
    expect(second.because).toContain("One arrow is spent: no arrows left.");
    expect(arrows()).toBe(0);
    expect(() => attack(storyId, "Longbow", "ranged")).toThrow("Sam Calloway has no arrows for the Longbow. Each shot takes one of what they carry: it is written down under Belongings.");
    // Bolts are not arrows: the Hand Crossbow has nothing to fire either.
    expect(() => attack(storyId, "Hand Crossbow", "ranged")).toThrow("has no bolts for the Hand Crossbow");
    // The narrator is told what is left as it is told of anything carried.
    expect(t.play.getState(t.world, storyId).rulebook?.goods?.find((g) => g.personId === sam())).toMatchObject({ kept: true, things: [{ name: "Rope", count: 1 }] });
    // Undo takes the last line back, and the arrow with it.
    t.play.undo(t.world, storyId);
    expect(arrows()).toBe(1);
    expect(attack(storyId, "Longbow", "ranged").shot).toBe("Arrows");
  });

  it("lets half of what was shot in a fight be gathered once it is over, once", async () => {
    const storyId = await ready();
    setGoods(t.world, sam(), "20 Arrows");
    const gather = () => t.play.getState(t.world, storyId).rulebook?.goods?.find((g) => g.personId === sam())?.gather;
    // A shot before the fight is not part of it.
    attack(storyId, "Longbow", "ranged");
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }] }, quiet);
    for (let i = 0; i < 5; i++) {
      attack(storyId, "Longbow", "ranged");
      fightDo(t.world, storyId, { do: "next" }, quiet);
      fightDo(t.world, storyId, { do: "next" }, quiet);
    }
    expect(arrows()).toBe(14);
    expect(gather()).toBeUndefined();
    expect(() => gatherShots(t.world, storyId, { personId: sam() }, quiet)).toThrow("Sam Calloway has nothing to gather.");
    fightDo(t.world, storyId, { do: "end" }, quiet);
    expect(gather()).toEqual([{ thing: "Arrows", shot: 5, back: 2 }]);
    const line = gatherShots(t.world, storyId, { personId: sam() }, quiet);
    expect(line.goods).toMatchObject({ personId: sam(), things: [{ name: "Arrows", count: 2 }], gathered: true });
    expect(arrows()).toBe(16);
    expect(gather()).toBeUndefined();
    expect(() => gatherShots(t.world, storyId, { personId: sam() }, quiet)).toThrow("has nothing to gather");
    // Undo takes the gathering back, and it can be done again.
    t.play.undo(t.world, storyId);
    expect(arrows()).toBe(14);
    expect(gather()).toEqual([{ thing: "Arrows", shot: 5, back: 2 }]);
  });

  it("has a turn the app plays pass over what cannot be used", async () => {
    setSetting(t.world, { mode: "full" });
    const sheet = sheetWith({ str: 14, dex: 14 });
    setSheet(t.world, sam(), { ...sheetWith(), vitals });
    // Sarah's first attack is her bow, and she has nothing to shoot.
    setSheet(t.world, sarah(), { ...sheet, vitals: { ...vitals, initiative: 5 }, attacks: [attackOf("Longbow", sheet), attackOf("Shortsword", sheet)] });
    setGoods(t.world, sarah(), "Rope");
    const storyId = await startStory(t, ["Sarah"]);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sarah(), side: "against", surprised: false }, { personId: sam(), side: "with", surprised: false }] }, quiet);
    fightDo(t.world, storyId, { do: "play" }, quiet);
    const lines = t.world.listMessages(storyId).filter((m) => m.kind === "dice" && m.data?.includes('"attack"'));
    expect(lines.map((m) => (JSON.parse(m.data!) as { attack: { who: string; name: string } }).attack.name)).toEqual(["Shortsword"]);
  });

  it("has a blow made on another's word made with what the hands can use", () => {
    const sheet = sheetWith({ str: 16 });
    const theirs: Sheet = { ...sheet, attacks: [attackOf("Longsword", sheet), attackOf("Greatsword", sheet)] };
    expect(strongestAttack(theirs).name).toBe("Greatsword");
    expect(strongestAttack(theirs, (a) => a.name !== "Greatsword").name).toBe("Longsword");
    // With nothing they could use, it is the strongest as before, and the attack says why it cannot be made.
    expect(strongestAttack(theirs, () => false).name).toBe("Greatsword");
  });
});
