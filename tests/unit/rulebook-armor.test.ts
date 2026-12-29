// The armour and Shield a character wears (docs/rulebook.md R71): the table
// and each class's training held against the book's own, and what wearing
// it does to a roll, a spell, a Rage and a Speed.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ARMOR,
  CLASS_TRAINING,
  SHIELD_BONUS,
  armorClassOf,
  armorNamed,
  columnWords,
  costWords,
  hindersOf,
  martialArtsEnded,
  readWorn,
  strOrDex,
  trainingOf,
  wornWords,
  type Training,
} from "../../src/shared/rulebook-armor.ts";
import { attacksOf } from "../../src/shared/rulebook-attack.ts";
import { sheetFromClass } from "../../src/shared/rulebook-character.ts";
import { ownVitals, vitalsOf } from "../../src/shared/rulebook-full.ts";
import type { ArmorEntry, ClassEntry } from "../../src/shared/rulebook.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const said = (section: string): string =>
  JSON.stringify(book.section(section)?.section.blocks ?? "")
    .replace(/\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/\\"/g, '"')
    .replace(/\*/g, "");
const armour = book.ofKind("armor") as unknown as ArmorEntry[];
const classes = book.ofKind("class") as unknown as ClassEntry[];

describe("what the book says", () => {
  it("what the Armor table's Strength and Stealth columns do", () => {
    expect(said("equipment/armor")).toContain("that armor reduces the wearer's speed by 10 feet unless the wearer has a Strength score equal to or higher than the listed score.");
    expect(said("equipment/armor")).toContain('If the table shows "Disadvantage" in the Stealth column for an armor type, the wearer has Disadvantage on Dexterity (Stealth) checks.');
    expect(said("equipment/armor/one-at-a-time")).toContain("A creature can wear only one suit of armor at a time and wield only one Shield at a time.");
  });

  it("what wearing armour without training does", () => {
    expect(said("equipment/armor/armor-training")).toContain("A character's class and other features determine the character's armor training. A monster has training with any armor in its stat block.");
    expect(said("equipment/armor/armor-training/light-medium-or-heavy-armor")).toContain(
      "If you wear Light, Medium, or Heavy armor and lack training with it, you have Disadvantage on any D20 Test that involves Strength or Dexterity, and you can't cast spells.",
    );
    expect(said("equipment/armor/armor-training/shield")).toContain("You gain the Armor Class benefit of a Shield only if you have training with it.");
  });

  it("what else asks what is worn", () => {
    expect(said("classes/barbarian/barbarian-class-features/level-1-rage")).toContain("You can enter it as a Bonus Action if you aren't wearing Heavy armor.");
    expect(said("spells/spell-descriptions/mage-armor")).toContain("You touch a willing creature who isn't wearing armor.");
    expect(said("classes/barbarian/barbarian-class-features/level-1-unarmored-defense")).toContain(
      "While you aren't wearing any armor, your base Armor Class equals 10 plus your Dexterity and Constitution modifiers. You can use a Shield and still gain this benefit.",
    );
    expect(said("classes/monk/monk-class-features/level-1-unarmored-defense")).toContain("While you aren't wearing armor or wielding a Shield, your base Armor Class equals 10 plus your Dexterity and Wisdom modifiers.");
    expect(said("classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-3-draconic-resilience")).toContain("While you aren't wearing armor, your base Armor Class equals 10 plus your Dexterity and Charisma modifiers.");
    expect(said("feats/feat-descriptions/fighting-style-feats/defense")).toContain("While you're wearing Light, Medium, or Heavy armor, you gain a +1 bonus to Armor Class.");
  });
});

describe("the Armor table", () => {
  it("is the book's, line for line", () => {
    const suits = armour.filter((a) => a.name !== "Shield");
    expect(ARMOR.map((a) => a.name)).toEqual(suits.map((a) => a.name));
    for (const entry of suits) {
      const mine = armorNamed(entry.name)!;
      expect(entry.category.toLowerCase().startsWith(mine.kind), entry.name).toBe(true);
      expect(columnWords(mine), entry.name).toBe(entry.armorClass);
      expect(mine.strength === 0 ? null : `Str ${mine.strength}`, entry.name).toBe(entry.strength);
      expect(mine.stealth, entry.name).toBe(entry.stealthDisadvantage);
    }
    expect(`+${SHIELD_BONUS}`).toBe(armour.find((a) => a.name === "Shield")!.armorClass);
  });

  it("each class's training is its Armor Training line", () => {
    const words = (t: Training): string => {
      const kinds = [t.light ? "Light" : "", t.medium ? "Medium" : "", t.heavy ? "Heavy" : ""].filter((k) => k !== "");
      if (kinds.length === 0) return t.shield ? "Shields" : "None";
      const list = kinds.length === 3 ? `${kinds[0]}, ${kinds[1]}, and ${kinds[2]}` : kinds.join(" and ");
      return `${list} armor${t.shield ? " and Shields" : ""}`;
    };
    expect(Object.keys(CLASS_TRAINING).sort()).toEqual(classes.map((c) => c.id.replace(/^class:/, "")).sort());
    for (const cls of classes) {
      expect(words(CLASS_TRAINING[cls.id.replace(/^class:/, "")]!), cls.name).toBe((cls.coreTraits as Record<string, string>)["Armor Training"]);
    }
  });
});

const scores = { str: 10, dex: 14, con: 16, wis: 16, cha: 18 };
const of = (cls: string | null, worn?: { armor: string; shield: boolean }, more: Partial<typeof scores> = {}) => ({
  scores: { ...scores, ...more },
  character: cls ? { cls: `class:${cls}` } : null,
  ...(worn ? { worn } : {}),
});

describe("what is worn, read and said", () => {
  it("is kept by the table's name, and a name the table lacks is refused in words", () => {
    expect(readWorn(undefined)).toEqual({ worn: undefined });
    expect(readWorn({ armor: " chain mail ", shield: true })).toEqual({ worn: { armor: "Chain Mail", shield: true } });
    expect(readWorn({ armor: "", shield: "yes" })).toEqual({ worn: { armor: "", shield: false } });
    expect(readWorn({ armor: "Coat of Feathers" })).toEqual({ problem: '"Coat of Feathers" is not in the rule book\'s Armor table.' });
    expect(wornWords({ armor: "Chain Mail", shield: true })).toBe("Chain Mail and a Shield");
    expect(wornWords({ armor: "", shield: true })).toBe("a Shield");
    expect(wornWords({ armor: "", shield: false })).toBe("no armor");
  });

  it("a character has their class's training, and anyone else is trained with what they wear", () => {
    expect(trainingOf(of("wizard"))).toEqual({ light: false, medium: false, heavy: false, shield: false });
    expect(trainingOf(of("rogue")).light).toBe(true);
    expect(trainingOf(of(null))).toEqual({ light: true, medium: true, heavy: true, shield: true });
    expect(trainingOf({ character: { cls: "A Class of Their Own" } }).heavy).toBe(true);
  });

  it("a Cleric's and a Druid's order adds the training its words give", () => {
    expect(said("classes/cleric/cleric-class-features/level-1-divine-order")).toContain("Protector. Trained for battle, you gain proficiency with Martial weapons and training with Heavy armor.");
    expect(said("classes/druid/druid-class-features/level-1-primal-order")).toContain("Warden. Trained for battle, you gain proficiency with Martial weapons and training with Medium armor.");
    const ordered = (cls: string, order: string) => ({ character: { cls: `class:${cls}`, choices: { picks: { order: [order] } } } });
    expect(trainingOf(ordered("cleric", "protector"))).toEqual({ light: true, medium: true, heavy: true, shield: true });
    expect(trainingOf(ordered("cleric", "thaumaturge")).heavy).toBe(false);
    expect(trainingOf(ordered("druid", "warden"))).toEqual({ light: true, medium: true, heavy: false, shield: true });
    expect(trainingOf(ordered("druid", "magician")).medium).toBe(false);
    // The other class's order gives nothing.
    expect(trainingOf(ordered("druid", "protector")).heavy).toBe(false);
    expect(hindersOf({ ...of("cleric", { armor: "Chain Mail", shield: true }), ...ordered("cleric", "protector") }).untrained).toBe("");
    expect(hindersOf(of("cleric", { armor: "Chain Mail", shield: true })).untrained).toBe("Chain Mail without training with Heavy armor");
  });
});

describe("what armour costs its wearer", () => {
  it("nothing, for a sheet that does not say what is worn, or that wears none", () => {
    const nothing = { untrained: "", stealth: "", slower: 0, slowerWhy: "", heavy: "" };
    expect(hindersOf(of("wizard"))).toEqual(nothing);
    expect(hindersOf(of("wizard", { armor: "", shield: true }))).toEqual(nothing);
    expect(costWords(of("wizard", { armor: "", shield: true }))).toEqual([]);
  });

  it("Stealth where its line says so, 10 feet where they are too weak for it, and everything else without training", () => {
    // A Fighter strong enough for Chain Mail: only its Stealth column.
    expect(hindersOf(of("fighter", { armor: "Chain Mail", shield: false }, { str: 13 }))).toEqual({
      untrained: "",
      stealth: "Chain Mail: Disadvantage on Dexterity (Stealth) checks.",
      slower: 0,
      slowerWhy: "",
      heavy: "Chain Mail",
    });
    // One point short of its Strength.
    expect(hindersOf(of("fighter", { armor: "Chain Mail", shield: false }, { str: 12 }))).toMatchObject({ slower: 10, slowerWhy: "Chain Mail asks for Strength 13: their Speed is 10 feet less in it." });
    // A Wizard has no training with any of it; a Rogue with Light armor only; Leather Armor has nothing in either column.
    expect(hindersOf(of("wizard", { armor: "Leather Armor", shield: false }))).toEqual({ untrained: "Leather Armor without training with Light armor", stealth: "", slower: 0, slowerWhy: "", heavy: "" });
    expect(hindersOf(of("rogue", { armor: "Leather Armor", shield: false })).untrained).toBe("");
    expect(hindersOf(of("rogue", { armor: "Breastplate", shield: false })).untrained).toBe("Breastplate without training with Medium armor");
    // Nobody without a class lacks training.
    expect(hindersOf(of(null, { armor: "Plate Armor", shield: true })).untrained).toBe("");
    expect(costWords(of("barbarian", { armor: "Plate Armor", shield: false }))).toEqual([
      "They lack training with it: Disadvantage on every roll made with Strength or Dexterity, and no spells.",
      "Disadvantage on Dexterity (Stealth) checks.",
      "Plate Armor asks for Strength 15: their Speed is 10 feet less in it.",
      "No Rage is entered in Heavy armor.",
    ]);
  });

  it("a Monk's Martial Arts ends in armor or with a Shield, and their Unarmed Strike is then the one everyone has", () => {
    expect(said("classes/monk/monk-class-features/level-1-martial-arts")).toContain("You gain the following benefits while you are unarmed or wielding only Monk weapons and you aren't wearing armor or wielding a Shield.");
    expect(martialArtsEnded(of("monk", { armor: "", shield: true }))).toBe("a Shield");
    expect(martialArtsEnded(of("monk", { armor: "Leather Armor", shield: false }))).toBe("Leather Armor");
    expect(martialArtsEnded(of("monk", { armor: "", shield: false }))).toBe("");
    expect(martialArtsEnded(of("monk"))).toBe("");
    expect(martialArtsEnded(of("fighter", { armor: "Chain Mail", shield: true }))).toBe("");
    // Their own Unarmed Strike, a d6 with Dexterity; the one everyone has, 1 and Strength.
    const own = { name: "Unarmed Strike", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Bludgeoning" as const }], rider: "" };
    const staff = { ...own, name: "Quarterstaff" };
    const monk = { scores: { str: 12, dex: 16, con: 10, int: 10, wis: 14, cha: 10 }, proficiency: 2, skills: [], expertise: [], saves: [], tools: [], attacks: [own, staff], character: { cls: "class:monk", level: 1 } };
    expect(attacksOf(monk as never)).toEqual([own, staff]);
    expect(attacksOf({ ...monk, worn: { armor: "", shield: false } } as never)).toEqual([own, staff]);
    expect(attacksOf({ ...monk, worn: { armor: "", shield: true } } as never)).toEqual([
      staff,
      { name: "Unarmed Strike", reach: "melee", span: "reach 5 ft.", bonus: 3, damage: [{ count: 0, sides: 0, plus: 2, kind: "Bludgeoning" }], rider: "They wear a Shield: no Martial Arts, so this is the Unarmed Strike everyone has." },
    ]);
    // Anyone else's own Unarmed Strike stays theirs.
    expect(attacksOf({ ...monk, character: { cls: "class:fighter", level: 1 }, worn: { armor: "Chain Mail", shield: true } } as never)).toEqual([own, staff]);
    expect(costWords(of("monk", { armor: "", shield: true }))).toEqual(["No Martial Arts in armor or with a Shield: their Unarmed Strike is the one everyone has, and none is made as a Bonus Action."]);
  });

  it("the rolls it touches are those made with Strength or Dexterity", () => {
    expect(["str", "dex", "con", "int", "wis", "cha"].filter(strOrDex)).toEqual(["str", "dex"]);
  });

  it("the Speed on the sheet stays the sheet's, and play counts the 10 feet off", () => {
    const sheet = { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, skills: [], expertise: [], saves: [], tools: [], vitals: { hpMax: 10, ac: 16, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true } };
    expect(vitalsOf({ ...sheet, worn: { armor: "Chain Mail", shield: false } } as never).speed).toBe(20);
    expect(ownVitals({ ...sheet, worn: { armor: "Chain Mail", shield: false } } as never).speed).toBe(30);
    expect(vitalsOf({ ...sheet, scores: { ...sheet.scores, str: 13 }, worn: { armor: "Chain Mail", shield: false } } as never).speed).toBe(30);
    expect(vitalsOf(sheet as never).speed).toBe(30);
    // Never below nothing.
    expect(vitalsOf({ ...sheet, vitals: { ...sheet.vitals, speed: 5 }, worn: { armor: "Plate Armor", shield: false } } as never).speed).toBe(0);
  });
});

describe("Armor Class from what is worn", () => {
  const ac = (who: ReturnType<typeof of>, armor: string, shield = false, opts = {}) => armorClassOf(who, { armor, shield }, opts).ac;

  it("armour's own line, with no more Dexterity than it allows", () => {
    // Dexterity 14 is +2; 18 is +4.
    expect(ac(of("fighter"), "Leather Armor")).toBe(13);
    expect(ac(of("fighter", undefined, { dex: 18 }), "Studded Leather Armor")).toBe(16);
    expect(ac(of("fighter", undefined, { dex: 18 }), "Half Plate Armor")).toBe(17);
    expect(ac(of("fighter", undefined, { dex: 18 }), "Plate Armor")).toBe(18);
    // A Dexterity of 8 takes 1 off where the modifier counts, and nothing off Heavy armor.
    expect(ac(of("fighter", undefined, { dex: 8 }), "Chain Shirt")).toBe(12);
    expect(ac(of("fighter", undefined, { dex: 8 }), "Chain Mail")).toBe(16);
    expect(armorClassOf(of("fighter"), { armor: "Chain Shirt", shield: true }).why).toEqual(["Chain Shirt: 13 and the Dexterity modifier, 2 at most.", "A Shield: 2 more."]);
  });

  it("a Shield adds 2 for those trained with it, and nothing for the rest", () => {
    expect(ac(of("fighter"), "Chain Mail", true)).toBe(18);
    expect(ac(of("wizard"), "", true)).toBe(12);
    expect(armorClassOf(of("wizard"), { armor: "", shield: true }).why).toEqual(["No armor: 10 and the Dexterity modifier.", "A Shield adds nothing without training with it."]);
    expect(ac(of(null), "", true)).toBe(14);
  });

  it("the Defense style adds 1 in armour, and nothing without", () => {
    expect(ac(of("fighter"), "Chain Mail", false, { defense: true })).toBe(17);
    expect(ac(of("fighter"), "", false, { defense: true })).toBe(12);
  });

  it("with no armour, a class's own way where it is the higher", () => {
    // Dexterity +2, Constitution +3, Wisdom +3, Charisma +4.
    expect(ac(of("barbarian"), "")).toBe(15);
    expect(ac(of("barbarian"), "", true)).toBe(17);
    expect(ac(of("monk"), "")).toBe(15);
    // A Monk's goes with a Shield, which adds nothing to a Monk without training either.
    expect(ac(of("monk"), "", true)).toBe(12);
    expect(ac(of("sorcerer"), "", false, { draconic: true })).toBe(16);
    expect(ac(of("sorcerer"), "")).toBe(12);
    // In armour none of them counts.
    expect(ac(of("barbarian"), "Hide Armor")).toBe(14);
    // A way that would be lower is not taken.
    expect(ac(of("barbarian", undefined, { con: 6 }), "")).toBe(12);
  });
});

describe("a sheet made from a class", () => {
  it("keeps what the steps said is worn, and says what it costs", () => {
    const fighter = classes.find((c) => c.name === "Fighter")!;
    const wizard = classes.find((c) => c.name === "Wizard")!;
    const mail = armour.find((a) => a.name === "Chain Mail")!;
    const shield = armour.find((a) => a.name === "Shield")!;
    const final = { str: 12, dex: 14, con: 14, int: 10, wis: 10, cha: 10 };
    const made = sheetFromClass(fighter, 1, null, null, { full: true, made: { scores: { final, words: "" }, worn: { armor: mail, shield } } });
    expect(made.sheet.worn).toEqual({ armor: "Chain Mail", shield: true });
    expect(made.sheet.vitals!.ac).toBe(18);
    expect(made.left).toContain("Chain Mail asks for Strength 13: their Speed is 10 feet less in it.");
    // The Speed kept is the sheet's own; play takes the 10 feet off.
    expect(made.sheet.vitals!.speed).toBe(30);
    const robed = sheetFromClass(wizard, 1, null, null, { full: true, made: { scores: { final, words: "" }, worn: { armor: mail, shield: null } } });
    expect(robed.left).toContain("They wear Chain Mail without training with Heavy armor: Disadvantage on every roll made with Strength or Dexterity, and no spells, until they take it off.");
    // Nothing worn said: nothing kept, and the sheet is played as before.
    expect(sheetFromClass(fighter, 1, null, null, { full: true, made: { scores: { final, words: "" } } }).sheet.worn).toBeUndefined();
    expect(sheetFromClass(fighter, 1, null, null, { full: true, made: { scores: { final, words: "" }, worn: { armor: null, shield: null } } }).sheet.worn).toEqual({ armor: "", shield: false });
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  /** The d20 falls this way, one after the other, and 10 from then on. */
  const falls = (...rolls: number[]): void => {
    let n = 0;
    bookDice.d20 = () => rolls[n++] ?? 10;
  };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const plain = { str: 10, dex: 10, con: 12, int: 16, wis: 10, cha: 10 };
  const vitals = (hpMax: number, ac: number, initiative: number) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const cls = (name: string, level: number) => ({ cls: `class:${name}`, level, species: null, background: null, choices: { method: "own", scores: plain, subclass: false } });
  const casting = { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: ["Magic Missile", "Mage Armor"].map((name) => ({ name, per: 0, asLevel: 0 })) };
  const check = (storyId: number, who: number, input: Record<string, unknown>): DiceRoll => rollCheckNow(t.world, storyId, { personId: who, dc: 10, ...input }, { writing: false });
  const refusal = (work: () => unknown): string => {
    try {
      work();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const UNTRAINED = "Chain Mail without training with Heavy armor: Disadvantage on every roll made with Strength or Dexterity.";
  const STEALTH = "Chain Mail: Disadvantage on Dexterity (Stealth) checks.";

  it("a Stealth check in Chain Mail has Disadvantage, and nothing else of a trained wearer's does", async () => {
    setSheet(t.world, sam(), { scores: { ...plain, str: 13 }, vitals: vitals(30, 16, 0), character: cls("fighter", 3), worn: { armor: "Chain Mail", shield: false } } as never);
    const storyId = await startStory(t);
    falls(15, 4);
    const sneak = check(storyId, sam(), { kind: "check", ability: "dex", skill: "stealth" });
    expect(sneak).toMatchObject({ rolled: 4, check: { dice: [15, 4], success: false } });
    expect(sneak.check!.because).toContain(STEALTH);
    // Dexterity (Acrobatics), a Dexterity saving throw and a Strength check are rolled once.
    for (const input of [{ kind: "check", ability: "dex", skill: "acrobatics" }, { kind: "save", ability: "dex" }, { kind: "check", ability: "str" }]) {
      falls(15, 4);
      const roll = check(storyId, sam(), input);
      expect(roll.check!.dice, JSON.stringify(input)).toEqual([15]);
      expect(roll.check!.because.join(" ")).not.toContain("Chain Mail");
    }
    // Stealth with another ability is not a Dexterity (Stealth) check.
    falls(15, 4);
    expect(check(storyId, sam(), { kind: "check", ability: "int", skill: "stealth" }).check!.dice).toEqual([15]);
  });

  it("armour worn without training: Disadvantage on every roll with Strength or Dexterity, and no spell", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 16, 9), attacks: [fists], casting, character: cls("wizard", 5), worn: { armor: "Chain Mail", shield: false } } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await startStory(t, ["Walter Brask"]);
    for (const input of [{ kind: "save", ability: "dex" }, { kind: "check", ability: "str" }, { kind: "check", ability: "dex", skill: "acrobatics" }]) {
      falls(15, 4);
      const roll = check(storyId, sam(), input);
      expect(roll.check!.dice, JSON.stringify(input)).toEqual([15, 4]);
      expect(roll.rolled).toBe(4);
      expect(roll.check!.because).toContain(UNTRAINED);
    }
    // A roll with another ability is their own.
    for (const input of [{ kind: "check", ability: "int", skill: "arcana" }, { kind: "save", ability: "wis" }]) {
      falls(15, 4);
      const roll = check(storyId, sam(), input);
      expect(roll.check!.dice, JSON.stringify(input)).toEqual([15]);
    }
    // Their Speed, too: Strength 10 against the 13 Chain Mail asks for.
    expect(vitalsNow(t.world, storyId, sam()).speed).toBe(20);

    // Initiative is a Dexterity check, and an attack with a weapon is made with Strength or Dexterity.
    falls(15, 4);
    await say(storyId, "This comes to blows: against Walter Brask; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    const mine = fightNow(t.world, storyId)!.fighters.find((f) => f.personId === sam())!;
    expect(mine.because).toContain(UNTRAINED);
    expect(mine.dice).toEqual([15, 4]);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    falls(18, 3);
    const blow = attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    expect(blow.attack).toMatchObject({ dice: [18, 3], hit: false });
    expect(blow.attack!.because).toContain(UNTRAINED);
    // No spell is cast in it.
    expect(refusal(() => castSpell(t.world, storyId, { personId: sam(), spell: "Magic Missile", targets: [walter()] }, { writing: false }))).toBe(
      "Sam Calloway wears Chain Mail without training with Heavy armor, and no spell is cast in it. Change what they wear on their sheet first.",
    );
  });

  it("a sheet that does not say what is worn is played as before", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 16, 9), attacks: [fists], casting, character: cls("wizard", 5) } as never);
    const storyId = await startStory(t, ["Walter Brask"]);
    falls(15, 4);
    expect(check(storyId, sam(), { kind: "check", ability: "dex", skill: "stealth" }).check!.dice).toEqual([15]);
    expect(vitalsNow(t.world, storyId, sam()).speed).toBe(30);
    expect(refusal(() => castSpell(t.world, storyId, { personId: sam(), spell: "Magic Missile", targets: [walter()] }, { writing: false }))).toBe("");
  });

  it("a world played Light leaves armour to the telling", async () => {
    setSetting(t.world, { mode: "light" });
    setSheet(t.world, sam(), { scores: plain, character: cls("wizard", 5), worn: { armor: "Chain Mail", shield: false } } as never);
    const storyId = await startStory(t);
    falls(15, 4);
    const roll = check(storyId, sam(), { kind: "check", ability: "dex", skill: "stealth" });
    expect(roll.check!.dice).toEqual([15]);
    expect(roll.check!.because.join(" ")).not.toContain("Chain Mail");
  });

  it("a name the Armor table lacks is refused when the sheet is saved", () => {
    expect(() => setSheet(t.world, sam(), { scores: plain, worn: { armor: "Coat of Feathers", shield: false } } as never)).toThrow('"Coat of Feathers" is not in the rule book\'s Armor table.');
  });

  it("no Rage is entered in Heavy armor, and one is in Medium", async () => {
    const barbarian = { scores: { ...plain, str: 16 }, proficiency: 2, vitals: vitals(30, 16, 9), attacks: [fists], character: cls("barbarian", 3) };
    setSheet(t.world, sam(), { ...barbarian, worn: { armor: "Chain Mail", shield: false } } as never);
    const storyId = await startStory(t, ["Walter Brask"]);
    expect(refusal(() => useFeature(t.world, storyId, { personId: sam(), action: "rage" }, { writing: false }))).toContain("They wear Chain Mail, and a Rage is not entered in Heavy armor.");
    setSheet(t.world, sam(), { ...barbarian, worn: { armor: "Hide Armor", shield: true } } as never);
    expect(refusal(() => useFeature(t.world, storyId, { personId: sam(), action: "rage" }, { writing: false }))).toBe("");
  });

  it("a Monk strikes with a bare hand as a Bonus Action, and not with a Shield on their arm", async () => {
    const strike = { name: "Unarmed Strike", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Bludgeoning" as const }], rider: "" };
    const monk = { scores: { ...plain, dex: 16 }, proficiency: 2, vitals: vitals(30, 13, 9), attacks: [strike], character: cls("monk", 1) };
    const blow = (storyId: number): DiceRoll => attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Unarmed Strike" }, { writing: false });
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);

    // Bare of armour: 10 on the die and their 5, and a second strike for the Bonus Action.
    setSheet(t.world, sam(), monk as never);
    let storyId = await startStory(t, ["Walter Brask"]);
    falls();
    await say(storyId, "This comes to blows: against Walter Brask; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    expect(blow(storyId).total).toBe(15);
    expect(blow(storyId).spends!.costs).toEqual(["bonus"]);

    // With a Shield: the Unarmed Strike everyone has (Strength 10 and the Proficiency Bonus), and no second one.
    setSheet(t.world, sam(), { ...monk, worn: { armor: "", shield: true } } as never);
    storyId = await startStory(t, ["Walter Brask"]);
    await say(storyId, "This comes to blows: against Walter Brask; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    const first = blow(storyId);
    expect(first.total).toBe(12);
    expect(first.attack!.damage.map((d) => d.total)).toEqual([1]);
    expect(refusal(() => blow(storyId))).toBe("Sam Calloway: They wear a Shield, and Martial Arts gives no Unarmed Strike as a Bonus Action in armor or with a Shield.");
  });

  it("Mage Armor is for someone who wears no armor", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), casting, character: cls("wizard", 5) } as never);
    setSheet(t.world, sarah(), { scores: plain, vitals: vitals(20, 11, 1), worn: { armor: "Leather Armor", shield: false } } as never);
    const storyId = await startStory(t, ["Sarah"]);
    expect(refusal(() => castSpell(t.world, storyId, { personId: sam(), spell: "Mage Armor", targets: [sarah()] }, { writing: false }))).toBe("Sarah wears Leather Armor, and Mage Armor is for someone who wears no armor.");
    // A Shield is no armour, and neither is nothing.
    setSheet(t.world, sarah(), { scores: plain, vitals: vitals(20, 11, 1), worn: { armor: "", shield: true } } as never);
    expect(refusal(() => castSpell(t.world, storyId, { personId: sam(), spell: "Mage Armor", targets: [sarah()] }, { writing: false }))).toBe("");
  });
});
