// Levels in more than one class (docs/rulebook.md R205 on): who may take one, what it brings, and how the two play side by side.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { attacksOf, classStateOf, resourcesOf, statesOf } from "../../src/shared/rulebook-classes.ts";
import { characterOf, grownChoices, levelUp, planIn, readCharacter, type LevelUp, type Origin } from "../../src/shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook, type MakerChoices } from "../../src/shared/rulebook-maker.ts";
import { isMulti, levelWords, multiWhy, orderOf, partOf, slotLevel, totalLevel } from "../../src/shared/rulebook-multi.ts";
import { playedSheet } from "../../src/shared/rulebook-played.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { slotsOfAll } from "../../src/shared/rulebook-spells.ts";
import { toldOf } from "../../src/shared/rulebook-told.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, keptSheet, setSetting, setSheet, sheetOf, worldView } from "../../src/server/rulebook/light.ts";
import { sheetLines } from "../../src/server/rulebook/told.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castingView } from "../../src/server/rulebook/cast.ts";
import { hitDiceLeftIn } from "../../src/server/rulebook/full.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const tables: MakerBook = { armor: book.ofKind("armor") as ArmorEntry[], weapons: book.ofKind("weapon") as WeaponEntry[], spells: book.ofKind("spell") as SpellEntry[] };
const classes = book.ofKind("class") as ClassEntry[];
const cls = (id: string): ClassEntry => classes.find((c) => c.id === `class:${id}`)!;
const soldier = (book.ofKind("background") as BackgroundEntry[]).find((b) => b.name === "Soldier")!;
const human = (book.ofKind("species") as SpeciesEntry[]).find((s) => s.name === "Human")!;
const ten = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const all14 = { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 };
const originFor = (id: string): Origin => ({ cls: cls(id), classes, background: soldier, species: human, book: tables });

/** A character of one class as the steps make them, with every score as given. */
function began(id: string, level = 1, more: Partial<MakerChoices> = {}, scores = all14): Sheet {
  const choices: MakerChoices = { ...startChoices(makerPlan(cls(id), level, soldier, human, tables)), method: "own", scores, raise: null, ...more };
  const made = makeCharacter(cls(id), level, soldier, human, choices, tables, { full: true });
  return { ...made.sheet, character: characterOf(cls(id), level, soldier, human, choices) };
}
/** One level more, in this class. */
function up(sheet: Sheet, id: string, more: Partial<MakerChoices> = {}): LevelUp {
  const c = sheet.character!;
  const origin: Origin = { ...originFor("fighter"), cls: cls(c.cls.slice("class:".length)) };
  const part = partOf(c, id);
  const { plan } = planIn(c, origin, `class:${id}`, (part?.level ?? 0) + 1)!;
  return levelUp(sheet, origin, { ...grownChoices(part?.choices ?? null, plan), ...more }, { full: true, cls: `class:${id}` });
}
const after = (sheet: Sheet, ...ids: string[]): Sheet => ids.reduce((s, id) => up(s, id).sheet, sheet);

describe("who may take a level in another class", () => {
  it("asks 13 in what the new class and the one they have live by", () => {
    const fighter = { cls: "class:fighter", level: 3 };
    expect(multiWhy(fighter, { ...ten, str: 13, dex: 13 }, "class:rogue")).toBe("");
    expect(multiWhy(fighter, { ...ten, str: 16 }, "class:rogue")).toBe("It takes Dexterity of 13 or more for a Rogue.");
    // "your current classes" too: a Fighter whose Strength and Dexterity are both low is held by their own.
    expect(multiWhy(fighter, { ...ten, int: 15 }, "class:wizard")).toBe("It takes Strength or Dexterity of 13 or more for a Fighter.");
    expect(multiWhy(fighter, { ...ten, str: 13, dex: 13, wis: 12 }, "class:monk")).toBe("It takes Dexterity and Wisdom of 13 or more for a Monk.");
  });

  it("holds going up to it, and needs the choices of the steps", () => {
    const low = began("fighter", 1, {}, { ...all14, int: 12 });
    expect(up(low, "wizard").problems).toEqual(["A Wizard is not open to them. It takes Intelligence of 13 or more for a Wizard."]);
    const plain: Sheet = { ...low, character: { ...low.character!, choices: null } };
    expect(up(plain, "rogue").problems[0]).toContain("need the choices of the steps");
  });
});

describe("a first level in another class", () => {
  const one = began("fighter");
  const two = up(one, "rogue");

  it("brings the class's die, its features and what the book lists for it, and no saving throws", () => {
    expect(levelWords(two.sheet.character!)).toBe("Level 2, Fighter 1 and Rogue 1");
    expect(two.changes[0]).toBe("Level 1 to 2: Rogue 1.");
    // A Rogue's d8 counts as a later level does: 5 and the Constitution modifier, not the 8 of somebody who begins as one.
    expect(two.sheet.vitals!.hpMax).toBe(10 + 2 + 5 + 2);
    expect(two.sheet.vitals!.hitDice).toEqual({ count: 2, die: 10, kinds: [{ count: 1, die: 10 }, { count: 1, die: 8 }] });
    expect(two.sheet.saves).toEqual(one.saves);
    expect(two.sheet.tools).toContain("thieves-tools");
    expect(two.open.some((l) => l.startsWith("Rogue. "))).toBe(true);
  });

  it("keeps the one class on the sheet where it always was", () => {
    expect(isMulti(one.character)).toBe(false);
    expect(Object.keys(one.character!)).toEqual(["cls", "level", "background", "species", "choices"]);
    expect(two.sheet.character).toMatchObject({ cls: "class:fighter", level: 1, order: ["fighter", "rogue"], also: [{ cls: "class:rogue", level: 1 }] });
    expect(readCharacter(JSON.parse(JSON.stringify(two.sheet.character))).error).toBeUndefined();
    // Species and background are the character's, and are not kept twice.
    expect(two.sheet.character!.also![0]).not.toHaveProperty("species");
  });

  it("goes by the whole character for the Proficiency Bonus", () => {
    const five = after(one, "rogue", "rogue", "fighter", "fighter");
    expect(totalLevel(five.character)).toBe(5);
    expect(orderOf(five.character!)).toEqual(["fighter", "rogue", "rogue", "fighter", "fighter"]);
    expect(five.proficiency).toBe(3);
  });
});

describe("features side by side", () => {
  const at = (sheet: Sheet) => classStateOf({ character: sheet.character!, scores: sheet.scores, proficiency: sheet.proficiency })!;

  it("counts each class's features by the level in that class", () => {
    const sheet = after(began("fighter", 2), "barbarian", "barbarian");
    const names = resourcesOf(at(sheet)).map((r) => [r.name, r.max]);
    expect(names).toContainEqual(["Second Wind", 2]);
    expect(names).toContainEqual(["Action Surge", 1]);
    expect(names).toContainEqual(["Rage", 2]);
    expect(statesOf(at(sheet)).map((s) => [s.cls, s.level])).toEqual([["fighter", 2], ["barbarian", 2], ["", 4]]);
  });

  it("does not stack Extra Attack", () => {
    const single = { ...characterOf(cls("fighter"), 5, null, null, null) };
    expect(attacksOf(single)).toBe(2);
    expect(attacksOf({ ...single, also: [{ cls: "class:ranger", level: 5, choices: null }] })).toBe(2);
    expect(attacksOf({ ...single, level: 11, also: [{ cls: "class:ranger", level: 5, choices: null }] })).toBe(3);
  });

  it("gives Channel Divinity from each class its own count", () => {
    const both = { ...characterOf(cls("cleric"), 2, null, null, null), also: [{ cls: "class:paladin", level: 3, choices: null }] };
    const counts = resourcesOf(classStateOf({ character: both, scores: all14, proficiency: 3 })!).filter((r) => r.name.startsWith("Channel Divinity"));
    expect(counts.map((r) => [r.id, r.name, r.max])).toEqual([["channel-divinity", "Channel Divinity (Cleric)", 2], ["channel-divinity:paladin", "Channel Divinity (Paladin)", 2]]);
  });
});

describe("spells of several classes", () => {
  it("adds the levels up for spell slots as the book's own example does", () => {
    // "if you are a level 4 Ranger / level 3 Sorcerer, you count as a level 5 character"
    const c = { cls: "class:ranger", level: 4, also: [{ cls: "class:sorcerer", level: 3 }] };
    expect(slotLevel(c)).toBe(5);
    expect(slotsOfAll(c).slots.slice(0, 4)).toEqual([4, 3, 2, 0]);
  });

  it("keeps Pact Magic apart", () => {
    const c = { cls: "class:warlock", level: 3, also: [{ cls: "class:wizard", level: 1 }] };
    expect(slotsOfAll(c)).toMatchObject({ pact: { count: 2, level: 2 } });
    expect(slotsOfAll(c).slots.slice(0, 2)).toEqual([2, 0]);
  });

  it("casts each spell with the ability of its class", () => {
    const wizard = began("wizard", 1, { cantrips: ["Fire Bolt"], spellbook: ["Magic Missile"], spells: ["Magic Missile"] }, { ...all14, int: 16, wis: 14 });
    const both = up(wizard, "cleric", { cantrips: ["Sacred Flame"], spells: ["Bless"] });
    const spells = playedSheet(both.sheet, true).casting!.spells;
    const of = (name: string) => spells.find((s) => s.name === name)!;
    expect(both.sheet.casting!.ability).toBe("int");
    expect(of("Fire Bolt")).toMatchObject({ of: ["wizard"] });
    expect(of("Fire Bolt").ability).toBeUndefined();
    expect(of("Sacred Flame")).toMatchObject({ of: ["cleric"], ability: "wis" });
    expect(of("Bless")).toMatchObject({ of: ["cleric"], ability: "wis" });
    expect(both.sheet.casting!.slots[0]).toBe(3);
  });

  it("keeps a Wizard's Mage Armor for anybody, whatever a Warlock's invocation casts on themselves", () => {
    const wizard = began("wizard", 1, { spellbook: ["Mage Armor"], spells: ["Mage Armor"] }, { ...all14, int: 16 });
    const shadows = { picks: { invocations: ["armor-of-shadows"] } };
    const armor = (sheet: Sheet) => sheet.casting!.spells.filter((s) => s.name === "Mage Armor");
    expect(armor(up(wizard, "warlock", shadows).sheet)).toMatchObject([{ per: 0, of: ["wizard", "warlock"] }]);
    const warlock = began("warlock", 1, shadows);
    expect(armor(warlock)).toMatchObject([{ per: -1 }]);
    expect(armor(up(warlock, "wizard", { spellbook: ["Mage Armor"], spells: ["Mage Armor"] }).sheet)).toMatchObject([{ per: 0 }]);
  });
});

describe("in a world played the Full way", () => {
  let t: TestApp;
  const { d20, die } = bookDice;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    bookDice.d20 = () => 15;
    bookDice.die = () => 3;
  });
  afterEach(() => {
    Object.assign(bookDice, { d20, die });
    t.cleanup();
  });
  const sam = (): number => personId(t.world, "Sam Calloway");

  it("keeps a sheet of two classes, and holds it to the book", () => {
    const one = began("fighter");
    setSheet(t.world, sam(), one);
    const low = { ...up(one, "rogue").sheet, scores: { ...one.scores, dex: 9 } };
    expect(() => setSheet(t.world, sam(), low)).toThrow("It takes Dexterity of 13 or more for a Rogue.");
    const two = up(one, "rogue").sheet;
    setSheet(t.world, sam(), two);
    expect(levelWords(keptSheet(t.world, sam()).character!)).toBe("Level 2, Fighter 1 and Rogue 1");
    // What was taken is taken: neither a level given back nor a class put down.
    expect(() => setSheet(t.world, sam(), one)).toThrow("was taken for good");
    // Somebody made anew begins again.
    setSheet(t.world, sam(), { ...one, remade: true });
    expect(isMulti(keptSheet(t.world, sam()).character)).toBe(false);
  });

  it("leaves a sheet of one class as it was, to the letter", () => {
    const one = began("fighter", 3);
    setSheet(t.world, sam(), one);
    const first = JSON.stringify(keptSheet(t.world, sam()));
    setSheet(t.world, sam(), JSON.parse(first) as Sheet);
    expect(JSON.stringify(keptSheet(t.world, sam()))).toBe(first);
    expect(first).not.toMatch(/"(also|order|total)"/);
    expect(worldView(t.world).classHolds).toBeUndefined();
  });

  it("holds each class's choices by its own rules", () => {
    const wizard = began("wizard", 1, { cantrips: ["Fire Bolt", "Light", "Mage Hand"], spellbook: ["Magic Missile", "Shield", "Sleep", "Detect Magic", "Alarm", "Grease"], spells: ["Magic Missile", "Shield", "Sleep", "Detect Magic"] });
    setSheet(t.world, sam(), wizard);
    const both = up(wizard, "sorcerer", { cantrips: ["Ray of Frost", "Dancing Lights", "Message", "Minor Illusion"], spells: ["Burning Hands", "Charm Person"] }).sheet;
    setSheet(t.world, sam(), both);
    const holds = worldView(t.world).classHolds![sam()]!;
    expect(Object.keys(holds)).toEqual(["wizard", "sorcerer"]);
    expect(holds.wizard!.spells!.spells).toContain("Sleep");
    expect(holds.wizard!.spells!.spells).not.toContain("Burning Hands");
    expect(holds.sorcerer!.spells!.spells).toEqual(["Burning Hands", "Charm Person"]);
    // A Sorcerer swaps a spell with a new level in Sorcerer, and not because they also are a Wizard.
    const swapped = JSON.parse(JSON.stringify(keptSheet(t.world, sam()))) as Sheet;
    swapped.casting!.spells = swapped.casting!.spells.map((s) => (s.name === "Burning Hands" ? { ...s, name: "Thunderwave" } : s));
    expect(() => setSheet(t.world, sam(), swapped)).toThrow();
  });

  it("plays both classes in a story, and tells the narrator of both", async () => {
    setSheet(t.world, sam(), after(began("fighter", 2), "rogue", "rogue", "rogue"));
    const storyId = await startStory(t, ["Sarah"]);
    setSheet(t.world, personId(t.world, "Sarah"), { vitals: { hpMax: 40, ac: 10, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false } });
    const view = usesView(t.world, storyId).find((u) => u.personId === sam())!;
    expect(view.title).toBe("Level 5, Fighter 2 and Rogue 3");
    expect(view.counted.map((c) => c.name)).toEqual(expect.arrayContaining(["Second Wind", "Action Surge"]));
    // Second Wind adds the Fighter level, 2, and not the 5 of the whole character.
    expect(useFeature(t.world, storyId, { personId: sam(), action: "second-wind" }, { writing: false }).use).toMatchObject({ plus: 2 });
    const told = sheetLines(t.world, storyId);
    expect(told).toContain("someone of level 5: a level 2 Fighter and a level 3 Rogue in one");
    expect(hitDiceLeftIn(t.world, storyId, sam(), sheetOf(t.world, sam()).vitals!.hitDice!)).toMatchObject({ left: 5 });
  });

  it("plays every pair of the book's classes without a fault", async () => {
    const ids = classes.map((c) => c.id.slice("class:".length));
    setSheet(t.world, personId(t.world, "Sarah"), { vitals: { hpMax: 999, ac: 5, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false } });
    for (const a of ids) {
      const storyId = await startStory(t, ["Sarah"]);
      for (const b of ids) {
        if (a === b) continue;
        // Both with the book's subclass, from level 3 on.
        const sheet = [1, 2, 3, 4, 5].reduce((was, n) => up(was, b, n >= 3 ? { subclass: true } : {}).sheet, began(a, 5, { subclass: true }));
        sheet.attacks = [{ name: "Dagger", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" }];
        setSheet(t.world, sam(), { ...sheet, remade: true });
        // What is saved can be saved again as it is.
        expect(() => setSheet(t.world, sam(), keptSheet(t.world, sam())), `${a} and ${b}`).not.toThrow();
        const kept = sheetOf(t.world, sam());
        expect(kept.vitals!.hitDice!.count).toBe(10);
        expect(kept.proficiency).toBe(4);
        const state = classStateOf(kept as never)!;
        const counted = resourcesOf(state).map((r) => r.id);
        expect(new Set(counted).size, `${a} and ${b}: ${counted.join(", ")}`).toBe(counted.length);
        expect(usesView(t.world, storyId).find((u) => u.personId === sam())!.title).toContain("Level 10");
        if (kept.casting) expect(castingView(t.world, storyId).some((c) => c.personId === sam())).toBe(true);
        expect(attackWith(t.world, storyId, { personId: sam(), targetId: personId(t.world, "Sarah"), attack: "Dagger" }, { writing: false }).attack!.hit, `${a} and ${b}`).toBe(true);
        expect(t.play.getState(t.world, storyId).messages.length).toBeGreaterThan(0);
      }
    }
  }, 60_000);

  it("gives Sneak Attack by the Rogue's level on a Fighter's blow", async () => {
    const sheet = after(began("fighter", 1), "rogue", "rogue", "rogue");
    sheet.attacks = [{ name: "Shortsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" }];
    setSheet(t.world, sam(), sheet);
    const storyId = await startStory(t, ["Sarah"]);
    const sarah = personId(t.world, "Sarah");
    setSheet(t.world, sarah, { vitals: { hpMax: 40, ac: 10, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false } });
    const blow = attackWith(t.world, storyId, { personId: sam(), targetId: sarah, attack: "Shortsword", extras: ["sneak-attack"], advantage: true }, { writing: false }).attack!;
    // 2d6 at Rogue 3, where a Rogue of level 4 has the same and one of level 1 has 1d6.
    expect(blow.extras).toEqual(["sneak-attack"]);
    expect(blow.damage.map((d) => d.dice.length)).toEqual([1, 2]);
  });
});

it("says every class to the narrator, and one class as it always did", () => {
  const names = { cls: "Fighter", species: "", background: "", armor: "", shield: false };
  expect(toldOf({ character: characterOf(cls("fighter"), 3, null, null, null) }, names, true)).toBe("a level 3 Fighter.");
});
