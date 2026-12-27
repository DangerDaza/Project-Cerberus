// Levels 6 to 20: the choices a class gives at those levels (Blessed
// Strikes, Elemental Fury, Defensive Tactics, Elemental Affinity, Magical
// Discoveries, Mystic Arcanum, Spell Mastery, Signature Spells), what they
// give, the spells those levels always prepare, and whole characters of
// level 20 made with every choice. Each table is held against the rule book.

import { describe, expect, it } from "vitest";
import type { ArmorEntry, ClassEntry, RuleBlock, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { CLASS_KEYS, classKeyOf, featuresAt, type ClassState } from "../../src/shared/rulebook-classes.ts";
import { makeCharacter, makerPlan, proficientWith, startChoices, type MakerBook, type MakerChoices } from "../../src/shared/rulebook-maker.ts";
import { AFFINITIES, ARCANA, LANDS, SECRET_LISTS, WARDS, alwaysPrepared, classPicks, giftsOf, pickState, type PickId, type PickInput, type Picks } from "../../src/shared/rulebook-picks.ts";
import { slotsFor } from "../../src/shared/rulebook-spells.ts";
import { strikeTicks } from "../../src/shared/rulebook-strikes.ts";
import { srd } from "../../src/server/rulebook/library.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plain = (text: string): string => text.replace(/\u2019/g, "'").replace(/\u2013/g, "-");
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string => plain(JSON.stringify(blocksOf(id))).replace(/\*/g, "");
type RuleTable = Extract<RuleBlock, { type: "table" }>;
const tablesIn = (id: string): RuleTable[] => blocksOf(id).filter((b): b is RuleTable => b.type === "table");

const classes = book.ofKind("class") as ClassEntry[];
const tables: MakerBook = {
  armor: book.ofKind("armor") as ArmorEntry[],
  weapons: book.ofKind("weapon") as WeaponEntry[],
  spells: book.ofKind("spell") as SpellEntry[],
};
const cls = (name: string): ClassEntry => classes.find((c) => c.name === name) ?? fail(`no class ${name}`);
const species = (name: string): SpeciesEntry => (book.ofKind("species") as SpeciesEntry[]).find((s) => s.name === name) ?? fail(`no species ${name}`);
const spellOf = (name: string): SpellEntry => tables.spells.find((s) => s.name === name) ?? fail(`no spell ${name}`);
const byId = (id: string): SpellEntry => tables.spells.find((s) => s.id === id) ?? fail(`no spell ${id}`);
const title = (c: string): string => c[0]!.toUpperCase() + c.slice(1);

const input = (c: string, level: number, more: Partial<PickInput> = {}): PickInput => ({ cls: c, level, sub: false, picks: {}, proficient: (w) => proficientWith(cls(title(c)), w), skills: [], ...more });
const asks = (c: string, level: number, more: Partial<PickInput> = {}) => classPicks(input(c, level, more), tables);
const ask = (c: string, level: number, id: string, more: Partial<PickInput> = {}) => asks(c, level, more).find((p) => p.id === id);
const idsOf = (c: string, level: number, more: Partial<PickInput> = {}): string[] => asks(c, level, more).map((p) => p.id);

describe("the choices of levels 6 to 20, held against the rule book", () => {
  it("asks each from the level the book gives it", () => {
    const from: [string, number, boolean, string][] = [
      ["cleric", 7, false, "blessed-strikes"],
      ["druid", 7, false, "elemental-fury"],
      ["ranger", 7, true, "tactics"],
      ["sorcerer", 6, true, "affinity"],
      ["bard", 6, true, "discoveries"],
      ["warlock", 11, false, "arcanum-6"],
      ["warlock", 13, false, "arcanum-7"],
      ["warlock", 15, false, "arcanum-8"],
      ["warlock", 17, false, "arcanum-9"],
      ["wizard", 18, false, "mastery-1"],
      ["wizard", 18, false, "mastery-2"],
      ["wizard", 20, false, "signature"],
    ];
    for (const [c, level, sub, id] of from) {
      expect(idsOf(c, level, { sub }), `${c} ${level}`).toContain(id);
      expect(idsOf(c, level - 1, { sub }), `${c} ${level - 1}`).not.toContain(id);
      if (sub) expect(idsOf(c, level), `${c} ${level} with no subclass`).not.toContain(id);
      // The feature each belongs to is one the class's table has by that level.
      const feature = ask(c, level, id, { sub })!.feature;
      expect(featuresAt(c, level, sub).some((f) => f.name === feature), `${c} ${level}: ${feature}`).toBe(true);
    }
  });

  it("offers the two options of Blessed Strikes, Elemental Fury and Defensive Tactics as the book names them", () => {
    const named = (section: string, options: string[]): void => {
      const text = words(section);
      for (const name of options) expect(text, `${section}: ${name}`).toContain(`${name}.`);
    };
    expect(ask("cleric", 7, "blessed-strikes")).toMatchObject({ count: 1, options: [{ id: "divine-strike", name: "Divine Strike" }, { id: "potent-spellcasting", name: "Potent Spellcasting" }] });
    named("classes/cleric/cleric-class-features/level-7-blessed-strikes", ["Divine Strike", "Potent Spellcasting"]);
    expect(ask("druid", 7, "elemental-fury")).toMatchObject({ count: 1, options: [{ id: "potent-spellcasting", name: "Potent Spellcasting" }, { id: "primal-strike", name: "Primal Strike" }] });
    named("classes/druid/druid-class-features/level-7-elemental-fury", ["Potent Spellcasting", "Primal Strike"]);
    expect(ask("ranger", 7, "tactics", { sub: true })).toMatchObject({ count: 1, options: [{ id: "escape-the-horde", name: "Escape the Horde" }, { id: "multiattack-defense", name: "Multiattack Defense" }] });
    named("classes/ranger/ranger-subclass-hunter/level-7-defensive-tactics", ["Escape the Horde", "Multiattack Defense"]);
    // The one chosen is what the Attack panel then offers.
    const state = (c: string, picks: Picks): ClassState => ({ cls: c, level: 7, sub: false, scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 3, picks });
    expect(strikeTicks(state("cleric", { "blessed-strikes": ["divine-strike"] }), [], "melee").map((t) => t.id)).toEqual(["divine-strike"]);
    expect(strikeTicks(state("druid", { "elemental-fury": ["primal-strike"] }), [], "melee").map((t) => t.id)).toEqual(["primal-strike"]);
  });

  it("offers a Draconic Sorcerer the five damage types, and a Land Druid's ward follows their land", () => {
    const affinity = words("classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-6-elemental-affinity");
    expect(affinity).toContain("Choose one of those types: Acid, Cold, Fire, Lightning, or Poison.");
    expect(affinity).toContain("You have Resistance to that damage type");
    expect([...AFFINITIES]).toEqual(["Acid", "Cold", "Fire", "Lightning", "Poison"]);
    expect(ask("sorcerer", 6, "affinity", { sub: true })).toMatchObject({ count: 1, options: AFFINITIES.map((kind) => ({ id: kind.toLowerCase(), name: kind })) });
    const ward = tablesIn("classes/druid/druid-subclass-circle-of-the-land/level-10-natures-ward")[0] ?? fail("no Nature's Ward table");
    expect(Object.fromEntries(ward.rows.map((r) => [r[0]!.toLowerCase(), r[1]]))).toEqual({ ...WARDS });
    expect(Object.keys(WARDS).sort()).toEqual(LANDS.map((l) => l.id).sort());
  });

  it("offers a Lore Bard two spells of three lists, of a level they have spell slots for", () => {
    const text = words("classes/bard/bard-subclass-college-of-lore/level-6-magical-discoveries");
    expect(text).toContain("You learn two spells of your choice. These spells can come from the Cleric, Druid, or Wizard spell list or any combination thereof");
    expect(text).toContain("A spell you choose must be a cantrip or a spell for which you have spell slots, as shown in the Bard Features table.");
    expect([...SECRET_LISTS]).toEqual(["Cleric", "Druid", "Wizard"]);
    for (const level of [6, 7, 9, 13, 17, 20]) {
      const pick = ask("bard", level, "discoveries", { sub: true })!;
      expect(pick.count).toBe(2);
      // The highest level they have a spell slot for, by the table every full caster shares.
      const top = slotsFor("bard", level)!.slots.reduce((most, n, i) => (n > 0 ? i + 1 : most), 0);
      const offered = pick.options.map((o) => byId(o.id));
      expect(Math.max(...offered.map((s) => s.level)), `Bard ${level}`).toBe(top);
      for (const s of offered) expect(SECRET_LISTS.some((c) => s.classes.includes(c)), s.name).toBe(true);
      // Every such spell is there: none is left out.
      expect(offered.length).toBe(tables.spells.filter((s) => s.level <= top && SECRET_LISTS.some((c) => s.classes.includes(c))).length);
    }
    const six = ask("bard", 6, "discoveries", { sub: true })!.options.map((o) => o.name);
    expect(six).toContain("Fireball (level 3)");
    expect(six).toContain("Guidance (cantrip)");
    expect(six).not.toContain("Banishment (level 4)");
    expect(ask("bard", 7, "discoveries", { sub: true })!.options.map((o) => o.name)).toContain("Banishment (level 4)");
  });

  it("offers a Warlock one spell of each Mystic Arcanum level, from their own list", () => {
    const text = words("classes/warlock/warlock-class-features/level-11-mystic-arcanum");
    expect(text).toContain("Choose one level 6 Warlock spell as this arcanum.");
    expect(text).toContain("when you reach Warlock levels 13 (level 7 spell), 15 (level 8 spell), and 17 (level 9 spell)");
    expect(ARCANA.map((a) => [a.from, a.spell])).toEqual([
      [11, 6],
      [13, 7],
      [15, 8],
      [17, 9],
    ]);
    for (const a of ARCANA) {
      const pick = ask("warlock", 20, a.id)!;
      expect(pick.count).toBe(1);
      const want = tables.spells.filter((s) => s.level === a.spell && s.classes.includes("Warlock")).map((s) => s.name).sort();
      expect(pick.options.map((o) => o.name).sort(), a.id).toEqual(want);
      expect(want.length, a.id).toBeGreaterThan(0);
    }
  });

  it("offers a Wizard the spells Spell Mastery and Signature Spells allow", () => {
    expect(words("classes/wizard/wizard-class-features/level-18-spell-mastery")).toContain("Choose a level 1 and a level 2 spell in your spellbook that have a casting time of an action.");
    expect(words("classes/wizard/wizard-class-features/level-20-signature-spells")).toContain("Choose two level 3 spells in your spellbook as your signature spells.");
    for (const [id, level] of [["mastery-1", 1], ["mastery-2", 2]] as const) {
      const pick = ask("wizard", 18, id)!;
      expect(pick.count).toBe(1);
      for (const o of pick.options) {
        const s = byId(o.id);
        expect([s.level, s.classes.includes("Wizard"), /^Action/.test(s.castingTime)], s.name).toEqual([level, true, true]);
      }
    }
    const one = ask("wizard", 18, "mastery-1")!.options.map((o) => o.name);
    expect(one).toContain("Magic Missile");
    // A Reaction, a Bonus Action and an hour are not "an action".
    expect([spellOf("Shield").castingTime, spellOf("Misty Step").castingTime].every((time) => !/^Action/.test(time))).toBe(true);
    expect(one).not.toContain("Shield");
    expect(one).not.toContain("Find Familiar");
    expect(ask("wizard", 18, "mastery-2")!.options.map((o) => o.name)).not.toContain("Misty Step");
    const signature = ask("wizard", 20, "signature")!;
    expect(signature.count).toBe(2);
    expect(signature.options.map((o) => o.name).sort()).toEqual(tables.spells.filter((s) => s.level === 3 && s.classes.includes("Wizard")).map((s) => s.name).sort());
  });

  it("turns the later choices into what they give", () => {
    const of = (c: string, level: number, picks: Picks, sub = false) => giftsOf({ cls: c, level, sub, picks }, tables);
    // Nature's Ward, from Druid level 10, by the land chosen.
    for (const land of LANDS) {
      expect(of("druid", 9, { land: [land.id] }, true).resist).toEqual([]);
      const ward = of("druid", 10, { land: [land.id] }, true);
      expect(ward.resist).toEqual([WARDS[land.id]]);
      expect(ward.resistWhy[0]).toContain(`Resistance to ${WARDS[land.id]} damage: Nature's Ward`);
    }
    expect(of("druid", 10, { land: ["arid"] }).resist).toEqual([]);
    // Elemental Affinity, from Sorcerer level 6 with the subclass.
    expect(of("sorcerer", 6, { affinity: ["cold"] }, true)).toMatchObject({ resist: ["Cold"], resistWhy: ["Resistance to Cold damage: Elemental Affinity. The app also adds their Charisma modifier to one damage roll of a spell that deals Cold damage."] });
    expect(of("sorcerer", 5, { affinity: ["cold"] }, true).resist).toEqual([]);
    expect(of("sorcerer", 6, { affinity: ["cold"] }).resist).toEqual([]);
    expect(of("sorcerer", 6, { affinity: ["thunder"] }, true).resist).toEqual([]);
    // The choices between two say which was taken.
    expect(of("ranger", 7, { tactics: ["escape-the-horde"] }, true).lines.at(-1)).toMatch(/^Defensive Tactics, Escape the Horde: /);
    expect(of("ranger", 6, { tactics: ["escape-the-horde"] }, true).lines.join(" ")).not.toMatch(/Defensive Tactics/);
    expect(of("cleric", 7, { "blessed-strikes": ["potent-spellcasting"] }).lines.at(-1)).toMatch(/^Blessed Strikes, Potent Spellcasting: /);
    expect(of("druid", 7, { "elemental-fury": ["primal-strike"] }).lines.at(-1)).toMatch(/^Elemental Fury, Primal Strike: /);
    expect(of("cleric", 6, { "blessed-strikes": ["potent-spellcasting"] }).lines.join(" ")).not.toMatch(/Blessed Strikes/);
  });
});

describe("the spells levels 6 to 20 always prepare", () => {
  const always = (c: string, level: number, sub = false, picks: Picks = {}) => alwaysPrepared({ cls: c, level, sub, picks }, tables);
  const found = (c: string, level: number, name: string, sub = false, picks: Picks = {}) => always(c, level, sub, picks).find((s) => s.name === name);
  const id = (name: string): string => spellOf(name).id;

  it("are the ones the book's features name", () => {
    expect(words("classes/bard/bard-class-features/level-20-words-of-creation")).toContain("always have the Power Word Heal and Power Word Kill spells prepared");
    expect(always("bard", 19).map((s) => s.name)).toEqual([]);
    expect(always("bard", 20)).toEqual([
      { name: "Power Word Heal", from: "Words of Creation", per: 0, free: 0 },
      { name: "Power Word Kill", from: "Words of Creation", per: 0, free: 0 },
    ]);
    const companion = words("classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-18-dragon-companion");
    expect(companion).toContain("You can also cast it once without a spell slot, and you regain the ability to cast it in this way when you finish a Long Rest.");
    // The spell is theirs from level 9, by the Draconic Spells table; the casting without a slot comes at 18.
    expect(found("sorcerer", 17, "Summon Dragon", true)).toEqual({ name: "Summon Dragon", from: "Draconic Spells", per: 0, free: 0 });
    expect(found("sorcerer", 18, "Summon Dragon", true)).toEqual({ name: "Summon Dragon", from: "Dragon Companion", per: 0, free: 1 });
    expect(found("sorcerer", 18, "Summon Dragon")).toBeUndefined();
    const patron = words("classes/warlock/warlock-class-features/level-9-contact-patron");
    expect(patron).toContain("you always have the Contact Other Plane spell prepared");
    expect(patron).toContain("Once you cast the spell with this feature, you can't do so in this way again until you finish a Long Rest.");
    expect(found("warlock", 8, "Contact Other Plane")).toBeUndefined();
    expect(found("warlock", 9, "Contact Other Plane")).toEqual({ name: "Contact Other Plane", from: "Contact Patron", per: 0, free: 1 });
  });

  it("add the spells chosen in the steps, each cast as its feature says", () => {
    // Magical Discoveries: always prepared, cast with the Bard's own spell slots.
    const discoveries = { discoveries: [id("Fireball"), id("Guidance")] };
    expect(always("bard", 6, true, discoveries)).toEqual([
      { name: "Fireball", from: "Magical Discoveries", per: 0, free: 0 },
      { name: "Guidance", from: "Magical Discoveries", per: 0, free: 0 },
    ]);
    expect(always("bard", 5, true, discoveries)).toEqual([]);
    expect(always("bard", 6, false, discoveries)).toEqual([]);
    // Mystic Arcanum: "You can cast your arcanum spell once without expending a spell slot, and you must finish a Long Rest before you can cast it in this way again."
    const sixth = tables.spells.find((s) => s.level === 6 && s.classes.includes("Warlock"))!;
    const ninth = tables.spells.find((s) => s.level === 9 && s.classes.includes("Warlock"))!;
    const arcana = { "arcanum-6": [sixth.id], "arcanum-9": [ninth.id] };
    expect(found("warlock", 11, sixth.name, false, arcana)).toEqual({ name: sixth.name, from: "Mystic Arcanum", per: 1, free: 0 });
    expect(found("warlock", 10, sixth.name, false, arcana)).toBeUndefined();
    expect(found("warlock", 16, ninth.name, false, arcana)).toBeUndefined();
    expect(found("warlock", 17, ninth.name, false, arcana)).toEqual({ name: ninth.name, from: "Mystic Arcanum", per: 1, free: 0 });
    // Spell Mastery: "you can cast them at their lowest level without expending a spell slot".
    const mastery = { "mastery-1": [id("Magic Missile")], "mastery-2": [id("Scorching Ray")], signature: [id("Fireball"), id("Fly")] };
    expect(always("wizard", 17, false, mastery)).toEqual([]);
    expect(always("wizard", 18, false, mastery)).toEqual([
      { name: "Magic Missile", from: "Spell Mastery", per: -1, free: 0 },
      { name: "Scorching Ray", from: "Spell Mastery", per: -1, free: 0 },
    ]);
    // Signature Spells are prepared; their one casting each without a slot is under Features.
    expect(always("wizard", 20, false, mastery).slice(2)).toEqual([
      { name: "Fireball", from: "Signature Spells", per: 0, free: 0 },
      { name: "Fly", from: "Signature Spells", per: 0, free: 0 },
    ]);
    // An answer that is no spell of the book gives nothing.
    expect(always("wizard", 20, false, { signature: ["spell:nonsense"] })).toEqual([]);
  });
});

describe("whole characters of the later levels", () => {
  /** Every choice of the class answered, with the first options the book allows. */
  const answered = (c: ClassEntry, level: number, choices: MakerChoices): void => {
    for (let round = 0; round < 6; round++) {
      const list = classPicks({ cls: c.id, level, sub: choices.subclass, picks: choices.picks, proficient: (w) => proficientWith(c, w), skills: [] }, tables);
      let changed = false;
      for (const p of list) {
        for (const o of p.options) {
          const have = choices.picks[p.id] ?? [];
          if (have.length >= p.count) break;
          if (have.includes(o.id)) continue;
          const trial = { ...choices.picks, [p.id]: [...have, o.id] };
          if (pickState(list, trial).problems.length > 0) continue;
          choices.picks = trial;
          changed = true;
        }
      }
      if (!changed) break;
    }
  };
  const make = (name: string, level: number, change: (choices: MakerChoices) => void = () => {}, sp: string | null = null) => {
    const c = cls(name);
    const plan = makerPlan(c, level, null, sp ? species(sp) : null, tables);
    const choices = startChoices(plan);
    choices.subclass = true;
    change(choices);
    answered(c, level, choices);
    // A Wizard's Spell Mastery and Signature Spells are chosen from their spellbook: the ones chosen are in it.
    if (choices.spellbook) {
      choices.spellbook = alwaysPrepared({ cls: c.id, level, sub: true, picks: choices.picks }, tables)
        .filter((s) => s.from === "Spell Mastery" || s.from === "Signature Spells")
        .map((s) => s.name);
    }
    return { plan, choices, ...makeCharacter(c, level, null, sp ? species(sp) : null, choices, tables, { full: true }) };
  };
  const spell = (m: { sheet: { casting?: { spells: { name: string; per?: number; free?: number }[] } } }, name: string) => m.sheet.casting?.spells.find((s) => s.name === name);

  it("every class is made at level 20 with every one of its choices answered, and nothing goes against the book", () => {
    for (const c of classes) {
      for (const level of [6, 11, 20]) {
        const m = make(c.name, level);
        expect(m.problems, `${c.name} ${level}`).toEqual([]);
        const list = classPicks({ cls: c.id, level, sub: true, picks: m.choices.picks, proficient: (w) => proficientWith(c, w), skills: [] }, tables);
        expect(pickState(list, m.choices.picks), `${c.name} ${level}`).toEqual({ open: [], problems: [] });
        // Nothing of the class's own choices is left open on the sheet.
        for (const p of list) expect(m.open.filter((line) => line.startsWith(`${p.feature}:`)), `${c.name} ${level}: ${p.feature}`).toEqual([]);
        // Every always-prepared spell is on the sheet.
        const prepared = alwaysPrepared({ cls: c.id, level, sub: true, picks: m.choices.picks }, tables);
        for (const s of prepared) expect(spell(m, s.name), `${c.name} ${level}: ${s.name}`).toBeTruthy();
        expect(CLASS_KEYS).toContain(classKeyOf(c.id));
      }
    }
  });

  it("a Rogue of level 18 is Elusive, and a Champion of level 18 defies death", () => {
    expect(make("Rogue", 17).sheet.features ?? []).not.toContain("elusive");
    expect(make("Rogue", 18).sheet.features).toContain("elusive");
    const champion = make("Fighter", 18);
    expect(champion.sheet.features).toEqual(expect.arrayContaining(["improved-critical", "superior-critical", "defy-death"]));
    expect(make("Fighter", 17).sheet.features ?? []).not.toContain("defy-death");
    expect(make("Fighter", 18, (c) => void (c.subclass = false)).sheet.features ?? []).not.toContain("defy-death");
  });

  it("a Ranger of level 6 walks 10 feet farther", () => {
    expect(words("classes/ranger/ranger-class-features/level-6-roving")).toContain("Your Speed increases by 10 feet while you aren't wearing Heavy armor.");
    expect(make("Ranger", 5).sheet.vitals!.speed).toBe(30);
    const roving = make("Ranger", 6);
    expect(roving.sheet.vitals!.speed).toBe(40);
    expect(roving.left.join(" ")).toMatch(/Speed is 40 feet: 10 more for a Ranger's Roving, with no Heavy armor\./);
  });

  it("a Draconic Sorcerer's affinity and a Land Druid's ward are Resistances on the sheet, once each", () => {
    const sorcerer = make("Sorcerer", 6, (c) => void (c.picks = { affinity: ["lightning"] }));
    expect(sorcerer.sheet.vitals!.resist).toEqual(["Lightning"]);
    expect(sorcerer.left.join(" ")).toContain("Resistance to Lightning damage: Elemental Affinity.");
    expect(make("Sorcerer", 5, (c) => void (c.picks = { affinity: ["lightning"] })).sheet.vitals!.resist).toEqual([]);
    const druid = make("Druid", 10, (c) => void (c.picks = { land: ["polar"] }));
    expect(druid.sheet.vitals!.resist).toEqual(["Cold"]);
    expect(make("Druid", 9, (c) => void (c.picks = { land: ["polar"] })).sheet.vitals!.resist).toEqual([]);
    // A Dwarf has Resistance to Poison already: the tropical land's ward is not written twice.
    const dwarf = make("Druid", 10, (c) => void (c.picks = { land: ["tropical"] }), "Dwarf");
    expect(dwarf.sheet.vitals!.resist).toEqual(["Poison"]);
    expect(make("Druid", 10, (c) => void (c.picks = { land: ["arid"] }), "Dwarf").sheet.vitals!.resist).toEqual(["Poison", "Fire"]);
  });

  it("a Bard of level 10 prepares from the Cleric's, Druid's and Wizard's lists too", () => {
    expect(words("classes/bard/bard-class-features/level-10-magical-secrets")).toContain("you can choose any of your new prepared spells from the Bard, Cleric, Druid, and Wizard spell lists");
    const names = (level: number): string[] => makerPlan(cls("Bard"), level, null, null, tables).spells!.list.map((s) => s.name);
    // Fireball is a Sorcerer's and a Wizard's; Spirit Guardians a Cleric's.
    expect(spellOf("Fireball").classes).not.toContain("Bard");
    expect(names(9)).not.toContain("Fireball");
    expect(names(10)).toEqual(expect.arrayContaining(["Fireball", "Spirit Guardians", "Vicious Mockery"]));
    // Cantrips are not prepared spells: they stay the Bard's own.
    expect(names(10)).not.toContain("Fire Bolt");
    const m = make("Bard", 10, (c) => void (c.spells = ["Fireball", "Spirit Guardians"]));
    expect(m.problems).toEqual([]);
    expect(spell(m, "Fireball")).toBeTruthy();
    // At level 9 the same choice goes against the book.
    expect(make("Bard", 9, (c) => void (c.spells = ["Fireball"])).problems.join(" ")).toMatch(/Fireball/);
  });

  it("a Wizard of level 20 has their mastered spells at will and their signature spells prepared", () => {
    const m = make("Wizard", 20);
    const chosen = (pick: PickId): string[] => (m.choices.picks[pick] ?? []).map((id) => byId(id).name);
    for (const name of [...chosen("mastery-1"), ...chosen("mastery-2")]) expect(spell(m, name), name).toMatchObject({ per: -1 });
    expect(chosen("signature")).toHaveLength(2);
    for (const name of chosen("signature")) expect(spell(m, name), name).toBeTruthy();
  });

  it("a Warlock of level 17 casts each Mystic Arcanum once, and Contact Other Plane once without a slot", () => {
    const m = make("Warlock", 17);
    for (const a of ARCANA) {
      const name = byId(m.choices.picks[a.id]![0]!).name;
      expect(spell(m, name), name).toMatchObject({ per: 1 });
      expect(byId(m.choices.picks[a.id]![0]!).level).toBe(a.spell);
    }
    expect(spell(m, "Contact Other Plane")).toMatchObject({ free: 1 });
    expect(spell(make("Sorcerer", 18), "Summon Dragon")).toMatchObject({ free: 1 });
    expect(spell(make("Bard", 20), "Power Word Kill")).toBeTruthy();
  });
});
