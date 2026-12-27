// The list a sheet's spells are chosen from: every spell by spell level, each
// with the start of what the book says it does, and which of them someone can
// be given. What the code says is held against the rule book's own data.

import { describe, expect, it } from "vitest";
import type { RuleBlock, SpellEntry } from "../../src/shared/rulebook.ts";
import { perName, reachWords, spellClasses, spellGroups, spellLevelName, spellReach, tooHigh } from "../../src/shared/rulebook-spell-list.ts";
import { CASTER_CLASSES, FULL_CASTER_SLOTS, SLOT_LEVELS, slotsFor, type Casting } from "../../src/shared/rulebook-spells.ts";
import { bare, blocksToText, spellAbout, spellsListed, srd } from "../../src/server/rulebook/library.ts";

const book = srd();
const listed = spellsListed(book);
const named = (name: string) => listed.find((s) => s.name === name)!;
const blocksOf = (s: SpellEntry): RuleBlock[] => book.section(s.section)!.section.blocks;
const nobody = (level = 1): Pick<Casting, "level" | "slots" | "pact"> => ({ level, slots: Array.from({ length: SLOT_LEVELS }, () => 0), pact: null });

describe("what each spell does, for the list", () => {
  it("says the first paragraph of the book's description for every one of the 339", () => {
    expect(listed).toHaveLength(339);
    for (const s of listed) {
      const blocks = blocksOf(s);
      // A spell's section opens with its kind in italics and its four lines of casting; the description follows.
      expect(blocks.slice(0, 2).map((b) => b.type), s.name).toEqual(["p", "props"]);
      const first = blocks[2]!;
      expect(first.type, s.name).toBe("p");
      expect(s.about.split("\n")[0], s.name).toBe(bare((first as { text: string }).text));
      expect(s.about.trim(), s.name).not.toBe("");
    }
    expect(named("Fireball").about).toBe(
      "A bright streak flashes from you to a point you choose within range and then blossoms with a low roar into a fiery explosion. Each creature in a 20-foot-radius Sphere centered on that point makes a Dexterity saving throw, taking 8d6 Fire damage on a failed save or half as much damage on a successful one.",
    );
  });

  it("says nothing the book does not: every line is in the spell's own text, and no mark of the page is left in it", () => {
    for (const s of listed) {
      const text = blocksToText(blocksOf(s));
      for (const line of s.about.split("\n")) expect(text, s.name).toContain(line);
      expect(s.about, s.name).not.toMatch(/\*|Using a Higher-Level Spell Slot|Cantrip Upgrade/);
    }
  });

  it("goes on to the choices where the first paragraph only leads into them", () => {
    const leading = listed.filter((s) => bare((blocksOf(s)[2] as { text: string }).text).endsWith(":"));
    expect(leading.map((s) => s.name)).toEqual(expect.arrayContaining(["Command", "Create or Destroy Water", "Greater Restoration"]));
    for (const s of leading) expect(s.about.split("\n").length, s.name).toBeGreaterThan(1);
    expect(named("Create or Destroy Water").about.split("\n")).toEqual([
      "You do one of the following:",
      expect.stringMatching(/^Create Water\. /),
      expect.stringMatching(/^Destroy Water\. /),
    ]);
    expect(named("Greater Restoration").about).toContain("\n- 1 Exhaustion level\n");
    expect(named("Command").about).toMatch(/\nApproach\. .*\nHalt\. /s);
    // A spell whose first paragraph says it all gets that paragraph and no more.
    expect(named("Magic Missile").about.split("\n")).toHaveLength(1);
    expect(spellAbout([])).toBe("");
  });
});

describe("the list, by spell level", () => {
  it("sets the spells out by level, cantrips first, and by name within a level", () => {
    const groups = spellGroups(listed);
    expect(groups.map((g) => g.level)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(groups.map((g) => g.spells.length)).toEqual([27, 57, 57, 42, 34, 38, 31, 20, 17, 16]);
    for (const g of groups) {
      expect(g.spells.every((s) => s.level === g.level)).toBe(true);
      expect(g.spells.map((s) => s.name)).toEqual([...g.spells.map((s) => s.name)].sort((a, b) => a.localeCompare(b)));
    }
    expect(groups[0]!.spells[0]!.name).toBe("Acid Splash");
    expect(groups[9]!.spells.at(-1)!.name).toBe("Wish");
    expect(spellLevelName(0)).toBe("Cantrips");
    expect(spellLevelName(3)).toBe("Level 3");
  });

  it("finds by part of a name however it is typed, and narrows to a level or a class's own list", () => {
    // Level 3 before level 7: what is found stays in the order of the list.
    expect(spellGroups(listed, { find: "  FIREB " }).flatMap((g) => g.spells.map((s) => s.name))).toEqual(["Fireball", "Delayed Blast Fireball"]);
    // The book spells it with a curly apostrophe; a keyboard has a straight one.
    expect(spellGroups(listed, { find: "arcanist's" }).flatMap((g) => g.spells.map((s) => s.name))).toEqual(["Arcanist’s Magic Aura"]);
    expect(spellGroups(listed, { find: "no such spell" })).toEqual([]);
    const threes = spellGroups(listed, { level: 3 });
    expect(threes.map((g) => g.level)).toEqual([3]);
    expect(threes[0]!.spells).toHaveLength(42);
    expect(spellClasses(listed)).toEqual(["Bard", "Cleric", "Druid", "Paladin", "Ranger", "Sorcerer", "Warlock", "Wizard"]);
    const paladin = spellGroups(listed, { cls: "Paladin" }).flatMap((g) => g.spells);
    expect(paladin.length).toBeGreaterThan(0);
    expect(paladin.every((s) => s.classes.includes("Paladin"))).toBe(true);
    // A Paladin has no cantrips and nothing above level 5 on the book's list.
    expect(spellGroups(listed, { cls: "Paladin" }).map((g) => g.level)).toEqual([1, 2, 3, 4, 5]);
    expect(spellGroups(listed, { cls: "Paladin", find: "fireball" })).toEqual([]);
  });
});

describe("which spells someone can be given", () => {
  it("with a spell slot, reaches as high as their highest slot: every class of the book at every level", () => {
    for (const id of Object.keys(CASTER_CLASSES)) {
      for (let level = 1; level <= 20; level++) {
        const c = slotsFor(id, level)!;
        const highest = Math.max(0, ...c.slots.map((n, i) => (n > 0 ? i + 1 : 0)), c.pact && c.pact.count > 0 ? c.pact.level : 0);
        expect(spellReach(c, 0), `${id} ${level}`).toBe(highest);
        // Nothing above it can be chosen, and everything up to it can.
        for (let spell = 1; spell <= SLOT_LEVELS; spell++) expect(tooHigh(spell, c, 0) === "", `${id} ${level} spell ${spell}`).toBe(spell <= highest);
      }
    }
    // A level 1 Wizard: level 1 spells, and no Fireball.
    const wizard = slotsFor("wizard", 1)!;
    expect(spellReach(wizard, 0)).toBe(1);
    expect(tooHigh(3, wizard, 0)).toBe("Too high for them: it takes a level 3 spell slot or a higher one, and they have none.");
    expect(tooHigh(9, wizard, 0)).toBe("Too high for them: it takes a level 9 spell slot, and they have none.");
    // Someone with no slots at all: cantrips are all that is left, and the list says what to do.
    expect(spellReach(nobody(), 0)).toBe(0);
    expect(reachWords(nobody(), 0)).toBe("They have no spell slots, so only cantrips can be chosen. Give them spell slots on the sheet, and the spells of those levels can be chosen here.");
    expect(reachWords(wizard, 0)).toContain("Their highest spell slot is level 1, so spells up to level 1 can be chosen.");
    expect(reachWords(slotsFor("wizard", 17)!, 0)).toBe("They have a level 9 spell slot, so a spell of any level can be chosen.");
    // Pact Magic counts: a level 5 Warlock's two slots are level 3.
    expect(spellReach({ level: 5, slots: nobody().slots, pact: { count: 2, level: 3 } }, 0)).toBe(3);
  });

  it("a cantrip needs no slot, so it is never too high", () => {
    expect(tooHigh(0, nobody(), 0)).toBe("");
    expect(tooHigh(0, nobody(), -1)).toBe("");
  });

  it("at will or by the day, reaches as high as a caster of their level casts by the book's own table", () => {
    for (let level = 1; level <= 20; level++) {
      const row = FULL_CASTER_SLOTS[level - 1]!;
      const highest = Math.max(...row.map((n, i) => (n > 0 ? i + 1 : 0)));
      for (const per of [-1, 1, 3]) expect(spellReach(nobody(level), per), `level ${level}`).toBe(highest);
    }
    // No level 9 spell at level 1, however often it is cast.
    for (const per of [0, -1, 1, 2, 3]) expect(tooHigh(9, nobody(1), per)).not.toBe("");
    expect(tooHigh(9, nobody(1), 1)).toBe("Too high for a level 1 caster.");
    expect(tooHigh(9, nobody(17), 1)).toBe("");
    expect(reachWords(nobody(5), 2)).toContain("2 a day, a spell spends no slot. A level 5 caster can be given spells up to level 3 this way");
    expect(reachWords(nobody(20), -1)).toBe("At will, a spell spends no slot. A level 20 caster can be given a spell of any level this way.");
    expect([perName(0), perName(-1), perName(2)]).toEqual(["With a spell slot", "At will", "2 a day"]);
  });
});
