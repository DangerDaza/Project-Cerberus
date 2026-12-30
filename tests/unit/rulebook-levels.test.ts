// Going up a level, experience, and the species a world makes for itself.
// The numbers the code writes out of the book are held against the book's
// own tables, whole characters go up a level and their sums are checked by
// hand, and the app's side is played against a world with the stand-in
// narrator. The species here are made up for the test: the app ships none.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { ArmorEntry, BackgroundEntry, ClassEntry, RuleBlock, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { LEVEL_MAX, proficiencyAtLevel, sheetFromClass, speciesKey } from "../../src/shared/rulebook-character.ts";
import { XP_BUDGET } from "../../src/shared/rulebook-encounter.ts";
import {
  EXPERIENCE_MOST,
  XP_FOR_LEVEL,
  characterOf,
  experienceFor,
  fightShare,
  grownChoices,
  jobExperience,
  levelNews,
  levelReached,
  levelUp,
  levelWith,
  ownSpeciesEntry,
  ownSpeciesWords,
  progressOf,
  progressWords,
  readCharacter,
  readChoices,
  readExperience,
  readOwnSpecies,
  sheetAfterLevel,
  speciesIn,
  takeSubclass,
  type Origin,
  type OwnSpecies,
} from "../../src/shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook, type MakerChoices } from "../../src/shared/rulebook-maker.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { reedCaptain } from "../helpers/subclass.ts";
import { createApp } from "../../src/server/app.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { addExperience, experienceView } from "../../src/server/rulebook/levels.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, sheetOf, worldView } from "../../src/server/rulebook/light.ts";
import { bringOpponents } from "../../src/server/rulebook/opponents.ts";
import { ownSpecies, setOwnSpecies } from "../../src/server/rulebook/species.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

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
const bookIds = speciesAll.map((s) => s.id);

const ADVANCE = "character-creation/level-advancement";

describe("the book's numbers for levels", () => {
  it("what each level costs is the Character Advancement table, and so is the Proficiency Bonus", () => {
    const table = tableIn(ADVANCE, /^Character Advancement$/);
    expect(table.columns).toEqual(["Level", "Experience Points", "Proficiency Bonus"]);
    expect(table.rows.map((r) => Number((r[1] ?? "").replace(/,/g, "")))).toEqual([...XP_FOR_LEVEL]);
    expect(table.rows).toHaveLength(LEVEL_MAX);
    table.rows.forEach((r, i) => expect(`+${proficiencyAtLevel(i + 1)}`).toBe(r[2]));
    expect(words(ADVANCE)).toContain("When your XP total equals or exceeds a number in the Experience Points column, you reach the corresponding level.");
  });

  it("the fixed Hit Points of a level are the book's, class by class", () => {
    const table = tableIn(`${ADVANCE}/gaining-a-level`, /^Fixed Hit Points by Class$/);
    for (const row of table.rows) {
      const fixed = Number(/^(\d+) \+ Con\. modifier$/.exec(row[1] ?? "")?.[1]);
      for (const name of (row[0] ?? "").split(/,\s*(?:or\s+)?|\s+or\s+/).filter(Boolean)) {
        // Constitution 10 adds nothing, so one more level is the fixed number alone.
        const made = { scores: { final: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, words: "" } };
        const one = sheetFromClass(cls(name), 1, null, null, { full: true, made }).sheet.vitals!.hpMax;
        const two = sheetFromClass(cls(name), 2, null, null, { full: true, made }).sheet.vitals!.hpMax;
        expect(two - one, name).toBe(fixed);
      }
    }
    expect(words(`${ADVANCE}/gaining-a-level`)).toContain("Roll that die, add your Constitution modifier to the roll, and add the total (minimum of 1) to your Hit Point maximum.");
    expect(words(`${ADVANCE}/gaining-a-level`)).toContain("Instead of rolling, you can use the fixed value shown in the Fixed Hit Points by Class table.");
  });

  it("reaches a level when the total equals or exceeds its number", () => {
    expect(levelReached(0)).toBe(1);
    expect(levelReached(299)).toBe(1);
    expect(levelReached(300)).toBe(2);
    expect(levelReached(899)).toBe(2);
    expect(levelReached(355_000)).toBe(20);
    expect(levelReached(EXPERIENCE_MOST)).toBe(20);
    expect(experienceFor(5)).toBe(6_500);
  });

  it("says how far the next level is", () => {
    expect(progressOf(1, 120)).toEqual({ level: 1, experience: 120, next: 300, missing: 180, ready: false });
    expect(progressWords(progressOf(1, 120))).toBe("120 of the 300 Experience Points level 2 takes. 180 to go.");
    expect(progressOf(1, 300).ready).toBe(true);
    expect(progressWords(progressOf(1, 450))).toBe("450 Experience Points, and level 2 takes 300: enough to go up a level.");
    // Someone who has more than one level's worth still goes up one level at a time.
    expect(progressOf(1, 1_000)).toMatchObject({ next: 300, ready: true });
    expect(progressOf(20, 400_000)).toEqual({ level: 20, experience: 400_000, next: null, missing: 0, ready: false });
    expect(progressWords(progressOf(20, 400_000))).toBe("400,000 Experience Points. Level 20 is the highest the rule book goes.");
  });

  it("counts a job done as one fight of the book's budget for one character of that level", () => {
    XP_BUDGET.forEach(([low, moderate, high], i) => expect(jobExperience(i + 1)).toEqual({ low, moderate, high }));
    expect(jobExperience(1)).toEqual({ low: 50, moderate: 75, high: 100 });
  });

  it("shares a fight's experience evenly and drops what is left over", () => {
    const foes = [
      { personId: 1, name: "One", xp: 50 },
      { personId: 2, name: "Two", xp: 50 },
      { personId: 3, name: "Three", xp: null },
    ];
    expect(fightShare(foes, 1)).toBe(100);
    expect(fightShare(foes, 3)).toBe(33);
    expect(fightShare(foes, 0)).toBe(100);
  });
});

describe("what a sheet keeps for going up a level", () => {
  it("takes experience as a whole number that is not below 0", () => {
    expect(readExperience(undefined)).toEqual({ experience: null });
    expect(readExperience(300)).toEqual({ experience: 300 });
    expect(readExperience(-1).error).toMatch(/whole number from 0/);
    expect(readExperience(1.5).error).toBeDefined();
    expect(readExperience("300").error).toBeDefined();
  });

  it("takes what the sheet was made from, and refuses a class or a level that cannot be", () => {
    const plan = makerPlan(cls("Fighter"), 1, background("Soldier"), species("Human"), tables);
    const choices = startChoices(plan);
    const kept = characterOf(cls("Fighter"), 1, background("Soldier"), species("Human"), choices);
    expect(kept).toEqual({ cls: "class:fighter", level: 1, background: "background:soldier", species: "species:human", choices });
    // It comes back from a saved file as it went in.
    expect(readCharacter(JSON.parse(JSON.stringify(kept)))).toEqual({ character: kept });
    expect(readCharacter(undefined)).toEqual({ character: null });
    expect(readCharacter({ cls: "fighter", level: 1 }).error).toMatch(/which class/);
    expect(readCharacter({ cls: "class:fighter", level: 21 }).error).toMatch(/from 1 to 20/);
    // A species of the world's own is kept by its id; anything else that is not an id is dropped.
    expect(readCharacter({ cls: "class:fighter", level: 2, species: "own:mossling", background: "<b>" }).character).toEqual({
      cls: "class:fighter",
      level: 2,
      background: null,
      species: "own:mossling",
      choices: null,
    });
  });

  it("puts choices in shape and drops what it does not know", () => {
    const read = readChoices({
      method: "dice",
      scores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
      raise: { pattern: "2-1", two: "str", one: "luck" },
      improvements: [["str", "str", "con"], ["nope"]],
      classSkills: ["athletics", "flying", "athletics"],
      speciesSkill: "flying",
      expertise: ["stealth"],
      tools: [["dice", "spoon"]],
      equipment: ["A", "a", 3],
      cantrips: ["Light", 7],
      spells: ["  Shield  "],
      subclass: "yes",
    });
    expect(read).toEqual({
      method: "own",
      scores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
      raise: { pattern: "2-1", two: "str", one: null },
      improvements: [
        ["str", "str"],
        [null, null],
      ],
      classSkills: ["athletics"],
      speciesSkill: null,
      expertise: ["stealth"],
      tools: [["dice"]],
      equipment: ["A", null, null],
      cantrips: ["Light"],
      spells: ["Shield"],
      subclass: false,
      picks: {},
    });
    expect(readChoices({ scores: { str: 99 } })).toBeNull();
    expect(readChoices("x")).toBeNull();
  });
});

// Made up for these tests. The app ships no species of its own.
const MOSSLING = { name: "Mossling", about: "Small folk of the deep woods.", like: "species:elf", speed: null, traits: ["Skin that greens in the sun"] };
const STONEKIN = { name: "Stonekin", about: "", like: "species:dwarf", speed: null, traits: [] };
const SKYFOLK = { name: "Skyfolk", about: "Tall and light-boned.", like: null, speed: 35, traits: ["Feathered arms", "Cannot abide a roof for long"] };
const ROADFOLK = { name: "Roadfolk", about: "", like: "species:human", speed: null, traits: [] };

describe("species a world makes for itself", () => {
  const own = (raw: unknown): OwnSpecies[] => {
    const read = readOwnSpecies(raw, bookIds);
    expect(read.error).toBeUndefined();
    return read.species;
  };

  it("gives each an id from its name, and keeps the id when the name changes", () => {
    const list = own([MOSSLING, SKYFOLK]);
    expect(list.map((s) => s.id)).toEqual(["own:mossling", "own:skyfolk"]);
    const renamed = own([{ ...list[0], name: "Moss Folk" }, list[1]]);
    expect(renamed[0]).toMatchObject({ id: "own:mossling", name: "Moss Folk" });
    // Two whose names come to the same id are told apart.
    expect(own([{ name: "Red Cap" }, { name: "Red-Cap!" }]).map((s) => s.id)).toEqual(["own:red-cap", "own:red-cap-2"]);
    expect(own([{ name: "  Ünder   Folk " }])[0]).toMatchObject({ id: "own:under-folk", name: "Ünder Folk", about: "", like: null, speed: null, traits: [] });
  });

  it("says in plain words what is wrong with one", () => {
    const wrong = (raw: unknown): string => readOwnSpecies(raw, bookIds).error ?? "";
    expect(wrong("x")).toMatch(/come as a list/);
    expect(wrong([{ name: " " }])).toBe("A species needs a name.");
    expect(wrong([{ name: "Mossling" }, { name: "mossling" }])).toBe("There are two species called mossling.");
    expect(wrong([{ name: "Mossling", like: "species:dragon" }])).toBe("Mossling can play as one of the rule book's species, or as none of them.");
    expect(wrong([{ name: "Mossling", speed: 2 }])).toMatch(/whole number of feet from 5 to 120/);
    expect(wrong([{ name: "Mossling", traits: Array.from({ length: 13 }, (_, i) => `trait ${i}`) }])).toMatch(/12 traits/);
    expect(wrong(Array.from({ length: 41 }, (_, i) => ({ name: `Folk ${i}` })))).toMatch(/40 species/);
  });

  it("plays by the traits of the book's species it names, under its own name", () => {
    const [mossling, stonekin, skyfolk, roadfolk] = own([MOSSLING, STONEKIN, SKYFOLK, ROADFOLK]);
    const elf = species("Elf");
    const asElf = ownSpeciesEntry(mossling!, speciesAll);
    expect(asElf).toMatchObject({ id: "own:mossling", name: "Mossling", like: "species:elf", likeName: "Elf", speed: elf.speed, traits: elf.traits, ownTraits: ["Skin that greens in the sun"] });
    // An Elf is proficient in one of three skills (Keen Senses), and so is whoever plays as one.
    const elfPlan = makerPlan(cls("Ranger"), 1, null, elf, tables);
    const ownPlan = makerPlan(cls("Ranger"), 1, null, asElf, tables);
    expect(elfPlan.speciesSkill).not.toBeNull();
    expect(ownPlan.speciesSkill).toEqual(elfPlan.speciesSkill);
    const made = sheetFromClass(cls("Ranger"), 1, null, asElf, { full: true });
    expect(made.left).toContain(`A Mossling plays by the rule book's traits of an Elf: ${elf.traits.slice(0, -1).join(", ")} and ${elf.traits.at(-1)}.`);
    expect(made.left).toContain("A Mossling of this world also has: Skin that greens in the sun. What these do is not on the sheet.");
    expect(made.left.join(" ")).not.toMatch(/\bAn Elf is\b/);

    // A Dwarf's toughness and Resistance to Poison go with playing as one.
    const asDwarf = ownSpeciesEntry(stonekin!, speciesAll);
    const dwarf = sheetFromClass(cls("Fighter"), 3, null, species("Dwarf"), { full: true }).sheet;
    const stone = sheetFromClass(cls("Fighter"), 3, null, asDwarf, { full: true }).sheet;
    expect(stone.vitals).toEqual(dwarf.vitals);
    expect(stone.vitals!.resist).toEqual(["Poison"]);
    expect(stone.features).toEqual(dwarf.features);

    // One that plays as a Human has a Human's choices, said under its own name.
    const asHuman = ownSpeciesEntry(roadfolk!, speciesAll);
    expect(sheetFromClass(cls("Fighter"), 1, null, asHuman).left).toContain(
      `A Roadfolk also chooses their size and one more Origin feat. It is asked on this sheet, under "Class and level".`,
    );

    // One that plays as none of the book's has a speed and nothing else the rules know.
    const plain = ownSpeciesEntry(skyfolk!, speciesAll);
    expect(plain).toMatchObject({ id: "own:skyfolk", name: "Skyfolk", like: null, speed: "35 feet", traits: [], size: "Medium", creatureType: "Humanoid" });
    const sky = sheetFromClass(cls("Fighter"), 1, null, plain, { full: true });
    const none = sheetFromClass(cls("Fighter"), 1, null, null, { full: true });
    expect(sky.sheet.vitals).toEqual({ ...none.sheet.vitals!, speed: 35 });
    expect(sky.sheet.skills).toEqual(none.sheet.skills);
    expect(sky.left).toContain("A Skyfolk of this world also has: Feathered arms; Cannot abide a roof for long. What these do is not on the sheet.");
    expect(makerPlan(cls("Fighter"), 1, null, plain, tables).speciesSkill).toBeNull();
    expect(ownSpeciesEntry({ ...skyfolk!, speed: null }, speciesAll).speed).toBe("30 feet");
  });

  it("lists the book's species first and the world's own after, and says each in a line", () => {
    const list = own([MOSSLING, SKYFOLK]);
    const all = speciesIn(speciesAll, list);
    expect(all.slice(0, speciesAll.length)).toEqual(speciesAll);
    expect(all.slice(speciesAll.length).map((s) => s.name)).toEqual(["Mossling", "Skyfolk"]);
    expect(ownSpeciesWords(list[0]!, speciesAll)).toBe("Plays by the rule book's traits of an Elf. Of their own: Skin that greens in the sun.");
    expect(ownSpeciesWords(list[1]!, speciesAll)).toBe("Has none of the rule book's traits, with a speed of 35 feet. Of their own: Feathered arms; Cannot abide a roof for long.");
  });

  it("leaves the book's nine as they are, and one that plays as any of them gets the very same sheet", () => {
    expect(speciesAll.length).toBe(9);
    // A world with none of its own offers the book's entries themselves, untouched.
    const none = speciesIn(speciesAll, []);
    expect(none.length).toBe(speciesAll.length);
    none.forEach((s, i) => {
      expect(s).toBe(speciesAll[i]);
      expect(s.like).toBeUndefined();
      expect(speciesKey(s)).toBe(s.id.replace(/^species:/, ""));
    });
    for (const s of speciesAll) {
      const [twin] = own([{ name: `${s.name} Twin`, like: s.id }]);
      const as = ownSpeciesEntry(twin!, speciesAll);
      expect(speciesKey(as)).toBe(speciesKey(s));
      for (const c of ["Fighter", "Wizard", "Rogue"]) {
        expect(sheetFromClass(cls(c), 3, null, as, { full: true }).sheet, `${c} as ${s.name}`).toEqual(sheetFromClass(cls(c), 3, null, s, { full: true }).sheet);
      }
    }
  });
});

describe("going up a level", () => {
  const origin = (c: string, b: string | null, sp: SpeciesEntry | null): Origin => ({ cls: cls(c), background: b ? background(b) : null, species: sp, book: tables });
  /** A sheet made by the steps, as the screen saves it: with what it was made from. */
  const madeBy = (o: Origin, level: number, change: (choices: MakerChoices) => void, full = true): { sheet: Sheet; choices: MakerChoices } => {
    const choices = startChoices(makerPlan(o.cls, level, o.background, o.species, o.book));
    change(choices);
    const made = makeCharacter(o.cls, level, o.background, o.species, choices, o.book, { full });
    expect(made.problems).toEqual([]);
    return { sheet: { ...made.sheet, character: characterOf(o.cls, level, o.background, o.species, choices) }, choices };
  };
  /** The choices for one level more: what was chosen stays, and each new question starts unanswered. */
  const next = (o: Origin, sheet: Sheet): MakerChoices => grownChoices(sheet.character!.choices, makerPlan(o.cls, sheet.character!.level + 1, o.background, o.species, o.book), sheet.scores);
  const soldier = (c: MakerChoices): void => {
    c.raise = { pattern: "2-1", two: "str", one: "con" };
    c.classSkills = ["perception", "survival"];
    c.speciesSkill = "insight";
    c.tools = [["dice"]];
    c.equipment = ["A", "A"];
  };
  const fighter = origin("Fighter", "Soldier", species("Human"));

  it("one of the world's own subclasses takes the book's off the sheet, and giving it up puts the book's back", () => {
    const { sheet } = madeBy(fighter, 3, (c) => {
      soldier(c);
      c.subclass = true;
    });
    const own = { printed: false, own: reedCaptain, path: { id: "reed-captain", picks: { knack: ["hook"] } } };
    const taken = takeSubclass(sheet, fighter, own, true);
    expect(sheet.features).toContain("improved-critical");
    expect(taken.features ?? []).not.toContain("improved-critical");
    expect(taken).toMatchObject({ character: { choices: { subclass: false }, path: own.path } });
    // The numbers it gives are worked in when the sheet is played, and not here.
    expect(taken.vitals).toEqual(sheet.vitals);
    const back = takeSubclass(taken, fighter, { printed: true }, true);
    expect(back.features).toEqual(sheet.features);
    expect(back.character!.path).toBeUndefined();
  });

  it("reaching level 3 with one of the world's own asks for its choices and no longer for the book's", () => {
    const { sheet } = madeBy(fighter, 2, soldier);
    const up = levelUp(sheet, fighter, next(fighter, sheet), { full: true });
    expect(up.open.some((line) => line.startsWith("Subclass:"))).toBe(true);
    const with_ = levelWith(up, { printed: false, own: reedCaptain, path: { id: "reed-captain", picks: {} } }, ["Ferry Craft: 2 more"]);
    expect(with_.open.some((line) => line.startsWith("Subclass:"))).toBe(false);
    expect(with_.open).toContain("Reed Captain, Ferry Craft: 2 more.");
    expect(with_.sheet.character).toMatchObject({ level: 3, path: { id: "reed-captain" } });
  });

  it("a Fighter of level 1 reaches level 2: one more Hit Point Die and the fixed Hit Points, and the rest as it was", () => {
    const { sheet } = madeBy(fighter, 1, soldier);
    expect(sheet.vitals).toMatchObject({ hpMax: 12, hitDice: { count: 1, die: 10 } });
    const up = levelUp(sheet, fighter, next(fighter, sheet), { full: true });
    expect(up.problems).toEqual([]);
    expect(up.open).toEqual([]);
    expect(up.level).toBe(2);
    // A Fighter's fixed 6, and Constitution 14 adds 2.
    expect(up.sheet.vitals).toMatchObject({ hpMax: 20, hitDice: { count: 2, die: 10 }, ac: 16 });
    expect(up.changes).toEqual(["Level 1 to 2.", "Hit Points 12 to 20.", "Hit Point Dice 1 to 2."]);
    expect(up.sheet.character).toMatchObject({ cls: "class:fighter", level: 2 });
    expect({ ...up.sheet, vitals: undefined, character: undefined }).toEqual({ ...sheet, vitals: undefined, character: undefined });
    expect(levelNews(fighter.cls, makerPlan(fighter.cls, 1, fighter.background, fighter.species, tables), makerPlan(fighter.cls, 2, fighter.background, fighter.species, tables))).toEqual({
      level: 2,
      feat: false,
      features: ["Action Surge", "Tactical Mind"],
      improvement: null,
      skills: 0,
      expertise: 0,
      cantrips: 0,
      prepared: 0,
      subclass: false,
    });
  });

  it("takes the die rolled at the table in place of the fixed number, at least 1 with the Constitution modifier", () => {
    const { sheet } = madeBy(fighter, 1, soldier);
    expect(levelUp(sheet, fighter, next(fighter, sheet), { full: true, rolled: 3 }).sheet.vitals!.hpMax).toBe(12 + 3 + 2);
    expect(levelUp(sheet, fighter, next(fighter, sheet), { full: true, rolled: 10 }).sheet.vitals!.hpMax).toBe(12 + 10 + 2);
    const wrong = levelUp(sheet, fighter, next(fighter, sheet), { full: true, rolled: 11 });
    expect(wrong.problems).toEqual(["A d10 Hit Point Die shows a whole number from 1 to 10."]);
    // Constitution 6 takes 2 off: a 1 rolled still adds 1.
    const frail = madeBy(origin("Wizard", null, null), 1, (c) => {
      c.method = "own";
      c.scores = { str: 8, dex: 14, con: 6, int: 16, wis: 12, cha: 10 };
    });
    const up = levelUp(frail.sheet, origin("Wizard", null, null), next(origin("Wizard", null, null), frail.sheet), { full: true, rolled: 1 });
    expect(up.sheet.vitals!.hpMax).toBe(frail.sheet.vitals!.hpMax + 1);
  });

  it("keeps what was changed by hand, and names an attack it could not work out again", () => {
    const { sheet } = madeBy(fighter, 4, (c) => {
      soldier(c);
      c.improvements = [["dex", "dex"]];
    });
    expect(sheet.proficiency).toBe(2);
    const sword = sheet.attacks!.find((x) => x.name === "Greatsword")!;
    const mine: Sheet = {
      ...sheet,
      // Three Hit Points more than the book gives, a skill learned in play, a blade of their own, and the flail's bonus changed.
      vitals: { ...sheet.vitals!, hpMax: sheet.vitals!.hpMax + 3, ac: 18 },
      skills: [...sheet.skills, "stealth"],
      attacks: [...sheet.attacks!.map((x) => (x.name === "Flail" ? { ...x, bonus: x.bonus + 1 } : x)), { ...sword, name: "The old blade", bonus: 9 }],
    };
    const up = levelUp(mine, fighter, next(fighter, mine), { full: true });
    expect(up.problems).toEqual([]);
    // Level 5 is where the Proficiency Bonus becomes +3.
    expect(up.sheet.proficiency).toBe(3);
    expect(up.sheet.vitals).toMatchObject({ hpMax: mine.vitals!.hpMax + 8, ac: 18, hitDice: { count: 5, die: 10 } });
    expect(up.sheet.skills).toContain("stealth");
    const attacks = Object.fromEntries(up.sheet.attacks!.map((x) => [x.name, x]));
    expect(attacks.Greatsword!.bonus).toBe(sword.bonus + 1);
    expect(attacks.Flail!.bonus).toBe(mine.attacks!.find((x) => x.name === "Flail")!.bonus);
    expect(attacks["The old blade"]!.bonus).toBe(9);
    expect(up.changes).toContain("Proficiency Bonus +2 to +3.");
    expect(up.changes).toContain("Attacks worked out again with the new numbers: Greatsword, Javelin, Spear and Shortbow.");
    expect(up.changes).toContain("Flail was changed by hand since it was made, so it is left as it is. Check the numbers under Attacks.");
    expect(up.changes.join(" ")).not.toMatch(/old blade|Skills/);
  });

  it("an Ability Score Improvement moves every number its modifier is in", () => {
    const { sheet } = madeBy(fighter, 3, (c) => {
      soldier(c);
      c.subclass = true;
      c.picks = { style: ["great-weapon-fighting"], masteries: ["weapon:greatsword", "weapon:javelin", "weapon:shortbow"] };
    });
    // Strength 17, Constitution 14: twelve at level 1 and eight for each level after.
    expect(sheet.scores).toMatchObject({ str: 17, con: 14 });
    expect(sheet.vitals!.hpMax).toBe(12 + 8 + 8);
    const plan3 = makerPlan(fighter.cls, 3, fighter.background, fighter.species, tables);
    const plan4 = makerPlan(fighter.cls, 4, fighter.background, fighter.species, tables);
    expect(levelNews(fighter.cls, plan3, plan4)).toMatchObject({ level: 4, features: ["Ability Score Improvement"], improvement: 0 });
    const choices = next(fighter, sheet);
    expect(choices.improvements).toEqual([[null, null]]);
    const unplaced = levelUp(sheet, fighter, choices, { full: true });
    // Level 4 also gives a Fighter the mastery property of one more kind of weapon.
    expect(unplaced.open).toHaveLength(2);
    expect(unplaced.open[0]).toMatch(/^Scores: 2 points of 1 Ability Score Improvement \(level 4\) are not placed\./);
    expect(unplaced.open[1]).toBe("Weapon Mastery: 1 more to choose.");
    choices.improvements = [["str", "con"]];
    choices.picks = { ...choices.picks, masteries: [...choices.picks.masteries!, "weapon:flail"] };
    const up = levelUp(sheet, fighter, choices, { full: true });
    expect(up.open).toEqual([]);
    expect(up.sheet.scores).toMatchObject({ str: 18, con: 15 });
    // Strength 18 is +4 where 17 was +3. Constitution 15 is still +2.
    expect(up.sheet.vitals!.hpMax).toBe(28 + 8);
    const sword = up.sheet.attacks!.find((x) => x.name === "Greatsword")!;
    expect(sword).toMatchObject({ bonus: 6, damage: [{ count: 2, sides: 6, plus: 4 }] });
    expect(up.changes).toContain("Strength 17 to 18.");
    expect(up.changes).toContain("Constitution 14 to 15.");
    // Constitution raised to 16 lifts every level's Hit Points by 1, as the book's last step says.
    choices.improvements = [["con", "con"]];
    expect(levelUp(sheet, fighter, choices, { full: true }).sheet.vitals!.hpMax).toBe(13 + 3 * 9);
    expect(words(`${ADVANCE}/gaining-a-level`)).toContain("your Hit Point maximum increases by 1 for each level you have");
    // More than the book allows is named and blocks.
    choices.improvements = [["str", "str"]];
    const over = levelUp({ ...sheet, character: { ...sheet.character!, choices: { ...sheet.character!.choices!, method: "own", scores: { ...sheet.character!.choices!.scores, str: 18 } } } }, fighter, { ...choices, method: "own", scores: { ...choices.scores, str: 18 } }, { full: true });
    expect(over.problems.join(" ")).toMatch(/No score can be raised above 20/);
  });

  it("a Fighter reaching level 3 can say their subclass is the Champion", () => {
    const { sheet } = madeBy(fighter, 2, soldier);
    const plan2 = makerPlan(fighter.cls, 2, fighter.background, fighter.species, tables);
    const plan3 = makerPlan(fighter.cls, 3, fighter.background, fighter.species, tables);
    expect(levelNews(fighter.cls, plan2, plan3)).toMatchObject({ subclass: true, features: ["Fighter Subclass"] });
    const choices = { ...next(fighter, sheet), subclass: true };
    const up = levelUp(sheet, fighter, choices, { full: true });
    const without = levelUp(sheet, fighter, next(fighter, sheet), { full: true });
    const gained = (up.sheet.features ?? []).filter((id) => !(without.sheet.features ?? []).includes(id));
    expect(gained.length).toBeGreaterThan(0);
    expect(up.changes.find((line) => line.startsWith("Features added:"))).toBeDefined();
    expect(up.sheet.character!.choices!.subclass).toBe(true);
  });

  it("a Wizard reaching level 2 has one more slot and one more spell, and Expertise from Scholar", () => {
    const wizard = origin("Wizard", "Sage", species("Elf"));
    const { sheet } = madeBy(wizard, 1, (c) => {
      c.raise = { pattern: "1-1-1", two: null, one: null };
      c.cantrips = ["Light", "Mage Hand", "Fire Bolt"];
      // A Wizard's prepared spells are chosen from their spellbook: six level 1 spells at first.
      c.spellbook = ["Shield", "Magic Missile", "Sleep", "Detect Magic", "Mage Armor", "Thunderwave"];
      c.spells = ["Shield", "Magic Missile", "Sleep", "Detect Magic"];
    });
    expect(sheet.casting).toMatchObject({ level: 1, slots: [2, 0, 0, 0, 0, 0, 0, 0, 0] });
    const plan1 = makerPlan(wizard.cls, 1, wizard.background, wizard.species, tables);
    const plan2 = makerPlan(wizard.cls, 2, wizard.background, wizard.species, tables);
    expect(levelNews(wizard.cls, plan1, plan2)).toMatchObject({ features: ["Scholar"], expertise: 1, prepared: 1, cantrips: 0 });
    const choices = next(wizard, sheet);
    const waiting = levelUp(sheet, wizard, choices, { full: true });
    expect(waiting.open.some((line) => /^Expertise: 1 more skill/.test(line))).toBe(true);
    expect(waiting.open.some((line) => /spell/i.test(line))).toBe(true);
    choices.spells = [...choices.spells, "Mage Armor"];
    choices.expertise = ["arcana"];
    // The new level puts two more spells in the book.
    choices.spellbook = [...(choices.spellbook ?? []), "Feather Fall", "Burning Hands"];
    const up = levelUp(sheet, wizard, choices, { full: true });
    expect(up.problems).toEqual([]);
    expect(up.open).toEqual([]);
    expect(up.sheet.casting).toMatchObject({ level: 2, slots: [3, 0, 0, 0, 0, 0, 0, 0, 0] });
    expect(up.sheet.casting!.spells.map((s) => s.name)).toContain("Mage Armor");
    expect(up.sheet.casting!.spells).toHaveLength(sheet.casting!.spells.length + 1);
    expect(up.sheet.expertise).toEqual(["arcana"]);
    expect(up.changes).toContain("Spell slots: 3 of level 1.");
    expect(up.changes).toContain("Spells added: Mage Armor.");
    expect(up.changes).toContain("Expertise added: Arcana.");
    // A spell swapped for another on the way up is taken off and the other put on.
    choices.spells = [...choices.spells.filter((s) => s !== "Sleep"), "Thunderwave"];
    const swapped = levelUp(sheet, wizard, choices, { full: true });
    expect(swapped.problems).toEqual([]);
    expect(swapped.sheet.casting!.spells.map((s) => s.name)).not.toContain("Sleep");
    expect(swapped.changes).toContain("Spells taken off: Sleep.");
  });

  it("a sheet filled from the four boxes, with no choices kept, gains what is certain and says what is left by hand", () => {
    const o = origin("Fighter", null, null);
    const filled = sheetFromClass(o.cls, 3, null, null, { full: true }).sheet;
    // The scores were then set by hand: Constitution 16.
    const mine: Sheet = { ...filled, scores: { ...filled.scores, con: 16 }, skills: ["athletics", "perception"], character: characterOf(o.cls, 3, null, null, null) };
    const up = levelUp(mine, o, null, { full: true });
    expect(up.problems).toEqual([]);
    expect(up.sheet.scores).toEqual(mine.scores);
    // A Fighter's fixed 6 and the sheet's own Constitution 16, which adds 3.
    expect(up.sheet.vitals).toMatchObject({ hpMax: mine.vitals!.hpMax + 9, hitDice: { count: 4, die: 10 } });
    expect(up.sheet.skills).toEqual(["athletics", "perception"]);
    expect(up.sheet.character).toEqual({ cls: "class:fighter", level: 4, background: null, species: null, choices: null });
    expect(up.left[0]).toBe("Level 4 is an Ability Score Improvement: raise one score by 2 or two scores by 1 in the boxes below, none above 20, or trade it for another feat.");
    expect(up.changes.slice(0, 3)).toEqual(["Level 3 to 4.", `Hit Points ${mine.vitals!.hpMax} to ${mine.vitals!.hpMax + 9}.`, "Hit Point Dice 3 to 4."]);
  });

  it("in a world played Light it moves the Proficiency Bonus and keeps no fight", () => {
    const { sheet } = madeBy(fighter, 4, (c) => {
      soldier(c);
      c.improvements = [["str", "con"]];
    }, false);
    expect(sheet.vitals).toBeUndefined();
    const up = levelUp(sheet, fighter, next(fighter, sheet), { full: false });
    expect(up.problems).toEqual([]);
    expect(up.sheet.proficiency).toBe(3);
    expect(up.sheet.vitals).toBeUndefined();
    expect(up.sheet.attacks).toBeUndefined();
    expect(up.changes).toEqual(["Level 4 to 5.", "Proficiency Bonus +2 to +3."]);
  });

  it("stops at level 20, and at a sheet that does not say what it was made from", () => {
    const { sheet } = madeBy(fighter, 20, soldier);
    expect(levelUp(sheet, fighter, sheet.character!.choices, { full: true }).problems).toEqual(["Level 20 is the highest the rule book goes."]);
    const { character: _gone, ...bare } = sheet;
    expect(levelUp(bare, fighter, null, { full: true }).problems).toEqual(["This sheet does not say which class it was made from."]);
  });

  it("every class climbs from level 1 to 20 a level at a time and ends where the steps would have made it", () => {
    for (const c of classes) {
      const o: Origin = { cls: c, background: background("Soldier"), species: species("Human"), book: tables };
      let { sheet } = madeBy(o, 1, () => undefined);
      for (let level = 2; level <= LEVEL_MAX; level += 1) {
        const up = levelUp(sheet, o, next(o, sheet), { full: true });
        expect(up.problems, `${c.name} ${level}`).toEqual([]);
        expect(up.level).toBe(level);
        sheet = up.sheet;
      }
      // With nothing chosen on the way, the sheet is the one the steps make at level 20 with nothing chosen.
      const straight = makeCharacter(c, 20, o.background, o.species, startChoices(makerPlan(c, 20, o.background, o.species, tables)), tables, { full: true });
      expect({ ...sheet, character: undefined }, c.name).toEqual({ ...straight.sheet, character: undefined });
      expect(sheet.character).toMatchObject({ cls: c.id, level: 20 });
    }
  });

  it("lays a difference over a sheet without touching what the level does not move", () => {
    const before = sheetFromClass(cls("Rogue"), 1, null, null, { full: true }).sheet;
    const after = sheetFromClass(cls("Rogue"), 2, null, null, { full: true }).sheet;
    const mine: Sheet = { ...before, tools: [...before.tools, "dice"], vitals: { ...before.vitals!, speed: 40, immune: ["Fire"] } };
    const { sheet } = sheetAfterLevel(mine, before, after);
    expect(sheet.tools).toContain("dice");
    // A Rogue's fixed 5, and the Constitution 13 the book suggests for one adds 1.
    expect(before.scores.con).toBe(13);
    expect(sheet.vitals).toMatchObject({ speed: 40, immune: ["Fire"], hpMax: before.vitals!.hpMax + 6 });
  });
});

describe("experience in a story, and a world's species, on the app's side", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    d20 = bookDice.d20;
    bookDice.d20 = () => 10;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const fighterSheet = (level = 1): Sheet => {
    const o = { cls: cls("Fighter"), background: null, species: null };
    return { ...sheetFromClass(o.cls, level, null, null, { full: true }).sheet, character: characterOf(o.cls, level, null, null, null) };
  };
  const ready = async (mode: "light" | "full" = "full"): Promise<number> => {
    setSetting(t.world, { mode });
    setSheet(t.world, sam(), fighterSheet());
    return startStory(t, []);
  };
  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  }
  const bring = (storyId: number, list: unknown) =>
    bringOpponents(t.world, storyId, { list }, { writing: false }, { book, setCast: (input) => t.play.setCast(t.world, storyId, input) });

  it("a sheet keeps what it was made from and its experience, and an older sheet has neither", () => {
    setSetting(t.world, { mode: "full" });
    const saved = setSheet(t.world, sam(), { ...fighterSheet(2), experience: 450 });
    expect(saved.character).toEqual({ cls: "class:fighter", level: 2, background: null, species: null, choices: null });
    expect(saved.experience).toBe(450);
    expect(sheetOf(t.world, sam())).toEqual(saved);
    const plain = setSheet(t.world, sam(), sheetFromClass(cls("Fighter"), 2, null, null, { full: true }).sheet);
    expect("character" in plain).toBe(false);
    expect("experience" in plain).toBe(false);
    expect(() => setSheet(t.world, sam(), { experience: -5 })).toThrow(/whole number from 0/);
    expect(() => setSheet(t.world, sam(), { character: { cls: "class:fighter", level: 0 } })).toThrow(/from 1 to 20/);
  });

  it("shows nothing of experience in a world played without the book", async () => {
    const storyId = await startStory(t, []);
    expect(experienceView(t.world, storyId)).toBeUndefined();
    expect(t.play.getState(t.world, storyId).rulebook).toBeNull();
    expect(() => addExperience(t.world, storyId, { amount: 50 })).toThrow(/not played by the rule book/);
  });

  it("adds a job's experience to the sheet, says how far the next level is, and takes a number back", async () => {
    const storyId = await ready();
    const view = experienceView(t.world, storyId)!;
    expect(view).toMatchObject({ name: "Sam Calloway", className: "Fighter", level: 1, made: true, hasSheet: true, experience: 0, jobs: { low: 50, moderate: 75, high: 100 }, foes: [], recent: [] });
    expect(view.progress).toEqual({ level: 1, experience: 0, next: 300, missing: 300, ready: false });
    addExperience(t.world, storyId, { amount: 75, why: "  the rats in the cellar " });
    addExperience(t.world, storyId, { amount: 250, why: "" });
    expect(sheetOf(t.world, sam()).experience).toBe(325);
    const now = t.play.getState(t.world, storyId).rulebook!.experience!;
    expect(now.progress).toMatchObject({ ready: true, missing: 0 });
    expect(now.recent).toEqual([
      { amount: 75, why: "the rats in the cellar" },
      { amount: 250, why: "" },
    ]);
    addExperience(t.world, storyId, { amount: -400 });
    expect(sheetOf(t.world, sam()).experience ?? 0).toBe(0);
    expect(() => addExperience(t.world, storyId, { amount: 0 })).toThrow(/whole number/);
    expect(() => addExperience(t.world, storyId, { amount: 2.5 })).toThrow(/whole number/);
    expect(() => addExperience(t.world, storyId, { amount: 2_000_000 })).toThrow(/up to 1,000,000/);
    // Nothing of it is a line of the story, so an older Cerberus opens the story as before.
    expect(t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice")).toEqual([]);
  });

  it("counts each opponent who is down once, by the rule book's number for them, shared with those who fought beside you", async () => {
    const storyId = await ready();
    const sarah = personId(t.world, "Sarah");
    t.play.setCast(t.world, storyId, { personId: sarah, present: true, state: "" });
    const bandits = bring(storyId, [{ id: "creature:bandit", count: 2 }]);
    fightDo(
      t.world,
      storyId,
      {
        do: "start",
        fighters: [
          { personId: sam(), side: "with", surprised: false },
          { personId: sarah, side: "with", surprised: false },
          ...bandits.map((b) => ({ personId: b.id, side: "against", surprised: false })),
        ],
      },
      { writing: false },
    );
    // Nobody is down yet.
    expect(experienceView(t.world, storyId)).toMatchObject({ foes: [], sharers: 2 });
    expect(() => addExperience(t.world, storyId, { fight: true })).toThrow(/No opponent is down/);
    changeHitPoints(t.world, storyId, { personId: bandits[0]!.id, action: "damage", amount: 99, kind: "Slashing" }, { writing: false });
    const one = experienceView(t.world, storyId)!;
    // A Bandit is Challenge Rating 1/8, which the book counts as 25.
    expect(one.foes).toEqual([{ personId: bandits[0]!.id, name: bandits[0]!.name, xp: 25 }]);
    addExperience(t.world, storyId, { fight: true });
    // 25 shared between two is 12, and the odd point is dropped.
    expect(sheetOf(t.world, sam()).experience).toBe(12);
    expect(experienceView(t.world, storyId)!.foes).toEqual([]);
    expect(() => addExperience(t.world, storyId, { fight: true })).toThrow(/No opponent is down/);
    // The second falls after the fight has ended, and is still counted: alone this time.
    changeHitPoints(t.world, storyId, { personId: bandits[1]!.id, action: "damage", amount: 99, kind: "Slashing" }, { writing: false });
    fightDo(t.world, storyId, { do: "end" }, { writing: false });
    expect(experienceView(t.world, storyId)!.foes.map((f) => f.name)).toEqual([bandits[1]!.name]);
    addExperience(t.world, storyId, { fight: true, shared: 1 });
    expect(sheetOf(t.world, sam()).experience).toBe(37);
    expect(experienceView(t.world, storyId)!.recent.map((r) => r.why)).toEqual([`${bandits[0]!.name} overcome, shared between 2`, `${bandits[1]!.name} overcome`]);
    expect(() => addExperience(t.world, storyId, { fight: true, shared: 0 })).toThrow(/No opponent is down/);
  });

  it("an opponent with no Challenge Rating is listed and worth what you type", async () => {
    const storyId = await ready();
    const sarah = personId(t.world, "Sarah");
    t.play.setCast(t.world, storyId, { personId: sarah, present: true, state: "" });
    setSheet(t.world, sarah, sheetFromClass(cls("Rogue"), 1, null, null, { full: true }).sheet);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah, side: "against", surprised: false }] }, { writing: false });
    changeHitPoints(t.world, storyId, { personId: sarah, action: "damage", amount: 99, kind: "Slashing", knockOut: true }, { writing: false });
    expect(experienceView(t.world, storyId)!.foes).toEqual([{ personId: sarah, name: "Sarah", xp: null }]);
    expect(() => addExperience(t.world, storyId, { fight: true })).toThrow(/Type what they were worth/);
    addExperience(t.world, storyId, { amount: 50, why: "Sarah" });
    expect(sheetOf(t.world, sam()).experience).toBe(50);
  });

  it("in a world played Light a job still counts, and no opponent is offered", async () => {
    const storyId = await ready("light");
    expect(experienceView(t.world, storyId)).toMatchObject({ level: 1, foes: [], jobs: { low: 50, moderate: 75, high: 100 } });
    addExperience(t.world, storyId, { amount: 100, why: "a job" });
    expect(sheetOf(t.world, sam()).experience).toBe(100);
  });

  it("someone with no sheet is asked for one first, and a sheet that does not say its class still shows a level by its Hit Point Dice", async () => {
    setSetting(t.world, { mode: "full" });
    const storyId = await startStory(t, []);
    expect(experienceView(t.world, storyId)).toMatchObject({ hasSheet: false, level: null, made: false, progress: null, jobs: null });
    expect(() => addExperience(t.world, storyId, { amount: 50 })).toThrow(/has no sheet yet/);
    setSheet(t.world, sam(), sheetFromClass(cls("Fighter"), 3, null, null, { full: true }).sheet);
    expect(experienceView(t.world, storyId)).toMatchObject({ hasSheet: true, level: 3, made: false, className: null, jobs: { low: 150, moderate: 225, high: 400 } });
  });

  it("serves both from the app's own addresses", async () => {
    const storyId = await ready();
    const path = `/api/worlds/${t.world.id}/stories/${storyId}`;
    const took = await call<PlayState>("POST", `${path}/experience`, { amount: 300, why: "the first job" });
    expect(took.status).toBe(200);
    expect(took.json.rulebook?.experience).toMatchObject({ experience: 300, progress: { ready: true } });
    const refused = await call<{ error: string }>("POST", `${path}/experience`, { amount: "lots" });
    expect(refused.status).toBe(400);

    const base = `/api/worlds/${t.world.id}/rulebook`;
    const first = await call<{ species: OwnSpecies[] }>("GET", base);
    expect(first.json.species).toEqual([]);
    const put = await call<{ species: OwnSpecies[] }>("PUT", `${base}/species`, { species: [MOSSLING, SKYFOLK] });
    expect(put.status).toBe(200);
    expect(put.json.species.map((s) => s.id)).toEqual(["own:mossling", "own:skyfolk"]);
    expect(ownSpecies(t.world)).toEqual(put.json.species);
    expect(worldView(t.world).species).toEqual(put.json.species);
    const bad = await call<{ error: string }>("PUT", `${base}/species`, { species: [{ name: "Mossling", like: "species:dragon" }] });
    expect(bad.status).toBe(400);
    expect(bad.json.error).toBe("Mossling can play as one of the rule book's species, or as none of them.");
    // A refused list changes nothing.
    expect(ownSpecies(t.world)).toEqual(put.json.species);
    // Taking one off again leaves a sheet made as it readable: it only names a species the world no longer has.
    setSheet(t.world, sam(), { ...fighterSheet(), character: { cls: "class:fighter", level: 1, background: null, species: "own:skyfolk", choices: null } });
    setOwnSpecies(t.world, [put.json.species[0]]);
    expect(sheetOf(t.world, sam()).character?.species).toBe("own:skyfolk");
    expect(ownSpecies(t.world).map((s) => s.name)).toEqual(["Mossling"]);
  });

  it("tells the narrator nothing of experience, of the next level, or of a species nobody in the story is", async () => {
    const storyId = await ready();
    setOwnSpecies(t.world, [MOSSLING]);
    addExperience(t.world, storyId, { amount: 300, why: "the first job" });
    t.play.send(t.world, storyId, { text: "I hand the job slip back.", note: "" });
    await t.play.settled(t.world, storyId);
    const reply = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const sent = t.play.promptView(t.world, storyId, reply.id, reply.variant!.id);
    const everything = [...sent.system, ...sent.messages.flatMap((m) => m.parts)].map((p) => p.text).join("\n");
    expect(everything).not.toMatch(/Experience Points|\bXP\b|level 2|Mossling|the first job/i);
    // What they are now is told, in a line of words under the cast (R44).
    expect(sent.system.find((part) => part.label === "Their sheets")?.text).toContain("- Sam Calloway: a level 1 Fighter.");
  });
});
