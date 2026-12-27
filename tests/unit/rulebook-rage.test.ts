// What the app holds a Rage to, the check Tactical Mind answers and the
// ability Primal Knowledge takes (docs/rulebook.md R61). Each rule is held
// against the book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STATES, usesOf, type UseEvent } from "../../src/shared/rulebook-classes.ts";
import type { FightEvent } from "../../src/shared/rulebook-fight.ts";
import { BOOK_CONDITIONS, chanceOf, failedCheck, planCheck, planCheckBest, plainSheet, type CheckRoll, type Sheet } from "../../src/shared/rulebook-play.ts";
import { PERSISTENT_FROM, PRIMAL_SKILLS, RAGE_END, RAGE_KEEP, primalFits, rageAtTurnEnd, rageTurn, type RageLine } from "../../src/shared/rulebook-rage.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, rollCheckNow } from "../../src/server/rulebook/full.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { mendRoll, mendView } from "../../src/server/rulebook/mend.ts";
import { isOn, vitalsNow } from "../../src/server/rulebook/used.ts";
import { bookPartUses, useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (what: string): never => {
  throw new Error(what);
};
const words = (id: string): string =>
  JSON.stringify(book.section(id)?.section.blocks ?? fail(`no section ${id}`))
    .replace(/\u2019/g, "'")
    .replace(/\u2014/g, "-");

describe("what the book says", () => {
  it("of how long a Rage lasts, and what it forbids", () => {
    const rage = words("classes/barbarian/barbarian-class-features/level-1-rage");
    expect(rage).toContain("The Rage lasts until the end of your next turn, and it ends early if you don Heavy armor or have the Incapacitated condition.");
    expect(rage).toContain("If your Rage is still active on your next turn, you can extend the Rage for another round by doing one of the following:");
    for (const way of ["Make an attack roll against an enemy.", "Force an enemy to make a saving throw.", "Take a Bonus Action to extend your Rage."]) expect(rage).toContain(way);
    expect(rage).toContain("Each time the Rage is extended, it lasts until the end of your next turn.");
    expect(rage).toContain("You can't maintain Concentration, and you can't cast spells.");
    const persistent = words("classes/barbarian/barbarian-class-features/level-15-persistent-rage");
    expect(persistent).toContain("it now lasts for 10 minutes without you needing to do anything to extend it from round to round.");
    expect(persistent).toContain("Your Rage ends early if you have the Unconscious condition (not just the Incapacitated condition) or don Heavy armor.");
    expect(PERSISTENT_FROM).toBe(15);
    expect(words("classes/barbarian/barbarian-class-features/level-11-relentless-rage")).toContain("your Hit Points instead change to a number equal to twice your Barbarian level");
  });

  it("of what else ends when someone can no longer act", () => {
    expect(words("classes/druid/druid-class-features/level-2-wild-shape")).toContain("or until you use Wild Shape again, have the Incapacitated condition, or die");
    expect(words("classes/monk/monk-class-features/level-18-superior-defense")).toContain("for 1 minute or until you have the Incapacitated condition");
    expect(words("character-origins/character-species/species-descriptions/dragonborn")).toContain("or until you retract the wings (no action required) or have the Incapacitated condition");
    // A Goliath's Large Form and a Paladin's Sacred Weapon say nothing of the kind.
    expect(words("character-origins/character-species/species-descriptions/goliath")).not.toContain("Incapacitated");
    expect(
      Object.entries(STATES)
        .filter(([, s]) => s.out)
        .map(([id]) => id)
        .sort(),
    ).toEqual(["draconic-flight", "rage", "superior-defense", "wild-shape"]);
    // Someone at 0 Hit Points is Unconscious, and whoever is Unconscious is Incapacitated.
    expect(words("playing-the-game/damage-and-healing/dropping-to-0-hit-points/falling-unconscious")).toContain("you have the Unconscious condition");
    expect(words("rules-glossary/rules-definitions/unconscious-condition")).toContain("You have the Incapacitated");
  });

  it("of Tactical Mind and Primal Knowledge", () => {
    const mind = words("classes/fighter/fighter-class-features/level-2-tactical-mind");
    expect(mind).toContain("When you fail an ability check, you can expend a use of your Second Wind to push yourself toward success.");
    expect(mind).toContain("you roll 1d10 and add the number rolled to the ability check, potentially turning it into a success.");
    expect(mind).toContain("If the check still fails, this use of Second Wind isn't expended.");
    const primal = words("classes/barbarian/barbarian-class-features/level-3-primal-knowledge");
    expect(primal).toContain("while your Rage is active");
    expect(primal).toContain("you can make it as a Strength check even if it normally uses a different ability: Acrobatics, Intimidation, Perception, Stealth, or Survival.");
    expect([...PRIMAL_SKILLS].sort()).toEqual(["acrobatics", "intimidation", "perception", "stealth", "survival"]);
  });
});

// ---- a Rage, turn by turn -------------------------------------------------------------------

const ME = 1;
const FRIEND = 2;
const FOE = 3;
const enemy = (id: number): boolean => id === FOE;
const start = (turn: number): RageLine => ({ fight: { type: "start", fighters: [], turn, skipped: [] } as FightEvent });
const turn = (to: number): RageLine => ({ fight: { type: "turn", turn: to, who: "", round: 1, fresh: false, skipped: [], note: "" } });
const enter: RageLine = { use: { personId: ME, action: "rage", on: "rage" } };
const blow = (by: number, at: number): RageLine => ({ attack: { personId: by, targetId: at } });

describe("a Rage read from the fight's lines", () => {
  it("is not due on the turn it was entered, and is on the next", () => {
    expect(rageTurn([start(ME), enter], ME, enemy)).toEqual({ mine: true, due: false, kept: "" });
    expect(rageTurn([start(ME), enter, turn(FOE), turn(ME)], ME, enemy)).toEqual({ mine: true, due: true, kept: "" });
    // Entered before the fight: its first turn is the next turn.
    expect(rageTurn([enter, start(ME)], ME, enemy)).toMatchObject({ mine: true, due: true });
    expect(rageTurn([start(ME), enter, turn(FOE)], ME, enemy)).toMatchObject({ mine: false });
  });

  it("is kept up by an attack roll against an enemy on their own turn, and by nothing else of the kind", () => {
    const round = [start(ME), enter, turn(FOE), turn(ME)];
    expect(rageTurn([...round, blow(ME, FOE)], ME, enemy).kept).toBe("attack");
    // "against an enemy": a blow at a friend keeps nothing up, nor does somebody else's.
    expect(rageTurn([...round, blow(ME, FRIEND)], ME, enemy).kept).toBe("");
    expect(rageTurn([...round, blow(FRIEND, FOE)], ME, enemy).kept).toBe("");
    // A blow struck on someone else's turn was not struck on theirs.
    expect(rageTurn([start(ME), enter, turn(FOE), blow(ME, FOE), turn(ME)], ME, enemy).kept).toBe("");
  });

  it("is kept up by a saving throw forced on an enemy, and by the Bonus Action", () => {
    const round = [start(ME), enter, turn(FOE), turn(ME)];
    expect(rageTurn([...round, { use: { personId: ME, action: "breath", saves: [{ targetId: FOE }] } }], ME, enemy).kept).toBe("save");
    expect(rageTurn([...round, { use: { personId: ME, action: "breath", saves: [{ targetId: FRIEND }] } }], ME, enemy).kept).toBe("");
    expect(rageTurn([...round, { cast: { personId: ME, results: [{ targetId: FOE, save: {} }] } }], ME, enemy).kept).toBe("save");
    expect(rageTurn([...round, { use: { personId: ME, action: RAGE_KEEP } }], ME, enemy).kept).toBe("bonus");
    // A new turn of theirs starts the count again.
    expect(rageTurn([...round, blow(ME, FOE), turn(FOE), turn(ME)], ME, enemy)).toEqual({ mine: true, due: true, kept: "" });
  });

  it("stays, takes the Bonus Action, or ends as the turn ends", () => {
    const due = { mine: true, due: true, kept: "" as const };
    expect(rageAtTurnEnd({ ...due, due: false }, 1, false)).toBe("stays");
    expect(rageAtTurnEnd({ ...due, kept: "attack" }, 1, false)).toBe("stays");
    expect(rageAtTurnEnd(due, 1, true)).toBe("bonus");
    expect(rageAtTurnEnd(due, 1, false)).toBe("ends");
    expect(rageAtTurnEnd(due, 14, false)).toBe("ends");
    // Persistent Rage.
    expect(rageAtTurnEnd(due, 15, false)).toBe("stays");
    expect(rageAtTurnEnd({ ...due, mine: false }, 1, false)).toBe("stays");
  });
});

describe("what ends when someone can no longer act", () => {
  const use = (on: string): UseEvent => ({ type: "use", personId: ME, spent: [], on });
  const out: UseEvent = { type: "out", personId: ME, unconscious: true };

  it("ends a Rage and a Beast's shape, and leaves a shining weapon alone", () => {
    expect(usesOf([use("rage"), use("wild-shape"), use("sacred-weapon"), use("large-form"), out], ME, []).on).toEqual(["sacred-weapon", "large-form"]);
    // Somebody else going down ends nothing of theirs.
    expect(usesOf([use("rage"), { type: "out", personId: FOE, unconscious: true }], ME, []).on).toEqual(["rage"]);
  });

  it("ends a Persistent Rage only when they are Unconscious", () => {
    const persistent = [{ id: "persistent-rage", name: "Persistent Rage", feature: "Persistent Rage", max: 1, unit: "use" as const, back: "long" as const }];
    const stunned: UseEvent = { type: "out", personId: ME, unconscious: false };
    expect(usesOf([use("rage"), use("wild-shape"), stunned], ME, persistent).on).toEqual(["rage"]);
    expect(usesOf([use("rage"), stunned], ME, persistent).fell).toBeUndefined();
    expect(usesOf([use("rage"), stunned], ME, []).on).toEqual([]);
    expect(usesOf([use("rage"), out], ME, persistent).on).toEqual([]);
  });

  it("remembers a Rage the blow ended until they do something, for Relentless Rage to answer", () => {
    expect(usesOf([use("rage"), out], ME, []).fell).toBe(true);
    expect(usesOf([use("wild-shape"), out], ME, []).fell).toBeUndefined();
    // Relentless Rage held: the Rage is on again, as if they had never lain at 0.
    expect(usesOf([use("rage"), out, use("rage")], ME, [])).toMatchObject({ on: ["rage"] });
    expect(usesOf([use("rage"), out, use("rage")], ME, []).fell).toBeUndefined();
    expect(usesOf([use("rage"), out, { type: "scene" }], ME, []).fell).toBeUndefined();
  });
});

// ---- checks ------------------------------------------------------------------------------------

const scores = { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 };
const PLAIN = { kind: "check" as const, tool: "" as const, advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false };
const barbarian = (more: Partial<Sheet> = {}): Sheet => ({ ...plainSheet(), scores, features: ["primal-knowledge"], ...more }) as Sheet;

describe("the chance of a roll", () => {
  it("is counted over the twenty faces, twice over with Advantage or Disadvantage", () => {
    const plan = planCheck(plainSheet(), [], { ...PLAIN, ability: "dex", skill: "" });
    // A bare d20 against DC 11: ten faces of twenty.
    expect(chanceOf(plan, 11)).toBeCloseTo(0.5);
    expect(chanceOf({ ...plan, mode: "advantage" }, 11)).toBeCloseTo(0.75);
    expect(chanceOf({ ...plan, mode: "disadvantage" }, 11)).toBeCloseTo(0.25);
    expect(chanceOf(plan, 1)).toBe(1);
    expect(chanceOf(plan, 21)).toBe(0);
    expect(chanceOf({ ...plan, fails: "It fails without a roll." }, 5)).toBe(0);
  });
});

describe("Primal Knowledge", () => {
  it("fits only a raging Barbarian's check with one of its five skills", () => {
    expect(primalFits(true, true, "check", "stealth", "dex")).toBe(true);
    expect(primalFits(false, true, "check", "stealth", "dex")).toBe(false);
    expect(primalFits(true, false, "check", "stealth", "dex")).toBe(false);
    expect(primalFits(true, true, "save", "stealth", "dex")).toBe(false);
    expect(primalFits(true, true, "check", "athletics", "dex")).toBe(false);
    expect(primalFits(true, true, "check", "stealth", "str")).toBe(false);
  });

  it("takes Strength when that gives the better chance, and says so", () => {
    const made = planCheckBest(barbarian(), [], { ...PLAIN, ability: "dex", skill: "stealth", raging: true }, 13);
    expect(made.ability).toBe("str");
    // Strength 16 is +3, and a Strength check in a Rage has Advantage.
    expect(made.plan).toMatchObject({ modifier: 3, mode: "advantage" });
    expect(made.plan.because).toContain("Rage: Advantage.");
    expect(made.plan.because.at(-1)).toBe("Primal Knowledge: made with Strength in place of Dexterity, which gives the better chance while their Rage is on.");
  });

  it("leaves the check as asked when they are not raging, or the skill is another, or Strength would be worse", () => {
    expect(planCheckBest(barbarian(), [], { ...PLAIN, ability: "dex", skill: "stealth", raging: false }, 13).ability).toBe("dex");
    expect(planCheckBest(barbarian(), [], { ...PLAIN, ability: "int", skill: "arcana", raging: true }, 13).ability).toBe("int");
    expect(planCheckBest({ ...barbarian(), features: [] }, [], { ...PLAIN, ability: "dex", skill: "stealth", raging: true }, 13).ability).toBe("dex");
    // Strength 6 against Wisdom 20, with Advantage already asked for: Strength gains nothing and loses seven.
    const weak = barbarian({ scores: { ...scores, str: 6, wis: 20 } });
    const kept = planCheckBest(weak, [], { ...PLAIN, ability: "wis", skill: "perception", raging: true, advantage: true }, 15);
    expect(kept.ability).toBe("wis");
    expect(kept.plan.because.join(" ")).not.toContain("Primal Knowledge");
  });
});

describe("the check that just failed, for a feature of a world's own that adds to it", () => {
  const check = (more: Partial<CheckRoll>, total: number): { total: number; check: CheckRoll } => ({
    total,
    check: { personId: ME, who: "", kind: "check", ability: "str", skill: "athletics", dc: 15, dice: [8], mode: "normal", modifier: 3, proficiency: 0, penalty: 0, success: false, because: [], askId: null, ...more },
  });

  it("is the last thing they rolled, when that was an ability check that failed", () => {
    expect(failedCheck([check({}, 11)], ME)).toEqual({ short: 4, what: "the Strength (Athletics) check" });
    // Somebody else's roll in between changes nothing.
    expect(failedCheck([check({}, 11), { total: 0, attack: { personId: FOE } }], ME)).toMatchObject({ short: 4 });
    expect(failedCheck([check({}, 11), { total: 0, attack: { personId: ME } }], ME)).toBeUndefined();
    expect(failedCheck([check({}, 11), { total: 0, use: { personId: ME } }], ME)).toBeUndefined();
  });

  it("is no saving throw, no check that succeeded, and no check that failed without a roll", () => {
    expect(failedCheck([check({ kind: "save" }, 11)], ME)).toBeUndefined();
    expect(failedCheck([check({ success: true }, 17)], ME)).toBeUndefined();
    expect(failedCheck([check({ dice: [] }, 0)], ME)).toBeUndefined();
    expect(failedCheck([], ME)).toBeUndefined();
  });
});

// ---- in a story ----------------------------------------------------------------------------------

describe("in a story", () => {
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
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const last = (storyId: number) => dice(storyId).at(-1)!;
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const axe = { name: "Greataxe", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 12, plus: 3, kind: "Slashing" as const }], rider: "" };
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  /** Sam, of a class; Sarah and Walter with their fists. Walter has Hit Points to spare. */
  const people = (cls: string, level: number, more: Record<string, unknown> = {}, sheet: Record<string, unknown> = {}): void => {
    setSheet(t.world, sam(), {
      scores,
      vitals: vitals(40, 9),
      attacks: [axe],
      character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores, subclass: level >= 3 }, ...more },
      ...sheet,
    } as never);
    setSheet(t.world, sarah(), { vitals: vitals(40, 5), attacks: [fists] });
    setSheet(t.world, walter(), { vitals: vitals(200, 1), attacks: [fists] });
  };
  const quiet = (): Promise<number> => startStory(t, ["Sarah", "Walter Brask"]);
  /** Sam and Sarah against Walter, with Sam's turn first. */
  const brawl = async (): Promise<number> => {
    const storyId = await quiet();
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, { writing: false });
  const round = (storyId: number): void => [1, 2, 3].forEach(() => next(storyId));
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action, ...more }, { writing: false });
  const strike = (storyId: number, by: number, at: number, name: string): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: name }, { writing: false });
  const raging = (storyId: number): boolean => isOn(t.world, storyId, sam(), "rage");
  const card = (name: string, who: number): void => {
    const found = BOOK_CONDITIONS.find((c) => c.name === name) ?? fail(`no condition ${name}`);
    const input: ConditionInput = { ...found, cause: "", target: "", how: "", strength: 1, seen: "open" };
    giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };

  it("keeps a Rage up through a turn with an attack on an enemy, and writes nothing about it", async () => {
    people("barbarian", 1);
    const storyId = await brawl();
    use(storyId, "rage");
    const before = dice(storyId).length;
    // The turn it was entered on: it lasts to the end of the next whatever they do.
    round(storyId);
    expect(dice(storyId)).toHaveLength(before + 3);
    expect(raging(storyId)).toBe(true);
    expect(usesView(t.world, storyId).find((u) => u.own)!.on).toEqual([{ id: "rage", name: "Rage", note: "nothing has kept it up this turn yet, so their Bonus Action goes on it as the turn ends" }]);
    strike(storyId, sam(), walter(), "Greataxe");
    expect(usesView(t.world, storyId).find((u) => u.own)!.on).toEqual([{ id: "rage", name: "Rage" }]);
    const then = dice(storyId).length;
    round(storyId);
    expect(dice(storyId)).toHaveLength(then + 3);
    expect(raging(storyId)).toBe(true);
  });

  it("spends the Bonus Action on a Rage that nothing else kept up, and ends it when that is gone", async () => {
    // An Orc has a Bonus Action to spend on something else: Adrenaline Rush.
    people("barbarian", 1, { species: "species:orc" });
    const storyId = await brawl();
    use(storyId, "rage");
    round(storyId);
    // Their next turn, and nothing done in it.
    next(storyId);
    const kept = dice(storyId).at(-2)!;
    expect(kept.text).toBe("Class feature. Sam Calloway keeps their Rage burning.");
    expect(kept.dice.use).toMatchObject({ action: RAGE_KEEP, name: "Rage", spent: [] });
    expect(kept.dice.use!.notes[0]).toContain("their Bonus Action went on it");
    expect(kept.dice.spends).toEqual({ personId: sam(), costs: ["bonus"] });
    expect(last(storyId).dice.fight).toMatchObject({ type: "turn", turn: sarah() });
    expect(raging(storyId)).toBe(true);
    next(storyId);
    next(storyId);
    // The turn after: the Bonus Action goes on a rush of adrenaline, and nobody is attacked.
    use(storyId, "adrenaline-rush");
    expect(usesView(t.world, storyId).find((u) => u.own)!.on[0]!.note).toBe("it ends with this turn unless they attack an enemy or make one roll a saving throw");
    next(storyId);
    const ended = dice(storyId).at(-2)!;
    expect(ended.text).toBe("Class feature. Sam Calloway's Rage ends.");
    expect(ended.dice.use).toMatchObject({ action: RAGE_END, off: "rage" });
    expect(ended.dice.use!.notes[0]).toContain("neither attacked an enemy nor made one roll a saving throw");
    expect(raging(storyId)).toBe(false);
    // Bludgeoning is taken whole again.
    expect(vitalsNow(t.world, storyId, sam()).resist).toEqual([]);
  });

  it("asks nothing of a Rage from level 15, or of one outside a fight", async () => {
    people("barbarian", 15);
    const storyId = await brawl();
    use(storyId, "rage");
    round(storyId);
    const before = dice(storyId).length;
    round(storyId);
    expect(dice(storyId)).toHaveLength(before + 3);
    expect(raging(storyId)).toBe(true);
    expect(usesView(t.world, storyId).find((u) => u.own)!.on).toEqual([{ id: "rage", name: "Rage" }]);
  });

  it("ends a Rage with the blow that brings its Barbarian to 0 Hit Points, and it is not back when they are", async () => {
    people("barbarian", 1);
    const storyId = await quiet();
    use(storyId, "rage");
    expect(vitalsNow(t.world, storyId, sam()).resist).toEqual(["Bludgeoning", "Piercing", "Slashing"]);
    changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 60 }, { writing: false });
    expect(raging(storyId)).toBe(false);
    changeHitPoints(t.world, storyId, { action: "heal", personId: sam(), amount: 10 }, { writing: false });
    expect(raging(storyId)).toBe(false);
    expect(vitalsNow(t.world, storyId, sam()).resist).toEqual([]);
    // The narrator is told that a rage ends so, since no line says it.
    expect(bookPartUses(t.world)).toContain("One thing ends a rage or a beast's shape with no line of its own: the one in it is knocked out.");
  });

  it("lets Relentless Rage answer the blow that ended the Rage, and has them raging still when it holds", async () => {
    people("barbarian", 11);
    const storyId = await quiet();
    expect(() => use(storyId, "relentless-rage")).toThrow(/They were not raging when they went down/);
    use(storyId, "rage");
    changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 60 }, { writing: false });
    expect(raging(storyId)).toBe(false);
    // Constitution 14 is +2, and a Barbarian is proficient: 10 on the die makes DC 10.
    const held = use(storyId, "relentless-rage");
    expect(held.use!.saves![0]).toMatchObject({ success: true });
    expect(raging(storyId)).toBe(true);
    // Down again, and this time the saving throw fails: the Rage is over.
    changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 60 }, { writing: false });
    bookDice.d20 = () => 2;
    expect(use(storyId, "relentless-rage").use!.saves![0]).toMatchObject({ success: false });
    expect(raging(storyId)).toBe(false);
    expect(() => use(storyId, "relentless-rage")).toThrow(/They were not raging when they went down/);
  });

  it("ends a Rage as a turn passes for whoever a condition keeps from acting", async () => {
    people("barbarian", 1);
    const storyId = await brawl();
    use(storyId, "rage");
    next(storyId);
    card("Stunned", sam());
    // Sarah's turn passes: the Rage of the one who cannot act is over.
    next(storyId);
    const ended = dice(storyId).at(-2)!;
    expect(ended.text).toBe("Class feature. Sam Calloway's Rage ends.");
    expect(ended.dice.use).toMatchObject({ action: RAGE_END, off: "rage", notes: ["Stunned: a Rage ends when they can take no action."] });
    expect(raging(storyId)).toBe(false);
  });

  it("casts no spell in a Rage, and lets go of a held spell as one begins", async () => {
    people("barbarian", 3, {}, { casting: { ability: "wis", level: 3, slots: [3], pact: null, dc: null, attack: null, spells: [{ name: "Shield of Faith" }, { name: "Guidance" }] } });
    const storyId = await quiet();
    castSpell(t.world, storyId, { personId: sam(), spell: "Shield of Faith", targets: [sarah()] }, { writing: false });
    expect(castingNow(t.world, storyId, sam()).holding).toBe("Shield of Faith");
    const entered = use(storyId, "rage");
    const [dropped, line] = dice(storyId).slice(-2);
    expect(dropped!.text).toBe("Sam Calloway stops concentrating on Shield of Faith. It ends.");
    expect(dropped!.dice.held).toMatchObject({ spell: "Shield of Faith", why: "stopped", kept: false });
    expect(line!.text).toBe("Class feature. Sam Calloway enters a Rage.");
    expect(entered.use!.notes.at(-1)).toBe("No Concentration in a Rage: Shield of Faith ended as it began.");
    expect(castingNow(t.world, storyId, sam()).holding).toBe("");
    expect(() => castSpell(t.world, storyId, { personId: sam(), spell: "Guidance", targets: [sarah()], choice: "Athletics" }, { writing: false })).toThrow(/Sam Calloway is raging, and no spell is cast in a Rage/);
    // The Cast panel is told so before anything is pressed.
    const told = (): string | undefined => castingView(t.world, storyId).find((c) => c.personId === sam())?.barred;
    expect(told()).toBe("Sam Calloway is raging, and no spell is cast in a Rage. End the Rage under Features first.");
    use(storyId, "rage-end");
    expect(told()).toBeUndefined();
    castSpell(t.world, storyId, { personId: sam(), spell: "Guidance", targets: [sarah()], choice: "Athletics" }, { writing: false });
    expect(castingNow(t.world, storyId, sam()).holding).toBe("Guidance");
  });

  it("makes a raging Barbarian's Stealth check with Strength, and an unraging one's with Dexterity", async () => {
    people("barbarian", 3);
    const storyId = await quiet();
    expect(sheetOf(t.world, sam()).features).toContain("primal-knowledge");
    const sneak = (): CheckRoll => rollCheckNow(t.world, storyId, { personId: sam(), kind: "check", ability: "dex", skill: "stealth", dc: 13 }, { writing: false }).check!;
    expect(sneak()).toMatchObject({ ability: "dex", mode: "normal", modifier: 1 });
    use(storyId, "rage");
    const strong = sneak();
    expect(strong).toMatchObject({ ability: "str", mode: "advantage", modifier: 3, success: true });
    expect(strong.because).toContain("Primal Knowledge: made with Strength in place of Dexterity, which gives the better chance while their Rage is on.");
    expect(last(storyId).text).toContain("Strength (Stealth)");
    // A level 2 Barbarian has no Primal Knowledge.
    people("barbarian", 2);
    expect(sneak()).toMatchObject({ ability: "dex", mode: "normal" });
  });

  it("adds Tactical Mind's die to the check that just failed, and spends Second Wind only on a success", async () => {
    people("fighter", 2);
    const storyId = await quiet();
    const view = () => usesView(t.world, storyId).find((u) => u.own)!;
    const left = (): number => view().counted.find((c) => c.id === "second-wind")!.left;
    const climb = (dc: number): DiceRoll => rollCheckNow(t.world, storyId, { personId: sam(), kind: "check", ability: "str", skill: "athletics", dc }, { writing: false });
    const offer = () => mendView(t.world, storyId).find((o) => o.how === "tactical-mind");
    const mind = () => mendRoll(t.world, storyId, { messageId: offer()!.messageId, personId: sam(), how: "tactical-mind" }, { writing: false });
    // It is no button among the features, and nothing is offered until a check fails.
    expect(view().actions.some((a) => a.id === "tactical-mind")).toBe(false);
    expect(offer()).toBeUndefined();
    // 10 on the die and Strength +3 is 13: four short of DC 17.
    expect(climb(17).check).toMatchObject({ success: false });
    expect(offer()).toMatchObject({ personId: sam(), label: "Tactical Mind: add 1d10", words: "Sam Calloway's Strength (Athletics) check failed by 4." });
    bookDice.die = () => 3;
    mind();
    // The check itself is made again with the die added: the line says both, and no Second Wind is spent.
    expect(last(storyId).dice.check).toMatchObject({ success: false, dice: [10] });
    expect(last(storyId).text).toContain("Tactical Mind: Sam Calloway adds a 3 (1d10) to the Strength (Athletics) check, and it still fails. Nothing is spent for it.");
    expect(last(storyId).dice.mended).toMatchObject({ how: "tactical-mind", plus: 3, made: false });
    expect(last(storyId).dice.mended!.spent).toBeUndefined();
    expect(left()).toBe(2);
    // Once for each check that failed.
    expect(offer()).toBeUndefined();
    climb(17);
    bookDice.die = () => 4;
    mind();
    expect(last(storyId).dice.check).toMatchObject({ success: true });
    expect(last(storyId).text).toContain("Tactical Mind: Sam Calloway adds a 4 (1d10) to the Strength (Athletics) check, and it succeeds after all.");
    expect(last(storyId).dice.mended).toMatchObject({ made: true, spent: { id: "second-wind", by: 1 } });
    expect(left()).toBe(1);
    // A check that succeeded and a saving throw that failed are not for it.
    climb(10);
    expect(offer()).toBeUndefined();
    rollCheckNow(t.world, storyId, { personId: sam(), kind: "save", ability: "wis", dc: 20 }, { writing: false });
    expect(offer()).toBeUndefined();
  });
});
