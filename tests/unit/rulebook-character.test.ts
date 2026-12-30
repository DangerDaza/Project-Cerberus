// A sheet started the way the rule book makes a character. Everything the
// code says a class, a background or a species gives is held against the
// book's own data here.

import { describe, expect, it } from "vitest";
import { ABILITIES, ABILITY_NAME, SKILLS, TOOLS } from "../../src/shared/rulebook-play.ts";
import type { Ability, BackgroundEntry, ClassEntry, SpeciesEntry } from "../../src/shared/rulebook.ts";
import {
  CLASS_EXTRAS,
  LEVEL_MAX,
  LEVEL_MIN,
  SPECIES_SKILLS,
  STANDARD_ARRAY,
  STANDARD_ARRAY_BY_CLASS,
  classKey,
  proficiencyAtLevel,
  readSaves,
  readSkillChoice,
  readSkills,
  readToolGift,
  sheetFromClass,
  startedFrom,
} from "../../src/shared/rulebook-character.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { checkSheet } from "../../src/server/rulebook/light.ts";

const book = srd();
const classes = book.ofKind("class") as ClassEntry[];
const backgrounds = book.ofKind("background") as BackgroundEntry[];
const species = book.ofKind("species") as SpeciesEntry[];
const cls = (name: string): ClassEntry => classes.find((c) => c.name === name) ?? fail(`no class ${name}`);
const background = (name: string): BackgroundEntry => backgrounds.find((b) => b.name === name) ?? fail(`no background ${name}`);
const kind = (name: string): SpeciesEntry => species.find((s) => s.name === name) ?? fail(`no species ${name}`);
function fail(what: string): never {
  throw new Error(`The rule book has ${what}.`);
}
/** Everything a section says, as one string. */
const words = (id: string): string => {
  const view = book.section(id);
  if (!view) throw new Error(`The rule book has no section ${id}.`);
  return JSON.stringify(view.section.blocks);
};
const table = (id: string, title: string): { columns: string[]; rows: string[][] } => {
  const found = book.section(id)?.section.blocks.find((b) => b.type === "table" && b.title === title);
  if (!found || found.type !== "table") throw new Error(`No table ${title} in ${id}.`);
  return found;
};

describe("the book's numbers for making a character", () => {
  it("gives the Proficiency Bonus of every level as the Character Advancement table has it", () => {
    const rows = table("character-creation/level-advancement", "Character Advancement").rows;
    expect(rows).toHaveLength(20);
    for (const [level, , bonus] of rows) expect(`+${proficiencyAtLevel(Number(level))}`).toBe(bonus);
    expect(proficiencyAtLevel(0)).toBe(2);
    expect(proficiencyAtLevel(99)).toBe(6);
  });

  it("has the Standard Array, and where the book suggests each class puts it", () => {
    expect(words("character-creation/create-your-character/step-3-ability-scores/generate-your-scores")).toContain(STANDARD_ARRAY.join(", "));
    const rows = table("character-creation/create-your-character/step-3-ability-scores/assign-ability-scores", "Standard Array by Class").rows;
    expect(rows.map((r) => r[0]).sort()).toEqual(classes.map((c) => c.name).sort());
    for (const [name, ...scores] of rows) {
      const ours = STANDARD_ARRAY_BY_CLASS[classKey(cls(name ?? ""))];
      expect(ours, name).toEqual(scores.map(Number));
      expect([...(ours ?? [])].sort((x, y) => y - x), name).toEqual([...STANDARD_ARRAY]);
    }
    expect(Object.keys(STANDARD_ARRAY_BY_CLASS).sort()).toEqual(classes.map(classKey).sort());
  });
});

describe("what the book prints for a class and a background", () => {
  it("reads every class's saving throws, skills and tools", () => {
    expect(classes).toHaveLength(12);
    for (const c of classes) {
      expect(readSaves(c.coreTraits["Saving Throw Proficiencies"] ?? ""), c.name).toHaveLength(2);
      const choice = readSkillChoice(c.coreTraits["Skill Proficiencies"] ?? "");
      expect(choice, c.name).toBeDefined();
      expect(choice!.count, c.name).toBeGreaterThanOrEqual(2);
      expect(choice!.from.length, c.name).toBeGreaterThan(choice!.count);
      expect(readToolGift(c.coreTraits["Tool Proficiencies"] ?? ""), c.name).toBeDefined();
    }
    expect(readSaves(cls("Wizard").coreTraits["Saving Throw Proficiencies"] ?? "")).toEqual(["int", "wis"]);
    expect(readSkillChoice(cls("Rogue").coreTraits["Skill Proficiencies"] ?? "")).toEqual({
      count: 4,
      from: ["acrobatics", "athletics", "deception", "insight", "intimidation", "investigation", "perception", "persuasion", "sleight-of-hand", "stealth"],
      any: false,
    });
    expect(readSkillChoice(cls("Bard").coreTraits["Skill Proficiencies"] ?? "")).toMatchObject({ count: 3, any: true, from: SKILLS.map((s) => s.id) });
    expect(readToolGift(cls("Rogue").coreTraits["Tool Proficiencies"] ?? "")).toEqual({ given: ["thieves-tools"], choose: null });
    expect(readToolGift(cls("Druid").coreTraits["Tool Proficiencies"] ?? "")).toEqual({ given: ["herbalism-kit"], choose: null });
    expect(readToolGift(cls("Fighter").coreTraits["Tool Proficiencies"] ?? "")).toEqual({ given: [], choose: null });
    expect(readToolGift(cls("Bard").coreTraits["Tool Proficiencies"] ?? "")).toEqual({ given: [], choose: { count: 3, groups: ["instrument"] } });
    expect(readToolGift(cls("Monk").coreTraits["Tool Proficiencies"] ?? "")).toEqual({ given: [], choose: { count: 1, groups: ["artisan", "instrument"] } });
  });

  it("reads every background's skills and tool", () => {
    expect(backgrounds.map((b) => b.name).sort()).toEqual(["Acolyte", "Criminal", "Sage", "Soldier"]);
    for (const b of backgrounds) {
      expect(readSkills(b.skillProficiencies), b.name).toHaveLength(2);
      expect(readToolGift(b.toolProficiency), b.name).toBeDefined();
      expect(b.abilityScores.map((n) => ABILITIES.find((x) => ABILITY_NAME[x] === n)).filter(Boolean), b.name).toHaveLength(3);
    }
    expect(readSkills(background("Criminal").skillProficiencies)).toEqual(["sleight-of-hand", "stealth"]);
    expect(readToolGift(background("Criminal").toolProficiency)).toEqual({ given: ["thieves-tools"], choose: null });
    expect(readToolGift(background("Acolyte").toolProficiency)).toEqual({ given: ["calligraphers-supplies"], choose: null });
    expect(readToolGift(background("Soldier").toolProficiency)).toEqual({ given: [], choose: { count: 1, groups: ["game"] } });
  });

  it("guesses at nothing it cannot read", () => {
    expect(readSkillChoice("Choose 2: Athletics, Juggling, or Religion")).toBeUndefined();
    expect(readSkillChoice("Any two you like")).toBeUndefined();
    expect(readToolGift("Choose one kind of Siege Engine")).toBeUndefined();
    expect(readToolGift("A Crowbar")).toBeUndefined();
    expect(readSaves("Luck and Pluck")).toEqual([]);
  });
});

describe("what a class gives later, said in the book inside a feature", () => {
  it("is written out for every class, and every line of it is in the book", () => {
    expect(Object.keys(CLASS_EXTRAS).sort()).toEqual(classes.map(classKey).sort());
    for (const extras of Object.values(CLASS_EXTRAS)) {
      for (const e of extras.expertise) expect(words(e.section)).toContain("Expertise");
      for (const s of [...extras.saves, ...extras.skills, ...extras.also]) expect(words(s.section)).toContain("proficien");
    }
    const rogue = "classes/rogue/rogue-class-features/level-1-expertise";
    expect(words(rogue)).toContain("Expertise in two of your skill proficiencies");
    expect(words(rogue)).toContain("At Rogue level 6, you gain Expertise in two more");
    const bard = "classes/bard/bard-class-features/level-2-expertise";
    expect(words(bard)).toContain("in two of your skill proficiencies");
    expect(words(bard)).toContain("At Bard level 9, you gain Expertise in two more");
    expect(words("classes/ranger/ranger-class-features/level-2-deft-explorer")).toContain("Choose one of your skill proficiencies with which you lack Expertise");
    expect(words("classes/ranger/ranger-class-features/level-9-expertise")).toContain("Choose two of your skill proficiencies with which you lack Expertise");
    expect(words("classes/wizard/wizard-class-features/level-2-scholar")).toContain("Arcana, History, Investigation, Medicine, Nature, or Religion");
    expect(words("classes/monk/monk-class-features/level-14-disciplined-survivor")).toContain("proficiency in all saving throws");
    expect(words("classes/rogue/rogue-class-features/level-15-slippery-mind")).toContain("proficiency in Wisdom and Charisma saving throws");
    expect(words("classes/barbarian/barbarian-class-features/level-3-primal-knowledge")).toContain("proficiency in another skill of your choice from the skill list available to Barbarians");
    expect(words("classes/bard/bard-subclass-college-of-lore/level-3-bonus-proficiencies")).toContain("proficiency with three skills of your choice");
  });

  it("leaves out nothing: no other feature of a class gives a proficiency or Expertise", () => {
    const named = new Set(Object.values(CLASS_EXTRAS).flatMap((x) => [...x.expertise, ...x.saves, ...x.skills, ...x.also].map((e) => e.section)));
    const gives = /(?:gain|have|grant you) (?:Expertise|proficiency) (?:in|with)|You (?:gain|have) Expertise/;
    // A weapon or a suit of armor is no business of a Light sheet.
    const notOurs = /weapon|armor|Shields?/i;
    const found = book.sections
      .filter((s) => s.id.startsWith("classes/"))
      .filter((s) => s.blocks.some((b) => b.type === "p" && b.text.split(/(?<=[.!?])\s+/).some((sentence) => gives.test(sentence) && !notOurs.test(sentence))))
      .map((s) => s.id);
    expect(found.length).toBeGreaterThan(5);
    expect(found.filter((id) => !named.has(id))).toEqual([]);
  });

  it("has the levels of every class's Ability Score Improvements as the book gives them", () => {
    for (const c of classes) {
      const key = classKey(c);
      const text = words(`classes/${key}/${key}-class-features/level-4-ability-score-improvement`);
      const again = /You gain this feature again at \w+ levels ([\d, and]+)\./.exec(text)?.[1] ?? "";
      const levels = [4, ...(again.match(/\d+/g) ?? []).map(Number)];
      expect(levels.length, c.name).toBeGreaterThanOrEqual(4);
      expect(CLASS_EXTRAS[key]?.improvements, c.name).toEqual(levels);
    }
  });

  it("knows the two species that give a skill, and that no other does", () => {
    expect(words(SPECIES_SKILLS.elf!.section)).toContain("You have proficiency in the Insight, Perception, or Survival skill");
    expect(words(SPECIES_SKILLS.human!.section)).toContain("You gain proficiency in one skill of your choice");
    expect(words(SPECIES_SKILLS.human!.section)).toContain("Skilled is recommended");
    expect(species).toHaveLength(9);
    const giving = species.filter((s) => /proficiency/.test(words(s.section))).map((s) => s.id.replace(/^species:/, ""));
    expect(giving.sort()).toEqual(Object.keys(SPECIES_SKILLS).sort());
  });
});

describe("a sheet started from a class, a level, a background and a species", () => {
  it("starts a Rogue of level 6, a Criminal and a Human, and says what is left to choose", () => {
    const { sheet, left } = sheetFromClass(cls("Rogue"), 6, background("Criminal"), kind("Human"));
    expect(sheet).toEqual({
      scores: { str: 12, dex: 15, con: 13, int: 14, wis: 10, cha: 8 },
      proficiency: 3,
      skills: ["sleight-of-hand", "stealth"],
      expertise: [],
      saves: ["dex", "int"],
      tools: ["thieves-tools"],
    });
    expect(left).toEqual([
      "The scores are the book's suggested Standard Array for a Rogue. A Criminal then raises Dexterity, Constitution and Intelligence: one of them by 2 and another by 1, or all three by 1, none above 20.",
      "By level 6 a Rogue has had 1 Ability Score Improvement. Each raises one score by 2 or two scores by 1, or is traded for another feat. The steps that make a character ask for each.",
      "A Rogue of level 6 chooses 4 skills from Acrobatics, Athletics, Deception, Insight, Intimidation, Investigation, Perception, Persuasion, Sleight of Hand and Stealth.",
      "A Human is also proficient in one more skill of their choice.",
      `A Human also chooses their size and one more Origin feat. It is asked on this sheet, under "Class and level".`,
      "A Rogue of level 6 has Expertise in 4 of their skills.",
      'A Rogue chooses a subclass at level 3. The rule book prints one, the Thief: "Make the choices step by step" takes it, and its features come with each level.',
      "Light keeps scores, proficiencies and the features that change a check or a saving throw. Whatever else a class gives, such as Hit Points and spells, is not here.",
    ]);
    expect(startedFrom(cls("Rogue"), 6, background("Criminal"), kind("Human"))).toBe("a level 6 Rogue, Criminal, Human");
    expect(startedFrom(cls("Rogue"), 6)).toBe("a level 6 Rogue");
  });

  it("adds what a class gains at a later level, and not before", () => {
    const saves = (name: string, level: number): Ability[] => sheetFromClass(cls(name), level).sheet.saves;
    expect(saves("Monk", 13)).toEqual(["str", "dex"]);
    expect(saves("Monk", 14)).toEqual([...ABILITIES]);
    expect(saves("Rogue", 14)).toEqual(["dex", "int"]);
    expect(saves("Rogue", 15)).toEqual(["dex", "int", "wis", "cha"]);
    const left = (name: string, level: number): string => sheetFromClass(cls(name), level).left.join("\n");
    expect(left("Rogue", 1)).toContain("has Expertise in 2 of their skills");
    expect(left("Rogue", 5)).toContain("has Expertise in 2 of their skills");
    expect(left("Bard", 1)).not.toContain("Expertise");
    expect(left("Bard", 2)).toContain("A Bard of level 2 has Expertise in 2 of their skills.");
    expect(left("Bard", 9)).toContain("has Expertise in 4 of their skills");
    expect(left("Bard", 2)).not.toContain("College of Lore");
    expect(left("Bard", 3)).toContain("A Bard of the College of Lore is proficient in three more skills of their choice.");
    expect(left("Bard", 1)).toContain("A Bard of level 1 chooses any 3 skills.");
    expect(left("Ranger", 2)).toContain("has Expertise in 1 of their skills");
    expect(left("Ranger", 9)).toContain("has Expertise in 3 of their skills");
    expect(left("Wizard", 1)).not.toContain("Expertise");
    expect(left("Wizard", 2)).toContain("A Wizard of level 2 has Expertise in one of Arcana, History, Investigation, Medicine, Nature or Religion, if they are proficient in it.");
    expect(left("Barbarian", 2)).toContain("chooses 2 skills from Animal Handling, Athletics, Intimidation, Nature, Perception and Survival.");
    expect(left("Barbarian", 3)).toContain("chooses 3 skills from");
    expect(left("Fighter", 3)).not.toContain("Ability Score Improvement");
    expect(left("Fighter", 14)).toContain("By level 14 a Fighter has had 5 Ability Score Improvements.");
    expect(left("Rogue", 10)).toContain("has had 3 Ability Score Improvements");
  });

  it("hands the tools a class and a background name, and leaves the ones to be chosen", () => {
    const bard = sheetFromClass(cls("Bard"), 1, background("Soldier"), kind("Elf"));
    expect(bard.sheet.tools).toEqual([]);
    expect(bard.sheet.skills).toEqual(["athletics", "intimidation"]);
    expect(bard.left).toContain("A Bard chooses 3 of the musical instruments, under Tools.");
    expect(bard.left).toContain("A Soldier chooses 1 of the gaming sets, under Tools.");
    expect(bard.left).toContain("An Elf is also proficient in one of Insight, Perception or Survival.");
    expect(sheetFromClass(cls("Monk"), 1).left).toContain("A Monk chooses 1 of the artisan's tools or musical instruments, under Tools.");
    expect(sheetFromClass(cls("Druid"), 1, background("Acolyte")).sheet.tools).toEqual(["calligraphers-supplies", "herbalism-kit"]);
    // A Dwarf gives a Light sheet nothing, and no background means no background's skills.
    const plain = sheetFromClass(cls("Fighter"), 1, null, kind("Dwarf"));
    expect(plain.sheet.skills).toEqual([]);
    expect(plain.left.join("\n")).not.toContain("Dwarf");
    expect(plain.left[0]).toBe("The scores are the book's suggested Standard Array for a Fighter. A background then raises three of them: one by 2 and another by 1, or all three by 1.");
  });

  it("makes a sheet the app accepts as it is, for every class at every level with every background", () => {
    for (const c of classes) {
      for (let level = LEVEL_MIN; level <= LEVEL_MAX; level += 1) {
        for (const b of [null, ...backgrounds]) {
          const { sheet, left } = sheetFromClass(c, level, b);
          expect(checkSheet(sheet), `${c.name} ${level}`).toEqual(sheet);
          expect(sheet.proficiency).toBe(proficiencyAtLevel(level));
          expect(left.length).toBeGreaterThanOrEqual(3);
          for (const id of sheet.tools) expect(TOOLS.some((t) => t.id === id)).toBe(true);
        }
      }
    }
    // A level off either end is brought back to the book's twenty.
    expect(sheetFromClass(cls("Cleric"), 0).sheet.proficiency).toBe(2);
    expect(sheetFromClass(cls("Cleric"), 40).sheet.proficiency).toBe(6);
  });
});
