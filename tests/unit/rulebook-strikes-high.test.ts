// Levels 6 to 20: what a class adds to an attack at those levels (the
// ticks of src/shared/rulebook-strikes.ts), what changes how an attack is
// rolled (a Brutal Strike, Precise Hunter, a Rogue who is Elusive), and
// what a story then shows. Each is held against the rule book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { PLAIN_ATTACK, planAttack, type Attack } from "../../src/shared/rulebook-attack.ts";
import { sneakDice, type ClassState } from "../../src/shared/rulebook-classes.ts";
import { STRIKE_IDS, strikeOf, strikeTicks } from "../../src/shared/rulebook-strikes.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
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
const proficiency = (level: number): number => 2 + Math.floor((level - 1) / 4);
const state = (cls: string, level: number, more: Partial<ClassState> = {}): ClassState => ({ cls: `class:${cls}`, level, sub: false, scores: SCORES, proficiency: proficiency(level), metamagic: [], ...more }) as ClassState;
const MARK = "Hunter\u2019s Mark";
type Scene = { how?: "melee" | "ranged"; attack?: string; holding?: string; kind?: "Slashing" | "Bludgeoning" | ""; targetHurt?: boolean };
const ticks = (s: ClassState | null, on: string[] = [], scene: Scene = {}) => strikeTicks(s, on, scene.how ?? "melee", scene).map((t) => t.id);
const hit = (s: ClassState | null, on: string[], ticked: string[], scene: Scene = {}) => strikeOf(s, on, ticked, { how: "melee", kind: "Slashing", targetHurt: false, ...scene });
const part = (count: number, sides: number, kind: string) => ({ count, sides, plus: 0, kind });

describe("what a class adds to an attack at levels 6 to 20", () => {
  it("offers each tick from the level the book gives it, to the one who has it", () => {
    // A Barbarian's Brutal Strike from level 9, raging or not: it goes with a Reckless Attack.
    expect(ticks(state("barbarian", 8))).toEqual(["reckless-attack"]);
    // Its effects are ticks of their own from the same level (tests/unit/rulebook-brutal.test.ts).
    const effects = ["brutal-forceful", "brutal-follow", "brutal-hamstring"];
    expect(ticks(state("barbarian", 9))).toEqual(["reckless-attack", "brutal-strike", ...effects]);
    expect(ticks(state("barbarian", 9, { sub: true }), ["rage"])).toEqual(["reckless-attack", "rage-damage", "frenzy", "brutal-strike", ...effects]);
    // A Rogue's Cunning Strike effects, in the order they are paid for.
    expect(ticks(state("rogue", 10))).toEqual(["sneak-attack", "cunning-strike"]);
    expect(ticks(state("rogue", 11))).toEqual(["sneak-attack", "cunning-strike", "cunning-strike-2"]);
    expect(ticks(state("rogue", 9, { sub: true }))).toEqual(["sneak-attack", "cunning-strike", "cunning-stealth"]);
    expect(ticks(state("rogue", 8, { sub: true }))).toEqual(["sneak-attack", "cunning-strike"]);
    expect(ticks(state("rogue", 13))).toEqual(["sneak-attack", "cunning-strike", "cunning-strike-2"]);
    expect(ticks(state("rogue", 14))).toEqual(["sneak-attack", "cunning-strike", "cunning-strike-2", "cunning-daze", "cunning-knock-out", "cunning-obscure"]);
    expect(ticks(state("rogue", 14, { sub: true }))).toContain("cunning-stealth");
    // A Ranger only while they concentrate on Hunter's Mark, however its apostrophe is written.
    expect(ticks(state("ranger", 1))).toEqual([]);
    expect(ticks(state("ranger", 1), [], { holding: MARK })).toEqual(["hunters-mark"]);
    expect(ticks(state("ranger", 1), [], { holding: "hunter's mark" })).toEqual(["hunters-mark"]);
    expect(ticks(state("ranger", 20), [], { holding: "Bless" })).toEqual([]);
    expect(ticks(state("fighter", 20), [], { holding: MARK })).toEqual([]);
    // A Paladin's Radiant Strikes from level 11, hand to hand, and ticked as the panel opens.
    expect(ticks(state("paladin", 10))).toEqual([]);
    expect(strikeTicks(state("paladin", 11), [], "melee")).toMatchObject([{ id: "radiant-strikes", start: true }]);
    expect(ticks(state("paladin", 11), [], { how: "ranged" })).toEqual([]);
    // A Cleric or a Druid who chose the strike, from level 7, with the damage types to choose among.
    const cleric = (level: number, option: string): ClassState => state("cleric", level, { picks: { "blessed-strikes": [option] } });
    expect(ticks(cleric(6, "divine-strike"))).toEqual([]);
    expect(strikeTicks(cleric(7, "divine-strike"), [], "melee")).toMatchObject([{ id: "divine-strike", start: false, kinds: ["Radiant", "Necrotic"] }]);
    expect(ticks(cleric(7, "potent-spellcasting"))).toEqual([]);
    expect(ticks(state("cleric", 7))).toEqual([]);
    const druid = (level: number, option: string): ClassState => state("druid", level, { picks: { "elemental-fury": [option] } });
    expect(ticks(druid(6, "primal-strike"))).toEqual([]);
    expect(strikeTicks(druid(7, "primal-strike"), [], "ranged")).toMatchObject([{ id: "primal-strike", kinds: ["Cold", "Fire", "Lightning", "Thunder"] }]);
    expect(ticks(druid(7, "potent-spellcasting"))).toEqual([]);
    // A Monk's Empowered Strikes from level 6, for their Unarmed Strike alone.
    expect(ticks(state("monk", 5), [], { attack: "Unarmed Strike" })).toEqual([]);
    expect(ticks(state("monk", 6), [], { attack: "Unarmed Strike" })).toEqual(["empowered-strikes"]);
    expect(ticks(state("monk", 6), [], { attack: "Shortsword" })).toEqual([]);
    for (const id of ["brutal-strike", "cunning-strike-2", "cunning-stealth", "cunning-daze", "cunning-knock-out", "cunning-obscure", "hunters-mark", "radiant-strikes", "divine-strike", "primal-strike", "empowered-strikes"]) {
      expect(STRIKE_IDS).toContain(id);
    }
  });

  it("a Brutal Strike adds 1d10, 2d10 from level 17, and gives the Advantage up", () => {
    const brutal = words("classes/barbarian/barbarian-class-features/level-9-brutal-strike");
    expect(brutal).toContain("you can forgo any Advantage on one Strength-based attack roll of your choice on your turn. The chosen attack roll mustn't have Disadvantage.");
    expect(brutal).toContain("the target takes an extra 1d10 damage of the same type dealt by the weapon or Unarmed Strike");
    expect(words("classes/barbarian/barbarian-class-features/level-17-improved-brutal-strike")).toContain("The extra damage of your Brutal Strike increases to 2d10. In addition, you can use two different Brutal Strike effects");
    expect(hit(state("barbarian", 9), [], ["brutal-strike"])).toEqual({ toHit: 0, damage: [part(1, 10, "Slashing")], hitWhy: [], damageWhy: ["Brutal Strike: 1d10 more, and none of its effects: none was ticked."], forgo: true });
    expect(hit(state("barbarian", 16), [], ["brutal-strike"]).damage).toEqual([part(1, 10, "Slashing")]);
    const improved = hit(state("barbarian", 17), [], ["brutal-strike"]);
    expect(improved.damage).toEqual([part(2, 10, "Slashing")]);
    expect(improved.damageWhy).toEqual(["Brutal Strike: 2d10 more, and none of its effects: none was ticked."]);
    expect(hit(state("barbarian", 8), [], ["brutal-strike"]).forgo).toBeUndefined();
  });

  it("a Rogue pays for each Cunning Strike effect in Sneak Attack dice, two effects at most from level 11", () => {
    expect(words("classes/rogue/rogue-class-features/level-11-improved-cunning-strike")).toContain("You can use up to two Cunning Strike effects when you deal Sneak Attack damage, paying the die cost for each effect.");
    expect(words("classes/rogue/rogue-subclass-thief/level-9-supreme-sneak")).toContain("Stealth Attack (Cost: 1d6).");
    const devious = words("classes/rogue/rogue-class-features/level-14-devious-strikes");
    for (const cost of ["Daze (Cost: 2d6).", "Knock Out (Cost: 6d6).", "Obscure (Cost: 3d6)."]) expect(devious).toContain(cost);
    expect([11, 14, 19].map(sneakDice)).toEqual([6, 7, 10]);
    // Level 11: two effects, a die each.
    const two = hit(state("rogue", 11), [], ["sneak-attack", "cunning-strike", "cunning-strike-2"]);
    expect(two.damage).toEqual([part(4, 6, "Slashing")]);
    expect(two.damageWhy).toEqual(["Sneak Attack: 4d6 more, 2d6 given up for Cunning Strike and A second Cunning Strike."]);
    // Before level 11 a second is not theirs to tick.
    expect(hit(state("rogue", 10), [], ["sneak-attack", "cunning-strike", "cunning-strike-2"]).damage).toEqual([part(4, 6, "Slashing")]);
    // A Thief's Stealth Attack costs a die, and before level 11 it is the one effect.
    const thief = hit(state("rogue", 9, { sub: true }), [], ["sneak-attack", "cunning-strike", "cunning-stealth"]);
    expect(thief.damage).toEqual([part(4, 6, "Slashing")]);
    expect(thief.damageWhy).toEqual(["Sneak Attack: 4d6 more, one die given up for a Cunning Strike.", "Stealth Attack was left out: one Cunning Strike effect goes with a Sneak Attack."]);
    // Level 14, 7d6: Daze takes two, and Knock Out's six are then more than is left.
    const short = hit(state("rogue", 14), [], ["sneak-attack", "cunning-daze", "cunning-knock-out"]);
    expect(short.damage).toEqual([part(5, 6, "Slashing")]);
    expect(short.damageWhy).toEqual(["Sneak Attack: 5d6 more, 2d6 given up for Daze.", "Knock Out was left out: it costs 6d6, and 5d6 of the Sneak Attack are left."]);
    // A third effect is left out.
    const three = hit(state("rogue", 14), [], ["sneak-attack", "cunning-strike", "cunning-strike-2", "cunning-obscure"]);
    expect(three.damage).toEqual([part(5, 6, "Slashing")]);
    expect(three.damageWhy[1]).toBe("Obscure was left out: two Cunning Strike effects go with a Sneak Attack.");
    // Level 19, 10d6: Knock Out and Obscure leave one die.
    const last = hit(state("rogue", 19), [], ["sneak-attack", "cunning-knock-out", "cunning-obscure"]);
    expect(last.damage).toEqual([part(1, 6, "Slashing")]);
    expect(last.damageWhy).toEqual(["Sneak Attack: 1d6 more, 9d6 given up for Knock Out and Obscure."]);
    // Every die given up: no dice are rolled, and it says so.
    const none = hit(state("rogue", 14), [], ["sneak-attack", "cunning-strike", "cunning-knock-out"]);
    expect(none.damage).toEqual([]);
    expect(none.damageWhy).toEqual(["Sneak Attack: all 7d6 given up for Cunning Strike and Knock Out."]);
    // No effect without the Sneak Attack it is paid from.
    expect(hit(state("rogue", 14), [], ["cunning-daze"])).toEqual({ toHit: 0, damage: [], hitWhy: [], damageWhy: [] });
  });

  it("Hunter's Mark adds its Force damage, a d10 at level 20, and Advantage from level 17", () => {
    expect(words("spells/spell-descriptions/hunters-mark")).toContain("you deal an extra 1d6 Force damage to the target whenever you hit it with an attack roll");
    expect(words("classes/ranger/ranger-class-features/level-17-precise-hunter")).toContain("You have Advantage on attack rolls against the creature currently marked by your Hunter's Mark.");
    expect(words("classes/ranger/ranger-class-features/level-20-foe-slayer")).toContain("The damage die of your Hunter's Mark is a d10 rather than a d6.");
    expect(hit(state("ranger", 5), [], ["hunters-mark"], { holding: MARK })).toEqual({ toHit: 0, damage: [part(1, 6, "Force")], hitWhy: [], damageWhy: ["Hunter's Mark: 1d6 Force damage more."] });
    expect(hit(state("ranger", 16), [], ["hunters-mark"], { holding: MARK }).advantage).toBeUndefined();
    expect(hit(state("ranger", 17), [], ["hunters-mark"], { holding: MARK }).advantage).toBe("Precise Hunter: Advantage against the creature they marked.");
    expect(hit(state("ranger", 20), [], ["hunters-mark"], { holding: MARK }).damage).toEqual([part(1, 10, "Force")]);
    // Not concentrating on it, the tick gives nothing.
    expect(hit(state("ranger", 20), [], ["hunters-mark"])).toEqual({ toHit: 0, damage: [], hitWhy: [], damageWhy: [] });
  });

  it("Radiant Strikes, Divine Strike and Primal Strike add d8s of the type the book names", () => {
    expect(words("classes/paladin/paladin-class-features/level-11-radiant-strikes")).toContain("When you hit a target with an attack roll using a Melee weapon or an Unarmed Strike, the target takes an extra 1d8 Radiant damage.");
    expect(hit(state("paladin", 11), [], ["radiant-strikes"])).toEqual({ toHit: 0, damage: [part(1, 8, "Radiant")], hitWhy: [], damageWhy: ["Radiant Strikes: 1d8 Radiant damage more."] });
    expect(hit(state("paladin", 11), [], ["radiant-strikes"], { how: "ranged" }).damage).toEqual([]);

    expect(words("classes/cleric/cleric-class-features/level-7-blessed-strikes")).toContain("you can cause the target to take an extra 1d8 Necrotic or Radiant damage (your choice)");
    expect(words("classes/cleric/cleric-class-features/level-14-improved-blessed-strikes")).toContain("The extra damage of your Divine Strike increases to 2d8.");
    const cleric = (level: number): ClassState => state("cleric", level, { picks: { "blessed-strikes": ["divine-strike"] } });
    // The first of its types unless another of them is named.
    expect(hit(cleric(7), [], ["divine-strike"]).damage).toEqual([part(1, 8, "Radiant")]);
    expect(hit(cleric(7), [], ["divine-strike:Necrotic"])).toEqual({ toHit: 0, damage: [part(1, 8, "Necrotic")], hitWhy: [], damageWhy: ["Divine Strike: 1d8 Necrotic damage more."] });
    expect(hit(cleric(7), [], ["divine-strike:Fire"]).damage).toEqual([part(1, 8, "Radiant")]);
    expect(hit(cleric(13), [], ["divine-strike"]).damage).toEqual([part(1, 8, "Radiant")]);
    expect(hit(cleric(14), [], ["divine-strike:Necrotic"]).damage).toEqual([part(2, 8, "Necrotic")]);

    expect(words("classes/druid/druid-class-features/level-7-elemental-fury")).toContain("you can cause the target to take an extra 1d8 Cold, Fire, Lightning, or Thunder damage (choose when you hit)");
    expect(words("classes/druid/druid-class-features/level-15-improved-elemental-fury")).toContain("The extra damage of your Primal Strike increases to 2d8.");
    const druid = (level: number): ClassState => state("druid", level, { picks: { "elemental-fury": ["primal-strike"] } });
    expect(hit(druid(7), [], ["primal-strike"]).damage).toEqual([part(1, 8, "Cold")]);
    expect(hit(druid(14), [], ["primal-strike:Thunder"]).damage).toEqual([part(1, 8, "Thunder")]);
    expect(hit(druid(15), [], ["primal-strike:Lightning"])).toEqual({ toHit: 0, damage: [part(2, 8, "Lightning")], hitWhy: [], damageWhy: ["Primal Strike: 2d8 Lightning damage more."] });
    expect(hit(druid(15), [], ["primal-strike:Radiant"]).damage).toEqual([part(2, 8, "Cold")]);
  });

  it("a Monk's Empowered Strikes make their Unarmed Strike deal Force damage", () => {
    expect(words("classes/monk/monk-class-features/level-6-empowered-strikes")).toContain("Whenever you deal damage with your Unarmed Strike, it can deal your choice of Force damage or its normal damage type.");
    expect(hit(state("monk", 6), [], ["empowered-strikes"], { attack: "Unarmed Strike", kind: "Bludgeoning" })).toEqual({ toHit: 0, damage: [], hitWhy: [], damageWhy: ["Empowered Strikes: Force damage."], kind: "Force" });
    expect(hit(state("monk", 6), [], ["empowered-strikes"], { attack: "Shortsword" }).kind).toBeUndefined();
    expect(hit(state("monk", 5), [], ["empowered-strikes"], { attack: "Unarmed Strike" }).kind).toBeUndefined();
  });
});

describe("how an attack is rolled at levels 6 to 20", () => {
  const sword: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  const plan = (input: Partial<typeof PLAIN_ATTACK>, extras: Parameters<typeof planAttack>[5], theirs: string[] = []) => planAttack(sword, [], theirs, 13, { ...PLAIN_ATTACK, ...input }, extras);

  it("gives Advantage for a reason a class names, and says the reason", () => {
    const precise = plan({}, { advantage: "Precise Hunter: Advantage against the creature they marked." });
    expect(precise.mode).toBe("advantage");
    expect(precise.because).toContain("Precise Hunter: Advantage against the creature they marked.");
    // It cancels against Disadvantage like any other.
    expect(plan({ disadvantage: true }, { advantage: "Precise Hunter: Advantage against the creature they marked." }).mode).toBe("normal");
  });

  it("gives no attack Advantage against a Rogue who is Elusive, unless they cannot act", () => {
    expect(words("classes/rogue/rogue-class-features/level-18-elusive")).toContain("No attack roll can have Advantage against you unless you have the Incapacitated condition.");
    const elusive = { targetFeatures: ["elusive"] };
    const asked = plan({ advantage: true }, elusive);
    expect(asked.mode).toBe("normal");
    expect(asked.because).toContain("The target is Elusive: no attack has Advantage against them.");
    // Disadvantage is not cancelled by an Advantage that is not there.
    expect(plan({ advantage: true, disadvantage: true }, elusive).mode).toBe("disadvantage");
    // Prone gives a blow from beside them Advantage; not against this Rogue.
    expect(plan({}, {}, ["Prone"]).mode).toBe("advantage");
    expect(plan({}, elusive, ["Prone"]).mode).toBe("normal");
    // Incapacitated, or anything that carries it, and the Advantage stands.
    expect(plan({ advantage: true }, elusive, ["Incapacitated"]).mode).toBe("advantage");
    expect(plan({}, elusive, ["Stunned"]).mode).toBe("advantage");
    // Nothing changes for an attack that had none.
    expect(plan({}, elusive).because).not.toContain("The target is Elusive: no attack has Advantage against them.");
  });

  it("a Brutal Strike is rolled without the Advantage, and not at all with Disadvantage", () => {
    const given = plan({ advantage: true }, { forgo: true });
    expect(given.mode).toBe("normal");
    expect(given.because).toContain("Brutal Strike: the Advantage is given up.");
    expect(given.cannot).toBe("");
    const plainRoll = plan({}, { forgo: true });
    expect(plainRoll.mode).toBe("normal");
    expect(plainRoll.because).not.toContain("Brutal Strike: the Advantage is given up.");
    expect(plan({ disadvantage: true }, { forgo: true }).cannot).toBe("A Brutal Strike cannot be made with Disadvantage: take that tick off.");
    // With both, they cancel, and the strike goes ahead on one die.
    expect(plan({ advantage: true, disadvantage: true }, { forgo: true })).toMatchObject({ mode: "normal", cannot: "" });
  });
});

const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

describe("levels 6 to 20 in a story: attacks", () => {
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
  const fist: Attack = { name: "Unarmed Strike", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Bludgeoning" }], rider: "" };
  const choices = (more: Record<string, unknown> = {}) => ({ method: "own", scores: SCORES, ...more });
  const PLAIN = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  /** Sam is of a class and a level, with 60 Hit Points, a sword and their fists. Sarah has 120 behind an Armor Class of 13. */
  const ready = async (cls: string, level: number, more: Record<string, unknown> = {}, chosen: Record<string, unknown> | null = null, theirs: Record<string, unknown> = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), {
      scores: SCORES,
      proficiency: proficiency(level),
      vitals: vitals(60, { hitDice: { count: level, die: 10 } }),
      attacks: [sword, fist],
      character: { cls: `class:${cls}`, level, background: null, species: null, choices: chosen },
      ...more,
    });
    setSheet(t.world, sarah(), { scores: PLAIN, proficiency: 2, vitals: vitals(120), attacks: [sword], ...theirs });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const strike = (storyId: number, more: Record<string, unknown> = {}) => attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Longsword", ...more }, { writing: false }).attack!;
  const cast = (storyId: number, body: Record<string, unknown>): DiceRoll => castSpell(t.world, storyId, { personId: sam(), ...body }, { writing: false });
  const hurt = (storyId: number, who: number, amount: number, kind = ""): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount, kind }, { writing: false });
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const kinds = (roll: { damage: { kind: string; total: number }[] }): string[] => roll.damage.map((d) => `${d.total} ${d.kind}`);

  it("a Cleric's Divine Strike deals the type that was chosen", async () => {
    const storyId = await ready("cleric", 7, {}, choices({ picks: { "blessed-strikes": ["divine-strike"] } }));
    // 1d8 (a 4) + 3 Slashing, and 1d8 (a 4) of the type named.
    expect(kinds(strike(storyId, { extras: ["divine-strike:Necrotic"] }))).toEqual(["7 Slashing", "4 Necrotic"]);
    expect(kinds(strike(storyId, { extras: ["divine-strike"] }))).toEqual(["7 Slashing", "4 Radiant"]);
    expect(hp(storyId, sarah())).toBe(120 - 22);
    // A Cleric who chose Potent Spellcasting has no such tick. Blessed Strikes is chosen once, so this is another Cleric, made anew.
    setSheet(t.world, sam(), { remade: true, scores: SCORES, proficiency: 3, vitals: vitals(60), attacks: [sword], character: { cls: "class:cleric", level: 7, background: null, species: null, choices: choices({ picks: { "blessed-strikes": ["potent-spellcasting"] } }) } });
    expect(kinds(strike(storyId, { extras: ["divine-strike:Necrotic"] }))).toEqual(["7 Slashing"]);
  });

  it("a Ranger's Hunter's Mark adds to a hit while they concentrate on it, with Advantage from level 17, and damage does not break it from 13", async () => {
    expect(words("classes/ranger/ranger-class-features/level-13-relentless-hunter")).toContain("Taking damage can't break your Concentration on Hunter's Mark.");
    const casting = { ability: "wis", level: 17, slots: [4, 3, 3, 3, 1], spells: [{ name: MARK }] };
    const storyId = await ready("ranger", 17, { casting });
    // Not cast yet: the tick is not theirs.
    const before = strike(storyId, { extras: ["hunters-mark"] });
    expect(kinds(before)).toEqual(["7 Slashing"]);
    expect(before.mode).toBe("normal");
    cast(storyId, { spell: MARK, targets: [sarah()] });
    const marked = strike(storyId, { extras: ["hunters-mark"] });
    expect(kinds(marked)).toEqual(["7 Slashing", "4 Force"]);
    expect(marked.mode).toBe("advantage");
    expect(marked.because).toContain("Precise Hunter: Advantage against the creature they marked.");
    expect(marked.because).toContain("Hunter's Mark: 1d6 Force damage more.");
    // The app knows whom the mark is on: the tick is not needed, and against anyone else there is nothing of it.
    expect(kinds(strike(storyId))).toEqual(["7 Slashing", "4 Force"]);
    expect(strike(storyId).mode).toBe("advantage");
    const other = strike(storyId, { targetId: personId(t.world, "Walter Brask"), extras: ["hunters-mark"] });
    expect(kinds(other)).toEqual(["7 Slashing"]);
    expect(other.mode).toBe("normal");
    // Hurt, they make no saving throw to keep it.
    expect(hurt(storyId, sam(), 30).held).toBeUndefined();
    expect(kinds(strike(storyId, { extras: ["hunters-mark"] }))).toEqual(["7 Slashing", "4 Force"]);
    // Brought down, they lose it like anyone.
    expect(hurt(storyId, sam(), 40).held).toMatchObject({ spell: MARK, why: "fell", kept: false });
  });

  it("a Ranger below level 13 makes the saving throw to keep Hunter's Mark", async () => {
    const casting = { ability: "wis", level: 12, slots: [4, 3, 3], spells: [{ name: MARK }] };
    const storyId = await ready("ranger", 12, { casting });
    cast(storyId, { spell: MARK, targets: [sarah()] });
    // No Advantage before level 17.
    expect(strike(storyId, { extras: ["hunters-mark"] }).mode).toBe("normal");
    // A 15 on the die and Constitution +2 against DC 15: kept.
    expect(hurt(storyId, sam(), 30).held).toMatchObject({ spell: MARK, why: "damage", dc: 15, kept: true });
    bookDice.d20 = falls(3);
    expect(hurt(storyId, sam(), 4).held).toMatchObject({ why: "damage", dc: 10, kept: false });
    expect(kinds(strike(storyId, { extras: ["hunters-mark"] })).some((k) => k.endsWith("Force"))).toBe(false);
  });

  it("a Monk's Empowered Strikes get past Resistance to their fists", async () => {
    const storyId = await ready("monk", 6, {}, null, { vitals: vitals(120, { resist: ["Bludgeoning"] }) });
    // 1d8 (a 4) + 2 Bludgeoning, halved by the Resistance.
    const plainHit = strike(storyId, { attack: "Unarmed Strike" });
    expect(kinds(plainHit)).toEqual(["6 Bludgeoning"]);
    expect(hp(storyId, sarah())).toBe(117);
    const empowered = strike(storyId, { attack: "Unarmed Strike", extras: ["empowered-strikes"] });
    expect(kinds(empowered)).toEqual(["6 Force"]);
    expect(empowered.because).toContain("Empowered Strikes: Force damage.");
    expect(hp(storyId, sarah())).toBe(111);
    // Their sword is not their fist.
    expect(kinds(strike(storyId, { extras: ["empowered-strikes"] }))).toEqual(["7 Slashing"]);
  });

  it("a Barbarian's Brutal Strike gives up the Advantage for 1d10 more, and is refused with Disadvantage", async () => {
    const storyId = await ready("barbarian", 9);
    // Without a Reckless Attack there is none: the tick is left out, and says why.
    const tame = strike(storyId, { advantage: true, extras: ["brutal-strike"] });
    expect(tame.mode).toBe("advantage");
    expect(tame.because).toContain("Brutal Strike was left out: it follows a Reckless Attack made with Strength.");
    const brutal = strike(storyId, { extras: ["reckless-attack", "brutal-strike"] });
    expect(brutal.mode).toBe("normal");
    expect(brutal.dice).toHaveLength(1);
    expect(brutal.because).toContain("Brutal Strike: the Advantage is given up.");
    // 1d8 (a 4) + 3, and 1d10 (a 4).
    expect(kinds(brutal)).toEqual(["7 Slashing", "4 Slashing"]);
    // playing-the-game/d20-tests: with both, "the roll has neither of them". The Reckless Attack's Advantage and a Disadvantage leave one die, and the Brutal Strike stands.
    const both = strike(storyId, { disadvantage: true, extras: ["reckless-attack", "brutal-strike"] });
    expect(both.mode).toBe("normal");
    expect(both.because).toContain("Advantage and Disadvantage cancel: one die.");
    expect(kinds(both)).toEqual(["7 Slashing", "4 Slashing"]);
    // Without the tick, the Advantage is rolled.
    expect(strike(storyId, { advantage: true }).dice).toHaveLength(2);
  });

  it("no attack has Advantage against a Rogue who is Elusive while they can act", async () => {
    const storyId = await ready("fighter", 5, {}, null, { features: ["elusive"] });
    const asked = strike(storyId, { advantage: true });
    expect(asked.mode).toBe("normal");
    expect(asked.because).toContain("The target is Elusive: no attack has Advantage against them.");
    // Stunned carries Incapacitated: the Advantage is back.
    const card = BOOK_CONDITIONS.find((c) => c.name === "Stunned")!;
    const stunned: ConditionInput = { ...card, cause: "", target: "", how: "", strength: 2, seen: "open" };
    giveCondition(t.world, stunned, { personId: sarah(), origin: "player", since: "" });
    expect(strike(storyId).mode).toBe("advantage");
  });

  it("a Monk's Superior Defense halves everything but Force, and a Fiend Warlock's chosen type is halved", async () => {
    const storyId = await ready("monk", 18);
    const use = (action: string, more: Record<string, unknown> = {}) => useFeature(t.world, storyId, { personId: sam(), action, ...more }, { writing: false }).use!;
    hurt(storyId, sam(), 10, "Fire");
    expect(hp(storyId, sam())).toBe(50);
    use("superior-defense");
    hurt(storyId, sam(), 10, "Fire");
    hurt(storyId, sam(), 10, "Psychic");
    expect(hp(storyId, sam())).toBe(40);
    hurt(storyId, sam(), 10, "Force");
    expect(hp(storyId, sam())).toBe(30);
    use("superior-defense-end");
    hurt(storyId, sam(), 10, "Fire");
    expect(hp(storyId, sam())).toBe(20);

    setSheet(t.world, sam(), { scores: SCORES, proficiency: 4, vitals: vitals(60), attacks: [sword], character: { cls: "class:warlock", level: 10, background: null, species: null, choices: choices({ subclass: true }) } });
    const rest = () => takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, { writing: false });
    expect(() => use("fiendish-resilience", { choice: "Cold" })).toThrow("It is for the end of a Short or a Long Rest, before they do anything else.");
    rest();
    use("fiendish-resilience", { choice: "Cold" });
    hurt(storyId, sam(), 10, "Cold");
    expect(hp(storyId, sam())).toBe(15);
    // Choosing another ends the first.
    rest();
    use("fiendish-resilience", { choice: "Fire" });
    hurt(storyId, sam(), 10, "Cold");
    expect(hp(storyId, sam())).toBe(5);
    hurt(storyId, sam(), 4, "Fire");
    expect(hp(storyId, sam())).toBe(3);
  });
});
