// What a class adds to a roll or a hit: the ticks on the Attack panel
// (src/shared/rulebook-strikes.ts), and in a story a Barbarian's Rage, a
// Sorcerer's Innate Sorcery, a Life Cleric's healing, an Evoker's cantrips
// and the castings a class has without a spell slot. Each is held against
// the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { Attack } from "../../src/shared/rulebook-attack.ts";
import { rageDamage, sneakDice, type ClassState, type UsesView } from "../../src/shared/rulebook-classes.ts";
import { STRIKE_IDS, strikeOf, startsOn, strikeTicks } from "../../src/shared/rulebook-strikes.ts";
import type { CastingView } from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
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
    .replace(/\*/g, "");

const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
const state = (cls: string, level: number, more: Partial<ClassState> = {}): ClassState => ({ cls: `class:${cls}`, level, sub: false, scores: SCORES, proficiency: level >= 5 ? 3 : 2, metamagic: [], ...more }) as ClassState;
const ticks = (s: ClassState | null, on: string[] = [], how: "melee" | "ranged" = "melee") => strikeTicks(s, on, how).map((t) => t.id);
const hit = (s: ClassState | null, on: string[], ticked: string[], ctx: Partial<{ how: "melee" | "ranged"; kind: "Slashing" | ""; targetHurt: boolean }> = {}) =>
  strikeOf(s, on, ticked, { how: "melee", kind: "Slashing", targetHurt: false, ...ctx });

describe("what a class adds to an attack", () => {
  it("offers a tick only to the class that has it, at the level that gives it, while what it needs is on", () => {
    expect(ticks(null)).toEqual([]);
    expect(ticks(state("fighter", 20, { sub: true }), ["rage", "sacred-weapon"])).toEqual([]);
    expect(ticks(state("gardener", 5))).toEqual([]);
    // A Barbarian only while raging; a Berserker's Frenzy from level 3.
    expect(ticks(state("barbarian", 1))).toEqual([]);
    expect(ticks(state("barbarian", 1), ["rage"])).toEqual(["rage-damage"]);
    // A Reckless Attack from level 2, raging or not.
    expect(ticks(state("barbarian", 2))).toEqual(["reckless-attack"]);
    expect(ticks(state("barbarian", 3), ["rage"])).toEqual(["reckless-attack", "rage-damage"]);
    expect(ticks(state("barbarian", 2, { sub: true }), ["rage"])).toEqual(["reckless-attack", "rage-damage"]);
    expect(ticks(state("barbarian", 3, { sub: true }), ["rage"])).toEqual(["reckless-attack", "rage-damage", "frenzy"]);
    // A Frenzy is ticked with the Reckless Attack it follows, or once one of this turn has gone before, and never by itself.
    const frenzy = strikeTicks(state("barbarian", 3, { sub: true }), ["rage"], "melee").find((t) => t.id === "frenzy")!;
    expect(startsOn(frenzy, [], () => false)).toBe(false);
    expect(startsOn(frenzy, [], (id) => id === "reckless-attack")).toBe(true);
    expect(startsOn(frenzy, ["reckless-attack"], () => false)).toBe(true);
    expect(startsOn(frenzy, ["reckless-attack", "frenzy"], () => false)).toBe(false);
    // Rage Damage starts ticked for a blow by hand and unticked for a shot, since it asks for Strength.
    expect(strikeTicks(state("barbarian", 1), ["rage"], "melee")[0]!.start).toBe(true);
    expect(strikeTicks(state("barbarian", 1), ["rage"], "ranged")[0]!.start).toBe(false);
    // A Rogue always; Cunning Strike from level 5.
    expect(ticks(state("rogue", 1))).toEqual(["sneak-attack"]);
    expect(ticks(state("rogue", 4))).toEqual(["sneak-attack"]);
    expect(ticks(state("rogue", 5))).toEqual(["sneak-attack", "cunning-strike"]);
    expect(strikeTicks(state("rogue", 5), [], "melee").every((t) => !t.start)).toBe(true);
    // A Hunter who chose Colossus Slayer.
    expect(ticks(state("ranger", 3, { sub: true, picks: { prey: ["colossus-slayer"] } }))).toEqual(["colossus-slayer"]);
    expect(ticks(state("ranger", 3, { sub: true, picks: { prey: ["horde-breaker"] } }))).toEqual([]);
    expect(ticks(state("ranger", 3, { picks: { prey: ["colossus-slayer"] } }))).toEqual([]);
    expect(ticks(state("ranger", 2, { sub: true, picks: { prey: ["colossus-slayer"] } }))).toEqual([]);
    // A Devotion Paladin while their weapon is imbued.
    expect(ticks(state("paladin", 3, { sub: true }))).toEqual([]);
    expect(ticks(state("paladin", 3, { sub: true }), ["sacred-weapon"])).toEqual(["sacred-weapon"]);
    expect(ticks(state("paladin", 3), ["sacred-weapon"])).toEqual([]);
    for (const id of ["rage-damage", "frenzy", "sneak-attack", "cunning-strike", "colossus-slayer", "sacred-weapon"]) expect(STRIKE_IDS).toContain(id);
  });

  it("adds Rage Damage and a Berserker's Frenzy as the Barbarian's table and the book give them", () => {
    expect(words("classes/barbarian/barbarian-class-features/level-1-rage")).toContain("When you make an attack using Strength - with either a weapon or an Unarmed Strike - and deal damage to the target, you gain a bonus to the damage".replace(/ - /g, "\u2014"));
    expect(words("classes/barbarian/barbarian-subclass-path-of-the-berserker/level-3-frenzy")).toContain("roll a number of d6s equal to your Rage Damage bonus");
    for (const level of [3, 8, 9, 15, 16, 20]) {
      const s = state("barbarian", level, { sub: true });
      expect(hit(s, ["rage"], ["rage-damage"])).toEqual({ toHit: 0, damage: [{ count: 0, sides: 0, plus: rageDamage(level), kind: "Slashing" }], hitWhy: [], damageWhy: [`Rage Damage: ${rageDamage(level)} more.`] });
      expect(hit(s, ["rage"], ["frenzy"]).damage).toEqual([{ count: rageDamage(level), sides: 6, plus: 0, kind: "Slashing" }]);
    }
    expect([1, 9, 16].map(rageDamage)).toEqual([2, 3, 4]);
    // Not raging, a tick that was sent gives nothing.
    expect(hit(state("barbarian", 5, { sub: true }), [], ["rage-damage", "frenzy"])).toEqual({ toHit: 0, damage: [], hitWhy: [], damageWhy: [] });
  });

  it("adds a Rogue's Sneak Attack dice by level, one fewer with a Cunning Strike", () => {
    const sneak = words("classes/rogue/rogue-class-features/level-1-sneak-attack");
    expect(sneak).toContain("Once per turn, you can deal an extra 1d6 damage to one creature you hit with an attack roll if you have Advantage on the roll and the attack uses a Finesse or a Ranged weapon.");
    expect(words("classes/rogue/rogue-class-features/level-5-cunning-strike")).toContain("you can add one of the following Cunning Strike effects. Each effect has a die cost");
    expect([1, 2, 3, 5, 11, 19].map(sneakDice)).toEqual([1, 1, 2, 3, 6, 10]);
    expect(hit(state("rogue", 1), [], ["sneak-attack"], { kind: "" })).toEqual({ toHit: 0, damage: [{ count: 1, sides: 6, plus: 0, kind: "" }], hitWhy: [], damageWhy: ["Sneak Attack: 1d6 more."] });
    expect(hit(state("rogue", 5), [], ["sneak-attack"]).damage).toEqual([{ count: 3, sides: 6, plus: 0, kind: "Slashing" }]);
    const cunning = hit(state("rogue", 5), [], ["sneak-attack", "cunning-strike"]);
    expect(cunning.damage).toEqual([{ count: 2, sides: 6, plus: 0, kind: "Slashing" }]);
    expect(cunning.damageWhy).toEqual(["Sneak Attack: 2d6 more, one die given up for a Cunning Strike."]);
    // A Cunning Strike without a Sneak Attack is nothing, and so is one before level 5.
    expect(hit(state("rogue", 5), [], ["cunning-strike"]).damage).toEqual([]);
    expect(hit(state("rogue", 4), [], ["sneak-attack", "cunning-strike"]).damage).toEqual([{ count: 2, sides: 6, plus: 0, kind: "Slashing" }]);
    // Nobody else is given it for the asking.
    expect(hit(state("fighter", 20), [], ["sneak-attack"]).damage).toEqual([]);
  });

  it("adds a Hunter's Colossus Slayer only against someone already hurt, and a Devotion Paladin's Charisma to the roll", () => {
    const hunter = state("ranger", 3, { sub: true, picks: { prey: ["colossus-slayer"] } });
    expect(hit(hunter, [], ["colossus-slayer"], { targetHurt: true })).toMatchObject({ damage: [{ count: 1, sides: 8, plus: 0, kind: "Slashing" }], damageWhy: ["Colossus Slayer: 1d8 more."] });
    expect(hit(hunter, [], ["colossus-slayer"], { targetHurt: false })).toMatchObject({ damage: [], damageWhy: ["Colossus Slayer adds nothing: the target was missing none of its Hit Points."] });
    expect(words("classes/paladin/paladin-subclass-oath-of-devotion/level-3-sacred-weapon")).toContain("you add your Charisma modifier to attack rolls you make with that weapon (minimum bonus of +1)");
    const paladin = state("paladin", 3, { sub: true });
    expect(hit(paladin, ["sacred-weapon"], ["sacred-weapon"])).toEqual({ toHit: 3, damage: [], hitWhy: ["Sacred Weapon: +3."], damageWhy: [] });
    expect(hit({ ...paladin, scores: { ...SCORES, cha: 8 } }, ["sacred-weapon"], ["sacred-weapon"]).toHit).toBe(1);
    expect(hit(paladin, [], ["sacred-weapon"]).toHit).toBe(0);
  });
});

const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

describe("a class's extras in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = falls(15);
    bookDice.die = () => 4;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const sword: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  const choices = (more: Record<string, unknown> = {}) => ({ method: "own", scores: SCORES, ...more });
  /** Sam is of a class and a level, with 30 Hit Points and a sword. Sarah has 40 behind an Armor Class of 13. */
  const ready = async (cls: string, level: number, more: Record<string, unknown> = {}, chosen: Record<string, unknown> | null = null, other = 40): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), {
      scores: SCORES,
      proficiency: level >= 5 ? 3 : 2,
      vitals: vitals(30, { hitDice: { count: level, die: 10 } }),
      attacks: [sword],
      character: { cls: `class:${cls}`, level, background: null, species: null, choices: chosen },
      ...more,
    });
    setSheet(t.world, sarah(), { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, vitals: vitals(other), attacks: [sword] });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}) => useFeature(t.world, storyId, { personId: sam(), action, ...more }, { writing: false }).use!;
  const strike = (storyId: number, more: Record<string, unknown> = {}) => attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Longsword", ...more }, { writing: false }).attack!;
  const cast = (storyId: number, body: Record<string, unknown>): DiceRoll => castSpell(t.world, storyId, { personId: sam(), ...body }, { writing: false });
  const hurt = (storyId: number, who: number, amount: number, kind = ""): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount, kind }, { writing: false });
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const uses = (storyId: number): UsesView => usesView(t.world, storyId).find((u) => u.personId === sam())!;
  const spells = (storyId: number): CastingView => castingView(t.world, storyId).find((c) => c.personId === sam())!;
  const total = (roll: { damage: { total: number }[] }): number => roll.damage.reduce((sum, d) => sum + d.total, 0);

  it("a Rogue's Sneak Attack rolls its dice with the weapon's, and says so only on a hit", async () => {
    // A Rapier is a Finesse weapon; their Longsword is not, and gets no Sneak Attack.
    const storyId = await ready("rogue", 5, { attacks: [sword, { ...sword, name: "Rapier" }] }, null, 120);
    expect(total(attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Longsword", extras: ["sneak-attack"] }, { writing: false }).attack!)).toBe(7);
    const strike = (id: number, more: Record<string, unknown> = {}) => attackWith(t.world, id, { personId: sam(), targetId: sarah(), attack: "Rapier", ...more }, { writing: false }).attack!;
    const plain = strike(storyId);
    // 1d8 (a 4) + 3.
    expect(plain.hit).toBe(true);
    expect(total(plain)).toBe(7);
    expect(plain.because.join(" ")).not.toMatch(/Sneak Attack/);
    const sneak = strike(storyId, { extras: ["sneak-attack"] });
    // Three more d6 at level 5, a 4 each.
    expect(total(sneak)).toBe(7 + 12);
    expect(sneak.because).toContain("Sneak Attack: 3d6 more.");
    expect(hp(storyId, sarah())).toBe(120 - 7 - 7 - 19);
    const cunning = strike(storyId, { extras: ["sneak-attack", "cunning-strike"] });
    expect(total(cunning)).toBe(7 + 8);
    expect(cunning.because).toContain("Sneak Attack: 2d6 more, one die given up for a Cunning Strike.");
    // A tick that is not theirs is left out without a word.
    expect(total(strike(storyId, { extras: ["rage-damage", "frenzy", "sacred-weapon", "nonsense"] }))).toBe(7);
    // A miss says nothing of it and deals nothing.
    bookDice.d20 = falls(2);
    const miss = strike(storyId, { extras: ["sneak-attack"] });
    expect(miss.hit).toBe(false);
    expect(miss.damage).toEqual([]);
    expect(miss.because.join(" ")).not.toMatch(/Sneak Attack/);
    // A Critical Hit rolls the Sneak Attack dice twice, as it does the weapon's.
    bookDice.d20 = falls(20);
    expect(total(strike(storyId, { extras: ["sneak-attack"] }))).toBe(2 * 4 + 3 + 6 * 4);
  });

  it("a Barbarian's Rage adds its damage, halves what weapons deal to them, and gives Advantage on Strength", async () => {
    const rage = words("classes/barbarian/barbarian-class-features/level-1-rage");
    expect(rage).toContain("You have Resistance to Bludgeoning, Piercing, and Slashing damage.");
    expect(rage).toContain("You have Advantage on Strength checks and Strength saving throws.");
    const storyId = await ready("barbarian", 1);
    // Not raging: nothing of it.
    expect(total(strike(storyId, { extras: ["rage-damage"] }))).toBe(7);
    hurt(storyId, sam(), 10, "Slashing");
    expect(hp(storyId, sam())).toBe(20);
    const check = (ability: string, kind = "check") => rollCheckNow(t.world, storyId, { personId: sam(), ability, kind, dc: 10 }, { writing: false }).check!;
    expect(check("str").mode).toBe("normal");

    use(storyId, "rage");
    expect(uses(storyId).on.map((o) => o.id)).toEqual(["rage"]);
    const raging = strike(storyId, { extras: ["rage-damage"] });
    expect(total(raging)).toBe(7 + 2);
    expect(raging.because).toContain("Rage Damage: 2 more.");
    // Half of 10 Slashing, and all of 10 Fire.
    hurt(storyId, sam(), 10, "Slashing");
    expect(hp(storyId, sam())).toBe(15);
    hurt(storyId, sam(), 10, "Fire");
    expect(hp(storyId, sam())).toBe(5);
    // Someone else's sword too.
    attackWith(t.world, storyId, { personId: sarah(), targetId: sam(), attack: "Longsword" }, { writing: false });
    expect(hp(storyId, sam())).toBe(5 - 3);
    const strength = check("str");
    expect(strength.mode).toBe("advantage");
    expect(strength.because).toContain("Rage: Advantage.");
    expect(check("str", "save").mode).toBe("advantage");
    expect(check("dex").mode).toBe("normal");

    use(storyId, "rage-end");
    expect(total(strike(storyId, { extras: ["rage-damage"] }))).toBe(7);
    expect(check("str").mode).toBe("normal");
    hurt(storyId, sarah(), 1);
  });

  it("a Paladin's Divine Smite is cast once without a spell slot, and comes back with a Long Rest", async () => {
    const storyId = await ready("paladin", 2, { casting: { ability: "cha", level: 2, slots: [2], spells: [{ name: "Divine Smite", free: 1 }, { name: "Bless" }] } });
    const view = () => spells(storyId).spells.find((s) => s.name === "Divine Smite")!;
    expect(view().free).toBe(1);
    const free = cast(storyId, { spell: "Divine Smite", free: true, plain: true }).cast!;
    expect(free).toMatchObject({ spell: "Divine Smite", how: "day", slot: 1 });
    // No slot was spent.
    expect(spells(storyId).slots[0]).toMatchObject({ left: 2 });
    expect(view().free).toBe(0);
    expect(() => cast(storyId, { spell: "Divine Smite", free: true, plain: true })).toThrow(
      "Sam Calloway has cast Divine Smite without a spell slot once already. That comes back with a Long Rest; a spell slot still casts it.",
    );
    // A spell slot still casts it.
    expect(cast(storyId, { spell: "Divine Smite", plain: true }).cast).toMatchObject({ how: "slot", slot: 1 });
    expect(spells(storyId).slots[0]).toMatchObject({ left: 1 });
    // A spell that has no such casting says so.
    expect(() => cast(storyId, { spell: "Bless", free: true })).toThrow("Sam Calloway has no way to cast Bless without a spell slot.");
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, { writing: false });
    expect(view().free).toBe(0);
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    expect(view().free).toBe(1);
    expect(cast(storyId, { spell: "Divine Smite", free: true, plain: true }).cast).toMatchObject({ how: "day" });
  });

  it("a Sorcerer's Innate Sorcery raises their spell save DC by 1 and gives Advantage on their spell attacks", async () => {
    const innate = words("classes/sorcerer/sorcerer-class-features/level-1-innate-sorcery");
    expect(innate).toContain("The spell save DC of your Sorcerer spells increases by 1.");
    expect(innate).toContain("You have Advantage on the attack rolls of Sorcerer spells you cast.");
    const storyId = await ready("sorcerer", 1, { casting: { ability: "cha", level: 1, slots: [2], spells: [{ name: "Fire Bolt" }, { name: "Burning Hands" }] } });
    // 8 + Proficiency Bonus 2 + Charisma 3.
    expect(spells(storyId).dc).toBe(13);
    const before = cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!;
    expect(before.results[0]!.attack).toMatchObject({ mode: "normal" });
    expect(before.dc).toBe(13);

    use(storyId, "innate-sorcery");
    expect(spells(storyId).dc).toBe(14);
    const bolt = cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!;
    expect(bolt.results[0]!.attack).toMatchObject({ mode: "advantage" });
    expect(bolt.results[0]!.attack!.because[0]).toBe("Innate Sorcery: Advantage.");
    expect(bolt.results[0]!.attack!.dice).toHaveLength(2);
    const hands = cast(storyId, { spell: "Burning Hands", targets: [sarah()] }).cast!;
    expect(hands.dc).toBe(14);
    expect(hands.results[0]!.save!.dc).toBe(14);

    use(storyId, "innate-sorcery-end");
    expect(spells(storyId).dc).toBe(13);
    expect(cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!.results[0]!.attack).toMatchObject({ mode: "normal" });
  });

  it("a Life Cleric's healing with a spell slot restores 2 more and the slot's level", async () => {
    expect(words("classes/cleric/cleric-subclass-life-domain/level-3-disciple-of-life")).toContain("The additional Hit Points equal 2 plus the spell slot's level.");
    const casting = { ability: "wis", level: 3, slots: [4, 2], spells: [{ name: "Cure Wounds" }, { name: "Healing Word", per: 1 }] };
    const storyId = await ready("cleric", 3, { casting }, choices({ subclass: true }));
    hurt(storyId, sarah(), 35);
    expect(hp(storyId, sarah())).toBe(5);
    // 2d8 (a 4 each) + Wisdom 1, and Disciple of Life: 2 + 1.
    const first = cast(storyId, { spell: "Cure Wounds", targets: [sarah()] }).cast!;
    expect(first.results[0]!.more).toBe("Disciple of Life: 3 more Hit Points.");
    expect(hp(storyId, sarah())).toBe(5 + 9 + 3);
    // With a level 2 slot: 4d8 + 1, and 2 + 2.
    cast(storyId, { spell: "Cure Wounds", slot: 2, targets: [sarah()] });
    expect(hp(storyId, sarah())).toBe(17 + 17 + 4);
    // Cast without a spell slot, it adds nothing: the book says "with a spell slot".
    hurt(storyId, sarah(), 30);
    const noSlot = cast(storyId, { spell: "Healing Word", targets: [sarah()] }).cast!;
    expect(noSlot.how).toBe("day");
    expect(noSlot.results[0]!.more).toBeUndefined();
  });

  it("a Cleric without the Life Domain, and one below level 3, heal the plain amount", async () => {
    const casting = { ability: "wis", level: 3, slots: [4, 2], spells: [{ name: "Cure Wounds" }] };
    const storyId = await ready("cleric", 3, { casting }, choices({ subclass: false }));
    hurt(storyId, sarah(), 35);
    expect(cast(storyId, { spell: "Cure Wounds", targets: [sarah()] }).cast!.results[0]!.more).toBeUndefined();
    expect(hp(storyId, sarah())).toBe(5 + 9);
    setSheet(t.world, sam(), { scores: SCORES, proficiency: 2, vitals: vitals(30), casting, character: { cls: "class:cleric", level: 2, background: null, species: null, choices: choices({ subclass: true }) } });
    cast(storyId, { spell: "Cure Wounds", targets: [sarah()] });
    expect(hp(storyId, sarah())).toBe(14 + 9);
  });

  it("an Evoker's cantrip still deals half when it misses or is saved against", async () => {
    expect(words("classes/wizard/wizard-subclass-evoker/level-3-potent-cantrip")).toContain(
      "When you cast a cantrip at a creature and you miss with the attack roll or the target succeeds on a saving throw against the cantrip, the target takes half the cantrip's damage (if any)",
    );
    const casting = { ability: "int", level: 3, slots: [4, 2], spells: [{ name: "Fire Bolt" }, { name: "Poison Spray" }, { name: "Sacred Flame" }, { name: "Chromatic Orb" }] };
    const storyId = await ready("wizard", 3, { casting }, choices({ subclass: true }));
    bookDice.d20 = falls(2);
    const missed = cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!.results[0]!;
    expect(missed.attack!.hit).toBe(false);
    // 1d10 (a 4), halved.
    expect(total(missed)).toBe(2);
    expect(missed.attack!.because.at(-1)).toBe("Potent Cantrip: half the damage on a miss: 1d10 Fire: 4 = 4, halved.");
    expect(hp(storyId, sarah())).toBe(38);
    // A spell that is not a cantrip gets nothing from it.
    const orb = cast(storyId, { spell: "Chromatic Orb", targets: [sarah()] }).cast!.results[0]!;
    expect(orb.attack!.hit).toBe(false);
    expect(orb.damage).toEqual([]);
    // A saving throw passed: half where the cantrip alone gives none.
    bookDice.d20 = falls(19);
    const saved = cast(storyId, { spell: "Sacred Flame", targets: [sarah()] }).cast!.results[0]!;
    expect(saved.save!.success).toBe(true);
    expect(saved.save!.because).toContain("Potent Cantrip: half the damage on a success.");
    expect(total(saved)).toBe(2);
    // Without the subclass, a miss is a miss.
    setSheet(t.world, sam(), { scores: SCORES, proficiency: 2, vitals: vitals(30), casting, character: { cls: "class:wizard", level: 3, background: null, species: null, choices: choices({ subclass: false }) } });
    bookDice.d20 = falls(2);
    expect(cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!.results[0]!.damage).toEqual([]);
  });

  it("a Cleric who is a Thaumaturge adds their Wisdom to Arcana and Religion, and to nothing else", async () => {
    const storyId = await ready("cleric", 1, { features: ["thaumaturge"] });
    const check = (skill: string, ability = "int") => rollCheckNow(t.world, storyId, { personId: sam(), ability, skill, kind: "check", dc: 10 }, { writing: false });
    // Intelligence 10 is +0, and Wisdom 12 is +1.
    expect(check("religion").total).toBe(15 + 1);
    expect(check("religion").check!.because.join(" ")).toMatch(/Thaumaturge/);
    expect(check("arcana").total).toBe(15 + 1);
    expect(check("history").total).toBe(15);
    expect(check("nature").total).toBe(15);
    // A Magician's is Arcana and Nature.
    setSheet(t.world, sam(), { scores: SCORES, proficiency: 2, vitals: vitals(30), features: ["magician"], character: { cls: "class:druid", level: 1, background: null, species: null, choices: null } });
    expect(check("nature").total).toBe(15 + 1);
    expect(check("arcana").total).toBe(15 + 1);
    expect(check("religion").total).toBe(15);
  });
});
