// Ray of Enfeeblement played by the app: Disadvantage on every roll made with Strength and 1d8 off every damage roll
// for whoever fails the saving throw, the saving throw made again as each of their turns ends, and Disadvantage on
// the next attack roll of whoever succeeds (docs/rulebook.md R105). Every rule is held against the rule book's own
// sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { lessDamage, type DamageRolled } from "../../src/shared/rulebook-attack.ts";
import { ENFEEBLED_DIE, feebleDamageWhy, feebleRollWhy, givenWords, lastingFeeble, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps, spellMost } from "../../src/shared/rulebook-spell-leaves.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { rollLean } from "../../src/server/rulebook/lean.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
/** A section's words as the book prints them, with a plain apostrophe and minus sign and no marks for italics. */
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const entry = (id: string): { duration: string; castingTime: string; level: number; concentration: boolean; range: string } => (book.entry(id) ?? fail(`no entry ${id}`)).entry as never;

describe("what the book says", () => {
  it("Ray of Enfeeblement: a Constitution saving throw, and what failing and succeeding leave", () => {
    const text = spell("spell:ray-of-enfeeblement");
    expect(text).toContain("The target must make a Constitution saving throw. On a successful save, the target has Disadvantage on the next attack roll it makes until the start of your next turn.");
    expect(text).toContain("On a failed save, the target has Disadvantage on Strength-based D20 Tests for the duration. During that time, it also subtracts 1d8 from all its damage rolls.");
    expect(text).toContain("The target repeats the save at the end of each of its turns, ending the spell on a success.");
    expect(entry("spell:ray-of-enfeeblement")).toMatchObject({ level: 2, castingTime: "Action", range: "60 feet", duration: "Concentration, up to 1 minute", concentration: true });
    expect(SPELL_LEAVES["Ray of Enfeeblement"]).toEqual({ on: "fail", leaves: [{ what: "enfeebled", until: "minute", again: true }], most: 1, saved: [{ what: "hindered", until: "start" }] });
    expect(ENFEEBLED_DIE).toBe(8);
    // One creature, whatever the spell slot.
    expect(spellMost("Ray of Enfeeblement", 2, 2)).toBe(1);
    expect(spellMost("Ray of Enfeeblement", 2, 5)).toBe(1);
  });

  it("a D20 Test is an ability check, an attack roll or a saving throw", () => {
    expect(words("rules-glossary/rules-definitions/d20-test")).toContain("D20 Tests encompass the three main d20 rolls of the game: ability checks, attack rolls, and saving throws.");
  });

  it("a penalty can bring damage to 0 and no lower, and a fixed amount is no damage roll", () => {
    const text = words("playing-the-game/damage-and-healing/damage-rolls");
    expect(text).toContain("If there's a penalty to the damage, it's possible to deal 0 damage but not negative damage.");
    expect(text).toContain("a fixed damage amount that doesn't use a roll");
  });

  it("the same spell twice on one creature counts once", () => {
    expect(words("spells/casting-spells/effects/combining-spell-effects")).toContain("if two Clerics cast Bless on the same target, that target gains the spell's benefit only once");
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const cy = 3;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const weak = (by = ann): Given[] => givenFrom(SPELL_LEAVES["Ray of Enfeeblement"]!.leaves, to, by, "Ray of Enfeeblement", { ability: "con", dc: 13 }, { held: true });
  const spared = (): Given[] => givenFrom(SPELL_LEAVES["Ray of Enfeeblement"]!.saved!, to, ann, "Ray of Enfeeblement", undefined, { held: false });
  const start: LastingLine = { fight: { type: "start", turn: ann, fighters: [ann, bo, cy].map((personId) => ({ personId, side: personId === ann ? "with" : "against" })) } } as LastingLine;
  const turn = (personId: number, round: number): LastingLine => ({ fight: { type: "turn", turn: personId, round } }) as LastingLine;
  const part = (dice: number[], plus: number, kind: DamageRolled["kind"] = "Slashing"): DamageRolled => ({ kind, dice, sides: 8, plus, total: Math.max(0, dice.reduce((a, b) => a + b, 0) + plus) });

  it("what a failed saving throw leaves, and its words", () => {
    expect(weak()).toEqual([{ what: "enfeebled", personId: bo, who: "Bo", by: ann, source: "Ray of Enfeeblement", until: "minute", save: { ability: "con", dc: 13 }, cast: true, spell: "Ray of Enfeeblement" }]);
    expect(givenWords(weak()[0]!)).toBe(
      "Bo has Disadvantage on attack rolls, checks and saving throws made with Strength, and takes 1d8 off every damage roll for a minute, while Ray of Enfeeblement is held, with a saving throw to end it as each of their turns ends.",
    );
    expect(givenShort(weak()[0]!)).toBe("enfeebled, -1d8 damage");
  });

  it("what a saving throw that succeeds leaves: their next attack roll, until the caster's next turn begins", () => {
    expect(spared()).toEqual([{ what: "hindered", personId: bo, who: "Bo", by: ann, source: "Ray of Enfeeblement", until: "start", cast: true }]);
    expect(givenWords(spared()[0]!)).toBe("Bo's next attack has Disadvantage until the next turn of whoever did it begins.");
    const kept = (lines: (LastingLine | null)[]): string[] => lastingOf(lines).map((g) => g.what);
    expect(kept([start, { gives: spared() }, turn(bo, 1)])).toEqual(["hindered"]);
    // Their attack roll uses it up.
    expect(kept([start, { gives: spared() }, turn(bo, 1), { attack: { personId: bo, targetId: cy, how: "melee", hit: false } } as LastingLine])).toEqual([]);
    // Unused, it is gone when the caster's next turn begins.
    expect(kept([start, { gives: spared() }, turn(bo, 1), turn(cy, 1), turn(ann, 2)])).toEqual([]);
  });

  it("the form says both before it is cast", () => {
    expect(spellKeeps("Ray of Enfeeblement", "Ann", true)).toBe(
      "On a failed saving throw: The target has Disadvantage on attack rolls, checks and saving throws made with Strength, and takes 1d8 off every damage roll for a minute, while Ray of Enfeeblement is held, with a saving throw to end it as each of their turns ends. On a successful one: The target's next attack has Disadvantage until the next turn of whoever did it begins.",
    );
  });

  it("it lasts the fight's minute, and one at most counts", () => {
    const on = lastingOf([start, { gives: weak() }, turn(bo, 1), turn(cy, 1), turn(ann, 2), { gives: weak(cy) }]);
    expect(on.filter((g) => g.what === "enfeebled")).toHaveLength(2);
    expect(lastingFeeble(on, bo)).toMatchObject({ by: ann, source: "Ray of Enfeeblement" });
    expect(lastingFeeble(on, cy)).toBeUndefined();
    expect(lastingFeeble([], bo)).toBeUndefined();
  });

  it("why a roll is worse, and why a damage roll came to less", () => {
    expect(feebleRollWhy("Ray of Enfeeblement")).toBe("Ray of Enfeeblement: Disadvantage on a roll made with Strength.");
    expect(feebleDamageWhy({ source: "Ray of Enfeeblement" }, 5)).toBe("Ray of Enfeeblement: 1d8 off the damage roll, a 5.");
  });

  it("a number comes off a damage roll: off its first lot, then off the next, and never below 0", () => {
    // 5 + 3 = 8, less 3.
    expect(lessDamage([part([5], 3)], 3)).toEqual([{ kind: "Slashing", dice: [5], sides: 8, plus: 0, total: 5 }]);
    // The dice stay as they fell: the number goes off what is added, below nothing where it has to.
    expect(lessDamage([part([2], 1)], 3)).toEqual([{ kind: "Slashing", dice: [2], sides: 8, plus: -2, total: 0 }]);
    // More than the first lot holds: the rest comes off the next.
    expect(lessDamage([part([2], 1), part([4], 0, "Fire")], 5)).toEqual([
      { kind: "Slashing", dice: [2], sides: 8, plus: -2, total: 0 },
      { kind: "Fire", dice: [4], sides: 8, plus: -2, total: 2 },
    ]);
    // More than the whole roll: 0, and no lower.
    expect(lessDamage([part([2], 1), part([4], 0, "Fire")], 8).map((d) => d.total)).toEqual([0, 0]);
    expect(lessDamage([part([2], 1)], 0)).toEqual([part([2], 1)]);
    expect(lessDamage([], 4)).toEqual([]);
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
    setSetting(t.world, { mode: "full" });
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
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const texts = (storyId: number, from: number): string[] =>
    dice(storyId)
      .slice(from)
      .map((l) => l.text);
  const count = (storyId: number): number => dice(storyId).length;
  const d20s = (...ns: number[]): void => {
    let i = 0;
    bookDice.d20 = () => ns[Math.min(i++, ns.length - 1)]!;
  };
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const ray = (storyId: number, by: number, at: number): DiceRoll => cast(storyId, by, "Ray of Enfeeblement", [at]);
  const hit = (storyId: number, by: number, at: number, attack = "Fists", more: Record<string, unknown> = {}): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, ...more }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 6 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const near = (storyId: number, who: number): number[] => [...(stanceNow(t.world, storyId).near.get(who) ?? [])];
  const on = (storyId: number, who: number): { what: string; until: string; word?: string }[] =>
    lastingNow(t.world, storyId)
      .filter((g) => g.personId === who)
      .map((g) => ({ what: g.what, until: g.until, ...(g.word ? { word: g.word } : {}) }));
  const give = (who: number, name: string): unknown => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const dagger = { name: "Dagger", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" as const }], rider: "" };
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Ray of Enfeeblement", "Fire Bolt", "Hold Person"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit. The spell save DC is 11
   * (8 + 3 + 0), and a Constitution saving throw adds nothing: a 10 fails it, an 11 succeeds. Every other die is a 2.
   * Walter Brask has his Fists, made with Strength, and a Dagger, made with his better Dexterity.
   */
  const ready = async (his: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting(), ...mine } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists] } as never);
    setSheet(t.world, walter(), { scores: { ...plain, dex: 14 }, proficiency: 3, vitals: vitals(200), attacks: [fists, dagger], casting: casting(), ...his } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const fight = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
  };
  /** A fight with Sam and Sarah against Walter, on Sam's turn. */
  const begun = async (his: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await ready(his, mine);
    fight(storyId);
    until(storyId, sam());
    return storyId;
  };
  /** Sam's ray took hold of Walter in a fight, and it is still Sam's turn. */
  const enfeebled = async (): Promise<number> => {
    const storyId = await begun();
    expect(ray(storyId, sam(), walter()).cast!.results[0]!.save).toMatchObject({ ability: "con", success: false });
    return storyId;
  };
  const cards = (storyId: number, who: number): string[] => lastingNow(t.world, storyId).filter((g) => g.personId === who).map(givenShort);

  describe("the casting", () => {
    it("the form says what the app keeps", async () => {
      const storyId = await begun();
      const view = castingView(t.world, storyId)
        .find((c) => c.personId === sam())!
        .spells.find((s) => s.name === "Ray of Enfeeblement")!;
      expect(view).toMatchObject({ most: 1, keeps: spellKeeps("Ray of Enfeeblement", "Sam Calloway", true) });
      expect(view).not.toHaveProperty("more");
    });

    it("a failed Constitution saving throw leaves it on them for the minute, held with the caster's Concentration", async () => {
      const storyId = await begun();
      const made = ray(storyId, sam(), walter());
      expect(made.cast).toMatchObject({ spell: "Ray of Enfeeblement", how: "slot", slot: 2, concentration: true, dc: 11 });
      expect(made.cast!.results[0]!.save).toMatchObject({ ability: "con", success: false });
      expect(made.gives).toEqual([{ what: "enfeebled", personId: walter(), who: "Walter Brask", by: sam(), source: "Ray of Enfeeblement", until: "minute", save: { ability: "con", dc: 11 }, cast: true, spell: "Ray of Enfeeblement" }]);
      expect(cards(storyId, walter())).toEqual(["enfeebled, -1d8 damage"]);
    });

    it("a saving throw that succeeds leaves Disadvantage on their next attack roll, and that roll uses it up", async () => {
      const storyId = await begun();
      d20s(11);
      const made = ray(storyId, sam(), walter());
      expect(made.cast!.results[0]!.save).toMatchObject({ success: true });
      expect(made.gives).toEqual([{ what: "hindered", personId: walter(), who: "Walter Brask", by: sam(), source: "Ray of Enfeeblement", until: "start", cast: true }]);
      expect(cards(storyId, walter())).toEqual(["next attack worse"]);
      bookDice.d20 = () => 10;
      until(storyId, walter());
      // The Dagger, which is not made with Strength: the Disadvantage is the saving throw's own.
      const blow = hit(storyId, walter(), sam(), "Dagger");
      expect(blow.attack).toMatchObject({ mode: "disadvantage", hit: true });
      expect(blow.attack!.because).toContain("Ray of Enfeeblement: Disadvantage.");
      // Nothing comes off the damage: he is not enfeebled.
      expect(blow.attack!.damage).toEqual([{ kind: "Piercing", dice: [2], sides: 4, plus: 2, total: 4 }]);
      expect(cards(storyId, walter())).toEqual([]);
    });

    it("unused, that Disadvantage is gone when the caster's next turn begins", async () => {
      const storyId = await begun();
      d20s(11);
      ray(storyId, sam(), walter());
      bookDice.d20 = () => 10;
      until(storyId, walter());
      expect(cards(storyId, walter())).toEqual(["next attack worse"]);
      until(storyId, sam());
      expect(cards(storyId, walter())).toEqual([]);
      until(storyId, walter());
      expect(hit(storyId, walter(), sam()).attack).toMatchObject({ mode: "normal" });
    });

    it("outside a fight there are no turns to end it with: nothing is kept", async () => {
      const storyId = await ready();
      const made = ray(storyId, sam(), walter());
      expect(made.cast!.results[0]!.save).toMatchObject({ success: false });
      expect(made).not.toHaveProperty("gives");
      expect(cards(storyId, walter())).toEqual([]);
    });
  });

  describe("while it lasts", () => {
    it("an attack made with Strength has Disadvantage, and 1d8 comes off its damage roll", async () => {
      const storyId = await enfeebled();
      until(storyId, walter());
      const blow = hit(storyId, walter(), sam());
      expect(blow.attack).toMatchObject({ name: "Fists", mode: "disadvantage", hit: true });
      expect(blow.attack!.because).toContain("Ray of Enfeeblement: Disadvantage on a roll made with Strength.");
      // 1d4 + 2 is 2 + 2 = 4; the d8 is a 2.
      expect(blow.attack!.because).toContain("Ray of Enfeeblement: 1d8 off the damage roll, a 2.");
      expect(blow.attack!.damage).toEqual([{ kind: "Bludgeoning", dice: [2], sides: 4, plus: 0, total: 2 }]);
      expect(blow.book).toMatchObject({ type: "damage", amount: 2, taken: 2 });
      expect(hp(storyId, sam())).toBe(58);
    });

    it("an attack made with another ability rolls as usual, and its damage roll loses the d8 all the same", async () => {
      const storyId = await enfeebled();
      until(storyId, walter());
      const blow = hit(storyId, walter(), sam(), "Dagger");
      expect(blow.attack).toMatchObject({ name: "Dagger", mode: "normal", hit: true });
      expect(blow.attack!.because).not.toContain("Ray of Enfeeblement: Disadvantage on a roll made with Strength.");
      expect(blow.attack!.because).toContain("Ray of Enfeeblement: 1d8 off the damage roll, a 2.");
      expect(blow.attack!.damage).toEqual([{ kind: "Piercing", dice: [2], sides: 4, plus: 0, total: 2 }]);
    });

    it("a d8 higher than the damage leaves 0, and no less", async () => {
      const storyId = await enfeebled();
      until(storyId, walter());
      bookDice.die = (sides) => (sides === 8 ? 7 : 2);
      const blow = hit(storyId, walter(), sam(), "Dagger");
      expect(blow.attack!.because).toContain("Ray of Enfeeblement: 1d8 off the damage roll, a 7.");
      expect(blow.attack!.damage).toEqual([{ kind: "Piercing", dice: [2], sides: 4, plus: -2, total: 0 }]);
      expect(hp(storyId, sam())).toBe(60);
    });

    it("a Critical Hit doubles the weapon's dice and not the d8", async () => {
      const storyId = await enfeebled();
      until(storyId, walter());
      bookDice.d20 = () => 20;
      const blow = hit(storyId, walter(), sam(), "Dagger");
      expect(blow.attack).toMatchObject({ crit: true });
      // 2d4 + 2 is 2 + 2 + 2 = 6; one d8, a 2.
      expect(blow.attack!.damage).toEqual([{ kind: "Piercing", dice: [2, 2], sides: 4, plus: 0, total: 4 }]);
    });

    it("a Strength check and a Strength saving throw have Disadvantage; the other abilities do not", async () => {
      const storyId = await enfeebled();
      const why = "Ray of Enfeeblement: Disadvantage on a roll made with Strength.";
      expect(rollLean(t.world, storyId, walter(), { kind: "check", ability: "str", skill: "athletics" }).worse).toEqual([why]);
      expect(rollLean(t.world, storyId, walter(), { kind: "save", ability: "str" }).worse).toEqual([why]);
      expect(rollLean(t.world, storyId, walter(), { kind: "save", ability: "dex" }).worse).toEqual([]);
      expect(rollLean(t.world, storyId, walter(), { kind: "check", ability: "dex", skill: "acrobatics" }).worse).toEqual([]);
      expect(rollLean(t.world, storyId, walter(), { kind: "initiative", ability: "dex" }).worse).toEqual([]);
      // Nobody else is touched by it.
      expect(rollLean(t.world, storyId, sarah(), { kind: "save", ability: "str" }).worse).toEqual([]);
      // Rolled, the check takes the lower of two dice, and says why.
      d20s(15, 4);
      const check = rollCheckNow(t.world, storyId, { personId: walter(), kind: "check", ability: "str", skill: "athletics", dc: 10 }, quiet);
      expect(check.check).toMatchObject({ mode: "disadvantage", dice: [15, 4], success: false });
      expect(check.check!.because).toContain(why);
      d20s(15, 4);
      const save = rollCheckNow(t.world, storyId, { personId: walter(), kind: "save", ability: "str", dc: 10 }, quiet);
      expect(save.check).toMatchObject({ mode: "disadvantage", success: false });
      d20s(15, 4);
      expect(rollCheckNow(t.world, storyId, { personId: walter(), kind: "save", ability: "dex", dc: 10 }, quiet).check).toMatchObject({ mode: "normal", success: true });
    });

    it("the d8 comes off a spell's damage roll as well", async () => {
      const storyId = await enfeebled();
      until(storyId, walter());
      // Fire Bolt from a level 9 caster: 2d10, here 2 + 2 = 4; the d8 is a 2.
      const made = cast(storyId, walter(), "Fire Bolt", [sam()]);
      expect(made.cast!.results[0]!.attack).toMatchObject({ hit: true });
      expect(made.cast!.results[0]!.damage).toEqual([{ kind: "Fire", dice: [2, 2], sides: 10, plus: -2, total: 2 }]);
      expect(made.cast!.own).toContain("Ray of Enfeeblement: 1d8 off the damage roll, a 2.");
      expect(hp(storyId, sam())).toBe(58);
    });

    it("a feature's own damage roll loses the d8 as well: a Dragonborn's breath", async () => {
      // Level 5: 2d10, here 2 + 2 = 4, against a Dexterity saving throw of DC 11 that a 10 fails.
      const storyId = await begun({ character: { cls: "class:fighter", level: 5, background: null, species: "species:dragonborn", choices: null, born: { ancestry: "blue" } } });
      ray(storyId, sam(), walter());
      until(storyId, walter());
      const made = useFeature(t.world, storyId, { personId: walter(), action: "breath-weapon", choice: "cone", targets: [sam()] }, quiet);
      expect(made.use!.saves![0]).toMatchObject({ ability: "dex", success: false });
      expect(dice(storyId).at(-1)!.text).toContain("Ray of Enfeeblement: 1d8 off the damage roll, a 2.");
      expect(hp(storyId, sam())).toBe(58);
    });

    it("someone who is not enfeebled loses nothing", async () => {
      const storyId = await enfeebled();
      until(storyId, sarah());
      const blow = hit(storyId, sarah(), walter());
      expect(blow.attack).toMatchObject({ mode: "normal" });
      expect(blow.attack!.damage).toEqual([{ kind: "Bludgeoning", dice: [2], sides: 4, plus: 2, total: 4 }]);
    });
  });

  describe("how it ends", () => {
    it("the saving throw is made again as each of their turns ends: failed it stays, made it is over", async () => {
      const storyId = await enfeebled();
      until(storyId, walter());
      next(storyId);
      const again = (): { text: string; dice: DiceRoll }[] => dice(storyId).filter((d) => d.dice.check?.personId === walter());
      expect(again()).toHaveLength(1);
      expect(again()[0]!.text).toContain("Saving throw for Walter Brask, Constitution, against: Ray of Enfeeblement. Difficulty: 11.");
      expect(again()[0]!.dice.lifts).toBeUndefined();
      expect(cards(storyId, walter())).toEqual(["enfeebled, -1d8 damage"]);
      // A round on he rolls 11, and it is over: his blows are his own again.
      until(storyId, walter());
      bookDice.d20 = () => 11;
      next(storyId);
      expect(again().at(-1)!.dice.lifts).toEqual([{ personId: walter(), by: sam(), source: "Ray of Enfeeblement" }]);
      expect(cards(storyId, walter())).toEqual([]);
      // Made again, a saving throw that succeeds leaves no Disadvantage on their next attack: that is the casting's.
      until(storyId, walter());
      bookDice.d20 = () => 10;
      const blow = hit(storyId, walter(), sam());
      expect(blow.attack).toMatchObject({ mode: "normal" });
      expect(blow.attack!.damage).toEqual([{ kind: "Bludgeoning", dice: [2], sides: 4, plus: 2, total: 4 }]);
    });

    it("it is over when the caster holds another spell", async () => {
      const storyId = await enfeebled();
      // A round on, Sam has an action again.
      next(storyId);
      until(storyId, sam());
      expect(cards(storyId, walter())).toEqual(["enfeebled, -1d8 damage"]);
      cast(storyId, sam(), "Hold Person", [sarah()]);
      expect(cards(storyId, walter())).toEqual([]);
      until(storyId, walter());
      expect(hit(storyId, walter(), sam()).attack).toMatchObject({ mode: "normal" });
    });
  });
});
