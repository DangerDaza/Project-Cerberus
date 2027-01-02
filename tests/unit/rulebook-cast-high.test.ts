// Levels 6 to 20 in a story: what a class adds to a spell at those levels
// (Potent Spellcasting, Empowered Evocation, Elemental Affinity, Blessed
// Healer, Supreme Healing, Overchannel), features used from the play
// screen (Relentless Rage at 0 Hit Points, Indomitable, Holy Nimbus), and
// a Champion's Defy Death. Each is held against the rule book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { Attack } from "../../src/shared/rulebook-attack.ts";
import type { UsesView } from "../../src/shared/rulebook-classes.ts";
import type { CastingView } from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { OVERCHANNEL_TOP, castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { mendRoll, mendView } from "../../src/server/rulebook/mend.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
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

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
const PLAIN = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const proficiency = (level: number): number => 2 + Math.floor((level - 1) / 4);
const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

describe("levels 6 to 20 in a story: spells and features", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    // Low on the d20, so a saving throw against a spell fails and its whole damage shows.
    bookDice.d20 = falls(3);
    bookDice.die = () => 4;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const sword: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  const choices = (more: Record<string, unknown> = {}) => ({ method: "own", scores: SCORES, ...more });
  const sheet = (cls: string, level: number, more: Record<string, unknown> = {}, chosen: Record<string, unknown> | null = null) => ({
    scores: SCORES,
    proficiency: proficiency(level),
    vitals: vitals(60, { hitDice: { count: level, die: 10 } }),
    attacks: [sword],
    character: { cls: `class:${cls}`, level, background: null, species: null, choices: chosen },
    ...more,
  });
  /** Sam is of a class and a level, with 60 Hit Points. Sarah and Walter Brask have 200 each behind an Armor Class of 13. */
  const ready = async (cls: string, level: number, more: Record<string, unknown> = {}, chosen: Record<string, unknown> | null = null): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheet(cls, level, more, chosen));
    setSheet(t.world, sarah(), { scores: PLAIN, proficiency: 2, vitals: vitals(200), attacks: [sword] });
    setSheet(t.world, walter(), { scores: PLAIN, proficiency: 2, vitals: vitals(200), attacks: [sword] });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action, ...more }, { writing: false });
  const cast = (storyId: number, body: Record<string, unknown>): DiceRoll => castSpell(t.world, storyId, { personId: sam(), ...body }, { writing: false });
  const hurt = (storyId: number, who: number, amount: number, kind = ""): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount, kind }, { writing: false });
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const uses = (storyId: number): UsesView => usesView(t.world, storyId).find((u) => u.personId === sam())!;
  const spells = (storyId: number): CastingView => castingView(t.world, storyId).find((c) => c.personId === sam())!;
  const slots = (level: number): number[] => (level >= 17 ? [4, 3, 3, 3, 2, 1, 1, 1, 1] : level >= 14 ? [4, 3, 3, 3, 2, 1, 1] : level >= 10 ? [4, 3, 3, 3, 2] : level >= 7 ? [4, 3, 3, 1] : [4, 3, 3]);
  const casting = (ability: string, level: number, names: string[]) => ({ ability, level, slots: slots(level), spells: names.map((name) => ({ name })) });

  it("Potent Spellcasting adds a Cleric's Wisdom to a cantrip's damage, and to nothing else", async () => {
    expect(words("classes/cleric/cleric-class-features/level-7-blessed-strikes")).toContain("Add your Wisdom modifier to the damage you deal with any Cleric cantrip.");
    const wise = { ...SCORES, wis: 16 };
    const magic = casting("wis", 7, ["Sacred Flame", "Guiding Bolt"]);
    const storyId = await ready("cleric", 7, { scores: wise, casting: magic }, choices({ picks: { "blessed-strikes": ["potent-spellcasting"] } }));
    // 2d8 at level 7 (a 4 each) and Wisdom 3.
    const flame = cast(storyId, { spell: "Sacred Flame", targets: [sarah()] }).cast!;
    expect(flame.results[0]!.save!.success).toBe(false);
    expect(flame.own).toEqual(["Potent Spellcasting: 3 more damage, their Wisdom modifier."]);
    expect(hp(storyId, sarah())).toBe(200 - 11);
    // A spell of level 1 is no cantrip: 4d6 and no more.
    bookDice.d20 = falls(15);
    const bolt = cast(storyId, { spell: "Guiding Bolt", targets: [sarah()] }).cast!;
    expect(bolt.results[0]!.attack!.hit).toBe(true);
    expect(bolt.own).toBeUndefined();
    expect(hp(storyId, sarah())).toBe(189 - 16);
    // A Cleric who chose Divine Strike, and one of level 6, add nothing. Blessed Strikes is chosen once, so this is another Cleric, made anew.
    bookDice.d20 = falls(3);
    setSheet(t.world, sam(), { ...sheet("cleric", 7, { scores: wise, casting: magic }, choices({ picks: { "blessed-strikes": ["divine-strike"] } })), remade: true });
    expect(cast(storyId, { spell: "Sacred Flame", targets: [sarah()] }).cast!.own).toBeUndefined();
    expect(hp(storyId, sarah())).toBe(173 - 8);
    // Another Cleric, made anew: the spells someone has prepared do not change between rests (rulebook-spell-swap.ts).
    setSheet(t.world, sam(), { ...sheet("cleric", 6, { scores: wise, casting: casting("wis", 6, ["Sacred Flame"]) }, choices({ picks: { "blessed-strikes": ["potent-spellcasting"] } })), remade: true });
    expect(cast(storyId, { spell: "Sacred Flame", targets: [sarah()] }).cast!.own).toBeUndefined();
  });

  it("a Druid's Potent Spellcasting does the same for their cantrips", async () => {
    expect(words("classes/druid/druid-class-features/level-7-elemental-fury")).toContain("Add your Wisdom modifier to the damage you deal with any Druid cantrip.");
    const storyId = await ready("druid", 7, { scores: { ...SCORES, wis: 18 }, casting: casting("wis", 7, ["Produce Flame"]) }, choices({ picks: { "elemental-fury": ["potent-spellcasting"] } }));
    bookDice.d20 = falls(15);
    // 2d6 at level 7 and Wisdom 4.
    // The casting only puts it in their hand; hurling it is what deals the damage (docs/rulebook.md R246).
    cast(storyId, { spell: "Produce Flame" });
    const flame = cast(storyId, { spell: "Produce Flame", targets: [sarah()], again: true }).cast!;
    expect(flame.results[0]!.attack!.hit).toBe(true);
    expect(flame.own).toEqual(["Potent Spellcasting: 4 more damage, their Wisdom modifier."]);
    expect(hp(storyId, sarah())).toBe(200 - 12);
  });

  it("an Evoker's Empowered Evocation adds Intelligence once, to one damage roll of an Evocation spell", async () => {
    expect(words("classes/wizard/wizard-subclass-evoker/level-10-empowered-evocation")).toContain("Whenever you cast a Wizard spell from the Evocation school, you can add your Intelligence modifier to one damage roll of that spell.");
    const clever = { ...SCORES, int: 18 };
    const magic = casting("int", 10, ["Fireball", "Ray of Sickness", "Fire Bolt"]);
    const storyId = await ready("wizard", 10, { scores: clever, casting: magic }, choices({ subclass: true }));
    // One roll for everyone in the blast: 8d6 (a 4 each) and Intelligence 4, the same for both.
    const ball = cast(storyId, { spell: "Fireball", targets: [sarah(), walter()] }).cast!;
    expect(ball.own).toEqual(["Empowered Evocation: 4 more on one damage roll, their Intelligence modifier."]);
    expect([hp(storyId, sarah()), hp(storyId, walter())]).toEqual([200 - 36, 200 - 36]);
    // A cantrip of the school has it too: 2d10 and 4.
    bookDice.d20 = falls(15);
    cast(storyId, { spell: "Fire Bolt", targets: [sarah()] });
    expect(hp(storyId, sarah())).toBe(164 - 12);
    // Ray of Sickness is Necromancy: 2d8 and no more.
    const ray = cast(storyId, { spell: "Ray of Sickness", targets: [sarah()] }).cast!;
    expect(ray.own).toBeUndefined();
    expect(hp(storyId, sarah())).toBe(152 - 8);
    // Not before level 10, and not without the subclass.
    // Another Wizard, made anew: the spells someone has prepared do not change between rests.
    setSheet(t.world, sam(), { ...sheet("wizard", 9, { scores: clever, casting: casting("int", 9, ["Fire Bolt"]) }, choices({ subclass: true })), remade: true });
    expect(cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!.own).toBeUndefined();
    setSheet(t.world, sam(), sheet("wizard", 10, { scores: clever, casting: magic }, choices({ subclass: false })));
    expect(cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!.own).toBeUndefined();
  });

  it("a Draconic Sorcerer's Elemental Affinity adds Charisma to one roll of the damage type they chose", async () => {
    expect(words("classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-6-elemental-affinity")).toContain("when you cast a spell that deals damage of that type, you can add your Charisma modifier to one damage roll of that spell");
    const magic = casting("cha", 6, ["Fire Bolt", "Ray of Frost"]);
    const storyId = await ready("sorcerer", 6, { casting: magic }, choices({ subclass: true, picks: { affinity: ["fire"] } }));
    bookDice.d20 = falls(15);
    // 2d10 at level 6 and Charisma 3.
    const fire = cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!;
    expect(fire.own).toEqual(["Elemental Affinity: 3 more on one roll of Fire damage, their Charisma modifier."]);
    expect(hp(storyId, sarah())).toBe(200 - 11);
    // Cold is not what they chose: 2d8.
    expect(cast(storyId, { spell: "Ray of Frost", targets: [sarah()] }).cast!.own).toBeUndefined();
    expect(hp(storyId, sarah())).toBe(189 - 8);
    // Before level 6 there is no affinity.
    // Another Sorcerer, made anew: a cantrip is replaced only with a new level.
    setSheet(t.world, sam(), { ...sheet("sorcerer", 5, { casting: casting("cha", 5, ["Fire Bolt"]) }, choices({ subclass: true, picks: { affinity: ["fire"] } })), remade: true });
    expect(cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!.own).toBeUndefined();
  });

  it("a Life Cleric's Blessed Healer heals them too when they heal someone else with a spell slot", async () => {
    expect(words("classes/cleric/cleric-subclass-life-domain/level-6-blessed-healer")).toContain("Immediately after you cast a spell with a spell slot that restores Hit Points to one or more creatures other than yourself, you regain Hit Points equal to 2 plus the spell slot's level.");
    const magic = casting("wis", 6, ["Cure Wounds"]);
    const storyId = await ready("cleric", 6, { casting: magic }, choices({ subclass: true }));
    hurt(storyId, sarah(), 100);
    // Unhurt themself, there is nothing to regain.
    const whole = cast(storyId, { spell: "Cure Wounds", targets: [sarah()] });
    expect(whole.book).toBeUndefined();
    expect(whole.cast!.own).toBeUndefined();
    hurt(storyId, sam(), 20);
    const healed = cast(storyId, { spell: "Cure Wounds", slot: 2, targets: [sarah()] });
    // 2 and the slot's level, 2.
    expect(healed.book).toMatchObject({ type: "heal", personId: sam(), amount: 4 });
    expect(healed.stood).toMatchObject({ before: { hp: 40 }, after: { hp: 44 } });
    expect(healed.cast!.own).toEqual(["Blessed Healer: 4 Hit Points for Sam Calloway, 2 plus the slot's level."]);
    expect(hp(storyId, sam())).toBe(44);
    // The line the narrator reads says so.
    const line = t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice").at(-1)!.text;
    expect(line).toContain("Sam Calloway");
    // Healing only themself gives no more.
    const own = cast(storyId, { spell: "Cure Wounds", targets: [sam()] });
    expect(own.book).toBeUndefined();
    // Before level 6 it is not theirs.
    setSheet(t.world, sam(), sheet("cleric", 5, { casting: casting("wis", 5, ["Cure Wounds"]) }, choices({ subclass: true })));
    hurt(storyId, sam(), 10);
    expect(cast(storyId, { spell: "Cure Wounds", targets: [sarah()] }).book).toBeUndefined();
  });

  it("a Life Cleric's Supreme Healing takes every healing die at its highest from level 17", async () => {
    expect(words("classes/cleric/cleric-subclass-life-domain/level-17-supreme-healing")).toContain("don't roll those dice for the healing; instead use the highest number possible for each die");
    const storyId = await ready("cleric", 17, { casting: casting("wis", 17, ["Cure Wounds"]) }, choices({ subclass: true }));
    hurt(storyId, sarah(), 150);
    // 2d8 as 16, Wisdom 1, and Disciple of Life's 2 + 1.
    const healed = cast(storyId, { spell: "Cure Wounds", targets: [sarah()] }).cast!;
    expect(healed.own).toEqual(["Supreme Healing: every healing die counts as its highest number."]);
    expect(hp(storyId, sarah())).toBe(50 + 16 + 1 + 3);
    // At level 16 the dice are rolled: 2d8 as 8.
    setSheet(t.world, sam(), sheet("cleric", 16, { casting: casting("wis", 16, ["Cure Wounds"]) }, choices({ subclass: true })));
    expect(cast(storyId, { spell: "Cure Wounds", targets: [sarah()] }).cast!.own).toBeUndefined();
    expect(hp(storyId, sarah())).toBe(70 + 8 + 1 + 3);
  });

  it("an Evoker's Overchannel deals the most a spell can, free the first time and at a cost in Necrotic damage after", async () => {
    const text = words("classes/wizard/wizard-subclass-evoker/level-14-overchannel");
    expect(text).toContain("When you cast a Wizard spell with a spell slot of levels 1-5 that deals damage, you can deal maximum damage with that spell on the turn you cast it.");
    expect(text).toContain("The first time you do so, you suffer no adverse effect. If you use this feature again before you finish a Long Rest, you take 2d12 Necrotic damage for each level of the spell slot immediately after you cast it. This damage ignores Resistance and Immunity.");
    expect(text).toContain("the Necrotic damage per spell level increases by 1d12");
    expect(OVERCHANNEL_TOP).toBe(5);
    const magic = casting("int", 14, ["Fireball", "Burning Hands", "Fire Bolt", "Mage Armor", "Disintegrate"]);
    // Resistance to Necrotic damage does not soften what Overchannel costs.
    const storyId = await ready("wizard", 14, { casting: magic, vitals: vitals(60, { resist: ["Necrotic"] }) }, choices({ subclass: true }));
    expect(spells(storyId).overchannel).toBe(0);
    // Without it: 8d6, a 4 each.
    cast(storyId, { spell: "Fireball", targets: [sarah()] });
    expect(hp(storyId, sarah())).toBe(200 - 32);
    // With it: 8d6 as 48, and no harm the first time.
    const first = cast(storyId, { spell: "Fireball", targets: [sarah()], overchannel: true });
    expect(hp(storyId, sarah())).toBe(168 - 48);
    expect(first.use).toMatchObject({ action: "overchannel", spent: [{ id: "overchannel", by: 1 }] });
    expect(first.book).toBeUndefined();
    expect(first.cast!.own).toEqual(["Overchannel: every damage die counts as its highest number.", "Overchannel costs them nothing the first time. Again before a Long Rest, it costs 2d12 Necrotic damage for each level of the slot."]);
    expect(hp(storyId, sam())).toBe(60);
    expect(spells(storyId).overchannel).toBe(1);
    // It is not listed among what they count under Features.
    expect(uses(storyId).counted.map((c) => c.id)).not.toContain("overchannel");
    // The second time, with a level 3 slot: 2d12 a level, six dice, a 4 each, in full despite the Resistance.
    const second = cast(storyId, { spell: "Fireball", targets: [sarah()], overchannel: true });
    expect(second.book).toMatchObject({ type: "damage", personId: sam(), amount: 24, taken: 24, kind: "Necrotic" });
    expect(hp(storyId, sam())).toBe(36);
    expect(second.cast!.own!.at(-1)).toBe("Overchannel, used 2 times since a Long Rest: 2d12 Necrotic damage for each level of the slot, 6d12 (4, 4, 4, 4, 4, 4) = 24.");
    const line = t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice").at(-1)!.text;
    expect(line).toContain("The spell is more than Sam Calloway can channel unharmed.");
    // The third time, with a level 1 slot: 3d12 a level. Burning Hands' 3d6 count as 18.
    const before = hp(storyId, sarah());
    const third = cast(storyId, { spell: "Burning Hands", targets: [sarah()], overchannel: true });
    expect(hp(storyId, sarah())).toBe(before - 18);
    expect(third.book).toMatchObject({ amount: 12 });
    expect(hp(storyId, sam())).toBe(24);
    // What it is not for.
    expect(() => cast(storyId, { spell: "Fire Bolt", targets: [sarah()], overchannel: true })).toThrow("Overchannel is for a spell cast with a spell slot of level 1 to 5.");
    expect(() => cast(storyId, { spell: "Disintegrate", targets: [sarah()], overchannel: true })).toThrow("Overchannel is for a spell cast with a spell slot of level 1 to 5.");
    expect(() => cast(storyId, { spell: "Mage Armor", targets: [sam()], overchannel: true })).toThrow("The app rolls no damage for Mage Armor, so there is nothing for Overchannel to raise.");
    expect(spells(storyId).overchannel).toBe(3);
    // A Long Rest and it costs nothing again.
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    expect(spells(storyId).overchannel).toBe(0);
    const again = cast(storyId, { spell: "Burning Hands", targets: [sarah()], overchannel: true });
    expect(again.book).toBeUndefined();
  });

  it("refuses Overchannel to anyone but an Evoker of level 14", async () => {
    const magic = casting("int", 14, ["Fireball"]);
    const storyId = await ready("wizard", 13, { casting: magic }, choices({ subclass: true }));
    expect(spells(storyId).overchannel).toBeUndefined();
    expect(() => cast(storyId, { spell: "Fireball", targets: [sarah()], overchannel: true })).toThrow("Sam Calloway has no Overchannel: it is an Evoker's, from Wizard level 14.");
    setSheet(t.world, sam(), sheet("wizard", 14, { casting: magic }, choices({ subclass: false })));
    expect(() => cast(storyId, { spell: "Fireball", targets: [sarah()], overchannel: true })).toThrow("has no Overchannel");
    setSheet(t.world, sam(), sheet("sorcerer", 20, { casting: magic }, choices({ subclass: true })));
    expect(() => cast(storyId, { spell: "Fireball", targets: [sarah()], overchannel: true })).toThrow("has no Overchannel");
  });

  it("a Barbarian's Relentless Rage gets them up from 0 Hit Points, against a DC that grows until a rest", async () => {
    const storyId = await ready("barbarian", 11);
    bookDice.d20 = falls(15);
    use(storyId, "rage");
    hurt(storyId, sam(), 60);
    expect(standingIn(t.world, storyId, sam()).standing.state).not.toBe("up");
    // Everything else is refused to someone who is down.
    expect(() => use(storyId, "rage-end")).toThrow("Sam Calloway is down");
    // A 15 and Constitution 2 against DC 10: up, at twice their level.
    const first = use(storyId, "relentless-rage").use!;
    expect(first.saves![0]).toMatchObject({ ability: "con", dc: 10, success: true });
    expect(hp(storyId, sam())).toBe(22);
    expect(standingIn(t.world, storyId, sam()).standing.state).toBe("up");
    // On their feet it is not theirs to use.
    expect(() => use(storyId, "relentless-rage")).toThrow("They are not at 0 Hit Points.");
    // Down again: DC 15, which a 17 still makes. Then DC 20, which it does not.
    hurt(storyId, sam(), 22);
    expect(use(storyId, "relentless-rage").use!.saves![0]).toMatchObject({ dc: 15, success: true });
    hurt(storyId, sam(), 22);
    const third = use(storyId, "relentless-rage").use!;
    expect(third.saves![0]).toMatchObject({ dc: 20, success: false });
    expect(hp(storyId, sam())).toBe(0);
    // It is counted, and not shown among what they count.
    expect(uses(storyId).counted.map((c) => c.id)).toEqual(["rage"]);
  });

  it("a Fighter's Indomitable rolls the saving throw again with their level added", async () => {
    const storyId = await ready("fighter", 9);
    const save = (dc: number): DiceRoll => rollCheckNow(t.world, storyId, { personId: sam(), kind: "save", ability: "wis", dc }, { writing: false });
    const offer = () => mendView(t.world, storyId).find((o) => o.how === "indomitable");
    const again = (): DiceRoll => {
      mendRoll(t.world, storyId, { messageId: offer()!.messageId, personId: sam(), how: "indomitable" }, { writing: false });
      return t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice" && m.dice).at(-1)!.dice!;
    };
    // It is no button among the features: the app offers it the moment a saving throw of theirs fails.
    expect(uses(storyId).actions.some((a) => a.id === "indomitable")).toBe(false);
    bookDice.d20 = falls(8);
    // 8 on the die and Wisdom 1 is 9 against DC 18: failed. Made again with their level 9 added: 18.
    expect(save(18).check).toMatchObject({ success: false });
    expect(offer()).toMatchObject({ label: "Indomitable: roll it again with 9 more" });
    const made = again();
    expect(made.check).toMatchObject({ ability: "wis", dc: 18, dice: [8], success: true });
    expect(made.check!.because).toContain("Indomitable: 9 more, and the roll is made again.");
    expect(made.total).toBe(18);
    expect(uses(storyId).counted.find((c) => c.id === "indomitable")).toMatchObject({ left: 0, max: 1 });
    // None is left: the next saving throw that fails is offered nothing.
    save(18);
    expect(offer()).toBeUndefined();
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    // One short of DC 19 this time, and the new roll stands: the use is spent all the same.
    save(19);
    expect(again().check).toMatchObject({ success: false });
    expect(uses(storyId).counted.find((c) => c.id === "indomitable")).toMatchObject({ left: 0 });
  });

  it("a Devotion Paladin's Holy Nimbus burns whoever starts their turn in it", async () => {
    const storyId = await ready("paladin", 20, { casting: casting("cha", 20, ["Bless"]) }, choices({ subclass: true }));
    expect(() => use(storyId, "holy-nimbus-burn", { target: sarah() })).toThrow("Holy Nimbus is not on.");
    use(storyId, "holy-nimbus");
    expect(uses(storyId).on.map((o) => o.name)).toEqual(["Holy Nimbus"]);
    // Charisma 3 and Proficiency Bonus 6, Radiant, with no roll to avoid it.
    const burnt = use(storyId, "holy-nimbus-burn", { target: sarah() }).use!;
    expect(burnt.results![0]!.book).toMatchObject({ type: "damage", personId: sarah(), amount: 9, kind: "Radiant" });
    expect(hp(storyId, sarah())).toBe(191);
    // Its one use is spent; a level 5 spell slot buys it back.
    use(storyId, "holy-nimbus-end");
    expect(() => use(storyId, "holy-nimbus")).toThrow("No use of Holy Nimbus left");
    const left = (): number => spells(storyId).slots.find((s) => s.level === 5)!.left;
    const had = left();
    use(storyId, "holy-nimbus-again");
    expect(left()).toBe(had - 1);
    use(storyId, "holy-nimbus");
    expect(uses(storyId).on.map((o) => o.id)).toEqual(["holy-nimbus"]);
  });

  it("a Champion's Defy Death rolls a Death Saving Throw with Advantage, and an 18 counts as a 20", async () => {
    expect(words("classes/fighter/fighter-subclass-champion/level-18-survivor")).toContain("You have Advantage on Death Saving Throws. Moreover, when you roll 18-20 on a Death Saving Throw, you gain the benefit of rolling a 20 on it.");
    const storyId = await ready("fighter", 18, { features: ["defy-death"] }, choices({ subclass: true }));
    const save = (): DiceRoll => changeHitPoints(t.world, storyId, { action: "death-save", personId: sam() }, { writing: false });
    hurt(storyId, sam(), 60);
    // The higher of the two counts: a success, and still down.
    bookDice.d20 = falls(5, 12);
    const kept = save();
    expect(kept.book).toMatchObject({ type: "death-save", rolled: 12, dice: [5, 12] });
    expect(hp(storyId, sam())).toBe(0);
    // An 18 is a 20: back on their feet with 1 Hit Point.
    bookDice.d20 = falls(18, 2);
    const up = save();
    expect(up.book).toMatchObject({ type: "death-save", rolled: 20, dice: [18, 2] });
    expect(hp(storyId, sam())).toBe(1);
    const line = t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice").at(-1)!.text;
    expect(line).toContain("d20 rolled 18 and 2 with Advantage (Defy Death), and 18 counts as a 20");
    // Without the feature there is one die, and an 18 is a success like any other.
    setSheet(t.world, sam(), sheet("fighter", 17, {}, choices({ subclass: true })));
    hurt(storyId, sam(), 1);
    bookDice.d20 = falls(18, 2);
    const plainSave = save();
    expect(plainSave.book).toMatchObject({ type: "death-save", rolled: 18 });
    expect((plainSave.book as { dice?: number[] }).dice).toBeUndefined();
    expect(hp(storyId, sam())).toBe(0);
  });
});
