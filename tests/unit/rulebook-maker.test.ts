// Making a character step by step. What the code writes out of the book's
// tables is held against those tables, what it reads from the book's text is
// read for every class and background, and whole characters are made and
// their numbers checked by hand against the book's sums.

import { describe, expect, it } from "vitest";
import type { ArmorEntry, BackgroundEntry, ClassEntry, RuleBlock, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { sheetFromClass } from "../../src/shared/rulebook-character.ts";
import {
  CANTRIPS,
  POINTS,
  POINT_COSTS,
  PREPARED,
  gearOf,
  isMonkWeapon,
  makeCharacter,
  makerPlan,
  pointsSpent,
  proficientWith,
  readStartingEquipment,
  scoresProblem,
  startChoices,
  type MakerBook,
  type MakerChoices,
} from "../../src/shared/rulebook-maker.ts";
import { CASTER_CLASSES } from "../../src/shared/rulebook-spells.ts";
import { srd } from "../../src/server/rulebook/library.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string => JSON.stringify(blocksOf(id)).replace(/\u2019/g, "'");
type RuleTable = Extract<RuleBlock, { type: "table" }>;
const tableIn = (id: string, title: RegExp): RuleTable =>
  blocksOf(id).find((b): b is RuleTable => b.type === "table" && title.test(b.title ?? "")) ?? fail(`No table ${title} in ${id}.`);

const classes = book.ofKind("class") as ClassEntry[];
const backgrounds = book.ofKind("background") as BackgroundEntry[];
const speciesAll = book.ofKind("species") as SpeciesEntry[];
const tables: MakerBook = {
  armor: book.ofKind("armor") as ArmorEntry[],
  weapons: book.ofKind("weapon") as WeaponEntry[],
  spells: book.ofKind("spell") as SpellEntry[],
};
const cls = (name: string): ClassEntry => classes.find((c) => c.name === name) ?? fail(`no class ${name}`);
const background = (name: string): BackgroundEntry => backgrounds.find((b) => b.name === name) ?? fail(`no background ${name}`);
const species = (name: string): SpeciesEntry => speciesAll.find((s) => s.name === name) ?? fail(`no species ${name}`);
const weapon = (name: string): WeaponEntry => tables.weapons.find((w) => w.name === name) ?? fail(`no weapon ${name}`);

const STEP3 = "character-creation/create-your-character/step-3-ability-scores";

/** Where each spellcasting class's Features table is printed. */
const TABLE_AT: Record<string, string> = {
  bard: "classes/bard/bard-class-features/level-1-bardic-inspiration",
  cleric: "classes/cleric/cleric-class-features/level-1-spellcasting",
  druid: "classes/druid/druid-class-features/level-1-spellcasting",
  paladin: "classes/paladin/paladin-class-features/level-1-lay-on-hands",
  ranger: "classes/ranger/ranger-class-features/level-1-spellcasting",
  sorcerer: "classes/sorcerer/sorcerer-class-features/level-1-spellcasting",
  warlock: "classes/warlock/warlock-class-features/level-1-eldritch-invocations",
  wizard: "classes/wizard/wizard-class-features/level-1-spellcasting",
};

describe("the book's tables and sentences", () => {
  it("Ability Score Point Costs is the book's, and there are 27 points", () => {
    const table = tableIn(`${STEP3}/generate-your-scores`, /^Ability Score Point Costs$/);
    expect(Object.fromEntries(table.rows.map((r) => [Number(r[0]), Number(r[1])]))).toEqual(POINT_COSTS);
    expect(words(`${STEP3}/generate-your-scores`)).toContain(`You have ${POINTS} points to spend on your ability scores.`);
    expect(words(`${STEP3}/generate-your-scores`)).toContain("Use the following six scores for your abilities: 15, 14, 13, 12, 10, 8.");
    expect(words(`${STEP3}/generate-your-scores`)).toContain("Roll four d6s and record the total of the highest three dice.");
    // The book's own example.
    expect(words(`${STEP3}/generate-your-scores`)).toContain("a score of 14 costs 7 of your 27 points");
    expect(POINT_COSTS[14]).toBe(7);
  });

  it("has the sentences the raises follow", () => {
    expect(words(`${STEP3}/adjust-ability-scores`)).toContain(
      "increase one of those scores by 2 and a different one by 1, or increase all three by 1. None of these increases can raise a score above 20.",
    );
    expect(words("feats/feat-descriptions/general-feats/ability-score-improvement")).toContain(
      "Increase one ability score of your choice by 2, or increase two ability scores of your choice by 1. This feat can't increase an ability score above 20.",
    );
    expect(words("feats/feat-descriptions/origin-feats/alert")).toContain("When you roll Initiative, you can add your Proficiency Bonus to the roll.");
  });

  it("Cantrips and Prepared Spells are each class's own columns, level by level", () => {
    expect(Object.keys(PREPARED).sort()).toEqual(Object.keys(CASTER_CLASSES).sort());
    for (const classId of Object.keys(TABLE_AT)) {
      const table = tableIn(TABLE_AT[classId]!, /Features$/);
      expect(table.rows).toHaveLength(20);
      const prepared = table.columns.indexOf("Prepared Spells");
      const cantrips = table.columns.indexOf("Cantrips");
      expect(prepared, classId).toBeGreaterThan(0);
      expect(table.rows.map((r) => Number(r[prepared])), classId).toEqual(PREPARED[classId]);
      if (cantrips < 0) expect(CANTRIPS[classId], classId).toBeUndefined();
      else expect(table.rows.map((r) => Number(r[cantrips])), classId).toEqual(CANTRIPS[classId]);
    }
  });
});

describe("starting equipment, read from the book's own lines", () => {
  const gear = (text: string, key: string) => gearOf(readStartingEquipment(text).find((o) => o.key === key)!.items, tables);
  const named = (g: ReturnType<typeof gearOf>) => ({
    armor: g.armor?.name ?? null,
    shield: g.shield !== null,
    weapons: g.weapons.map((w) => (w.count > 1 ? `${w.count} ${w.weapon.name}` : w.weapon.name)),
  });

  it("reads every class's choices, and the last of each is gold alone", () => {
    for (const c of classes) {
      const options = readStartingEquipment(c.coreTraits["Starting Equipment"] ?? "");
      expect(options.map((o) => o.key), c.name).toEqual(c.name === "Fighter" ? ["A", "B", "C"] : ["A", "B"]);
      const last = options.at(-1)!;
      expect(last.items, c.name).toEqual([]);
      expect(last.gold, c.name).toBeGreaterThan(0);
      for (const o of options.slice(0, -1)) expect(o.gold, c.name).toBeGreaterThan(0);
    }
    expect(readStartingEquipment(cls("Barbarian").coreTraits["Starting Equipment"]!)).toEqual([
      { key: "A", items: ["Greataxe", "4 Handaxes", "Explorer's Pack"], gold: 15, text: "Greataxe, 4 Handaxes, Explorer's Pack, and 15 GP" },
      { key: "B", items: [], gold: 75, text: "75 GP" },
    ]);
  });

  it("finds the armour, the Shield and the weapons of each class's first choice", () => {
    const first = (name: string) => named(gear(cls(name).coreTraits["Starting Equipment"]!, "A"));
    expect(first("Barbarian")).toEqual({ armor: null, shield: false, weapons: ["Greataxe", "4 Handaxe"] });
    expect(first("Bard")).toEqual({ armor: "Leather Armor", shield: false, weapons: ["2 Dagger"] });
    expect(first("Cleric")).toEqual({ armor: "Chain Shirt", shield: true, weapons: ["Mace"] });
    expect(first("Druid")).toEqual({ armor: "Leather Armor", shield: true, weapons: ["Sickle", "Quarterstaff"] });
    expect(first("Fighter")).toEqual({ armor: "Chain Mail", shield: false, weapons: ["Greatsword", "Flail", "8 Javelin"] });
    expect(first("Monk")).toEqual({ armor: null, shield: false, weapons: ["Spear", "5 Dagger"] });
    expect(first("Paladin")).toEqual({ armor: "Chain Mail", shield: true, weapons: ["Longsword", "6 Javelin"] });
    expect(first("Ranger")).toEqual({ armor: "Studded Leather Armor", shield: false, weapons: ["Scimitar", "Shortsword", "Longbow"] });
    expect(first("Rogue")).toEqual({ armor: "Leather Armor", shield: false, weapons: ["2 Dagger", "Shortsword", "Shortbow"] });
    expect(first("Sorcerer")).toEqual({ armor: null, shield: false, weapons: ["Spear", "2 Dagger"] });
    expect(first("Warlock")).toEqual({ armor: "Leather Armor", shield: false, weapons: ["Sickle", "2 Dagger"] });
    expect(first("Wizard")).toEqual({ armor: null, shield: false, weapons: ["2 Dagger", "Quarterstaff"] });
    expect(named(gear(cls("Fighter").coreTraits["Starting Equipment"]!, "B"))).toEqual({
      armor: "Studded Leather Armor",
      shield: false,
      weapons: ["Scimitar", "Shortsword", "Longbow"],
    });
    // Nothing that is armour or a weapon is left among the rest.
    for (const c of classes) {
      for (const o of readStartingEquipment(c.coreTraits["Starting Equipment"]!)) {
        for (const item of gearOf(o.items, tables).other) {
          const bare = item.replace(/^\d+\s+/, "");
          expect([...tables.armor, ...tables.weapons].some((e) => e.name === bare || `${e.name}s` === bare), `${c.name}: ${item}`).toBe(false);
        }
      }
    }
  });

  it("finds the weapons a background's equipment holds", () => {
    const first = (name: string) => named(gear(background(name).equipment, "A"));
    expect(first("Acolyte")).toEqual({ armor: null, shield: false, weapons: [] });
    expect(first("Criminal")).toEqual({ armor: null, shield: false, weapons: ["2 Dagger"] });
    expect(first("Sage")).toEqual({ armor: null, shield: false, weapons: ["Quarterstaff"] });
    expect(first("Soldier")).toEqual({ armor: null, shield: false, weapons: ["Spear", "Shortbow"] });
    expect(readStartingEquipment(background("Soldier").equipment)[0]).toMatchObject({ gold: 14 });
    expect(gear(background("Soldier").equipment, "A").other).toEqual(["20 Arrows", "Gaming Set (same as above)", "Healer's Kit", "Quiver", "Traveler's Clothes"]);
  });

  it("knows which weapons a class is proficient with, from the class's own line", () => {
    const lines = new Set(classes.map((c) => c.coreTraits["Weapon Proficiencies"]!.replace(/\u2019/g, "'")));
    expect([...lines].sort()).toEqual([
      "Simple and Martial weapons",
      "Simple weapons",
      "Simple weapons and Martial weapons that have the Finesse or Light property",
      "Simple weapons and Martial weapons that have the Light property",
    ]);
    const can = (c: string, w: string) => proficientWith(cls(c), weapon(w));
    expect([can("Fighter", "Dagger"), can("Fighter", "Longbow"), can("Fighter", "Greatsword")]).toEqual([true, true, true]);
    expect([can("Wizard", "Dagger"), can("Wizard", "Quarterstaff"), can("Wizard", "Longsword"), can("Wizard", "Shortsword")]).toEqual([true, true, false, false]);
    // A Rogue: Finesse or Light. A Rapier is Finesse alone, a Longsword neither, a Longbow neither.
    expect([can("Rogue", "Shortsword"), can("Rogue", "Rapier"), can("Rogue", "Longsword"), can("Rogue", "Longbow"), can("Rogue", "Shortbow")]).toEqual([true, true, false, false, true]);
    // A Monk: Light alone.
    expect([can("Monk", "Shortsword"), can("Monk", "Rapier"), can("Monk", "Spear")]).toEqual([true, false, true]);
  });
});

describe("six scores, three ways", () => {
  const s = (str: number, dex: number, con: number, int: number, wis: number, cha: number) => ({ str, dex, con, int, wis, cha });

  it("holds the Standard Array to its six numbers, one to an ability", () => {
    expect(scoresProblem("array", s(15, 14, 13, 12, 10, 8))).toBe("");
    expect(scoresProblem("array", s(8, 10, 12, 13, 14, 15))).toBe("");
    expect(scoresProblem("array", s(15, 15, 13, 12, 10, 8))).toMatch(/each of them goes to one ability/);
  });

  it("counts Point Cost by the book's table and stops at 27", () => {
    expect(pointsSpent(s(15, 15, 15, 8, 8, 8))).toBe(27);
    expect(scoresProblem("points", s(15, 15, 15, 8, 8, 8))).toBe("");
    expect(pointsSpent(s(15, 14, 13, 12, 10, 8))).toBe(27);
    expect(scoresProblem("points", s(15, 15, 15, 9, 8, 8))).toBe("Those scores cost 28 points, and the book gives 27.");
    expect(scoresProblem("points", s(16, 8, 8, 8, 8, 8))).toBe("With Point Cost, each score is from 8 to 15.");
    // Spending fewer is nobody's business.
    expect(scoresProblem("points", s(8, 8, 8, 8, 8, 8))).toBe("");
  });

  it("takes rolled scores from 3 to 18", () => {
    expect(scoresProblem("own", s(18, 3, 11, 12, 17, 9))).toBe("");
    expect(scoresProblem("own", s(19, 3, 11, 12, 17, 9))).toBe("A rolled score is from 3 to 18.");
    expect(scoresProblem("own", s(10.5, 3, 11, 12, 17, 9))).toBe("Each score is a whole number.");
  });
});

describe("a character made step by step", () => {
  const make = (c: string, level: number, b: string | null, sp: string | null, change: (choices: MakerChoices) => void, full = true) => {
    const plan = makerPlan(cls(c), level, b ? background(b) : null, sp ? species(sp) : null, tables);
    const choices = startChoices(plan);
    change(choices);
    return { plan, ...makeCharacter(cls(c), level, b ? background(b) : null, sp ? species(sp) : null, choices, tables, { full }) };
  };

  it("a Fighter of level 1, a Soldier, a Human: every choice made, and a sheet ready for a fight", () => {
    const m = make("Fighter", 1, "Soldier", "Human", (c) => {
      c.raise = { pattern: "2-1", two: "str", one: "con" };
      c.classSkills = ["perception", "survival"];
      c.speciesSkill = "insight";
      c.tools = [["dice"]];
      c.equipment = ["A", "A"];
      c.picks = { style: ["archery"], masteries: ["weapon:greatsword", "weapon:javelin", "weapon:shortbow"] };
    });
    expect(m.problems).toEqual([]);
    expect(m.open).toEqual([]);
    // The book's suggestion for a Fighter is 15, 14, 13, 8, 10, 12; a Soldier raises Strength by 2 and Constitution by 1.
    expect(m.sheet.scores).toEqual({ str: 17, dex: 14, con: 14, int: 8, wis: 10, cha: 12 });
    expect(m.sheet.proficiency).toBe(2);
    expect(m.sheet.saves).toEqual(["str", "con"]);
    expect([...m.sheet.skills].sort()).toEqual(["athletics", "insight", "intimidation", "perception", "survival"]);
    expect(m.sheet.tools).toEqual(["dice"]);
    // Chain Mail is 16 whatever the Dexterity. A d10 and Constitution 14 at level 1 is 12.
    expect(m.sheet.vitals).toMatchObject({ ac: 16, hpMax: 12, initiative: 2, speed: 30, hitDice: { count: 1, die: 10 } });
    const attacks = Object.fromEntries((m.sheet.attacks ?? []).map((x) => [x.name, x]));
    expect(Object.keys(attacks)).toEqual(["Greatsword", "Flail", "Javelin", "Spear", "Shortbow"]);
    // Strength 17 is +3, and the Proficiency Bonus 2.
    expect(attacks.Greatsword).toMatchObject({ bonus: 5, damage: [{ count: 2, sides: 6, plus: 3, kind: "Slashing" }], reach: "melee" });
    expect(attacks.Javelin).toMatchObject({ bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Piercing" }], reach: "either" });
    // Dexterity 14 is +2, and the Archery style 2 more on the roll of a Ranged weapon, and of no other.
    expect(attacks.Shortbow).toMatchObject({ bonus: 6, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], reach: "ranged" });
    expect(m.left).toContain("The scores are the Standard Array, placed as the book suggests for a Fighter. Soldier raised Strength by 2 and Constitution by 1.");
    expect(m.left).toContain("Armor Class is 16 in Chain Mail. If their Dexterity changes, work it out again beside the Armor Class box.");
    expect(m.left).toContain("Their attacks are worked out from the book's weapon table and their scores: Greatsword, Flail, Javelin, Spear and Shortbow.");
    expect(m.left).toContain("A Soldier also has the feat Savage Attacker: once a turn, when they hit with a weapon, the app rolls the weapon's dice twice and the better roll stands.");
    expect(m.left.find((l) => l.startsWith("They also carry"))).toBe(
      "They also carry 8 Javelins, Dungeoneer's Pack, 20 Arrows, Gaming Set (same as above), Healer's Kit, Quiver, Traveler's Clothes and 18 GP. A sheet keeps no list of belongings: note what matters on their page.",
    );
    // The mastery property of each kind of weapon chosen is written on its attack, and on no other.
    expect(attacks.Greatsword!.rider).toContain("Mastery, Graze: A miss still deals damage equal to the ability modifier used");
    expect(attacks.Javelin!.rider).toContain("Mastery, Slow:");
    expect(attacks.Shortbow!.rider).toContain("Mastery, Vex:");
    expect(attacks.Flail!.rider).not.toContain("Mastery");
    expect(m.left).toContain("Fighting Style, Archery: 2 more on attack rolls with Ranged weapons. The steps add it to those attacks.");
    expect(m.left).toContain("Weapon Mastery: Greatsword (Graze), Javelin (Slow) and Shortbow (Vex). The app has each property happen when an attack with the weapon calls for it.");
    // No sentence is left that hands one of the made choices back.
    expect(m.left.join(" ")).not.toMatch(/chooses \d+ skills|Choose what they wear|proficient in one more skill/);
  });

  it("with nothing chosen yet it says what is still to choose, and the sheet is as the book starts it", () => {
    const m = make("Fighter", 1, "Soldier", "Human", () => {});
    expect(m.problems).toEqual([]);
    expect(m.open).toEqual([
      "Scores: a Soldier raises Strength, Dexterity and Constitution, one of them by 2 and another by 1, or all three by 1.",
      "Skills: 2 more skills from the class's list.",
      "Skills: the one a Human is proficient in besides.",
      "Weapon Mastery: 3 more to choose.",
      "Fighting Style: 1 more to choose.",
      "Tools: 1 more for Soldier.",
      "Equipment: Fighter's starting equipment, A, B or C.",
      "Equipment: Soldier's starting equipment, A or B.",
    ]);
    expect(m.left.slice(0, 8)).toEqual(m.open.map((line) => `Still to choose. ${line}`));
    const plain = sheetFromClass(cls("Fighter"), 1, background("Soldier"), species("Human"), { full: true }).sheet;
    expect(m.sheet).toEqual(plain);
  });

  it("a Wizard of level 3, a Sage, an Elf: Point Cost, Expertise among the Scholar's skills, and spells by the class's table", () => {
    const m = make("Wizard", 3, "Sage", "Elf", (c) => {
      c.method = "points";
      c.scores = { str: 8, dex: 14, con: 14, int: 15, wis: 12, cha: 8 };
      c.raise = { pattern: "1-1-1", two: null, one: null };
      c.classSkills = ["investigation", "insight"];
      c.speciesSkill = "perception";
      c.expertise = ["arcana"];
      c.equipment = ["A", "B"];
      c.cantrips = ["Fire Bolt", "Light", "Mage Hand"];
      // The spellbook of an Evoker of level 3: ten spells from the class, two of them of level 2, and two Evocation spells for free.
      c.spellbook = ["Magic Missile", "Shield", "Mage Armor", "Detect Magic", "Sleep", "Feather Fall", "Identify", "Thunderwave", "Misty Step", "Web", "Scorching Ray", "Shatter"];
      c.spells = ["Magic Missile", "Shield", "Mage Armor", "Detect Magic", "Misty Step", "Scorching Ray"];
      c.subclass = true;
    });
    expect(m.plan.spells).toMatchObject({ ability: "int", cantrips: 3, prepared: 6, maxLevel: 2 });
    expect(m.plan.expertise).toEqual({ count: 1, among: ["arcana", "history", "investigation", "medicine", "nature", "religion"] });
    expect(m.problems).toEqual([]);
    expect(m.open).toEqual([]);
    // 8, 14, 14, 15, 12, 8 costs 0 + 7 + 7 + 9 + 4 + 0 = 27. A Sage raises Constitution, Intelligence and Wisdom.
    expect(m.sheet.scores).toEqual({ str: 8, dex: 14, con: 15, int: 16, wis: 13, cha: 8 });
    expect(m.left[0]).toBe("The scores were bought with 27 of the book's 27 points. Sage raised Constitution by 1, Intelligence by 1 and Wisdom by 1.");
    expect(m.sheet.expertise).toEqual(["arcana"]);
    expect([...m.sheet.skills].sort()).toEqual(["arcana", "history", "insight", "investigation", "perception"]);
    expect(m.sheet.casting).toMatchObject({ ability: "int", level: 3, slots: [4, 2, 0, 0, 0, 0, 0, 0, 0] });
    expect(m.sheet.casting!.spells.map((x) => x.name)).toEqual(["Fire Bolt", "Light", "Mage Hand", "Detect Magic", "Mage Armor", "Magic Missile", "Shield", "Misty Step", "Scorching Ray"]);
    // No armour: 10 and Dexterity 14. A d6 at three levels with Constitution 15: 6 + 4 + 4, and 2 more at each.
    expect(m.sheet.vitals).toMatchObject({ ac: 12, hpMax: 20 });
    expect((m.sheet.attacks ?? []).map((x) => x.name)).toEqual(["Dagger", "Quarterstaff"]);
    expect(m.left).toContain("A Sage also has the feat Magic Initiate (Wizard). Its two cantrips and its level 1 spell are chosen in the steps, or on the sheet under Class and level.");
  });

  it("a Rogue who is a Criminal has Alert: the Proficiency Bonus is in their Initiative", () => {
    const m = make("Rogue", 5, "Criminal", "Halfling", (c) => {
      c.raise = { pattern: "2-1", two: "dex", one: "con" };
      c.improvements = [["dex", "dex"]];
      c.classSkills = ["acrobatics", "deception", "perception", "persuasion"];
      c.expertise = ["stealth", "perception"];
      c.equipment = ["A", "A"];
      c.subclass = true;
      c.picks = { masteries: ["weapon:dagger", "weapon:shortbow"] };
    });
    expect(m.plan.improvements).toEqual([4]);
    expect(m.problems).toEqual([]);
    expect(m.open).toEqual([]);
    // 15 + 2 from the background + 2 from the improvement of level 4.
    expect(m.sheet.scores.dex).toBe(19);
    expect(m.left[0]).toBe("The scores are the Standard Array, placed as the book suggests for a Rogue. Criminal raised Dexterity by 2 and Constitution by 1. Ability Score Improvements raised Dexterity by 2.");
    // Dexterity 19 is +4, and the Proficiency Bonus at level 5 is 3.
    expect(m.sheet.vitals).toMatchObject({ initiative: 7, ac: 15 });
    expect(m.left).toContain("Initiative is +7: the Dexterity modifier, and the Proficiency Bonus from a Criminal's feat, Alert.");
    expect(m.sheet.tools).toEqual(["thieves-tools"]);
    expect(m.sheet.expertise.sort()).toEqual(["perception", "stealth"]);
    // A Dagger is Finesse: the better of Strength and Dexterity. Two lots of Daggers are one attack.
    const dagger = m.sheet.attacks!.find((x) => x.name === "Dagger")!;
    expect(dagger).toMatchObject({ bonus: 7, damage: [{ count: 1, sides: 4, plus: 4, kind: "Piercing" }] });
    expect(m.sheet.attacks!.map((x) => x.name)).toEqual(["Dagger", "Shortsword", "Shortbow"]);
    expect(m.sheet.features).toEqual(expect.arrayContaining(["luck"]));
  });

  it("places the Ability Score Improvements of the levels gained, and says how many points are still to place", () => {
    const m = make("Fighter", 8, null, null, (c) => {
      c.improvements = [["str", "str"], ["con", null]];
    });
    expect(m.plan.improvements).toEqual([4, 6, 8]);
    expect(m.sheet.scores).toMatchObject({ str: 17, con: 14 });
    expect(m.open[0]).toBe(
      "Scores: 3 points of 3 Ability Score Improvements (level 4, level 6 and level 8) are not placed. Each improvement raises one score by 2 or two scores by 1, or is traded for another feat.",
    );
    // Hit Points follow the Constitution the improvements gave.
    expect(m.sheet.vitals!.hpMax).toBe(10 + 7 * 6 + 8 * 2);
  });

  it("a Fighter of level 3 can say their subclass is the Champion", () => {
    const champion = make("Fighter", 3, null, null, (c) => {
      c.subclass = true;
    });
    expect(champion.plan.subclass).toEqual({ id: "subclass:champion", name: "Champion" });
    expect(champion.sheet.features).toEqual(expect.arrayContaining(["remarkable-athlete", "improved-critical"]));
    const not = make("Fighter", 3, null, null, () => {});
    expect(not.sheet.features ?? []).not.toContain("improved-critical");
    expect(make("Fighter", 2, null, null, () => {}).plan.subclass).toBeNull();
    expect(make("Fighter", 15, null, null, (c) => (c.subclass = true)).sheet.features).toContain("superior-critical");
  });

  it("names every choice that goes against the book, and leaves it off the sheet", () => {
    const m = make("Wizard", 1, "Sage", "Elf", (c) => {
      c.scores = { str: 15, dex: 15, con: 13, int: 12, wis: 10, cha: 8 };
      c.raise = { pattern: "2-1", two: "int", one: "int" };
      c.classSkills = ["arcana", "stealth"];
      c.speciesSkill = "athletics";
      c.equipment = ["D", null];
      c.cantrips = ["Fire Bolt", "Light", "Mage Hand", "Mending"];
      c.spells = ["Fireball"];
    });
    expect(m.problems).toEqual([
      "The Standard Array is 15, 14, 13, 12, 10 and 8: each of them goes to one ability.",
      "Sage raises one of Constitution, Intelligence or Wisdom by 2 and a different one of them by 1.",
      "Arcana and Stealth cannot be chosen as a skill of a Wizard here: it is not on the class's list, or the background gives it already.",
      "An Elf is proficient in one of Insight, Perception or Survival.",
      "Wizard's starting equipment is A or B.",
      "Fireball is not on a Wizard's spell list at a level they can cast (up to level 1).",
    ]);
    // What was refused is not on the sheet: the scores fall back to the book's suggestion.
    expect(m.sheet.scores).toEqual({ str: 8, dex: 12, con: 13, int: 15, wis: 14, cha: 10 });
    expect([...m.sheet.skills].sort()).toEqual(["arcana", "history"]);
    expect(m.sheet.casting!.spells).toEqual([]);

    const tooMany = make("Wizard", 1, null, null, (c) => {
      c.cantrips = ["Fire Bolt", "Light", "Mage Hand", "Mending"];
    });
    expect(tooMany.problems).toEqual(["A Wizard of level 1 knows 3 cantrips, and 4 are ticked."]);
    const tooHigh = make("Fighter", 4, "Soldier", null, (c) => {
      c.method = "own";
      c.scores = { str: 18, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
      c.raise = { pattern: "2-1", two: "str", one: "con" };
      c.improvements = [["str", "str"]];
    });
    expect(tooHigh.problems).toEqual(["No score can be raised above 20: Strength would be."]);
    expect(tooHigh.scores.str).toBe(20);
  });

  it("Unarmored Defense stays under no armour: a Shield adds to a Barbarian's and ends a Monk's", () => {
    const shield = tables.armor.find((a) => a.name === "Shield")!;
    const scores = { str: 10, dex: 14, con: 16, int: 10, wis: 16, cha: 10 };
    const ac = (name: string, held: boolean) =>
      sheetFromClass(cls(name), 1, null, null, { full: true, made: { scores: { final: scores, words: "" }, worn: { armor: null, shield: held ? shield : null } } }).sheet.vitals!.ac;
    // 10 + Dexterity 2 + Constitution 3, and 2 more with the Shield.
    expect([ac("Barbarian", false), ac("Barbarian", true)]).toEqual([15, 17]);
    // 10 + Dexterity 2 + Wisdom 3; with a Shield only 10 + 2 + 2.
    expect([ac("Monk", false), ac("Monk", true)]).toEqual([15, 14]);
    expect([ac("Wizard", false), ac("Wizard", true)]).toEqual([12, 14]);
  });

  it("a Monk's weapons and Unarmed Strike follow Martial Arts", () => {
    expect(words("classes/monk/monk-class-features/level-1-martial-arts")).toContain("You can roll 1d6 in place of the normal damage of your Unarmed Strike or Monk weapons.");
    expect(words("classes/monk/monk-class-features/level-1-martial-arts")).toContain(
      "You can use your Dexterity modifier instead of your Strength modifier for the attack and damage rolls of your Unarmed Strikes and Monk weapons.",
    );
    expect([isMonkWeapon(weapon("Spear")), isMonkWeapon(weapon("Shortsword")), isMonkWeapon(weapon("Longsword")), isMonkWeapon(weapon("Shortbow"))]).toEqual([true, true, false, false]);
    const m = make("Monk", 5, null, null, (c) => {
      c.equipment = ["A"];
    });
    // The book's suggestion for a Monk: Strength 12, Dexterity 15, Wisdom 14. Level 5: Proficiency Bonus 3, a d8.
    const attacks = Object.fromEntries(m.sheet.attacks!.map((x) => [x.name, x]));
    expect(Object.keys(attacks)).toEqual(["Spear", "Dagger", "Unarmed Strike"]);
    expect(attacks.Spear).toMatchObject({ bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Piercing" }] });
    expect(attacks.Dagger).toMatchObject({ bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Piercing" }] });
    expect(attacks["Unarmed Strike"]).toMatchObject({ bonus: 5, reach: "melee", damage: [{ count: 1, sides: 8, plus: 2, kind: "Bludgeoning" }] });
    // 10 + Dexterity 2 + Wisdom 2.
    expect(m.sheet.vitals!.ac).toBe(14);
    // The line that asks for the Unarmed Strike by hand is gone, because it is there.
    expect(m.left.join(" ")).not.toContain("Add it by hand under Attacks");
    expect(sheetFromClass(cls("Monk"), 5, null, null, { full: true }).left.join(" ")).toContain("Add it by hand under Attacks: +5 to hit, 1d8 + 2 Bludgeoning.");
    // At level 1 the die is a d6: a Dagger's d4 grows, a Spear's d6 stays.
    const first = make("Monk", 1, null, null, (c) => (c.equipment = ["A"]));
    expect(first.sheet.attacks!.map((x) => x.damage[0]!.sides)).toEqual([6, 6, 6]);
    // Another class's Dagger is a Dagger.
    expect(make("Sorcerer", 1, null, null, (c) => (c.equipment = ["A"])).sheet.attacks!.map((x) => [x.name, x.damage[0]!.sides])).toEqual([["Spear", 6], ["Dagger", 4]]);
  });

  it("a Barbarian and a Monk of level 20 have their last feature in their scores", () => {
    expect(words("classes/barbarian/barbarian-class-features/level-20-primal-champion")).toContain("Your Strength and Constitution scores increase by 4, to a maximum of 25.");
    expect(words("classes/monk/monk-class-features/level-20-body-and-mind")).toContain("Your Dexterity and Wisdom scores increase by 4, to a maximum of 25.");
    const b = make("Barbarian", 20, null, null, (c) => {
      c.improvements = [["str", "str"], ["str", "str"], ["str", "con"], ["con", "con"]];
    });
    // Level 19 is an Epic Boon, not an Ability Score Improvement.
    expect(b.plan.improvements).toEqual([4, 8, 12, 16]);
    // Strength 15 + 5 = 20, then 24. Constitution 14 + 3 = 17, then 21.
    expect(b.sheet.scores).toMatchObject({ str: 24, con: 21 });
    expect(b.left.find((l) => l.startsWith("The scores"))).toBe(
      "The scores are the Standard Array, placed as the book suggests for a Barbarian. Ability Score Improvements raised Strength by 5 and Constitution by 3. Primal Champion raised Strength and Constitution by 4 each, to 25 at most.",
    );
    expect(b.left.join(" ")).not.toContain("That is not added here");
    // Strength 20 at the cap already: 4 more is 24, and one that would pass 25 stops there.
    const m = make("Monk", 20, null, null, (c) => {
      c.method = "own";
      c.scores = { str: 10, dex: 18, con: 12, int: 10, wis: 18, cha: 10 };
      c.improvements = [["dex", "dex"], ["wis", "wis"], ["dex", null], [null, null]];
    });
    expect(m.problems).toEqual(["No score can be raised above 20: Dexterity would be."]);
    expect(m.sheet.scores).toMatchObject({ dex: 24, wis: 24 });
    expect(make("Barbarian", 19, null, null, () => {}).sheet.scores.str).toBe(15);
  });

  it("in a world played Light it makes the same choices and keeps no fight", () => {
    const m = make(
      "Bard",
      2,
      "Acolyte",
      "Human",
      (c) => {
        c.raise = { pattern: "1-1-1", two: null, one: null };
        c.classSkills = ["deception", "performance", "persuasion"];
        c.speciesSkill = "stealth";
        c.expertise = ["performance", "persuasion"];
        c.tools = [["drum", "bagpipes", "lute"]];
        c.equipment = ["A", "A"];
        c.cantrips = ["Vicious Mockery", "Light"];
        c.spells = ["Healing Word", "Charm Person", "Sleep", "Thunderwave", "Faerie Fire"];
      },
      false,
    );
    expect(m.problems).toEqual([]);
    expect(m.open).toEqual([]);
    expect(m.sheet.vitals).toBeUndefined();
    expect(m.sheet.attacks).toBeUndefined();
    expect(m.sheet.casting).toBeUndefined();
    expect([...m.sheet.skills].sort()).toEqual(["deception", "insight", "performance", "persuasion", "religion", "stealth"]);
    expect(m.sheet.expertise.sort()).toEqual(["performance", "persuasion"]);
    expect([...m.sheet.tools].sort()).toEqual(["bagpipes", "calligraphers-supplies", "drum", "lute"]);
    expect(m.sheet.features).toEqual(["jack-of-all-trades"]);
    // Equipment and spells are not asked for where the sheet keeps neither.
    const bare = make("Bard", 2, "Acolyte", "Human", () => {}, false);
    expect(bare.open.join(" ")).not.toMatch(/Equipment|Spells/);
    expect(make("Bard", 2, "Acolyte", "Human", () => {}).open.join(" ")).toMatch(/Equipment.*Spells/);
  });

  it("every class at every level, with any background, gives a plan and a sheet without a hitch", () => {
    for (const c of classes) {
      for (const level of [1, 3, 5, 11, 20]) {
        for (const b of [null, ...backgrounds]) {
          const plan = makerPlan(c, level, b, species("Dwarf"), tables);
          const made = makeCharacter(c, level, b, species("Dwarf"), startChoices(plan), tables, { full: true });
          expect(made.problems, `${c.name} ${level}`).toEqual([]);
          expect(plan.equipment.length, c.name).toBe(b ? 2 : 1);
          if (plan.spells) {
            expect(plan.spells.list.length, `${c.name} ${level}`).toBeGreaterThan(plan.spells.prepared);
            expect(plan.spells.maxLevel, `${c.name} ${level}`).toBeGreaterThan(0);
          }
        }
      }
    }
  });
});
