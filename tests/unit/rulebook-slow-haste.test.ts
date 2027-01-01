// Slow and Haste, whole: what each does besides Speed and Armor Class is the app's to keep (docs/rulebook.md R99).
// Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { GIVEN_IDS, SLOWED_SAVE, givenWords, lastingOf, lastingPenalty, lastingSaves, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import { SLOW_FAILS, castHead } from "../../src/shared/rulebook-spells.ts";
import { feetLeft, limitMissing, limitWhy, missing, slowMissing, slowWhy, slowWords, turnsLeft, type TurnLeft } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { leftOf } from "../../src/shared/rulebook-classes.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { usesNow, vitalsNow } from "../../src/server/rulebook/used.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
/** A section's words as the book prints them, with a plain apostrophe and minus sign and no marks for italics. */
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
/** The same for a spell. */
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);

const SLOW = "Slow: on their turn they can take an action or a Bonus Action, not both, and make one attack with an Attack action";

describe("what the book says", () => {
  it("Slow takes 2 off Dexterity saving throws, and holds a turn to an action or a Bonus Action and one attack", () => {
    const slow = spell("spell:slow");
    expect(slow).toContain("An affected target's Speed is halved, it takes a -2 penalty to AC and Dexterity saving throws, and it can't take Reactions.");
    expect(slow).toContain("On its turns, it can take either an action or a Bonus Action, not both, and it can make only one attack if it takes the Attack action.");
    expect(slow).toContain("If it casts a spell with a Somatic component, there is a 25 percent chance the spell fails as a result of the target making the spell's gestures too slowly.");
    expect(SLOWED_SAVE).toBe(2);
    expect(SLOW_FAILS).toBe(25);
  });

  it("a Multiattack is made with the Attack action, and Nick's attack is part of it", () => {
    const multi = words("monsters/parts-of-a-stat-block/actions/multiattack");
    expect(multi).toContain("Some creatures can make more than one attack when they take the Attack action.");
    expect(multi).toContain("This entry details the attacks a creature can make, as well as any additional abilities it can use, as part of the Attack action.");
    expect(words("equipment/weapons/mastery-properties/nick")).toContain("When you make the extra attack of the Light property, you can make it as part of the Attack action instead of as a Bonus Action.");
    expect(words("equipment/weapons/properties/light")).toContain("you can make one extra attack as a Bonus Action later on the same turn.");
  });

  it("Haste gives Armor Class, Advantage on Dexterity saving throws and an action for five things, and takes a turn when it ends", () => {
    const haste = spell("spell:haste");
    expect(haste).toContain("Until the spell ends, the target's Speed is doubled, it gains a +2 bonus to Armor Class, it has Advantage on Dexterity saving throws, and it gains an additional action on each of its turns.");
    expect(haste).toContain("That action can be used to take only the Attack (one attack only), Dash, Disengage, Hide, or Utilize action.");
    expect(haste).toContain("When the spell ends, the target is Incapacitated and has a Speed of 0 until the end of its next turn, as a wave of lethargy washes over it.");
  });

  it("a spell held is let go of the moment another is begun, and Subtle Spell needs no gesture", () => {
    expect(words("rules-glossary/rules-definitions/concentration")).toContain("You lose Concentration on an effect the moment you start casting a spell that requires Concentration or activate another effect that requires Concentration.");
    expect(words("classes/sorcerer/metamagic-options/subtle-spell")).toContain("you can spend 1 Sorcery Point to cast it without any Verbal, Somatic, or Material components");
  });

  it("the spells have the components the app goes by", () => {
    const somatic = (id: string): boolean => (book.entry(id) ?? fail(`no entry ${id}`)).entry.kind === "spell" && (book.entry(id)!.entry as { components: { somatic: boolean } }).components.somatic;
    expect(somatic("spell:fire-bolt")).toBe(true);
    expect(somatic("spell:fireball")).toBe(true);
    expect(somatic("spell:hold-person")).toBe(true);
    expect(somatic("spell:vicious-mockery")).toBe(false);
  });
});

describe("the turn of someone slowed, by itself", () => {
  const fresh = turnsLeft([])(1);
  const slowed = (plain: Partial<TurnLeft>): TurnLeft => ({ ...fresh, ...plain, slow: { source: "Slow", plain: { ...fresh, ...plain } } });

  it("says why, by what the turn has had", () => {
    expect(slowWhy(slowed({}).slow!)).toBe(`${SLOW}.`);
    expect(slowWhy(slowed({ acted: true }).slow!)).toBe(`${SLOW}, and they have taken their action.`);
    expect(slowWhy(slowed({ bonus: false }).slow!)).toBe(`${SLOW}, and they have taken their Bonus Action.`);
    expect(slowWhy(slowed({}).slow!, true)).toBe(`${SLOW}, and this takes both.`);
    expect(slowWords(slowed({}).slow!)).toBe("Slow: the action or the Bonus Action, not both, and one attack");
  });

  it("refuses what takes an action and a Bonus Action at once, and nothing else by itself", () => {
    expect(slowMissing(fresh, { costs: ["action", "bonus"] })).toBe("");
    expect(slowMissing(slowed({}), { costs: ["action"] })).toBe("");
    expect(slowMissing(slowed({}), { costs: ["bonus"] })).toBe("");
    expect(slowMissing(slowed({}), { costs: ["bonus", "nick"] })).toBe("");
    expect(slowMissing(slowed({}), { costs: ["magic", "bonus"] })).toBe(`${SLOW}, and this takes both.`);
    expect(limitMissing(slowed({}), { costs: ["attack", "bonus"] })).toBe(`${SLOW}, and this takes both.`);
    // A move is theirs beside either.
    expect(limitMissing(slowed({}), { costs: ["action"], feet: 15 })).toBe("");
  });

  it("gives the limit's reason only where the limit alone is in the way", () => {
    const fits = (costs: Parameters<typeof missing>[2]) => (left: TurnLeft) => missing(left, true, costs) === "";
    // Their action is taken, so the Bonus Action is not there: without Slow it would be.
    const acted = { ...slowed({ acted: true, actions: 0 }), bonus: false };
    expect(limitWhy(acted, fits(["bonus"]))).toBe(`${SLOW}, and they have taken their action.`);
    // A second action is no more there without Slow than with it.
    expect(limitWhy(acted, fits(["action"]))).toBe("");
    // Nothing had yet: nothing is in the way.
    expect(limitWhy(slowed({}), fits(["bonus"]))).toBe("");
    expect(limitWhy(fresh, fits(["bonus"]))).toBe("");
  });
});

describe("what a line keeps", () => {
  const ann = 1;
  const bo = 2;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const given = (what: Given["what"], more: Partial<Given> = {}): Given => ({ what, personId: bo, who: "Bo", by: ann, source: what === "hasted" ? "Haste" : "Slow", until: "minute", ...more });

  it("both are things a line can keep, with words for the screen", () => {
    expect(GIVEN_IDS).toContain("slowed");
    expect(GIVEN_IDS).toContain("hasted");
    expect(givenShort(given("slowed"))).toBe("slowed");
    expect(givenShort(given("hasted"))).toBe("hasted");
    expect(givenWords(given("slowed"))).toBe("Bo takes 2 off Dexterity saving throws, takes an action or a Bonus Action on their turn and not both, makes one attack with an Attack action, and fails one time in four at a spell that needs gestures for a minute.");
    expect(givenWords(given("hasted", { spell: "Haste" }))).toBe("Bo has Advantage on Dexterity saving throws, twice their Speed and one action more on their turn, and loses their next turn when it ends for a minute, while Haste is held.");
    expect(spellKeeps("Haste", "Ann", true)).toContain("The target has 2 more Armor Class for a minute, while Haste is held.");
  });

  it("Slow takes 2 off a Dexterity saving throw and no other, once", () => {
    const on = [given("slowed"), given("slowed", { by: 3 })];
    expect(lastingPenalty(on, bo, "dex")).toEqual({ amount: -2, why: "Slow: 2 less on a Dexterity saving throw." });
    expect(lastingPenalty(on, bo, "wis")).toBeNull();
    expect(lastingPenalty(on, ann, "dex")).toBeNull();
  });

  it("Haste gives Advantage on a Dexterity saving throw and no other, said once", () => {
    const on = [given("hasted"), given("hasted", { by: 3 })];
    expect(lastingSaves(on, bo, undefined, "dex").better).toEqual(["Haste: Advantage on Dexterity saving throws."]);
    expect(lastingSaves(on, bo, undefined, "con").better).toEqual([]);
    expect(lastingSaves(on, ann, undefined, "dex").better).toEqual([]);
  });

  it("Haste is kept with what follows its end, which no Concentration holds", () => {
    const [ac, hasted] = givenFrom(SPELL_LEAVES.Haste!.leaves, to, ann, "Haste", undefined, { held: true });
    expect(ac).toEqual({ what: "ac", personId: bo, who: "Bo", by: ann, source: "Haste", until: "minute", amount: 2, cast: true, spell: "Haste" });
    expect(hasted).toMatchObject({ what: "hasted", until: "minute", cast: true, spell: "Haste" });
    expect(hasted!.after).toEqual([
      { what: "incapacitated", personId: bo, who: "Bo", by: ann, source: "Haste", until: "their-end", cast: true },
      { what: "speed", personId: bo, who: "Bo", by: ann, source: "Haste", until: "their-end", amount: -30, cast: true },
    ]);
  });

  describe("what follows the end takes hold as it goes", () => {
    const cy = 3;
    const start: LastingLine = { fight: { type: "start", turn: ann, round: 1, fighters: [{ personId: ann }, { personId: bo }, { personId: cy }] } };
    const turn = (who: number, round: number): LastingLine => ({ fight: { type: "turn", turn: who, round } });
    const cast: LastingLine = { cast: { personId: ann, spell: "Haste", concentration: true, how: "slot", results: [{ targetId: bo }] }, gives: givenFrom(SPELL_LEAVES.Haste!.leaves, to, ann, "Haste", undefined, { held: true }) };
    const whats = (lines: LastingLine[]): string[] => lastingOf(lines).map((g) => g.what);
    const stop: LastingLine = { held: { personId: ann, kept: false } };

    it("while the spell is held there is no lethargy", () => {
      expect(whats([start, cast])).toEqual(["ac", "hasted"]);
      expect(whats([start, cast, turn(bo, 1), turn(cy, 1), turn(ann, 2)])).toEqual(["ac", "hasted"]);
    });

    it("let go of, it leaves them Incapacitated with no Speed until the end of their next turn", () => {
      expect(whats([start, cast, stop])).toEqual(["incapacitated", "speed"]);
      // Through their own next turn, and gone as the turn after it begins.
      expect(whats([start, cast, stop, turn(bo, 1)])).toEqual(["incapacitated", "speed"]);
      expect(whats([start, cast, stop, turn(bo, 1), turn(cy, 1)])).toEqual([]);
    });

    it("another spell that is held ends it the same way", () => {
      const other: LastingLine = { cast: { personId: ann, spell: "Bless", concentration: true, how: "slot", results: [{ targetId: cy }] } };
      expect(whats([start, cast, other])).toEqual(["incapacitated", "speed"]);
    });

    it("the minute running out does too", () => {
      const rounds = Array.from({ length: 10 }, (_, i) => [turn(bo, i + 1), turn(cy, i + 1), turn(ann, i + 2)]).flat();
      // The tenth round on, as the caster's turn comes round.
      expect(whats([start, cast, ...rounds.slice(0, -1)])).toEqual(["ac", "hasted"]);
      expect(whats([start, cast, ...rounds])).toEqual(["incapacitated", "speed"]);
    });

    it("the fight ending leaves nothing", () => {
      expect(whats([start, cast, { fight: { type: "end" } }])).toEqual([]);
    });

    it("a casting that failed takes nobody anywhere", () => {
      // Misty Step takes its caster from whoever holds them; a failed one does not.
      const grip: LastingLine = { gives: [{ what: "grappled", personId: ann, who: "Ann", by: bo, source: "Unarmed Strike", until: "fight", escape: 12 }] };
      expect(whats([start, grip, { cast: { personId: ann, spell: "Misty Step", how: "slot", results: [] } }])).toEqual([]);
      expect(whats([start, grip, { cast: { personId: ann, spell: "Misty Step", how: "slot", fizzled: { source: "Slow", roll: 4 }, results: [] } }])).toEqual(["grappled"]);
    });
  });

  it("a failed casting says so in the story's own words", () => {
    expect(castHead({ who: "Ann", spell: "Fireball", results: [], how: "slot", fizzled: { source: "Slow", roll: 12 } })).toBe("Spell. Ann makes the gestures of Fireball too slowly, and fails to cast it.");
  });
});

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
    // Enemies go by the plain rules for a turn here, which are what these tests are about (docs/rulebook.md R210).
    setSetting(t.world, { mode: "full", foesPlain: true });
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
  /** The d20s to come, in order; the last one goes on for ever. */
  const d20s = (...ns: number[]): void => {
    let i = 0;
    bookDice.d20 = () => ns[Math.min(i++, ns.length - 1)]!;
  };
  /** The d100 for a slowed caster's gestures; every other die is a 2. */
  const d100 = (n: number): void => {
    bookDice.die = (sides) => (sides === 100 ? n : 2);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const has = (storyId: number, who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name);
  const left = (storyId: number, who: number): TurnLeft => turnLeftNow(t.world, storyId, who)!.left;
  const kept = (storyId: number, who: number): string[] =>
    lastingNow(t.world, storyId)
      .filter((g) => g.personId === who)
      .map((g) => g.what);
  const blows = (storyId: number, who: number): string[] => dice(storyId).flatMap((d) => (d.dice.attack?.personId === who ? [d.dice.attack.name] : []));
  const hit = (storyId: number, by: number, at: number, attack: string): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack }, quiet);
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const refused = (does: () => unknown): string => {
    try {
      does();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const slotsLeft = (storyId: number, who: number, level: number): number => castingView(t.world, storyId).find((c) => c.personId === who)!.slots.find((s) => s.level === level)!.left;
  const holding = (storyId: number, who: number): string => castingView(t.world, storyId).find((c) => c.personId === who)!.holding;

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  // Two Light weapons: after an attack with the one, the other is one more attack for a Bonus Action.
  const dagger = { ...fists, name: "Dagger", damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" as const }] };
  const shortsword = { ...fists, name: "Shortsword", damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" as const }] };
  const cls = (name: string, level: number) => ({ cls: `class:${name}`, level, species: null, background: null, choices: { method: "own", scores: plain } });
  const SPELLS = ["Slow", "Haste", "Fireball", "Fire Bolt", "Vicious Mockery", "Bless", "Hold Person", "Misty Step"];
  // Wisdom 16 and a Proficiency Bonus of 3: a spell save DC of 14.
  const casting = { ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) };
  /** Sam casts, Sarah has her fists, and Walter has two Light weapons and Hit Points to spare. */
  const people = (theirs: Record<string, unknown> = {}, mine: Record<string, unknown> = {}, hers: Record<string, unknown> = {}): void => {
    setSheet(t.world, sam(), { scores: { ...plain, wis: 16 }, proficiency: 3, vitals: vitals(60, 9), attacks: [fists], casting, ...mine } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(40, 5), attacks: [fists], ...hers } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200, 1), attacks: [dagger, shortsword], ...theirs } as never);
  };
  /** Sam and Sarah against Walter: Sam's turn, then Sarah's, then Walter's. */
  const brawl = async (): Promise<number> => {
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    t.play.send(t.world, storyId, { text: "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, storyId);
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const next = (storyId: number, times = 1): void => {
    for (let n = 0; n < times; n++) fightDo(t.world, storyId, { do: "next" }, quiet);
  };
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  /** Sam slows Walter, who fails with a 3 against 14, and it is Walter's turn. Every d20 after it is a 15. */
  const slowed = async (): Promise<number> => {
    const storyId = await brawl();
    d20s(3, 15);
    cast(storyId, sam(), "Slow", [walter()]);
    next(storyId, 2);
    expect(turn(storyId)).toBe(walter());
    return storyId;
  };

  describe("Slow", () => {
    it("leaves all four things on whoever fails, and the turn knows it", async () => {
      people();
      const storyId = await brawl();
      d20s(3, 15);
      const made = cast(storyId, sam(), "Slow", [walter()]);
      expect(made.gives!.map((g) => g.what)).toEqual(["speed", "ac", "no-reaction", "slowed"]);
      expect(made.gives!.find((g) => g.what === "slowed")).toMatchObject({ source: "Slow", until: "minute", spell: "Slow", save: { ability: "wis", dc: 14 } });
      expect(left(storyId, sam()).slow).toBeUndefined();
      next(storyId, 2);
      expect(left(storyId, walter()).slow).toMatchObject({ source: "Slow" });
      // Nothing is taken out of the turn before one of the two is had.
      expect(left(storyId, walter())).toMatchObject({ actions: 1, bonus: true, still: false });
    });

    it("an Attack action holds one attack, and no Bonus Action follows it", async () => {
      people({ character: cls("fighter", 5) });
      const storyId = await slowed();
      hit(storyId, walter(), sam(), "Dagger");
      // A Fighter of level 5 has two attacks in the action, and the other Light weapon for a Bonus Action.
      expect(left(storyId, walter()).slow!.plain).toMatchObject({ attacks: 1, bonus: true });
      expect(left(storyId, walter())).toMatchObject({ attacks: 0, bonus: false, actions: 0 });
      expect(refused(() => hit(storyId, walter(), sam(), "Dagger"))).toBe(`Walter Brask: ${SLOW}, and they have taken their action.`);
      expect(refused(() => hit(storyId, walter(), sam(), "Shortsword"))).toBe(`Walter Brask: ${SLOW}, and they have taken their action.`);
      expect(blows(storyId, walter())).toEqual(["Dagger"]);
      // Their move is still theirs, at half their Speed.
      expect(left(storyId, walter()).still).toBe(false);
      expect(feetLeft(left(storyId, walter()), vitalsNow(t.world, storyId, walter()).speed)).toBe(15);
    });

    it("without it the same turn holds three attacks", async () => {
      people({ character: cls("fighter", 5) });
      const storyId = await brawl();
      next(storyId, 2);
      hit(storyId, walter(), sam(), "Dagger");
      hit(storyId, walter(), sam(), "Dagger");
      hit(storyId, walter(), sam(), "Shortsword");
      expect(blows(storyId, walter())).toEqual(["Dagger", "Dagger", "Shortsword"]);
    });

    it("Action Surge gives no second action", async () => {
      people({ character: cls("fighter", 5) });
      const storyId = await slowed();
      hit(storyId, walter(), sam(), "Dagger");
      useFeature(t.world, storyId, { personId: walter(), action: "action-surge" }, quiet);
      expect(left(storyId, walter()).slow!.plain.actions).toBe(1);
      expect(left(storyId, walter()).actions).toBe(0);
      expect(refused(() => hit(storyId, walter(), sam(), "Dagger"))).toBe(`Walter Brask: ${SLOW}, and they have taken their action.`);
    });

    it("a Bonus Action first, and no action follows it", async () => {
      people({ character: cls("fighter", 5) });
      const storyId = await slowed();
      useFeature(t.world, storyId, { personId: walter(), action: "second-wind" }, quiet);
      expect(left(storyId, walter())).toMatchObject({ actions: 0, bonus: false });
      expect(refused(() => hit(storyId, walter(), sam(), "Dagger"))).toBe(`Walter Brask: ${SLOW}, and they have taken their Bonus Action.`);
      expect(blows(storyId, walter())).toEqual([]);
    });

    it("a Flurry of Blows comes of a Bonus Action, not of the Attack action: its strikes are made", async () => {
      people({ character: cls("monk", 5) });
      const storyId = await slowed();
      useFeature(t.world, storyId, { personId: walter(), action: "flurry-of-blows" }, quiet);
      expect(hit(storyId, walter(), sam(), "Unarmed Strike").spends!.costs).toEqual(["strike"]);
      expect(hit(storyId, walter(), sam(), "Unarmed Strike").spends!.costs).toEqual(["strike"]);
      expect(refused(() => hit(storyId, walter(), sam(), "Dagger"))).toBe(`Walter Brask: ${SLOW}, and they have taken their Bonus Action.`);
      expect(blows(storyId, walter())).toEqual(["Unarmed Strike", "Unarmed Strike"]);
    });

    it("the app plays such a turn with one attack, where it would have made two", async () => {
      people();
      const storyId = await brawl();
      d20s(15);
      next(storyId, 2);
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(blows(storyId, walter())).toEqual(["Dagger", "Shortsword"]);
      expect(turn(storyId)).toBe(sam());
      d20s(3, 15);
      cast(storyId, sam(), "Slow", [walter()]);
      next(storyId, 2);
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(blows(storyId, walter())).toEqual(["Dagger", "Shortsword", "Dagger"]);
      expect(turn(storyId)).toBe(sam());
    });

    it("a stat block's Multiattack is made with the Attack action: one attack of it", async () => {
      people({ multiattack: "The bandit makes two Dagger attacks." });
      const storyId = await brawl();
      d20s(15);
      next(storyId, 2);
      fightDo(t.world, storyId, { do: "play" }, quiet);
      expect(blows(storyId, walter())).toEqual(["Dagger", "Dagger"]);
      d20s(3, 15);
      cast(storyId, sam(), "Slow", [walter()]);
      next(storyId, 2);
      hit(storyId, walter(), sam(), "Dagger");
      expect(left(storyId, walter()).slow!.plain.attacks).toBe(1);
      expect(refused(() => hit(storyId, walter(), sam(), "Dagger"))).toBe(`Walter Brask: ${SLOW}, and they have taken their action.`);
      expect(blows(storyId, walter())).toEqual(["Dagger", "Dagger", "Dagger"]);
    });

    it("takes 2 off a Dexterity saving throw, and nothing off another", async () => {
      people();
      const storyId = await slowed();
      // The saving throw as Walter's turn ends is Wisdom: nothing comes off it, and the 3 fails by itself.
      d20s(3);
      next(storyId);
      expect(turn(storyId)).toBe(sam());
      const again = dice(storyId).filter((d) => d.dice.check?.due && d.dice.check.personId === walter()).at(-1)!.dice.check!;
      expect(again).toMatchObject({ ability: "wis", success: false, due: { by: sam(), source: "Slow" } });
      expect(again.because.join(" ")).not.toContain("2 less");
      // Fireball asks for Dexterity: the 15 on the die is a 13.
      d20s(15);
      const ball = cast(storyId, sam(), "Fireball", [walter()]);
      const save = ball.cast!.results[0]!.save!;
      expect(save.because).toContain("Slow: 2 less on a Dexterity saving throw.");
      expect(save).toMatchObject({ ability: "dex", dc: 14, success: false });
      expect(save.dice[0]! + save.bonus - save.penalty).toBe(13);
      expect(dice(storyId).at(-1)!.text).toContain("Saving throw for Walter Brask, Dexterity, against Fireball: d20 rolled 15, minus 2, total 13 against 14. Failed.");
    });

    it("the saving throw made again ends all of it at once", async () => {
      people({ character: cls("fighter", 5) });
      const storyId = await brawl();
      d20s(3, 15);
      cast(storyId, sam(), "Slow", [walter()]);
      expect(kept(storyId, walter())).toEqual(["speed", "ac", "no-reaction", "slowed"]);
      next(storyId, 3);
      // Walter's turn ended with a 15 against 14.
      expect(kept(storyId, walter())).toEqual([]);
      next(storyId, 2);
      expect(left(storyId, walter()).slow).toBeUndefined();
      hit(storyId, walter(), sam(), "Dagger");
      hit(storyId, walter(), sam(), "Dagger");
      hit(storyId, walter(), sam(), "Shortsword");
      expect(blows(storyId, walter())).toEqual(["Dagger", "Dagger", "Shortsword"]);
    });

    it("the player's own character is told so, and is held to it", async () => {
      // Walter casts, and slows Sam, a Fighter.
      people({ scores: { ...plain, wis: 16 }, casting }, { casting: undefined, scores: plain, character: cls("fighter", 5) });
      const storyId = await brawl();
      next(storyId, 2);
      d20s(3, 15);
      cast(storyId, walter(), "Slow", [sam()]);
      // Sam's saving throw as their own turn ends has to fail too.
      next(storyId);
      expect(turn(storyId)).toBe(sam());
      expect(left(storyId, sam()).slow).toMatchObject({ source: "Slow" });
      useFeature(t.world, storyId, { personId: sam(), action: "second-wind" }, quiet);
      await expect(tellInFight(t.app, t.world, storyId, { text: "I help Sarah" }, quiet)).rejects.toThrow(`Sam Calloway: ${SLOW}, and they have taken their Bonus Action. Tell the narrator something that takes less, or end the turn.`);
      // Their move is theirs beside it, and the narrator is told nothing of the limit once one of the two is had.
      await tellInFight(t.app, t.world, storyId, { text: "I get behind the cart" }, quiet);
      expect(left(storyId, sam()).feet).toBe(15);
      expect(standinHeard.at(-1)!.all).not.toContain("not both");
    });

    it("the narrator is told what a slowed turn holds, in plain words", async () => {
      people({ scores: { ...plain, wis: 16 }, casting }, { casting: undefined, scores: plain });
      const storyId = await brawl();
      next(storyId, 2);
      d20s(3, 15);
      cast(storyId, walter(), "Slow", [sam()]);
      next(storyId);
      await tellInFight(t.app, t.world, storyId, { text: "I get behind the cart" }, quiet);
      const heard = standinHeard.at(-1)!.all;
      expect(heard).toContain("This turn they can take their action or their Bonus Action, not both.");
      expect(heard).not.toContain("slowed");
    });
  });

  describe("a slowed caster", () => {
    /** Walter casts too. Sam slows him, and it is Walter's turn. */
    const slowedCaster = async (): Promise<number> => {
      people({ scores: { ...plain, wis: 16 }, casting });
      return slowed();
    };

    it("a spell with gestures fails on 25 or lower: nothing comes of it, and it is spent all the same", async () => {
      const storyId = await slowedCaster();
      d100(25);
      const made = cast(storyId, walter(), "Fireball", [sam(), sarah()]);
      expect(made.cast).toMatchObject({ spell: "Fireball", how: "slot", slot: 3, results: [], concentration: false, fizzled: { source: "Slow", roll: 25 } });
      expect(made.cast!.own).toEqual(["Slow: a spell with gestures fails on 25 or lower on a d100. A 25: the spell fails. A level 3 spell slot. It is spent all the same."]);
      expect(dice(storyId).at(-1)!.text).toBe("Spell. Walter Brask makes the gestures of Fireball too slowly, and fails to cast it. Nothing comes of the spell.");
      expect(made.gives).toBeUndefined();
      expect(slotsLeft(storyId, walter(), 3)).toBe(3);
      // The action went on it, and with Slow there is no Bonus Action after it.
      expect(left(storyId, walter())).toMatchObject({ acted: true, actions: 0, bonus: false });
      expect(refused(() => cast(storyId, walter(), "Fire Bolt", [sam()]))).toContain("Their action is used this turn.");
    });

    it("on 26 or higher it is cast, and the line says what was rolled", async () => {
      const storyId = await slowedCaster();
      d100(26);
      const made = cast(storyId, walter(), "Fire Bolt", [sam()]);
      expect(made.cast!.fizzled).toBeUndefined();
      expect(left(storyId, walter()).acted).toBe(true);
      // The next turn's cantrip fails, and takes the action with it.
      d20s(3);
      next(storyId, 3);
      d100(4);
      const failed = cast(storyId, walter(), "Fire Bolt", [sam()]);
      expect(failed.cast).toMatchObject({ how: "cantrip", results: [], fizzled: { source: "Slow", roll: 4 } });
      expect(failed.cast!.own).toEqual(["Slow: a spell with gestures fails on 25 or lower on a d100. A 4: the spell fails. What it took of the turn is spent all the same."]);
      expect(left(storyId, walter())).toMatchObject({ acted: true, actions: 0 });
      expect(made.cast!.results).toHaveLength(1);
      expect(made.cast!.own).toContain("Slow: a spell with gestures fails on 25 or lower on a d100. A 26: it is cast.");
    });

    it("a spell with no gestures is cast with no such roll", async () => {
      const storyId = await slowedCaster();
      d100(1);
      const made = cast(storyId, walter(), "Vicious Mockery", [sam()]);
      expect(made.cast!.fizzled).toBeUndefined();
      expect(made.cast!.results).toHaveLength(1);
      expect((made.cast!.own ?? []).join(" ")).not.toContain("gestures");
    });

    it("a spell held is let go of where the failed one would have been held", async () => {
      const storyId = await slowedCaster();
      d100(90);
      cast(storyId, walter(), "Bless", [walter()]);
      expect(holding(storyId, walter())).toBe("Bless");
      expect(kept(storyId, walter())).toContain("blessed");
      // Slow stays on him: the saving throw as his turn ends fails.
      d20s(3);
      next(storyId, 3);
      expect(turn(storyId)).toBe(walter());
      expect(kept(storyId, walter())).toContain("slowed");
      d100(10);
      const made = cast(storyId, walter(), "Hold Person", [sam()]);
      expect(made.cast).toMatchObject({ fizzled: { source: "Slow", roll: 10 }, dropped: "Bless", concentration: false });
      expect(made.held).toMatchObject({ personId: walter(), spell: "Bless", kept: false });
      expect(dice(storyId).at(-1)!.text).toBe("Spell. Walter Brask makes the gestures of Hold Person too slowly, and fails to cast it. Nothing comes of the spell. Walter Brask is no longer concentrating on Bless. It ends.");
      expect(holding(storyId, walter())).toBe("");
      expect(kept(storyId, walter())).not.toContain("blessed");
      expect(has(storyId, sam())).toEqual([]);
    });

    it("a spell that is not held leaves the one they hold alone", async () => {
      const storyId = await slowedCaster();
      d100(90);
      cast(storyId, walter(), "Bless", [walter()]);
      d20s(3);
      next(storyId, 3);
      d100(10);
      const made = cast(storyId, walter(), "Fireball", [sam()]);
      expect(made.cast).toMatchObject({ fizzled: { source: "Slow", roll: 10 }, dropped: "" });
      expect(made.held).toBeUndefined();
      expect(holding(storyId, walter())).toBe("Bless");
    });

    it("someone who is not slowed makes no such roll", async () => {
      people();
      const storyId = await brawl();
      d100(1);
      const made = cast(storyId, sam(), "Fire Bolt", [walter()]);
      expect(made.cast!.fizzled).toBeUndefined();
      expect((made.cast!.own ?? []).join(" ")).not.toContain("gestures");
    });

    it("Subtle Spell needs no gesture: no roll, and the spell is cast", async () => {
      const scores = { ...plain, cha: 16 };
      const sorcerer = {
        scores,
        proficiency: 3,
        vitals: vitals(200, 1),
        attacks: [fists],
        casting: { ability: "cha", level: 5, slots: [4, 3, 2], spells: ["Fire Bolt", "Fireball"].map((name) => ({ name })) },
        character: { cls: "class:sorcerer", level: 5, background: null, species: null, choices: { method: "own", scores, picks: { metamagic: ["subtle-spell", "distant-spell"] } } },
        remade: true,
      };
      people(sorcerer);
      const storyId = await slowed();
      const points = (): number => {
        const uses = usesNow(t.world, storyId, walter())!;
        return leftOf(uses.resources, uses.state)["sorcery-points"] ?? 0;
      };
      expect(points()).toBe(5);
      d100(1);
      const subtle = cast(storyId, walter(), "Fire Bolt", [sam()], { meta: ["subtle-spell"] });
      expect(subtle.cast!.fizzled).toBeUndefined();
      expect(subtle.cast!.results).toHaveLength(1);
      expect(points()).toBe(4);
      // Another option leaves the gestures in it: the spell fails, and the Sorcery Point is spent.
      d20s(3);
      next(storyId, 3);
      expect(turn(storyId)).toBe(walter());
      const distant = cast(storyId, walter(), "Fireball", [sam()], { meta: ["distant-spell"] });
      expect(distant.cast).toMatchObject({ fizzled: { source: "Slow", roll: 1 }, results: [] });
      expect(distant.cast!.meta).toEqual([{ id: "distant-spell", name: "Distant Spell", cost: 1, says: "Distant Spell: spent on a spell that failed." }]);
      expect(distant.use).toMatchObject({ action: "metamagic", spent: [{ id: "sorcery-points", by: 1 }], what: "Distant Spell" });
      expect(points()).toBe(3);
    });
  });

  describe("Haste", () => {
    it("gives 2 Armor Class and Advantage on Dexterity saving throws for as long as it is held", async () => {
      people({ scores: { ...plain, wis: 16 }, casting });
      const storyId = await brawl();
      const made = cast(storyId, sam(), "Haste", [sarah()]);
      expect(made.gives!.map((g) => [g.what, g.amount, g.spell])).toEqual([["ac", 2, "Haste"], ["hasted", undefined, "Haste"]]);
      expect(vitalsNow(t.world, storyId, sarah()).ac).toBe(12);
      expect(kept(storyId, sarah())).toEqual(["ac", "hasted"]);
      next(storyId, 2);
      expect(turn(storyId)).toBe(walter());
      // Walter's Fireball asks Sarah for Dexterity: two dice, the higher counts.
      d20s(4, 17);
      const ball = cast(storyId, walter(), "Fireball", [sarah()]);
      const save = ball.cast!.results[0]!.save!;
      expect(save).toMatchObject({ ability: "dex", mode: "advantage", dice: [4, 17], success: true });
      expect(save.because).toContain("Haste: Advantage on Dexterity saving throws.");
    });

    it("its action is one attack more, and their Speed is doubled", async () => {
      people();
      const storyId = await brawl();
      cast(storyId, sam(), "Haste", [sarah()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(left(storyId, sarah())).toMatchObject({ hasted: true, haste: true });
      expect(feetLeft(left(storyId, sarah()), vitalsNow(t.world, storyId, sarah()).speed)).toBe(60);
      hit(storyId, sarah(), walter(), "Fists");
      expect(hit(storyId, sarah(), walter(), "Fists").spends!.costs).toEqual(["haste"]);
      expect(refused(() => hit(storyId, sarah(), walter(), "Fists"))).toContain("Their Attack action holds one attack");
    });

    it("its action runs for someone whose own action is used", async () => {
      people();
      const storyId = await brawl();
      cast(storyId, sam(), "Haste", [sam()]);
      next(storyId, 3);
      expect(turn(storyId)).toBe(sam());
      hit(storyId, sam(), walter(), "Fists");
      expect(left(storyId, sam())).toMatchObject({ actions: 0, haste: true });
      await tellInFight(t.app, t.world, storyId, { text: "I dash behind the cart" }, quiet);
      expect(standinHeard.at(-1)!.all).toContain("One more action is theirs this turn, for running, slipping away or hiding only.");
      expect(dice(storyId).filter((d) => d.dice.tell).at(-2)!.dice.spends).toMatchObject({ costs: ["haste"], feet: 15, dash: true });
      expect(left(storyId, sam())).toMatchObject({ haste: false, dashes: 1 });
      // Twice their Speed, and that again for running, less the 15 feet gone.
      expect(feetLeft(left(storyId, sam()), 30)).toBe(105);
      await expect(tellInFight(t.app, t.world, storyId, { text: "I dash behind the stove" }, quiet)).rejects.toThrow("Their action is used this turn.");
    });

    it("without Haste running takes the action, and there is none after an attack", async () => {
      people();
      const storyId = await brawl();
      hit(storyId, sam(), walter(), "Fists");
      await expect(tellInFight(t.app, t.world, storyId, { text: "I dash behind the cart" }, quiet)).rejects.toThrow("Their action is used this turn.");
    });

    it("when it is let go of, a turn is lost: Incapacitated and no Speed until the end of their next turn", async () => {
      people();
      const storyId = await brawl();
      cast(storyId, sam(), "Haste", [sarah()]);
      next(storyId, 3);
      expect(turn(storyId)).toBe(sam());
      castSpell(t.world, storyId, { personId: sam(), stop: true }, quiet);
      expect(kept(storyId, sarah())).toEqual(["incapacitated", "speed"]);
      expect(has(storyId, sarah())).toEqual(["Incapacitated"]);
      expect(vitalsNow(t.world, storyId, sarah())).toMatchObject({ speed: 0, ac: 10 });
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(left(storyId, sarah())).toMatchObject({ hasted: false, haste: false });
      expect(refused(() => hit(storyId, sarah(), walter(), "Fists"))).toContain("Incapacitated");
      // Her turn passes, and it is over.
      next(storyId);
      expect(kept(storyId, sarah())).toEqual([]);
      expect(has(storyId, sarah())).toEqual([]);
      expect(vitalsNow(t.world, storyId, sarah()).speed).toBe(30);
    });

    it("after a minute it is over by itself, and the turn goes with it", async () => {
      people();
      const storyId = await brawl();
      cast(storyId, sam(), "Haste", [sarah()]);
      // Ten rounds on, as the caster's turn comes round.
      next(storyId, 29);
      expect(turn(storyId)).toBe(walter());
      expect(kept(storyId, sarah())).toEqual(["ac", "hasted"]);
      next(storyId);
      expect(turn(storyId)).toBe(sam());
      expect(kept(storyId, sarah())).toEqual(["incapacitated", "speed"]);
      next(storyId);
      expect(left(storyId, sarah())).toMatchObject({ hasted: false, haste: false });
      expect(feetLeft(left(storyId, sarah()), vitalsNow(t.world, storyId, sarah()).speed)).toBe(0);
    });

    it("lost to a blow, it ends the same way", async () => {
      people();
      const storyId = await brawl();
      cast(storyId, sam(), "Haste", [sarah()]);
      next(storyId, 2);
      expect(turn(storyId)).toBe(walter());
      // Walter hits Sam, whose saving throw to hold on to it fails with a 2.
      d20s(15, 2);
      hit(storyId, walter(), sam(), "Dagger");
      expect(holding(storyId, sam())).toBe("");
      expect(kept(storyId, sarah())).toEqual(["incapacitated", "speed"]);
    });

    it("outside a fight nothing is kept", async () => {
      people();
      const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
      const made = cast(storyId, sam(), "Haste", [sarah()]);
      expect(made.gives).toBeUndefined();
      expect(lastingNow(t.world, storyId)).toEqual([]);
    });
  });
});
