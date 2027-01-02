// Playing by the rule book, the Full way: what a fight needs on a sheet, and
// Hit Points through a story. Every number the code gives is held against
// the book's own data or a sentence of the book, named by its section.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import {
  COMMONER_HP,
  COMMONER_SPEED,
  DAMAGE_TYPES,
  UNARMORED_DEFENSE,
  applyEvent,
  armorClassWith,
  bloodied,
  blowWords,
  damageAgainst,
  damageTypeFrom,
  eventLine,
  eventNumbers,
  freshStanding,
  hitDieOf,
  hitPointsAt,
  plainVitals,
  readArmorClass,
  readDamageTypes,
  readVitals,
  speedOf,
  standingOf,
  standingWords,
  vitalsFromStatBlock,
  vitalsOf,
  vitalsWords,
  type BookEvent,
  type Fate,
  type Standing,
} from "../../src/shared/rulebook-full.ts";
import { plainSheet, type Sheet } from "../../src/shared/rulebook-play.ts";
import type { ArmorEntry, ClassEntry, CreatureEntry, SpeciesEntry } from "../../src/shared/rulebook.ts";
import { sheetFromClass } from "../../src/shared/rulebook-character.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { bookEvents, bookPartFull, changeHitPoints, fateOf, hurtLines, playViewFull, standingIn, standingView } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, bookPart, checkSheet, getSetting, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const creatures = book.ofKind("creature") as CreatureEntry[];
const classes = book.ofKind("class") as ClassEntry[];
const species = book.ofKind("species") as SpeciesEntry[];
const armor = book.ofKind("armor") as ArmorEntry[];
const creature = (name: string): CreatureEntry => creatures.find((c) => c.name === name) ?? fail(`no stat block ${name}`);
const cls = (name: string): ClassEntry => classes.find((c) => c.name === name) ?? fail(`no class ${name}`);
const worn = (name: string): ArmorEntry => armor.find((a) => a.name === name) ?? fail(`no armour ${name}`);
function fail(what: string): never {
  throw new Error(`The rule book has ${what}.`);
}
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

describe("the book's numbers for a fight", () => {
  it("has the thirteen damage types of the glossary, in its order", () => {
    const rows = table("rules-glossary/rules-definitions/damage-types", "Damage Types").rows;
    expect(DAMAGE_TYPES).toEqual(rows.map((r) => r[0]));
    expect(damageTypeFrom(" fire ")).toBe("Fire");
    // Poisoned is a condition; a stat block's Immunities line names both kinds.
    expect(damageTypeFrom("Poisoned")).toBeUndefined();
    expect(readDamageTypes("Fire, Poison; Exhaustion, Grappled, Poisoned")).toEqual(["Fire", "Poison"]);
  });

  it("reads every class's Hit Point Die, and it is the die of the Level 1 Hit Points by Class table", () => {
    const rows = table("character-creation/create-your-character/step-5-character-creation-details/fill-in-numbers", "Level 1 Hit Points by Class").rows;
    expect(classes).toHaveLength(12);
    for (const c of classes) {
      const row = rows.find((r) => r[0]!.split(/, or |, | or /).includes(c.name)) ?? fail(`no row for ${c.name}`);
      // "12 + Con. modifier": at level 1 the die's highest face.
      expect(`${hitDieOf(c)} + Con. modifier`).toBe(row[1]);
      expect(hitPointsAt(hitDieOf(c), 1, 10)).toBe(hitDieOf(c));
    }
  });

  it("adds the fixed Hit Points of the Fixed Hit Points by Class table for each level gained", () => {
    const rows = table("character-creation/level-advancement/gaining-a-level", "Fixed Hit Points by Class").rows;
    for (const c of classes) {
      const row = rows.find((r) => r[0]!.split(/, or |, | or /).includes(c.name)) ?? fail(`no row for ${c.name}`);
      const die = hitDieOf(c);
      for (const con of [8, 10, 13, 14, 20]) {
        for (let level = 2; level <= 20; level++) {
          expect(`${hitPointsAt(die, level, con) - hitPointsAt(die, level - 1, con) - Math.floor((con - 10) / 2)} + Con. modifier`).toBe(row[1]);
        }
      }
    }
    // "Your Hit Point maximum can't be reduced below 1" is not in the SRD's words, but a sheet never holds less than 1.
    expect(hitPointsAt(6, 1, 1)).toBe(1);
  });

  it("gives someone with no sheet the Commoner's Hit Points and speed, and the Armor Class the book gives the unarmoured", () => {
    const commoner = creature("Commoner");
    expect(COMMONER_HP).toBe(commoner.hitPoints!.average);
    expect(`${COMMONER_SPEED} ft.`).toBe(commoner.fields.Speed);
    expect(plainVitals(plainSheet())).toEqual({ hpMax: 4, ac: commoner.armorClass, speed: 30, initiative: commoner.initiative!.bonus, resist: [], immune: [], vulnerable: [], deathSaves: false });
    expect(words("playing-the-game/d20-tests/attack-rolls/armor-class")).toMatch(/Base AC\*\* = 10 \+ the creature.s Dexterity modifier/);
    expect(plainVitals({ scores: { ...plainSheet().scores, dex: 16 } }).ac).toBe(13);
    expect(plainVitals({ scores: { ...plainSheet().scores, dex: 7 } })).toMatchObject({ ac: 8, initiative: -2 });
    expect(vitalsOf(plainSheet())).toEqual(plainVitals(plainSheet()));
  });

  it("reads every line of the armour table", () => {
    expect(armor).toHaveLength(13);
    for (const a of armor) expect(readArmorClass(a.armorClass), a.name).toBeDefined();
    expect(readArmorClass(worn("Leather Armor").armorClass)).toEqual({ base: 11, dex: true, dexMax: null, shield: false });
    expect(readArmorClass(worn("Breastplate").armorClass)).toEqual({ base: 14, dex: true, dexMax: 2, shield: false });
    expect(readArmorClass(worn("Plate Armor").armorClass)).toEqual({ base: 18, dex: false, dexMax: null, shield: false });
    expect(readArmorClass(worn("Shield").armorClass)).toEqual({ base: 2, dex: false, dexMax: null, shield: true });
    expect(readArmorClass("something else")).toBeUndefined();
  });

  it("works Armor Class out from what is worn, as the table's lines say", () => {
    // Worked by hand. Dexterity 16 is +3, 8 is -1.
    expect(armorClassWith(null, null, 16)).toBe(13);
    expect(armorClassWith(worn("Leather Armor"), null, 16)).toBe(14);
    expect(armorClassWith(worn("Studded Leather Armor"), worn("Shield"), 16)).toBe(17);
    // Medium armour counts no more than +2 of Dexterity, and all of a penalty.
    expect(armorClassWith(worn("Breastplate"), null, 16)).toBe(16);
    expect(armorClassWith(worn("Half Plate Armor"), worn("Shield"), 12)).toBe(18);
    expect(armorClassWith(worn("Hide Armor"), null, 8)).toBe(11);
    // Heavy armour counts none of it.
    expect(armorClassWith(worn("Chain Mail"), null, 16)).toBe(16);
    expect(armorClassWith(worn("Plate Armor"), worn("Shield"), 8)).toBe(20);
    expect(armorClassWith(null, worn("Shield"), 10)).toBe(12);
  });

  it("knows the two classes whose first level gives another Armor Class without armour, in the book's words", () => {
    expect(Object.keys(UNARMORED_DEFENSE).sort()).toEqual(["barbarian", "monk"]);
    const barbarian = words(UNARMORED_DEFENSE.barbarian!.section);
    expect(barbarian).toContain("10 plus your Dexterity and Constitution modifiers");
    expect(barbarian).toContain("You can use a Shield and still gain this benefit");
    const monk = words(UNARMORED_DEFENSE.monk!.section);
    expect(monk).toContain("10 plus your Dexterity and Wisdom modifiers");
    expect(monk).toMatch(/aren.t wearing armor or wielding a Shield/);
    // No other class has a level 1 feature of that name.
    for (const c of classes) {
      const has = Boolean(book.section(`classes/${c.name.toLowerCase()}/${c.name.toLowerCase()}-class-features/level-1-unarmored-defense`));
      expect(has, c.name).toBe(c.name.toLowerCase() in UNARMORED_DEFENSE);
    }
  });

  it("reads a species' walking speed", () => {
    for (const s of species) expect(`${speedOf(s)} feet`).toBe(s.speed);
    expect(speedOf(null)).toBe(30);
  });
});

describe("what a fight needs, taken from a stat block", () => {
  it("takes every stat block's Armor Class, Hit Points, Initiative and walking speed as printed", () => {
    expect(creatures).toHaveLength(336);
    for (const c of creatures) {
      const { vitals, notes } = vitalsFromStatBlock(c);
      expect(readVitals(vitals), c.name).toEqual({ vitals });
      expect(vitals.ac, c.name).toBe(c.armorClass);
      if (c.hitPoints) expect(vitals.hpMax, c.name).toBe(c.hitPoints.average);
      else expect(notes.join(" "), c.name).toContain("Hit Points that depend on something else");
      expect(vitals.speed, c.name).toBe(Number(/^(\d+) ft/.exec(c.fields.Speed!)![1]));
      if (c.initiative) expect(vitals.initiative, c.name).toBe(c.initiative.bonus);
      else expect(notes.join(" "), c.name).toContain("prints no Initiative");
      expect(vitals.deathSaves).toBe(false);
      // Each type named in a line is taken, and nothing that is not a damage type.
      for (const [field, list] of [["Resistances", vitals.resist], ["Immunities", vitals.immune], ["Vulnerabilities", vitals.vulnerable]] as const) {
        const named = (c.fields[field] ?? "").split(/[,;]/).map((x) => x.trim()).filter((x) => (DAMAGE_TYPES as readonly string[]).includes(x));
        expect([...list].sort(), `${c.name} ${field}`).toEqual([...new Set(named)].sort());
      }
    }
  });

  it("says so when the book's number depends on a spell or its caster", () => {
    const noted = creatures.filter((c) => vitalsFromStatBlock(c).notes.some((n) => n.includes("depend on something else")));
    expect(noted.map((c) => c.name).sort()).toEqual(["Animated Object", "Avatar of Death", "Draconic Spirit", "Giant Insect", "Otherworldly Steed"]);
    const avatar = vitalsFromStatBlock(creature("Avatar of Death"));
    expect(avatar.notes.join(" ")).toContain(creature("Avatar of Death").fields.HP);
    // Everything else comes without a word.
    expect(vitalsFromStatBlock(creature("Guard")).notes).toEqual([]);
  });

  it("has the numbers of a few stat blocks, read off the page", () => {
    expect(vitalsFromStatBlock(creature("Guard")).vitals).toMatchObject({ hpMax: 11, ac: 16, speed: 30, initiative: 1 });
    expect(vitalsFromStatBlock(creature("Wolf")).vitals).toMatchObject({ hpMax: 11, ac: 12, speed: 40, initiative: 2 });
    expect(vitalsFromStatBlock(creature("Skeleton")).vitals).toMatchObject({ hpMax: 13, ac: 14, immune: ["Poison"], vulnerable: ["Bludgeoning"], resist: [] });
    expect(vitalsFromStatBlock(creature("Fire Elemental")).vitals).toMatchObject({ hpMax: 93, ac: 13, speed: 50, resist: ["Bludgeoning", "Piercing", "Slashing"], immune: ["Fire", "Poison"] });
    expect(vitalsFromStatBlock(creature("Zombie")).vitals).toMatchObject({ hpMax: 15, ac: 8, speed: 20, initiative: -2 });
  });

  it("puts them on the sheet a stat block fills, and a sheet with them is accepted", () => {
    const taken = sheetFromStatBlock(creature("Skeleton"));
    expect(taken.sheet.vitals).toEqual(vitalsFromStatBlock(creature("Skeleton")).vitals);
    expect(checkSheet(taken.sheet).vitals).toEqual(taken.sheet.vitals);
    expect(vitalsWords(taken.sheet.vitals!)).toBe("Hit Points 13, Armor Class 14, speed 30 feet, Initiative +3. Immune to Poison. Vulnerable to Bludgeoning. Conditions that never take hold: Exhaustion, Poisoned. Darkvision 60 feet. Hit Point Dice: 2d8.");
    for (const c of creatures) expect(() => checkSheet(sheetFromStatBlock(c).sheet), c.name).not.toThrow();
  });

  it("refuses numbers a sheet cannot hold, in plain words", () => {
    const good = { hpMax: 10, ac: 12, speed: 30, initiative: 1 };
    expect(readVitals({ ...good, resist: ["Fire", "Fire", "Nonsense"], deathSaves: true })).toEqual({
      vitals: { ...good, resist: ["Fire"], immune: [], vulnerable: [], deathSaves: true },
    });
    expect(readVitals({ ...good, hpMax: 0 })).toEqual({ problem: "Hit Points should be a whole number from 1 to 999." });
    expect(readVitals({ ...good, ac: 31 })).toEqual({ problem: "Armor Class should be a whole number from 1 to 30." });
    expect(readVitals({ ...good, speed: -5 })).toEqual({ problem: "Speed should be a whole number of feet from 0 to 300." });
    expect(readVitals({ ...good, initiative: 1.5 })).toEqual({ problem: "The Initiative bonus should be a whole number from -10 to 30." });
    expect(() => checkSheet({ vitals: { ...good, hpMax: 1000 } })).toThrow(/Hit Points should be/);
    // A sheet with none stays a Light sheet.
    expect(checkSheet({}).vitals).toBeUndefined();
  });
});

describe("twenty-four characters, worked by hand", () => {
  // The Standard Array by Class with nothing added, no armour. Hit Points:
  // the Level 1 table plus the Constitution modifier, then the Fixed table
  // plus the Constitution modifier for each of four more levels. Armor Class:
  // 10 + Dexterity modifier, with Constitution (Barbarian) or Wisdom (Monk)
  // on top. Initiative: the Dexterity modifier.
  const BY_HAND: [string, { hp1: number; hp5: number; ac: number; initiative: number }][] = [
    ["Barbarian", { hp1: 14, hp5: 50, ac: 13, initiative: 1 }], // Con 14 (+2), Dex 13 (+1): 12+2; +4x(7+2); 10+1+2
    ["Bard", { hp1: 9, hp5: 33, ac: 12, initiative: 2 }], // Con 12 (+1), Dex 14 (+2): 8+1; +4x(5+1)
    ["Cleric", { hp1: 9, hp5: 33, ac: 9, initiative: -1 }], // Con 13 (+1), Dex 8 (-1)
    ["Druid", { hp1: 10, hp5: 38, ac: 11, initiative: 1 }], // Con 14 (+2), Dex 12 (+1): 8+2; +4x(5+2)
    ["Fighter", { hp1: 11, hp5: 39, ac: 12, initiative: 2 }], // Con 13 (+1), Dex 14 (+2): 10+1; +4x(6+1)
    ["Monk", { hp1: 9, hp5: 33, ac: 14, initiative: 2 }], // Con 13 (+1), Dex 15 (+2), Wis 14 (+2): 10+2+2
    ["Paladin", { hp1: 11, hp5: 39, ac: 10, initiative: 0 }], // Con 13 (+1), Dex 10 (0)
    ["Ranger", { hp1: 11, hp5: 39, ac: 12, initiative: 2 }], // Con 13 (+1), Dex 15 (+2)
    ["Rogue", { hp1: 9, hp5: 33, ac: 12, initiative: 2 }], // Con 13 (+1), Dex 15 (+2)
    ["Sorcerer", { hp1: 8, hp5: 32, ac: 11, initiative: 1 }], // Con 14 (+2), Dex 13 (+1): 6+2; +4x(4+2)
    ["Warlock", { hp1: 9, hp5: 33, ac: 12, initiative: 2 }], // Con 13 (+1), Dex 14 (+2)
    ["Wizard", { hp1: 7, hp5: 27, ac: 11, initiative: 1 }], // Con 13 (+1), Dex 12 (+1): 6+1; +4x(4+1)
  ];

  it("covers the twelve classes", () => {
    expect(BY_HAND.map(([name]) => name)).toEqual(classes.map((c) => c.name).sort());
  });

  for (const [name, want] of BY_HAND) {
    it(`${name} at levels 1 and 5`, () => {
      const one = sheetFromClass(cls(name), 1, null, null, { full: true }).sheet.vitals!;
      const five = sheetFromClass(cls(name), 5, null, null, { full: true }).sheet.vitals!;
      expect({ hp1: one.hpMax, hp5: five.hpMax, ac: one.ac, initiative: one.initiative }).toEqual(want);
      // A Barbarian's Fast Movement (level 5) and a Monk's Unarmored Movement (level 2) are 10 feet more, with no armour on.
      const speed = name === "Barbarian" || name === "Monk" ? 40 : 30;
      expect(one.speed).toBe(30);
      expect(five).toMatchObject({ ac: want.ac, initiative: want.initiative, speed, deathSaves: true, resist: [], immune: [], vulnerable: [] });
    });
  }

  it("takes a species' speed, and says in a line each what it worked out and what it left", () => {
    const goliath = species.find((s) => s.name === "Goliath")!;
    const made = sheetFromClass(cls("Monk"), 3, null, goliath, { full: true });
    // A Goliath walks 35 feet, and a Monk of level 2 or more 10 farther with no armour and no Shield.
    expect(made.sheet.vitals!.speed).toBe(45);
    expect(sheetFromClass(cls("Monk"), 1, null, goliath, { full: true }).sheet.vitals!.speed).toBe(35);
    expect(made.left.join("\n")).toContain("Hit Points");
    expect(made.left.join("\n")).toContain("Unarmored Defense");
    expect(made.left.join("\n")).toContain("is under Features on the play screen");
    // A Monk casts no spells, so nothing is said of them.
    expect(made.sheet).not.toHaveProperty("casting");
    expect(checkSheet(made.sheet).vitals).toEqual(made.sheet.vitals);
  });

  it("leaves a Light sheet exactly as it was: nothing about a fight unless Full asks", () => {
    const light = sheetFromClass(cls("Fighter"), 5);
    expect(light.sheet.vitals).toBeUndefined();
    expect(light.left.join("\n")).not.toContain("Hit Points are");
  });
});

// ---- Hit Points --------------------------------------------------------------------

const MAX = 20;
const hit = (taken: number, more: Partial<Extract<BookEvent, { type: "damage" }>> = {}): BookEvent => ({
  type: "damage",
  personId: 1,
  who: "Someone",
  amount: taken,
  kind: "",
  taken,
  crit: false,
  knockOut: false,
  max: MAX,
  fate: "saves",
  because: [],
  ...more,
});
const heal = (amount: number): BookEvent => ({ type: "heal", personId: 1, who: "Someone", amount, max: MAX });
const temp = (amount: number): BookEvent => ({ type: "temp", personId: 1, who: "Someone", amount });
const save = (rolled: number, fate: Fate = "saves"): BookEvent => ({ type: "death-save", personId: 1, who: "Someone", rolled, fate });
const after = (...events: BookEvent[]): Standing => standingOf(events, 1, MAX);
const HEAL = "playing-the-game/damage-and-healing";

describe("damage against someone", () => {
  it("halves what they resist, rounded down, doubles what they are vulnerable to, and takes none of what they are immune to", () => {
    expect(words(`${HEAL}/resistance-and-vulnerability`)).toContain("damage of that type is halved against you (round down)");
    expect(words(`${HEAL}/resistance-and-vulnerability`)).toContain("damage of that type is doubled against you");
    expect(words(`${HEAL}/immunity`)).toMatch(/Immunity to a damage type means you don.t take damage of that type/);
    const v = { resist: ["Fire"], immune: ["Poison"], vulnerable: ["Cold"] } as const;
    const vitals = { resist: [...v.resist], immune: [...v.immune], vulnerable: [...v.vulnerable] };
    expect(damageAgainst(vitals, 9, "Fire").taken).toBe(4);
    expect(damageAgainst(vitals, 9, "Cold").taken).toBe(18);
    expect(damageAgainst(vitals, 9, "Poison").taken).toBe(0);
    expect(damageAgainst(vitals, 9, "Slashing")).toEqual({ taken: 9, because: [] });
    expect(damageAgainst(vitals, 9, "")).toEqual({ taken: 9, because: [] });
  });

  it("applies Resistance before Vulnerability, as the book's own example does", () => {
    // "a creature has Resistance to all damage and Vulnerability to Fire damage ... takes 28 Fire damage ...
    //  reduced by 5 (to 23), then halved (to 11), then doubled (to 22)". The 5 is an adjustment made before either.
    expect(words(`${HEAL}/resistance-and-vulnerability/order-of-application`)).toContain("23");
    expect(damageAgainst({ resist: ["Fire"], immune: [], vulnerable: ["Fire"] }, 23, "Fire").taken).toBe(22);
  });
});

describe("Hit Points through a story", () => {
  it("loses them to damage and regains them by healing, never above the maximum", () => {
    expect(words(`${HEAL}/healing`)).toMatch(/Hit Points can.t exceed your Hit Point maximum/);
    expect(after()).toEqual(freshStanding(MAX));
    expect(after(hit(7))).toMatchObject({ hp: 13, state: "up" });
    expect(after(hit(7), heal(4))).toMatchObject({ hp: 17 });
    expect(after(hit(7), heal(40))).toMatchObject({ hp: 20 });
  });

  it("is Bloodied at half or fewer", () => {
    expect(words("rules-glossary/rules-definitions/bloodied")).toContain("half its Hit Points or fewer");
    expect(bloodied(after(hit(9)), MAX)).toBe(false);
    expect(bloodied(after(hit(10)), MAX)).toBe(true);
    expect(standingWords(after(), MAX)).toBe("unhurt");
    expect(standingWords(after(hit(9)), MAX)).toBe("hurt");
    expect(standingWords(after(hit(10)), MAX)).toBe("Bloodied: badly hurt");
  });

  it("loses Temporary Hit Points first, never adds two lots together, and they are not healing", () => {
    expect(words(`${HEAL}/temporary-hit-points/lose-temporary-hit-points-first`)).toContain("those points are lost first");
    // "You decide whether to keep the ones you have or to gain the new ones": giving them by hand is that choice.
    expect(words(`${HEAL}/temporary-hit-points/they-dont-stack`)).toMatch(/Temporary Hit Points can.t be added together/);
    expect(words(`${HEAL}/temporary-hit-points/theyre-not-hit-points-or-healing`)).toMatch(/receiving Temporary Hit Points doesn.t restore you to consciousness/);
    expect(after(temp(5), hit(3))).toMatchObject({ hp: 20, temp: 2 });
    expect(after(temp(5), hit(8))).toMatchObject({ hp: 17, temp: 0 });
    expect(after(temp(5), temp(3))).toMatchObject({ temp: 3 });
    // At 0 they shield, and do not bring anyone round.
    expect(after(hit(20), temp(5))).toMatchObject({ hp: 0, temp: 5, state: "dying" });
    expect(after(hit(20), temp(5), hit(4))).toMatchObject({ temp: 1, failures: 0 });
  });

  it("has a monster die at 0 and a character fall unconscious", () => {
    const text = words(`${HEAL}/dropping-to-0-hit-points/instant-death`);
    expect(text).toContain("A monster dies the instant it drops to 0 Hit Points");
    expect(after(hit(20, { fate: "dies" }))).toMatchObject({ hp: 0, state: "dead" });
    expect(after(hit(25, { fate: "saves" }))).toMatchObject({ hp: 0, state: "dying", successes: 0, failures: 0 });
    expect(standingWords(after(hit(25)), MAX)).toBe("down: unconscious and dying");
  });

  it("kills a character outright when what is left over reaches their maximum", () => {
    expect(words(`${HEAL}/dropping-to-0-hit-points/instant-death`)).toContain("the character dies if the remainder equals or exceeds their Hit Point maximum");
    // 13 left, 32 damage: 19 over, not 20.
    expect(after(hit(7), hit(32))).toMatchObject({ state: "dying" });
    expect(after(hit(7), hit(33))).toMatchObject({ state: "dead" });
  });

  it("knocks someone out at 1 Hit Point when the attacker chooses to", () => {
    expect(words("rules-glossary/rules-definitions/knocking-out-a-creature")).toContain("you can instead reduce the creature to 1 Hit Point");
    const out = after(hit(50, { knockOut: true, fate: "dies" }));
    expect(out).toMatchObject({ hp: 1, state: "out" });
    expect(standingWords(out, MAX)).toBe("knocked out");
    // They come round when they regain any Hit Points, or with first aid.
    expect(after(hit(50, { knockOut: true }), heal(1))).toMatchObject({ hp: 2, state: "up" });
    expect(after(hit(50, { knockOut: true }), { type: "aid", personId: 1, who: "Someone" })).toMatchObject({ hp: 1, state: "up" });
    // A blow that would not have brought them to 0 knocks nobody out.
    expect(after(hit(5, { knockOut: true }))).toMatchObject({ hp: 15, state: "up" });
  });

  it("makes Death Saving Throws as the book has them", () => {
    const text = words(`${HEAL}/dropping-to-0-hit-points/death-saving-throws`);
    expect(text).toContain("If the roll is 10 or higher, you succeed");
    const down = hit(20);
    expect(after(down, save(10))).toMatchObject({ state: "dying", successes: 1, failures: 0 });
    expect(after(down, save(9))).toMatchObject({ state: "dying", successes: 0, failures: 1 });
    // Three of a kind settles it, and they need not be in a row.
    expect(after(down, save(12), save(3), save(15), save(19))).toMatchObject({ state: "stable", hp: 0, successes: 0, failures: 0 });
    expect(after(down, save(2), save(15), save(4), save(9))).toMatchObject({ state: "dead" });
    // "When you roll a 1 on the d20 for a Death Saving Throw, you suffer two failures."
    expect(after(down, save(1))).toMatchObject({ failures: 2 });
    expect(after(down, save(1), save(5))).toMatchObject({ state: "dead" });
    // "If you roll a 20 on the d20, you regain 1 Hit Point."
    expect(after(down, save(5), save(20))).toMatchObject({ state: "up", hp: 1, successes: 0, failures: 0 });
    // Nobody who is not dying makes one.
    expect(after(save(1), save(1))).toEqual(freshStanding(MAX));
  });

  it("counts damage at 0 as a failure, a Critical Hit as two, and enough of it as death", () => {
    const text = words(`${HEAL}/dropping-to-0-hit-points/death-saving-throws`);
    expect(text).toContain("If the damage is from a Critical Hit, you suffer two failures instead");
    expect(text).toContain("If the damage equals or exceeds your Hit Point maximum, you die");
    const down = hit(20);
    expect(after(down, hit(1))).toMatchObject({ state: "dying", failures: 1 });
    expect(after(down, hit(1, { crit: true }))).toMatchObject({ failures: 2 });
    expect(after(down, hit(1), hit(1), hit(1))).toMatchObject({ state: "dead" });
    expect(after(down, hit(19))).toMatchObject({ state: "dying" });
    expect(after(down, hit(20))).toMatchObject({ state: "dead" });
  });

  it("keeps a Stable creature at 0 until it is hurt again or healed", () => {
    const text = words(`${HEAL}/dropping-to-0-hit-points/stabilizing-a-character`);
    expect(text).toContain("If the creature takes damage, it stops being Stable and starts making Death Saving Throws again");
    const stable = [hit(20), { type: "aid", personId: 1, who: "Someone" } as BookEvent];
    expect(after(...stable)).toMatchObject({ state: "stable", hp: 0 });
    expect(standingWords(after(...stable), MAX)).toBe("down: unconscious, no longer dying");
    expect(after(...stable, save(1))).toMatchObject({ state: "stable" });
    expect(after(...stable, hit(2))).toMatchObject({ state: "dying", successes: 0, failures: 1 });
    expect(after(...stable, heal(3))).toMatchObject({ state: "up", hp: 3 });
  });

  it("starts the count again once they have regained Hit Points", () => {
    expect(words(`${HEAL}/dropping-to-0-hit-points/death-saving-throws`)).toContain("The number of both is reset to zero when you regain any Hit Points or become Stable");
    expect(after(hit(20), save(3), save(4), heal(5), hit(5))).toMatchObject({ state: "dying", successes: 0, failures: 0 });
  });

  it("leaves the dead dead until they are brought back", () => {
    expect(words("rules-glossary/rules-definitions/dead")).toMatch(/A dead creature has no Hit Points and can.t regain them unless it is first revived/);
    const dead = hit(20, { fate: "dies" });
    expect(after(dead, heal(10), temp(5), hit(3), save(20))).toMatchObject({ state: "dead", hp: 0 });
    expect(after(dead, { type: "revive", personId: 1, who: "Someone", hp: 1, max: MAX })).toEqual({ ...freshStanding(MAX), hp: 1 });
    expect(after({ type: "dead", personId: 1, who: "Someone" })).toMatchObject({ state: "dead" });
    expect(standingWords(after(dead), MAX)).toBe("dead");
  });

  it("never lets the dice kill someone the world spares: where the book says they die, they are left Stable", () => {
    const spared = (taken: number, more = {}) => hit(taken, { fate: "spared", ...more });
    // Massive damage.
    expect(after(spared(40))).toMatchObject({ state: "stable", hp: 0, spared: true });
    // Three failed Death Saving Throws.
    expect(after(spared(20), save(2, "spared"), save(3, "spared"), save(4, "spared"))).toMatchObject({ state: "stable", spared: true });
    // Hurt again and again on the ground.
    expect(after(spared(20), spared(1), spared(1), spared(1))).toMatchObject({ state: "stable", spared: true });
    expect(after(spared(20), spared(20))).toMatchObject({ state: "stable", spared: true });
    // A thousand stories of blows, saves, healing and shields: never dead.
    let seed = 12345;
    const next = (n: number): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    for (let story = 0; story < 1000; story++) {
      let s = freshStanding(MAX);
      for (let step = 0; step < 30; step++) {
        const pick = next(10);
        const e = pick < 5 ? spared(1 + next(45), { crit: next(4) === 0 }) : pick < 8 ? save(1 + next(20), "spared") : pick === 8 ? heal(1 + next(10)) : temp(next(6));
        s = applyEvent(s, e);
        expect(s.state).not.toBe("dead");
        expect(s.hp).toBeGreaterThanOrEqual(0);
        expect(s.hp).toBeLessThanOrEqual(MAX);
      }
    }
  });

  it("plays a scripted fight the same every time, blow by blow", () => {
    // Two people, the same eleven things in the same order: the Hit Points after each are worked by hand.
    const a = (taken: number, more = {}): BookEvent => hit(taken, { personId: 1, max: 24, ...more });
    const b = (taken: number, more = {}): BookEvent => hit(taken, { personId: 2, max: 11, fate: "dies", ...more });
    const script: BookEvent[] = [
      b(4), // 2: 7
      a(6), // 1: 18
      b(3), // 2: 4
      a(9), // 1: 9
      { type: "temp", personId: 1, who: "A", amount: 5 }, // 1: 9 + 5
      a(7), // 1: 7, shield gone
      { type: "heal", personId: 1, who: "A", amount: 8, max: 24 }, // 1: 15
      b(3), // 2: 1
      a(20), // 1: down, 5 over
      { type: "death-save", personId: 1, who: "A", rolled: 14, fate: "saves" }, // 1 success
      b(6), // 2: dead
    ];
    const wantA = [24, 18, 18, 9, 9, 7, 15, 15, 0, 0, 0];
    const wantB = [7, 7, 4, 4, 4, 4, 4, 1, 1, 1, 0];
    for (let run = 0; run < 3; run++) {
      script.forEach((_, i) => {
        const soFar = script.slice(0, i + 1);
        expect(standingOf(soFar, 1, 24).hp, `A after ${i + 1}`).toBe(wantA[i]);
        expect(standingOf(soFar, 2, 11).hp, `B after ${i + 1}`).toBe(wantB[i]);
      });
    }
    expect(standingOf(script, 1, 24)).toMatchObject({ state: "dying", successes: 1, failures: 0, temp: 0 });
    expect(standingOf(script, 2, 11)).toMatchObject({ state: "dead" });
  });

  it("never holds more Hit Points than a sheet that has since been lowered allows", () => {
    // Healed back to the 20 they had then; the sheet now says 10.
    expect(standingOf([hit(2), heal(40)], 1, 10)).toMatchObject({ hp: 10 });
    expect(standingOf([], 1, 10)).toMatchObject({ hp: 10 });
  });

  it("says how hard a blow was in words", () => {
    expect([0, 1, 4, 5, 9, 10, 40].map((n) => blowWords(n, MAX))).toEqual(["no harm", "a light hurt", "a light hurt", "a hard hurt", "a hard hurt", "a grave hurt", "a grave hurt"]);
  });

  it("writes the line the narrator reads without a number of Hit Points in it", () => {
    const lines: string[] = [];
    let s = freshStanding(MAX);
    const script: BookEvent[] = [
      hit(3, { kind: "Fire" }),
      hit(0, { kind: "Poison", amount: 9, because: ["Immune to Poison damage: none of it is taken."] }),
      temp(4),
      hit(2),
      hit(12, { crit: true }),
      heal(6),
      hit(30),
      hit(2),
      save(14),
      save(3),
      { type: "aid", personId: 1, who: "Someone" },
      heal(1),
      { type: "set", personId: 1, who: "Someone", hp: 20, max: MAX },
      hit(60),
      { type: "revive", personId: 1, who: "Someone", hp: 1, max: MAX },
      hit(1, { fate: "spared" }),
      hit(30, { fate: "spared" }),
      { type: "dead", personId: 1, who: "Someone" },
    ];
    for (const e of script) {
      const next = applyEvent(s, e);
      const stood = { before: s, after: next, max: MAX };
      const line = eventLine(e, stood);
      lines.push(line);
      // The only number a line may hold is the face of a Death Saving Throw's d20.
      expect(line.replace(/d20 rolled \d+/, ""), line).not.toMatch(/\d|Hit Points/);
      expect(line, line).toContain("Someone");
      // The numbers are there for the player's screen.
      if (e.type === "damage" && next.state !== "dead") expect(eventNumbers(e, stood)).toContain(`${next.hp} of ${MAX} Hit Points`);
      s = next;
    }
    expect(lines[0]).toBe("Someone takes Fire damage: a light hurt. Someone is now hurt.");
    expect(lines[1]).toBe("Someone takes Poison damage and is not harmed by it at all. Someone is hurt.");
    expect(lines[3]).toBe("Someone takes damage, and it does not get through to them. Someone is hurt, no worse than before.");
    expect(lines[4]).toBe("Someone takes damage: a grave hurt, from a Critical Hit. Someone is now Bloodied: badly hurt.");
    expect(lines[6]).toBe("Someone takes damage: a grave hurt. Someone falls: unconscious and dying.");
    expect(lines[7]).toBe("Someone takes damage: a light hurt. Someone was already down, and is closer to death.");
    expect(lines[8]).toBe("Death Saving Throw for Someone: d20 rolled 14. Succeeded. Someone is still unconscious and dying.");
    expect(lines[10]).toBe("First aid for Someone worked: no longer dying, still unconscious.");
    expect(lines[11]).toBe("Someone is healed and comes round. Someone is now Bloodied: badly hurt.");
    expect(lines[13]).toBe("Someone takes damage: a grave hurt. Someone dies.");
    expect(lines[16]).toBe("Someone takes damage: a grave hurt. Someone is left unconscious at death's door and does not die: down, and no longer dying.");
    expect(lines[17]).toBe("Someone is dead.");
  });
});

// ---- in a world ---------------------------------------------------------------------

describe("a world played the Full way", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    d20 = bookDice.d20;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    t.cleanup();
  });

  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const sheet = (hpMax: number, more: Record<string, unknown> = {}): Partial<Sheet> => ({ vitals: { hpMax, ac: 12, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more } });
  const hp = (storyId: number, input: Record<string, unknown>) => changeHitPoints(t.world, storyId, input, { writing: false });
  const of = (storyId: number, who: number): Standing => standingIn(t.world, storyId, who).standing;
  const lastReply = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
  const promptOf = (storyId: number) => {
    const last = lastReply(storyId);
    return t.play.promptView(t.world, storyId, last.id, last.variant!.id);
  };
  const sentText = (storyId: number): string => JSON.stringify(promptOf(storyId));
  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  }

  it("is a third position on the switch, and the player's own character is spared until the world says otherwise", () => {
    expect(getSetting(t.world)).toEqual({ mode: "off", narratorAsks: true, ownMayDie: false, partyActs: true });
    expect(setSetting(t.world, { mode: "full" })).toEqual({ mode: "full", narratorAsks: true, ownMayDie: false, partyActs: true });
    expect(setSetting(t.world, { ownMayDie: true })).toEqual({ mode: "full", narratorAsks: true, ownMayDie: true, partyActs: true });
    expect(setSetting(t.world, { mode: "light" })).toEqual({ mode: "light", narratorAsks: true, ownMayDie: true, partyActs: true });
    expect(() => setSetting(t.world, { mode: "fuller" })).toThrow(/"off", "light" or "full"/);
  });

  it("keeps no Hit Points in a world played without the book, or the Light way", async () => {
    const storyId = await startStory(t);
    expect(() => hp(storyId, { personId: sam(), action: "damage", amount: 3 })).toThrow(/the Full way/);
    setSetting(t.world, { mode: "light" });
    expect(() => hp(storyId, { personId: sam(), action: "damage", amount: 3 })).toThrow(/the Full way/);
    expect(hurtLines(t.world, storyId)).toBe("");
    expect(bookPartFull(t.world)).toBe(bookPart(t.world));
    expect(playViewFull(t.world, storyId)).not.toHaveProperty("standing");
    await say(storyId, "I look around the kitchen.");
    expect(sentText(storyId)).not.toContain("Hit Points");
    expect(promptOf(storyId).messages.flatMap((m) => m.parts.map((p) => p.label))).not.toContain("How they stand");
  });

  it("starts everyone unhurt, with the Hit Points their sheet gives or the Commoner's", async () => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheet(24));
    const storyId = await startStory(t);
    expect(standingView(t.world, storyId)).toEqual([
      { personId: sam(), name: "Sam Calloway", max: 24, standing: freshStanding(24), words: "unhurt", own: true, fate: "spared" },
      { personId: sarah(), name: "Sarah", max: 4, standing: freshStanding(4), words: "unhurt", own: false, fate: "dies" },
    ]);
    expect(playViewFull(t.world, storyId)).toMatchObject({ mode: "full", ownMayDie: false, standing: [{ name: "Sam Calloway" }, { name: "Sarah" }] });
    expect(bookEvents(t.world, storyId)).toEqual([]);
    expect(hurtLines(t.world, storyId)).toBe("");
  });

  it("puts each thing that happens into the story as a line, and reads how they stand back from the story", async () => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheet(24, { resist: ["Fire"] }));
    const storyId = await startStory(t);
    const roll = hp(storyId, { personId: sam(), action: "damage", amount: 9, kind: "fire" });
    expect(roll.book).toMatchObject({ type: "damage", amount: 9, taken: 4, kind: "Fire", fate: "spared", max: 24, because: ["Resists Fire damage: halved."] });
    expect(roll.stood).toMatchObject({ before: { hp: 24 }, after: { hp: 20 }, max: 24 });
    expect(of(storyId, sam())).toMatchObject({ hp: 20, state: "up" });
    hp(storyId, { personId: sam(), action: "damage", amount: 10 });
    hp(storyId, { personId: sam(), action: "heal", amount: 3 });
    expect(of(storyId, sam())).toMatchObject({ hp: 13 });
    const lines = t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice");
    expect(lines.map((m) => m.text)).toEqual([
      "Sam Calloway takes Fire damage: a light hurt. Resists Fire damage: halved. Sam Calloway is now hurt.",
      "Sam Calloway takes damage: a hard hurt. Sam Calloway is now Bloodied: badly hurt.",
      "Sam Calloway is healed. Sam Calloway is now hurt.",
    ]);
    expect(lines.every((m) => m.dice?.book && m.dice.stood)).toBe(true);
  });

  it("takes each thing back with Undo, newest first", async () => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheet(24));
    const storyId = await startStory(t);
    hp(storyId, { personId: sam(), action: "damage", amount: 5 });
    hp(storyId, { personId: sam(), action: "damage", amount: 30 });
    expect(of(storyId, sam())).toMatchObject({ hp: 0, state: "dying" });
    t.play.undo(t.world, storyId);
    expect(of(storyId, sam())).toMatchObject({ hp: 19, state: "up" });
    t.play.undo(t.world, storyId);
    expect(of(storyId, sam())).toEqual(freshStanding(24));
  });

  it("goes with a reply when the reply is undone", async () => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheet(24));
    const storyId = await startStory(t);
    hp(storyId, { personId: sam(), action: "damage", amount: 5 });
    await say(storyId, "I press a hand to my side.");
    hp(storyId, { personId: sam(), action: "damage", amount: 5 });
    await say(storyId, "I keep walking.");
    expect(of(storyId, sam())).toMatchObject({ hp: 14 });
    t.play.undo(t.world, storyId);
    expect(of(storyId, sam())).toMatchObject({ hp: 19 });
  });

  it("spares the player's own character, kills a monster at 0, and lets a marked companion make Death Saving Throws", async () => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheet(10));
    setSheet(t.world, sarah(), sheet(10));
    const storyId = await startStory(t);
    expect(fateOf(t.world, storyId, sam())).toBe("spared");
    expect(fateOf(t.world, storyId, sarah())).toBe("dies");
    // Twenty over: the book says a character dies. Theirs does not.
    hp(storyId, { personId: sam(), action: "damage", amount: 30 });
    expect(of(storyId, sam())).toMatchObject({ hp: 0, state: "stable", spared: true });
    hp(storyId, { personId: sarah(), action: "damage", amount: 10 });
    expect(of(storyId, sarah())).toMatchObject({ state: "dead" });
    expect(() => hp(storyId, { personId: sarah(), action: "heal", amount: 3 })).toThrow(/Sarah is dead/);
    hp(storyId, { personId: sarah(), action: "revive" });
    expect(of(storyId, sarah())).toMatchObject({ state: "up", hp: 1 });
    // Marked to be treated like a character, she falls unconscious instead.
    setSheet(t.world, sarah(), sheet(10, { deathSaves: true }));
    expect(fateOf(t.world, storyId, sarah())).toBe("saves");
    hp(storyId, { personId: sarah(), action: "damage", amount: 3 });
    expect(of(storyId, sarah())).toMatchObject({ state: "dying" });
  });

  it("lets the dice kill the player's own character once the world says they may", async () => {
    setSetting(t.world, { mode: "full", ownMayDie: true });
    setSheet(t.world, sam(), sheet(10));
    const storyId = await startStory(t);
    expect(fateOf(t.world, storyId, sam())).toBe("saves");
    hp(storyId, { personId: sam(), action: "damage", amount: 12 });
    expect(of(storyId, sam())).toMatchObject({ state: "dying" });
    bookDice.d20 = () => 4;
    hp(storyId, { personId: sam(), action: "death-save" });
    hp(storyId, { personId: sam(), action: "death-save" });
    const last = hp(storyId, { personId: sam(), action: "death-save" });
    expect(last).toMatchObject({ sides: 20, rolled: 4, book: { type: "death-save", rolled: 4, fate: "saves" } });
    expect(of(storyId, sam())).toMatchObject({ state: "dead" });
    expect(t.play.getState(t.world, storyId).messages.at(-1)!.text).toBe("Death Saving Throw for Sam Calloway: d20 rolled 4. Failed. Sam Calloway dies.");
  });

  it("rolls a Death Saving Throw with the app's own die, and only for someone dying", async () => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheet(10));
    const storyId = await startStory(t);
    expect(() => hp(storyId, { personId: sam(), action: "death-save" })).toThrow(/not dying/);
    hp(storyId, { personId: sam(), action: "damage", amount: 12 });
    const rolls = [14, 20];
    bookDice.d20 = () => rolls.shift()!;
    hp(storyId, { personId: sam(), action: "death-save" });
    expect(of(storyId, sam())).toMatchObject({ state: "dying", successes: 1 });
    hp(storyId, { personId: sam(), action: "death-save" });
    expect(of(storyId, sam())).toMatchObject({ state: "up", hp: 1 });
    expect(() => hp(storyId, { personId: sam(), action: "aid" })).toThrow(/neither dying nor knocked out/);
  });

  it("refuses what makes no sense, in plain words", async () => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheet(10));
    const storyId = await startStory(t, []);
    expect(() => hp(storyId, { personId: sam(), action: "smite", amount: 3 })).toThrow(/Say what happens/);
    expect(() => hp(storyId, { personId: sam(), action: "damage", amount: 0 })).toThrow(/whole number from 1/);
    expect(() => hp(storyId, { personId: sam(), action: "damage", amount: 2.5 })).toThrow(/whole number/);
    expect(() => hp(storyId, { personId: sam(), action: "damage", amount: 3, kind: "Sharp" })).toThrow(/not one of the rule book's damage types/);
    expect(() => hp(storyId, { personId: sam(), action: "set", amount: 11 })).toThrow(/from 1 to 10/);
    expect(() => hp(storyId, { personId: sam(), action: "set", amount: 0 })).toThrow(/deal damage/);
    expect(() => hp(storyId, { personId: sam(), action: "revive" })).toThrow(/is not dead/);
    expect(() => hp(storyId, { personId: 99999, action: "damage", amount: 1 })).toThrow(/isn't in this world/);
    // Someone who is not in the scene.
    expect(() => hp(storyId, { personId: sarah(), action: "damage", amount: 1 })).toThrow(/not in the scene/);
    expect(() => changeHitPoints(t.world, storyId, { personId: sam(), action: "damage", amount: 1 }, { writing: true })).toThrow(/still writing/);
    expect(bookEvents(t.world, storyId)).toEqual([]);
  });

  it("tells the narrator who is hurt, down or dead in words, and never a number", async () => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), sheet(24));
    setSheet(t.world, sarah(), sheet(11));
    const storyId = await startStory(t);
    await say(storyId, "I look around the kitchen.");
    // Nobody is hurt: the rules are in the standing part, and there is no block.
    let sent = promptOf(storyId);
    expect(sent.system.map((p) => p.label)).toEqual(["The narrator's rules", "The rule book", "The world", "The cast", "Other people"]);
    expect(sent.system[1]!.text).toContain("Hurt, falling and dying");
    expect(sent.messages.flatMap((m) => m.parts.map((p) => p.label))).not.toContain("How they stand");

    hp(storyId, { personId: sam(), action: "damage", amount: 13 });
    hp(storyId, { personId: sarah(), action: "damage", amount: 11 });
    expect(hurtLines(t.world, storyId)).toBe(
      "<hurt>\nHow the people here stand now. It is settled: write it as it is.\n- Sam Calloway: Bloodied: badly hurt.\n- Sarah: dead.\n</hurt>",
    );
    await say(storyId, "I back away from her.");
    sent = promptOf(storyId);
    const parts = sent.messages.flatMap((m) => m.parts);
    expect(parts.find((p) => p.label === "How they stand")!.text).toBe(hurtLines(t.world, storyId));
    const dice = parts.filter((p) => p.label === "Dice").map((p) => p.text);
    expect(dice).toEqual([
      "<dice>Sam Calloway takes damage: a grave hurt. Sam Calloway is now Bloodied: badly hurt.</dice>",
      "<dice>Sarah takes damage: a grave hurt. Sarah dies.</dice>",
    ]);
    // Not a number of Hit Points anywhere in what was sent.
    const everything = [...sent.system, ...parts].map((p) => p.text).join("\n");
    expect(everything).not.toMatch(/\d+ of \d+|\d+ Hit Points|Hit Points \d+/);

    // The block is for one reply: the next prompt is not sent the old one again.
    hp(storyId, { personId: sam(), action: "heal", amount: 13 });
    await say(storyId, "I breathe.");
    const again = promptOf(storyId).messages.flatMap((m) => m.parts).filter((p) => p.label === "How they stand");
    expect(again).toHaveLength(1);
    expect(again[0]!.text).toBe("<hurt>\nHow the people here stand now. It is settled: write it as it is.\n- Sarah: dead.\n</hurt>");
  });

  it("answers at its address, and the play screen is told how everyone stands", async () => {
    await call("PUT", `/api/worlds/${t.world.id}/rulebook`, { mode: "full" });
    const set = await call<{ setting: unknown; sheets: Record<number, Sheet> }>("PUT", `/api/worlds/${t.world.id}/people/${sam()}/sheet`, sheet(24));
    expect(set.status).toBe(200);
    expect(set.json.sheets[sam()]!.vitals).toMatchObject({ hpMax: 24, ac: 12 });
    const storyId = await startStory(t);
    const hurt = await call<PlayState>("POST", `/api/worlds/${t.world.id}/stories/${storyId}/book/hp`, { personId: sam(), action: "damage", amount: 5, kind: "Slashing" });
    expect(hurt.status).toBe(200);
    expect(hurt.json.rulebook!.standing![0]).toMatchObject({ name: "Sam Calloway", max: 24, standing: { hp: 19 }, words: "hurt", own: true });
    expect(hurt.json.messages.at(-1)).toMatchObject({ kind: "dice", dice: { book: { type: "damage", taken: 5 }, stood: { after: { hp: 19 } } } });
    const bad = await call<{ error: string }>("POST", `/api/worlds/${t.world.id}/stories/${storyId}/book/hp`, { personId: sam(), action: "damage", amount: -1 });
    expect(bad.status).toBe(400);
    const may = await call<{ setting: { ownMayDie: boolean } }>("PUT", `/api/worlds/${t.world.id}/rulebook`, { ownMayDie: true });
    expect(may.json.setting.ownMayDie).toBe(true);
    await call("PUT", `/api/worlds/${t.world.id}/rulebook`, { mode: "light" });
    const off = await call<{ error: string }>("POST", `/api/worlds/${t.world.id}/stories/${storyId}/book/hp`, { personId: sam(), action: "damage", amount: 1 });
    expect(off.status).toBe(409);
  });
});
