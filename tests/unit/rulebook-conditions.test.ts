// Conditions the app gives and ends by itself in a fight (docs/rulebook.md
// R62): what a Stunning Strike, a Cunning Strike, Turn Undead and an open hand
// leave on their target, how long each lasts, and what takes it off again.
// Each rule is held against the book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MINUTE_ROUNDS, givenWords, hurtIn, lastingLean, lastingOf, savesDue, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { MONK_WEAPONS, OTHER_WEAPONS, flurryHit, givenFrom, monkHit, timesUsed, turnDone, type DoneLine } from "../../src/shared/rulebook-leaves.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import type { WeaponEntry } from "../../src/shared/rulebook.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { giveCondition, listConditions } from "../../src/server/rules/conditions.ts";
import { offMap } from "../helpers/offmap.ts";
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
  it("of a Stunning Strike", () => {
    const w = words("classes/monk/monk-class-features/level-5-stunning-strike");
    expect(w).toContain("Once per turn when you hit a creature with a Monk weapon or an Unarmed Strike, you can expend 1 Focus Point");
    expect(w).toContain("On a failed save, the target has the Stunned condition until the start of your next turn.");
    expect(w).toContain("On a successful save, the target's Speed is halved until the start of your next turn, and the next attack roll made against the target before then has Advantage.");
  });

  it("of which weapons are a Monk's, by its own weapon table", () => {
    const w = words("classes/monk/monk-class-features/level-1-martial-arts");
    expect(w).toContain("Simple Melee weapons");
    expect(w).toContain("Martial Melee weapons that have the Light property");
    const table = book.ofKind("weapon") as WeaponEntry[];
    const monk = table.filter((x) => x.category === "Simple Melee Weapons" || (x.category === "Martial Melee Weapons" && x.properties.includes("Light"))).map((x) => x.name);
    expect([...MONK_WEAPONS].sort()).toEqual([...monk].sort());
    expect([...OTHER_WEAPONS].sort()).toEqual(table.map((x) => x.name).filter((n) => !monk.includes(n)).sort());
    expect([monkHit("Shortsword"), monkHit("unarmed strike"), monkHit("Fists"), monkHit("Longsword"), monkHit("Shortbow")]).toEqual([true, true, true, false, false]);
  });

  it("of a Cunning Strike and the Devious Strikes", () => {
    const w = words("classes/rogue/rogue-class-features/level-5-cunning-strike");
    expect(w).toContain("the effect occurs immediately after the attack's damage is dealt");
    expect(w).toContain("On a failed save, the target has the Poisoned condition for 1 minute. At the end of each of its turns, the Poisoned target repeats the save, ending the effect on itself on a success.");
    expect(w).toContain("it must succeed on a Dexterity saving throw or have the Prone condition");
    const d = words("classes/rogue/rogue-class-features/level-14-devious-strikes");
    expect(d).toContain("it has the Unconscious condition for 1 minute or until it takes any damage. The Unconscious target repeats the save at the end of each of its turns, ending the effect on itself on a success.");
    expect(d).toContain("it has the Blinded condition until the end of its next turn");
  });

  it("of Turn Undead, and of a minute", () => {
    const w = words("classes/cleric/cleric-class-features/level-2-channel-divinity");
    expect(w).toContain("If the creature fails its save, it has the Frightened and Incapacitated conditions for 1 minute.");
    expect(w).toContain("This effect ends early on the creature if it takes any damage, if you have the Incapacitated condition, or if you die.");
    expect(words("classes/cleric/cleric-class-features/level-5-sear-undead")).toContain("This damage doesn't end the turn effect.");
    expect(words("playing-the-game/combat/the-order-of-combat")).toContain("A round represents about 6 seconds in the game world.");
    expect(MINUTE_ROUNDS * 6).toBe(60);
  });

  it("of a Paladin's hands", () => {
    expect(words("classes/paladin/paladin-class-features/level-1-lay-on-hands")).toContain("expend 5 Hit Points from the pool of healing power to remove the Poisoned condition from the creature");
    expect(words("classes/paladin/paladin-class-features/level-14-restoring-touch")).toContain("Blinded, Charmed, Deafened, Frightened, Paralyzed, or Stunned. You must expend 5 Hit Points from the healing pool of Lay On Hands for each of these conditions you remove");
  });

  it("of an open hand", () => {
    const w = words("classes/monk/monk-subclass-warrior-of-the-open-hand/level-3-open-hand-technique");
    expect(w).toContain("Whenever you hit a creature with an attack granted by your Flurry of Blows, you can impose one of the following effects on that target.");
    expect(w).toContain("The target can't make Opportunity Attacks until the start of its next turn.");
    expect(w).toContain("The target must succeed on a Strength saving throw or be pushed up to 15 feet away from you.");
    expect(w).toContain("The target must succeed on a Dexterity saving throw or have the Prone condition.");
  });
});

// ---- what lasts, read from lines -------------------------------------------------------

const [ann, bo, cy] = [1, 2, 3];
const given = (more: Partial<Given>): Given => ({ what: "poisoned", personId: bo, who: "Bo", by: ann, source: "Sting", until: "minute", ...more });
const start: LastingLine = { fight: { type: "start", turn: ann } };
const turn = (who: number, round = 1): LastingLine => ({ fight: { type: "turn", turn: who, round } });
const left = (lines: (LastingLine | null)[]): string[] => lastingOf(lines).map((g) => g.what);
const hurt = (who: number, taken = 3): LastingLine => ({ book: { type: "damage", personId: who, taken } });

describe("what ends something a line left on someone", () => {
  it("a minute: ten rounds on, as the turn of whoever did it comes round", () => {
    const rounds = (n: number, last: number): LastingLine[] => [start, { gives: [given({})] }, ...Array.from({ length: n }, (_, i) => [turn(bo, i + 1), turn(ann, i + 2)]).flat(), turn(last, n + 1)];
    expect(left(rounds(9, ann))).toEqual(["poisoned"]);
    expect(left([start, { gives: [given({})] }, turn(bo, 11)])).toEqual(["poisoned"]);
    expect(left([start, { gives: [given({})] }, turn(ann, 11)])).toEqual([]);
    // Whoever did it is no longer there to have a turn: a round later it is over all the same.
    expect(left([start, { gives: [given({})] }, turn(bo, 12)])).toEqual([]);
  });

  it("damage to whoever has it, when it says so, and not the damage of the line that gave it", () => {
    expect(left([start, { gives: [given({ hurt: true })] }, hurt(cy)])).toEqual(["poisoned"]);
    expect(left([start, { gives: [given({ hurt: true })] }, hurt(bo)])).toEqual([]);
    expect(left([start, { gives: [given({})] }, hurt(bo)])).toEqual(["poisoned"]);
    expect(left([start, { gives: [given({ hurt: true })] }, hurt(bo, 0)])).toEqual(["poisoned"]);
    expect(left([start, { gives: [given({ hurt: true })], use: { results: [hurt(bo)] } }])).toEqual(["poisoned"]);
    expect(hurtIn({ cast: { personId: ann, results: [{ targetId: bo, ...hurt(bo) }] }, use: { results: [hurt(cy)] } })).toEqual([bo, cy]);
  });

  it("the spell it hangs on being let go, lost, or given up for another", () => {
    const held = given({ spell: "Hold" });
    const lines = (after: LastingLine): string[] => left([start, { gives: [held] }, after]);
    expect(lines({ held: { personId: ann, kept: true } })).toEqual(["poisoned"]);
    expect(lines({ held: { personId: ann, kept: false } })).toEqual([]);
    expect(lines({ held: { personId: cy, kept: false } })).toEqual(["poisoned"]);
    expect(lines({ use: { results: [{ held: { personId: ann, kept: false } }] } })).toEqual([]);
    expect(lines({ cast: { personId: ann, concentration: true, how: "slot", results: [] } })).toEqual([]);
    expect(lines({ cast: { personId: ann, concentration: true, how: "again", results: [] } })).toEqual(["poisoned"]);
    expect(lines({ cast: { personId: ann, concentration: false, how: "slot", results: [] } })).toEqual(["poisoned"]);
    // The casting that takes its place gives its own afterwards.
    expect(lastingOf([start, { gives: [held] }, { cast: { personId: ann, concentration: true, how: "slot", results: [] }, gives: [given({ personId: cy, who: "Cy", spell: "Hold" })] }]).map((g) => g.personId)).toEqual([cy]);
  });

  it("whoever did it going down or being kept from acting, when it is bound to them", () => {
    const bound = given({ bound: true });
    const down = (who: number): LastingLine => ({ book: { type: "damage", personId: who, taken: 9 }, stood: { before: { state: "up" }, after: { state: "dying" } } });
    expect(left([start, { gives: [bound] }, down(ann)])).toEqual([]);
    expect(left([start, { gives: [bound] }, down(cy)])).toEqual(["poisoned"]);
    expect(left([start, { gives: [given({})] }, down(ann)])).toEqual(["poisoned"]);
    expect(left([start, { gives: [bound] }, { gives: [given({ what: "stunned", personId: ann, by: cy, until: "fight" })] }])).toEqual(["stunned"]);
  });

  it("a line that lifts it: everything that fits every part the line names", () => {
    const both: LastingLine = { gives: [given({}), given({ what: "blinded" }), given({ what: "blinded", by: cy, source: "Dust" })] };
    expect(left([start, both, { lifts: [{ personId: bo, what: "poisoned" }] }])).toEqual(["blinded", "blinded"]);
    expect(left([start, both, { lifts: [{ personId: bo, by: ann, source: "Sting" }] }])).toEqual(["blinded"]);
    expect(left([start, both, { lifts: [{ personId: bo }] }])).toEqual([]);
    expect(left([start, both, { lifts: [{ personId: cy }] }])).toEqual(["poisoned", "blinded", "blinded"]);
  });

  it("the next attack roll by anyone uses up what waited for it", () => {
    const marked: LastingLine = { gives: [given({ what: "marked", until: "start" })] };
    expect(lastingLean(lastingOf([start, marked]), cy, bo, "Bo").better).toEqual(["Sting: Advantage on the next attack against Bo."]);
    expect(lastingLean(lastingOf([start, marked]), ann, bo, "Bo").better).toHaveLength(1);
    expect(left([start, marked, { attack: { personId: cy, targetId: ann } }])).toEqual(["marked"]);
    expect(left([start, marked, { attack: { personId: ann, targetId: bo } }])).toEqual([]);
    expect(left([start, marked, turn(bo), turn(ann)])).toEqual([]);
  });

  it("says what is rolled again as a turn ends, once for each thing that did it", () => {
    const save = { ability: "con", dc: 13 };
    const on = [given({ save }), given({ what: "blinded", save }), given({ what: "frightened", by: cy, source: "Roar", save: { ability: "wis", dc: 11 } }), given({ what: "stunned" }), given({ personId: cy, save })];
    expect(savesDue(on, bo)).toEqual([
      { ability: "con", dc: 13, by: ann, source: "Sting", what: ["poisoned", "blinded"], then: [] },
      { ability: "wis", dc: 11, by: cy, source: "Roar", what: ["frightened"], then: [] },
    ]);
    expect(savesDue(on, ann)).toEqual([]);
  });

  it("in a sentence for the player's screen", () => {
    expect(givenWords(given({ save: { ability: "con", dc: 13 } }))).toBe("Bo is Poisoned for a minute, with a saving throw to end it as each of their turns ends.");
    expect(givenWords(given({ what: "frightened", hurt: true, bound: true }))).toBe("Bo is Frightened for a minute, until they take damage.");
    expect(givenWords(given({ what: "marked", until: "start" }))).toBe("The next attack against Bo has Advantage until the next turn of whoever did it begins.");
    expect(givenWords(given({ what: "addled", until: "their-start" }))).toBe("Bo can make no Opportunity Attack until their next turn begins.");
    expect(givenWords(given({ what: "paralyzed", spell: "Hold" }))).toBe("Bo is Paralyzed for a minute, while Hold is held.");
  });
});

describe("what a feature leaves, and what somebody has done this turn", () => {
  it("fills in who and by whom, half a Speed, and the saving throw to make again", () => {
    const to = { personId: bo, who: "Bo", speed: 35 };
    expect(givenFrom([{ what: "speed", until: "start", amount: "half" }, { what: "marked", until: "start" }], to, ann, "Stunning Strike")).toEqual([
      // Half of 35 is 17, rounded down as the book rounds: 18 feet come off.
      { what: "speed", personId: bo, who: "Bo", by: ann, source: "Stunning Strike", until: "start", amount: -18 },
      { what: "marked", personId: bo, who: "Bo", by: ann, source: "Stunning Strike", until: "start" },
    ]);
    expect(givenFrom([{ what: "unconscious", until: "minute", again: true, hurt: true }], to, ann, "Knock Out", { ability: "con", dc: 15 })[0]).toMatchObject({ save: { ability: "con", dc: 15 }, hurt: true });
    expect(givenFrom([{ what: "frightened", until: "minute", bound: true }], to, ann, "Turn Undead", { ability: "wis", dc: 13 })[0]).toEqual({ what: "frightened", personId: bo, who: "Bo", by: ann, source: "Turn Undead", until: "minute", bound: true });
  });

  it("reads the hits and the features of the turn that is on, and nothing outside a fight", () => {
    const hit = (by: number, at: number, name: string, extras: string[] = [], landed = true, costs: string[] = ["attack"]): DoneLine => ({ attack: { personId: by, targetId: at, name, how: "melee", hit: landed, extras }, spends: { costs } });
    const use = (by: number, action: string): DoneLine => ({ use: { personId: by, action } });
    const begin: DoneLine = { fight: { type: "start", turn: ann } };
    const pass = (to: number): DoneLine => ({ fight: { type: "turn", turn: to } });
    expect(turnDone([hit(ann, bo, "Fists")], ann)).toBeNull();
    expect(turnDone([begin, { fight: { type: "end" } }], ann)).toBeNull();
    const done = turnDone([begin, hit(ann, bo, "Fists"), hit(ann, cy, "Fists", [], false), hit(bo, ann, "Club"), use(ann, "flurry-of-blows"), hit(ann, cy, "Unarmed Strike", ["sneak-attack"], true, ["strike"]), use(ann, "stunning-strike")], ann)!;
    expect(done.hits).toEqual([
      { targetId: bo, name: "Fists", how: "melee", extras: [], strike: false },
      { targetId: cy, name: "Unarmed Strike", how: "melee", extras: ["sneak-attack"], strike: true },
    ]);
    expect(done.used).toEqual(["flurry-of-blows", "stunning-strike"]);
    expect([timesUsed(done, "stunning-strike"), timesUsed(done, "rage")]).toEqual([1, 0]);
    expect(done.hits.map(flurryHit)).toEqual([false, true]);
    // A new turn, whoever's it is, begins the count again.
    expect(turnDone([begin, hit(ann, bo, "Fists"), use(ann, "stunning-strike"), pass(bo)], ann)).toEqual({ hits: [], used: [] });
  });
});

// ---- in a story --------------------------------------------------------------------------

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
    bookDice.die = () => 2;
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
  const scores = { str: 10, dex: 16, con: 12, int: 10, wis: 16, cha: 14 };
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const sword = { name: "Longsword", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" as const }], rider: "" };
  const blade = { name: "Shortsword", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 3, kind: "Piercing" as const }], rider: "Finesse." };
  /** Sam, of a class with a subclass from level 3; Sarah and Walter with their fists. Walter has Hit Points to spare. */
  const people = (cls: string, level: number): void => {
    setSheet(t.world, sam(), { scores, proficiency: 3, vitals: vitals(60, 9), attacks: [fists, sword, blade], character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores, subclass: level >= 3 } } } as never);
    setSheet(t.world, sarah(), { vitals: vitals(40, 5), attacks: [fists] });
    setSheet(t.world, walter(), { vitals: vitals(200, 1), attacks: [fists] });
  };
  /** Sam and Sarah against Walter, with Sam's turn first. */
  const brawl = async (): Promise<number> => {
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, { writing: false });
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action, ...more }, { writing: false });
  const refusal = (storyId: number, action: string, more: Record<string, unknown> = {}): string => {
    try {
      use(storyId, action, more);
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const strike = (storyId: number, by: number, at: number, name: string, more: Record<string, unknown> = {}): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: name, ...more }, { writing: false });
  const has = (storyId: number, who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name);
  const why = (storyId: number, action: string): string => usesView(t.world, storyId).find((u) => u.own)!.actions.find((a) => a.id === action)!.why;
  /** Who the form of a feature starts on. */
  const first = (storyId: number, action: string): number | undefined => {
    const ask = usesView(t.world, storyId).find((u) => u.own)!.actions.find((a) => a.id === action)!.asks.find((a) => a.kind === "target");
    return ask?.kind === "target" ? ask.first : undefined;
  };
  const card = (name: string, who: number): void => {
    const found = BOOK_CONDITIONS.find((c) => c.name === name) ?? fail(`no condition ${name}`);
    const input: ConditionInput = { ...found, cause: "", target: "", how: "", strength: 1, seen: "open" };
    giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };

  it("a Stunning Strike follows a hit, once a turn, and leaves its target Stunned until the Monk's next turn begins", async () => {
    people("monk", 5);
    const storyId = await brawl();
    // Before any hit, and after one with a weapon that is no Monk's.
    expect(why(storyId, "stunning-strike")).toBe("It follows a hit with a Monk weapon or an Unarmed Strike, and they have landed none this turn.");
    strike(storyId, sam(), walter(), "Longsword");
    expect(refusal(storyId, "stunning-strike", { target: walter() })).toContain("It follows a hit with a Monk weapon or an Unarmed Strike");
    expect(first(storyId, "stunning-strike")).toBeUndefined();
    strike(storyId, sam(), walter(), "Fists");
    // The form starts on the one who was just hit.
    expect(first(storyId, "stunning-strike")).toBe(walter());
    expect(refusal(storyId, "stunning-strike", { target: sarah() })).toBe("Sarah was not hit by them with a Monk weapon or an Unarmed Strike this turn.");
    // Walter rolls 10 against DC 14 and fails.
    const made = use(storyId, "stunning-strike", { target: walter() });
    expect(made.use!.saves![0]).toMatchObject({ success: false, dc: 14 });
    expect(made.gives).toEqual([{ what: "stunned", personId: walter(), who: "Walter Brask", by: sam(), source: "Stunning Strike", until: "start" }]);
    expect(made.use!.notes).toEqual(["Walter Brask is Stunned until the next turn of whoever did it begins."]);
    expect(last(storyId).text).toContain("Walter Brask is Stunned until the start of Sam Calloway's next turn.");
    expect(has(storyId, walter())).toEqual(["Stunned"]);
    expect(why(storyId, "stunning-strike")).toBe("Once a turn, and it is used this turn.");
    // Stunned, an attack on him has Advantage, and his own turn comes to nothing.
    next(storyId);
    expect(strike(storyId, sarah(), walter(), "Fists").attack!.mode).toBe("advantage");
    next(storyId);
    fightDo(t.world, storyId, { do: "play" }, { writing: false });
    expect(dice(storyId).some((d) => d.dice.attack?.personId === walter())).toBe(false);
    // Sam's turn has begun: it is over.
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(has(storyId, walter())).toEqual([]);
  });

  it("a Stunning Strike that is withstood halves the target's Speed and gives the next attack against it Advantage, once", async () => {
    people("monk", 5);
    const storyId = await brawl();
    strike(storyId, sam(), walter(), "Fists");
    bookDice.d20 = () => 19;
    const made = use(storyId, "stunning-strike", { target: walter() });
    bookDice.d20 = () => 10;
    expect(made.use!.saves![0]!.success).toBe(true);
    expect(made.gives!.map((g) => [g.what, g.amount ?? null, g.until])).toEqual([
      ["speed", -15, "start"],
      ["marked", null, "start"],
    ]);
    expect(has(storyId, walter())).toEqual([]);
    expect(vitalsNow(t.world, storyId, walter()).speed).toBe(15);
    next(storyId);
    const first = strike(storyId, sarah(), walter(), "Fists").attack!;
    expect(first.mode).toBe("advantage");
    expect(first.because).toContain("Stunning Strike: Advantage on the next attack against Walter Brask.");
    next(storyId);
    next(storyId);
    expect(vitalsNow(t.world, storyId, walter()).speed).toBe(30);
  });

  it("outside a fight nothing is counted: the line says what happened and that no turns will end it", async () => {
    people("monk", 5);
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    expect(why(storyId, "stunning-strike")).toBe("");
    const made = use(storyId, "stunning-strike", { target: walter() });
    expect(made.gives).toBeUndefined();
    expect(made.use!.notes).toEqual(["No fight is on, so no turns count how long it lasts: give the card by hand if it should."]);
    expect(has(storyId, walter())).toEqual([]);
  });

  it("a Cunning Strike's poison follows the hit that had its tick, and its saving throw is made again as each of the target's turns ends", async () => {
    people("rogue", 5);
    const storyId = await brawl();
    expect(refusal(storyId, "cunning-strike-save", { target: walter(), choice: "poison" })).toBe("It follows a hit with a Cunning Strike, and none was ticked on a hit of theirs this turn.");
    // Sarah stands beside Walter, so the Sneak Attack is there to give a die up from.
    next(storyId);
    strike(storyId, sarah(), walter(), "Fists");
    next(storyId);
    next(storyId);
    const hit = strike(storyId, sam(), walter(), "Shortsword", { extras: ["sneak-attack", "cunning-strike"] });
    expect(hit.attack!.extras).toEqual(["sneak-attack", "cunning-strike"]);
    const made = use(storyId, "cunning-strike-save", { target: walter(), choice: "poison" });
    expect(made.gives).toEqual([{ what: "poisoned", personId: walter(), who: "Walter Brask", by: sam(), source: "Cunning Strike (Poison)", until: "minute", save: { ability: "con", dc: 14 } }]);
    expect(has(storyId, walter())).toEqual(["Poisoned"]);
    expect(refusal(storyId, "cunning-strike-save", { target: walter(), choice: "trip" })).toBe("Each Cunning Strike ticked this turn has had its saving throw.");
    // Sam's and Sarah's turns end with nothing rolled; Walter's ends with his saving throw, which fails on a 10.
    next(storyId);
    next(storyId);
    const before = dice(storyId).length;
    next(storyId);
    const again = dice(storyId)[before]!;
    expect(again.text).toBe("Saving throw for Walter Brask, Constitution, against: Cunning Strike (Poison). Difficulty: 14. d20 rolled 10, total 10. Failed.");
    expect(again.dice.lifts).toBeUndefined();
    expect(has(storyId, walter())).toEqual(["Poisoned"]);
    // A round on he rolls 19, and it is over.
    next(storyId);
    next(storyId);
    bookDice.d20 = () => 19;
    next(storyId);
    const freed = dice(storyId).at(-2)!;
    expect(freed.dice.check).toMatchObject({ personId: walter(), kind: "save", success: true });
    expect(freed.dice.lifts).toEqual([{ personId: walter(), by: sam(), source: "Cunning Strike (Poison)" }]);
    expect(has(storyId, walter())).toEqual([]);
    // Nothing more is rolled for it.
    next(storyId);
    next(storyId);
    const count = dice(storyId).length;
    next(storyId);
    expect(dice(storyId).length).toBe(count + 1);
  });

  it("Turn Undead leaves those who fail Frightened and Incapacitated, until damage to them or the Cleric going down", async () => {
    people("cleric", 5);
    // Turn Undead turns the Undead and nobody else (docs/rulebook.md R129).
    setSheet(t.world, walter(), { vitals: vitals(200, 1), attacks: [fists], kind: "Undead" });
    const storyId = await brawl();
    expect(refusal(storyId, "turn-undead", {})).toBe("Say which Undead are turned: each of them in the scene they choose.");
    // Sear Undead's damage is dealt in the same line and does not end it.
    const made = use(storyId, "turn-undead", { targets: [walter()] });
    expect(made.use!.results?.length).toBe(1);
    expect(made.gives!.map((g) => [g.what, g.until, g.hurt, g.bound])).toEqual([
      ["frightened", "minute", true, true],
      ["incapacitated", "minute", true, true],
    ]);
    expect(has(storyId, walter()).sort()).toEqual(["Frightened", "Incapacitated"]);
    next(storyId);
    strike(storyId, sarah(), walter(), "Fists");
    expect(has(storyId, walter())).toEqual([]);
    // Turned again on Sam's next turn, and then Sam is brought down.
    next(storyId);
    next(storyId);
    use(storyId, "turn-undead", { targets: [walter()] });
    expect(has(storyId, walter())).toHaveLength(2);
    changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 60 }, { writing: false });
    expect(has(storyId, walter())).toEqual([]);
  });

  it("Lay On Hands takes Poisoned off, what a line left and a card alike, and is not spent on someone who is not Poisoned", async () => {
    people("paladin", 5);
    const storyId = await brawl();
    expect(refusal(storyId, "lay-on-hands-poison", { target: sarah() })).toBe("Sarah is not Poisoned: no card and no line of the fight says so.");
    card("Poisoned", sarah());
    const scene = t.world.currentScene(storyId)!.id;
    const gives: Given[] = [{ what: "poisoned", personId: sarah(), who: "Sarah", by: walter(), source: "Sting", until: "fight" }];
    t.world.addMessage({ storyId, sceneId: scene, turnId: null, role: "event", kind: "dice", text: "Walter stings.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, gives } });
    expect(has(storyId, sarah())).toEqual(["Poisoned"]);
    const made = use(storyId, "lay-on-hands-poison", { target: sarah() });
    expect(made.lifts).toEqual([{ personId: sarah(), what: "poisoned" }]);
    expect(made.use!.notes).toEqual(["The Poisoned card is taken off Sarah."]);
    expect(made.use!.spent).toEqual([{ id: "lay-on-hands", by: 5 }]);
    expect(has(storyId, sarah())).toEqual([]);
    expect(listConditions(t.world.rules.open, { personId: sarah() }).filter((c) => !c.ended)).toEqual([]);
  });

  it("an open hand follows a strike of the Flurry: Addle stops an Opportunity Attack, and Topple leaves its target on the ground", async () => {
    people("monk", 3);
    const storyId = await brawl();
    expect(why(storyId, "open-hand-technique")).toBe("It follows a hit with a strike of their Flurry of Blows, and they have made no Flurry this turn.");
    strike(storyId, sam(), walter(), "Fists");
    use(storyId, "flurry-of-blows");
    expect(why(storyId, "open-hand-technique")).toBe("No strike of their Flurry of Blows has hit this turn.");
    expect(strike(storyId, sam(), walter(), "Unarmed Strike").spends!.costs).toEqual(["strike"]);
    const addle = use(storyId, "open-hand-technique", { target: walter(), choice: "addle" });
    expect(addle.gives).toEqual([{ what: "addled", personId: walter(), who: "Walter Brask", by: sam(), source: "Open Hand Technique (Addle)", until: "their-start" }]);
    expect(why(storyId, "open-hand-technique")).toBe("Each strike of the Flurry that hit has had its effect.");
    expect(() => attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, { writing: false, chance: "An Opportunity Attack, as Sam Calloway leaves their reach." })).toThrow("Walter Brask can make no Opportunity Attack until their next turn begins.");
    // The second strike of the Flurry: Walter rolls 10 against DC 14 and goes down on the ground.
    strike(storyId, sam(), walter(), "Unarmed Strike");
    const topple = use(storyId, "open-hand-technique", { target: walter(), choice: "topple" });
    expect(topple.use!.saves![0]).toMatchObject({ ability: "dex", dc: 14, success: false });
    expect(has(storyId, walter())).toEqual(["Prone"]);
    // His own turn begins: he is up, and may strike at openings again.
    next(storyId);
    next(storyId);
    expect(has(storyId, walter())).toEqual([]);
  });
});
