// A Sorcerer's Metamagic, asked for with the casting and applied by the app. Each rule is held against the option's
// sentence in the rule book, then played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock, SpellEntry } from "../../src/shared/rulebook.ts";
import { METAMAGIC, leftOf } from "../../src/shared/rulebook-classes.ts";
import { mendersOf } from "../../src/shared/rulebook-mend.ts";
import {
  META_BESIDES,
  META_IDS,
  META_WORDS,
  NO_META,
  TRANSMUTE_TYPES,
  distantRange,
  empowerPicks,
  empowered,
  extendedDuration,
  growsWith,
  metaAsked,
  metaCount,
  metaFree,
  metaMost,
  metaOptions,
  metaPlan,
  metaPrice,
  metaShort,
  metaUnfit,
  type MetaCaster,
  type MetaSpell,
  type MetaView,
} from "../../src/shared/rulebook-metamagic.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { heldNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { mendRoll, mendView } from "../../src/server/rulebook/mend.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { usesNow } from "../../src/server/rulebook/used.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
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
const option = (name: string): string => words(`classes/sorcerer/metamagic-options/${name}`);
const spells = book.ofKind("spell") as SpellEntry[];

const SPELL: MetaSpell = { name: "Fireball", level: 3, castingTime: "Action", range: "150 feet", duration: "Instantaneous", concentration: false, save: true, kinds: ["Fire"], grows: false };
const HOLD: MetaSpell = { name: "Hold Person", level: 2, castingTime: "Action", range: "60 feet", duration: "Concentration, up to 1 minute", concentration: true, save: true, kinds: [], grows: true };
const CASTER: MetaCaster = { who: "Sam Calloway", level: 5, options: META_IDS, points: 5, innate: false, freeUsed: false };

describe("Metamagic, by the book", () => {
  it("is a Sorcerer's from level 2, one option to a spell, and each option costs what the book says", () => {
    const text = words("classes/sorcerer/sorcerer-class-features/level-2-metamagic");
    expect(text).toContain("You use the chosen options to temporarily modify spells you cast. To use an option, you must spend the number of Sorcery Points that it costs.");
    expect(text).toContain("You can use only one Metamagic option on a spell when you cast it unless otherwise noted in one of those options.");
    expect(METAMAGIC.map((m) => m.id)).toEqual([...META_IDS]);
    for (const m of METAMAGIC) {
      expect(option(m.id), m.name).toContain(`Cost: ${m.cost} Sorcery Point${m.cost === 1 ? "" : "s"}`);
    }
    const of = (cls: string, level: number, metamagic?: string[]) => metaOptions({ cls, level, sub: false, scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 16 }, proficiency: 2, metamagic });
    expect(of("class:sorcerer", 1)).toEqual([]);
    expect(of("class:wizard", 9)).toEqual([]);
    expect(of("class:sorcerer", 2)).toHaveLength(10);
    expect(of("class:sorcerer", 2, ["quickened-spell", "subtle-spell"]).map((m) => m.name)).toEqual(["Quickened Spell", "Subtle Spell"]);
  });

  it("Careful Spell and Heightened Spell are for a spell with a saving throw", () => {
    expect(option("careful-spell")).toContain(
      "When you cast a spell that forces other creatures to make a saving throw, you can protect some of those creatures from the spell's full force. To do so, spend 1 Sorcery Point and choose a number of those creatures up to your Charisma modifier (minimum of one creature). A chosen creature automatically succeeds on its saving throw against the spell, and it takes no damage if it would normally take half damage on a successful save.",
    );
    expect(option("heightened-spell")).toContain("When you cast a spell that forces a creature to make a saving throw, you can spend 2 Sorcery Points to give one target of the spell Disadvantage on saves against the spell.");
    expect(metaUnfit("careful-spell", SPELL)).toBe("");
    expect(metaUnfit("heightened-spell", SPELL)).toBe("");
    expect(metaUnfit("careful-spell", { ...SPELL, name: "Fire Bolt", save: false })).toBe("Careful Spell is for a spell that has others make a saving throw, and the app rolls none for Fire Bolt.");
    expect(metaUnfit("heightened-spell", { ...SPELL, name: "Fire Bolt", save: false })).toContain("Heightened Spell is for a spell that has others make a saving throw");
    expect([-1, 0, 1, 3].map(metaCount)).toEqual([1, 1, 1, 3]);
  });

  it("Distant Spell doubles a range of 5 feet or more, and makes Touch 30 feet", () => {
    expect(option("distant-spell")).toContain("When you cast a spell that has a range of at least 5 feet, you can spend 1 Sorcery Point to double the spell's range. Or when you cast a spell that has a range of Touch, you can spend 1 Sorcery Point to make the spell's range 30 feet.");
    expect(distantRange("Touch")).toBe("30 feet");
    expect(distantRange("150 feet")).toBe("300 feet");
    expect(distantRange("5 feet")).toBe("10 feet");
    expect(distantRange("1 mile")).toBe("2 miles");
    expect(distantRange("500 miles")).toBe("1000 miles");
    for (const none of ["Self", "Sight", "Unlimited", "Special"]) expect(distantRange(none), none).toBeNull();
    expect(metaUnfit("distant-spell", { ...SPELL, name: "Shield", range: "Self" })).toBe("Distant Spell is for a spell with a range of at least 5 feet or of Touch, and Shield has a range of Self.");
    // Every range the book prints is one of these.
    for (const e of spells) expect(distantRange(e.range) !== null || ["Self", "Sight", "Unlimited", "Special"].includes(e.range), `${e.name}: ${e.range}`).toBe(true);
  });

  it("Extended Spell doubles a duration of a minute or longer, up to 24 hours", () => {
    const text = option("extended-spell");
    expect(text).toContain("When you cast a spell that has a duration of 1 minute or longer, you can spend 1 Sorcery Point to double its duration to a maximum duration of 24 hours.");
    expect(text).toContain("If the affected spell requires Concentration, you have Advantage on any saving throw you make to maintain that Concentration.");
    expect(extendedDuration("Concentration, up to 1 minute")).toBe("up to 2 minutes");
    expect(extendedDuration("Concentration, up to 10 minutes")).toBe("up to 20 minutes");
    expect(extendedDuration("Concentration, up to 1 hour")).toBe("up to 2 hours");
    expect(extendedDuration("1 minute")).toBe("2 minutes");
    expect(extendedDuration("30 minutes")).toBe("1 hour");
    expect(extendedDuration("8 hours")).toBe("16 hours");
    expect(extendedDuration("Up to 8 hours")).toBe("up to 16 hours");
    for (const none of ["Instantaneous", "1 round", "24 hours", "1 day", "10 days", "Until dispelled", "Special"]) expect(extendedDuration(none), none).toBeNull();
    expect(metaUnfit("extended-spell", SPELL)).toBe("Extended Spell is for a spell that lasts a minute or longer and less than 24 hours, and Fireball has a duration of Instantaneous.");
    expect(metaUnfit("extended-spell", HOLD)).toBe("");
  });

  it("Quickened Spell is for a spell that takes an action", () => {
    expect(option("quickened-spell")).toContain(
      "When you cast a spell that has a casting time of an action, you can spend 2 Sorcery Points to change the casting time to a Bonus Action for this casting. You can't modify a spell in this way if you've already cast a level 1+ spell on the current turn, nor can you cast a level 1+ spell on this turn after modifying a spell in this way.",
    );
    expect(metaUnfit("quickened-spell", SPELL)).toBe("");
    expect(metaUnfit("quickened-spell", { ...SPELL, castingTime: "Action or Ritual" })).toBe("");
    expect(metaUnfit("quickened-spell", { ...SPELL, name: "Misty Step", castingTime: "Bonus Action" })).toBe("Quickened Spell is for a spell that takes an action, and Misty Step takes a Bonus Action.");
    expect(metaUnfit("quickened-spell", { ...SPELL, name: "Shield", castingTime: "Reaction, which you take when you are hit by an attack roll" })).toBe("Quickened Spell is for a spell that takes an action, and Shield takes a Reaction.");
    expect(metaUnfit("quickened-spell", { ...SPELL, name: "Alarm", castingTime: "1 minute or Ritual" })).toBe("Quickened Spell is for a spell that takes an action, and Alarm takes 1 minute or Ritual.");
  });

  it("Transmuted Spell is for six damage types, and Twinned Spell for a spell a higher slot gives one more creature", () => {
    expect(option("transmuted-spell")).toContain("When you cast a spell that deals a type of damage from the following list, you can spend 1 Sorcery Point to change that damage type to one of the other listed types: Acid, Cold, Fire, Lightning, Poison, Thunder.");
    expect(TRANSMUTE_TYPES).toEqual(["Acid", "Cold", "Fire", "Lightning", "Poison", "Thunder"]);
    expect(metaUnfit("transmuted-spell", SPELL)).toBe("");
    expect(metaUnfit("transmuted-spell", { ...SPELL, name: "Magic Missile", kinds: ["Force"] })).toContain("the app rolls none of those for Magic Missile");
    expect(option("twinned-spell")).toContain("When you cast a spell, such as Charm Person, that can be cast with a higher-level spell slot to target an additional creature, you can spend 1 Sorcery Point to increase the spell's effective level by 1.");
    expect(spells.filter((e) => growsWith(e.scaling)).map((e) => e.name)).toEqual([
      "Animal Friendship",
      "Bane",
      "Banishment",
      "Bless",
      "Blindness/Deafness",
      "Charm Monster",
      "Charm Person",
      "Command",
      "Enhance Ability",
      "Fly",
      "Freedom of Movement",
      "Gaseous Form",
      "Heroism",
      "Hideous Laughter",
      "Hold Monster",
      "Hold Person",
      "Invisibility",
      "Jump",
      "Longstrider",
      "Spider Climb",
    ]);
    // One more ray is no creature more.
    expect(growsWith(spells.find((e) => e.name === "Scorching Ray")!.scaling)).toBe(false);
    expect(metaUnfit("twinned-spell", HOLD)).toBe("");
    expect(metaUnfit("twinned-spell", SPELL)).toBe("Twinned Spell is for a spell that a higher spell slot lets reach one more creature, and Fireball is not one.");
  });

  it("Empowered Spell rolls again the dice that came out low, as many as their Charisma modifier", () => {
    const text = option("empowered-spell");
    expect(text).toContain("When you roll damage for a spell, you can spend 1 Sorcery Point to reroll a number of the damage dice up to your Charisma modifier (minimum of one), and you must use the new rolls.");
    expect(text).toContain("You can use Empowered Spell even if you've already used a different Metamagic option during the casting of the spell.");
    expect(option("seeking-spell")).toContain("You can use Seeking Spell even if you've already used a different Metamagic option during the casting of the spell.");
    expect(META_BESIDES).toEqual(["empowered-spell", "seeking-spell"]);
    const rolled = [{ kind: "Fire" as const, dice: [1, 6, 3, 2, 4], sides: 6, plus: 0, total: 16 }];
    // Below 3.5: the 1, the 2 and the 3, the lowest first.
    expect(empowerPicks(rolled, 3)).toEqual([
      { part: 0, die: 0 },
      { part: 0, die: 3 },
      { part: 0, die: 2 },
    ]);
    expect(empowerPicks(rolled, 1)).toEqual([{ part: 0, die: 0 }]);
    expect(empowerPicks([{ dice: [4, 5, 6], sides: 6 }], 3)).toEqual([]);
    // A 2 on a d12 is further below its average than a 1 on a d4.
    expect(empowerPicks([{ dice: [1], sides: 4 }, { dice: [2], sides: 12 }], 1)).toEqual([{ part: 1, die: 0 }]);
    const again = empowered(rolled, empowerPicks(rolled, 2), () => 5);
    expect(again.rolled[0]).toMatchObject({ dice: [5, 6, 3, 5, 4], total: 23 });
    expect([again.was, again.now]).toEqual([[1, 2], [5, 5]]);
    expect(rolled[0]!.dice).toEqual([1, 6, 3, 2, 4]);
    expect(META_WORDS.empowered(again.was, again.now)).toBe("Empowered Spell: 2 damage dice rolled again, a 1 now a 5 and a 2 now a 5.");
    expect(META_WORDS.empowered([1], [4])).toBe("Empowered Spell: 1 damage die rolled again, a 1 now a 4.");
    expect(metaUnfit("empowered-spell", { ...SPELL, name: "Hold Person", kinds: [] })).toBe("The app rolls no damage for Hold Person, so Empowered Spell has nothing to roll again.");
  });

  it("holds a casting to one option, two with Innate Sorcery on from level 7, and to the Sorcery Points they have", () => {
    expect(words("classes/sorcerer/sorcerer-class-features/level-7-sorcery-incarnate")).toContain("while your Innate Sorcery feature is active, you can use up to two of your Metamagic options on each spell you cast.");
    expect(words("classes/sorcerer/sorcerer-class-features/level-20-arcane-apotheosis")).toContain("While your Innate Sorcery feature is active, you can use one Metamagic option on each of your turns without spending Sorcery Points on it.");
    expect(metaPlan([], CASTER, SPELL)).toEqual({ ids: [], costs: {}, total: 0 });
    expect(metaPlan(["quickened-spell"], CASTER, SPELL)).toEqual({ ids: ["quickened-spell"], costs: { "quickened-spell": 2 }, total: 2 });
    expect(metaPlan(["quickened-spell", "careful-spell"], CASTER, SPELL)).toEqual({ problem: "One Metamagic option is the most one spell takes, with Empowered Spell besides." });
    expect(metaPlan(["quickened-spell", "careful-spell"], { ...CASTER, level: 7 }, SPELL)).toEqual({ problem: "One Metamagic option is the most one spell takes, with Empowered Spell besides; two while Innate Sorcery is on." });
    expect(metaPlan(["quickened-spell", "careful-spell"], { ...CASTER, level: 7, innate: true }, SPELL)).toMatchObject({ total: 3 });
    expect(metaPlan(["quickened-spell", "careful-spell", "distant-spell"], { ...CASTER, level: 7, innate: true }, SPELL)).toEqual({ problem: "Two Metamagic options are the most one spell takes, with Empowered Spell besides." });
    // Empowered Spell goes with another, at any level.
    expect(metaPlan(["quickened-spell", "empowered-spell"], CASTER, SPELL)).toMatchObject({ ids: ["quickened-spell", "empowered-spell"], total: 3 });
    expect(metaPlan(["quickened-spell", "empowered-spell"], { ...CASTER, points: 2 }, SPELL)).toEqual({ problem: "Quickened Spell and Empowered Spell cost 3 Sorcery Points, and Sam Calloway has 2." });
    expect(metaPlan(["heightened-spell"], { ...CASTER, points: 1 }, SPELL)).toEqual({ problem: "Heightened Spell costs 2 Sorcery Points, and Sam Calloway has 1." });
    expect(metaPlan(["twinned-spell"], CASTER, SPELL)).toEqual({ problem: "Twinned Spell is for a spell that a higher spell slot lets reach one more creature, and Fireball is not one." });
    expect(metaPlan(["seeking-spell"], CASTER, SPELL)).toEqual({ problem: "Seeking Spell is offered when a spell's attack roll misses: there is nothing to ask for with the casting." });
    expect(metaPlan(["subtle-spell"], { ...CASTER, options: ["careful-spell"] }, SPELL)).toEqual({ problem: "Sam Calloway does not have Subtle Spell. Their Metamagic options are on their sheet." });
    expect(metaPlan(["subtle-spell"], { ...CASTER, options: [] }, SPELL)).toEqual({ problem: "Sam Calloway has no Metamagic: it is a Sorcerer's, from level 2." });
    expect(metaPlan(["blazing-spell"], CASTER, SPELL)).toEqual({ problem: "There is no Metamagic option of that name." });
    expect([metaMost({ level: 6, innate: true }), metaMost({ level: 7, innate: false }), metaMost({ level: 7, innate: true })]).toEqual([1, 1, 2]);
    // Arcane Apotheosis pays for the dearest, once a turn.
    const top = { ...CASTER, level: 20, innate: true };
    expect(metaFree(top)).toBe(true);
    expect(metaFree({ ...top, freeUsed: true })).toBe(false);
    expect(metaFree({ ...top, innate: false })).toBe(false);
    expect(metaPlan(["quickened-spell", "careful-spell"], top, SPELL)).toEqual({ ids: ["quickened-spell", "careful-spell"], costs: { "quickened-spell": 0, "careful-spell": 1 }, total: 1, free: "quickened-spell" });
    expect(metaPlan(["empowered-spell", "careful-spell"], top, SPELL)).toMatchObject({ free: "careful-spell", total: 1 });
    expect(metaPlan(["quickened-spell"], { ...top, points: 0 }, SPELL)).toMatchObject({ total: 0, free: "quickened-spell" });
  });

  it("reads a form's ticks by the same rules, and says what is still to choose", () => {
    const view: MetaView = { options: METAMAGIC.map((m) => ({ ...m })), points: 3, most: 1, careful: 2 };
    const scene = { rolls: true, aimed: [7, 8, 9], kinds: ["Fire"] };
    const none = metaAsked(view, NO_META, scene);
    // Seeking Spell is no tick: it is offered at a miss.
    expect(none.options.map((o) => o.id)).toEqual(META_IDS.filter((i) => i !== "seeking-spell"));
    expect(none).toMatchObject({ ids: [], total: 0, problem: "", request: {} });
    expect(none.kinds).toEqual(["Acid", "Cold", "Lightning", "Poison", "Thunder"]);
    // An option that does not fit the spell is not counted, ticked or not.
    const unfit = metaAsked(view, { ...NO_META, ids: ["twinned-spell", "subtle-spell"] }, { ...scene, unfit: { "twinned-spell": "Not for this one." } });
    expect(unfit.options.find((o) => o.id === "twinned-spell")!.why).toBe("Not for this one.");
    expect(unfit).toMatchObject({ ids: ["subtle-spell"], total: 1, problem: "", request: { meta: ["subtle-spell"] } });
    // With nothing rolled, the options that change a roll have nothing to change.
    const plain = metaAsked(view, { ...NO_META, ids: ["careful-spell", "distant-spell"] }, { ...scene, rolls: false });
    expect(plain.options.filter((o) => o.why).map((o) => o.id)).toEqual(["careful-spell", "empowered-spell", "heightened-spell", "transmuted-spell"]);
    expect(plain.options.find((o) => o.id === "careful-spell")!.why).toBe("The app rolls nothing for this casting, so Careful Spell has nothing to change.");
    expect(plain.request).toEqual({ meta: ["distant-spell"] });
    // One option to a spell, Empowered Spell besides; and no more than the points left.
    expect(metaAsked(view, { ...NO_META, ids: ["subtle-spell", "distant-spell"] }, scene).problem).toBe("One Metamagic option is the most one spell takes, with Empowered Spell besides.");
    expect(metaAsked({ ...view, most: 2 }, { ...NO_META, ids: ["subtle-spell", "distant-spell", "extended-spell"] }, scene).problem).toBe("Two Metamagic options are the most one spell takes, with Empowered Spell besides.");
    expect(metaAsked(view, { ...NO_META, ids: ["quickened-spell", "empowered-spell"] }, scene)).toMatchObject({ total: 3, problem: "" });
    expect(metaAsked({ ...view, points: 2 }, { ...NO_META, ids: ["quickened-spell", "empowered-spell"] }, scene).problem).toBe("That comes to 3 Sorcery Points, and 2 are left.");
    expect(metaAsked({ ...view, points: 1 }, { ...NO_META, ids: ["quickened-spell"] }, scene).problem).toBe("That comes to 2 Sorcery Points, and 1 is left.");
    // Arcane Apotheosis: the dearest for nothing.
    expect(metaAsked({ ...view, most: 2, free: true }, { ...NO_META, ids: ["quickened-spell", "subtle-spell"] }, scene)).toMatchObject({ total: 1, free: "quickened-spell" });
    expect(metaPrice(["empowered-spell", "subtle-spell"], true)).toEqual({ costs: { "empowered-spell": 1, "subtle-spell": 0 }, total: 1, free: "subtle-spell" });
    expect(metaShort([{ name: "Quickened Spell", cost: 2 }, { name: "Empowered Spell", cost: 1 }])).toBe("Quickened Spell and Empowered Spell, for 3 Sorcery Points.");
    expect(metaShort([{ name: "Subtle Spell", cost: 1 }])).toBe("Subtle Spell, for 1 Sorcery Point.");
    expect(metaShort([{ name: "Subtle Spell", cost: 0 }])).toBe("Subtle Spell, for no Sorcery Points.");
    expect(metaShort([])).toBe("");
    // Careful Spell: who is kept safe, of those it is cast at.
    expect(metaAsked(view, { ...NO_META, ids: ["careful-spell"] }, scene).problem).toBe("Tick whom Careful Spell keeps safe.");
    expect(metaAsked(view, { ...NO_META, ids: ["careful-spell"], safe: [7, 8, 9] }, scene).problem).toBe("Careful Spell keeps at most 2 creatures safe.");
    expect(metaAsked(view, { ...NO_META, ids: ["careful-spell"], safe: [7, 4] }, scene)).toMatchObject({ problem: "", request: { meta: ["careful-spell"], careful: [7] } });
    // Heightened Spell: one of several is chosen, and the only one needs no choosing.
    expect(metaAsked(view, { ...NO_META, ids: ["heightened-spell"] }, scene).problem).toBe("Choose who has Disadvantage on the saving throw.");
    expect(metaAsked(view, { ...NO_META, ids: ["heightened-spell"], harder: 8 }, scene).request).toEqual({ meta: ["heightened-spell"], heightened: 8 });
    expect(metaAsked(view, { ...NO_META, ids: ["heightened-spell"] }, { ...scene, aimed: [9] }).request).toEqual({ meta: ["heightened-spell"], heightened: 9 });
    // Transmuted Spell: another type than its own.
    expect(metaAsked(view, { ...NO_META, ids: ["transmuted-spell"], kind: "Fire" }, scene).problem).toBe("Choose the damage type Transmuted Spell makes it.");
    expect(metaAsked(view, { ...NO_META, ids: ["transmuted-spell"], kind: "Cold" }, scene).request).toEqual({ meta: ["transmuted-spell"], transmuted: "Cold" });
  });

  it("Seeking Spell is a way to mend a spell's attack roll that missed, for a Sorcerer who has it and a Sorcery Point", () => {
    expect(option("seeking-spell")).toContain("If you make an attack roll for a spell and miss, you can spend 1 Sorcery Point to reroll the d20, and you must use the new roll.");
    const seeking = { id: "seeking-spell", name: "Seeking Spell", kinds: ["attack"], anew: true, spent: { id: "sorcery-points", by: 1 }, spell: true };
    expect(mendersOf({ key: "sorcerer", level: 2, sub: false, meta: ["seeking-spell", "subtle-spell"] }, { "sorcery-points": 2 }, undefined)).toEqual([seeking]);
    expect(mendersOf({ key: "sorcerer", level: 2, sub: false, meta: ["subtle-spell"] }, { "sorcery-points": 2 }, undefined)).toEqual([]);
    expect(mendersOf({ key: "sorcerer", level: 2, sub: false, meta: ["seeking-spell"] }, { "sorcery-points": 0 }, undefined)).toEqual([]);
    expect(mendersOf({ key: "sorcerer", level: 1, sub: false, meta: ["seeking-spell"] }, { "sorcery-points": 2 }, undefined)).toEqual([]);
  });
});

describe("Metamagic, in a story", () => {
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
  const walter = (): number => personId(t.world, "Walter Brask");
  const SCORES = { str: 10, dex: 14, con: 14, int: 12, wis: 12, cha: 16 };
  const PLAIN = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const sword = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  const NAMES = ["Fire Bolt", "Burning Hands", "Hold Person", "Misty Step", "Shocking Grasp", "Magic Missile", "Charm Person", "Mage Armor", "Fireball"];
  const samSheet = (level: number, metamagic: string[], scores = SCORES) => ({
    scores,
    proficiency: 2 + Math.floor((level - 1) / 4),
    vitals: vitals(40, { hitDice: { count: level, die: 6 } }),
    attacks: [sword],
    casting: { ability: "cha", level, slots: [4, 3, 2], spells: NAMES.map((name) => ({ name })) },
    character: { cls: "class:sorcerer", level, background: null, species: null, choices: { method: "own", scores, picks: metamagic.length > 0 ? { metamagic } : {} } },
  });
  const ready = async (level = 5, metamagic: string[] = [], more: { sarah?: Record<string, unknown> } = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    // Made anew: a test that gets ready twice plays another Sorcerer, and Metamagic options are not swapped between levels.
    setSheet(t.world, sam(), { ...samSheet(level, metamagic), remade: true });
    setSheet(t.world, sarah(), { scores: PLAIN, proficiency: 2, vitals: vitals(200, more.sarah ?? {}), attacks: [sword] });
    setSheet(t.world, walter(), { scores: PLAIN, proficiency: 2, vitals: vitals(200), attacks: [sword] });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const cast = (storyId: number, body: Record<string, unknown>): DiceRoll => castSpell(t.world, storyId, { personId: sam(), ...body }, quiet);
  const points = (storyId: number): number => {
    const uses = usesNow(t.world, storyId, sam())!;
    return leftOf(uses.resources, uses.state)["sorcery-points"] ?? 0;
  };
  const text = (storyId: number): string => t.world.listMessages(storyId).at(-1)!.text;
  const fight = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
  };
  const next = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "next" }, quiet);
  };
  const until = (storyId: number, who: number): void => {
    for (let i = 0; i < 6 && fightNow(t.world, storyId)!.turn !== who; i++) next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(who);
  };
  const said = (roll: DiceRoll): string[] => roll.cast?.own ?? [];
  const metaOf = (roll: DiceRoll) => (roll.cast?.meta ?? []).map((m) => [m.id, m.cost]);
  /** Dice that fall as listed, then 3s. */
  const dice = (...ns: number[]): void => {
    const left = [...ns];
    bookDice.die = () => left.shift() ?? 3;
  };

  it("counts the Sorcery Points, and refuses what the caster does not have", async () => {
    const storyId = await ready(5, ["quickened-spell", "subtle-spell"]);
    expect(points(storyId)).toBe(5);
    expect(() => cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["careful-spell"] })).toThrow("Sam Calloway does not have Careful Spell. Their Metamagic options are on their sheet.");
    const bolt = cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["subtle-spell"] });
    expect(metaOf(bolt)).toEqual([["subtle-spell", 1]]);
    expect(said(bolt)).toContain("Subtle Spell: cast without a word, a gesture or materials.");
    expect(bolt.use).toMatchObject({ action: "metamagic", spent: [{ id: "sorcery-points", by: 1 }], what: "Subtle Spell" });
    expect(text(storyId)).toContain("It is cast with no word spoken and no gesture made: nobody sees or hears the casting itself.");
    expect(points(storyId)).toBe(4);
    expect(() => cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["quickened-spell", "subtle-spell"] })).toThrow("One Metamagic option is the most one spell takes, with Empowered Spell besides.");
    cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["quickened-spell"] });
    cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["quickened-spell"] });
    expect(points(storyId)).toBe(0);
    expect(() => cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["subtle-spell"] })).toThrow("Subtle Spell costs 1 Sorcery Point, and Sam Calloway has 0.");
    // Nobody but a Sorcerer.
    setSheet(t.world, sarah(), { scores: PLAIN, proficiency: 2, vitals: vitals(200), casting: { ability: "int", level: 5, slots: [4, 3, 2], spells: [{ name: "Fire Bolt" }] }, character: { cls: "class:wizard", level: 5, background: null, species: null, choices: { method: "own", scores: PLAIN, picks: {} } } });
    expect(() => castSpell(t.world, storyId, { personId: sarah(), spell: "Fire Bolt", targets: [walter()], meta: ["subtle-spell"] }, quiet)).toThrow("Sarah has no Metamagic: it is a Sorcerer's, from level 2.");
  });

  it("Quickened Spell takes the Bonus Action, and keeps a spell of level 1 or higher out of the same turn", async () => {
    // Level 7: seven Sorcery Points, enough for three turns of it.
    const storyId = await ready(7);
    fight(storyId);
    until(storyId, sam());
    expect(() => cast(storyId, { spell: "Misty Step", meta: ["quickened-spell"] })).toThrow("Quickened Spell is for a spell that takes an action, and Misty Step takes a Bonus Action.");
    const quick = cast(storyId, { spell: "Burning Hands", targets: [sarah()], meta: ["quickened-spell"] });
    expect(quick.spends?.costs).toEqual(["bonus", "slot"]);
    expect(said(quick)).toContain("Quickened Spell: cast as a Bonus Action.");
    expect(points(storyId)).toBe(5);
    // Their action is still there, but not for a spell of level 1 or higher.
    expect(() => cast(storyId, { spell: "Magic Missile", targets: [sarah()] })).toThrow("Sam Calloway quickened a spell this turn, and no spell of level 1 or higher is cast in the same turn after that. A cantrip still is.");
    const bolt = cast(storyId, { spell: "Fire Bolt", targets: [sarah()] });
    expect(bolt.spends?.costs).toEqual(["magic"]);
    // The other way round: after a spell of level 1 or higher, none is quickened.
    until(storyId, sarah());
    until(storyId, sam());
    cast(storyId, { spell: "Magic Missile", targets: [sarah()] });
    expect(() => cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["quickened-spell"] })).toThrow("Sam Calloway has cast a spell of level 1 or higher this turn, and Quickened Spell is not for a spell after that.");
    // A cantrip quickened leaves the action for a weapon, and a second Bonus Action is not there.
    until(storyId, sarah());
    until(storyId, sam());
    expect(cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["quickened-spell"] }).spends?.costs).toEqual(["bonus"]);
    expect(attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Longsword" }, quiet).attack).toBeDefined();
    expect(() => cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["quickened-spell"] })).toThrow(/Bonus Action/);
  });

  it("Twinned Spell reaches one creature more", async () => {
    const storyId = await ready();
    bookDice.d20 = () => 2;
    expect(() => cast(storyId, { spell: "Hold Person", targets: [sarah(), walter()] })).toThrow("Hold Person is for one creature with a level 2 spell slot.");
    expect(() => cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["twinned-spell"] })).toThrow("Twinned Spell is for a spell that a higher spell slot lets reach one more creature, and Fire Bolt is not one.");
    const held = cast(storyId, { spell: "Hold Person", targets: [sarah(), walter()], meta: ["twinned-spell"] });
    expect(held.cast!.results.map((r) => r.save?.success)).toEqual([false, false]);
    expect(held.cast!.slot).toBe(2);
    expect(said(held)).toContain("Twinned Spell: it counts as cast one level higher, and reaches one more creature.");
    expect(points(storyId)).toBe(4);
    expect(() => cast(storyId, { spell: "Hold Person", targets: [sarah(), walter(), sam()], meta: ["twinned-spell"] })).toThrow("Hold Person is for at most 2 creatures with a level 2 spell slot, twinned.");
  });

  it("Careful Spell lets those chosen succeed without a roll and take no damage", async () => {
    const storyId = await ready();
    bookDice.d20 = () => 2;
    expect(() => cast(storyId, { spell: "Burning Hands", targets: [sarah(), walter()], meta: ["careful-spell"] })).toThrow("Say whom Careful Spell keeps safe: up to 3 of those Burning Hands is cast at.");
    expect(() => cast(storyId, { spell: "Burning Hands", targets: [walter()], meta: ["careful-spell"], careful: [sarah()] })).toThrow("Careful Spell keeps safe only those Burning Hands is cast at.");
    const burn = cast(storyId, { spell: "Burning Hands", targets: [sarah(), walter()], meta: ["careful-spell"], careful: [sarah()] });
    const [safe, burnt] = burn.cast!.results;
    expect(safe!.save).toMatchObject({ dice: [], success: true });
    expect(safe!.save!.because).toContain("Careful Spell: they succeed without a roll, and take no damage.");
    expect(safe!.damage).toEqual([]);
    expect(safe!.book).toBeUndefined();
    // Walter fails: 3d6, a 3 on each.
    expect(burnt!.save!.success).toBe(false);
    expect(burnt!.book).toMatchObject({ type: "damage", taken: 9 });
    expect(burn.cast!.meta).toEqual([{ id: "careful-spell", name: "Careful Spell", cost: 1, says: "Careful Spell: Sarah succeeds on the saving throw without a roll, and takes no damage.", on: [sarah()] }]);
    expect(text(storyId)).toContain("Saving throw for Sarah, Dexterity, against Burning Hands: succeeded without a roll.");
    // As many as their Charisma modifier, 3.
    setSheet(t.world, sam(), samSheet(5, [], { ...SCORES, cha: 12 }));
    expect(() => cast(storyId, { spell: "Burning Hands", targets: [sarah(), walter()], meta: ["careful-spell"], careful: [sarah(), walter()] })).toThrow("Careful Spell keeps one creature safe: Sam Calloway's Charisma modifier, and at least one.");
  });

  it("Heightened Spell gives one target Disadvantage, on the saving throws it makes again as well", async () => {
    const storyId = await ready();
    fight(storyId);
    until(storyId, sam());
    bookDice.d20 = () => 2;
    expect(() => cast(storyId, { spell: "Burning Hands", targets: [sarah(), walter()], meta: ["heightened-spell"] })).toThrow("Say which one of those Burning Hands is cast at has Disadvantage on the saving throw.");
    const held = cast(storyId, { spell: "Hold Person", targets: [sarah()], meta: ["heightened-spell"] });
    const save = held.cast!.results[0]!.save!;
    expect(save.mode).toBe("disadvantage");
    expect(save.because).toContain("Heightened Spell: Disadvantage on saving throws against Hold Person.");
    expect(save.dice).toHaveLength(2);
    expect(held.cast!.meta).toEqual([{ id: "heightened-spell", name: "Heightened Spell", cost: 2, says: "Heightened Spell: Sarah has Disadvantage on saving throws against it.", on: [sarah()] }]);
    expect(points(storyId)).toBe(3);
    expect(lastingNow(t.world, storyId).find((g) => g.personId === sarah() && g.what === "paralyzed")?.save).toEqual({ ability: "wis", dc: 14, worse: true });
    // As Sarah's turn ends she makes it again, with Disadvantage.
    until(storyId, sarah());
    next(storyId);
    const again = t.world
      .listMessages(storyId)
      .map((m) => (m.kind === "dice" && m.data ? (JSON.parse(m.data) as DiceRoll) : null))
      .filter((d) => d?.check?.kind === "save" && d.check.personId === sarah())
      .at(-1)!;
    expect(again.check!.mode).toBe("disadvantage");
    expect(again.check!.because).toContain("Heightened Spell: Disadvantage on saving throws against Hold Person.");
    // A spell that is not heightened leaves a plain saving throw.
    until(storyId, sam());
    const plain = cast(storyId, { spell: "Hold Person", targets: [walter()] });
    expect(plain.cast!.results[0]!.save!.mode).toBe("normal");
    expect(lastingNow(t.world, storyId).find((g) => g.personId === walter() && g.what === "paralyzed")?.save).toEqual({ ability: "wis", dc: 14 });
  });

  it("Transmuted Spell changes the damage type, which decides what an Immunity does", async () => {
    const storyId = await ready(5, [], { sarah: { immune: ["Fire"] } });
    bookDice.d20 = () => 2;
    expect(() => cast(storyId, { spell: "Burning Hands", targets: [sarah()], meta: ["transmuted-spell"] })).toThrow("Say which damage type Transmuted Spell makes it: Acid, Cold, Fire, Lightning, Poison or Thunder.");
    expect(() => cast(storyId, { spell: "Burning Hands", targets: [sarah()], meta: ["transmuted-spell"], transmuted: "Fire" })).toThrow("Burning Hands deals Fire damage already.");
    expect(() => cast(storyId, { spell: "Burning Hands", targets: [sarah()], meta: ["transmuted-spell"], transmuted: "Force" })).toThrow("Say which damage type Transmuted Spell makes it");
    expect(() => cast(storyId, { spell: "Magic Missile", targets: [sarah()], meta: ["transmuted-spell"], transmuted: "Cold" })).toThrow("the app rolls none of those for Magic Missile");
    const fire = cast(storyId, { spell: "Burning Hands", targets: [sarah()] });
    expect(fire.cast!.results[0]!.book).toMatchObject({ type: "damage", taken: 0 });
    const cold = cast(storyId, { spell: "Burning Hands", targets: [sarah()], meta: ["transmuted-spell"], transmuted: "cold" });
    expect(cold.cast!.rolled.map((d) => d.kind)).toEqual(["Cold"]);
    expect(cold.cast!.results[0]!.book).toMatchObject({ type: "damage", kind: "Cold", taken: 9 });
    expect(cold.cast!.meta).toEqual([{ id: "transmuted-spell", name: "Transmuted Spell", cost: 1, says: "Transmuted Spell: its Fire damage is Cold damage.", kind: "Cold" }]);
  });

  it("Empowered Spell rolls low dice again, and costs nothing when none is low", async () => {
    const storyId = await ready();
    bookDice.d20 = () => 2;
    // Burning Hands, 3d6: a 1, a 6 and a 2. The 1 and the 2 are rolled again, a 5 each.
    dice(1, 6, 2, 5, 5);
    const low = cast(storyId, { spell: "Burning Hands", targets: [sarah()], meta: ["empowered-spell"] });
    expect(low.cast!.rolled[0]).toMatchObject({ dice: [5, 6, 5], total: 16 });
    expect(low.cast!.results[0]!.book).toMatchObject({ type: "damage", taken: 16 });
    expect(low.cast!.meta).toEqual([{ id: "empowered-spell", name: "Empowered Spell", cost: 1, says: "Empowered Spell: 2 damage dice rolled again, a 1 now a 5 and a 2 now a 5." }]);
    expect(points(storyId)).toBe(4);
    // Nothing below the average of 3.5: no die is rolled again, and no point is spent.
    dice(4, 5, 6);
    const high = cast(storyId, { spell: "Burning Hands", targets: [sarah()], meta: ["empowered-spell"] });
    expect(high.cast!.rolled[0]).toMatchObject({ dice: [4, 5, 6], total: 15 });
    expect(high.cast!.meta).toBeUndefined();
    expect(high.use).toBeUndefined();
    expect(said(high)).toContain("Empowered Spell: no damage die came out below its average, so none was rolled again and no Sorcery Point was spent for it.");
    expect(points(storyId)).toBe(4);
    // It goes with another option, and with an attack roll's damage: Fire Bolt at level 5 is 2d10.
    bookDice.d20 = () => 15;
    dice(2, 9, 8);
    const bolt = cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["distant-spell", "empowered-spell"] });
    expect(bolt.cast!.results[0]!.damage[0]).toMatchObject({ dice: [8, 9], total: 17 });
    expect(metaOf(bolt)).toEqual([
      ["distant-spell", 1],
      ["empowered-spell", 1],
    ]);
    expect(said(bolt)).toContain("Distant Spell: its range is 240 feet in place of 120 feet.");
    expect(points(storyId)).toBe(2);
  });

  it("Extended Spell gives Advantage on keeping the spell, and what it leaves lasts the fight", async () => {
    const storyId = await ready();
    fight(storyId);
    until(storyId, sam());
    expect(() => cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["extended-spell"] })).toThrow("Extended Spell is for a spell that lasts a minute or longer and less than 24 hours, and Fire Bolt has a duration of Instantaneous.");
    bookDice.d20 = () => 2;
    const held = cast(storyId, { spell: "Hold Person", targets: [sarah()], meta: ["extended-spell"] });
    expect(said(held)).toContain("Extended Spell: it lasts up to 2 minutes in place of up to 1 minute, and they have Advantage on saving throws to keep their Concentration on it.");
    expect(heldNow(t.world, storyId)).toEqual([{ by: sam(), spell: "Hold Person", on: [sarah()], choice: "", slot: 2, extended: true }]);
    expect(lastingNow(t.world, storyId).find((g) => g.personId === sarah() && g.what === "paralyzed")?.until).toBe("fight");
    bookDice.d20 = () => 15;
    const hit = changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 6 }, quiet);
    expect(hit.held).toMatchObject({ spell: "Hold Person", mode: "advantage", kept: true });
    expect(hit.held!.because).toContain("Extended Spell: Advantage on saving throws to keep Concentration on Hold Person.");
    // A spell that was not extended is kept with a plain roll, and lasts its minute.
    castSpell(t.world, storyId, { personId: sam(), stop: true }, quiet);
    until(storyId, sarah());
    until(storyId, sam());
    bookDice.d20 = () => 2;
    cast(storyId, { spell: "Hold Person", targets: [walter()] });
    expect(lastingNow(t.world, storyId).find((g) => g.personId === walter() && g.what === "paralyzed")?.until).toBe("minute");
    bookDice.d20 = () => 15;
    expect(changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 6 }, quiet).held).toMatchObject({ mode: "normal" });
  });

  it("two options change one spell while Innate Sorcery is on, from level 7", async () => {
    const storyId = await ready(7);
    bookDice.d20 = () => 2;
    expect(() => cast(storyId, { spell: "Hold Person", targets: [sarah()], meta: ["distant-spell", "subtle-spell"] })).toThrow("One Metamagic option is the most one spell takes, with Empowered Spell besides; two while Innate Sorcery is on.");
    useFeature(t.world, storyId, { personId: sam(), action: "innate-sorcery" }, quiet);
    const both = cast(storyId, { spell: "Burning Hands", targets: [sarah()], meta: ["heightened-spell", "subtle-spell"] });
    expect(metaOf(both)).toEqual([
      ["heightened-spell", 2],
      ["subtle-spell", 1],
    ]);
    expect(both.use).toMatchObject({ spent: [{ id: "sorcery-points", by: 3 }], what: "Heightened Spell, Subtle Spell" });
    expect(points(storyId)).toBe(4);
    expect(() => cast(storyId, { spell: "Hold Person", targets: [sarah()], meta: ["heightened-spell", "subtle-spell", "distant-spell"] })).toThrow("Two Metamagic options are the most one spell takes, with Empowered Spell besides.");
    expect(castingView(t.world, storyId).find((c) => c.personId === sam())!.meta).toMatchObject({ points: 4, most: 2, careful: 3 });
  });

  it("Arcane Apotheosis leaves the dearest option unpaid, once a turn while Innate Sorcery is on", async () => {
    const storyId = await ready(20);
    fight(storyId);
    until(storyId, sam());
    bookDice.d20 = () => 2;
    expect(points(storyId)).toBe(20);
    // Innate Sorcery is off: every option is paid for.
    expect(metaOf(cast(storyId, { spell: "Fire Bolt", targets: [sarah()], meta: ["subtle-spell"] }))).toEqual([["subtle-spell", 1]]);
    expect(points(storyId)).toBe(19);
    until(storyId, sarah());
    until(storyId, sam());
    useFeature(t.world, storyId, { personId: sam(), action: "innate-sorcery" }, quiet);
    // Two options, the dearer one for nothing.
    const free = cast(storyId, { spell: "Hold Person", targets: [sarah()], meta: ["subtle-spell", "heightened-spell"] });
    expect(free.cast!.meta).toMatchObject([
      { id: "subtle-spell", cost: 1 },
      { id: "heightened-spell", cost: 0, free: true, says: "Heightened Spell: Sarah has Disadvantage on saving throws against it. Arcane Apotheosis: no Sorcery Points for it." },
    ]);
    expect(free.use).toMatchObject({ spent: [{ id: "sorcery-points", by: 1 }] });
    expect(points(storyId)).toBe(18);
    // Their next turn: one option is free again, and a casting with only that one spends nothing.
    until(storyId, sarah());
    until(storyId, sam());
    const mine = () => castingView(t.world, storyId).find((c) => c.personId === sam())!.meta!;
    expect(mine()).toMatchObject({ points: 18, most: 2, free: true });
    const quick = cast(storyId, { spell: "Fire Bolt", targets: [walter()], meta: ["quickened-spell"] });
    expect(quick.cast!.meta).toMatchObject([{ id: "quickened-spell", cost: 0, free: true }]);
    expect(quick.use).toBeUndefined();
    expect(points(storyId)).toBe(18);
    // The same turn: the next option is paid for.
    expect(mine().free).toBeUndefined();
    expect(metaOf(cast(storyId, { spell: "Fire Bolt", targets: [walter()], meta: ["subtle-spell"] }))).toEqual([["subtle-spell", 1]]);
    expect(points(storyId)).toBe(17);
  });

  it("Seeking Spell is offered when a spell's attack roll misses, and the roll is made again", async () => {
    const storyId = await ready(5, ["seeking-spell", "subtle-spell"]);
    bookDice.d20 = () => 2;
    const miss = cast(storyId, { spell: "Fire Bolt", targets: [sarah()] });
    expect(miss.cast!.results[0]!.attack!.hit).toBe(false);
    const offers = mendView(t.world, storyId);
    expect(offers).toMatchObject([{ personId: sam(), how: "seeking-spell", label: "Seeking Spell: roll it again, for 1 Sorcery Point", words: "Sam Calloway's attack roll missed by 5." }]);
    bookDice.d20 = () => 18;
    mendRoll(t.world, storyId, { messageId: offers[0]!.messageId, personId: sam(), how: "seeking-spell" }, quiet);
    const now = JSON.parse(t.world.listMessages(storyId).at(-1)!.data!) as DiceRoll;
    expect(now.cast!.results[0]!.attack).toMatchObject({ hit: true, dice: [18] });
    // Fire Bolt at level 5: 2d10, a 3 on each.
    expect(now.cast!.results[0]!.book).toMatchObject({ type: "damage", taken: 6 });
    expect(now.mended).toMatchObject({ how: "seeking-spell", anew: true, made: true, spent: { id: "sorcery-points", by: 1 } });
    expect(text(storyId)).toContain("Seeking Spell: Sam Calloway makes the attack roll again, and it hits after all.");
    expect(points(storyId)).toBe(4);
    // Mended once, the line stands.
    expect(mendView(t.world, storyId)).toEqual([]);
    // A weapon's miss is no spell's.
    bookDice.d20 = () => 2;
    expect(attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Longsword" }, quiet).attack!.hit).toBe(false);
    expect(mendView(t.world, storyId)).toEqual([]);
    // Someone who did not choose it is offered nothing.
    const other = await ready(5, ["subtle-spell", "careful-spell"]);
    bookDice.d20 = () => 2;
    castSpell(t.world, other, { personId: sam(), spell: "Fire Bolt", targets: [sarah()] }, quiet);
    expect(mendView(t.world, other)).toEqual([]);
  });

  it("tells the page which options a caster has and which spells each one fits", async () => {
    const storyId = await ready(5, ["quickened-spell", "twinned-spell"]);
    const view = castingView(t.world, storyId).find((c) => c.personId === sam())!;
    expect(view.meta).toEqual({
      options: [
        { id: "quickened-spell", name: "Quickened Spell", cost: 2, does: METAMAGIC.find((m) => m.id === "quickened-spell")!.does },
        { id: "twinned-spell", name: "Twinned Spell", cost: 1, does: METAMAGIC.find((m) => m.id === "twinned-spell")!.does },
      ],
      points: 5,
      most: 1,
      careful: 3,
    });
    const unfit = (name: string) => view.spells.find((s) => s.name === name)!.unfit;
    expect(unfit("Hold Person")).toBeUndefined();
    expect(unfit("Fire Bolt")).toEqual({ "twinned-spell": "Twinned Spell is for a spell that a higher spell slot lets reach one more creature, and Fire Bolt is not one." });
    expect(Object.keys(unfit("Misty Step")!)).toEqual(["quickened-spell", "twinned-spell"]);
    // Nobody else is told anything of it.
    expect(castingView(t.world, storyId).filter((c) => c.personId !== sam() && c.meta)).toEqual([]);
    expect(standingIn(t.world, storyId, sam()).standing.hp).toBe(40);
  });
});
