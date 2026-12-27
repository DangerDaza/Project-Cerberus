// A Wizard's spellbook: what the class puts in it, the prepared spells chosen from it, a Ritual read straight from it,
// and Memorize Spell. Each number and rule is held against the rule book's own sentence, then played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ArmorEntry, BackgroundEntry, ClassEntry, RuleBlock, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { BACK_WORDS, MEMORIZE_LEVEL, leftOf } from "../../src/shared/rulebook-classes.ts";
import { characterOf, grownChoices, levelUp, readChoices, type Origin } from "../../src/shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook, type MakerChoices } from "../../src/shared/rulebook-maker.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import {
  BOOK_CLASS,
  BOOK_EACH_LEVEL,
  BOOK_RECOMMENDED,
  BOOK_START,
  SAVANT_FIRST,
  SAVANT_LEVEL,
  SAVANT_SCHOOL,
  bookGrants,
  bookNames,
  bookOpen,
  bookProblem,
  bookSize,
  bookWords,
  inBook,
  topSlot,
  type BookSpell,
} from "../../src/shared/rulebook-spellbook.ts";
import { readCasting, slotsFor } from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, checkSheet, keptSheet, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { usesNow } from "../../src/server/rulebook/used.ts";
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
    .replace(/\u2013/g, "-")
    .replace(/\*/g, "");
const WIZARD = "classes/wizard/wizard-class-features";
const spells = book.ofKind("spell") as SpellEntry[];
const spell = (name: string): SpellEntry => spells.find((s) => s.name === name) ?? fail(`no spell ${name}`);
const entry = (name: string): BookSpell => ({ name, level: spell(name).level, school: spell(name).school });

const classes = book.ofKind("class") as ClassEntry[];
const tables: MakerBook = {
  armor: book.ofKind("armor") as ArmorEntry[],
  weapons: book.ofKind("weapon") as WeaponEntry[],
  spells,
};
const wizard: Origin = {
  cls: classes.find((c) => c.name === "Wizard") ?? fail("no Wizard"),
  background: (book.ofKind("background") as BackgroundEntry[]).find((b) => b.name === "Sage") ?? fail("no Sage"),
  species: (book.ofKind("species") as SpeciesEntry[]).find((s) => s.name === "Elf") ?? fail("no Elf"),
  book: tables,
};

const SIX = ["Detect Magic", "Feather Fall", "Mage Armor", "Magic Missile", "Sleep", "Thunderwave"];
const CANTRIPS = ["Light", "Mage Hand", "Ray of Frost"];

describe("a Wizard's spellbook, by the book", () => {
  it("starts with six level 1 Wizard spells, the ones the rule book recommends among them", () => {
    const text = words(`${WIZARD}/level-1-spellcasting`);
    expect(text).toContain("The book contains the level 1+ spells you know. It starts with six level 1 Wizard spells of your choice.");
    expect(text).toContain("Detect Magic, Feather Fall, Mage Armor, Magic Missile, Sleep, and Thunderwave are recommended.");
    expect(BOOK_CLASS).toBe("wizard");
    expect(BOOK_START).toBe(6);
    expect([...BOOK_RECOMMENDED]).toEqual(SIX);
    for (const name of BOOK_RECOMMENDED) expect(spell(name), name).toMatchObject({ level: 1 });
    for (const name of BOOK_RECOMMENDED) expect(spell(name).classes, name).toContain("Wizard");
    expect(bookGrants(1)).toEqual([{ at: 1, count: 6, top: 1, from: "class" }]);
    expect(bookSize(1)).toBe(6);
  });

  it("gains two spells with each Wizard level, each of a level they have spell slots for", () => {
    const text = words(`${WIZARD}/level-1-spellcasting`);
    expect(text).toContain("Whenever you gain a Wizard level after 1, add two Wizard spells of your choice to your spellbook. Each of these spells must be of a level for which you have spell slots, as shown in the Wizard Features table.");
    expect(BOOK_EACH_LEVEL).toBe(2);
    // The highest spell slot of each level, read from the class's own table as the app keeps it.
    for (let level = 1; level <= 20; level++) {
      const slots = slotsFor("wizard", level)!.slots;
      expect(topSlot(level), `level ${level}`).toBe(slots.reduce((most, count, i) => (count > 0 ? i + 1 : most), 0));
      expect(bookSize(level), `level ${level}`).toBe(6 + 2 * (level - 1));
    }
    expect([1, 2, 3, 4, 5, 9, 17, 20].map(topSlot)).toEqual([1, 1, 2, 2, 3, 5, 9, 9]);
    expect(bookGrants(3)).toEqual([
      { at: 1, count: 6, top: 1, from: "class" },
      { at: 2, count: 2, top: 1, from: "class" },
      { at: 3, count: 2, top: 2, from: "class" },
    ]);
    expect(bookOpen(4, 2)).toBe(4);
    expect(bookOpen(9, 2)).toBe(0);
    expect(bookWords(1)).toContain("6 spells: six of level 1 from the start.");
    expect(bookWords(5)).toContain("14 spells: six of level 1 from the start, and two more for each level since");
  });

  it("an Evoker's Evocation Savant adds two Evocation spells at level 3, and one with each new level of spell slots", () => {
    const text = words("classes/wizard/wizard-subclass-evoker/level-3-evocation-savant");
    expect(text).toContain("Choose two Wizard spells from the Evocation school, each of which must be no higher than level 2, and add them to your spellbook for free.");
    expect(text).toContain("In addition, whenever you gain access to a new level of spell slots in this class, you can add one Wizard spell from the Evocation school to your spellbook for free. The chosen spell must be of a level for which you have spell slots.");
    expect(SAVANT_SCHOOL).toBe("Evocation");
    expect(SAVANT_LEVEL).toBe(3);
    expect(SAVANT_FIRST).toEqual({ count: 2, top: 2 });
    expect(bookGrants(2, true)).toEqual(bookGrants(2));
    const savant = bookGrants(20, true).filter((g) => g.from === "savant");
    expect(savant.map((g) => [g.at, g.count, g.top])).toEqual([
      [3, 2, 2],
      [5, 1, 3],
      [7, 1, 4],
      [9, 1, 5],
      [11, 1, 6],
      [13, 1, 7],
      [15, 1, 8],
      [17, 1, 9],
    ]);
    for (const g of savant) expect(g.school).toBe("Evocation");
    expect([3, 4, 5, 20].map((level) => bookSize(level, true))).toEqual([12, 14, 17, 53]);
    expect(bookWords(3, true)).toContain("Evocation Savant");
  });

  it("refuses a book the class could not have filled, and says why", () => {
    const of = (...names: string[]): BookSpell[] => names.map(entry);
    expect(bookProblem(of(...SIX), 1)).toBe("");
    expect(bookProblem(of(...SIX, "Shield"), 1)).toMatch(/^A level 1 Wizard's spellbook holds 6 spells from the class: six at level 1\. 7 are chosen\./);
    // A level 2 spell before they have the slot for it, in the book's own words.
    expect(bookProblem(of(...SIX.slice(0, 5), "Misty Step"), 1)).toBe(
      'Misty Step is a level 2 spell, and a level 1 Wizard has no spell slots of that level: "Each of these spells must be of a level for which you have spell slots."',
    );
    // Level 3: the two spells of level 3 are the first that can be of level 2.
    expect(bookProblem(of(...SIX, "Shield", "Identify", "Misty Step", "Web"), 3)).toBe("");
    expect(bookProblem(of(...SIX, "Shield", "Misty Step", "Web", "Invisibility"), 3)).toMatch(/^A level 3 Wizard's spellbook has room for 2 spells of level 2 or higher: two for each level from 3 on/);
    // An Evoker's two free Evocation spells may be of level 2 as well, and take no room from the rest.
    expect(spell("Shatter")).toMatchObject({ level: 2, school: "Evocation" });
    expect(spell("Scorching Ray")).toMatchObject({ level: 2, school: "Evocation" });
    expect(bookProblem(of(...SIX, "Shield", "Identify", "Misty Step", "Web", "Shatter", "Scorching Ray"), 3, true)).toBe("");
    expect(bookProblem(of(...SIX, "Shield", "Identify", "Misty Step", "Web", "Shatter", "Scorching Ray"), 3, false)).not.toBe("");
    // Spells that are not of the Evocation school get none of that room.
    expect(spell("Invisibility").school).not.toBe("Evocation");
    expect(bookProblem(of(...SIX, "Shield", "Identify", "Misty Step", "Web", "Invisibility", "Shatter"), 3, true)).not.toBe("");
    // Level 4 has slots of level 2 still: four spells of level 2 at most, and none of level 3.
    expect(bookProblem(of(...SIX, "Shield", "Identify", "Misty Step", "Web", "Invisibility", "Shatter"), 4)).toBe("");
    expect(bookProblem(of(...SIX, "Shield", "Misty Step", "Web", "Invisibility", "Shatter", "Scorching Ray"), 4)).not.toBe("");
    expect(bookProblem(of(...SIX, "Fireball"), 4)).toMatch(/^Fireball is a level 3 spell, and a level 4 Wizard has no spell slots of that level/);
    expect(bookProblem(of(...SIX, "Fireball"), 5)).toBe("");
  });

  it("keeps each spell of a book once, whatever the capitals", () => {
    expect(bookNames([" Sleep ", "sleep", "", "Shield"])).toEqual(["Sleep", "Shield"]);
    expect(inBook(["Sleep", "Shield"], "SHIELD")).toBe(true);
    expect(inBook(["Sleep"], "Shield")).toBe(false);
    expect(inBook(undefined, "Shield")).toBe(false);
  });

  it("is read from a sheet as a list of names, and only when the sheet sent one", () => {
    const casting = { ability: "int", level: 1, slots: [2], spells: [{ name: "Sleep" }] };
    const read = (raw: unknown): string[] | undefined => {
      const got = readCasting(raw);
      return "casting" in got ? got.casting?.spellbook : fail(got.problem);
    };
    expect(read(casting)).toBeUndefined();
    expect(read({ ...casting, spellbook: ["Sleep", "sleep", " Shield "] })).toEqual(["Sleep", "Shield"]);
    expect(read({ ...casting, spellbook: [] })).toEqual([]);
    expect(readCasting({ ...casting, spellbook: ["Sleep", 4] })).toEqual({ problem: "Every spell in a spellbook needs its name." });
    expect(readCasting({ ...casting, spellbook: "Sleep" })).toEqual({ problem: "A spellbook should be a list of spells." });
    const sheet = { scores: { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 }, proficiency: 2 };
    // The server keeps each under the rule book's spelling, and takes nothing that is not a spell of level 1 or higher.
    expect(checkSheet({ ...sheet, casting: { ...casting, spellbook: ["sleep", "SHIELD"] } }).casting?.spellbook).toEqual(["Sleep", "Shield"]);
    expect(() => checkSheet({ ...sheet, casting: { ...casting, spellbook: ["Sleep", "Light"] } })).toThrow("Light is a cantrip, and a spellbook holds spells of level 1 or higher.");
    expect(() => checkSheet({ ...sheet, casting: { ...casting, spellbook: ["Sleep", "Glimmerdust"] } })).toThrow('"Glimmerdust" is not a spell of the rule book.');
  });
});

describe("a Wizard's spellbook, in the steps", () => {
  const start = (level: number, change: (c: MakerChoices) => void = () => {}): MakerChoices => {
    const choices = startChoices(makerPlan(wizard.cls, level, wizard.background, wizard.species, tables));
    choices.raise = { pattern: "1-1-1", two: null, one: null };
    choices.cantrips = [...CANTRIPS];
    change(choices);
    return choices;
  };
  const make = (level: number, choices: MakerChoices) => makeCharacter(wizard.cls, level, wizard.background, wizard.species, choices, tables, { full: true });
  const spellLines = (open: string[]): string[] => open.filter((line) => /^Spell/.test(line));

  it("asks for the spellbook first, and then for the prepared spells from it", () => {
    const text = words(`${WIZARD}/level-1-spellcasting`);
    expect(text).toContain("To do so, choose four spells from your spellbook. The chosen spells must be of a level for which you have spell slots.");
    const plan = makerPlan(wizard.cls, 1, wizard.background, wizard.species, tables);
    expect(plan.spells).toMatchObject({ spellbook: true, prepared: 4, cantrips: 3 });
    const none = start(1);
    expect(none.spellbook).toEqual([]);
    const empty = make(1, none);
    expect(empty.problems).toEqual([]);
    expect(spellLines(empty.open)).toEqual(["Spellbook: 6 more spells of level 1.", "Spells: 4 more spells of level 1 from the spellbook."]);
    expect(empty.sheet.casting?.spellbook).toEqual([]);

    const full = make(
      1,
      start(1, (c) => {
        c.spellbook = [...SIX];
        c.spells = ["Mage Armor", "Magic Missile", "Sleep", "Detect Magic"];
      }),
    );
    expect(full.problems).toEqual([]);
    expect(spellLines(full.open)).toEqual([]);
    expect(full.sheet.casting?.spellbook).toEqual(SIX);
    expect(full.sheet.casting?.spells.map((s) => s.name)).toEqual(["Light", "Mage Hand", "Ray of Frost", "Detect Magic", "Mage Armor", "Magic Missile", "Sleep"]);
    // No other class's plan asks for one.
    const cleric = classes.find((c) => c.name === "Cleric")!;
    expect(makerPlan(cleric, 1, null, null, tables).spells?.spellbook).toBeUndefined();
    expect(startChoices(makerPlan(cleric, 1, null, null, tables)).spellbook).toBeUndefined();
  });

  it("refuses a prepared spell that is not in the book, and a book the class could not have filled", () => {
    const outside = make(
      1,
      start(1, (c) => {
        c.spellbook = [...SIX];
        c.spells = ["Shield", "Sleep"];
      }),
    );
    expect(outside.problems).toEqual(["Shield is ticked as prepared and not in the spellbook. A Wizard prepares spells from their spellbook: add it to the book first."]);
    const seven = make(
      1,
      start(1, (c) => {
        c.spellbook = [...SIX, "Shield"];
      }),
    );
    expect(seven.problems).toHaveLength(1);
    expect(seven.problems[0]).toMatch(/^A level 1 Wizard's spellbook holds 6 spells from the class/);
    const high = make(
      1,
      start(1, (c) => {
        c.spellbook = [...SIX.slice(0, 5), "Misty Step"];
      }),
    );
    expect(high.problems).toEqual(["Misty Step is in the spellbook and not on the Wizard's spell list at a level they can cast (level 1 to 1)."]);
    const cantrip = make(
      1,
      start(1, (c) => {
        c.spellbook = [...SIX.slice(0, 5), "Fire Bolt"];
      }),
    );
    expect(cantrip.problems).toHaveLength(1);
    expect(cantrip.problems[0]).toMatch(/^Fire Bolt is in the spellbook and not on the Wizard's spell list/);
  });

  it("counts an Evoker's free Evocation spells into the book", () => {
    const twelve = [...SIX, "Shield", "Identify", "Misty Step", "Web", "Shatter", "Scorching Ray"];
    const plain = make(
      3,
      start(3, (c) => {
        c.spellbook = [...twelve];
      }),
    );
    expect(plain.problems).toHaveLength(1);
    expect(plain.problems[0]).toMatch(/^A level 3 Wizard's spellbook has room for 2 spells of level 2 or higher/);
    const evoker = make(
      3,
      start(3, (c) => {
        c.subclass = true;
        c.spellbook = [...twelve];
      }),
    );
    expect(evoker.problems).toEqual([]);
    expect(evoker.sheet.casting?.spellbook).toEqual(twelve);
    expect(spellLines(evoker.open)).toEqual(["Spells: 6 more spells of level 1 to 2 from the spellbook."]);
    const short = make(
      3,
      start(3, (c) => {
        c.subclass = true;
        c.spellbook = [...SIX];
      }),
    );
    expect(spellLines(short.open)[0]).toBe("Spellbook: 6 more spells of level 1 to 2.");
  });

  it("choices made before the app kept a spellbook start the book as the spells they prepared", () => {
    const old = start(1, (c) => {
      c.spells = ["Shield", "Magic Missile", "Sleep", "Detect Magic"];
    });
    delete old.spellbook;
    const made = make(1, old);
    expect(made.problems).toEqual([]);
    expect(made.sheet.casting?.spellbook).toEqual(["Shield", "Magic Missile", "Sleep", "Detect Magic"]);
    expect(spellLines(made.open)).toEqual(["Spellbook: 2 more spells of level 1."]);
    // What a sheet kept of the choices is read back with the book, when it had one.
    expect(readChoices({ ...old, spellbook: ["Sleep", 3, "Shield"] })?.spellbook).toEqual(["Sleep", "Shield"]);
    expect(readChoices(old)?.spellbook).toBeUndefined();
  });

  it("a new level adds two spells to the book, and what was copied in by hand stays", () => {
    const choices = start(1, (c) => {
      c.spellbook = [...SIX];
      c.spells = ["Mage Armor", "Magic Missile", "Sleep", "Detect Magic"];
    });
    const made = make(1, choices);
    // A spell copied from a scroll in the story, added on the sheet by hand.
    const mine: Sheet = { ...made.sheet, casting: { ...made.sheet.casting!, spellbook: [...made.sheet.casting!.spellbook!, "Identify"] }, character: characterOf(wizard.cls, 1, wizard.background, wizard.species, choices) };
    const next = grownChoices(mine.character!.choices, makerPlan(wizard.cls, 2, wizard.background, wizard.species, tables), mine.scores);
    expect(next.spellbook).toEqual(SIX);
    const waiting = levelUp(mine, wizard, next, { full: true });
    expect(waiting.problems).toEqual([]);
    expect(waiting.open).toContain("Spellbook: 2 more spells of level 1.");
    next.spellbook = [...SIX, "Shield", "Burning Hands"];
    next.spells = [...next.spells, "Shield"];
    next.expertise = ["arcana"];
    const up = levelUp(mine, wizard, next, { full: true });
    expect(up.problems).toEqual([]);
    expect(up.open.filter((line) => /^Spell/.test(line))).toEqual([]);
    expect(up.sheet.casting?.spellbook).toEqual([...SIX, "Identify", "Shield", "Burning Hands"]);
    expect(up.changes).toContain("Into the spellbook: Shield and Burning Hands.");
    expect(up.changes).toContain("Spells added: Shield.");
    // A spell of the book swapped for another on the way up goes out of it.
    next.spellbook = [...SIX.filter((s) => s !== "Feather Fall"), "Shield", "Burning Hands", "Grease"];
    const swapped = levelUp(mine, wizard, next, { full: true });
    expect(swapped.problems).toEqual([]);
    expect(swapped.sheet.casting?.spellbook).not.toContain("Feather Fall");
    expect(swapped.sheet.casting?.spellbook).toContain("Identify");
    expect(swapped.changes).toContain("Out of the spellbook: Feather Fall.");
  });

  it("Spell Mastery and Signature Spells are chosen from the spellbook", () => {
    expect(words(`${WIZARD}/level-18-spell-mastery`)).toContain("Choose a level 1 and a level 2 spell in your spellbook that have a casting time of an action.");
    expect(words(`${WIZARD}/level-20-signature-spells`)).toContain("Choose two level 3 spells in your spellbook as your signature spells.");
    const outside = make(
      18,
      start(18, (c) => {
        c.spellbook = [...SIX];
        c.picks = { ...c.picks, "mastery-1": [spell("Burning Hands").id] };
      }),
    );
    expect(outside.problems).toEqual(["Burning Hands is chosen for Spell Mastery and not in the spellbook. The rule book has it chosen from the spellbook: add it to the book first."]);
    const inside = make(
      18,
      start(18, (c) => {
        c.spellbook = [...SIX, "Burning Hands"];
        c.picks = { ...c.picks, "mastery-1": [spell("Burning Hands").id] };
      }),
    );
    expect(inside.problems).toEqual([]);
    expect(inside.sheet.casting?.spells.find((s) => s.name === "Burning Hands")).toMatchObject({ per: -1 });
  });
});

describe("a Wizard's spellbook, in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 15;
    bookDice.die = () => 3;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const SCORES = { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 10 };
  const PLAIN = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const staff = { name: "Quarterstaff", reach: "melee", span: "reach 5 ft.", bonus: 2, damage: [{ count: 1, sides: 6, plus: 0, kind: "Bludgeoning" }], rider: "" };
  const PREPARED = ["Fire Bolt", "Magic Missile", "Mage Armor", "Shield", "Misty Step"];
  const BOOK = ["Magic Missile", "Mage Armor", "Shield", "Misty Step", "Detect Magic", "Identify", "Sleep", "Fireball", "Banishment"];
  const samSheet = (level: number, cls = "class:wizard", more: Record<string, unknown> = { spellbook: BOOK }) => ({
    scores: SCORES,
    proficiency: 2 + Math.floor((level - 1) / 4),
    vitals: vitals(30, { hitDice: { count: level, die: 6 } }),
    attacks: [staff],
    casting: { ability: "int", level, slots: slotsFor("wizard", level)!.slots, spells: PREPARED.map((name) => ({ name })), ...more },
    character: { cls, level, background: null, species: null, choices: { method: "own", scores: SCORES } },
  });
  const ready = async (level = 5, cls = "class:wizard", more?: Record<string, unknown>): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), samSheet(level, cls, more));
    setSheet(t.world, sarah(), { scores: PLAIN, proficiency: 2, vitals: vitals(200), attacks: [staff] });
    return startStory(t, ["Sarah"]);
  };
  const cast = (storyId: number, body: Record<string, unknown>): DiceRoll => castSpell(t.world, storyId, { personId: sam(), ...body }, quiet);
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action, ...more }, quiet);
  const rest = (storyId: number, kind: "short" | "long") => takeRest(t.world, storyId, { kind, people: [{ personId: sam() }] }, quiet).rest!;
  const left = (storyId: number, id: string): number | undefined => {
    const uses = usesNow(t.world, storyId, sam())!;
    return leftOf(uses.resources, uses.state)[id];
  };
  const mine = (storyId: number) => castingView(t.world, storyId).find((c) => c.personId === sam())!;
  const card = (storyId: number, id: string) => usesView(t.world, storyId).find((u) => u.personId === sam())?.actions.find((a) => a.id === id);
  const text = (storyId: number): string => t.world.listMessages(storyId).at(-1)!.text;
  const prepared = (): string[] => keptSheet(t.world, sam()).casting!.spells.map((s) => s.name);

  it("Ritual Adept: a Ritual in the book is cast as a Ritual without being prepared, and no other way", async () => {
    expect(words(`${WIZARD}/level-1-ritual-adept`)).toContain(
      "You can cast any spell as a Ritual if that spell has the Ritual tag and the spell is in your spellbook. You needn't have the spell prepared, but you must read from the book to cast a spell in this way.",
    );
    const storyId = await ready(1);
    const view = mine(storyId);
    // The two Rituals of the book that are not prepared, and nothing else of it: Sleep is no Ritual.
    expect(spell("Detect Magic").ritual).toBe(true);
    expect(spell("Identify").ritual).toBe(true);
    expect(spell("Sleep").ritual).toBe(false);
    expect(view.spells.filter((s) => s.bookOnly).map((s) => s.name)).toEqual(["Detect Magic", "Identify"]);
    expect(view.spells.find((s) => s.name === "Detect Magic")).toMatchObject({ ritual: true, bookOnly: true, how: "slot" });
    expect(view.spells.some((s) => s.name === "Sleep")).toBe(false);
    expect(view.spells.find((s) => s.name === "Shield")?.bookOnly).toBeUndefined();

    const slots = () => mine(storyId).slots.map((s) => s.left);
    const before = slots();
    expect(() => cast(storyId, { spell: "Detect Magic" })).toThrow("Detect Magic is in Sam Calloway's spellbook and not prepared. Ritual Adept casts it as a Ritual, straight from the book; any other way it has to be prepared first.");
    expect(slots()).toEqual(before);
    expect(cast(storyId, { spell: "Detect Magic", ritual: true }).cast).toMatchObject({ how: "ritual", spell: "Detect Magic" });
    expect(text(storyId)).toBe("Spell. Sam Calloway casts Detect Magic, as a ritual. Sam Calloway is concentrating on Detect Magic now.");
    expect(slots()).toEqual(before);
    // A spell of the book that is no Ritual has to be prepared.
    expect(() => cast(storyId, { spell: "Sleep", ritual: true })).toThrow();
    expect(() => cast(storyId, { spell: "Sleep" })).toThrow();
  });

  it("Ritual Adept is a Wizard's: another class with such a list on the sheet casts what it has prepared", async () => {
    const storyId = await ready(1, "class:cleric");
    expect(mine(storyId).spells.some((s) => s.bookOnly)).toBe(false);
    expect(() => cast(storyId, { spell: "Detect Magic", ritual: true })).toThrow();
  });

  it("a Ritual read from the book is not among the spells of a turn in a fight", async () => {
    const storyId = await ready(1);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }] }, quiet);
    const fight = fightNow(t.world, storyId)!;
    expect(fight).toBeDefined();
    expect(JSON.stringify(fight)).not.toContain("Identify");
  });

  it("Memorize Spell swaps one prepared spell for another of the book, once after each Short Rest", async () => {
    expect(words(`${WIZARD}/level-5-memorize-spell`)).toContain(
      "Whenever you finish a Short Rest, you can study your spellbook and replace one of the level 1+ Wizard spells you have prepared for your Spellcasting feature with another level 1+ spell from the book.",
    );
    expect(MEMORIZE_LEVEL).toBe(5);
    const storyId = await ready(5);
    // Nothing to study until a Short Rest ends.
    expect(left(storyId, "memorize-spell")).toBe(0);
    expect(card(storyId, "memorize-spell")).toMatchObject({ name: "Memorize Spell", why: `No use of Memorize Spell left. ${BACK_WORDS["after-short"]}` });
    expect(() => use(storyId, "memorize-spell", { choice: "Shield", other: "Sleep" })).toThrow();
    expect(prepared()).toEqual(PREPARED);

    const short = rest(storyId, "short");
    expect(short.results.find((r) => r.personId === sam())!.back).toContain("Memorize Spell: ready, once");
    expect(left(storyId, "memorize-spell")).toBe(1);
    const ready1 = card(storyId, "memorize-spell")!;
    expect(ready1.why).toBe("");
    // The prepared spells of level 1 or higher go; the book's unprepared spells they have slots for come in. Banishment
    // is of level 4, and a level 5 Wizard has no slot for it.
    expect(ready1.asks).toEqual([
      { kind: "choice", label: "The prepared spell that goes", options: ["Magic Missile", "Mage Armor", "Shield", "Misty Step"].map((name) => ({ id: name, name: `${name} (level ${spell(name).level})` })) },
      { kind: "other", label: "The spell of the book that takes its place", options: ["Detect Magic", "Identify", "Sleep", "Fireball"].map((name) => ({ id: name, name: `${name} (level ${spell(name).level})` })) },
    ]);
    // A cantrip is not swapped, nor a spell that is not in the book, nor one for a spell prepared already.
    expect(() => use(storyId, "memorize-spell", { choice: "Fire Bolt", other: "Sleep" })).toThrow("Choose the prepared spell that goes and the spell of the book that takes its place.");
    expect(() => use(storyId, "memorize-spell", { choice: "Shield", other: "Web" })).toThrow();
    expect(() => use(storyId, "memorize-spell", { choice: "Shield", other: "Mage Armor" })).toThrow();
    expect(() => use(storyId, "memorize-spell", { choice: "Shield", other: "Banishment" })).toThrow();
    expect(prepared()).toEqual(PREPARED);
    expect(left(storyId, "memorize-spell")).toBe(1);

    const line = use(storyId, "memorize-spell", { choice: "Shield", other: "Fireball" });
    expect(line.use).toMatchObject({ name: "Memorize Spell", what: "Fireball for Shield", swaps: { out: "Shield", into: "Fireball" }, spent: [{ id: "memorize-spell", by: 1 }] });
    expect(text(storyId)).toBe("Class feature. As the rest ends Sam Calloway studies their spellbook, and has Fireball ready in place of Shield.");
    // The sheet that is kept is changed: the spell is theirs to cast from now on, and the other is not.
    expect(prepared()).toEqual(["Fire Bolt", "Magic Missile", "Mage Armor", "Fireball", "Misty Step"]);
    expect(keptSheet(t.world, sam()).casting!.spellbook).toEqual(BOOK);
    expect(mine(storyId).spells.find((s) => s.name === "Fireball")?.bookOnly).toBeUndefined();
    expect(mine(storyId).spells.some((s) => s.name === "Shield")).toBe(false);
    // Once: the next waits for the next Short Rest.
    expect(left(storyId, "memorize-spell")).toBe(0);
    expect(() => use(storyId, "memorize-spell", { choice: "Fireball", other: "Shield" })).toThrow(/No use of Memorize Spell left/);
    rest(storyId, "short");
    expect(left(storyId, "memorize-spell")).toBe(1);
    // A Long Rest ends it unused: after one the prepared spells are changed whole, on the sheet.
    const long = rest(storyId, "long");
    expect((long.results.find((r) => r.personId === sam())!.back ?? []).join(" ")).not.toContain("Memorize Spell");
    expect(left(storyId, "memorize-spell")).toBe(0);
  });

  it("Memorize Spell is a Wizard's from level 5, and a sheet from before the book was kept has nothing to swap in", async () => {
    const storyId = await ready(4);
    expect(card(storyId, "memorize-spell")).toBeUndefined();
    expect(left(storyId, "memorize-spell")).toBeUndefined();
    setSheet(t.world, sam(), samSheet(5, "class:wizard", {}));
    rest(storyId, "short");
    // With no spellbook on the sheet the book is the spells they prepared, as it is in the steps.
    expect(card(storyId, "memorize-spell")).toMatchObject({ why: "Every spell of their spellbook that they have spell slots for is prepared already." });
    setSheet(t.world, sam(), samSheet(5, "class:wizard", { spellbook: ["Magic Missile", "Mage Armor", "Shield", "Misty Step"] }));
    expect(card(storyId, "memorize-spell")).toMatchObject({ why: "Every spell of their spellbook that they have spell slots for is prepared already." });
  });
});
