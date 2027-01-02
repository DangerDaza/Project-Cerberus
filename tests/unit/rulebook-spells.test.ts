// Spells and spell slots, the Full way. Each table and rule the code follows
// is held against the book's own data, and a casting played in a story is
// read back from the story's own lines.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { CreatureEntry, RuleBlock, RuleStatBlock, RuleTable, SpellEntry } from "../../src/shared/rulebook.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import { ABILITY_NAME, BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import type { ClassEntry } from "../../src/shared/rulebook.ts";
import { sheetFromClass } from "../../src/shared/rulebook-character.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import {
  CASTER_CLASSES,
  FULL_CASTER_SLOTS,
  HALF_CASTER_SLOTS,
  PACT_SLOTS,
  cantripTier,
  castCost,
  castHead,
  castingFromStatBlock,
  castingOf,
  concentrationDc,
  effectDice,
  effectWords,
  heldLine,
  heldNumbers,
  pickSlot,
  readCasting,
  slotWords,
  slotsFor,
  slotsLeft,
  spellAttackBonus,
  spellEffect,
  spellFacts,
  spellSaveDc,
  type Casting,
  type SpellEvent,
} from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { bookPartSpells, castSpell, castingView, effectOf, spellLines, toldOf } from "../../src/server/rulebook/cast.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { spellNamed, spellText, srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string => JSON.stringify(blocksOf(id)).replace(/\u2019/g, "'");
const spells = book.ofKind("spell") as SpellEntry[];
const spell = (name: string): SpellEntry => spellNamed(name) ?? fail(`no spell ${name}`);
const fx = (name: string) => effectOf(spell(name));
const creatures = book.ofKind("creature") as CreatureEntry[];
const blockOf = (name: string): RuleStatBlock => {
  const entry = creatures.find((c) => c.name === name) ?? fail(`no stat block ${name}`);
  return book.entry(entry.id)?.statBlock ?? fail(`no printed stat block for ${name}`);
};
const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

/** Where each class's Features table is printed. */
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
const featuresTable = (classId: string): RuleTable => {
  const found = blocksOf(TABLE_AT[classId]!).find((b): b is RuleTable => b.type === "table" && /Features$/.test(b.title ?? ""));
  return found ?? fail(`no Features table for ${classId}`);
};

describe("spell slots, by the book", () => {
  it("gives every spellcasting class the slots of its own table, level by level", () => {
    expect(Object.keys(CASTER_CLASSES).sort()).toEqual(Object.keys(TABLE_AT).sort());
    for (const [classId, c] of Object.entries(CASTER_CLASSES)) {
      const table = featuresTable(classId);
      expect(table.rows).toHaveLength(20);
      table.rows.forEach((row, i) => {
        const level = i + 1;
        expect(Number(row[0])).toBe(level);
        const got = slotsFor(classId, level)!;
        if (c.slots === "pact") {
          const count = Number(row[table.columns.indexOf("Spell Slots")]);
          const slotLevel = Number(row[table.columns.indexOf("Slot Level")]);
          expect(got.pact).toEqual({ count, level: slotLevel });
          expect(PACT_SLOTS[i]).toEqual([count, slotLevel]);
          expect(got.slots).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
        } else {
          const printed = Array.from({ length: 9 }, (_, s) => {
            const at = table.columns.indexOf(String(s + 1));
            const cell = at < 0 ? "" : row[at]!;
            return /^\d+$/.test(cell) ? Number(cell) : 0;
          });
          expect(got.slots, `${classId} at level ${level}`).toEqual(printed);
          expect(got.pact).toBeNull();
          expect((c.slots === "full" ? FULL_CASTER_SLOTS : HALF_CASTER_SLOTS)[i]).toEqual(printed.filter((n) => n > 0));
        }
      });
    }
    expect(slotsFor("fighter", 5)).toBeUndefined();
    // A sheet started from a spellcasting class carries them, in a world played the Full way.
    const classes = book.ofKind("class") as ClassEntry[];
    const cleric = sheetFromClass(classes.find((c) => c.name === "Cleric")!, 5, null, null, { full: true });
    expect(cleric.sheet.casting).toEqual({ ability: "wis", level: 5, slots: [4, 3, 2, 0, 0, 0, 0, 0, 0], pact: null, dc: null, attack: null, spells: [] });
    expect(cleric.left.join("\n")).toContain("They cast spells with Wisdom. Spell slots: 4 of level 1, 3 of level 2, 2 of level 3. Which spells they have is theirs to choose");
    const warlock = sheetFromClass(classes.find((c) => c.name === "Warlock")!, 3, null, null, { full: true });
    expect(warlock.sheet.casting).toMatchObject({ ability: "cha", pact: { count: 2, level: 2 } });
    expect(warlock.left.join("\n")).toContain("They cast spells with Charisma. Pact Magic: 2 of level 2.");
    expect(sheetFromClass(classes.find((c) => c.name === "Cleric")!, 5).sheet).not.toHaveProperty("casting");
    expect(slotsFor("class:wizard", 5)!.slots).toEqual([4, 3, 2, 0, 0, 0, 0, 0, 0]);
  });

  it("gives each class the spellcasting ability its feature names", () => {
    for (const [classId, c] of Object.entries(CASTER_CLASSES)) {
      const name = classId[0]!.toUpperCase() + classId.slice(1);
      expect(words(c.section), classId).toMatch(new RegExp(`${ABILITY_NAME[c.ability]} is (your|the) spellcasting ability for your ${name} spells`));
      expect(slotsFor(classId, 1)!.ability).toBe(c.ability);
    }
  });

  it("works out the spell save DC and the spell attack bonus by the book's two sums", () => {
    expect(words("spells/casting-spells/effects/saving-throws")).toContain("8 + your spellcasting ability modifier + your Proficiency Bonus");
    expect(words("spells/casting-spells/effects/attack-rolls")).toContain("your spellcasting ability modifier + your Proficiency Bonus");
    const sheet = { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 8 }, proficiency: 3 };
    expect(spellSaveDc(sheet, { ability: "wis", dc: null })).toBe(14);
    expect(spellAttackBonus(sheet, { ability: "wis", attack: null })).toBe(6);
    expect(spellSaveDc(sheet, { ability: "cha", dc: null })).toBe(10);
    // A stat block's printed numbers stand in place of the sums.
    expect(spellSaveDc(sheet, { ability: "wis", dc: 17 })).toBe(17);
    expect(spellAttackBonus(sheet, { ability: "wis", attack: 9 })).toBe(9);
  });

  it("spends a slot of the spell's level or higher, the lowest first", () => {
    expect(words("spells/casting-spells/spell-level/spell-slots")).toContain("you expend a slot of that spell's level or higher");
    const c: Pick<Casting, "slots" | "pact"> = { slots: [2, 1, 0, 0, 0, 0, 0, 0, 0], pact: { count: 1, level: 2 } };
    const fresh = castingOf([], 1);
    expect(pickSlot(c, fresh, 1, 0)).toEqual({ level: 1, pact: false });
    expect(pickSlot(c, fresh, 2, 0)).toEqual({ level: 2, pact: false });
    expect(pickSlot(c, fresh, 1, 2)).toEqual({ level: 2, pact: false });
    expect(pickSlot(c, fresh, 3, 0)).toEqual({ problem: "They have no spell slot of level 3 or higher left." });
    expect(pickSlot(c, fresh, 2, 1)).toEqual({ problem: "A level 2 spell needs a spell slot of level 2 or higher." });
    // With the ordinary level 2 slot spent, Pact Magic's is next.
    const one: SpellEvent[] = [{ type: "cast", personId: 1, spell: "Hold Person", how: "slot", slot: 2, concentration: true }];
    expect(pickSlot(c, castingOf(one, 1), 2, 0)).toEqual({ level: 2, pact: true });
    expect(slotsLeft(c, castingOf(one, 1))).toEqual([
      { level: 1, left: 2, of: 2, pact: false },
      { level: 2, left: 0, of: 1, pact: false },
      { level: 2, left: 1, of: 1, pact: true },
    ]);
    expect(slotWords(c)).toBe("Spell slots: 2 of level 1, 1 of level 2. Pact Magic: 1 of level 2.");
  });

  it("reads slots, the day's castings and Concentration back from what happened", () => {
    expect(words("spells/casting-spells/spell-level/spell-slots")).toContain("Finishing a Long Rest restores any expended spell slots");
    expect(words("classes/warlock/warlock-class-features/level-1-pact-magic")).toMatch(/regain all expended Pact Magic spell slots when you finish a Short or Long Rest/);
    const events: SpellEvent[] = [
      { type: "cast", personId: 1, spell: "Bless", how: "slot", slot: 1, concentration: true },
      { type: "cast", personId: 1, spell: "Fireball", how: "slot", slot: 3, concentration: false },
      { type: "cast", personId: 2, spell: "Hex", how: "pact", slot: 2, concentration: true },
      { type: "cast", personId: 1, spell: "Fear", how: "day", slot: 3, concentration: true },
      { type: "cast", personId: 1, spell: "Fire Bolt", how: "cantrip", slot: 0, concentration: false },
      { type: "cast", personId: 1, spell: "Fireball", how: "again", slot: 3, concentration: false },
    ];
    expect(castingOf(events, 1)).toEqual({ spent: [1, 0, 1, 0, 0, 0, 0, 0, 0], pactSpent: 0, used: { fear: 1 }, holding: "Fear" });
    expect(castingOf(events, 2)).toEqual({ spent: [0, 0, 0, 0, 0, 0, 0, 0, 0], pactSpent: 1, used: {}, holding: "Hex" });
    expect(castingOf([...events, { type: "lost", personId: 1 }], 1).holding).toBe("");
    expect(castingOf([...events, { type: "lost", personId: 1 }], 2).holding).toBe("Hex");
    // A new scene: nobody is still concentrating, and nothing comes back.
    const next = castingOf([...events, { type: "scene" }], 2);
    expect(next).toEqual({ spent: [0, 0, 0, 0, 0, 0, 0, 0, 0], pactSpent: 1, used: {}, holding: "" });
    // A Short Rest brings back Pact Magic only; a Long Rest everything.
    expect(castingOf([...events, { type: "rest", personId: 2, kind: "short" }], 2).pactSpent).toBe(0);
    expect(castingOf([...events, { type: "rest", personId: 1, kind: "short" }], 1).spent).toEqual([1, 0, 1, 0, 0, 0, 0, 0, 0]);
    // A Long Rest is slept through, and sleep ends Concentration.
    expect(castingOf([...events, { type: "rest", personId: 1, kind: "long" }], 1)).toEqual({ spent: [0, 0, 0, 0, 0, 0, 0, 0, 0], pactSpent: 0, used: {}, holding: "" });
  });

  it("sets the number to keep Concentration by the book's sentence", () => {
    const text = words("rules-glossary/rules-definitions/concentration");
    expect(text).toContain("The DC equals 10 or half the damage taken (round down), whichever number is higher, up to a maximum DC of 30");
    expect(text).toMatch(/Constitution saving throw/);
    expect(concentrationDc(1)).toBe(10);
    expect(concentrationDc(21)).toBe(10);
    expect(concentrationDc(22)).toBe(11);
    expect(concentrationDc(45)).toBe(22);
    expect(concentrationDc(200)).toBe(30);
  });

  it("reads a sheet's spellcasting, and says what is wrong with one", () => {
    const good = readCasting({ ability: "int", level: 5, slots: [4, 3, 2], spells: [{ name: " Fireball " }, { name: "Fear", per: 1, asLevel: 4 }, { name: "Light", per: -1 }] });
    expect(good).toEqual({
      casting: {
        ability: "int",
        level: 5,
        slots: [4, 3, 2, 0, 0, 0, 0, 0, 0],
        pact: null,
        dc: null,
        attack: null,
        spells: [
          { name: "Fireball", per: 0, asLevel: 0 },
          { name: "Fear", per: 1, asLevel: 4 },
          { name: "Light", per: -1, asLevel: 0 },
        ],
      },
    });
    expect(readCasting(undefined)).toEqual({ casting: undefined });
    expect(readCasting({ ability: "luck" })).toEqual({ problem: "Say which ability they cast spells with." });
    expect(readCasting({ ability: "int", level: 21 })).toHaveProperty("problem");
    expect(readCasting({ ability: "int", slots: [10] })).toHaveProperty("problem");
    expect(readCasting({ ability: "int", pact: { count: 2, level: 0 } })).toEqual({ problem: "Pact Magic slots have a level from 1 to 9." });
    expect(readCasting({ ability: "int", pact: { count: 0, level: 0 } })).toHaveProperty("casting.pact", null);
    expect(readCasting({ ability: "int", dc: 99 })).toHaveProperty("problem");
    expect(readCasting({ ability: "int", spells: [{ name: "Light" }, { name: "light" }] })).toEqual({ problem: "light is on the sheet twice." });
    expect(readCasting({ ability: "int", spells: [{ name: "" }] })).toEqual({ problem: "Every spell on a sheet needs its name." });
    // The server holds every name against the book.
    expect(() => setSheetOf({ casting: { ability: "int", spells: [{ name: "Fireball of Doom" }] } })).toThrow(/"Fireball of Doom" is not a spell of the rule book/);
  });
});

/** A sheet checked the way the server checks one, with no world behind it. */
function setSheetOf(raw: unknown): unknown {
  const t = makeTestApp();
  try {
    return setSheet(t.world, personId(t.world, "Sam Calloway"), raw);
  } finally {
    t.cleanup();
  }
}

describe("what a spell asks of the dice, read from the book's own words", () => {
  it("reads a spell attack and its damage", () => {
    expect(fx("Fire Bolt")).toEqual({
      attack: "ranged",
      save: null,
      half: false,
      damage: [{ count: 1, sides: 10, plus: 0, kind: "Fire", mod: false }],
      heal: null,
      perSlot: null,
      cantrip: { count: 1, sides: 10 },
      when: "cast",
    });
    expect(spellText(spell("Fire Bolt"))).toContain("Make a ranged spell attack against the target. On a hit, the target takes 1d10 Fire damage.");
    expect(fx("Guiding Bolt")).toMatchObject({ attack: "ranged", damage: [{ count: 4, sides: 6, kind: "Radiant" }], perSlot: { count: 1, sides: 6 } });
    expect(fx("Shocking Grasp")).toMatchObject({ attack: "melee", damage: [{ count: 1, sides: 8, kind: "Lightning" }] });
    expect(fx("Chromatic Orb")).toMatchObject({ attack: "ranged", damage: [{ count: 3, sides: 8, kind: "" }] });
    // "Force damage equal to 4d12 plus your spellcasting ability modifier".
    expect(fx("Arcane Sword")).toMatchObject({ attack: "melee", damage: [{ count: 4, sides: 12, kind: "Force", mod: true }] });
    // Its explosion afterwards is a saving throw of its own, and its higher slot raises only that: the app rolls the attack.
    expect(fx("Ice Knife")).toMatchObject({ attack: "ranged", save: null, damage: [{ count: 1, sides: 10, kind: "Piercing" }], perSlot: null });
  });

  it("reads a saving throw, its damage, and whether a success halves it", () => {
    expect(fx("Fireball")).toEqual({
      attack: null,
      save: "dex",
      half: true,
      damage: [{ count: 8, sides: 6, plus: 0, kind: "Fire", mod: false }],
      heal: null,
      perSlot: { count: 1, sides: 6, plus: 0, kind: "", all: false },
      cantrip: null,
      when: "cast",
    });
    expect(spellText(spell("Fireball"))).toContain("makes a Dexterity saving throw, taking 8d6 Fire damage on a failed save or half as much damage on a successful one");
    expect(fx("Sacred Flame")).toMatchObject({ save: "dex", half: false, damage: [{ count: 1, sides: 8, kind: "Radiant" }], cantrip: { count: 1, sides: 8 } });
    expect(fx("Disintegrate")).toMatchObject({ save: "dex", half: false, damage: [{ count: 10, sides: 6, plus: 40, kind: "Force" }], perSlot: { count: 3, sides: 6 } });
    expect(fx("Flame Strike")).toMatchObject({ save: "dex", half: true, damage: [{ count: 5, sides: 6, kind: "Fire" }, { count: 5, sides: 6, kind: "Radiant" }], perSlot: { count: 1, sides: 6, all: true } });
    expect(fx("Ice Storm")).toMatchObject({ damage: [{ count: 2, sides: 10, kind: "Bludgeoning" }, { count: 4, sides: 6, kind: "Cold" }], perSlot: { count: 1, sides: 10, kind: "Bludgeoning" } });
    expect(fx("Vitriolic Sphere")).toMatchObject({ save: "dex", half: true, damage: [{ count: 10, sides: 4, kind: "Acid" }], perSlot: { count: 2, sides: 4 } });
    // The saving throw that decides the damage, not the first one the text happens to name.
    expect(spellText(spell("Conjure Animals"))).toContain("Advantage on Strength saving throws");
    expect(fx("Conjure Animals")).toMatchObject({ save: "dex", damage: [{ count: 3, sides: 10, kind: "Slashing" }] });
    // A saving throw and nothing to roll after it.
    expect(fx("Hold Person")).toEqual({ attack: null, save: "wis", half: false, damage: [], heal: null, perSlot: null, cantrip: null, when: "cast" });
  });

  it("reads healing", () => {
    expect(fx("Cure Wounds")).toMatchObject({ attack: null, save: null, heal: { count: 2, sides: 8, mod: true }, perSlot: { count: 2, sides: 8 } });
    expect(fx("Healing Word")).toMatchObject({ heal: { count: 2, sides: 4, mod: true }, perSlot: { count: 2, sides: 4 } });
    expect(fx("Mass Cure Wounds")).toMatchObject({ heal: { count: 5, sides: 8, mod: true }, perSlot: { count: 1, sides: 8 } });
    expect(fx("Prayer of Healing")).toMatchObject({ heal: { count: 2, sides: 8, mod: false } });
    expect(fx("Regenerate")).toMatchObject({ heal: { count: 4, sides: 8, plus: 15 } });
    expect(fx("Heal")).toMatchObject({ heal: { count: 0, sides: 0, plus: 70 }, perSlot: { count: 0, plus: 10 } });
  });

  it("rolls nothing for a spell whose words are not one of the regular forms", () => {
    for (const name of ["Bless", "Detect Magic", "Find Steed", "Conjure Celestial", "Power Word Heal", "Wish"]) expect(fx(name), name).toBeNull();
    // Magic Missile asks for no roll, and is read for what it is: darts that strike (tests/unit/rulebook-shots.test.ts).
    expect(fx("Magic Missile")).toMatchObject({ attack: null, save: null, heal: null, sure: true });
    // A saving throw against a number the spell fixes itself is not one against the caster's spell save DC.
    expect(spellText(spell("Contact Other Plane"))).toContain("DC 15 Intelligence saving throw");
    expect(fx("Contact Other Plane")).toBeNull();
  });

  it("finds every die it reads in the spell's own text, across the whole book", () => {
    const count = { attack: 0, save: 0, saveDamage: 0, heal: 0, sure: 0, nothing: 0 };
    for (const e of spells) {
      const effect = effectOf(e);
      const text = spellText(e);
      if (!effect) {
        count.nothing += 1;
        continue;
      }
      if (effect.attack) {
        count.attack += 1;
        expect(text, e.name).toMatch(new RegExp(`[Mm]ake (?:a|one) ${effect.attack} spell attack`));
      }
      if (effect.save) {
        count.save += 1;
        expect(text, e.name).toContain(`${ABILITY_NAME[effect.save]} saving throw`);
        if (effect.damage.length > 0) count.saveDamage += 1;
      }
      if (effect.heal) count.heal += 1;
      for (const d of [...effect.damage, ...(effect.heal ? [effect.heal] : [])]) {
        if (d.count > 0) expect(text, e.name).toContain(`${d.count}d${d.sides}`);
        if (d.kind) expect(text, e.name).toContain(`${d.kind} damage`);
        if (d.mod) expect(text, e.name).toContain("plus your spellcasting ability modifier");
      }
      if (effect.half) expect(text, e.name).toMatch(/[Hh]alf as much (?:of the initial )?damage|half the initial damage/);
      if (effect.sure) count.sure += 1;
      // One thing at a time: an attack, or a saving throw, or healing. What strikes with no roll is none of them.
      expect([effect.attack, effect.save, effect.heal].filter((x) => x !== null), e.name).toHaveLength(effect.sure || e.name === "Power Word Kill" ? 0 : 1);
    }
    expect(spells).toHaveLength(339);
    expect(count).toEqual({ attack: 21, save: 127, saveDamage: 57, heal: 7, sure: 1, nothing: 182 });
  });

  it("adds what a higher spell slot and a cantrip's level add, as the book's own lines say", () => {
    const dice = (name: string, above: number, casterLevel = 1, modifier = 0) => effectDice(fx(name)!, { above, casterLevel, modifier });
    expect(spell("Fireball").scaling).toBe("Using a Higher-Level Spell Slot. The damage increases by 1d6 for each spell slot level above 3.");
    expect(dice("Fireball", 0).damage).toEqual([{ count: 8, sides: 6, plus: 0, kind: "Fire" }]);
    expect(dice("Fireball", 2).damage).toEqual([{ count: 10, sides: 6, plus: 0, kind: "Fire" }]);
    expect(dice("Flame Strike", 1).damage.map((d) => d.count)).toEqual([6, 6]);
    expect(dice("Ice Storm", 1).damage.map((d) => `${d.count}d${d.sides}`)).toEqual(["3d10", "4d6"]);
    expect(dice("Disintegrate", 1).damage).toEqual([{ count: 13, sides: 6, plus: 40, kind: "Force" }]);
    expect(dice("Cure Wounds", 2, 1, 3).heal).toEqual({ count: 6, sides: 8, plus: 3, kind: "" });
    expect(dice("Heal", 2).heal).toEqual({ count: 0, sides: 0, plus: 90, kind: "" });
    expect(dice("Arcane Sword", 0, 1, 4).damage).toEqual([{ count: 4, sides: 12, plus: 4, kind: "Force" }]);
    // Every cantrip that grows: the dice the book prints for levels 5, 11 and 17.
    let grown = 0;
    for (const e of spells) {
      const effect = effectOf(e);
      if (!effect?.cantrip) continue;
      grown += 1;
      const printed = /levels 5 \((\d+)d(\d+)\), 11 \((\d+)d\d+\), and 17 \((\d+)d\d+\)/.exec(e.scaling ?? "") ?? fail(`${e.name}: no upgrade line`);
      const at = (level: number): number => effectDice(effect, { above: 0, casterLevel: level, modifier: 0 }).damage[0]!.count;
      expect([at(1), at(4), at(5), at(10), at(11), at(16), at(17), at(20)], e.name).toEqual([effect.damage[0]!.count, effect.damage[0]!.count, Number(printed[1]), Number(printed[1]), Number(printed[3]), Number(printed[3]), Number(printed[4]), Number(printed[4])]);
    }
    expect(grown).toBe(11);
    expect([1, 4, 5, 10, 11, 16, 17, 20].map(cantripTier)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it("says what it will roll in a line", () => {
    const say = (name: string, above = 0) => effectWords(fx(name), fx(name) ? effectDice(fx(name)!, { above, casterLevel: 5, modifier: 3 }) : { damage: [], heal: null }, { dc: 14, bonus: 6 });
    expect(say("Fire Bolt")).toBe("A ranged spell attack, +6 to hit, against each target. On a hit: 2d10 Fire damage.");
    expect(say("Fireball", 1)).toBe("Each target makes a Dexterity saving throw against 14. 9d6 Fire damage, rolled once for all of them, half on a success.");
    expect(say("Sacred Flame")).toBe("Each target makes a Dexterity saving throw against 14. 2d8 Radiant damage, rolled once for all of them, none on a success.");
    expect(say("Hold Person")).toBe("Each target makes a Wisdom saving throw against 14. The app rolls the saving throw only.");
    expect(say("Cure Wounds")).toBe("Each target regains 2d8 + 3 Hit Points.");
    expect(say("Bless")).toBe("");
  });
});

describe("a stat block's Spellcasting", () => {
  it("reads the ability, the printed numbers and the spells by how often each is cast", () => {
    const dragon = castingFromStatBlock(blockOf("Adult Black Dragon"));
    expect(dragon.casting).toEqual({
      ability: "cha",
      level: 1,
      slots: [0, 0, 0, 0, 0, 0, 0, 0, 0],
      pact: null,
      dc: 17,
      attack: 9,
      spells: [
        { name: "Acid Arrow", per: -1, asLevel: 3 },
        { name: "Detect Magic", per: -1, asLevel: 0 },
        { name: "Fear", per: -1, asLevel: 0 },
        { name: "Speak with Dead", per: 1, asLevel: 0 },
        { name: "Vitriolic Sphere", per: 1, asLevel: 0 },
      ],
    });
    const mage = castingFromStatBlock(blockOf("Mage")).casting!;
    expect(mage).toMatchObject({ ability: "int", dc: 14, attack: null });
    expect(mage.spells).toContainEqual({ name: "Fireball", per: 2, asLevel: 4 });
    expect(castingFromStatBlock(blockOf("Wolf"))).toEqual({ notes: [] });
  });

  it("finds every spell a stat block names in the book, and puts the spellcasting on the sheet", () => {
    let casters = 0;
    for (const c of creatures) {
      const block = book.entry(c.id)?.statBlock;
      if (!block) continue;
      const got = castingFromStatBlock(block);
      // Some have no Spellcasting and cast a spell as a Bonus Action or an action of its own all the same (docs/rulebook.md R228, R248), or as a Legendary Action (R252).
      // A Pit Fiend's Hellfire Spellcasting casts two at once, and is left to the story.
      const printed = block.sections.some((s) => s.entries.some((e) => /^Spellcasting\b/.test(e.name) || (s.title === "Bonus Actions" && / casts /.test(e.text)) || (s.title === "Legendary Actions" && /^The \w+ casts /.test(e.text)) || (s.title === "Actions" && !e.name.startsWith("Hellfire Spellcasting") && / casts (?:the )?\*/.test(e.text))));
      expect(!!got.casting, c.name).toBe(printed);
      if (!got.casting) continue;
      casters += 1;
      expect(got.casting.spells.length, c.name).toBeGreaterThan(0);
      for (const s of got.casting.spells) expect(spellNamed(s.name), `${c.name}: ${s.name}`).toBeDefined();
      expect(sheetFromStatBlock(c, block).sheet.casting).toEqual(got.casting);
      expect(sheetFromStatBlock(c).sheet).not.toHaveProperty("casting");
    }
    expect(casters).toBe(64);
  });
});

describe("casting in words", () => {
  it("says a casting, its cost and what became of Concentration", () => {
    expect(castHead({ who: "Ada", spell: "Fireball", how: "slot", results: [{ targetId: 2, target: "Bo", damage: [] }, { targetId: 3, target: "Cy", damage: [] }] })).toBe("Spell. Ada casts Fireball at Bo and Cy.");
    expect(castHead({ who: "Ada", spell: "Detect Magic", how: "ritual", results: [] })).toBe("Spell. Ada casts Detect Magic, as a ritual.");
    expect(castHead({ who: "Ada", spell: "Moonbeam", how: "again", results: [{ targetId: 2, target: "Bo", damage: [] }] })).toBe("Spell. Ada's Moonbeam, cast before, works again at Bo.");
    expect(castCost({ how: "slot", slot: 4, level: 3 })).toBe("A level 4 spell slot, above the spell's own level 3.");
    expect(castCost({ how: "pact", slot: 3, level: 3 })).toBe("A level 3 Pact Magic slot.");
    expect(castCost({ how: "cantrip", slot: 0, level: 0 })).toBe("A cantrip: no spell slot.");
    const held = { personId: 1, who: "Ada", spell: "Bless", mode: "normal" as const, bonus: 2, penalty: 0, because: [] };
    expect(heldLine({ ...held, why: "damage", dice: [12], dc: 10, kept: true })).toBe("Ada keeps concentrating on Bless.");
    expect(heldLine({ ...held, why: "damage", dice: [3], dc: 10, kept: false })).toBe("Ada loses concentration on Bless. It ends.");
    expect(heldLine({ ...held, why: "fell", dice: [], dc: 0, kept: false })).toBe("Ada is no longer concentrating on Bless. It ends.");
    expect(heldLine({ ...held, why: "stopped", dice: [], dc: 0, kept: false })).toBe("Ada stops concentrating on Bless. It ends.");
    expect(heldNumbers({ ...held, why: "damage", dice: [12], dc: 10, kept: true })).toBe("Concentration, a Constitution saving throw: d20 12 + 2 = 14 against 10.");
    expect(heldNumbers({ ...held, why: "fell", dice: [], dc: 0, kept: false })).toBe("");
  });
});

describe("a spell's heading in one line, where spells are chosen by name", () => {
  it("says school, casting time, range and duration as the book heads the spell", () => {
    expect(spellFacts(spell("Fireball"))).toBe("Evocation. Action; 150 feet; Instantaneous.");
    expect(spellFacts(spell("Bless"))).toBe("Enchantment. Action; 30 feet; Concentration, up to 1 minute.");
    expect(spellFacts(spell("Find Familiar"))).toBe("Conjuration. 1 hour or Ritual; 10 feet; Instantaneous.");
    // The book goes on to say when a Reaction is taken: that is left to the spell's own words.
    expect(spell("Counterspell").castingTime).toMatch(/^Reaction, which you take when/);
    expect(spellFacts(spell("Counterspell"))).toBe("Abjuration. Reaction; 60 feet; Instantaneous.");
  });

  it("has all four for every spell of the book, in a line short enough for a list", () => {
    for (const s of spells) {
      const line = spellFacts(s);
      expect(line, s.name).toMatch(/^[A-Z][a-z]+\. [^;]+; [^;]+; [^;]+\.$/);
      expect(line.length, s.name).toBeLessThanOrEqual(90);
    }
  });
});

describe("casting in a story", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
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

  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const vitals = (hpMax: number, ac: number) => ({ hpMax, ac, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const SPELLS = ["Fire Bolt", "Sacred Flame", "Fireball", "Cure Wounds", "Hold Person", "Bless", "Detect Magic", "Magic Missile"];
  /** Sam casts with Wisdom 16 and a +3 Proficiency Bonus at level 5: save DC 14, +6 to hit. Sarah has 40 Hit Points and Armor Class 13. */
  const ready = async (more: Record<string, unknown> = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), {
      scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 },
      proficiency: 3,
      vitals: vitals(24, 15),
      casting: { ability: "wis", level: 5, slots: [4, 3, 2], spells: SPELLS.map((name) => ({ name })), ...more },
    });
    setSheet(t.world, sarah(), { vitals: vitals(40, 13) });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const cast = (storyId: number, body: Record<string, unknown>): DiceRoll => castSpell(t.world, storyId, { personId: sam(), ...body }, { writing: false });
  const hurt = (storyId: number, who: number, amount: number): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount }, { writing: false });
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const lines = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice");
  const last = (storyId: number): string => lines(storyId).at(-1)!.text;
  const mine = (storyId: number) => castingView(t.world, storyId).find((c) => c.personId === sam())!;
  const left = (storyId: number): string => mine(storyId).slots.map((s) => `${s.left}/${s.of}`).join(" ");
  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  }

  it("is cast only in a world played the Full way, from a sheet, by someone who can", async () => {
    const plain = await startStory(t, ["Sarah"]);
    expect(() => cast(plain, { spell: "Fire Bolt", targets: [sarah()] })).toThrow(/Full way/);
    const storyId = await ready();
    expect(() => castSpell(t.world, storyId, { personId: sarah(), spell: "Fire Bolt", targets: [sam()] }, { writing: false })).toThrow(/Sarah has no spellcasting on their sheet/);
    expect(() => cast(storyId, { spell: "Wish" })).toThrow(/Sam Calloway does not have that spell/);
    expect(() => cast(storyId, { spell: "Fireball" })).toThrow(/Say who Fireball is cast at/);
    expect(() => cast(storyId, { spell: "Fire Bolt", targets: [sam()] })).toThrow(/Nobody attacks themselves/);
    expect(() => cast(storyId, { spell: "Fire Bolt", targets: [personId(t.world, "Dawn Reyes")] })).toThrow(/Dawn Reyes is not in the scene/);
    expect(() => cast(storyId, { spell: "Fireball", targets: [sarah()], ritual: true })).toThrow(/Fireball cannot be cast as a Ritual/);
    expect(() => cast(storyId, { spell: "Fireball", targets: [sarah()], slot: 2 })).toThrow(/needs a spell slot of level 3 or higher/);
    expect(() => cast(storyId, { spell: "Fireball", targets: [sarah()], slot: 5 })).toThrow(/they have no level 5 spell slot left/);
    expect(() => cast(storyId, { spell: "Fireball", targets: [sarah()], again: true })).toThrow(/has not cast Fireball in this story/);
    expect(() => cast(storyId, { stop: true })).toThrow(/not concentrating on a spell/);
    expect(() => castSpell(t.world, storyId, { personId: sam(), spell: "Bless" }, { writing: true })).toThrow(/still writing/);
    const card = BOOK_CONDITIONS.find((c) => c.name === "Stunned")!;
    const input: ConditionInput = { ...card, name: "Stunned", cause: "", target: "", how: "", strength: 2, seen: "open" };
    giveCondition(t.world, input, { personId: sam(), origin: "player", since: "" });
    expect(() => cast(storyId, { spell: "Bless" })).toThrow(/Stunned: Sam Calloway cannot cast a spell/);
    expect(lines(storyId)).toHaveLength(0);
  });

  it("casts a cantrip with a spell attack: no slot, the attack against Armor Class, the damage of its level", async () => {
    const storyId = await ready();
    const roll = cast(storyId, { spell: "Fire Bolt", targets: [sarah()] });
    // d20 10 + 6 = 16 against Armor Class 13; at caster level 5 a Fire Bolt is 2d10, and each die falls 4.
    expect(roll.cast).toMatchObject({ spell: "Fire Bolt", how: "cantrip", slot: 0, concentration: false, bonus: 6, dc: 14 });
    expect(roll.cast!.results[0]).toMatchObject({ target: "Sarah", attack: { how: "ranged", dice: [10], bonus: 6, ac: 13, hit: true, crit: false } });
    expect(roll.cast!.results[0]!.damage).toEqual([{ kind: "Fire", dice: [4, 4], sides: 10, plus: 0, total: 8 }]);
    expect(hp(storyId, sarah())).toBe(32);
    expect(last(storyId)).toBe(
      "Spell. Sam Calloway casts Fire Bolt at Sarah. Attack roll for Sam Calloway against Sarah, with Fire Bolt: d20 rolled 10, plus 6, total 16 against Armor Class 13. It hits. Sarah takes Fire damage: a light hurt. Sarah is now hurt.",
    );
    expect(left(storyId)).toBe("4/4 3/3 2/2");
    // A miss does nothing; a 20 doubles the dice.
    bookDice.d20 = falls(3);
    expect(cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!.results[0]).toMatchObject({ attack: { hit: false }, damage: [] });
    expect(hp(storyId, sarah())).toBe(32);
    bookDice.d20 = falls(20);
    expect(cast(storyId, { spell: "Fire Bolt", targets: [sarah()] }).cast!.results[0]!.damage[0]!.dice).toHaveLength(4);
    expect(hp(storyId, sarah())).toBe(16);
  });

  it("casts a spell with a saving throw: one slot, the damage rolled once, a saving throw each", async () => {
    const storyId = await ready();
    setSheet(t.world, walter(), { scores: { str: 10, dex: 18, con: 10, int: 10, wis: 10, cha: 10 }, saves: ["dex"], proficiency: 2, vitals: vitals(30, 12) });
    const roll = cast(storyId, { spell: "Fireball", targets: [sarah(), walter()] });
    // 8d6 with every die a 4 is 32. Sarah: d20 10 + 0 fails against 14. Walter: 10 + 4 + 2 = 16 succeeds, and takes half.
    expect(roll.cast).toMatchObject({ how: "slot", slot: 3, level: 3 });
    expect(roll.cast!.rolled).toEqual([{ kind: "Fire", dice: [4, 4, 4, 4, 4, 4, 4, 4], sides: 6, plus: 0, total: 32 }]);
    expect(roll.cast!.results.map((r) => [r.target, r.save!.success, r.save!.bonus, r.book?.type === "damage" ? r.book.taken : 0])).toEqual([
      ["Sarah", false, 0, 32],
      ["Walter Brask", true, 6, 16],
    ]);
    expect([hp(storyId, sarah()), hp(storyId, walter())]).toEqual([8, 14]);
    expect(last(storyId)).toBe(
      "Spell. Sam Calloway casts Fireball at Sarah and Walter Brask. Saving throw for Sarah, Dexterity, against Fireball: d20 rolled 10, total 10 against 14. Failed. Sarah takes Fire damage: a grave hurt. Sarah is now Bloodied: badly hurt. Saving throw for Walter Brask, Dexterity, against Fireball: d20 rolled 10, plus 6, total 16 against 14. Succeeded. Walter Brask takes Fire damage: a grave hurt. Walter Brask is now Bloodied: badly hurt.",
    );
    expect(left(storyId)).toBe("4/4 3/3 1/2");
    // One Undo takes the whole casting back: the slot, and what it did to both.
    t.play.undo(t.world, storyId);
    expect(left(storyId)).toBe("4/4 3/3 2/2");
    expect([hp(storyId, sarah()), hp(storyId, walter())]).toEqual([40, 30]);
  });

  it("spends the lowest slot that is high enough, a higher one when asked, and refuses when none is left", async () => {
    const storyId = await ready({ slots: [1, 0, 1, 1] });
    expect(cast(storyId, { spell: "Cure Wounds", targets: [sam()] }).cast).toMatchObject({ how: "slot", slot: 1 });
    // No level 1 or 2 slot is left, so the next Cure Wounds takes the level 3 one: 2d8 and 2d8 more for each level above 1.
    hurt(storyId, sam(), 23);
    const higher = cast(storyId, { spell: "Cure Wounds", targets: [sam()] });
    expect(higher.cast).toMatchObject({ how: "slot", slot: 3 });
    expect(higher.cast!.rolled[0]).toMatchObject({ dice: [4, 4, 4, 4, 4, 4], plus: 3, total: 27 });
    expect(hp(storyId, sam())).toBe(24);
    expect(left(storyId)).toBe("0/1 0/1 1/1");
    // A Fireball from the level 4 slot: 9d6.
    expect(cast(storyId, { spell: "Fireball", targets: [sarah()] }).cast!.rolled[0]!.dice).toHaveLength(9);
    expect(() => cast(storyId, { spell: "Fireball", targets: [sarah()] })).toThrow(/Sam Calloway: they have no spell slot of level 3 or higher left/);
    // A cantrip and a Ritual still cost nothing.
    expect(cast(storyId, { spell: "Detect Magic", ritual: true }).cast).toMatchObject({ how: "ritual", results: [] });
    expect(last(storyId)).toBe("Spell. Sam Calloway casts Detect Magic, as a ritual. Sam Calloway is concentrating on Detect Magic now.");
    expect(cast(storyId, { spell: "Sacred Flame", targets: [sarah()] }).cast).toMatchObject({ how: "cantrip" });
  });

  it("heals with a spell, and brings someone dying back up", async () => {
    const storyId = await ready();
    setSheet(t.world, walter(), { vitals: { ...vitals(20, 12), deathSaves: true } });
    hurt(storyId, walter(), 20);
    expect(standingIn(t.world, storyId, walter()).standing.state).toBe("dying");
    // 2d8 + 3 with each die a 4: 11.
    const roll = cast(storyId, { spell: "Cure Wounds", targets: [walter()] });
    expect(roll.cast!.results[0]!.book).toMatchObject({ type: "heal", amount: 11 });
    expect(standingIn(t.world, storyId, walter()).standing).toMatchObject({ state: "up", hp: 11 });
    expect(last(storyId)).toMatch(/^Spell\. Sam Calloway casts Cure Wounds at Walter Brask\. /);
    expect(last(storyId)).not.toMatch(/\d/);
  });

  it("keeps Concentration on one spell at a time, and a blow can break it", async () => {
    const storyId = await ready();
    const held = cast(storyId, { spell: "Hold Person", targets: [sarah()] });
    expect(held.cast).toMatchObject({ concentration: true, dropped: "", how: "slot", slot: 2 });
    expect(held.cast!.results[0]).toMatchObject({ save: { ability: "wis", success: false, dc: 14 }, damage: [] });
    expect(last(storyId)).toBe(
      "Spell. Sam Calloway casts Hold Person at Sarah. Saving throw for Sarah, Wisdom, against Hold Person: d20 rolled 10, total 10 against 14. Failed. Sam Calloway is concentrating on Hold Person now.",
    );
    expect(mine(storyId).holding).toBe("Hold Person");
    // A spell that needs no Concentration leaves it be; another that does ends the first.
    cast(storyId, { spell: "Fire Bolt", targets: [sarah()] });
    expect(mine(storyId).holding).toBe("Hold Person");
    expect(cast(storyId, { spell: "Bless" }).cast).toMatchObject({ concentration: true, dropped: "Hold Person" });
    expect(last(storyId)).toBe("Spell. Sam Calloway casts Bless. Sam Calloway is no longer concentrating on Hold Person. It ends. Sam Calloway is concentrating on Bless now.");
    expect(mine(storyId).holding).toBe("Bless");

    // Hurt for 6: a Constitution saving throw against 10. A 10 on the die keeps it; a 9 loses it.
    const kept = hurt(storyId, sam(), 6);
    expect(kept.held).toMatchObject({ spell: "Bless", why: "damage", dice: [10], bonus: 0, dc: 10, kept: true });
    expect(last(storyId)).toMatch(/Sam Calloway keeps concentrating on Bless\.$/);
    expect(mine(storyId).holding).toBe("Bless");
    bookDice.d20 = falls(9);
    const lost = hurt(storyId, sam(), 6);
    expect(lost.held).toMatchObject({ why: "damage", dice: [9], kept: false });
    expect(last(storyId)).toMatch(/Sam Calloway loses concentration on Bless\. It ends\.$/);
    expect(mine(storyId).holding).toBe("");
    // Undo gives it back, because nothing was stored.
    t.play.undo(t.world, storyId);
    expect(mine(storyId).holding).toBe("Bless");
  });

  it("ends Concentration when they fall, when they let go, when an attack breaks it, and with a new scene", async () => {
    const storyId = await ready();
    setSheet(t.world, sarah(), { vitals: vitals(40, 13), attacks: [{ name: "Knife", reach: "melee", span: "reach 5 ft.", bonus: 9, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" }] });
    cast(storyId, { spell: "Bless" });
    // An attack that hits for 6: the saving throw is made in the attack's own line.
    bookDice.d20 = falls(12, 4);
    const struck = attackWith(t.world, storyId, { personId: sarah(), targetId: sam(), attack: "Knife" }, { writing: false });
    expect(struck.held).toMatchObject({ spell: "Bless", dice: [4], kept: false });
    expect(mine(storyId).holding).toBe("");

    bookDice.d20 = falls(10);
    cast(storyId, { spell: "Bless" });
    cast(storyId, { stop: true });
    expect(last(storyId)).toBe("Sam Calloway stops concentrating on Bless. It ends.");
    expect(mine(storyId).holding).toBe("");

    // Down: it ends with no roll. (48 on 24 Hit Points leaves a spared character out, not dead.)
    cast(storyId, { spell: "Bless" });
    const fell = hurt(storyId, sam(), 48);
    expect(fell.held).toMatchObject({ why: "fell", dice: [], kept: false });
    expect(mine(storyId).holding).toBe("");
    expect(() => cast(storyId, { spell: "Bless" })).toThrow(/Sam Calloway is down, and casts nothing/);

    // A new scene ends whatever anyone still holds; the slots stay spent.
    changeHitPoints(t.world, storyId, { action: "set", personId: sam(), amount: 20 }, { writing: false });
    cast(storyId, { spell: "Hold Person", targets: [sarah()] });
    expect(mine(storyId).holding).toBe("Hold Person");
    t.play.endScene(t.world, storyId, { scene: { place: "The yard behind the house", storyTime: "2026-03-03T20:10", weather: "Rain" }, castIds: [sarah()] });
    expect(mine(storyId).holding).toBe("");
    expect(castingNow(t.world, storyId, sam()).spent).toEqual([3, 1, 0, 0, 0, 0, 0, 0, 0]);
    expect(left(storyId)).toBe("1/4 2/3 2/2");
  });

  it("breaks a target's own Concentration with a spell's damage", async () => {
    const storyId = await ready();
    setSheet(t.world, sarah(), { vitals: vitals(40, 13), casting: { ability: "cha", spells: [{ name: "Bless", per: -1 }] } });
    castSpell(t.world, storyId, { personId: sarah(), spell: "Bless" }, { writing: false });
    expect(castingNow(t.world, storyId, sarah()).holding).toBe("Bless");
    // The Fireball does 32: the saving throw to keep Bless is against 16, and a 10 on the die fails it.
    const roll = cast(storyId, { spell: "Fireball", targets: [sarah()] });
    expect(roll.cast!.results[0]!.held).toMatchObject({ who: "Sarah", spell: "Bless", dc: 16, kept: false });
    expect(last(storyId)).toMatch(/Sarah loses concentration on Bless\. It ends\.$/);
    expect(castingNow(t.world, storyId, sarah()).holding).toBe("");
  });

  it("casts a stat block's spells by the day and at will, at the level the stat block says", async () => {
    setSetting(t.world, { mode: "full" });
    const mage = creatures.find((c) => c.name === "Mage")!;
    setSheet(t.world, sarah(), sheetFromStatBlock(mage, blockOf("Mage")).sheet);
    setSheet(t.world, sam(), { vitals: vitals(200, 15) });
    const storyId = await startStory(t, ["Sarah"]);
    const by = (body: Record<string, unknown>): DiceRoll => castSpell(t.world, storyId, { personId: sarah(), ...body }, { writing: false });
    const view = castingView(t.world, storyId).find((c) => c.personId === sarah())!;
    expect(view).toMatchObject({ dc: 14, slots: [], holding: "" });
    expect(view.spells.find((s) => s.name === "Fireball")).toMatchObject({ how: "day", left: 2, asLevel: 4 });
    expect(view.spells.find((s) => s.name === "Mage Hand")).toMatchObject({ how: "cantrip" });
    // "2/Day Each: Fireball (level 4 version)": 9d6, against the printed DC 14, twice and no more.
    const first = by({ spell: "Fireball", targets: [sam()] });
    expect(first.cast).toMatchObject({ how: "day", slot: 4, dc: 14 });
    expect(first.cast!.rolled[0]!.dice).toHaveLength(9);
    by({ spell: "Fireball", targets: [sam()] });
    expect(() => by({ spell: "Fireball", targets: [sam()] })).toThrow(/Sarah has cast Fireball 2 times today already/);
    expect(castingView(t.world, storyId).find((c) => c.personId === sarah())!.spells.find((s) => s.name === "Fireball")!.left).toBe(0);
    // What is already cast can do its work again, and nothing more is spent.
    const again = by({ spell: "Fireball", targets: [sam()], again: true });
    expect(again.cast).toMatchObject({ how: "again", slot: 4 });
    expect(last(storyId)).toMatch(/^Spell\. Sarah's Fireball, cast before, works again at Sam Calloway\./);
    // At will, as often as they like.
    by({ spell: "Detect Magic" });
    expect(by({ spell: "Detect Magic" }).cast).toMatchObject({ how: "will", slot: 1 });
  });

  it("tells the narrator what the spell does in the book's words, who concentrates, and no game number", async () => {
    const storyId = await ready();
    cast(storyId, { spell: "Hold Person", targets: [sarah()] });
    await say(storyId, "I keep my hand raised.");
    const reply = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const sent = t.play.promptView(t.world, storyId, reply.id, reply.variant!.id);
    const parts = sent.messages.flatMap((m) => m.parts);
    const block = parts.find((p) => p.label === "Spells")!.text;
    expect(block).toBe(
      `<spells>\n- Sam Calloway is concentrating on Hold Person.\nWhat Hold Person does, in the rule book's words. ${toldOf(spell("Hold Person"))}\n</spells>`,
    );
    expect(toldOf(spell("Hold Person"))).toBe(
      "Range: 60 feet. It lasts: for as long as its caster concentrates, up to 1 minute. Choose a Humanoid that you can see within range. The target must succeed on a Wisdom saving throw or have the Paralyzed condition for the duration. At the end of each of its turns, the target repeats the save, ending the spell on itself on a success.",
    );
    expect(toldOf(spell("Fireball"))).not.toMatch(/spell slot/i);
    expect(parts.filter((p) => p.label === "Dice").map((p) => p.text).at(-1)).toMatch(/^<dice>Spell\. Sam Calloway casts Hold Person at Sarah\./);
    const everything = [...sent.system, ...parts].map((p) => p.text).join("\n");
    expect(everything).toContain("Spells\nA spell that the dice have a say in is cast by the dice, too.");
    expect(everything).not.toMatch(/\d+ of \d+|\d+ Hit Points|Hit Points \d+|level \d spell slot/);

    // The spell's words are told again for as long as it is held, and no longer.
    await say(storyId, "I step closer.");
    expect(spellLines(t.world, storyId)).toContain("What Hold Person does");
    cast(storyId, { stop: true });
    expect(spellLines(t.world, storyId)).toBe("");
    // Outside Full the standing part says nothing of spells.
    setSetting(t.world, { mode: "light" });
    expect(bookPartSpells(t.world)).not.toContain("Spells\n");
    expect(spellLines(t.world, storyId)).toBe("");
  });

  it("answers at its address, and the play screen is told everyone's spellcasting", async () => {
    const storyId = await ready();
    const path = `/api/worlds/${t.world.id}/stories/${storyId}/book/cast`;
    const done = await call<PlayState>("POST", path, { personId: sam(), spell: "Fireball", targets: [sarah()] });
    expect(done.status).toBe(200);
    const casting = done.json.rulebook!.casting!;
    expect(casting.map((c) => c.name)).toEqual(["Sam Calloway"]);
    expect(casting[0]).toMatchObject({ ability: "wis", level: 5, modifier: 3, dc: 14, bonus: 6, holding: "" });
    expect(casting[0]!.slots).toEqual([
      { level: 1, left: 4, of: 4, pact: false },
      { level: 2, left: 3, of: 3, pact: false },
      { level: 3, left: 1, of: 2, pact: false },
    ]);
    expect(casting[0]!.spells.map((s) => `${s.level} ${s.name}`)).toEqual(["0 Fire Bolt", "0 Sacred Flame", "1 Bless", "1 Cure Wounds", "1 Detect Magic", "1 Magic Missile", "2 Hold Person", "3 Fireball"]);
    expect(casting[0]!.spells.find((s) => s.name === "Fireball")).toMatchObject({ how: "slot", concentration: false, ritual: false, meta: "Level 3 Evocation. Action. 150 feet. Instantaneous.", section: "spells/spell-descriptions/fireball" });
    expect(casting[0]!.spells.find((s) => s.name === "Detect Magic")).toMatchObject({ ritual: true, concentration: true, effect: null });
    const refused = await call<{ error: string }>("POST", path, { personId: sam(), spell: "Wish" });
    expect(refused.status).toBe(400);
    expect(refused.json.error).toMatch(/does not have that spell/);
  });
});
