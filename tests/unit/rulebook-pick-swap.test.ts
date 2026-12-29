// The choices a class has someone make change only when the book lets them: one with a new level for a Fighter's
// Fighting Style, Metamagic, Eldritch Invocations, Mystic Arcanum and Magical Discoveries; after a Long Rest for the
// forms of Wild Shape, a land and Spell Mastery; after a Short or a Long Rest for Hunter's Prey and Defensive
// Tactics; and never for a choice the book gives no way to change. Each is held against the rule book's own
// sentence, then played on a sheet of a world.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArmorEntry, ClassEntry, RuleBlock, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { characterOf, readCharacter, withPicks } from "../../src/shared/rulebook-levels.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook } from "../../src/shared/rulebook-maker.ts";
import { PICK_IDS, type PickId, type Picks } from "../../src/shared/rulebook-picks.ts";
import { PICK_GROUPS, askedFor, canUntick, pickGroup, pickHold, pickSwapProblem, pickSwaps, pickTimes, pickWhen, type PickAsked, type PickSwapAsk } from "../../src/shared/rulebook-pick-swap.ts";
import { formsFor } from "../../src/shared/rulebook-shape.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { keptSheet, setSetting, setSheet, worldView } from "../../src/server/rulebook/light.ts";
import { lastRests } from "../../src/server/rulebook/longrest.ts";
import { askedOf } from "../../src/server/rulebook/pickswap.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { hoursLater, makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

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

const MONDAY = "2026-01-05T08:00:00.000Z";
const TUESDAY = "2026-01-06T08:00:00.000Z";

describe("the book's words", () => {
  it("let one be replaced with a new level", () => {
    expect(words("classes/fighter/fighter-class-features/level-1-fighting-style")).toContain("Whenever you gain a Fighter level, you can replace the feat you chose with a different Fighting Style feat.");
    expect(words("classes/sorcerer/sorcerer-class-features/level-2-metamagic")).toContain("Whenever you gain a Sorcerer level, you can replace one of your Metamagic options with one you don't know.");
    expect(words("classes/warlock/warlock-class-features/level-1-eldritch-invocations")).toContain(
      "Whenever you gain a Warlock level, you can replace one of your invocations with another one for which you qualify. You can't replace an invocation if it's a prerequisite for another invocation that you have.",
    );
    expect(words("classes/warlock/warlock-class-features/level-11-mystic-arcanum")).toContain("Whenever you gain a Warlock level, you can replace one of your arcanum spells with another Warlock spell of the same level.");
    expect(words("classes/bard/bard-subclass-college-of-lore/level-6-magical-discoveries")).toContain("whenever you gain a Bard level, you can replace one of the spells with another spell that meets these requirements.");
    expect(words("classes/paladin/paladin-class-features/level-2-fighting-style")).toContain("Whenever you gain a Paladin level, you can replace one of these cantrips with another Cleric cantrip.");
    expect(words("classes/ranger/ranger-class-features/level-2-fighting-style")).toContain("Whenever you gain a Ranger level, you can replace one of these cantrips with another Druid cantrip.");
    for (const id of ["metamagic", "invocations", "discoveries", "style-cantrips", "arcanum-6", "arcanum-7", "arcanum-8", "arcanum-9"] as const) expect(pickWhen("sorcerer", id), id).toBe("level-one");
    expect(pickWhen("class:fighter", "style")).toBe("level-one");
  });

  it("let some change after a rest", () => {
    expect(words("classes/druid/druid-class-features/level-2-wild-shape")).toContain("Whenever you finish a Long Rest, you can replace one of your known forms with another eligible form.");
    expect(words("classes/wizard/wizard-class-features/level-18-spell-mastery")).toContain("Whenever you finish a Long Rest, you can study your spellbook and replace one of those spells with an eligible spell of the same level from the book.");
    expect(words("classes/druid/druid-subclass-circle-of-the-land/level-3-circle-of-the-land-spells")).toContain("Whenever you finish a Long Rest, choose one type of land: arid, polar, temperate, or tropical.");
    for (const section of ["classes/ranger/ranger-subclass-hunter/level-3-hunters-prey", "classes/ranger/ranger-subclass-hunter/level-7-defensive-tactics"]) {
      expect(words(section), section).toContain("Whenever you finish a Short or Long Rest, you can replace the chosen option with the other one.");
    }
    expect([pickWhen("druid", "forms"), pickWhen("wizard", "mastery-1"), pickWhen("wizard", "mastery-2")]).toEqual(["rest-one", "rest-one", "rest-one"]);
    expect([pickWhen("druid", "land"), pickWhen("ranger", "prey"), pickWhen("ranger", "tactics")]).toEqual(["rest-any", "short-any", "short-any"]);
  });

  it("have no sentence that changes the others", () => {
    const fixed: [PickId, string, string][] = [
      ["order", "cleric", "classes/cleric/cleric-class-features/level-1-divine-order"],
      ["order", "druid", "classes/druid/druid-class-features/level-1-primal-order"],
      ["style", "paladin", "classes/paladin/paladin-class-features/level-2-fighting-style"],
      ["style", "ranger", "classes/ranger/ranger-class-features/level-2-fighting-style"],
      ["lore-skills", "bard", "classes/bard/bard-subclass-college-of-lore/level-3-bonus-proficiencies"],
      ["blessed-strikes", "cleric", "classes/cleric/cleric-class-features/level-7-blessed-strikes"],
      ["elemental-fury", "druid", "classes/druid/druid-class-features/level-7-elemental-fury"],
      ["affinity", "sorcerer", "classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-6-elemental-affinity"],
      ["signature", "wizard", "classes/wizard/wizard-class-features/level-20-signature-spells"],
    ];
    for (const [id, cls, section] of fixed) {
      // A Paladin's and a Ranger's sentence is about the cantrips of Blessed and Druidic Warrior, not the feat.
      expect(words(section), section).not.toMatch(/replace the feat|replace the chosen|choose (one|a different) .* again|Whenever you finish/);
      expect(pickWhen(cls, id), `${cls} ${id}`).toBe("never");
    }
    // Every choice has a rule, but the weapons they have the mastery of, which have their own, and a Warlock's pact
    // weapon with the damage it deals, which the book lets change at any time.
    for (const id of PICK_IDS) expect(pickWhen("fighter", id) === undefined, id).toBe(["masteries", "pact-weapon", "pact-damage"].includes(id));
    expect(PICK_GROUPS).toContain("arcanum");
    expect([pickGroup("arcanum-6"), pickGroup("arcanum-9"), pickGroup("mastery-1"), pickGroup("mastery-2"), pickGroup("forms")]).toEqual(["arcanum", "arcanum", "spell-mastery", "spell-mastery", "forms"]);
  });
});

describe("changing them", () => {
  const asked = (...ids: [PickId, string][]): PickAsked[] => ids.map(([id, feature]) => ({ id, feature, names: { a: "Alpha", b: "Beta", c: "Gamma", d: "Delta" } }));
  const ask = (cls: string, saved: Picks, next: Picks, list: PickAsked[], more: Partial<PickSwapAsk> = {}): PickSwapAsk => ({ cls, from: 3, to: 3, saved, next, asked: list, ...more });

  it("counts what may be taken off", () => {
    expect(pickSwaps("never", 2, 5, { long: TUESDAY, any: TUESDAY }, MONDAY)).toBe(0);
    expect(pickSwaps("level-one", 2, 0, { long: TUESDAY }, MONDAY)).toBe(0);
    expect(pickSwaps("level-one", 2, 1, {}, undefined)).toBe(1);
    expect(pickSwaps("rest-one", 4, 1, {}, undefined)).toBe(0);
    expect(pickSwaps("rest-one", 4, 0, { long: TUESDAY }, MONDAY)).toBe(1);
    expect(pickSwaps("rest-one", 4, 0, { long: MONDAY }, TUESDAY)).toBe(0);
    expect(pickSwaps("rest-any", 1, 0, { long: TUESDAY }, MONDAY)).toBe(1);
    // A Short Rest counts for Hunter's Prey, and for nothing that asks for a Long Rest.
    expect(pickSwaps("short-any", 1, 0, { any: TUESDAY }, MONDAY)).toBe(1);
    expect(pickSwaps("rest-any", 1, 0, { any: TUESDAY }, MONDAY)).toBe(0);
    expect(pickSwaps(undefined, 3, 0, {}, undefined)).toBe(3);
  });

  it("is free for a place still open, and for a question that is no longer asked", () => {
    const meta = asked(["metamagic", "Metamagic"]);
    expect(pickSwapProblem(ask("sorcerer", {}, { metamagic: ["a", "b"] }, meta))).toBe("");
    expect(pickSwapProblem(ask("sorcerer", { metamagic: ["a"] }, { metamagic: ["a", "b"] }, meta))).toBe("");
    // Their subclass is another now: the question about its damage type went away, and nothing was replaced.
    expect(pickSwapProblem(ask("sorcerer", { metamagic: ["a"], affinity: ["a"] }, { metamagic: ["a"] }, meta))).toBe("");
    // The weapons they have the mastery of are another rule's.
    expect(pickSwapProblem(ask("fighter", { masteries: ["a"] }, { masteries: ["b"] }, asked(["masteries", "Weapon Mastery"])))).toBe("");
  });

  it("replaces one with a new level, and none between levels", () => {
    const meta = asked(["metamagic", "Metamagic"]);
    expect(pickSwapProblem(ask("sorcerer", { metamagic: ["a", "b"] }, { metamagic: ["c", "b"] }, meta, { rested: { long: TUESDAY, any: TUESDAY } }))).toBe(
      "Metamagic: one choice is replaced when they gain a level, and not between levels. Alpha stays until then.",
    );
    expect(pickSwapProblem(ask("sorcerer", { metamagic: ["a", "b"] }, { metamagic: ["c", "b"] }, meta, { to: 4 }))).toBe("");
    expect(pickSwapProblem(ask("sorcerer", { metamagic: ["a", "b"] }, { metamagic: ["c", "d"] }, meta, { to: 4 }))).toBe("Metamagic: a new level lets one choice be replaced, and not more. Alpha and Beta were taken off.");
    // Two levels in one save allow two.
    expect(pickSwapProblem(ask("sorcerer", { metamagic: ["a", "b"] }, { metamagic: ["c", "d"] }, meta, { to: 5 }))).toBe("");
    // A Fighter's style goes by the level; a Paladin's does not change at all.
    const style = asked(["style", "Fighting Style"]);
    expect(pickSwapProblem(ask("fighter", { style: ["a"] }, { style: ["b"] }, style, { to: 4 }))).toBe("");
    expect(pickSwapProblem(ask("paladin", { style: ["a"] }, { style: ["b"] }, style, { to: 4 }))).toBe("Fighting Style is chosen once, and the rule book has no way to change it. Alpha stays.");
  });

  it("shares one replacement among the arcanum spells", () => {
    const arcana = asked(["arcanum-6", "Mystic Arcanum"], ["arcanum-7", "Mystic Arcanum"]);
    const saved: Picks = { "arcanum-6": ["a"], "arcanum-7": ["b"] };
    expect(pickSwapProblem(ask("warlock", saved, { "arcanum-6": ["c"], "arcanum-7": ["b"] }, arcana, { from: 13, to: 14 }))).toBe("");
    expect(pickSwapProblem(ask("warlock", saved, { "arcanum-6": ["c"], "arcanum-7": ["d"] }, arcana, { from: 13, to: 14 }))).toBe(
      "Mystic Arcanum: a new level lets one choice be replaced, and not more. Alpha and Beta were taken off.",
    );
  });

  it("keeps an invocation that another one asks for", () => {
    const list: PickAsked[] = [{ id: "invocations", feature: "Eldritch Invocations", names: { a: "Alpha", b: "Beta", c: "Gamma" }, needs: { b: "a" } }];
    // Beta asks for Alpha: Alpha stays while Beta does, new level or not. Beta itself can go, and so can both in two levels.
    expect(pickSwapProblem(ask("warlock", { invocations: ["a", "b"] }, { invocations: ["c", "b"] }, list, { to: 4 }))).toBe("Eldritch Invocations: Alpha cannot be replaced while they have Beta, which asks for it.");
    expect(pickSwapProblem(ask("warlock", { invocations: ["a", "b"] }, { invocations: ["a", "c"] }, list, { to: 4 }))).toBe("");
    expect(pickSwapProblem(ask("warlock", { invocations: ["a", "b"] }, { invocations: ["c"] }, list, { to: 5 }))).toBe("");
  });

  it("holds a choice the book never changes", () => {
    expect(pickSwapProblem(ask("cleric", { order: ["a"] }, { order: ["b"] }, asked(["order", "Divine Order"]), { to: 9, rested: { long: TUESDAY, any: TUESDAY } }))).toBe(
      "Divine Order is chosen once, and the rule book has no way to change it. Alpha stays.",
    );
  });

  it("goes by the rest for forms, a land and Hunter's Prey", () => {
    const forms = asked(["forms", "Wild Shape"]);
    const swap = ask("druid", { forms: ["a", "b"] }, { forms: ["c", "b"] }, forms);
    expect(pickSwapProblem(swap)).toBe("Wild Shape: one choice is replaced when they finish a Long Rest. Alpha stays until then.");
    expect(pickSwapProblem({ ...swap, to: 4 })).not.toBe("");
    expect(pickSwapProblem({ ...swap, rested: { long: MONDAY, any: TUESDAY }, at: { forms: MONDAY } })).toMatch(/, and they have finished none since the last one was replaced\. /);
    expect(pickSwapProblem({ ...swap, rested: { long: TUESDAY }, at: { forms: MONDAY } })).toBe("");
    expect(pickSwapProblem({ ...ask("druid", { forms: ["a", "b"] }, { forms: ["c", "d"] }, forms), rested: { long: TUESDAY }, at: { forms: MONDAY } })).toBe(
      "Wild Shape: a Long Rest lets one choice be replaced, and not more. Alpha and Beta were taken off.",
    );
    const land = ask("druid", { land: ["a"] }, { land: ["b"] }, asked(["land", "Circle of the Land Spells"]));
    expect(pickSwapProblem({ ...land, rested: { any: TUESDAY } })).toBe("Circle of the Land Spells is chosen again when they finish a Long Rest. Alpha stays until then.");
    expect(pickSwapProblem({ ...land, rested: { long: TUESDAY, any: TUESDAY } })).toBe("");
    const prey = ask("ranger", { prey: ["a"] }, { prey: ["b"] }, asked(["prey", "Hunter's Prey"]));
    expect(pickSwapProblem({ ...prey, at: { prey: TUESDAY }, rested: { any: MONDAY } })).toBe(
      "Hunter's Prey is chosen again when they finish a Short or a Long Rest, and they have finished none since it was last chosen. Alpha stays until then.",
    );
    expect(pickSwapProblem({ ...prey, at: { prey: MONDAY }, rested: { any: TUESDAY } })).toBe("");
  });

  it("keeps when a choice that goes by a rest last changed", () => {
    const list = asked(["forms", "Wild Shape"], ["metamagic", "Metamagic"], ["mastery-1", "Spell Mastery"], ["mastery-2", "Spell Mastery"]);
    // The first answers set the time, and so does taking one off; adding to an open place does not. A choice that goes by the level keeps none.
    expect(pickTimes("druid", undefined, { forms: ["a"], metamagic: ["a"] }, list, undefined, TUESDAY)).toEqual({ forms: TUESDAY });
    expect(pickTimes("druid", { forms: ["a"] }, { forms: ["a", "b"] }, list, { forms: MONDAY }, TUESDAY)).toEqual({ forms: MONDAY });
    expect(pickTimes("druid", { forms: ["a"] }, { forms: ["b"] }, list, { forms: MONDAY }, TUESDAY)).toEqual({ forms: TUESDAY });
    expect(pickTimes("wizard", { "mastery-1": ["a"], "mastery-2": ["b"] }, { "mastery-1": ["a"], "mastery-2": ["c"] }, list, { "spell-mastery": MONDAY }, TUESDAY)).toEqual({ "spell-mastery": TUESDAY });
    expect(pickTimes("druid", {}, {}, list, undefined, TUESDAY)).toEqual({});
    expect(readCharacter({ cls: "class:druid", level: 2, pickedAt: { forms: MONDAY, nonsense: MONDAY, land: "long ago" } }).character?.pickedAt).toEqual({ forms: MONDAY });
    expect(readCharacter({ cls: "class:druid", level: 2, pickedAt: { land: "long ago" } }).character).not.toHaveProperty("pickedAt");
  });

  it("tells the questions of a new level what can be unticked", () => {
    const saved: Picks = { metamagic: ["a", "b"], affinity: ["c"] };
    const hold = pickHold("sorcerer", saved, ["metamagic", "affinity"], {}, undefined)!;
    expect(hold.says).toEqual({ metamagic: "One that is saved can be replaced when they gain a level.", affinity: "Chosen once: it stays as saved." });
    expect(hold.saysRising).toEqual({ metamagic: "With the new level, one that is saved can be replaced.", affinity: "Chosen once: it stays as saved." });
    expect([canUntick(hold, "now", saved, "metamagic", "a"), canUntick(hold, "rising", saved, "metamagic", "a"), canUntick(hold, "rising", saved, "affinity", "c")]).toEqual([false, true, false]);
    // One gone with the new level: the other stays. One that is not saved yet can always go.
    expect(canUntick(hold, "rising", { metamagic: ["b", "d"] }, "metamagic", "b")).toBe(false);
    expect(canUntick(hold, "rising", { metamagic: ["b", "d"] }, "metamagic", "d")).toBe(true);
    expect(canUntick(undefined, "rising", saved, "metamagic", "a")).toBe(true);

    // One arcanum spell replaced holds the others.
    const arcana = pickHold("warlock", { "arcanum-6": ["a"], "arcanum-7": ["b"] }, ["arcanum-6", "arcanum-7"], {}, undefined)!;
    expect(canUntick(arcana, "rising", { "arcanum-6": ["a"], "arcanum-7": ["b"] }, "arcanum-7", "b")).toBe(true);
    expect(canUntick(arcana, "rising", { "arcanum-6": ["c"], "arcanum-7": ["b"] }, "arcanum-7", "b")).toBe(false);

    const druid = pickHold("druid", { forms: ["a", "b"], land: ["c"] }, ["forms", "land"], { long: TUESDAY, any: TUESDAY }, { forms: MONDAY, land: TUESDAY })!;
    expect(druid.saysRising).toEqual({ forms: "They have finished a Long Rest: one that is saved can be replaced.", land: "It stays as saved until they finish a Long Rest." });
    const prey = pickHold("ranger", { prey: ["a"] }, ["prey"], { any: TUESDAY }, { prey: MONDAY })!;
    expect([prey.says.prey, pickHold("ranger", { prey: ["a"] }, ["prey"], {}, undefined)!.says.prey]).toEqual(["They have finished a rest: it can be changed.", "It stays as saved until they finish a Short or a Long Rest."]);
    // A single answer that goes by the level is "it".
    expect(pickHold("fighter", { style: ["a"] }, ["style"], {}, undefined)!.saysRising.style).toBe("With the new level, it can be replaced.");
    // Nothing saved, nothing held; the weapons are not this rule's.
    expect(pickHold("fighter", { masteries: ["a"] }, ["masteries", "style"], {}, undefined)).toBeUndefined();
  });
});

describe("other answers on a sheet, between levels", () => {
  const tables: MakerBook = { armor: book.ofKind("armor") as ArmorEntry[], weapons: book.ofKind("weapon") as WeaponEntry[], spells: book.ofKind("spell") as SpellEntry[] };
  const cls = (name: string): ClassEntry => (book.ofKind("class") as ClassEntry[]).find((c) => c.name === name) ?? fail(`no class ${name}`);
  /** A sheet as the steps make it, with what it was made from. */
  const made = (name: string, level: number, picks: Picks, sub = true) => {
    const c = cls(name);
    const choices = { ...startChoices(makerPlan(c, level, null, null, tables)), subclass: sub, picks };
    const sheet = { ...makeCharacter(c, level, null, null, choices, tables, { full: true }).sheet, character: characterOf(c, level, null, null, choices) };
    return { sheet, origin: { cls: c, background: null, species: null, book: tables } };
  };
  const spells = (sheet: { casting?: { spells: { name: string }[] } | null }): string[] => (sheet.casting?.spells ?? []).map((s) => s.name);

  it("takes off what the old answer gave and puts on what the new one gives", () => {
    // A Land Druid's land: its spells are always prepared, so they go and come with it.
    const druid = made("Druid", 3, { land: ["arid"] });
    expect(spells(druid.sheet)).toEqual(expect.arrayContaining(["Blur", "Burning Hands", "Fire Bolt"]));
    // A number changed by hand, and a spell added by hand, stay as they are.
    const mine = { ...druid.sheet, vitals: { ...druid.sheet.vitals!, hpMax: druid.sheet.vitals!.hpMax + 5 }, casting: { ...druid.sheet.casting!, spells: [...druid.sheet.casting!.spells, { name: "Entangle", per: 0, asLevel: 0 }] } };
    const polar = withPicks(mine, druid.origin, { land: ["polar"] }, true);
    expect(spells(polar)).toEqual(expect.arrayContaining(["Fog Cloud", "Hold Person", "Ray of Frost", "Entangle"]));
    for (const name of ["Blur", "Burning Hands", "Fire Bolt"]) expect(spells(polar)).not.toContain(name);
    expect(polar.vitals!.hpMax).toBe(mine.vitals.hpMax);
    expect(polar.character?.choices?.picks).toEqual({ land: ["polar"] });
    expect(polar.character).toMatchObject({ cls: "class:druid", level: 3 });
  });

  it("changes only the answers where they put nothing on the sheet, and leaves a sheet made without the steps alone", () => {
    const ranger = made("Ranger", 3, { prey: ["colossus-slayer"] });
    const next = withPicks(ranger.sheet, ranger.origin, { prey: ["horde-breaker"] }, true);
    expect(next.character?.choices?.picks).toEqual({ prey: ["horde-breaker"] });
    expect({ ...next, character: null }).toEqual({ ...ranger.sheet, character: null });
    const plain = { ...ranger.sheet, character: { ...ranger.sheet.character!, choices: null } };
    expect(withPicks(plain, ranger.origin, { prey: ["horde-breaker"] }, true)).toBe(plain);
  });

  it("keeps an invocation ticked while another that is ticked asks for it", () => {
    expect(askedFor("invocations", { invocations: ["pact-of-the-blade", "thirsting-blade"] }, "pact-of-the-blade")).toBe(true);
    expect(askedFor("invocations", { invocations: ["pact-of-the-blade", "agonizing-blast"] }, "pact-of-the-blade")).toBe(false);
    expect(askedFor("invocations", { invocations: ["pact-of-the-blade", "thirsting-blade"] }, "thirsting-blade")).toBe(false);
    expect(askedFor("metamagic", { metamagic: ["pact-of-the-blade", "thirsting-blade"] }, "pact-of-the-blade")).toBe(false);
  });
});

describe("a sheet that is saved", () => {
  let t: TestApp;
  const sam = (): number => personId(t.world, "Sam Calloway");
  const SCORES = { str: 14, dex: 12, con: 14, int: 10, wis: 14, cha: 16 };
  const vitals = { hpMax: 30, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
  const sheet = (cls: string, level: number, picks: Picks, more: Record<string, unknown> = {}) => ({
    scores: SCORES,
    proficiency: 2 + Math.floor((level - 1) / 4),
    vitals,
    character: { cls: `class:${cls}`, level, background: null, species: null, choices: { method: "own", scores: SCORES, picks, ...more } },
  });
  const save = (cls: string, level: number, picks: Picks, more: Record<string, unknown> = {}) => setSheet(t.world, sam(), sheet(cls, level, picks, more));
  const kept = () => keptSheet(t.world, sam()).character!;
  const later = (): void => {
    vi.setSystemTime(Date.now() + 60_000);
  };
  const rest = (storyId: number, kind: "short" | "long"): void => {
    later();
    takeRest(t.world, storyId, { kind, people: [{ personId: sam() }] }, { writing: false });
    later();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(MONDAY) });
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    t.cleanup();
    vi.useRealTimers();
  });

  it("asks a sheet what its class asks, with each answer's name", () => {
    const list = askedOf(readCharacter(sheet("sorcerer", 6, {}, { subclass: true }).character).character!);
    expect(list.map((a) => a.id)).toEqual(["metamagic", "affinity"]);
    expect(list[0]).toMatchObject({ feature: "Metamagic", names: { "careful-spell": "Careful Spell (1 point)" } });
    // The weapons a Fighter has the mastery of are left to their own rule.
    expect(askedOf(readCharacter(sheet("fighter", 1, {}).character).character!).map((a) => a.id)).toEqual(["style"]);
  });

  it("lets a Sorcerer replace one Metamagic option with a new level, and none between levels", async () => {
    await startStory(t, ["Sarah"]);
    save("sorcerer", 2, { metamagic: ["careful-spell"] });
    // The open place is filled freely.
    save("sorcerer", 2, { metamagic: ["careful-spell", "distant-spell"] });
    expect(() => save("sorcerer", 2, { metamagic: ["careful-spell", "subtle-spell"] })).toThrow("Metamagic: one choice is replaced when they gain a level, and not between levels. Distant Spell (1 point) stays until then.");
    expect(() => save("sorcerer", 3, { metamagic: ["quickened-spell", "subtle-spell"] })).toThrow("Metamagic: a new level lets one choice be replaced, and not more. Careful Spell (1 point) and Distant Spell (1 point) were taken off.");
    save("sorcerer", 3, { metamagic: ["careful-spell", "subtle-spell"] });
    expect(kept().choices?.picks.metamagic).toEqual(["careful-spell", "subtle-spell"]);
    expect(worldView(t.world).picksHeld?.[sam()]).toMatchObject({ picks: { metamagic: ["careful-spell", "subtle-spell"] }, now: { metamagic: 0 }, rising: { metamagic: 1 } });
  });

  it("lets a Warlock replace one invocation with a new level, and a Fighter their Fighting Style", async () => {
    await startStory(t, ["Sarah"]);
    save("warlock", 2, { invocations: ["agonizing-blast", "armor-of-shadows", "eldritch-mind"] });
    expect(() => save("warlock", 2, { invocations: ["agonizing-blast", "armor-of-shadows", "fiendish-vigor"] })).toThrow(/^Eldritch Invocations: one choice is replaced when they gain a level, and not between levels\. Eldritch Mind stays until then\.$/);
    save("warlock", 3, { invocations: ["agonizing-blast", "armor-of-shadows", "fiendish-vigor"] });
    // Thirsting Blade asks for Pact of the Blade, which then stays.
    setSheet(t.world, sam(), { ...sheet("warlock", 5, { invocations: ["pact-of-the-blade", "thirsting-blade", "agonizing-blast"] }), remade: true });
    expect(() => save("warlock", 6, { invocations: ["pact-of-the-tome", "thirsting-blade", "agonizing-blast"] })).toThrow("Eldritch Invocations: Pact of the Blade cannot be replaced while they have Thirsting Blade, which asks for it.");
    save("warlock", 6, { invocations: ["pact-of-the-blade", "thirsting-blade", "repelling-blast"] });
    setSheet(t.world, sam(), { ...sheet("fighter", 1, { style: ["defense"] }), remade: true });
    expect(kept().cls).toBe("class:fighter");
    expect(() => save("fighter", 1, { style: ["archery"] })).toThrow(/^Fighting Style: one choice is replaced when they gain a level/);
    save("fighter", 2, { style: ["archery"] });
    expect(kept().choices?.picks.style).toEqual(["archery"]);
  });

  it("holds a Divine Order and a Paladin's Fighting Style for good", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    save("cleric", 1, { order: ["protector"] });
    rest(storyId, "long");
    expect(() => save("cleric", 2, { order: ["thaumaturge"] })).toThrow("Divine Order is chosen once, and the rule book has no way to change it. Protector stays.");
    save("cleric", 2, { order: ["protector"] });
    setSheet(t.world, sam(), { ...sheet("paladin", 2, { style: ["defense"] }), remade: true });
    expect(() => save("paladin", 3, { style: ["great-weapon-fighting"] })).toThrow("Fighting Style is chosen once, and the rule book has no way to change it. Defense stays.");
  });

  it("lets a Druid replace one known form after each Long Rest", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    const forms = formsFor(2).map((b) => b.id);
    expect(forms.length).toBeGreaterThan(6);
    const [a, b, c, d, e, f] = forms as [string, string, string, string, string, string];
    save("druid", 2, { forms: [a, b, c, d] });
    expect(kept().pickedAt).toEqual({ forms: MONDAY });
    expect(() => save("druid", 2, { forms: [a, b, c, e] })).toThrow(/^Wild Shape: one choice is replaced when they finish a Long Rest, and they have finished none since the last one was replaced\. /);
    // A Short Rest is not enough, and neither is a level.
    rest(storyId, "short");
    expect(() => save("druid", 3, { forms: [a, b, c, e] })).toThrow(/Long Rest/);
    rest(storyId, "long");
    expect(() => save("druid", 2, { forms: [a, b, e, f] })).toThrow(/^Wild Shape: a Long Rest lets one choice be replaced, and not more\. /);
    save("druid", 2, { forms: [a, b, c, e] });
    expect(kept().pickedAt?.forms).not.toBe(MONDAY);
    // That rest is used.
    expect(() => save("druid", 2, { forms: [a, b, c, f] })).toThrow(/none since the last one was replaced/);
    hoursLater(t, storyId);
    rest(storyId, "long");
    save("druid", 2, { forms: [a, b, c, f] });
  });

  it("lets a Hunter change their prey after a Short Rest, and a Land Druid their land after a Long Rest", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    save("ranger", 3, { prey: ["colossus-slayer"] }, { subclass: true });
    expect(() => save("ranger", 3, { prey: ["horde-breaker"] }, { subclass: true })).toThrow(
      "Hunter's Prey is chosen again when they finish a Short or a Long Rest, and they have finished none since it was last chosen. Colossus Slayer stays until then.",
    );
    rest(storyId, "short");
    expect(lastRests(t.world).any[sam()]).toBeTruthy();
    expect(lastRests(t.world).long[sam()]).toBeUndefined();
    save("ranger", 3, { prey: ["horde-breaker"] }, { subclass: true });
    expect(() => save("ranger", 3, { prey: ["colossus-slayer"] }, { subclass: true })).toThrow(/Short or a Long Rest/);

    setSheet(t.world, sam(), { ...sheet("druid", 3, { land: ["arid"] }, { subclass: true }), remade: true });
    rest(storyId, "short");
    expect(() => save("druid", 3, { land: ["polar"] }, { subclass: true })).toThrow(/^Circle of the Land Spells is chosen again when they finish a Long Rest/);
    rest(storyId, "long");
    save("druid", 3, { land: ["polar"] }, { subclass: true });
    expect(kept().choices?.picks.land).toEqual(["polar"]);
  });

  it("lets a land's spells go and come with it, cantrip and all, beside the spells they chose", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    const own = ["Druidcraft", "Guidance", "Cure Wounds", "Entangle", "Faerie Fire", "Thunderwave"];
    const land = (which: string, of: string[]) => ({
      ...sheet("druid", 3, { land: [which] }, { subclass: true, cantrips: ["Druidcraft", "Guidance"], spells: ["Cure Wounds", "Entangle", "Faerie Fire", "Thunderwave"] }),
      casting: { ability: "wis", level: 3, slots: [4, 2], spells: [...own, ...of].map((name) => ({ name })) },
    });
    setSheet(t.world, sam(), land("arid", ["Blur", "Burning Hands", "Fire Bolt"]));
    // The land waits for a Long Rest, whatever the spells do.
    expect(() => setSheet(t.world, sam(), land("polar", ["Fog Cloud", "Hold Person", "Ray of Frost"]))).toThrow(/^Circle of the Land Spells is chosen again when they finish a Long Rest/);
    rest(storyId, "long");
    // After it the land changes, and its cantrip with it: Fire Bolt was the land's, not one of the cantrips they chose.
    setSheet(t.world, sam(), land("polar", ["Fog Cloud", "Hold Person", "Ray of Frost"]));
    expect(keptSheet(t.world, sam()).casting!.spells.map((s) => s.name)).toEqual([...own, "Fog Cloud", "Hold Person", "Ray of Frost"]);
    expect(kept().choices?.picks.land).toEqual(["polar"]);
  });

  it("is free again for someone made anew, and in a world not played the Full way", () => {
    save("cleric", 1, { order: ["protector"] });
    setSheet(t.world, sam(), { ...sheet("cleric", 1, { order: ["thaumaturge"] }), remade: true });
    expect(kept().choices?.picks.order).toEqual(["thaumaturge"]);
    // A sheet that changes class starts free too, and keeps no time of the class it was.
    save("druid", 2, { order: ["warden"], forms: ["creature:rat"] });
    expect(kept().pickedAt).toEqual({ forms: MONDAY });
    save("cleric", 2, { order: ["protector"] });
    expect(kept()).not.toHaveProperty("pickedAt");
    expect(() => save("cleric", 2, { order: ["thaumaturge"] })).toThrow(/^Divine Order is chosen once/);
    setSetting(t.world, { mode: "light" });
    save("cleric", 2, { order: ["thaumaturge"] });
    expect(kept().choices?.picks.order).toEqual(["thaumaturge"]);
    expect(worldView(t.world)).not.toHaveProperty("picksHeld");
  });
});
