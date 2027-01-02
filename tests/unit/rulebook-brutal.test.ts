// A Barbarian's Brutal Strike effects and Instinctive Pounce (src/shared/rulebook-brutal.ts, docs/rulebook.md R96):
// each effect is a tick beside the attack, and the app carries it out with the hit. Every rule is held against the
// rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { Attack } from "../../src/shared/rulebook-attack.ts";
import { BRUTAL_EFFECTS, FOLLOW, FORCEFUL, HAMSTRING, STAGGERED_WHY, STAGGERING, SUNDERING, brutalAsk, brutalDice, brutalDone, brutalMost, brutalNames, isBrutalTick } from "../../src/shared/rulebook-brutal.ts";
import { CLASS_NOTES, type ClassState } from "../../src/shared/rulebook-classes.ts";
import { heldTicks } from "../../src/shared/rulebook-hits.ts";
import { lastingAmount, lastingOf, lastingPlus, lastingSaves, savedIn, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { strikeOf, strikeTicks } from "../../src/shared/rulebook-strikes.ts";
import { feetLeft, useGives } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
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
    .replace(/\*/g, "");

const BARBARIAN = "classes/barbarian/barbarian-class-features";
const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
const proficiency = (level: number): number => 2 + Math.floor((level - 1) / 4);
const state = (level: number, cls = "barbarian"): ClassState => ({ cls: `class:${cls}`, level, sub: false, scores: SCORES, proficiency: proficiency(level), metamagic: [] }) as ClassState;
const ticks = (level: number, cls = "barbarian"): string[] => strikeTicks(state(level, cls), [], "melee", {}).map((t) => t.id);
const hit = (level: number, ticked: string[]) => strikeOf(state(level), [], ticked, { how: "melee", kind: "Slashing", targetHurt: false });

describe("a Brutal Strike's effects, held against the book", () => {
  it("has the book's four effects, at the levels the book brings them", () => {
    const nine = words(`${BARBARIAN}/level-9-brutal-strike`);
    expect(nine).toContain("and you can cause one Brutal Strike effect of your choice");
    expect(nine).toContain("Forceful Blow. The target is pushed 15 feet straight away from you. You can then move up to half your Speed straight toward the target without provoking Opportunity Attacks.");
    expect(nine).toContain("Hamstring Blow. The target's Speed is reduced by 15 feet until the start of your next turn. A target can be affected by only one Hamstring Blow at a time\u2014the most recent one.");
    const thirteen = words(`${BARBARIAN}/level-13-improved-brutal-strike`);
    expect(thirteen).toContain("Staggering Blow. The target has Disadvantage on the next saving throw it makes, and it can't make Opportunity Attacks until the start of your next turn.");
    expect(thirteen).toContain("Sundering Blow. Before the start of your next turn, the next attack roll made by another creature against the target gains a +5 bonus to the roll. An attack roll can gain only one Sundering Blow bonus.");
    expect(words(`${BARBARIAN}/level-17-improved-brutal-strike`)).toContain("you can use two different Brutal Strike effects whenever you use your Brutal Strike feature");
    expect(BRUTAL_EFFECTS.map((e) => [e.id, e.name, e.from])).toEqual([
      [FORCEFUL, "Forceful Blow", 9],
      [HAMSTRING, "Hamstring Blow", 9],
      [STAGGERING, "Staggering Blow", 13],
      [SUNDERING, "Sundering Blow", 13],
    ]);
    expect([brutalDice(9), brutalDice(16), brutalDice(17), brutalMost(9), brutalMost(16), brutalMost(17)]).toEqual([1, 1, 2, 1, 1, 2]);
  });

  it("offers each effect as a tick of its own, to a Barbarian of the level that has it", () => {
    expect(ticks(8)).toEqual(["reckless-attack"]);
    expect(ticks(9)).toEqual(["reckless-attack", "brutal-strike", FORCEFUL, FOLLOW, HAMSTRING]);
    expect(ticks(12)).toEqual(ticks(9));
    expect(ticks(13)).toEqual(["reckless-attack", "brutal-strike", FORCEFUL, FOLLOW, HAMSTRING, STAGGERING, SUNDERING]);
    expect(ticks(20)).toEqual(ticks(13));
    expect(ticks(20, "fighter").some(isBrutalTick)).toBe(false);
    // None is ticked when the panel opens, and each says what it does.
    for (const t of strikeTicks(state(13), [], "melee", {}).filter((x) => isBrutalTick(x.id))) {
      expect(t.start).toBe(false);
      expect(t.says.length).toBeGreaterThan(40);
    }
    expect(strikeTicks(state(9), [], "melee", {}).find((t) => t.id === "brutal-strike")!.says).toContain("One effect can go with it: tick it below.");
    expect(strikeTicks(state(17), [], "melee", {}).find((t) => t.id === "brutal-strike")!.says).toContain("Two different effects can go with it: tick them below.");
  });

  it("lets one effect go with a Brutal Strike, and two different ones from level 17", () => {
    expect(brutalAsk(9, [FORCEFUL])).toEqual({ effects: [FORCEFUL], follow: false, why: [] });
    expect(brutalAsk(9, [HAMSTRING, FORCEFUL])).toEqual({ effects: [FORCEFUL], follow: false, why: ["Hamstring Blow was left out: one effect goes with a Brutal Strike."] });
    // What their level has not brought is no tick of theirs.
    expect(brutalAsk(12, [STAGGERING, SUNDERING])).toEqual({ effects: [], follow: false, why: [] });
    expect(brutalAsk(13, [SUNDERING, STAGGERING]).effects).toEqual([STAGGERING]);
    expect(brutalAsk(17, [SUNDERING, FORCEFUL])).toEqual({ effects: [FORCEFUL, SUNDERING], follow: false, why: [] });
    expect(brutalAsk(17, [FORCEFUL, HAMSTRING, STAGGERING, SUNDERING])).toEqual({
      effects: [FORCEFUL, HAMSTRING],
      follow: false,
      why: ["Staggering Blow was left out: two different effects go with a Brutal Strike.", "Sundering Blow was left out: two different effects go with a Brutal Strike."],
    });
    // The move after a Forceful Blow needs a Forceful Blow.
    expect(brutalAsk(9, [FORCEFUL, FOLLOW])).toEqual({ effects: [FORCEFUL], follow: true, why: [] });
    expect(brutalAsk(9, [HAMSTRING, FOLLOW])).toEqual({ effects: [HAMSTRING], follow: false, why: ["Follow the Forceful Blow was left out: there is no Forceful Blow to follow."] });
    expect(brutalNames([SUNDERING, FORCEFUL])).toBe("a Forceful Blow and a Sundering Blow");
  });

  it("counts the effects only with the Brutal Strike they belong to", () => {
    expect(hit(9, ["brutal-strike"])).toMatchObject({ forgo: true, damageWhy: ["Brutal Strike: 1d10 more, and none of its effects: none was ticked."] });
    expect(hit(9, ["brutal-strike"]).brutal).toBeUndefined();
    const forceful = hit(9, ["brutal-strike", FORCEFUL, FOLLOW]);
    expect(forceful.brutal).toEqual({ effects: [FORCEFUL], follow: true });
    expect(forceful.damageWhy).toEqual(["Brutal Strike: 1d10 more, with a Forceful Blow."]);
    const two = hit(17, ["brutal-strike", STAGGERING, HAMSTRING, SUNDERING]);
    expect(two.brutal).toEqual({ effects: [HAMSTRING, STAGGERING], follow: false });
    expect(two.damageWhy).toEqual(["Brutal Strike: 2d10 more, with a Hamstring Blow and a Staggering Blow.", "Sundering Blow was left out: two different effects go with a Brutal Strike."]);
    // An effect without its Brutal Strike is nothing, and neither is one their level has not brought.
    expect(hit(13, [SUNDERING])).toEqual({ toHit: 0, damage: [], hitWhy: [], damageWhy: [] });
    expect(hit(9, ["brutal-strike", SUNDERING]).brutal).toBeUndefined();
    const scene = { strength: true, reckless: true, mine: true, attacked: true, fighting: true, used: [] as string[], raging: false };
    expect(heldTicks([FORCEFUL, FOLLOW], scene as never)).toEqual({ ticks: [], why: ["A Brutal Strike's effects were left out: they go with a Brutal Strike, and that was not ticked."] });
    expect(heldTicks(["rage-damage", HAMSTRING], scene as never)).toEqual({ ticks: ["rage-damage"], why: ["A Brutal Strike's effect was left out: it goes with a Brutal Strike, and that was not ticked."] });
    expect(heldTicks(["brutal-strike", FORCEFUL, FOLLOW], scene as never).ticks).toEqual(["brutal-strike", FORCEFUL, FOLLOW]);
    // Once a turn: a second Brutal Strike is left out, and its effects go with it.
    const second = heldTicks(["brutal-strike", FORCEFUL, FOLLOW], { ...scene, used: ["brutal-strike"] } as never);
    expect(second.ticks).toEqual([]);
    expect(second.why).toEqual(["Brutal Strike was left out: it is once a turn, and this turn has had it."]);
    // Without a Reckless Attack there is no Brutal Strike, and so none of its effects: one reason says it.
    expect(heldTicks(["brutal-strike", HAMSTRING], { ...scene, reckless: false } as never)).toEqual({ ticks: [], why: ["Brutal Strike was left out: it follows a Reckless Attack made with Strength."] });
  });
});

const [sam, sarah, walter] = [1, 2, 3];
const by = { id: sam, name: "Sam Calloway" };
const target = { id: sarah, name: "Sarah" };
const at = (more: Partial<Parameters<typeof brutalDone>[3]> = {}) => ({ fighting: true, melee: true, speed: 40, follow: false, staggered: false, ...more });

describe("what each effect comes to", () => {
  it("a Forceful Blow pushes the target away from everyone, and whoever follows stands beside them again", () => {
    expect(brutalDone([FORCEFUL], by, target, at())).toEqual({ gives: [], away: [{ personId: sarah, feet: 15 }], says: ["Forceful Blow: Sarah is driven 15 feet back."] });
    const followed = brutalDone([FORCEFUL], by, target, at({ follow: true }));
    expect(followed.away).toEqual([{ personId: sarah, feet: 15 }, { personId: sam, near: sarah }]);
    expect(followed.says).toEqual(["Forceful Blow: Sarah is driven 15 feet back. Sam Calloway goes straight after them and stands beside them again, and nobody gets an Opportunity Attack for it."]);
    // "You can then move up to half your Speed": half of 30 feet covers the 15, and half of 25 does not.
    expect(brutalDone([FORCEFUL], by, target, at({ follow: true, speed: 30 })).away).toEqual([{ personId: sarah, feet: 15 }, { personId: sam, near: sarah }]);
    const short = brutalDone([FORCEFUL], by, target, at({ follow: true, speed: 25 }));
    expect(short.away).toEqual([{ personId: sarah, feet: 15 }, { personId: sam, after: sarah, feet: 12 }]);
    expect(short.says[0]).toContain("Sam Calloway goes up to 12 feet straight after them");
    // After a thrown weapon the app does not know how far apart they stood.
    expect(brutalDone([FORCEFUL], by, target, at({ follow: true, melee: false })).away).toEqual([{ personId: sarah, feet: 15 }, { personId: sam, after: sarah, feet: 20 }]);
    // "Your Speed is 0": nobody follows.
    const held = brutalDone([FORCEFUL], by, target, at({ follow: true, speed: 0 }));
    expect(held.away).toEqual([{ personId: sarah, feet: 15 }]);
    expect(held.says[0]).toContain("Sam Calloway cannot follow: their Speed is 0.");
    // The push is no thing that lasts: it happens outside a fight as in one.
    expect(brutalDone([FORCEFUL], by, target, at({ fighting: false })).away).toEqual([{ personId: sarah, feet: 15 }]);
  });

  it("a Hamstring Blow, a Staggering Blow and a Sundering Blow leave on the target what the book says, until the Barbarian's next turn begins", () => {
    const base = { personId: sarah, who: "Sarah", by: sam };
    expect(brutalDone([HAMSTRING], by, target, at())).toEqual({
      gives: [{ ...base, what: "speed", source: "Hamstring Blow", until: "start", amount: -15, single: true }],
      away: [],
      says: ["Hamstring Blow: Sarah has 15 feet less Speed until Sam Calloway's next turn."],
    });
    expect(brutalDone([STAGGERING], by, target, at())).toEqual({
      gives: [
        { ...base, what: "staggered", source: "Staggering Blow", until: "fight" },
        { ...base, what: "addled", source: "Staggering Blow", until: "start" },
      ],
      away: [],
      says: ["Staggering Blow: Sarah has Disadvantage on their next saving throw, and makes no Opportunity Attack until Sam Calloway's next turn."],
    });
    // Its Disadvantage already rolled with the blow's own saving throw: only the Opportunity Attacks are left to keep off.
    const used = brutalDone([STAGGERING], by, target, at({ staggered: true }));
    expect(used.gives.map((g) => g.what)).toEqual(["addled"]);
    expect(used.says).toEqual(["Staggering Blow: Sarah makes no Opportunity Attack until Sam Calloway's next turn."]);
    expect(brutalDone([SUNDERING], by, target, at())).toEqual({
      gives: [{ ...base, what: "sundered", source: "Sundering Blow", until: "start", amount: 5 }],
      away: [],
      says: ["Sundering Blow: the next attack roll against Sarah by anyone but Sam Calloway gains +5, before Sam Calloway's next turn."],
    });
    // Outside a fight there are no turns for any of it to end with: it is told, and nothing is kept.
    const told = brutalDone([HAMSTRING, STAGGERING, SUNDERING], by, target, at({ fighting: false }));
    expect(told.gives).toEqual([]);
    expect(told.says).toHaveLength(3);
  });
});

describe("how what a Brutal Strike leaves is read back from the lines", () => {
  const start: LastingLine = { fight: { type: "start", turn: sam } };
  const turn = (who: number): LastingLine => ({ fight: { type: "turn", turn: who } });
  const left = (lines: (LastingLine | null)[]): string[] => lastingOf(lines).map((g) => g.what);
  const blow = (effects: Parameters<typeof brutalDone>[0], from = by): LastingLine => ({ attack: { personId: from.id, targetId: sarah, how: "melee", hit: true }, gives: brutalDone(effects, from, target, at()).gives });

  it("a Staggering Blow's Disadvantage is on the next saving throw, whatever it is against, and is used up by it", () => {
    const on = lastingOf([start, blow([STAGGERING])]);
    expect(lastingSaves(on, sarah).worse).toEqual([STAGGERED_WHY]);
    expect(lastingSaves(on, sarah, walter, "wis").worse).toEqual([STAGGERED_WHY]);
    expect(lastingSaves(on, sam).worse).toEqual([]);
    const after = (line: LastingLine): string[] => left([start, blow([STAGGERING]), line]);
    // Every way a saving throw is kept on a line: asked for by itself, a spell's, a class feature's, a Topple's, a subclass's with a blow, and the one to hold on to a spell.
    expect(after({ check: { personId: sarah, kind: "save", dice: [9, 4] } })).toEqual(["addled"]);
    expect(after({ check: { personId: sarah, kind: "save", dice: [] } })).toEqual(["addled"]);
    expect(after({ cast: { personId: walter, results: [{ targetId: sarah, save: { dc: 13 } }] } })).toEqual(["addled"]);
    expect(after({ use: { personId: walter, saves: [{ targetId: sarah, dice: [9, 4] }] } })).toEqual(["addled"]);
    expect(after({ attack: { personId: walter, targetId: sarah, hit: true, mastery: { name: "Topple", save: { dc: 13 } } } })).toEqual(["addled"]);
    expect(after({ attack: { personId: walter, targetId: sarah, hit: true }, own: [{ done: [{ save: { dc: 13 } }] }] })).toEqual(["addled"]);
    expect(after({ book: { type: "damage", personId: sarah, taken: 5 }, held: { personId: sarah, kept: true, dice: [9, 4] } })).toEqual(["addled"]);
    // What is no saving throw of theirs leaves it waiting: a check, an attack roll, somebody else's saving throw, a spell let go without a roll.
    expect(after({ check: { personId: sarah, kind: "check", dice: [9] } })).toEqual(["staggered", "addled"]);
    expect(after({ use: { personId: walter, saves: [{ targetId: sarah, dice: [9], skill: "athletics" }] } })).toEqual(["staggered", "addled"]);
    expect(after({ attack: { personId: sarah, targetId: sam, hit: true } })).toEqual(["staggered", "addled"]);
    expect(after({ check: { personId: walter, kind: "save", dice: [9] } })).toEqual(["staggered", "addled"]);
    expect(after({ held: { personId: sarah, kept: false, dice: [] } })).toEqual(["staggered", "addled"]);
    expect(savedIn({ check: { personId: sarah, kind: "save", dice: [9] }, held: { personId: walter, kept: true, dice: [3] } })).toEqual([sarah, walter]);
    // "it can't make Opportunity Attacks until the start of your next turn": that part ends there, and the Disadvantage waits on.
    expect(left([start, blow([STAGGERING]), turn(sarah), turn(walter)])).toEqual(["staggered", "addled"]);
    expect(left([start, blow([STAGGERING]), turn(sarah), turn(walter), turn(sam)])).toEqual(["staggered"]);
    expect(left([start, blow([STAGGERING]), { fight: { type: "end" } }])).toEqual([]);
  });

  it("a Sundering Blow's +5 is for the next attack roll by another creature, before the Barbarian's next turn", () => {
    const on = lastingOf([start, blow([SUNDERING])]);
    expect(lastingPlus(on, walter, sarah, "Sarah")).toEqual({ amount: 5, why: "Sundering Blow: +5 on the next attack roll against Sarah." });
    // "made by another creature": not the Barbarian's own, and not an attack on somebody else.
    expect(lastingPlus(on, sam, sarah, "Sarah")).toBeNull();
    expect(lastingPlus(on, walter, sam, "Sam Calloway")).toBeNull();
    const after = (...lines: LastingLine[]): string[] => left([start, blow([SUNDERING]), ...lines]);
    expect(after({ attack: { personId: sam, targetId: sarah, hit: true } })).toEqual(["sundered"]);
    expect(after({ attack: { personId: walter, targetId: sam, hit: true } })).toEqual(["sundered"]);
    // Hit or miss, the roll was made.
    expect(after({ attack: { personId: walter, targetId: sarah, hit: false } })).toEqual([]);
    // A spell's attack roll is an attack roll, and a spell with a saving throw is none.
    expect(after({ cast: { personId: walter, results: [{ targetId: sarah, attack: {} }] } })).toEqual([]);
    expect(after({ cast: { personId: walter, results: [{ targetId: sarah, save: {} }] } })).toEqual(["sundered"]);
    expect(after(turn(sarah), turn(walter))).toEqual(["sundered"]);
    expect(after(turn(sarah), turn(walter), turn(sam))).toEqual([]);
    // "An attack roll can gain only one Sundering Blow bonus": two Barbarians' blows give one +5, and that roll uses up both.
    const two = [start, blow([SUNDERING]), blow([SUNDERING], { id: walter, name: "Walter Brask" })];
    expect(left(two)).toEqual(["sundered"]);
    const both = lastingOf([start, blow([SUNDERING]), turn(walter), blow([SUNDERING], { id: walter, name: "Walter Brask" })]);
    expect(both.map((g) => g.by)).toEqual([walter]);
    expect(lastingPlus(both, 4, sarah, "Sarah")!.amount).toBe(5);
  });

  it("only the newest Hamstring Blow counts, whoever dealt it", () => {
    const one = lastingOf([start, blow([HAMSTRING])]);
    expect(lastingAmount(one, sarah, "speed")).toBe(-15);
    const again = lastingOf([start, blow([HAMSTRING]), blow([HAMSTRING])]);
    expect(lastingAmount(again, sarah, "speed")).toBe(-15);
    const other = lastingOf([start, blow([HAMSTRING]), blow([HAMSTRING], { id: walter, name: "Walter Brask" })]);
    expect(other.map((g) => [g.what, g.by])).toEqual([["speed", walter]]);
    expect(lastingAmount(other, sarah, "speed")).toBe(-15);
    // It is the newer Barbarian's turn that ends it now.
    expect(lastingAmount(lastingOf([start, blow([HAMSTRING]), blow([HAMSTRING], { id: walter, name: "Walter Brask" }), turn(sam)]), sarah, "speed")).toBe(-15);
    expect(lastingAmount(lastingOf([start, blow([HAMSTRING]), blow([HAMSTRING], { id: walter, name: "Walter Brask" }), turn(walter)]), sarah, "speed")).toBe(0);
    // Something else that slows them is not a Hamstring Blow, and adds up with it.
    const slowed: Given = { what: "speed", personId: sarah, who: "Sarah", by: walter, source: "A net", until: "fight", amount: -10 };
    expect(lastingAmount(lastingOf([start, { gives: [slowed] }, blow([HAMSTRING])]), sarah, "speed")).toBe(-25);
    expect(left([start, blow([HAMSTRING]), turn(sarah), turn(sam)])).toEqual([]);
  });

  it("has a few words for each on a fighter's card", () => {
    const given = (what: Given["what"], amount?: number): Given => ({ what, personId: sarah, who: "Sarah", by: sam, source: "A blow", until: "start", ...(amount === undefined ? {} : { amount }) });
    expect(givenShort(given("staggered"))).toBe("next saving throw worse");
    expect(givenShort(given("sundered", 5))).toBe("next attack against them +5");
    expect(givenShort(given("speed", -15))).toBe("Speed \u221215");
  });
});

describe("Instinctive Pounce", () => {
  it("adds half their Speed to the turn a Rage is entered in, from level 7", () => {
    expect(words(`${BARBARIAN}/level-7-instinctive-pounce`)).toContain("As part of the Bonus Action you take to enter your Rage, you can move up to half your Speed.");
    expect(useGives("rage", 7, "")).toEqual({ gives: { half: true } });
    expect(useGives("rage", 20, "")).toEqual({ gives: { half: true } });
    expect(useGives("rage", 6, "")).toEqual({});
    expect(useGives("rage-end", 7, "")).toEqual({});
  });

  it("is no longer left to the player in the notes, and neither is a Brutal Strike's effect", () => {
    const own = CLASS_NOTES.barbarian.own.filter((f) => ["Instinctive Pounce", "Brutal Strike", "Improved Brutal Strike"].includes(f.name));
    expect(own.map((f) => [f.level, f.name, f.ways])).toEqual([
      [7, "Instinctive Pounce", ["turn"]],
      [9, "Brutal Strike", ["roll"]],
      [13, "Improved Brutal Strike", ["roll"]],
      [17, "Improved Brutal Strike", ["roll"]],
    ]);
    for (const f of own) expect(f.does).not.toMatch(/yours to say|Say it in what you write/);
  });
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 15;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  const id = (name: string): number => personId(t.world, name);
  const vitals = (hpMax: number, initiative: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const sword: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  const maul: Attack = { name: "Maul", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 2, sides: 6, plus: 3, kind: "Bludgeoning" }], rider: "Mastery, Topple: as the book has it." };
  const PLAIN = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  /** Sam is a Barbarian of a level with a sword and a maul. Sarah has 120 Hit Points behind an Armor Class of 13, and Walter stands with Sam. */
  const ready = async (level: number, theirs: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, id("Sam Calloway"), {
      scores: SCORES,
      proficiency: proficiency(level),
      vitals: vitals(90, 9, { speed: 40, hitDice: { count: level, die: 12 } }),
      attacks: [sword, maul],
      character: { cls: "class:barbarian", level, background: null, species: null, choices: null },
    } as never);
    setSheet(t.world, id("Walter Brask"), { scores: PLAIN, proficiency: 2, vitals: vitals(40, 5), attacks: [sword] } as never);
    setSheet(t.world, id("Sarah"), { scores: PLAIN, proficiency: 2, vitals: vitals(120, 1), attacks: [sword], ...theirs } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const fight = (storyId: number): void => {
    fightDo(
      t.world,
      storyId,
      {
        do: "start",
        fighters: [
          { personId: id("Sam Calloway"), side: "with", surprised: false },
          { personId: id("Walter Brask"), side: "with", surprised: false },
          { personId: id("Sarah"), side: "against", surprised: false },
        ],
      },
      { writing: false },
    );
    expect(fightNow(t.world, storyId)!.turn).toBe(id("Sam Calloway"));
  };
  const next = (storyId: number): void => void fightDo(t.world, storyId, { do: "next" }, { writing: false });
  const strike = (storyId: number, extras: string[], more: Record<string, unknown> = {}): DiceRoll =>
    attackWith(t.world, storyId, { personId: id("Sam Calloway"), targetId: id("Sarah"), attack: "Longsword", extras: ["reckless-attack", "brutal-strike", ...extras], ...more }, { writing: false });
  const state_ = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const last = (storyId: number): string => state_(storyId).messages.at(-1)!.text;
  const on = (storyId: number, who: string): string[] => lastingNow(t.world, storyId).filter((g) => g.personId === id(who)).map((g) => g.what);
  const beside = (storyId: number, a: string, b: string): boolean => stanceNow(t.world, storyId).near.get(id(a))?.has(id(b)) === true;

  it("a Forceful Blow drives the target away, and the Barbarian who follows stands beside them again", async () => {
    const storyId = await ready(9);
    fight(storyId);
    const blow = strike(storyId, [FORCEFUL]);
    // 1d8 (a 4) + 3, and the Brutal Strike's 1d10 (a 4).
    expect(blow.attack).toMatchObject({ hit: true, mode: "normal", extras: ["reckless-attack", "brutal-strike", FORCEFUL] });
    expect(blow.attack!.because).toContain("Brutal Strike: 1d10 more, with a Forceful Blow.");
    expect(blow.away).toEqual([{ personId: id("Sarah"), feet: 15 }]);
    expect(blow.gives).toBeUndefined();
    expect(last(storyId)).toContain("Forceful Blow: Sarah is driven 15 feet back.");
    // The line's own words for the screen have it too.
    expect(blow.attack!.lays).toBe("Forceful Blow: Sarah is driven 15 feet back.");
    expect(beside(storyId, "Sam Calloway", "Sarah")).toBe(false);
    // Once a turn: the second attack of the turn has no Brutal Strike, and no effect of one.
    const second = strike(storyId, [FORCEFUL]);
    expect(second.attack!.because).toContain("Brutal Strike was left out: it is once a turn, and this turn has had it.");
    expect(second.away).toBeUndefined();
    expect(beside(storyId, "Sam Calloway", "Sarah")).toBe(true);
    // Their next turn: pushed again and followed, with half of 40 feet to cover the 15.
    next(storyId);
    next(storyId);
    next(storyId);
    const followed = strike(storyId, [FORCEFUL, FOLLOW]);
    expect(followed.attack!.extras).toEqual(["reckless-attack", "brutal-strike", FORCEFUL, FOLLOW]);
    expect(followed.away).toEqual([{ personId: id("Sarah"), feet: 15 }, { personId: id("Sam Calloway"), near: id("Sarah") }]);
    expect(last(storyId)).toContain("Sam Calloway goes straight after them and stands beside them again");
    expect(beside(storyId, "Sam Calloway", "Sarah")).toBe(true);
  });

  it("a Hamstring Blow takes 15 feet off the target's Speed until the Barbarian's next turn begins", async () => {
    const storyId = await ready(9);
    fight(storyId);
    expect(vitalsNow(t.world, storyId, id("Sarah")).speed).toBe(30);
    const blow = strike(storyId, [HAMSTRING, FORCEFUL]);
    // One effect at level 9: the first in the book's order goes, and the other is left out with a line.
    expect(blow.attack!.because).toContain("Hamstring Blow was left out: one effect goes with a Brutal Strike.");
    expect(blow.attack!.extras).toEqual(["reckless-attack", "brutal-strike", FORCEFUL]);
    next(storyId);
    next(storyId);
    next(storyId);
    const cut = strike(storyId, [HAMSTRING]);
    expect(cut.gives).toEqual([{ personId: id("Sarah"), who: "Sarah", by: id("Sam Calloway"), what: "speed", source: "Hamstring Blow", until: "start", amount: -15, single: true }]);
    expect(last(storyId)).toContain("Hamstring Blow: Sarah has 15 feet less Speed until Sam Calloway's next turn.");
    expect(vitalsNow(t.world, storyId, id("Sarah")).speed).toBe(15);
    next(storyId);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(id("Sarah"));
    expect(vitalsNow(t.world, storyId, id("Sarah")).speed).toBe(15);
    next(storyId);
    expect(vitalsNow(t.world, storyId, id("Sarah")).speed).toBe(30);
  });

  it("a Staggering Blow has the target's next saving throw rolled with Disadvantage, and keeps their Opportunity Attacks off", async () => {
    const storyId = await ready(13);
    fight(storyId);
    const blow = strike(storyId, [STAGGERING]);
    expect(blow.gives!.map((g) => [g.what, g.until])).toEqual([
      ["staggered", "fight"],
      ["addled", "start"],
    ]);
    expect(last(storyId)).toContain("Staggering Blow: Sarah has Disadvantage on their next saving throw, and makes no Opportunity Attack until Sam Calloway's next turn.");
    expect(on(storyId, "Sarah")).toEqual(["staggered", "addled"]);
    // A check is no saving throw: it is rolled as ever, and the Disadvantage waits.
    const check = rollCheckNow(t.world, storyId, { personId: id("Sarah"), kind: "check", ability: "str", skill: "athletics", dc: 10 }, { writing: false });
    expect(check.check!.mode).toBe("normal");
    expect(on(storyId, "Sarah")).toEqual(["staggered", "addled"]);
    // The next saving throw has it, whatever it is against, and uses it up.
    const save = rollCheckNow(t.world, storyId, { personId: id("Sarah"), kind: "save", ability: "wis", dc: 10 }, { writing: false });
    expect(save.check).toMatchObject({ mode: "disadvantage" });
    expect(save.check!.dice).toHaveLength(2);
    expect(save.check!.because).toContain(STAGGERED_WHY);
    expect(on(storyId, "Sarah")).toEqual(["addled"]);
    const then = rollCheckNow(t.world, storyId, { personId: id("Sarah"), kind: "save", ability: "wis", dc: 10 }, { writing: false });
    expect(then.check!.mode).toBe("normal");
    // "until the start of your next turn": the Opportunity Attacks are theirs again as Sam's turn comes round.
    next(storyId);
    next(storyId);
    expect(on(storyId, "Sarah")).toEqual(["addled"]);
    next(storyId);
    expect(on(storyId, "Sarah")).toEqual([]);
  });

  it("has the blow's own saving throw take a Staggering Blow's Disadvantage: a Topple's, or the one to hold on to a spell", async () => {
    expect(words("rules-glossary/rules-definitions/simultaneous-effects")).toContain("If two or more things happen at the same time on a turn, the person at the game table\u2014player or GM\u2014whose turn it is decides the order in which those things happen.");
    const storyId = await ready(13, { casting: { ability: "wis", level: 5, slots: [4, 3, 2], spells: [{ name: "Detect Magic" }] } });
    castSpell(t.world, storyId, { personId: id("Sarah"), spell: "Detect Magic" }, { writing: false });
    fight(storyId);
    // A sword has no Topple: the saving throw the blow brings is the one to hold on to the spell.
    const blow = strike(storyId, [STAGGERING]);
    expect(blow.held).toMatchObject({ spell: "Detect Magic", why: "damage", mode: "disadvantage" });
    expect(blow.held!.dice).toHaveLength(2);
    expect(blow.held!.because).toContain(STAGGERED_WHY);
    // Used up with the blow: only the Opportunity Attacks are kept off after it.
    expect(blow.gives!.map((g) => g.what)).toEqual(["addled"]);
    expect(last(storyId)).toContain("Staggering Blow: Sarah makes no Opportunity Attack until Sam Calloway's next turn.");
    expect(on(storyId, "Sarah")).toEqual(["addled"]);
    // With a Maul the Topple's saving throw comes first, and has it; the one for the spell is then rolled as ever.
    next(storyId);
    next(storyId);
    next(storyId);
    const toppling = strike(storyId, [STAGGERING], { attack: "Maul" });
    expect(toppling.attack!.mastery).toMatchObject({ name: "Topple" });
    expect(toppling.attack!.mastery!.save!.dice).toHaveLength(2);
    if (toppling.held) expect(toppling.held.mode).toBe("normal");
    expect(toppling.gives!.filter((g) => g.what === "staggered")).toEqual([]);
  });

  it("a Sundering Blow adds 5 to the next attack roll somebody else makes against the target", async () => {
    const storyId = await ready(13);
    fight(storyId);
    const blow = strike(storyId, [SUNDERING]);
    expect(blow.gives).toEqual([{ personId: id("Sarah"), who: "Sarah", by: id("Sam Calloway"), what: "sundered", source: "Sundering Blow", until: "start", amount: 5 }]);
    expect(last(storyId)).toContain("Sundering Blow: the next attack roll against Sarah by anyone but Sam Calloway gains +5, before Sam Calloway's next turn.");
    // Sam's own second attack is not "another creature": no +5, and it stays for whoever is.
    const own = strike(storyId, []);
    expect(own.attack!.bonus).toBe(5);
    expect(on(storyId, "Sarah")).toEqual(["sundered"]);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(id("Walter Brask"));
    const walters = attackWith(t.world, storyId, { personId: id("Walter Brask"), targetId: id("Sarah"), attack: "Longsword" }, { writing: false });
    expect(walters.attack!.bonus).toBe(10);
    expect(walters.total).toBe(25);
    expect(walters.attack!.because).toContain("Sundering Blow: +5 on the next attack roll against Sarah.");
    expect(on(storyId, "Sarah")).toEqual([]);
  });

  it("goes with two effects at once from level 17, and does nothing on a miss or to somebody the blow brought down", async () => {
    const storyId = await ready(17);
    fight(storyId);
    const blow = strike(storyId, [SUNDERING, HAMSTRING, STAGGERING]);
    expect(blow.attack!.extras).toEqual(["reckless-attack", "brutal-strike", HAMSTRING, STAGGERING]);
    expect(blow.attack!.because).toContain("Brutal Strike: 2d10 more, with a Hamstring Blow and a Staggering Blow.");
    expect(blow.attack!.because).toContain("Sundering Blow was left out: two different effects go with a Brutal Strike.");
    expect(blow.gives!.map((g) => g.what)).toEqual(["speed", "staggered", "addled"]);
    // A miss: the Advantage was given up for nothing, and nothing is left on anyone.
    next(storyId);
    next(storyId);
    next(storyId);
    bookDice.d20 = () => 2;
    const missed = strike(storyId, [FORCEFUL, SUNDERING]);
    expect(missed.attack).toMatchObject({ hit: false, extras: ["reckless-attack", "brutal-strike"] });
    expect(missed.gives).toBeUndefined();
    expect(missed.away).toBeUndefined();
    // Brought down by the blow, they are not pushed about or slowed.
    bookDice.d20 = () => 15;
    next(storyId);
    next(storyId);
    next(storyId);
    bookDice.die = () => 12;
    const sheetHp = standingIn(t.world, storyId, id("Sarah")).standing.hp;
    expect(sheetHp).toBeGreaterThan(0);
    let felled = strike(storyId, [FORCEFUL, HAMSTRING]);
    for (let i = 0; i < 6 && standingIn(t.world, storyId, id("Sarah")).standing.state === "up"; i++) {
      next(storyId);
      next(storyId);
      next(storyId);
      felled = strike(storyId, [FORCEFUL, HAMSTRING]);
    }
    expect(standingIn(t.world, storyId, id("Sarah")).standing.state).not.toBe("up");
    expect(felled.attack!.hit).toBe(true);
    expect(felled.away).toBeUndefined();
    // Nothing of the two effects: what is left is the sword she let go of as she fell (docs/rulebook.md R280).
    expect(felled.gives!.map((g) => g.what)).toEqual(["dropped"]);
  });

  it("is told and not kept outside a fight", async () => {
    const storyId = await ready(13);
    const blow = strike(storyId, [SUNDERING]);
    expect(blow.attack!.hit).toBe(true);
    expect(blow.gives).toBeUndefined();
    expect(last(storyId)).toContain("Sundering Blow: the next attack roll against Sarah by anyone but Sam Calloway gains +5");
    expect(lastingNow(t.world, storyId)).toEqual([]);
  });

  it("Instinctive Pounce: entering a Rage adds half their Speed to the turn, from level 7", async () => {
    const storyId = await ready(7);
    fight(storyId);
    const before = turnLeftNow(t.world, storyId, id("Sam Calloway"))!.left;
    expect(feetLeft(before, 40)).toBe(40);
    const raged = useFeature(t.world, storyId, { personId: id("Sam Calloway"), action: "rage" }, { writing: false });
    expect(raged.use!.notes).toContain("Instinctive Pounce: in a fight, half their Speed is added to how far they can move this turn.");
    const after = turnLeftNow(t.world, storyId, id("Sam Calloway"))!.left;
    expect(after.halves).toBe(1);
    expect(feetLeft(after, 40)).toBe(60);
  });

  it("Instinctive Pounce: a Barbarian of level 6 gets no move with their Rage", async () => {
    const storyId = await ready(6);
    fight(storyId);
    const raged = useFeature(t.world, storyId, { personId: id("Sam Calloway"), action: "rage" }, { writing: false });
    expect(raged.use!.notes.join(" ")).not.toContain("Instinctive Pounce");
    const after = turnLeftNow(t.world, storyId, id("Sam Calloway"))!.left;
    expect(after.halves).toBe(0);
    expect(feetLeft(after, 40)).toBe(40);
  });
});
