// The rule book: that all of it is there, that it reads right, and that it can be looked up.
//
// That no letter of the PDF was lost is checked where the PDF is, by
// tools/srd/check.py and tools/srd/index_check.py. These tests keep the files
// in the repository whole and the lookup honest.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type {
  ClassEntry,
  CreatureEntry,
  MagicItemEntry,
  RuleBlock,
  RuleEntry,
  RuleEntryView,
  RuleHit,
  RuleSectionView,
  RuleTermEntry,
  RulebookInfo,
  SpellEntry,
  WeaponEntry,
} from "../../src/shared/rulebook.ts";
import type { SpellListed } from "../../src/shared/rulebook-spell-list.ts";
import { createApp } from "../../src/server/app.ts";
import { Rulebook, bare, blocksToText, fold } from "../../src/server/rulebook/library.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const book = Rulebook.load();

function entry<T extends RuleEntry>(id: string): T {
  const found = book.entries.find((e) => e.id === id);
  if (!found) throw new Error(`no entry ${id}`);
  return found as T;
}

function everyBlock(blocks: RuleBlock[], see: (b: RuleBlock) => void): void {
  for (const b of blocks) {
    see(b);
    if (b.type === "sidebar") everyBlock(b.blocks, see);
  }
}

describe("the files", () => {
  it("hold the whole book, chapter by chapter", () => {
    expect(book.info().chapters.map((c) => c.title)).toEqual([
      "Legal Information",
      "Playing the Game",
      "Character Creation",
      "Classes",
      "Character Origins",
      "Feats",
      "Equipment",
      "Spells",
      "Rules Glossary",
      "Gameplay Toolbox",
      "Magic Items",
      "Monsters",
      "Monsters A–Z",
      "Animals",
    ]);
    expect(book.sections).toHaveLength(1846);
    // The last chapter is the animals, one stat block after another under a single heading, to the last page.
    expect(book.sections.at(-1)).toMatchObject({ title: "Animals", page: 344 });
    expect(Math.max(...book.entries.map((e) => e.page))).toBe(364);
  });

  it("say how much they hold, and hold that much", () => {
    const counts = book.info().counts;
    expect(counts.sections).toBe(book.sections.length);
    const kinds: Record<string, string> = {
      spells: "spell",
      creatures: "creature",
      "magic-items": "magic-item",
      feats: "feat",
      species: "species",
      backgrounds: "background",
      classes: "class",
      rules: "rule",
      weapons: "weapon",
      armor: "armor",
    };
    for (const [name, kind] of Object.entries(kinds)) {
      expect(counts[name], name).toBe(book.entries.filter((e) => e.kind === kind).length);
    }
    expect(counts).toMatchObject({ spells: 339, creatures: 336, "magic-items": 258, feats: 17, species: 9, backgrounds: 4, classes: 12, rules: 155, weapons: 38, armor: 13 });
  });

  it("give every section and every record a name of its own and a place that exists", () => {
    const ids = new Set(book.sections.map((s) => s.id));
    expect(ids.size).toBe(book.sections.length);
    for (const s of book.sections) {
      if (s.parent !== null) expect(ids.has(s.parent), s.id).toBe(true);
      expect(s.level === 1, s.id).toBe(s.parent === null);
    }
    expect(new Set(book.entries.map((e) => e.id)).size).toBe(book.entries.length);
    for (const e of book.entries) expect(ids.has(e.section), e.id).toBe(true);
    for (const c of book.entries.filter((e): e is ClassEntry => e.kind === "class")) {
      for (const f of [...c.features, ...c.subclasses.flatMap((s) => s.features)]) expect(ids.has(f.section), f.name).toBe(true);
    }
  });

  it("keep pages in order and leave no printing marks in the text", () => {
    let page = 0;
    for (const s of book.sections) {
      expect(s.page, s.id).toBeGreaterThanOrEqual(page);
      page = s.page;
    }
    const marks = /[\u00ad\u200b\t\u0007]/;
    for (const s of book.sections) {
      expect(marks.test(s.title), s.id).toBe(false);
      everyBlock(s.blocks, (b) => {
        expect(marks.test(blocksToText([b])), `${s.id} page ${b.page}`).toBe(false);
        if (b.type === "table") {
          for (const row of b.rows) expect(row.length, `${s.id}: ${b.title}`).toBe(b.columns.length || row.length);
          expect(new Set(b.rows.map((r) => r.length)).size, `${s.id}: ${b.title}`).toBe(1);
        }
      });
    }
  });

  it("carry the credit line word for word", () => {
    const info = book.info();
    expect(info.attribution).toBe(
      "This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.",
    );
    expect(info.licence).toBe("CC-BY-4.0");
    // The book's own first page says the same, so the two cannot drift apart unnoticed.
    const legal = book.section("legal-information");
    expect(legal && blocksToText(legal.section.blocks)).toContain(info.attribution);
  });
});

describe("what was read out of the text", () => {
  it("reads a spell", () => {
    expect(entry<SpellEntry>("spell:fireball")).toMatchObject({
      name: "Fireball",
      level: 3,
      school: "Evocation",
      classes: ["Sorcerer", "Wizard"],
      castingTime: "Action",
      ritual: false,
      range: "150 feet",
      components: { verbal: true, somatic: true, material: true, materials: "a ball of bat guano and sulfur" },
      duration: "Instantaneous",
      concentration: false,
      scaling: "Using a Higher-Level Spell Slot. The damage increases by 1d6 for each spell slot level above 3.",
      page: 131,
    });
    expect(entry<SpellEntry>("spell:fire-bolt").level).toBe(0);
    expect(entry<SpellEntry>("spell:detect-magic")).toMatchObject({ ritual: true, concentration: true });
    expect(entry<SpellEntry>("spell:wish").components).toMatchObject({ verbal: true, somatic: false, material: false });
    // The one spell the book sets in another typeface still has its four lines.
    expect(entry<SpellEntry>("spell:chill-touch")).toMatchObject({ level: 0, school: "Necromancy", range: "Touch" });
  });

  it("has every spell at a level from 0 to 9 with a class that can cast it", () => {
    const spells = book.ofKind("spell") as SpellEntry[];
    const classes = new Set(book.ofKind("class").map((c) => c.name));
    for (const s of spells) {
      expect(s.level >= 0 && s.level <= 9, s.name).toBe(true);
      expect(s.classes.length, s.name).toBeGreaterThan(0);
      for (const c of s.classes) expect(classes.has(c), `${s.name}: ${c}`).toBe(true);
    }
    expect(spells.filter((s) => s.level === 0)).toHaveLength(27);
    expect(spells.filter((s) => s.level === 9)).toHaveLength(16);
  });

  it("reads a creature", () => {
    expect(entry<CreatureEntry>("creature:aboleth")).toMatchObject({
      bestiary: true,
      sizes: ["Large"],
      type: "Aberration",
      alignment: "Lawful Evil",
      armorClass: 17,
      hitPoints: { average: 150, dice: "20d10 + 40" },
      initiative: { bonus: 7, score: 17 },
      challenge: { rating: "10", value: 10, xp: 5900, xpInLair: 7200, proficiencyBonus: 4 },
      abilities: { str: { score: 21, mod: 5, save: 5 }, dex: { score: 9, mod: -1, save: 3 } },
      parts: ["Traits", "Actions", "Legendary Actions"],
    });
    expect(entry<CreatureEntry>("creature:bandit")).toMatchObject({ sizes: ["Medium", "Small"], challenge: { rating: "1/8", value: 0.125, xp: 25 } });
    expect(entry<CreatureEntry>("creature:tarrasque").challenge).toMatchObject({ value: 30, xp: 155000, proficiencyBonus: 9 });
    expect(entry<CreatureEntry>("creature:adult-red-dragon")).toMatchObject({ group: "Red Dragons", type: "Dragon (Chromatic)", sizes: ["Huge"] });
  });

  it("has six ability scores and the numbers to fight with for every creature", () => {
    const creatures = book.ofKind("creature") as CreatureEntry[];
    for (const c of creatures) {
      expect(Object.keys(c.abilities).sort(), c.name).toEqual(["cha", "con", "dex", "int", "str", "wis"]);
      for (const a of Object.values(c.abilities)) {
        // The modifier is worked out from the score the same way for everything in the game.
        expect(a.mod, c.name).toBe(Math.floor((a.score - 10) / 2));
      }
      expect(c.sizes.length, c.name).toBeGreaterThan(0);
      expect(c.fields.AC && c.fields.HP && c.fields.Speed && c.fields.CR, c.name).toBeTruthy();
      if (c.bestiary) {
        expect(typeof c.armorClass, c.name).toBe("number");
        expect(typeof c.hitPoints?.average, c.name).toBe("number");
        expect(typeof c.challenge.value, c.name).toBe("number");
        expect(typeof c.challenge.xp, c.name).toBe("number");
      }
    }
    expect(creatures.filter((c) => c.bestiary)).toHaveLength(330);
  });

  it("gives each creature its own stat block, also where several share a heading", () => {
    const young = book.entry("creature:young-red-dragon");
    const adult = book.entry("creature:adult-red-dragon");
    expect(young?.at.section.id).toBe(adult?.at.section.id);
    expect(young?.statBlock?.name).toBe("Young Red Dragon");
    expect(adult?.statBlock?.name).toBe("Adult Red Dragon");
    for (const c of book.ofKind("creature")) expect(book.entry(c.id)?.statBlock?.name, c.id).toBe(c.name);
  });

  it("reads magic items", () => {
    expect(entry<MagicItemEntry>("item:bag-of-holding")).toMatchObject({ category: "Wondrous Item", rarity: "Uncommon", attunement: false });
    expect(entry<MagicItemEntry>("item:flame-tongue")).toMatchObject({ category: "Weapon", categoryDetail: "Any Melee Weapon", rarity: "Rare", attunement: true });
    expect(entry<MagicItemEntry>("item:staff-of-healing").attunementBy).toBe("by a Bard, Cleric, or Druid");
  });

  it("reads the classes, one subclass each, and their features by level", () => {
    const classes = book.ofKind("class") as ClassEntry[];
    expect(classes.map((c) => [c.name, c.subclasses.map((s) => s.name)])).toEqual([
      ["Barbarian", ["Path of the Berserker"]],
      ["Bard", ["College of Lore"]],
      ["Cleric", ["Life Domain"]],
      ["Druid", ["Circle of the Land"]],
      ["Fighter", ["Champion"]],
      ["Monk", ["Warrior of the Open Hand"]],
      ["Paladin", ["Oath of Devotion"]],
      ["Ranger", ["Hunter"]],
      ["Rogue", ["Thief"]],
      ["Sorcerer", ["Draconic Sorcery"]],
      ["Warlock", ["Fiend Patron"]],
      ["Wizard", ["Evoker"]],
    ]);
    const barbarian = entry<ClassEntry>("class:barbarian");
    expect(barbarian.coreTraits["Hit Point Die"]).toBe("D12 per Barbarian level");
    expect(barbarian.features.filter((f) => f.level === 1).map((f) => f.name)).toEqual(["Rage", "Unarmored Defense", "Weapon Mastery"]);
    for (const c of classes) {
      expect(c.features[0]?.level, c.name).toBe(1);
      expect(c.features.some((f) => f.level === 19 && f.name === "Epic Boon"), c.name).toBe(true);
      expect(Math.max(...[...c.features, ...c.subclasses[0]!.features].map((f) => f.level)), c.name).toBe(20);
      expect(c.subclasses[0]?.features[0]?.level, c.name).toBe(3);
    }
  });

  it("reads the rest: feats, species, backgrounds, the glossary, weapons and armor", () => {
    expect(book.ofKind("species").map((s) => s.name)).toEqual(["Dragonborn", "Dwarf", "Elf", "Gnome", "Goliath", "Halfling", "Human", "Orc", "Tiefling"]);
    expect(book.ofKind("background").map((b) => b.name)).toEqual(["Acolyte", "Criminal", "Sage", "Soldier"]);
    expect(entry("feat:grappler")).toMatchObject({ category: "General", prerequisite: "Level 4+, Strength or Dexterity 13+", repeatable: false });
    const rules = book.ofKind("rule") as RuleTermEntry[];
    expect(rules.filter((r) => r.tag === "Condition").map((r) => r.name)).toEqual([
      "Blinded",
      "Charmed",
      "Deafened",
      "Exhaustion",
      "Frightened",
      "Grappled",
      "Incapacitated",
      "Invisible",
      "Paralyzed",
      "Petrified",
      "Poisoned",
      "Prone",
      "Restrained",
      "Stunned",
      "Unconscious",
    ]);
    expect(rules.filter((r) => r.tag === "Action")).toHaveLength(12);
    expect(entry<WeaponEntry>("weapon:longsword")).toMatchObject({ category: "Martial Melee Weapons", damage: "1d8 Slashing", properties: ["Versatile (1d10)"], mastery: "Sap", cost: "15 GP" });
    expect(entry("armor:plate-armor")).toMatchObject({ armorClass: "18", strength: "Str 15", stealthDisadvantage: true });
  });
});

describe("the text itself", () => {
  it("keeps a table as a table", () => {
    const view = book.section("playing-the-game/the-six-abilities");
    const table = view?.section.blocks.find((b) => b.type === "table");
    expect(table).toMatchObject({ title: "Ability Descriptions", columns: ["Ability", "Score Measures …"] });
    expect(table?.type === "table" && table.rows[0]).toEqual(["Strength", "Physical might"]);
  });

  it("keeps a table that runs over two columns or two pages as one table", () => {
    const trinkets = book.sections.flatMap((s) => s.blocks).find((b) => b.type === "table" && b.title === "Trinkets");
    expect(trinkets?.type === "table" && trinkets.rows).toHaveLength(100);
  });

  it("joins the words the page broke in two", () => {
    const all = book.sections.map((s) => blocksToText(s.blocks)).join("\n");
    // "long- or short-range" is how the book writes it; a broken word would have no "or", "and" or "to" after it.
    const broken = (all.match(/[a-z]+- [a-z]+/g) ?? []).filter((m) => !/- (or|and|to)$/.test(m));
    expect(broken).toEqual([]);
    expect(all).toContain("a nine-course banquet");
    expect(all).toContain("real-world folklore");
    expect(all).not.toContain("foul-smell-ing");
  });

  it("hands a section out with the way to it and what is under it", () => {
    const view = book.section("classes/barbarian");
    expect(view?.path.map((p) => p.title)).toEqual(["Classes", "Barbarian"]);
    expect(view?.below.some((s) => s.title === "Level 1: Rage")).toBe(true);
    expect(view?.below.some((s) => s.title === "Level 3: Frenzy")).toBe(true);
    expect(view && book.textOf(view)).toContain("You can imbue yourself with a primal power called Rage");
    expect(book.section("classes/nobody")).toBeNull();
  });

  it("takes the marks off for plain reading", () => {
    expect(bare("***Rage Damage.*** When you make an attack")).toBe("Rage Damage. When you make an attack");
    expect(bare("a 2 \\* 3 grid")).toBe("a 2 * 3 grid");
    expect(fold("Potion of Healing (Greater)")).toBe("potion of healing greater");
    expect(fold("Monsters A–Z, the Druid’s")).toBe("monsters a z the druids");
  });
});

describe("looking things up", () => {
  const first = (q: string, kind?: RuleHit["kind"]): RuleHit | undefined => book.search(q, { kind })[0];

  it("finds a thing by its name first", () => {
    expect(first("fireball")).toMatchObject({ id: "spell:fireball", kind: "spell", page: 131 });
    expect(first("Aboleth")?.id).toBe("creature:aboleth");
    expect(first("bag of holding")?.id).toBe("item:bag-of-holding");
    expect(first("grappled")?.id).toBe("rule:grappled");
    expect(first("  LONGSWORD ")?.id).toBe("weapon:longsword");
    expect(first("druid", "class")?.id).toBe("class:druid");
    expect(first("druid", "creature")?.id).toBe("creature:druid");
  });

  it("puts the exact name before names that only hold the word", () => {
    const hits = book.search("fireball");
    expect(hits.map((h) => h.name).slice(0, 4)).toEqual(["Fireball", "Delayed Blast Fireball", "Necklace of Fireballs", "Wand of Fireballs"]);
  });

  it("finds a thing by the words of its text, and shows them", () => {
    const hit = first("blossoms with a low roar");
    expect(hit?.id).toBe("spell:fireball");
    expect(hit?.snippet).toContain("blossoms with a low roar");
    expect(first("opportunity attacks", "section")?.kind).toBe("section");
  });

  it("finds a part of the book that is no record of its own", () => {
    expect(first("rhythm of play")).toMatchObject({ kind: "section", chapter: "Playing the Game", page: 5 });
    expect(first("travel pace")).toMatchObject({ kind: "section", name: "Travel Pace" });
  });

  it("keeps to the kind and the number asked for", () => {
    const spells = book.search("fire", { kind: "spell", limit: 5 });
    expect(spells).toHaveLength(5);
    expect(spells.every((h) => h.kind === "spell")).toBe(true);
    expect(book.search("fire", { limit: 500 }).length).toBeLessThanOrEqual(100);
    expect(book.search("")).toEqual([]);
    expect(book.search("  ?!  ")).toEqual([]);
    expect(book.search("zzzz no such thing")).toEqual([]);
  });

  it("names a thing once, however many ways it was found", () => {
    for (const q of ["exhaustion", "fireball", "dragon", "prone", "rage", "potion of healing", "shield"]) {
      const ids = book.search(q, { limit: 100 }).map((h) => `${h.kind} ${h.id}`);
      expect(new Set(ids).size, q).toBe(ids.length);
    }
    // The glossary term and the section it is printed in are one thing, not two.
    const found = book.search("exhaustion");
    expect(found[0]?.id).toBe("rule:exhaustion");
    expect(found.some((h) => h.id === "rules-glossary/rules-definitions/exhaustion-condition")).toBe(false);
  });

  it("answers the same way every time", () => {
    expect(book.search("dragon", { limit: 30 })).toEqual(book.search("dragon", { limit: 30 }));
  });
});

describe("the rule book's addresses", () => {
  let t: TestApp;
  let api: Hono;

  beforeEach(() => {
    t = makeTestApp();
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  });
  afterEach(() => t.cleanup());

  async function get<T>(path: string): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, { headers: { host: "localhost:42070" } });
    return { status: res.status, json: (await res.json()) as T };
  }

  it("say what the book is and give the credit", async () => {
    const { status, json } = await get<RulebookInfo>("/api/rulebook");
    expect(status).toBe(200);
    expect(json.short).toBe("SRD 5.2.1");
    expect(json.attribution).toContain("Wizards of the Coast LLC");
    expect(json.chapters).toHaveLength(14);
    expect(json.chapters[3]?.children.map((c) => c.title)).toContain("Wizard");
  });

  it("look things up", async () => {
    const found = await get<RuleHit[]>("/api/rulebook/search?q=magic%20missile");
    expect(found.json[0]?.id).toBe("spell:magic-missile");
    const narrowed = await get<RuleHit[]>("/api/rulebook/search?q=potion&kind=magic-item&limit=3");
    expect(narrowed.json).toHaveLength(3);
    expect(narrowed.json.every((h) => h.kind === "magic-item")).toBe(true);
    expect((await get<RuleHit[]>("/api/rulebook/search")).json).toEqual([]);
  });

  it("hand out one record with its text, and every record of a kind", async () => {
    const spell = await get<RuleEntryView>("/api/rulebook/entry?id=spell:fireball");
    expect(spell.json.entry.name).toBe("Fireball");
    expect(spell.json.at.path.map((p) => p.title)).toEqual(["Spells", "Spell Descriptions", "Fireball"]);
    const creature = await get<RuleEntryView>("/api/rulebook/entry?id=creature:aboleth");
    expect(creature.json.statBlock?.fields[0]).toEqual({ label: "AC", value: "17" });
    expect((await get<RuleEntry[]>("/api/rulebook/entries?kind=background")).json).toHaveLength(4);
    // The list spells are chosen from: every spell, with the start of what the book says it does.
    const spells = await get<SpellListed[]>("/api/rulebook/spells");
    expect(spells.json).toHaveLength(339);
    expect(spells.json.every((s) => s.kind === "spell" && s.about !== "")).toBe(true);
    expect(spells.json.find((s) => s.name === "Fire Bolt")?.about).toMatch(/^You hurl a mote of fire at a creature or an object within range\./);
    const section = await get<RuleSectionView>("/api/rulebook/section?id=rules-glossary/rules-definitions/prone-condition");
    expect(section.json.section.title).toBe("Prone [Condition]");
  });

  it("say so plainly when there is nothing by that name", async () => {
    expect(await get("/api/rulebook/entry?id=spell:nope")).toEqual({ status: 404, json: { error: "The rule book has nothing by that name." } });
    expect((await get("/api/rulebook/section?id=nowhere")).status).toBe(404);
    expect((await get("/api/rulebook/entries")).status).toBe(400);
    const bad = await get<{ error: string }>("/api/rulebook/search?q=x&kind=dragons");
    expect(bad.status).toBe(400);
    expect(bad.json.error).toContain("not a kind of thing");
    expect((await get("/api/rulebook/search?q=x&limit=lots")).status).toBe(400);
  });

  it("only answer the addresses the app is allowed on", async () => {
    const res = await api.request("http://localhost/api/rulebook", { headers: { host: "evil.example" } });
    expect(res.status).toBe(403);
  });
});
