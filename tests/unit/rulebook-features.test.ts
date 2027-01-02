// The always-on features that change a roll. Each one is held against the
// book's own sentence and against the table of the class that gives it, then
// against the rolls it changes: in the rules, and in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BackgroundEntry, ClassEntry, CreatureEntry, RuleBlock, SpeciesEntry } from "../../src/shared/rulebook.ts";
import { PLAIN_ATTACK, planAttack, throwAttack, type Attack } from "../../src/shared/rulebook-attack.ts";
import { sheetFromClass } from "../../src/shared/rulebook-character.ts";
import {
  FEATURES,
  FEATURES_MOST,
  featureOf,
  featureWords,
  featuresFor,
  featuresFromStatBlock,
  hasFeature,
  readFeatures,
  withLuck,
  type Feature,
  type FeatureId,
} from "../../src/shared/rulebook-features.ts";
import { planInitiative, throwInitiative } from "../../src/shared/rulebook-fight.ts";
import { hitPointsAt } from "../../src/shared/rulebook-full.ts";
import { incapacitated, planCheck, plainSheet, throwCheck, type Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, rollCheck, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string => JSON.stringify(blocksOf(id)).replace(/\u2019/g, "'").replace(/\u2013/g, "-");
const creatures = book.ofKind("creature") as CreatureEntry[];
const classes = book.ofKind("class") as ClassEntry[];
const species = book.ofKind("species") as SpeciesEntry[];
const backgrounds = book.ofKind("background") as BackgroundEntry[];
const cls = (name: string): ClassEntry => classes.find((c) => c.name === name) ?? fail(`no class ${name}`);
const kin = (name: string): SpeciesEntry => species.find((s) => s.name === name) ?? fail(`no species ${name}`);
const all: readonly Feature[] = FEATURES;
const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};
const withFeatures = (features: FeatureId[], more: Partial<Sheet> = {}): Sheet => ({ ...plainSheet(), ...more, features });
const ask = (more: Record<string, unknown> = {}) => ({
  kind: "check" as const,
  ability: "dex" as const,
  skill: "" as const,
  advantage: false,
  disadvantage: false,
  needsSight: false,
  needsHearing: false,
  fearOutOfSight: false,
  ...more,
});
const sword: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const strike = (features: FeatureId[], ac = 13, weapon = true) => planAttack(sword, [], [], ac, { ...PLAIN_ATTACK, how: "melee", close: true }, { features, weapon });

/** The sentence of the book each feature's rule in the code is written from. */
const SENTENCES: Record<FeatureId, string> = {
  "jack-of-all-trades": "You can add half your Proficiency Bonus (round down) to any ability check you make that uses a skill proficiency you lack and that doesn't otherwise use your Proficiency Bonus.",
  "reliable-talent": "Whenever you make an ability check that uses one of your skill or tool proficiencies, you can treat a d20 roll of 9 or lower as a 10.",
  "danger-sense": "You have Advantage on Dexterity saving throws unless you have the Incapacitated condition.",
  "primal-knowledge":
    "whenever you make an ability check using one of the following skills, you can make it as a Strength check even if it normally uses a different ability: Acrobatics, Intimidation, Perception, Stealth, or Survival.",
  "feral-instinct": "you have Advantage on Initiative rolls.",
  "indomitable-might": "If your total for a Strength check or Strength saving throw is less than your Strength score, you can use that score in place of the total.",
  "aura-of-protection": "You and your allies in the aura gain a bonus to saving throws equal to your Charisma modifier (minimum bonus of +1).",
  evasion:
    "When you're subjected to an effect that allows you to make a Dexterity saving throw to take only half damage, you instead take no damage if you succeed on the saving throw and only half damage if you fail. You can't use this feature if you have the Incapacitated condition.",
  "remarkable-athlete": "you have Advantage on Initiative rolls and Strength (Athletics) checks.",
  "improved-critical": "Your attack rolls with weapons and Unarmed Strikes can score a Critical Hit on a roll of 19 or 20 on the d20.",
  "superior-critical": "Your attack rolls with weapons and Unarmed Strikes can now score a Critical Hit on a roll of 18-20 on the d20.",
  "defy-death": "You have Advantage on Death Saving Throws. Moreover, when you roll 18-20 on a Death Saving Throw, you gain the benefit of rolling a 20 on it.",
  elusive: "No attack roll can have Advantage against you unless you have the Incapacitated condition.",
  thaumaturge: "your mystical connection to the divine gives you a bonus to your Intelligence (Arcana or Religion) checks. The bonus equals your Wisdom modifier (minimum of +1).",
  magician: "your mystical connection to nature gives you a bonus to your Intelligence (Arcana or Nature) checks. The bonus equals your Wisdom modifier (minimum bonus of +1).",
  "gnomish-cunning": "***Gnomish Cunning.*** You have Advantage on Intelligence, Wisdom, and Charisma saving throws.",
  luck: "***Luck.*** When you roll a 1 on the d20 of a D20 Test, you can reroll the die, and you must use the new roll.",
  brave: "***Brave.*** You have Advantage on saving throws you make to avoid or end the Frightened condition.",
  "fey-ancestry": "***Fey Ancestry.*** You have Advantage on saving throws you make to avoid or end the Charmed condition.",
  "dwarven-resilience": "You also have Advantage on saving throws you make to avoid or end the Poisoned condition.",
  "powerful-build": "***Powerful Build.*** You have Advantage on any ability check you make to end the Grappled condition.",
  "magic-resistance": "",
  "greater-magic-resistance": "",
  "pack-tactics": "",
  "breathes-water": "",
  "water-only": "",
  "long-breath": "",
  flyby: "",
  corrosive: "",
  stinging: "",
  "quick-dash": "",
  "quick-slip": "",
  "quick-hide": "",
  "gloom-hide": "",
  "true-senses": "A creature is unaffected by this spell if it has the Blinded condition, Blindsight, or Truesight.",
  blindsight: "Within that range, you can see anything that isn't behind Total Cover even if you have the Blinded condition or are in Darkness.",
  "blindsight-close": "If you have Blindsight, you can see within a specific range without relying on physical sight.",
};

describe("what the book says of each feature", () => {
  it("has the sentence the code follows, in the section the feature names", () => {
    expect(all).toHaveLength(37);
    expect(FEATURES_MOST).toBe(37);
    expect(new Set(all.map((f) => f.id)).size).toBe(37);
    for (const f of all) {
      // Printed in each stat block that has it, which the next test but one reads.
      if (["magic-resistance", "greater-magic-resistance", "pack-tactics", "breathes-water", "water-only", "long-breath", "flyby", "corrosive", "stinging", "quick-dash", "quick-slip", "quick-hide", "gloom-hide"].includes(f.id)) continue;
      expect(words(f.section), f.name).toContain(SENTENCES[f.id as FeatureId]);
      expect(f.does.length, f.name).toBeGreaterThan(10);
    }
    // The Aura's other half, and what the app leaves to the telling.
    const aura = words(featureOf("aura-of-protection")!.section);
    expect(aura).toContain("The aura is inactive while you have the Incapacitated condition.");
    expect(aura).toContain("10-foot Emanation");
    // A Monk's Evasion is the Rogue's, word for word where it counts.
    expect(words("classes/monk/monk-class-features/level-7-evasion")).toContain("you instead take no damage if you succeed on the saving throw and only half damage if you fail");
    // Luck reaches a Death Saving Throw, because that is a saving throw, and a saving throw is a D20 Test.
    expect(words("playing-the-game/damage-and-healing/dropping-to-0-hit-points/death-saving-throws")).toContain("Unlike other saving throws");
  });

  it("finds each class's feature in that class's own table, at the level the code gives it", () => {
    for (const f of all) {
      if (!f.cls) continue;
      const entry = classes.find((c) => c.id === `class:${f.cls!.id}`) ?? fail(`no class ${f.cls.id}`);
      expect(entry.features, f.name).toContainEqual({ level: f.cls.level, name: f.name, section: f.section });
    }
    // Evasion is a Monk's and a Rogue's, both at level 7.
    for (const name of ["Monk", "Rogue"]) expect(cls(name).features.some((x) => x.level === 7 && x.name === "Evasion"), name).toBe(true);
    // The Champion is the Fighter's subclass in the rule book, and its features are ticked by hand.
    const champion = cls("Fighter").subclasses.find((s) => s.name === "Champion") ?? fail("no Champion");
    for (const [id, level] of [["improved-critical", 3], ["remarkable-athlete", 3], ["superior-critical", 15]] as const) {
      const f = featureOf(id)!;
      expect(champion.features, f.name).toContainEqual({ level, name: f.name, section: f.section });
      expect(f.cls, f.name).toBeUndefined();
    }
    // A Fighter picks a subclass at level 3.
    expect(cls("Fighter").features.some((x) => x.level === 3 && /Subclass/.test(x.name))).toBe(true);
  });

  it("finds Magic Resistance and Evasion in the stat blocks that print them", () => {
    const having = (trait: string) =>
      creatures.filter((c) => (book.entry(c.id)?.statBlock?.sections ?? []).some((s) => s.entries.some((e) => e.name.replace(/\s*\(.*$/, "").trim() === trait)));
    const resistant = having("Magic Resistance");
    expect(resistant).toHaveLength(34);
    for (const c of resistant) {
      const text = JSON.stringify(book.entry(c.id)!.statBlock);
      expect(text, c.name).toContain("has Advantage on saving throws against spells and other magical effects");
      expect(featuresFromStatBlock(book.entry(c.id)!.statBlock), c.name).toContain("magic-resistance");
    }
    expect(having("Evasion").map((c) => c.name)).toEqual(["Assassin"]);
    const assassin = creatures.find((c) => c.name === "Assassin")!;
    expect(JSON.stringify(book.entry(assassin.id)!.statBlock).replace(/\u2019/g, "'")).toContain("takes no damage if it succeeds on the save and only half damage if it fails");
    expect(sheetFromStatBlock(assassin, book.entry(assassin.id)!.statBlock!).sheet.features).toEqual(["evasion", "quick-dash", "quick-slip", "quick-hide"]);
    // Every other stat block gets none, and no empty list.
    const plain = creatures.find((c) => c.name === "Commoner")!;
    expect(sheetFromStatBlock(plain, book.entry(plain.id)!.statBlock!).sheet.features).toBeUndefined();
    expect(featuresFromStatBlock(null)).toEqual([]);
    const taken = creatures.map((c) => sheetFromStatBlock(c, book.entry(c.id)?.statBlock ?? undefined).sheet.features ?? []);
    expect(taken.filter((f) => f.includes("magic-resistance"))).toHaveLength(34);
    expect(taken.filter((f) => f.includes("evasion"))).toHaveLength(1);
  });

  it("finds Pack Tactics in the eighteen stat blocks that print it, all in the same words", () => {
    const said = creatures.flatMap((c) => {
      const trait = (book.entry(c.id)?.statBlock?.sections ?? []).flatMap((s) => s.entries).find((e) => e.name === "Pack Tactics");
      return trait ? [{ c, text: trait.text.replace(/\u2019/g, "'") }] : [];
    });
    expect(said).toHaveLength(18);
    for (const { c, text } of said) {
      expect(text, c.name).toMatch(/^The ([a-z ]+) has Advantage on (?:an attack roll|attack rolls) against a creature if at least one of the \1's allies is within 5 feet of the creature and the ally doesn't have the Incapacitated condition\.$/);
      expect(sheetFromStatBlock(c, book.entry(c.id)!.statBlock!).sheet.features, c.name).toContain("pack-tactics");
    }
    expect(said.map((x) => x.c.name)).toEqual(expect.arrayContaining(["Wolf", "Kobold Warrior"]));
    const all = creatures.map((c) => sheetFromStatBlock(c, book.entry(c.id)?.statBlock ?? undefined).sheet.features ?? []);
    expect(all.filter((f) => f.includes("pack-tactics"))).toHaveLength(18);
  });
});

describe("features on a sheet", () => {
  it("reads a list, in the book's order, each once, and refuses what it does not know", () => {
    expect(readFeatures(["luck", "danger-sense", "luck"])).toEqual({ features: ["danger-sense", "luck"] });
    expect(readFeatures([])).toEqual({ features: [] });
    expect(readFeatures("luck")).toHaveProperty("problem");
    expect(readFeatures(["luck", 4])).toHaveProperty("problem");
    expect(readFeatures(["second-wind"])).toEqual({ problem: '"second-wind" is not a feature the app knows.' });
    expect(hasFeature(["luck"], "luck")).toBe(true);
    expect(hasFeature(undefined, "luck")).toBe(false);
    expect(featureWords(["luck", "danger-sense"])).toBe("Features: Danger Sense, Luck.");
    expect(featureWords([])).toBe("");
    expect(featureWords(undefined)).toBe("");
  });

  it("gives a class at a level, and a species, the features that are theirs for certain", () => {
    expect(featuresFor("bard", 1, null)).toEqual([]);
    expect(featuresFor("bard", 2, null)).toEqual(["jack-of-all-trades"]);
    expect(featuresFor("rogue", 6, null)).toEqual([]);
    expect(featuresFor("rogue", 7, null)).toEqual(["reliable-talent", "evasion"]);
    expect(featuresFor("monk", 7, null)).toEqual(["evasion"]);
    expect(featuresFor("barbarian", 1, null)).toEqual([]);
    expect(featuresFor("barbarian", 2, null)).toEqual(["danger-sense"]);
    expect(featuresFor("barbarian", 3, null)).toEqual(["danger-sense", "primal-knowledge"]);
    expect(featuresFor("barbarian", 7, null)).toEqual(["danger-sense", "primal-knowledge", "feral-instinct"]);
    expect(featuresFor("barbarian", 18, null)).toEqual(["danger-sense", "primal-knowledge", "feral-instinct", "indomitable-might"]);
    expect(featuresFor("paladin", 5, null)).toEqual([]);
    expect(featuresFor("paladin", 6, null)).toEqual(["aura-of-protection"]);
    // A subclass is a choice, so a Fighter is given none of the Champion's.
    expect(featuresFor("fighter", 20, null)).toEqual([]);
    expect(featuresFor("wizard", 20, "gnome")).toEqual(["gnomish-cunning"]);
    expect(featuresFor("wizard", 1, "halfling")).toEqual(["luck", "brave"]);
    expect(featuresFor("wizard", 1, "elf")).toEqual(["fey-ancestry"]);
    expect(featuresFor("wizard", 1, "dwarf")).toEqual(["dwarven-resilience"]);
    expect(featuresFor("wizard", 1, "goliath")).toEqual(["powerful-build"]);
    expect(featuresFor("wizard", 20, "human")).toEqual([]);
  });

  it("starts a sheet from a class with them, and says so", () => {
    const acolyte = backgrounds[0]!;
    const rogue = sheetFromClass(cls("Rogue"), 7, acolyte, kin("Halfling"), { full: true });
    expect(rogue.sheet.features).toEqual(["reliable-talent", "evasion", "luck", "brave"]);
    expect(rogue.left).toContain("Ticked under Features, because they are always on and change a roll: Reliable Talent, Evasion, Luck and Brave.");
    // Light plays checks and saving throws, so what belongs to a fight is left for Full.
    const light = sheetFromClass(cls("Rogue"), 7, acolyte, kin("Halfling"));
    expect(light.sheet.features).toEqual(["reliable-talent", "luck", "brave"]);
    expect(sheetFromClass(cls("Barbarian"), 7, acolyte, null).sheet.features).toEqual(["danger-sense"]);
    expect(sheetFromClass(cls("Barbarian"), 7, acolyte, null, { full: true }).sheet.features).toEqual(["danger-sense", "primal-knowledge", "feral-instinct"]);
    // Nobody is given an empty list.
    expect(sheetFromClass(cls("Wizard"), 3, acolyte, kin("Human"), { full: true }).sheet.features).toBeUndefined();
    // The Champion's are named for the player to tick.
    const fighter = sheetFromClass(cls("Fighter"), 15, acolyte, null, { full: true });
    expect(fighter.sheet.features).toBeUndefined();
    expect(fighter.left).toContain('A Fighter chooses a subclass at level 3. The rule book prints one, the Champion: "Make the choices step by step" takes it, and its features come with each level.');
    expect(sheetFromClass(cls("Fighter"), 3, acolyte, null, { full: true }).left).toContain(
      'A Fighter chooses a subclass at level 3. The rule book prints one, the Champion: "Make the choices step by step" takes it, and its features come with each level.',
    );
    expect(sheetFromClass(cls("Fighter"), 3, acolyte, null).left).toContain('A Fighter chooses a subclass at level 3. The rule book prints one, the Champion: "Make the choices step by step" takes it, and its features come with each level.');
    expect(sheetFromClass(cls("Fighter"), 2, acolyte, null, { full: true }).left.join(" ")).not.toContain("Champion");
  });

  it("gives a Dwarf the Hit Points and the Resistance their species gives", () => {
    const dwarf = words("character-origins/character-species/species-descriptions/dwarf");
    expect(dwarf).toContain("***Dwarven Resilience.*** You have Resistance to Poison damage.");
    expect(dwarf).toContain("***Dwarven Toughness.*** Your Hit Point maximum increases by 1, and it increases by 1 again whenever you gain a level.");
    const acolyte = backgrounds[0]!;
    const one = sheetFromClass(cls("Fighter"), 5, acolyte, kin("Dwarf"), { full: true });
    const other = sheetFromClass(cls("Fighter"), 5, acolyte, kin("Human"), { full: true });
    expect(other.sheet.vitals!.hpMax).toBe(hitPointsAt(10, 5, other.sheet.scores.con));
    expect(one.sheet.vitals!.hpMax).toBe(other.sheet.vitals!.hpMax + 5);
    expect(one.sheet.vitals!.resist).toEqual(["Poison"]);
    expect(other.sheet.vitals!.resist).toEqual([]);
    expect(one.left.join(" ")).toContain("and 5 more for a Dwarf's Dwarven Toughness");
    expect(other.left.join(" ")).not.toContain("Dwarven");
  });
});

describe("what a feature does to a check or a saving throw", () => {
  it("Jack of All Trades: half the Proficiency Bonus, on a skill they lack, and nowhere else", () => {
    const bard = withFeatures(["jack-of-all-trades"], { proficiency: 3, skills: ["stealth"], tools: ["thieves-tools"] });
    const lacks = planCheck(bard, [], ask({ skill: "acrobatics" }));
    expect(lacks).toMatchObject({ proficiency: 1, jack: true });
    expect(lacks.because).toContain("Jack of All Trades: half the Proficiency Bonus, +1.");
    expect(throwCheck(lacks, 10, falls(9)).total).toBe(10);
    // A skill they have uses the whole bonus already.
    expect(planCheck(bard, [], ask({ skill: "stealth" }))).toMatchObject({ proficiency: 3, jack: false });
    // No skill, no feature: "uses a skill proficiency you lack".
    expect(planCheck(bard, [], ask())).toMatchObject({ proficiency: 0, jack: false });
    // A tool they are proficient with already uses the bonus.
    expect(planCheck(bard, [], ask({ skill: "sleight-of-hand", tool: "thieves-tools" }))).toMatchObject({ proficiency: 3, jack: false });
    // Never a saving throw.
    expect(planCheck(bard, [], ask({ kind: "save" }))).toMatchObject({ proficiency: 0, jack: false });
    // Rounded down: 5 gives 2, and the same sheet without the feature gives none.
    expect(planCheck({ ...bard, proficiency: 5 }, [], ask({ skill: "acrobatics" })).proficiency).toBe(2);
    expect(planCheck({ ...bard, features: [] }, [], ask({ skill: "acrobatics" })).proficiency).toBe(0);
  });

  it("Reliable Talent: a 9 or lower counts as 10, with a skill or a tool they are proficient in", () => {
    const rogue = withFeatures(["reliable-talent"], { proficiency: 3, scores: { ...plainSheet().scores, dex: 16 }, skills: ["stealth"], tools: ["thieves-tools"] });
    const plan = planCheck(rogue, [], ask({ skill: "stealth" }));
    expect(plan.floor).toBe(10);
    const low = throwCheck(plan, 15, falls(4));
    expect(low).toMatchObject({ dice: [4], used: 10, total: 16, success: true });
    expect(low.notes).toEqual(["Reliable Talent: the 4 on the die counts as 10."]);
    expect(throwCheck(plan, 15, falls(9)).total).toBe(16);
    const high = throwCheck(plan, 15, falls(15));
    expect(high).toMatchObject({ used: 15, total: 21, notes: [] });
    expect(throwCheck(plan, 15, falls(10)).notes).toEqual([]);
    // With Disadvantage it is the lower die that is lifted.
    const worse = planCheck(rogue, [], ask({ skill: "stealth", disadvantage: true }));
    expect(throwCheck(worse, 15, falls(3, 18))).toMatchObject({ dice: [3, 18], used: 10, total: 16 });
    // With the tool alone.
    expect(planCheck(rogue, [], ask({ tool: "thieves-tools" })).floor).toBe(10);
    // Not with a skill they lack, and never a saving throw.
    expect(planCheck(rogue, [], ask({ skill: "acrobatics" })).floor).toBe(0);
    expect(planCheck({ ...rogue, saves: ["dex"] }, [], ask({ kind: "save" })).floor).toBe(0);
  });

  it("Danger Sense: Advantage on a Dexterity saving throw, unless Incapacitated", () => {
    const barbarian = withFeatures(["danger-sense"]);
    const plan = planCheck(barbarian, [], ask({ kind: "save" }));
    expect(plan.mode).toBe("advantage");
    expect(plan.because).toContain("Danger Sense: Advantage.");
    expect(planCheck(barbarian, [], ask({ kind: "save", ability: "con" })).mode).toBe("normal");
    expect(planCheck(barbarian, [], ask()).mode).toBe("normal");
    for (const name of ["Incapacitated", "Stunned", "Unconscious", "Petrified", "Paralyzed"]) {
      expect(incapacitated([name]), name).toBe(true);
      expect(planCheck(barbarian, [name], ask({ kind: "save" })).because, name).not.toContain("Danger Sense: Advantage.");
    }
    expect(incapacitated(["Poisoned", "Prone"])).toBe(false);
    // Advantage and Disadvantage still cancel.
    expect(planCheck(barbarian, [], ask({ kind: "save", disadvantage: true })).mode).toBe("normal");
  });

  it("Indomitable Might: a Strength total under the score becomes the score", () => {
    const barbarian = withFeatures(["indomitable-might"], { scores: { ...plainSheet().scores, str: 20 } });
    const plan = planCheck(barbarian, [], ask({ ability: "str", skill: "athletics" }));
    expect(plan.least).toBe(20);
    const low = throwCheck(plan, 18, falls(3));
    expect(low).toMatchObject({ dice: [3], total: 20, success: true });
    expect(low.notes).toEqual(["Indomitable Might: the total of 8 counts as 20."]);
    expect(throwCheck(plan, 18, falls(17))).toMatchObject({ total: 22, notes: [] });
    expect(throwCheck(planCheck(barbarian, [], ask({ kind: "save", ability: "str" })), 18, falls(2)).total).toBe(20);
    expect(planCheck(barbarian, [], ask({ ability: "dex" })).least).toBe(0);
    expect(planCheck(barbarian, [], ask({ kind: "save", ability: "con" })).least).toBe(0);
  });

  it("Aura of Protection: the Charisma modifier, at least 1, on every saving throw of their own", () => {
    const paladin = withFeatures(["aura-of-protection"], { scores: { ...plainSheet().scores, cha: 18 }, saves: ["wis"], proficiency: 3 });
    const plan = planCheck(paladin, [], ask({ kind: "save", ability: "wis" }));
    expect(plan.extra).toBe(4);
    expect(plan.because).toContain("Aura of Protection: +4.");
    expect(throwCheck(plan, 15, falls(8)).total).toBe(8 + 0 + 3 + 4);
    expect(planCheck(paladin, [], ask({ kind: "save", ability: "str" })).extra).toBe(4);
    // "minimum bonus of +1"
    expect(planCheck({ ...paladin, scores: { ...paladin.scores, cha: 8 } }, [], ask({ kind: "save" })).extra).toBe(1);
    expect(planCheck({ ...paladin, scores: { ...paladin.scores, cha: 10 } }, [], ask({ kind: "save" })).extra).toBe(1);
    // "The aura is inactive while you have the Incapacitated condition."
    expect(planCheck(paladin, ["Stunned"], ask({ kind: "save", ability: "wis" })).extra).toBe(0);
    // Saving throws only.
    expect(planCheck(paladin, [], ask({ ability: "cha", skill: "persuasion" })).extra).toBe(0);
    expect(planCheck(plainSheet(), [], ask({ kind: "save" })).extra).toBe(0);
  });

  it("Remarkable Athlete and Gnomish Cunning: Advantage where the book says, and only there", () => {
    const champion = withFeatures(["remarkable-athlete"]);
    expect(planCheck(champion, [], ask({ ability: "str", skill: "athletics" })).mode).toBe("advantage");
    expect(planCheck(champion, [], ask({ ability: "str" })).mode).toBe("normal");
    expect(planCheck(champion, [], ask({ ability: "dex", skill: "acrobatics" })).mode).toBe("normal");
    expect(planCheck(champion, [], ask({ kind: "save", ability: "str" })).mode).toBe("normal");
    const gnome = withFeatures(["gnomish-cunning"]);
    for (const ability of ["int", "wis", "cha"] as const) expect(planCheck(gnome, [], ask({ kind: "save", ability })).mode, ability).toBe("advantage");
    for (const ability of ["str", "dex", "con"] as const) expect(planCheck(gnome, [], ask({ kind: "save", ability })).mode, ability).toBe("normal");
    expect(planCheck(gnome, [], ask({ ability: "int", skill: "arcana" })).mode).toBe("normal");
  });

  it("Magic Resistance: Advantage on a saving throw against a spell, and on no other", () => {
    const fiend = withFeatures(["magic-resistance"]);
    expect(planCheck(fiend, [], ask({ kind: "save", againstSpell: true }))).toMatchObject({ mode: "advantage" });
    expect(planCheck(fiend, [], ask({ kind: "save", againstSpell: true })).because).toContain("Magic Resistance: Advantage against a spell.");
    expect(planCheck(fiend, [], ask({ kind: "save" })).mode).toBe("normal");
    expect(planCheck(plainSheet(), [], ask({ kind: "save", againstSpell: true })).mode).toBe("normal");
  });

  it("Luck: a 1 on the die is rolled again, once, and the new roll stands", () => {
    const halfling = withFeatures(["luck"]);
    const plan = planCheck(halfling, [], ask());
    expect(plan.lucky).toBe(true);
    const thrown = throwCheck(plan, 10, falls(1, 14));
    expect(thrown).toMatchObject({ dice: [14], total: 14, success: true });
    expect(thrown.notes).toEqual(["Luck: a 1 on the die was rolled again, and came up 14."]);
    // "you must use the new roll", even another 1.
    expect(throwCheck(plan, 10, falls(1, 1, 20))).toMatchObject({ dice: [1], total: 1 });
    // Of two dice, either may be the one that is rolled again, but not both (rulebook-checked.test.ts).
    const better = planCheck(halfling, [], ask({ advantage: true }));
    expect(throwCheck(better, 10, falls(1, 6, 9))).toMatchObject({ dice: [6, 9], used: 9 });
    expect(throwCheck(better, 10, falls(6, 1, 9))).toMatchObject({ dice: [6, 9], used: 9 });
    // Nothing is rolled again for anyone else, or for any other number.
    expect(throwCheck(planCheck(plainSheet(), [], ask()), 10, falls(1, 14))).toMatchObject({ dice: [1], notes: [] });
    expect(throwCheck(plan, 10, falls(2, 14))).toMatchObject({ dice: [2], notes: [] });
    const notes: string[] = [];
    expect(withLuck(falls(1, 7), false, notes)()).toBe(1);
    expect(withLuck(falls(1, 7), true, notes)()).toBe(7);
    expect(notes).toHaveLength(1);
  });

  it("leaves a sheet with no features exactly as it was", () => {
    const sheet: Sheet = { ...plainSheet(), proficiency: 3, skills: ["stealth"], saves: ["dex"] };
    for (const input of [ask(), ask({ skill: "stealth" }), ask({ skill: "athletics", ability: "str" }), ask({ kind: "save" }), ask({ kind: "save", ability: "wis", againstSpell: true })]) {
      const plan = planCheck(sheet, [], input);
      expect(plan).toMatchObject({ jack: false, extra: 0, floor: 0, least: 0, lucky: false, mode: "normal" });
      expect(throwCheck(plan, 10, falls(1, 20)).notes).toEqual([]);
    }
  });
});

describe("what a feature does to an attack roll and to Initiative", () => {
  it("Improved and Superior Critical: a 19, or an 18, that hits is a Critical Hit", () => {
    expect(strike([]).critFrom).toBe(20);
    expect(strike(["improved-critical"]).critFrom).toBe(19);
    expect(strike(["superior-critical"]).critFrom).toBe(18);
    expect(strike(["improved-critical", "superior-critical"]).critFrom).toBe(18);
    expect(strike(["improved-critical"]).because).toContain("Improved Critical: a 19 or 20 on the die that hits is a Critical Hit.");
    expect(strike(["superior-critical"]).because).toContain("Superior Critical: an 18, 19 or 20 on the die that hits is a Critical Hit.");
    expect(throwAttack(strike(["improved-critical"]), falls(19))).toMatchObject({ hit: true, crit: true });
    expect(throwAttack(strike(["improved-critical"]), falls(18))).toMatchObject({ hit: true, crit: false });
    expect(throwAttack(strike(["superior-critical"]), falls(18))).toMatchObject({ hit: true, crit: true });
    expect(throwAttack(strike(["superior-critical"]), falls(17))).toMatchObject({ hit: true, crit: false });
    expect(throwAttack(strike([]), falls(19))).toMatchObject({ hit: true, crit: false });
    expect(throwAttack(strike([]), falls(20))).toMatchObject({ hit: true, crit: true });
    // Only a 20 hits whatever the Armor Class: a 19 that misses is a miss, and no Critical Hit.
    expect(throwAttack(strike(["improved-critical"], 30), falls(19))).toMatchObject({ hit: false, crit: false });
    expect(throwAttack(strike(["improved-critical"], 30), falls(20))).toMatchObject({ hit: true, crit: true });
    // "attack rolls with weapons and Unarmed Strikes": not a spell's.
    expect(strike(["superior-critical"], 13, false).critFrom).toBe(20);
    expect(throwAttack(strike(["superior-critical"], 13, false), falls(19))).toMatchObject({ hit: true, crit: false });
  });

  it("Luck reaches an attack roll", () => {
    const lucky = strike(["luck"]);
    expect(lucky.lucky).toBe(true);
    const thrown = throwAttack(lucky, falls(1, 15));
    expect(thrown).toMatchObject({ dice: [15], hit: true });
    expect(thrown.notes).toEqual(["Luck: a 1 on the die was rolled again, and came up 15."]);
    expect(throwAttack(strike([]), falls(1, 15))).toMatchObject({ dice: [1], hit: false, notes: [] });
  });

  it("Feral Instinct and Remarkable Athlete: Advantage on Initiative", () => {
    for (const id of ["feral-instinct", "remarkable-athlete"] as const) {
      const plan = planInitiative(2, [], { surprised: false, features: [id] });
      expect(plan.mode, id).toBe("advantage");
      expect(plan.because, id).toContain(`${featureOf(id)!.name}: Advantage on Initiative.`);
      expect(throwInitiative(plan, falls(5, 16))).toMatchObject({ dice: [5, 16], used: 16, total: 18 });
      // Surprise gives Disadvantage, and the two cancel.
      expect(planInitiative(2, [], { surprised: true, features: [id] }).mode, id).toBe("normal");
    }
    expect(planInitiative(2, [], { surprised: false }).mode).toBe("normal");
    // Jack of All Trades is for a check that uses a skill, and Initiative uses none.
    expect(planInitiative(2, [], { surprised: false, features: ["jack-of-all-trades"] })).toMatchObject({ bonus: 2, mode: "normal" });
    const lucky = planInitiative(0, [], { surprised: false, features: ["luck"] });
    const thrown = throwInitiative(lucky, falls(1, 11));
    expect(thrown).toMatchObject({ dice: [11], total: 11 });
    expect(thrown.notes).toHaveLength(1);
  });
});

describe("features in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = falls(10);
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
  const longsword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  /** Sam casts with Wisdom 16 at Proficiency Bonus 3 (spell save DC 14); Sarah has 40 Hit Points. Each is given the features asked for. */
  const ready = async (mine: FeatureId[], theirs: FeatureId[] = [], more: Record<string, unknown> = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), {
      scores: { str: 10, dex: 16, con: 10, int: 10, wis: 16, cha: 10 },
      proficiency: 3,
      skills: ["stealth"],
      vitals: vitals(30),
      attacks: [longsword],
      casting: { ability: "wis", level: 5, slots: [4, 3, 2], spells: ["Burning Hands", "Fire Bolt", "Bless"].map((name) => ({ name })) },
      features: mine,
      ...more,
    });
    setSheet(t.world, sarah(), { vitals: vitals(40), features: theirs });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const last = (storyId: number): string => t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice").at(-1)!.text;
  const burn = (storyId: number): DiceRoll => castSpell(t.world, storyId, { personId: sam(), spell: "Burning Hands", targets: [sarah()] }, { writing: false });

  it("keeps a sheet's features, and refuses one the app does not know", async () => {
    await ready(["luck", "danger-sense"]);
    expect(sheetOf(t.world, sam()).features).toEqual(["danger-sense", "luck"]);
    expect(sheetOf(t.world, sarah()).features).toBeUndefined();
    expect(() => setSheet(t.world, sarah(), { features: ["second-wind"] })).toThrow('"second-wind" is not a feature the app knows.');
    expect(() => setSheet(t.world, sarah(), { features: "luck" })).toThrow();
  });

  it("a check with Reliable Talent says what the feature did, in the story's line", async () => {
    const storyId = await ready(["reliable-talent"]);
    bookDice.d20 = falls(4);
    const roll = rollCheck(t.world, storyId, { personId: sam(), kind: "check", ability: "dex", skill: "stealth", dc: 15 }, { writing: false });
    // The 4 counts as 10, plus Dexterity 3 and the Proficiency Bonus 3.
    expect(roll).toMatchObject({ rolled: 10, bonus: 6, total: 16, check: { dice: [4], success: true } });
    expect(roll.check!.because).toContain("Reliable Talent: a 9 or lower on the die counts as 10.");
    expect(roll.check!.because).toContain("Reliable Talent: the 4 on the die counts as 10.");
    // The line the narrator reads adds up, and names no feature.
    expect(last(storyId)).toContain("d20 rolled 10, plus 6, total 16. Succeeded.");
    expect(last(storyId)).not.toContain("Reliable Talent");
  });

  it("a saving throw with the Aura of Protection adds it to the bonus shown", async () => {
    const storyId = await ready(["aura-of-protection"], [], { scores: { str: 10, dex: 16, con: 10, int: 10, wis: 16, cha: 16 } });
    const roll = rollCheck(t.world, storyId, { personId: sam(), kind: "save", ability: "con", dc: 13 }, { writing: false });
    expect(roll).toMatchObject({ rolled: 10, bonus: 3, total: 13, check: { dice: [10], success: true } });
    expect(roll.check!.because).toContain("Aura of Protection: +3.");
    expect(last(storyId)).toContain("d20 rolled 10, plus 3, total 13. Succeeded.");
  });

  it("an attack with Improved Critical scores a Critical Hit on a 19", async () => {
    const storyId = await ready(["improved-critical"]);
    bookDice.d20 = falls(19);
    const roll = attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Longsword" }, { writing: false });
    expect(roll.attack).toMatchObject({ dice: [19], hit: true, crit: true });
    // A Critical Hit rolls the damage dice twice: two d8 of 4, plus 3.
    expect(roll.attack!.damage).toEqual([{ kind: "Slashing", dice: [4, 4], sides: 8, plus: 3, total: 11 }]);
    expect(roll.attack!.because).toContain("Improved Critical: a 19 or 20 on the die that hits is a Critical Hit.");
    expect(hp(storyId, sarah())).toBe(29);
    // Without the feature the same 19 is a plain hit.
    setSheet(t.world, sam(), { ...sheetOf(t.world, sam()), features: [] });
    expect(attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Longsword" }, { writing: false }).attack).toMatchObject({ hit: true, crit: false });
  });

  it("Evasion: no damage on a successful Dexterity save for half, half on a failed one", async () => {
    const storyId = await ready([], ["evasion"]);
    // Burning Hands: 3d6, every die a 4, is 12. Sarah rolls 10 + 0 against 14 and fails: half, 6.
    const failed = burn(storyId).cast!.results[0]!;
    expect(failed.save).toMatchObject({ ability: "dex", success: false });
    expect(failed.save!.because).toContain("Evasion: half the damage on a failure.");
    expect(failed.book).toMatchObject({ type: "damage", taken: 6 });
    expect(hp(storyId, sarah())).toBe(34);
    // A 15 succeeds: nothing at all.
    bookDice.d20 = falls(15);
    const kept = burn(storyId).cast!.results[0]!;
    expect(kept.save).toMatchObject({ success: true });
    expect(kept.save!.because).toContain("Evasion: no damage on a success.");
    expect(kept.damage).toEqual([]);
    expect(kept.book).toBeUndefined();
    expect(hp(storyId, sarah())).toBe(34);
    // Without Evasion the same two rolls take all of it, then half.
    setSheet(t.world, sarah(), { vitals: vitals(40) });
    bookDice.d20 = falls(10);
    expect(burn(storyId).cast!.results[0]!.book).toMatchObject({ taken: 12 });
    bookDice.d20 = falls(15);
    expect(burn(storyId).cast!.results[0]!.book).toMatchObject({ taken: 6 });
  });

  it("Magic Resistance: Advantage on the saving throw against a spell cast at them", async () => {
    const storyId = await ready([], ["magic-resistance"]);
    bookDice.d20 = falls(5, 16);
    const result = burn(storyId).cast!.results[0]!;
    expect(result.save).toMatchObject({ mode: "advantage", dice: [5, 16], success: true });
    expect(result.save!.because).toContain("Magic Resistance: Advantage against a spell.");
    expect(last(storyId)).toContain("Saving throw for Sarah, Dexterity, against Burning Hands");
    // A saving throw asked for from the Check panel is against no spell the app knows of.
    const plain = rollCheck(t.world, storyId, { personId: sarah(), kind: "save", ability: "dex", dc: 14 }, { writing: false });
    expect(plain.check!.mode).toBe("normal");
  });

  it("Feral Instinct gives Advantage on Initiative when a fight starts", async () => {
    const storyId = await ready(["feral-instinct"]);
    bookDice.d20 = falls(4, 17, 9);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }] }, { writing: false });
    const fighters = fightNow(t.world, storyId)!.fighters;
    const mine = fighters.find((f) => f.personId === sam())!;
    expect(mine).toMatchObject({ mode: "advantage", dice: [4, 17], total: 17 });
    expect(mine.because).toContain("Feral Instinct: Advantage on Initiative.");
    expect(fighters.find((f) => f.personId === sarah())).toMatchObject({ mode: "normal", dice: [9] });
  });

  it("Luck rolls a 1 on a Death Saving Throw again", async () => {
    const storyId = await ready(["luck"]);
    changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 30 }, { writing: false });
    expect(standingIn(t.world, storyId, sam()).standing.state).toBe("dying");
    bookDice.d20 = falls(1, 12);
    const roll = changeHitPoints(t.world, storyId, { action: "death-save", personId: sam() }, { writing: false });
    expect(roll.book).toMatchObject({ type: "death-save", rolled: 12, lucky: true });
    expect(last(storyId)).toContain("Death Saving Throw for Sam Calloway: d20 rolled 12 (Luck: a 1 was rolled again).");
    // One success, and none of the two failures a 1 would have been.
    expect(standingIn(t.world, storyId, sam()).standing).toMatchObject({ successes: 1, failures: 0 });
    // Someone without Luck keeps the 1.
    setSheet(t.world, sam(), { ...sheetOf(t.world, sam()), features: [] });
    bookDice.d20 = falls(1, 12);
    const plain = changeHitPoints(t.world, storyId, { action: "death-save", personId: sam() }, { writing: false });
    expect(plain.book).toMatchObject({ type: "death-save", rolled: 1 });
    expect(plain.book).not.toHaveProperty("lucky");
  });
});
