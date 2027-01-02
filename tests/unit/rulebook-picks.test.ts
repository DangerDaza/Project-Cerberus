// The choices a class gives beyond its skills and spells (a Fighting Style,
// the weapons whose mastery they use, a Cleric's order, a Warlock's
// invocations and the like), and the spells a class always has prepared.
// Every table written into src/shared/rulebook-picks.ts is held against the
// rule book's own sections, and whole characters are made with them.

import { describe, expect, it } from "vitest";
import type { ArmorEntry, BackgroundEntry, ClassEntry, RuleBlock, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { CLASS_COLUMNS, METAMAGIC, classStateOf } from "../../src/shared/rulebook-classes.ts";
import { grownChoices, readChoices } from "../../src/shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, proficientWith, startChoices, type MakerBook, type MakerChoices } from "../../src/shared/rulebook-maker.ts";
import {
  INVOCATIONS,
  LANDS,
  MASTERY_WORDS,
  PICK_ANSWERS_MOST,
  STYLES,
  SUBCLASS_SPELLS,
  alwaysPrepared,
  classPicks,
  giftsOf,
  keptPicks,
  metamagicCount,
  pickState,
  readPicks,
  type PickInput,
  type Picks,
} from "../../src/shared/rulebook-picks.ts";
import { srd } from "../../src/server/rulebook/library.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plain = (text: string): string => text.replace(/\u2019/g, "'").replace(/\u2013/g, "-");
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
/** A section's words, with the book's italics and its curly apostrophes taken off. */
const words = (id: string): string => plain(JSON.stringify(blocksOf(id))).replace(/\*/g, "");
type RuleTable = Extract<RuleBlock, { type: "table" }>;
const tablesIn = (id: string): RuleTable[] => blocksOf(id).filter((b): b is RuleTable => b.type === "table");
/** A table of "level | spells" as the book prints it: [level, names]. The book's italics are taken off. */
const spellRows = (t: RuleTable): [number, string[]][] =>
  t.rows.map((r) => [
    Number(r[0]),
    plain(r[1] ?? "")
      .replace(/\*/g, "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  ]);

const classes = book.ofKind("class") as ClassEntry[];
const tables: MakerBook = {
  armor: book.ofKind("armor") as ArmorEntry[],
  weapons: book.ofKind("weapon") as WeaponEntry[],
  spells: book.ofKind("spell") as SpellEntry[],
};
const cls = (name: string): ClassEntry => classes.find((c) => c.name === name) ?? fail(`no class ${name}`);
const background = (name: string): BackgroundEntry => (book.ofKind("background") as BackgroundEntry[]).find((b) => b.name === name) ?? fail(`no background ${name}`);
const species = (name: string): SpeciesEntry => (book.ofKind("species") as SpeciesEntry[]).find((s) => s.name === name) ?? fail(`no species ${name}`);
const spellNames = new Set(tables.spells.map((s) => s.name));
const MARK = "Hunter\u2019s Mark";
/** Every section printed straight under another, by the last part of its id. */
const under = (parent: string, ids: readonly string[]): void => {
  for (const id of ids) expect(book.section(`${parent}/${id}`), `${parent}/${id}`).toBeTruthy();
};

const asks = (c: string, level: number, more: Partial<PickInput> = {}) =>
  classPicks({ cls: c, level, sub: false, picks: {}, proficient: (w) => proficientWith(cls(c[0]!.toUpperCase() + c.slice(1)), w), skills: [], ...more }, tables);
const ask = (c: string, level: number, id: string, more: Partial<PickInput> = {}) => asks(c, level, more).find((p) => p.id === id);

describe("the choices of a class, held against the rule book", () => {
  it("has the four Fighting Style feats the book prints, and the one more a Paladin and a Ranger may take", () => {
    under(
      "feats/feat-descriptions/fighting-style-feats",
      STYLES.map((s) => s.id),
    );
    const feats = book.ofKind("feat").filter((f) => /Fighting Style/.test(JSON.stringify(f)));
    expect(feats.map((f) => f.name).sort()).toEqual(STYLES.map((s) => s.name).sort());
    expect(words("feats/feat-descriptions/fighting-style-feats/archery")).toContain("You gain a +2 bonus to attack rolls you make with Ranged weapons.");
    expect(words("feats/feat-descriptions/fighting-style-feats/defense")).toContain("While you're wearing Light, Medium, or Heavy armor, you gain a +1 bonus to Armor Class.");
    expect(words("classes/paladin/paladin-class-features/level-2-fighting-style")).toContain("Blessed Warrior");
    expect(words("classes/paladin/paladin-class-features/level-2-fighting-style")).toContain("You learn two Cleric cantrips of your choice");
    expect(words("classes/ranger/ranger-class-features/level-2-fighting-style")).toContain("Druidic Warrior");
    expect(words("classes/ranger/ranger-class-features/level-2-fighting-style")).toContain("You learn two Druid cantrips of your choice");
    expect(words("classes/fighter/fighter-subclass-champion/level-7-additional-fighting-style")).toContain("You gain another Fighting Style feat of your choice.");
    // A Fighter from level 1, a Paladin and a Ranger from level 2, and nobody else.
    expect(ask("fighter", 1, "style")).toMatchObject({ count: 1 });
    expect(ask("fighter", 1, "style")!.options.map((o) => o.id)).toEqual(["archery", "defense", "great-weapon-fighting", "two-weapon-fighting"]);
    expect(ask("paladin", 1, "style")).toBeUndefined();
    expect(ask("paladin", 2, "style")!.options.map((o) => o.id)).toContain("blessed-warrior");
    expect(ask("ranger", 2, "style")!.options.map((o) => o.id)).toContain("druidic-warrior");
    expect(ask("ranger", 2, "style")!.options.map((o) => o.id)).not.toContain("blessed-warrior");
    expect(ask("fighter", 7, "style", { sub: true })).toMatchObject({ count: 2 });
    expect(ask("fighter", 7, "style")).toMatchObject({ count: 1 });
    for (const c of ["barbarian", "bard", "cleric", "druid", "monk", "rogue", "sorcerer", "warlock", "wizard"]) expect(ask(c, 20, "style"), c).toBeUndefined();
    // Blessed Warrior asks for two cantrips of the Cleric's list, and only once it is the style.
    expect(ask("paladin", 2, "style-cantrips")).toBeUndefined();
    const blessed = ask("paladin", 2, "style-cantrips", { picks: { style: ["blessed-warrior"] } })!;
    expect(blessed.count).toBe(2);
    expect(blessed.options.map((o) => o.name)).toEqual(tables.spells.filter((s) => s.level === 0 && s.classes.includes("Cleric")).map((s) => s.name).sort());
    expect(ask("ranger", 2, "style-cantrips", { picks: { style: ["druidic-warrior"] } })!.options.map((o) => o.name)).toContain("Druidcraft");
  });

  it("says what each of the eight mastery properties does, for every weapon of the book", () => {
    const names = Object.keys(MASTERY_WORDS);
    under(
      "equipment/weapons/mastery-properties",
      names.map((n) => n.toLowerCase()),
    );
    expect(names).toHaveLength(8);
    for (const w of tables.weapons) expect(MASTERY_WORDS[w.mastery], w.name).toBeTruthy();
    expect(words("equipment/weapons/mastery-properties/graze")).toContain("you can deal damage to that creature equal to the ability modifier you used to make the attack roll");
    expect(words("equipment/weapons/mastery-properties/topple")).toContain("DC 8 plus the ability modifier used to make the attack roll and your Proficiency Bonus");
    expect(words("equipment/weapons/mastery-properties/vex")).toContain("you have Advantage on your next attack roll against that creature before the end of your next turn");
    expect(words("equipment/weapons/mastery-properties/sap")).toContain("that creature has Disadvantage on its next attack roll before the start of your next turn");
    expect(words("equipment/weapons/mastery-properties/slow")).toContain("you can reduce its Speed by 10 feet until the start of your next turn");
    expect(words("equipment/weapons/mastery-properties/push")).toContain("you can push the creature up to 10 feet straight away from yourself if it is Large or smaller");
    // As many kinds as the class's table says, of the weapons the class may use it with.
    expect(ask("fighter", 1, "masteries")).toMatchObject({ count: 3 });
    expect(ask("fighter", 1, "masteries")!.options).toHaveLength(tables.weapons.length);
    expect(ask("fighter", 4, "masteries")).toMatchObject({ count: 4 });
    expect(words("classes/barbarian/barbarian-class-features/level-1-weapon-mastery")).toContain("two kinds of Simple or Martial Melee weapons of your choice");
    const barbarian = ask("barbarian", 1, "masteries")!;
    expect(barbarian.count).toBe(2);
    expect(barbarian.options.map((o) => o.name)).toContain("Greataxe (Cleave)");
    expect(barbarian.options.map((o) => o.name).join(" ")).not.toMatch(/Longbow|Shortbow|Sling/);
    const rogue = ask("rogue", 1, "masteries")!;
    expect(rogue.count).toBe(2);
    expect(rogue.options.map((o) => o.name)).toContain("Rapier (Vex)");
    expect(rogue.options.map((o) => o.name)).not.toContain("Greatsword (Graze)");
    for (const c of ["bard", "cleric", "druid", "monk", "sorcerer", "warlock", "wizard"]) expect(ask(c, 20, "masteries"), c).toBeUndefined();
  });

  it("has a Cleric's and a Druid's two orders, and a Hunter's two kinds of prey", () => {
    const divine = words("classes/cleric/cleric-class-features/level-1-divine-order");
    expect(divine).toContain("Protector");
    expect(divine).toContain("you gain proficiency with Martial weapons and training with Heavy armor");
    expect(divine).toContain("Thaumaturge");
    expect(divine).toContain("You know one extra cantrip from the Cleric spell list");
    expect(divine).toContain("your Intelligence (Arcana or Religion) checks");
    expect(ask("cleric", 1, "order")!.options.map((o) => o.id)).toEqual(["protector", "thaumaturge"]);
    const primal = words("classes/druid/druid-class-features/level-1-primal-order");
    expect(primal).toContain("Magician");
    expect(primal).toContain("You know one extra cantrip from the Druid spell list");
    expect(primal).toContain("your Intelligence (Arcana or Nature) checks");
    expect(primal).toContain("Warden");
    expect(primal).toContain("you gain proficiency with Martial weapons and training with Medium armor");
    expect(ask("druid", 1, "order")!.options.map((o) => o.id)).toEqual(["magician", "warden"]);
    const prey = words("classes/ranger/ranger-subclass-hunter/level-3-hunters-prey");
    expect(prey).toContain("Colossus Slayer");
    expect(prey).toContain("extra 1d8 damage to the target if it's missing any of its Hit Points");
    expect(prey).toContain("Horde Breaker");
    // Only someone who took the subclass, and only from level 3.
    expect(ask("ranger", 3, "prey")).toBeUndefined();
    expect(ask("ranger", 2, "prey", { sub: true })).toBeUndefined();
    expect(ask("ranger", 3, "prey", { sub: true })!.options.map((o) => o.id)).toEqual(["colossus-slayer", "horde-breaker"]);
  });

  it("has each land's spells and each subclass's spells as the book's tables give them", () => {
    const land = tablesIn("classes/druid/druid-subclass-circle-of-the-land/level-3-circle-of-the-land-spells");
    expect(land.map((t) => t.title)).toEqual(LANDS.map((l) => `${l.name} Land`));
    LANDS.forEach((l, i) => expect(l.spells, l.name).toEqual(spellRows(land[i]!)));
    const at: Record<string, string> = {
      cleric: "classes/cleric/cleric-subclass-life-domain/level-3-life-domain-spells",
      paladin: "classes/paladin/paladin-subclass-oath-of-devotion/level-3-oath-of-devotion-spells",
      sorcerer: "classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-3-draconic-spells",
      warlock: "classes/warlock/warlock-subclass-fiend-patron/level-3-fiend-spells",
    };
    expect(Object.keys(SUBCLASS_SPELLS).sort()).toEqual(Object.keys(at).sort());
    for (const [key, id] of Object.entries(at)) {
      const mine = SUBCLASS_SPELLS[key as keyof typeof SUBCLASS_SPELLS]!;
      const printed = spellRows(tablesIn(id)[0]!);
      // The book's table for the Life Domain breaks a name with its italics ("Cure Wound" and "s"): names are compared without spaces lost to that.
      expect(mine.spells.map(([level, names]) => [level, names.map((n) => plain(n).replace(/\s/g, ""))]), key).toEqual(printed.map(([level, names]) => [level, names.map((n) => n.replace(/\s/g, ""))]));
      expect(tablesIn(id)[0]!.title, key).toBe(mine.feature);
    }
    // No other subclass of the book has such a table.
    const others = classes
      .flatMap((c) => book.section(`classes/${c.id.replace(/^class:/, "")}`)?.below ?? [])
      .filter((s) => /subclass/.test(s.id) && s.blocks.some((b) => b.type === "table" && / Level$/.test(b.columns[0] ?? "") && /Spells$/.test(b.columns[1] ?? "")))
      .map((s) => s.id);
    expect(others.sort()).toEqual([...Object.values(at), "classes/druid/druid-subclass-circle-of-the-land/level-3-circle-of-the-land-spells"].sort());
    // Every name is a spell of the book.
    for (const l of LANDS) for (const [, names] of l.spells) for (const n of names) expect(spellNames.has(n), n).toBe(true);
    for (const t of Object.values(SUBCLASS_SPELLS)) for (const [, names] of t!.spells) for (const n of names) expect(spellNames.has(n), n).toBe(true);
  });

  it("has every Eldritch Invocation of the book, with the level and the invocation each asks for", () => {
    const printed = (book.section("classes/warlock/eldritch-invocation-options")?.below ?? []).map((s) => s.id.split("/").at(-1));
    expect(INVOCATIONS.map((i) => i.id)).toEqual(printed);
    expect(INVOCATIONS).toHaveLength(28);
    for (const i of INVOCATIONS) {
      const text = words(`classes/warlock/eldritch-invocation-options/${i.id}`);
      const asksFor = /\*Prerequisite: ([^*]+)\*/.exec(plain(JSON.stringify(blocksOf(`classes/warlock/eldritch-invocation-options/${i.id}`))))?.[1] ?? "";
      const level = /Level (\d+)\+ Warlock/.exec(asksFor)?.[1];
      expect(i.from, i.name).toBe(level ? Number(level) : 1);
      const other = /(Pact of the \w+|Thirsting Blade) Invocation/.exec(asksFor)?.[1];
      expect(i.needs ? INVOCATIONS.find((x) => x.id === i.needs)!.name : undefined, i.name).toBe(other);
      if (i.spell) {
        expect(spellNames.has(i.spell.name), i.spell.name).toBe(true);
        expect(text, i.name).toContain(i.spell.name);
        expect(text, i.name).toMatch(i.spell.per === -1 ? /without expending a spell slot/ : /once without expending a spell slot|once without a spell slot/);
      }
    }
    // As many as the Warlock's table says.
    expect(ask("warlock", 1, "invocations")).toMatchObject({ count: 1 });
    expect(ask("warlock", 2, "invocations")).toMatchObject({ count: 3 });
    expect(ask("warlock", 5, "invocations")).toMatchObject({ count: CLASS_COLUMNS.invocations[4] });
    // One that asks for a higher level, or for another invocation, says why it cannot be ticked.
    const one = ask("warlock", 1, "invocations")!;
    expect(one.options.find((o) => o.id === "agonizing-blast")!.why).toBe("It asks for a Warlock of level 2.");
    expect(one.options.find((o) => o.id === "pact-of-the-blade")!.why).toBeUndefined();
    const five = ask("warlock", 5, "invocations")!;
    expect(five.options.find((o) => o.id === "thirsting-blade")!.why).toBe("It asks for Pact of the Blade.");
    expect(five.options.find((o) => o.id === "witch-sight")!.why).toBe("It asks for a Warlock of level 15.");
    const bladed = ask("warlock", 5, "invocations", { picks: { invocations: ["pact-of-the-blade"] } })!;
    expect(bladed.options.find((o) => o.id === "thirsting-blade")!.why).toBeUndefined();
  });

  it("gives a Sorcerer two Metamagic options at level 2 and two more at levels 10 and 17", () => {
    const text = words("classes/sorcerer/sorcerer-class-features/level-2-metamagic");
    expect(text).toContain("you gain two Metamagic options of your choice");
    expect(text).toContain("You gain two more options at Sorcerer level 10 and two more at Sorcerer level 17.");
    expect([1, 2, 9, 10, 16, 17, 20].map(metamagicCount)).toEqual([0, 2, 2, 4, 4, 6, 6]);
    expect(ask("sorcerer", 1, "metamagic")).toBeUndefined();
    expect(ask("sorcerer", 2, "metamagic")).toMatchObject({ count: 2 });
    expect(ask("sorcerer", 2, "metamagic")!.options).toHaveLength(METAMAGIC.length);
  });

  it("asks a Lore Bard for three more skills, and a Land Druid for a kind of land", () => {
    expect(words("classes/bard/bard-subclass-college-of-lore/level-3-bonus-proficiencies")).toContain("You gain proficiency with three skills of your choice.");
    expect(ask("bard", 3, "lore-skills")).toBeUndefined();
    const lore = ask("bard", 3, "lore-skills", { sub: true, skills: ["arcana", "history"] })!;
    expect(lore.count).toBe(3);
    expect(lore.options.map((o) => o.id)).not.toContain("arcana");
    expect(lore.options).toHaveLength(16);
    expect(ask("druid", 3, "land")).toBeUndefined();
    const land = ask("druid", 5, "land", { sub: true })!;
    expect(land.options.map((o) => [o.id, o.does])).toEqual([
      ["arid", "Blur, Burning Hands, Fire Bolt and Fireball."],
      ["polar", "Fog Cloud, Hold Person, Ray of Frost and Sleet Storm."],
      ["temperate", "Misty Step, Shocking Grasp, Sleep and Lightning Bolt."],
      ["tropical", "Acid Splash, Ray of Sickness, Web and Stinking Cloud."],
    ]);
  });

  it("asks nothing of someone whose class it does not know, and nothing more of a Monk or a Wizard", () => {
    expect(classPicks({ cls: "class:gardener", level: 5, sub: true, picks: {}, proficient: () => true, skills: [] }, tables)).toEqual([]);
    expect(asks("monk", 20, { sub: true })).toEqual([]);
    expect(asks("wizard", 17, { sub: true })).toEqual([]);
    expect(asks("wizard", 20, { sub: true }).map((p) => p.id)).toEqual(["mastery-1", "mastery-2", "signature"]);
    // In the order the levels bring them.
    expect(asks("ranger", 3, { sub: true }).map((p) => p.id)).toEqual(["masteries", "style", "prey"]);
    expect(asks("druid", 3, { sub: true }).map((p) => p.id)).toEqual(["order", "forms", "land"]);
    expect(asks("druid", 1, { sub: true }).map((p) => p.id)).toEqual(["order"]);
  });
});

describe("the answers to a class's choices", () => {
  it("says what is still to choose, and what goes against the book", () => {
    const list = asks("warlock", 2);
    expect(pickState(list, {})).toEqual({ open: ["Eldritch Invocations: 3 more to choose."], problems: [] });
    expect(pickState(list, { invocations: ["pact-of-the-blade", "agonizing-blast:eldritch-blast"] })).toEqual({ open: ["Eldritch Invocations: 1 more to choose."], problems: [] });
    expect(pickState(list, { invocations: ["thirsting-blade", "nonsense", "eldritch-mind", "devils-sight"] })).toEqual({
      open: [],
      problems: [
        "Eldritch Invocations: something chosen is not among its options. Choose again.",
        "Eldritch Invocations: Thirsting Blade cannot be chosen. It asks for a Warlock of level 5.",
        "Eldritch Invocations takes 3, and 4 are ticked.",
      ],
    });
    // What is no longer asked for, or no longer allowed, is taken out.
    expect(keptPicks(list, { invocations: ["thirsting-blade", "nonsense", "eldritch-mind"], style: ["archery"] })).toEqual({ invocations: ["eldritch-mind"] });
    expect(keptPicks(asks("fighter", 1), { style: ["archery", "defense"] })).toEqual({ style: ["archery"] });
  });

  it("reads saved answers and drops anything that is not one", () => {
    expect(readPicks(null)).toEqual({});
    expect(readPicks("style")).toEqual({});
    expect(readPicks({ style: ["archery", 7, "archery", ""], nonsense: ["x"], masteries: "weapon:flail", order: [] })).toEqual({ style: ["archery"] });
    const many = Array.from({ length: 40 }, (_, i) => `weapon:w${i}`);
    expect(readPicks({ masteries: many }).masteries).toHaveLength(PICK_ANSWERS_MOST);
  });

  it("turns the answers into what they give", () => {
    const of = (c: string, level: number, picks: Picks, sub = false) => giftsOf({ cls: c, level, sub, picks }, tables);
    expect(of("fighter", 1, { style: ["defense"] })).toMatchObject({ acInArmor: 1, ranged: 0, lines: ["Fighting Style, Defense: 1 more Armor Class while they wear armour. The steps add it."] });
    expect(of("fighter", 1, { style: ["archery"] })).toMatchObject({ acInArmor: 0, ranged: 2 });
    // A style that the class does not have yet gives nothing.
    expect(of("paladin", 1, { style: ["defense"] })).toMatchObject({ acInArmor: 0, lines: [] });
    expect(of("wizard", 5, { style: ["defense"] })).toMatchObject({ acInArmor: 0, lines: [] });
    expect(of("fighter", 1, { masteries: ["weapon:greatsword", "weapon:flail"] }).masteries).toEqual({ "weapon:greatsword": "Graze", "weapon:flail": "Sap" });
    expect(of("cleric", 1, { order: ["protector"] })).toMatchObject({ martial: true, moreCantrips: 0, features: [] });
    expect(of("cleric", 1, { order: ["thaumaturge"] })).toMatchObject({ martial: false, moreCantrips: 1, features: ["thaumaturge"] });
    expect(of("druid", 1, { order: ["warden"] })).toMatchObject({ martial: true, moreCantrips: 0, features: [] });
    expect(of("druid", 1, { order: ["magician"] })).toMatchObject({ martial: false, moreCantrips: 1, features: ["magician"] });
    const light = tables.spells.find((s) => s.name === "Light")!;
    const guidance = tables.spells.find((s) => s.name === "Guidance")!;
    expect(of("paladin", 2, { style: ["blessed-warrior"], "style-cantrips": [light.id, guidance.id] }).cantrips).toEqual(["Light", "Guidance"]);
    expect(of("paladin", 2, { style: ["defense"], "style-cantrips": [light.id] }).cantrips).toEqual([]);
    expect(of("bard", 3, { "lore-skills": ["arcana", "stealth", "nonsense"] }, true).skills).toEqual(["arcana", "stealth"]);
    expect(of("bard", 3, { "lore-skills": ["arcana"] }).skills).toEqual([]);
    expect(of("warlock", 2, { invocations: ["devils-sight"] }).lines).toEqual(["Eldritch Invocation, Devil's Sight: They see normally in Dim Light and Darkness, magical or not, within 120 feet."]);
    expect(of("sorcerer", 2, { metamagic: ["quickened-spell", "subtle-spell"] }).lines[0]).toMatch(/^Metamagic: Quickened Spell and Subtle Spell\./);
  });
});

describe("the spells a class always has prepared", () => {
  const always = (c: string, level: number, sub = false, picks: Picks = {}) => alwaysPrepared({ cls: c, level, sub, picks });
  const names = (c: string, level: number, sub = false, picks: Picks = {}) => always(c, level, sub, picks).map((s) => s.name);

  it("are the ones the book's features name, when they name them", () => {
    expect(words("classes/druid/druid-class-features/level-1-druidic")).toContain("you always have the Speak with Animals spell prepared");
    expect(names("druid", 1)).toEqual(["Speak with Animals"]);
    const smite = words("classes/paladin/paladin-class-features/level-2-paladins-smite");
    expect(smite).toContain("You always have the Divine Smite spell prepared");
    expect(smite).toContain("you can cast it without expending a spell slot, but you must finish a Long Rest before you can cast it in this way again");
    expect(always("paladin", 1)).toEqual([]);
    expect(always("paladin", 2)).toEqual([{ name: "Divine Smite", from: "Paladin's Smite", per: 0, free: 1 }]);
    const steed = words("classes/paladin/paladin-class-features/level-5-faithful-steed");
    expect(steed).toContain("You always have the Find Steed spell prepared");
    expect(steed).toContain("You can also cast the spell once without expending a spell slot");
    expect(always("paladin", 5).at(-1)).toEqual({ name: "Find Steed", from: "Faithful Steed", per: 0, free: 1 });
    const mark = words("classes/ranger/ranger-class-features/level-1-favored-enemy");
    expect(mark).toContain("You always have the Hunter's Mark spell prepared");
    expect(mark).toContain("You can cast it twice without expending a spell slot");
    // The number of free castings is the Favored Enemy column of the Ranger's table.
    expect([1, 4, 5, 9, 13, 17].map((l) => always("ranger", l)[0]!.free)).toEqual([2, 2, 3, 4, 5, 6]);
    expect(words("spells/gaining-spells/always-prepared-spells")).toContain("a spell that you always have prepared doesn't count against the number of spells on that list");
  });

  it("add a subclass's spells from the level its table gives each, only with the subclass", () => {
    expect(names("cleric", 3)).toEqual([]);
    expect(names("cleric", 2, true)).toEqual([]);
    expect(names("cleric", 3, true)).toEqual(["Aid", "Bless", "Cure Wounds", "Lesser Restoration"]);
    expect(names("cleric", 5, true)).toEqual(["Aid", "Bless", "Cure Wounds", "Lesser Restoration", "Mass Healing Word", "Revivify"]);
    expect(names("paladin", 5, true)).toEqual(["Divine Smite", "Find Steed", "Protection from Evil and Good", "Shield of Faith", "Aid", "Zone of Truth"]);
    expect(names("sorcerer", 3, true)).toEqual(["Alter Self", "Chromatic Orb", "Command", "Dragon\u2019s Breath"]);
    expect(names("warlock", 3, true)).toEqual(["Burning Hands", "Command", "Scorching Ray", "Suggestion"]);
    expect(names("druid", 3, true)).toEqual(["Speak with Animals"]);
    expect(names("druid", 3, true, { land: ["arid"] })).toEqual(["Speak with Animals", "Blur", "Burning Hands", "Fire Bolt"]);
    expect(names("druid", 5, true, { land: ["polar"] })).toEqual(["Speak with Animals", "Fog Cloud", "Hold Person", "Ray of Frost", "Sleet Storm"]);
    expect(names("druid", 5, false, { land: ["polar"] })).toEqual(["Speak with Animals"]);
  });

  it("add the spell of an invocation, cast without a spell slot", () => {
    expect(always("warlock", 2, false, { invocations: ["armor-of-shadows", "devils-sight"] })).toEqual([{ name: "Mage Armor", from: "Armor of Shadows", per: -1, free: 0, self: true }]);
    expect(always("warlock", 5, false, { invocations: ["gift-of-the-depths"] })).toEqual([{ name: "Water Breathing", from: "Gift of the Depths", per: 1, free: 0 }]);
    // One the level is too low for gives nothing, even when it was saved.
    expect(always("warlock", 2, false, { invocations: ["ascendant-step"] })).toEqual([]);
  });

  it("are all spells of the rule book, for every class at every level", () => {
    const all: Picks = { land: ["arid"], invocations: INVOCATIONS.map((i) => i.id) };
    for (const c of classes) {
      for (let level = 1; level <= 20; level++) {
        for (const land of LANDS) {
          for (const s of alwaysPrepared({ cls: c.id, level, sub: true, picks: { ...all, land: [land.id] } })) expect(spellNames.has(s.name), `${c.name} ${level}: ${s.name}`).toBe(true);
        }
      }
    }
  });
});

describe("a character made with their class's choices", () => {
  const make = (c: string, level: number, change: (choices: MakerChoices) => void, b: string | null = null, sp: string | null = null) => {
    const plan = makerPlan(cls(c), level, b ? background(b) : null, sp ? species(sp) : null, tables);
    const choices = startChoices(plan);
    change(choices);
    return { plan, choices, ...makeCharacter(cls(c), level, b ? background(b) : null, sp ? species(sp) : null, choices, tables, { full: true }) };
  };
  const spell = (m: { sheet: { casting?: { spells: { name: string; per?: number; free?: number }[] } } }, name: string) => m.sheet.casting?.spells.find((s) => s.name === name);

  it("names the subclass the book prints for every class, from level 3", () => {
    const printed: Record<string, string> = {
      Barbarian: "Path of the Berserker",
      Bard: "College of Lore",
      Cleric: "Life Domain",
      Druid: "Circle of the Land",
      Fighter: "Champion",
      Monk: "Warrior of the Open Hand",
      Paladin: "Oath of Devotion",
      Ranger: "Hunter",
      Rogue: "Thief",
      Sorcerer: "Draconic Sorcery",
      Warlock: "Fiend Patron",
      Wizard: "Evoker",
    };
    for (const c of classes) {
      expect(makerPlan(c, 2, null, null, tables).subclass, c.name).toBeNull();
      expect(makerPlan(c, 3, null, null, tables).subclass?.name, c.name).toBe(printed[c.name]);
      // Unticked, it is one more thing to choose, and never a problem.
      const open = make(c.name, 3, () => {}).open;
      expect(open.filter((l) => l.startsWith("Subclass:")), c.name).toEqual([`Subclass: the rule book prints one for a ${c.name}, the ${printed[c.name]}. Tick it to have its features.`]);
      expect(make(c.name, 3, (x) => void (x.subclass = true)).open.filter((l) => l.startsWith("Subclass:")), c.name).toEqual([]);
    }
  });

  it("a Fighter with Defense has 1 more Armor Class in armour, and none without", () => {
    const armoured = (style: string) =>
      make("Fighter", 1, (c) => {
        c.equipment = ["A", null];
        c.picks = { style: [style] };
      });
    // Chain Mail is 16.
    expect(armoured("archery").sheet.vitals!.ac).toBe(16);
    expect(armoured("defense").sheet.vitals!.ac).toBe(17);
    expect(armoured("defense").left).toContain("Fighting Style, Defense: 1 more Armor Class while they wear armour. The steps add it.");
    const bare = make("Fighter", 1, (c) => void (c.picks = { style: ["defense"] }));
    expect(bare.sheet.vitals!.ac).toBe(make("Fighter", 1, () => {}).sheet.vitals!.ac);
    // An answer the class does not ask for is a problem to mend, never a silent gift.
    const wrong = make("Fighter", 1, (c) => void (c.picks = { style: ["blessed-warrior"] }));
    expect(wrong.problems).toEqual(["Fighting Style: something chosen is not among its options. Choose again."]);
  });

  it("a Cleric who is a Thaumaturge has one more cantrip and their Wisdom on Arcana and Religion", () => {
    const plain = make("Cleric", 1, (c) => void (c.picks = { order: ["protector"] }));
    const more = make("Cleric", 1, (c) => void (c.picks = { order: ["thaumaturge"] }));
    expect(plain.cantrips).toBe(3);
    expect(more.cantrips).toBe(4);
    expect(plain.sheet.features ?? []).not.toContain("thaumaturge");
    expect(more.sheet.features).toContain("thaumaturge");
    const four = make("Cleric", 1, (c) => {
      c.picks = { order: ["thaumaturge"] };
      c.cantrips = ["Guidance", "Light", "Sacred Flame", "Thaumaturgy"];
    });
    expect(four.problems).toEqual([]);
    expect(four.sheet.casting!.spells.filter((s) => four.choices.cantrips.includes(s.name))).toHaveLength(4);
    const tooMany = make("Cleric", 1, (c) => {
      c.picks = { order: ["protector"] };
      c.cantrips = ["Guidance", "Light", "Sacred Flame", "Thaumaturgy"];
    });
    expect(tooMany.problems.join(" ")).toMatch(/cantrip/i);
  });

  it("a Paladin of level 2 always has Divine Smite, once without a spell slot, beside the spells they prepare", () => {
    const m = make("Paladin", 2, (c) => {
      c.picks = { style: ["defense"], masteries: ["weapon:longsword", "weapon:javelin"] };
      c.spells = ["Bless", "Cure Wounds", "Heroism"];
    });
    expect(m.plan.spells).toMatchObject({ prepared: 3 });
    expect(m.problems).toEqual([]);
    expect(m.always.map((s) => s.name)).toEqual(["Divine Smite"]);
    expect(spell(m, "Divine Smite")).toMatchObject({ per: 0, free: 1 });
    expect(m.sheet.casting!.spells.map((s) => s.name)).toEqual(["Bless", "Cure Wounds", "Heroism", "Divine Smite"]);
    expect(m.left).toContain("Always prepared, beyond the ones they choose: Divine Smite (Paladin's Smite). Without a spell slot before a Long Rest: Divine Smite once.");
    // Chosen as well, it is on the sheet once and frees a place among the prepared.
    const twice = make("Paladin", 2, (c) => void (c.spells = ["Bless", "Divine Smite", "Heroism"]));
    expect(twice.sheet.casting!.spells.map((s) => s.name)).toEqual(["Bless", "Heroism", "Divine Smite"]);
  });

  it("a Paladin with Blessed Warrior has two Cleric cantrips among their spells", () => {
    const light = tables.spells.find((s) => s.name === "Light")!.id;
    const flame = tables.spells.find((s) => s.name === "Sacred Flame")!.id;
    const m = make("Paladin", 2, (c) => void (c.picks = { style: ["blessed-warrior"], "style-cantrips": [light, flame] }));
    expect(m.problems).toEqual([]);
    expect(m.sheet.casting!.spells.map((s) => s.name)).toEqual(expect.arrayContaining(["Light", "Sacred Flame"]));
    const none = make("Paladin", 2, (c) => void (c.picks = { style: ["blessed-warrior"] }));
    expect(none.open).toContain("Fighting Style: 2 more to choose.");
  });

  it("a Ranger always has Hunter's Mark, twice without a spell slot at level 1", () => {
    const m = make("Ranger", 1, () => {});
    // Under the book's own spelling of the name, which is how a sheet keeps a spell.
    expect(spellNames.has(MARK)).toBe(true);
    expect(spell(m, MARK)).toMatchObject({ per: 0, free: 2 });
    expect(spell(make("Ranger", 5, () => {}), MARK)).toMatchObject({ free: 3 });
    // Chosen as well, it is on the sheet once.
    const twice = make("Ranger", 2, (c) => void (c.spells = [MARK, "Cure Wounds", "Goodberry"]));
    expect(twice.sheet.casting!.spells.filter((s) => s.name === MARK)).toHaveLength(1);
    // A Hunter who chose Colossus Slayer has it said on the sheet.
    const hunter = make("Ranger", 3, (c) => {
      c.subclass = true;
      c.picks = { prey: ["colossus-slayer"] };
    });
    expect(hunter.left.join(" ")).toContain("Hunter's Prey, Colossus Slayer:");
    expect(classStateOf({ ...hunter.sheet, character: { cls: "class:ranger", level: 3, background: null, species: null, choices: hunter.choices } })).toMatchObject({ sub: true, picks: { prey: ["colossus-slayer"] } });
  });

  it("a Warlock's invocation that gives a spell puts it on the sheet, cast without a spell slot", () => {
    const m = make("Warlock", 2, (c) => void (c.picks = { invocations: ["armor-of-shadows", "pact-of-the-tome", "eldritch-mind"] }));
    expect(m.problems).toEqual([]);
    expect(m.open.filter((l) => l.startsWith("Eldritch"))).toEqual([]);
    expect(spell(m, "Mage Armor")).toMatchObject({ per: -1 });
    expect(m.left).toContain("Eldritch Invocation, Armor of Shadows: Mage Armor on themselves without a spell slot.");
    const early = make("Warlock", 2, (c) => void (c.picks = { invocations: ["ascendant-step"] }));
    expect(early.problems).toEqual(["Eldritch Invocations: Ascendant Step cannot be chosen. It asks for a Warlock of level 5."]);
  });

  it("a Lore Bard has three more skills, and Expertise may be in one of them", () => {
    const m = make("Bard", 3, (c) => {
      c.classSkills = ["performance", "persuasion", "deception"];
      c.subclass = true;
      c.picks = { "lore-skills": ["arcana", "history", "stealth"] };
      c.expertise = ["stealth", "persuasion"];
    });
    expect(m.problems).toEqual([]);
    expect([...m.sheet.skills].sort()).toEqual(["arcana", "deception", "history", "performance", "persuasion", "stealth"]);
    expect([...(m.sheet.expertise ?? [])].sort()).toEqual(["persuasion", "stealth"]);
    // Without the subclass the three are not theirs.
    const none = make("Bard", 3, (c) => {
      c.classSkills = ["performance", "persuasion", "deception"];
      c.picks = { "lore-skills": ["arcana", "history", "stealth"] };
    });
    expect([...none.sheet.skills].sort()).toEqual(["deception", "performance", "persuasion"]);
  });

  it("a Draconic Sorcerer has 1 more Hit Point a level and an Armor Class of 10, Dexterity and Charisma without armour", () => {
    const text = words("classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-3-draconic-resilience");
    expect(text).toContain("Your Hit Point maximum increases by 3, and it increases by 1 whenever you gain another Sorcerer level.");
    expect(text).toContain("your base Armor Class equals 10 plus your Dexterity and Charisma modifiers");
    const plain = make("Sorcerer", 3, () => {});
    const draconic = make("Sorcerer", 3, (c) => void (c.subclass = true));
    expect(draconic.sheet.vitals!.hpMax).toBe(plain.sheet.vitals!.hpMax + 3);
    const { dex, cha } = draconic.sheet.scores;
    expect(draconic.sheet.vitals!.ac).toBe(10 + Math.floor((dex - 10) / 2) + Math.floor((cha - 10) / 2));
    expect(plain.sheet.vitals!.ac).toBe(10 + Math.floor((dex - 10) / 2));
    expect(make("Sorcerer", 5, (c) => void (c.subclass = true)).sheet.vitals!.hpMax).toBe(make("Sorcerer", 5, () => {}).sheet.vitals!.hpMax + 5);
    expect(draconic.sheet.casting!.spells.map((s) => s.name)).toEqual(expect.arrayContaining(["Alter Self", "Chromatic Orb", "Command", "Dragon\u2019s Breath"]));
  });

  it("a Barbarian of level 5 and a Monk of level 2 walk 10 feet farther, without the armour that stops it", () => {
    expect(words("classes/barbarian/barbarian-class-features/level-5-fast-movement")).toContain("Your speed increases by 10 feet while you aren't wearing Heavy armor.");
    expect(words("classes/monk/monk-class-features/level-2-unarmored-movement")).toContain("Your speed increases by 10 feet while you aren't wearing armor or wielding a Shield.");
    expect(make("Barbarian", 4, () => {}).sheet.vitals!.speed).toBe(30);
    expect(make("Barbarian", 5, () => {}).sheet.vitals!.speed).toBe(40);
    expect(make("Monk", 1, () => {}).sheet.vitals!.speed).toBe(30);
    expect(make("Monk", 2, () => {}).sheet.vitals!.speed).toBe(40);
    expect(make("Monk", 6, () => {}).sheet.vitals!.speed).toBe(45);
    expect(make("Barbarian", 5, () => {}).left.join(" ")).toMatch(/Speed is 40 feet/);
  });

  it("a Life Cleric and a Land Druid have their always-prepared spells without choosing them", () => {
    const life = make("Cleric", 3, (c) => {
      c.subclass = true;
      c.picks = { order: ["protector"] };
      c.spells = ["Bless", "Guiding Bolt", "Healing Word", "Shield of Faith", "Spiritual Weapon"];
    });
    expect(life.problems).toEqual([]);
    const names = life.sheet.casting!.spells.map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(["Aid", "Bless", "Cure Wounds", "Lesser Restoration", "Guiding Bolt", "Healing Word"]));
    expect(names.filter((n) => n === "Bless")).toHaveLength(1);
    const land = make("Druid", 3, (c) => {
      c.subclass = true;
      c.picks = { order: ["magician"], land: ["arid"] };
    });
    expect(land.sheet.casting!.spells.map((s) => s.name)).toEqual(expect.arrayContaining(["Speak with Animals", "Blur", "Burning Hands", "Fire Bolt"]));
    expect(land.cantrips).toBe(3);
    expect(land.sheet.features).toContain("magician");
  });

  it("keeps the answers on the character, reads an older sheet's Champion as the subclass, and carries them up a level", () => {
    const m = make("Fighter", 3, (c) => {
      c.subclass = true;
      c.picks = { style: ["defense"], masteries: ["weapon:greatsword", "weapon:flail", "weapon:javelin"] };
    });
    const saved = JSON.parse(JSON.stringify(m.choices)) as Record<string, unknown>;
    expect(readChoices(saved)).toMatchObject({ subclass: true, picks: { style: ["defense"], masteries: ["weapon:greatsword", "weapon:flail", "weapon:javelin"] } });
    const older = { ...saved, champion: true } as Record<string, unknown>;
    delete older.subclass;
    delete older.picks;
    expect(readChoices(older)).toMatchObject({ subclass: true, picks: {} });
    expect(readChoices({ ...older, champion: false })).toMatchObject({ subclass: false });
    const grown = grownChoices(m.choices, makerPlan(cls("Fighter"), 4, null, null, tables), m.sheet.scores);
    expect(grown).toMatchObject({ subclass: true, picks: m.choices.picks });
    // Changing the copy changes nothing on the one it was made from.
    grown.picks.style = ["archery"];
    expect(m.choices.picks.style).toEqual(["defense"]);
  });
});
