// What a species gives, held by the app and not left to the player: a roll
// that knows which condition it is against, an Orc who drops to 1 Hit Point
// instead of 0, and the traits that are spent and come back with a rest.
// Each rule is held against the book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ENDURE, actionsOf, classStateOf, kinOf, resourcesOf, useAction, type ClassState, type UseNow, type UsesView } from "../../src/shared/rulebook-classes.ts";
import { applyEvent, endures, eventLine, eventNumbers, freshStanding, type BookEvent, type Standing } from "../../src/shared/rulebook-full.ts";
import { SPECIES_PLAYED, sheetFromClass } from "../../src/shared/rulebook-character.ts";
import { AGAINST_FEATURES, againstFor, againstRoll, againstWords, plainSheet, planCheck, readAgainst, readCheckTag, type Sheet } from "../../src/shared/rulebook-play.ts";
import type { FeatureId } from "../../src/shared/rulebook-features.ts";
import type { BackgroundEntry, ClassEntry, SpeciesEntry } from "../../src/shared/rulebook.ts";
import { spellConditions } from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { spellNamed, spellText, srd } from "../../src/server/rulebook/library.ts";
import { bookDice, bookPart, heldSheet, listSheets, openAsk, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { setOwnSpecies } from "../../src/server/rulebook/species.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (what: string): never => {
  throw new Error(what);
};
const words = (id: string): string =>
  JSON.stringify(book.section(id)?.section.blocks ?? fail(`no section ${id}`))
    .replace(/\u2019/g, "'")
    .replace(/\u2013/g, "-");
const SPECIES = "character-origins/character-species/species-descriptions";
const classes = book.ofKind("class") as ClassEntry[];
const species = book.ofKind("species") as SpeciesEntry[];
const backgrounds = book.ofKind("background") as BackgroundEntry[];

const withFeatures = (features: FeatureId[], more: Partial<Sheet> = {}): Sheet => ({ ...plainSheet(), ...more, features });
const ask = (more: Record<string, unknown> = {}) => ({
  kind: "save" as const,
  ability: "wis" as const,
  skill: "" as const,
  advantage: false,
  disadvantage: false,
  needsSight: false,
  needsHearing: false,
  fearOutOfSight: false,
  ...more,
});
const state = (speciesKey: string | undefined, level = 1, proficiency = 2): ClassState => ({
  cls: "class:fighter",
  level,
  sub: false,
  scores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
  proficiency,
  ...(speciesKey ? { species: speciesKey } : {}),
});
const now = (left: Record<string, number>, on: string[] = []): UseNow => ({ who: "Sam Calloway", personId: 1, left, on, slots: [], people: [{ personId: 1, name: "Sam Calloway", hp: 20, max: 20, down: false, dead: false }], lastHit: 0 });

describe("a roll that knows which condition it is against", () => {
  it("follows the book's sentence for each of the four traits", () => {
    expect(words(`${SPECIES}/halfling`)).toContain("***Brave.*** You have Advantage on saving throws you make to avoid or end the Frightened condition.");
    expect(words(`${SPECIES}/elf`)).toContain("***Fey Ancestry.*** You have Advantage on saving throws you make to avoid or end the Charmed condition.");
    expect(words(`${SPECIES}/dwarf`)).toContain("You also have Advantage on saving throws you make to avoid or end the Poisoned condition.");
    expect(words(`${SPECIES}/goliath`)).toContain("***Powerful Build.*** You have Advantage on any ability check you make to end the Grappled condition.");
    expect(AGAINST_FEATURES.map((f) => `${f.feature}:${f.key}:${f.kind}`)).toEqual(["brave:frightened:save", "fey-ancestry:charmed:save", "dwarven-resilience:poisoned:save", "powerful-build:grappled:check"]);
  });

  it("gives Advantage only on the kind of roll the trait names, against the condition it names", () => {
    const halfling = withFeatures(["brave"]);
    expect(planCheck(halfling, [], ask({ against: ["frightened"] }))).toMatchObject({ mode: "advantage" });
    expect(planCheck(halfling, [], ask({ against: ["frightened"] })).because).toContain("Brave: Advantage on a saving throw to avoid or end the Frightened condition.");
    // Not against anything else, not with nothing said, and not on an ability check.
    expect(planCheck(halfling, [], ask({ against: ["charmed"] })).mode).toBe("normal");
    expect(planCheck(halfling, [], ask()).mode).toBe("normal");
    expect(planCheck(halfling, [], ask({ kind: "check", against: ["frightened"] })).mode).toBe("normal");
    // Someone without the trait gains nothing from what a roll is against.
    expect(planCheck(plainSheet(), [], ask({ against: ["frightened", "charmed", "poisoned"] })).mode).toBe("normal");

    expect(planCheck(withFeatures(["fey-ancestry"]), [], ask({ against: ["charmed"] })).mode).toBe("advantage");
    expect(planCheck(withFeatures(["dwarven-resilience"]), [], ask({ ability: "con", against: ["poisoned"] })).mode).toBe("advantage");
    // A Goliath's is an ability check to end a grapple, and no saving throw.
    const goliath = withFeatures(["powerful-build"]);
    expect(planCheck(goliath, [], ask({ kind: "check", ability: "str", skill: "athletics", against: ["grappled"] }))).toMatchObject({ mode: "advantage" });
    expect(planCheck(goliath, [], ask({ kind: "save", ability: "str", against: ["grappled"] })).mode).toBe("normal");
    // Advantage and Disadvantage still cancel.
    expect(planCheck(halfling, [], ask({ against: ["frightened"], disadvantage: true })).mode).toBe("normal");
  });

  it("reads what a roll is against however it is written, and only the book's conditions", () => {
    expect(readAgainst("Frightened")).toEqual(["frightened"]);
    expect(readAgainst("the Charmed condition")).toEqual(["charmed"]);
    expect(readAgainst("Charmed or Frightened")).toEqual(["charmed", "frightened"]);
    expect(readAgainst(["poisoned", "Poisoned", "nonsense", 4])).toEqual(["poisoned"]);
    expect(readAgainst("a bad mood")).toEqual([]);
    expect(readAgainst(undefined)).toEqual([]);
    expect(readAgainst("Blinded, Charmed, Deafened, Frightened")).toHaveLength(3);
    expect(againstWords(["frightened"])).toBe("the Frightened condition");
    expect(againstWords(["charmed", "frightened"])).toBe("the Charmed or Frightened condition");
    expect(againstWords([])).toBe("");
    expect(againstRoll(AGAINST_FEATURES[3])).toBe("an ability check to end the Grappled condition");
    // The narrator's request carries it, and one that names none carries nothing.
    expect(readCheckTag('<check ability="Wisdom" save="yes" difficulty="hard" against="Frightened">the dragon\'s roar</check>')).toMatchObject({ kind: "save", ability: "wis", against: ["frightened"] });
    expect(readCheckTag('<check ability="Wisdom" save="yes" difficulty="hard">the cold</check>')?.against).toBeUndefined();
    expect(readCheckTag('<check ability="Wisdom" save="yes" difficulty="hard" against="the weather">the cold</check>')?.against).toBeUndefined();
  });

  it("offers the tick only to someone whose sheet has the trait, for the kind of roll it is", () => {
    expect(againstFor(withFeatures(["brave", "luck"]), "save").map((f) => f.key)).toEqual(["frightened"]);
    expect(againstFor(withFeatures(["brave", "luck"]), "check")).toEqual([]);
    expect(againstFor(withFeatures(["powerful-build"]), "check").map((f) => f.key)).toEqual(["grappled"]);
    expect(againstFor(plainSheet(), "save")).toEqual([]);
  });

  it("reads from a spell's own text which condition a failed save gives", () => {
    const of = (name: string): string[] => spellConditions(spellText(spellNamed(name) ?? fail(`no spell ${name}`)));
    expect(spellText(spellNamed("Fear")!)).toContain("must succeed on a Wisdom saving throw or drop whatever it is holding and have the Frightened condition for the duration");
    expect(of("Fear")).toEqual(["frightened"]);
    expect(of("Charm Person")).toEqual(["charmed"]);
    expect(of("Hold Person")).toEqual(["paralyzed"]);
    expect(of("Hypnotic Pattern")).toEqual(["charmed"]);
    expect(of("Stinking Cloud")).toEqual(["poisoned"]);
    expect(of("Weird")).toEqual(["frightened"]);
    // A spell that only speaks of a condition, or gives none, is against none.
    expect(of("Calm Emotions")).toEqual([]);
    expect(of("Fireball")).toEqual([]);
    expect(of("Protection from Poison")).toEqual([]);
  });
});

describe("an Orc's Relentless Endurance", () => {
  const blow = (taken: number, more: Partial<Extract<BookEvent, { type: "damage" }>> = {}): BookEvent => ({
    type: "damage",
    personId: 1,
    who: "Sam Calloway",
    amount: taken,
    kind: "Slashing",
    taken,
    crit: false,
    knockOut: false,
    max: 20,
    fate: "saves",
    because: [],
    endure: true,
    ...more,
  });
  const at = (hp: number, more: Partial<Standing> = {}): Standing => ({ ...freshStanding(20), hp, ...more });

  it("follows the book's sentences", () => {
    expect(words(`${SPECIES}/orc`)).toContain(
      "***Relentless Endurance.*** When you are reduced to 0 Hit Points but not killed outright, you can drop to 1 Hit Point instead. Once you use this trait, you can't do so again until you finish a Long Rest.",
    );
    // Killed outright is Massive Damage.
    expect(words("playing-the-game/damage-and-healing/dropping-to-0-hit-points/instant-death")).toContain("the character dies if the remainder equals or exceeds their Hit Point maximum");
  });

  it("leaves them at 1 Hit Point where the blow would have brought them to 0", () => {
    expect(endures(at(5), blow(9))).toBe(true);
    expect(applyEvent(at(5), blow(9))).toMatchObject({ hp: 1, state: "up", failures: 0 });
    // Exactly to 0 counts as well.
    expect(applyEvent(at(5), blow(5))).toMatchObject({ hp: 1, state: "up" });
    // A blow that leaves them standing is no business of it.
    expect(endures(at(5), blow(4))).toBe(false);
    expect(applyEvent(at(5), blow(4))).toMatchObject({ hp: 1, state: "up" });
    expect(endures(at(12), blow(4))).toBe(false);
    // Temporary Hit Points are lost first, and may be all it took.
    expect(endures(at(5, { temp: 6 }), blow(9))).toBe(false);
    expect(applyEvent(at(5, { temp: 2 }), blow(9))).toMatchObject({ hp: 1, temp: 0, state: "up" });
    // Someone the dice would kill at 0, as a monster, is kept at 1 the same way.
    expect(applyEvent(at(5), blow(9, { fate: "dies" }))).toMatchObject({ hp: 1, state: "up" });
  });

  it("does nothing against being killed outright, a knock-out, or once it is spent", () => {
    // 5 Hit Points, 25 damage: the 20 left over equals the maximum of 20. Dead, or spared where the dice may not kill.
    expect(endures(at(5), blow(25))).toBe(false);
    expect(applyEvent(at(5), blow(25))).toMatchObject({ hp: 0, state: "dead" });
    expect(applyEvent(at(5), blow(25, { fate: "spared" }))).toMatchObject({ hp: 0, state: "stable", spared: true });
    expect(endures(at(5), blow(24))).toBe(true);
    // Knocked out: they were never reduced to 0.
    expect(endures(at(5), blow(9, { knockOut: true }))).toBe(false);
    expect(applyEvent(at(5), blow(9, { knockOut: true }))).toMatchObject({ hp: 1, state: "out" });
    // Spent, or not an Orc: the event carries no mark, and they fall.
    const { endure: _mark, ...plain } = blow(9) as Extract<BookEvent, { type: "damage" }>;
    expect(endures(at(5), plain)).toBe(false);
    expect(applyEvent(at(5), plain)).toMatchObject({ hp: 0, state: "dying" });
    // Already down, it is too late.
    expect(endures(at(0, { state: "dying" }), blow(3))).toBe(false);
  });

  it("is told to the narrator in words, and to the player with its number", () => {
    const before = at(5);
    const e = blow(9);
    const stood = { before, after: applyEvent(before, e), max: 20 };
    expect(eventLine(e, stood)).toBe(
      "Sam Calloway takes Slashing damage: a hard hurt. It should have brought Sam Calloway down, and it does not: Relentless Endurance holds them at the last of their strength, once until they have had a long rest. Sam Calloway is now Bloodied: badly hurt.",
    );
    expect(eventLine(e, stood)).not.toMatch(/\d/);
    expect(eventNumbers(e, stood)).toBe("9 damage. Relentless Endurance: 1 Hit Point instead of 0, and it is spent until a Long Rest. 1 of 20 Hit Points");
  });
});

describe("what a species counts and uses", () => {
  it("follows the book's sentences", () => {
    const orc = words(`${SPECIES}/orc`);
    expect(orc).toContain("***Adrenaline Rush.*** You can take the Dash action as a Bonus Action. When you do so, you gain a number of Temporary Hit Points equal to your Proficiency Bonus.");
    expect(orc).toContain("You can use this trait a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Short or Long Rest.");
    const dwarf = words(`${SPECIES}/dwarf`);
    expect(dwarf).toContain("***Stonecunning.*** As a Bonus Action, you gain Tremorsense with a range of 60 feet for 10 minutes. You must be on a stone surface or touching a stone surface to use this Tremorsense.");
    expect(dwarf).toContain("You can use this Bonus Action a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest.");
    expect(words("rules-glossary/rules-definitions/tremorsense")).toContain("Tremorsense can't detect creatures or objects in the air, and it doesn't count as a form of sight.");
    const goliath = words(`${SPECIES}/goliath`);
    expect(goliath).toContain("***Large Form.*** Starting at character level 5, you can change your size to Large as a Bonus Action if you're in a big enough space.");
    expect(goliath).toContain("For that duration, you have Advantage on Strength checks, and your Speed increases by 10 feet. Once you use this trait, you can't use it again until you finish a Long Rest.");
    const dragonborn = words(`${SPECIES}/dragonborn`);
    expect(dragonborn).toContain("As a Bonus Action, you sprout spectral wings on your back that last for 10 minutes or until you retract the wings (no action required) or have the Incapacitated condition.");
    expect(dragonborn).toContain("During that time, you have a Fly Speed equal to your Speed.");
    expect(dragonborn).toContain("Once you use this trait, you can't use it again until you finish a Long Rest.");
  });

  it("counts each as the book does, for the species and from the level it says", () => {
    // What the species adds, after everything the class counts.
    const theirs = ["adrenaline-rush", ENDURE, "stonecunning", "large-form", "draconic-flight"];
    const counted = (s: ClassState): string[] => resourcesOf(s).filter((r) => theirs.includes(r.id)).map((r) => `${r.id} ${r.max} ${r.back}`);
    expect(counted(state("orc"))).toEqual(["adrenaline-rush 2 short", `${ENDURE} 1 long`]);
    expect(counted(state("orc", 9, 4))).toEqual(["adrenaline-rush 4 short", `${ENDURE} 1 long`]);
    expect(resourcesOf(state("orc")).map((r) => r.id)).toEqual(["second-wind", "adrenaline-rush", ENDURE]);
    expect(counted(state("dwarf"))).toEqual(["stonecunning 2 long"]);
    expect(counted(state("goliath", 1))).toEqual([]);
    expect(resourcesOf(state("goliath", 5, 3)).map((r) => r.id)).toContain("large-form");
    expect(resourcesOf(state("dragonborn", 4)).map((r) => r.id)).not.toContain("draconic-flight");
    expect(resourcesOf(state("dragonborn", 5, 3)).find((r) => r.id === "draconic-flight")).toMatchObject({ max: 1, back: "long" });
    // Nobody else counts any of it.
    for (const other of ["human", "elf", "halfling", undefined]) expect(counted(state(other))).toEqual([]);
  });

  it("lists what can be pressed, each beginning with what it costs of a turn", () => {
    const ids = (s: ClassState, on: string[] = []): string[] =>
      actionsOf(s, now({ "adrenaline-rush": 2, stonecunning: 2, "large-form": 1, "draconic-flight": 1, "second-wind": 2, "action-surge": 1 }, on))
        .map((a) => a.id)
        .filter((id) => id !== "born-choice" && id !== "second-wind" && id !== "action-surge" && id !== "tactical-mind");
    expect(ids(state("orc"))).toEqual(["adrenaline-rush"]);
    expect(ids(state("dwarf"))).toEqual(["stonecunning"]);
    // A choice not made yet is said where it would be used (tests/unit/rulebook-born.test.ts).
    expect(ids(state("goliath", 4))).toEqual([]);
    expect(ids(state("goliath", 5, 3))).toEqual(["large-form", "large-form-end"]);
    expect(ids(state("dragonborn", 5, 3))).toEqual(["draconic-flight", "draconic-flight-end"]);
    expect(ids(state("human", 5, 3))).toEqual([]);
    const all = [
      ...actionsOf(state("orc"), now({ "adrenaline-rush": 2 })),
      ...actionsOf(state("dwarf"), now({ stonecunning: 2 })),
      ...actionsOf(state("goliath", 5, 3), now({ "large-form": 1 })),
      ...actionsOf(state("dragonborn", 5, 3), now({ "draconic-flight": 1 })),
    ].filter((a) => ["adrenaline-rush", "stonecunning", "large-form", "draconic-flight"].includes(a.id));
    expect(all).toHaveLength(4);
    for (const a of all) expect(a.says, a.name).toMatch(/^A Bonus Action/);
    // Nothing presses Relentless Endurance: it is counted, and a blow spends it.
    expect(actionsOf(state("orc"), now({ [ENDURE]: 1 })).some((a) => a.id === ENDURE)).toBe(false);
  });

  it("gives an Orc their Proficiency Bonus in Temporary Hit Points, and switches the two forms on and off", () => {
    const d = (): number => 1;
    const rush = useAction(state("orc", 5, 3), now({ "adrenaline-rush": 3 }), "adrenaline-rush", {}, d);
    expect(rush).toMatchObject({ spent: [{ id: "adrenaline-rush", by: 1 }], effects: [{ type: "temp", target: 1, amount: 3 }] });
    expect(useAction(state("orc"), now({ "adrenaline-rush": 0 }), "adrenaline-rush", {}, d)).toMatchObject({ problem: expect.stringContaining("No use of Adrenaline Rush left") });
    expect(useAction(state("human"), now({}), "adrenaline-rush", {}, d)).toHaveProperty("problem");
    expect(useAction(state("dwarf"), now({ stonecunning: 2 }), "stonecunning", {}, d)).toMatchObject({ spent: [{ id: "stonecunning", by: 1 }], line: expect.stringContaining("within 60 feet") });
    const goliath = state("goliath", 5, 3);
    expect(useAction(goliath, now({ "large-form": 1 }), "large-form", {}, d)).toMatchObject({ on: "large-form", spent: [{ id: "large-form", by: 1 }] });
    expect(useAction(goliath, now({ "large-form": 0 }, ["large-form"]), "large-form", {}, d)).toHaveProperty("problem");
    expect(useAction(goliath, now({ "large-form": 0 }, ["large-form"]), "large-form-end", {}, d)).toMatchObject({ off: "large-form", spent: [] });
    expect(useAction(goliath, now({ "large-form": 1 }), "large-form-end", {}, d)).toMatchObject({ problem: "They are their own size." });
    const dragonborn = state("dragonborn", 5, 3);
    expect(useAction(dragonborn, now({ "draconic-flight": 1 }), "draconic-flight", {}, d)).toMatchObject({ on: "draconic-flight" });
    expect(useAction(dragonborn, now({ "draconic-flight": 0 }, ["draconic-flight"]), "draconic-flight-end", {}, d)).toMatchObject({ off: "draconic-flight" });
  });

  it("gives Advantage on a Strength check, and on nothing else, while Large Form is on", () => {
    const check = (more: Record<string, unknown>) => planCheck(plainSheet(), [], ask({ kind: "check", ability: "str", ...more }));
    expect(words(`${SPECIES}/goliath`)).toContain("you have Advantage on Strength checks");
    expect(check({ large: true })).toMatchObject({ mode: "advantage" });
    expect(check({ large: true }).because).toContain("Large Form: Advantage on a Strength check.");
    expect(check({ large: false }).mode).toBe("normal");
    expect(check({ large: true, ability: "dex" }).mode).toBe("normal");
    expect(check({ large: true, kind: "save" }).mode).toBe("normal");
  });

  it("knows which species counts for a character, and says on a new sheet what the app plays of it", () => {
    expect(kinOf({ species: "species:orc" })).toBe("orc");
    expect(kinOf({ species: "own:mossling", kin: "elf" })).toBe("elf");
    expect(kinOf({ species: "own:skyfolk" })).toBeUndefined();
    expect(kinOf({ species: null })).toBeUndefined();
    expect(classStateOf({ ...plainSheet(), character: { cls: "class:fighter", level: 1, background: null, species: "species:orc", choices: null } })?.species).toBe("orc");
    expect(classStateOf({ ...plainSheet(), character: { cls: "class:fighter", level: 1, background: null, species: null, choices: null } })?.species).toBeUndefined();
    // Every species the app plays something of is one of the book's.
    expect(Object.keys(SPECIES_PLAYED).sort()).toEqual(["dragonborn", "dwarf", "elf", "gnome", "goliath", "halfling", "human", "orc", "tiefling"]);
    for (const key of Object.keys(SPECIES_PLAYED)) expect(species.some((s) => s.id === `species:${key}`), key).toBe(true);
    const fighter = classes.find((c) => c.name === "Fighter") ?? fail("no Fighter");
    const orc = species.find((s) => s.name === "Orc") ?? fail("no Orc");
    const made = sheetFromClass(fighter, 1, backgrounds[0]!, orc, { full: true });
    expect(made.left).toContain("An Orc: Adrenaline Rush is under Features while playing. Relentless Endurance happens by itself: once before each Long Rest, a blow that would bring them to 0 Hit Points leaves them at 1.");
    // A world played Light has no Hit Points and no Features, so the line is left out there.
    expect(sheetFromClass(fighter, 1, backgrounds[0]!, orc).left.some((line) => line.includes("Relentless Endurance"))).toBe(false);
  });
});

describe("a species in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 10;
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
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  /** Sam is a Fighter of a species and a level with 20 Hit Points, on a sheet that ticks no feature. Sarah has 40 and no class. */
  const ready = async (speciesId: string | null, level = 1, mode: "full" | "light" = "full"): Promise<number> => {
    setSetting(t.world, { mode });
    setSheet(t.world, sam(), {
      scores: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
      proficiency: level >= 5 ? 3 : 2,
      ...(mode === "full" ? { vitals: vitals(20, { hitDice: { count: level, die: 10 } }) } : {}),
      character: { cls: "class:fighter", level, background: null, species: speciesId, choices: null },
    });
    setSheet(t.world, sarah(), mode === "full" ? { vitals: vitals(40) } : {});
    return startStory(t, ["Sarah"]);
  };
  const hurt = (storyId: number, who: number, amount: number): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount }, { writing: false });
  const standing = (storyId: number, who: number): Standing => standingIn(t.world, storyId, who).standing;
  const view = (storyId: number): UsesView => usesView(t.world, storyId).find((u) => u.personId === sam())!;
  const left = (storyId: number, id: string): number => view(storyId).counted.find((c) => c.id === id)!.left;
  const save = (storyId: number, more: Record<string, unknown> = {}): DiceRoll => rollCheckNow(t.world, storyId, { personId: sam(), kind: "save", ability: "wis", dc: 12, ...more }, { writing: false });

  it("counts the features a class and a species give for certain, on a sheet that never ticked them", async () => {
    await ready("species:halfling");
    // The sheet was saved with no feature at all. Read back, it has what a Halfling has for certain.
    expect(sheetOf(t.world, sam()).features).toEqual(["luck", "brave"]);
    expect(sheetOf(t.world, sam()).character).toMatchObject({ species: "species:halfling", kin: "halfling" });
    expect(listSheets(t.world)[sam()]!.features).toEqual(["luck", "brave"]);
    // Nothing is ever taken off: what was ticked by hand stays, in the book's order.
    setSheet(t.world, sam(), { ...sheetOf(t.world, sam()), features: ["evasion"] });
    expect(sheetOf(t.world, sam()).features).toEqual(["evasion", "luck", "brave"]);
    // A sheet that names no class is left exactly as it is.
    expect(sheetOf(t.world, sarah()).features).toBeUndefined();
    expect(heldSheet(plainSheet(), () => [], true)).toEqual(plainSheet());
    // A feature of a fight is not put on a sheet of a world played Light.
    const barbarian: Sheet = { ...plainSheet(), character: { cls: "class:barbarian", level: 7, background: null, species: null, choices: null } };
    expect(heldSheet(barbarian, () => [], true).features).toEqual(["danger-sense", "primal-knowledge", "feral-instinct"]);
    expect(heldSheet(barbarian, () => [], false).features).toEqual(["danger-sense"]);
  });

  it("plays a species a world made for itself by the traits of the one it plays as", async () => {
    await ready(null);
    const [mossling, skyfolk] = setOwnSpecies(t.world, [
      { name: "Mossling", about: "", like: "species:elf", speed: null, traits: [] },
      { name: "Skyfolk", about: "", like: null, speed: 35, traits: [] },
    ]);
    setSheet(t.world, sam(), { ...sheetOf(t.world, sam()), character: { cls: "class:fighter", level: 1, background: null, species: mossling!.id, choices: null } });
    expect(sheetOf(t.world, sam()).character?.kin).toBe("elf");
    expect(sheetOf(t.world, sam()).features).toEqual(["fey-ancestry"]);
    // One that plays as none of the book's has none of the book's traits, and a kept `kin` is never trusted.
    setSheet(t.world, sam(), { ...plainSheet(), character: { cls: "class:fighter", level: 1, background: null, species: skyfolk!.id, choices: null, kin: "orc" } });
    expect(sheetOf(t.world, sam()).character?.kin).toBeUndefined();
    expect(sheetOf(t.world, sam()).features).toBeUndefined();
    // The world changes what its species plays as, and every sheet follows at once.
    setOwnSpecies(t.world, [mossling!, { ...skyfolk!, like: "species:halfling" }]);
    expect(sheetOf(t.world, sam()).character?.kin).toBe("halfling");
    expect(sheetOf(t.world, sam()).features).toEqual(["luck", "brave"]);
  });

  it("rolls a Halfling's saving throw against fear with Advantage, when the roll is said to be against it", async () => {
    const storyId = await ready("species:halfling");
    const plain = save(storyId);
    expect(plain.check).toMatchObject({ mode: "normal", dice: [10] });
    expect(plain.check?.against).toBeUndefined();
    const brave = save(storyId, { against: ["frightened"] });
    expect(brave.check).toMatchObject({ mode: "advantage", dice: [10, 10], against: ["frightened"] });
    expect(brave.check?.because).toContain("Brave: Advantage on a saving throw to avoid or end the Frightened condition.");
    // Sarah has no such trait, and gains nothing.
    expect(rollCheckNow(t.world, storyId, { personId: sarah(), kind: "save", ability: "wis", dc: 12, against: ["frightened"] }, { writing: false }).check).toMatchObject({ mode: "normal" });
  });

  it("takes what a roll is against from the narrator's own request", async () => {
    // The request itself, answered by hand. Rolling it at once is in rulebook-forced.test.ts.
    t.play.rollsAtOnce = false;
    const storyId = await ready("species:halfling", 1, "light");
    expect(bookPart(t.world)).toContain('add against="frightened". It is one of: blinded, charmed, deafened, frightened, grappled, incapacitated, paralyzed, petrified, poisoned, prone, restrained, stunned, unconscious.');
    // Small letters on purpose: the narrator is never taught the game's names for what is wrong with someone.
    expect(bookPart(t.world)).not.toMatch(/Frightened|Poisoned|Charmed/);
    await say(storyId, "The thing in the cellar howls. This needs a saving throw: Wisdom, hard, against Frightened.");
    const asked = openAsk(t.world, storyId)!;
    expect(asked).toMatchObject({ kind: "save", ability: "wis", against: ["frightened"] });
    // The player answers with nothing but the request's id, and Brave counts.
    const roll = rollCheckNow(t.world, storyId, { askId: asked.id }, { writing: false });
    expect(roll.check).toMatchObject({ mode: "advantage", against: ["frightened"] });
    // A request that names no condition can still be said to be against one, by whoever rolls it.
    await say(storyId, "It howls again. This needs a saving throw: Wisdom, hard.");
    const bare = openAsk(t.world, storyId)!;
    expect(bare.against).toBeUndefined();
    expect(rollCheckNow(t.world, storyId, { askId: bare.id, against: ["frightened"] }, { writing: false }).check).toMatchObject({ mode: "advantage" });
  });

  it("gives an Elf Advantage against a spell that charms, read from the spell, and none against one that burns", async () => {
    const storyId = await ready("species:elf");
    setSheet(t.world, sarah(), {
      scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 16 },
      proficiency: 2,
      vitals: vitals(40),
      casting: { ability: "cha", level: 3, slots: [4, 2], spells: [{ name: "Charm Person" }, { name: "Burning Hands" }] },
    });
    const charm = castSpell(t.world, storyId, { personId: sarah(), spell: "Charm Person", targets: [sam()] }, { writing: false });
    const charmed = charm.cast!.results[0]!;
    expect(charmed.save).toMatchObject({ mode: "advantage" });
    expect(charmed.save!.because).toContain("Fey Ancestry: Advantage on a saving throw to avoid or end the Charmed condition.");
    const burn = castSpell(t.world, storyId, { personId: sarah(), spell: "Burning Hands", targets: [sam()] }, { writing: false });
    expect(burn.cast!.results[0]!.save).toMatchObject({ mode: "normal" });
  });

  it("keeps an Orc at 1 Hit Point once, counts it spent, and gives it back with a Long Rest", async () => {
    const storyId = await ready("species:orc");
    expect(view(storyId).counted.map((c) => `${c.name} ${c.left}/${c.max}`)).toEqual(["Second Wind 2/2", "Adrenaline Rush 2/2", "Relentless Endurance 1/1"]);
    hurt(storyId, sam(), 12);
    expect(standing(storyId, sam())).toMatchObject({ hp: 8, state: "up" });
    expect(left(storyId, ENDURE)).toBe(1);
    // The blow that should have dropped them.
    const blow = hurt(storyId, sam(), 15);
    expect(blow.book).toMatchObject({ type: "damage", endure: true });
    expect(standing(storyId, sam())).toMatchObject({ hp: 1, state: "up" });
    expect(left(storyId, ENDURE)).toBe(0);
    const told = t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice").at(-1)!.text;
    expect(told).toContain("Relentless Endurance holds them at the last of their strength");
    // The next one finds it spent: the event carries no mark, and they fall.
    const next = hurt(storyId, sam(), 3);
    expect(next.book).not.toHaveProperty("endure");
    expect(standing(storyId, sam())).toMatchObject({ hp: 0, state: "dying" });
    // Healed, a Short Rest does not bring it back; a Long Rest does.
    changeHitPoints(t.world, storyId, { action: "heal", personId: sam(), amount: 10 }, { writing: false });
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, { writing: false });
    expect(left(storyId, ENDURE)).toBe(0);
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    expect(left(storyId, ENDURE)).toBe(1);
    hurt(storyId, sam(), 30);
    expect(standing(storyId, sam())).toMatchObject({ hp: 1, state: "up" });
  });

  it("takes the use back with Undo, and never keeps a Human or someone killed outright on their feet", async () => {
    const storyId = await ready("species:orc");
    await say(storyId, "I step into the yard.");
    hurt(storyId, sam(), 25);
    expect(standing(storyId, sam())).toMatchObject({ hp: 1, state: "up" });
    expect(left(storyId, ENDURE)).toBe(0);
    // The blow is taken back with the turn it belongs to, and so is the use.
    await say(storyId, "I look around.");
    t.play.undo(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(standing(storyId, sam())).toMatchObject({ hp: 20, state: "up" });
    expect(left(storyId, ENDURE)).toBe(1);
    // 40 damage against 20 Hit Points: the 20 left over is their whole maximum. Sam is the player's own, and is spared, not kept up.
    hurt(storyId, sam(), 40);
    expect(standing(storyId, sam())).toMatchObject({ hp: 0, state: "stable", spared: true });
    expect(left(storyId, ENDURE)).toBe(1);
    // Sarah is no Orc.
    const other = hurt(storyId, sarah(), 40);
    expect(other.book).not.toHaveProperty("endure");
    expect(standing(storyId, sarah()).hp).toBe(0);
  });

  it("uses Adrenaline Rush from the Features panel: Temporary Hit Points, a use spent, back with a Short Rest", async () => {
    const storyId = await ready("species:orc");
    expect(view(storyId).actions.find((a) => a.id === "adrenaline-rush")).toMatchObject({ name: "Adrenaline Rush", why: "" });
    const roll = useFeature(t.world, storyId, { personId: sam(), action: "adrenaline-rush" }, { writing: false });
    expect(roll.use).toMatchObject({ action: "adrenaline-rush", spent: [{ id: "adrenaline-rush", by: 1 }] });
    expect(standing(storyId, sam())).toMatchObject({ hp: 20, temp: 2 });
    expect(left(storyId, "adrenaline-rush")).toBe(1);
    useFeature(t.world, storyId, { personId: sam(), action: "adrenaline-rush" }, { writing: false });
    expect(() => useFeature(t.world, storyId, { personId: sam(), action: "adrenaline-rush" }, { writing: false })).toThrow(/No use of Adrenaline Rush left/);
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, { writing: false });
    expect(left(storyId, "adrenaline-rush")).toBe(2);
    // Someone of another species has no such thing to press.
    setSheet(t.world, sam(), { ...sheetOf(t.world, sam()), character: { cls: "class:fighter", level: 1, background: null, species: "species:human", choices: null } });
    expect(view(storyId).actions.some((a) => a.id === "adrenaline-rush")).toBe(false);
    expect(() => useFeature(t.world, storyId, { personId: sam(), action: "adrenaline-rush" }, { writing: false })).toThrow(/not something their class and level give them/);
  });

  it("gives a Goliath in Large Form Advantage on Strength checks and 10 feet of Speed until it ends", async () => {
    const storyId = await ready("species:goliath", 5);
    const lift = (): DiceRoll => rollCheckNow(t.world, storyId, { personId: sam(), kind: "check", ability: "str", skill: "athletics", dc: 15 }, { writing: false });
    expect(lift().check).toMatchObject({ mode: "normal" });
    useFeature(t.world, storyId, { personId: sam(), action: "large-form" }, { writing: false });
    expect(view(storyId).on.map((o) => o.name)).toEqual(["Large Form"]);
    expect(lift().check).toMatchObject({ mode: "advantage" });
    expect(lift().check!.because).toContain("Large Form: Advantage on a Strength check.");
    // "For that duration, you have Advantage on Strength checks, and your Speed increases by 10 feet."
    const speed = sheetOf(t.world, sam()).vitals!.speed;
    expect(vitalsNow(t.world, storyId, sam()).speed).toBe(speed + 10);
    // A check to end a grapple has Advantage from Powerful Build whatever their size.
    useFeature(t.world, storyId, { personId: sam(), action: "large-form-end" }, { writing: false });
    expect(lift().check).toMatchObject({ mode: "normal" });
    expect(vitalsNow(t.world, storyId, sam()).speed).toBe(speed);
    expect(rollCheckNow(t.world, storyId, { personId: sam(), kind: "check", ability: "str", skill: "athletics", dc: 15, against: ["grappled"] }, { writing: false }).check).toMatchObject({ mode: "advantage" });
    // Once before a Long Rest.
    expect(() => useFeature(t.world, storyId, { personId: sam(), action: "large-form" }, { writing: false })).toThrow(/No use of Large Form left/);
  });
});
