// A Bard's Countercharm, a saving throw of a turn's end that is mended, and three features whose state the app keeps
// itself: Intimidating Presence, Abjure Foes and Nature's Veil (docs/rulebook.md R97). Every rule is held against the
// rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { CLASS_NOTES } from "../../src/shared/rulebook-classes.ts";
import { givenWords } from "../../src/shared/rulebook-lasting.ts";
import { COUNTERCHARM_AGAINST, COUNTERCHARM_LEVEL, MEND_IDS, counterCharm, mendLabel, mendWords, testFor, type Mended, type Mender, type Tested } from "../../src/shared/rulebook-mend.ts";
import { BOOK_CONDITIONS, planCheck } from "../../src/shared/rulebook-play.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow } from "../../src/server/rulebook/full.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { mendRoll, mendView } from "../../src/server/rulebook/mend.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
/** A section's words as the book prints them, with a plain apostrophe and no marks for italics. */
const words = (id: string): string =>
  (book.section(id) ?? fail(`no section ${id}`)).section.blocks
    .map((b: RuleBlock) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");

describe("what the book says", () => {
  it("Countercharm makes a failed saving throw against a charm or a fright again, with Advantage, for a Reaction", () => {
    expect(words("classes/bard/bard-class-features/level-7-countercharm")).toContain(
      "If you or a creature within 30 feet of you fails a saving throw against an effect that applies the Charmed or Frightened condition, you can take a Reaction to cause the save to be rerolled, and the new roll has Advantage.",
    );
    expect(COUNTERCHARM_LEVEL).toBe(7);
    expect(COUNTERCHARM_AGAINST).toEqual(["charmed", "frightened"]);
  });

  it("a Reaction comes right after what sets it off, and there is one until their next turn begins", () => {
    const reactions = words("playing-the-game/actions/reactions");
    expect(reactions).toContain("In terms of timing, a Reaction takes place immediately after its trigger unless the Reaction's description says otherwise.");
    expect(reactions).toContain("When you take a Reaction, you can't take another one until the start of your next turn.");
  });

  it("Advantage and Disadvantage on one roll leave it with neither", () => {
    expect(words("playing-the-game/d20-tests/advantage-disadvantage/they-dont-stack")).toContain("If circumstances cause a roll to have both Advantage and Disadvantage, the roll has neither of them, and you roll one d20.");
  });

  it("Intimidating Presence frightens for a minute, with the saving throw again as each of their turns ends", () => {
    const presence = words("classes/barbarian/barbarian-subclass-path-of-the-berserker/level-14-intimidating-presence");
    expect(presence).toContain("each creature of your choice in a 30-foot Emanation originating from you must make a Wisdom saving throw (DC 8 plus your Strength modifier and Proficiency Bonus). On a failed save, a creature has the Frightened condition for 1 minute.");
    expect(presence).toContain("At the end of each of the Frightened creature's turns, the creature repeats the save, ending the effect on itself on a success.");
  });

  it("Abjure Foes frightens for a minute or until damage, and Nature's Veil hides until the end of their next turn", () => {
    expect(words("classes/paladin/paladin-class-features/level-9-abjure-foes")).toContain("Each target must succeed on a Wisdom saving throw or have the Frightened condition for 1 minute or until it takes any damage.");
    expect(words("classes/ranger/ranger-class-features/level-14-natures-veil")).toContain("As a Bonus Action, you can give yourself the Invisible condition until the end of your next turn.");
  });
});

describe("Countercharm, by itself", () => {
  const counter = counterCharm({ key: "bard", level: 7 })!;
  const test = (more: Partial<Tested>): Tested => ({ who: 1, kind: "save", what: "the Wisdom saving throw", at: 0, count: 1, ok: false, short: 4, ...more });

  it("is a Bard's from level 7, and nobody else's", () => {
    expect(counter).toEqual({ id: "countercharm", name: "Countercharm", kinds: ["save"], anew: true, better: true, reaction: true, against: ["charmed", "frightened"], feet: 30 });
    expect(counterCharm({ key: "bard", level: 20 })).not.toBeNull();
    expect(counterCharm({ key: "bard", level: 6 })).toBeNull();
    expect(counterCharm({ key: "cleric", level: 20 })).toBeNull();
    expect(counterCharm({ key: null, level: 20 })).toBeNull();
    expect(counterCharm(null)).toBeNull();
    expect(MEND_IDS).toContain("countercharm");
  });

  it("is for a saving throw against a charm or a fright that failed, and for no other roll", () => {
    expect(testFor([test({ against: ["frightened"] })], 1, counter)).toBe(0);
    expect(testFor([test({ against: ["charmed", "incapacitated"] })], 1, counter)).toBe(0);
    // Against nothing of the kind, or against something else.
    expect(testFor([test({})], 1, counter)).toBe(-1);
    expect(testFor([test({ against: ["poisoned"] })], 1, counter)).toBe(-1);
    // One that held, somebody else's, a check, an attack roll.
    expect(testFor([test({ against: ["frightened"], ok: true })], 1, counter)).toBe(-1);
    expect(testFor([test({ against: ["frightened"], who: 2 })], 1, counter)).toBe(-1);
    expect(testFor([test({ against: ["frightened"], kind: "check" })], 1, counter)).toBe(-1);
    expect(testFor([test({ against: ["frightened"], kind: "attack" })], 1, counter)).toBe(-1);
    // A saving throw that failed with no roll has nothing to make again.
    expect(testFor([test({ against: ["frightened"], count: 0 })], 1, counter)).toBe(-1);
    // Of two it could be for, the one that fell least short.
    expect(testFor([test({ against: ["frightened"], short: 9 }), test({ against: ["charmed"], short: 2, at: 1 })], 1, counter)).toBe(1);
    // A way of mending with no such limit takes any saving throw, as before.
    const indomitable: Mender = { id: "indomitable", name: "Indomitable", kinds: ["save"], anew: true, plus: 9 };
    expect(testFor([test({})], 1, indomitable)).toBe(0);
  });

  it("says whose Reaction it takes", () => {
    expect(mendLabel(counter)).toBe("Countercharm: roll it again with Advantage, their Reaction");
    expect(mendLabel({ ...counter, by: 2, from: "Sarah" })).toBe("Countercharm: roll it again with Advantage, Sarah's Reaction");
    const done: Mended = { personId: 1, who: "Sam Calloway", how: "countercharm", name: "Countercharm", test: 0, kind: "save", what: "the Wisdom saving throw", plus: 0, anew: true, better: true, reaction: true, by: 2, from: "Sarah", made: true };
    expect(mendWords(done)).toBe("Countercharm (Sarah's Reaction): Sam Calloway makes the Wisdom saving throw again with Advantage, and holds after all.");
    const { by: _by, from: _from, ...own } = done;
    expect(mendWords({ ...own, made: false })).toBe("Countercharm (their Reaction): Sam Calloway makes the Wisdom saving throw again with Advantage, and fails it again.");
    // The others read as they did.
    expect(mendLabel({ id: "indomitable", name: "Indomitable", kinds: ["save"], anew: true, plus: 9 })).toBe("Indomitable: roll it again with 9 more");
  });

  it("a check's plan keeps what the roll is against, and whether anything gives it Disadvantage", () => {
    const sheet = { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, saves: [], skills: [], expertise: [], tools: [], features: [] } as never;
    const ask = { kind: "save" as const, ability: "wis" as const, skill: "" as const, advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false };
    expect(planCheck(sheet, [], { ...ask, against: ["frightened"] })).toMatchObject({ mode: "normal", against: ["frightened"] });
    expect(planCheck(sheet, [], ask).against).toBeUndefined();
    expect(planCheck(sheet, [], ask).worse).toBeUndefined();
    expect(planCheck(sheet, [], { ...ask, disadvantage: true })).toMatchObject({ mode: "disadvantage", worse: true });
    // Cancelled by Advantage, the Disadvantage is still there.
    expect(planCheck(sheet, [], { ...ask, advantage: true, disadvantage: true })).toMatchObject({ mode: "normal", worse: true });
  });

  it("is no longer left to the player in the notes, and neither are the three states", () => {
    const note = (cls: keyof typeof CLASS_NOTES, name: string) => [...CLASS_NOTES[cls].own, ...CLASS_NOTES[cls].sub.features].find((f) => f.name === name) ?? fail(`no note ${name}`);
    expect(note("bard", "Countercharm").ways).toEqual(["roll"]);
    expect(note("bard", "Countercharm").does).toContain("The app offers it the moment such a saving throw fails");
    expect(note("bard", "Countercharm").does).not.toMatch(/Roll it again under Roll/);
    expect(note("barbarian", "Intimidating Presence").ways).toEqual(["counted", "roll"]);
    expect(note("ranger", "Nature's Veil").ways).toEqual(["counted", "roll"]);
    // Abjure Foes: the fright is the app's, and so is what such a one can do on its turn (R98).
    expect(note("paladin", "Abjure Foes").ways).toEqual(["counted", "roll", "turn"]);
    for (const [cls, name] of [
      ["barbarian", "Intimidating Presence"],
      ["paladin", "Abjure Foes"],
      ["ranger", "Nature's Veil"],
    ] as const)
      expect(note(cls, name).does).not.toMatch(/Give (them|each|it)/);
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
  /** The d20s to come, in order; the last one goes on for ever. */
  const d20s = (...ns: number[]): void => {
    let i = 0;
    bookDice.d20 = () => ns[Math.min(i++, ns.length - 1)]!;
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const last = (storyId: number): DiceRoll => dice(storyId).at(-1)!.dice;
  const lastText = (storyId: number): string => dice(storyId).at(-1)!.text;
  const offers = (storyId: number) => state(storyId).rulebook!.mend ?? [];
  const mend = (storyId: number, who: number, how: string, by?: number): void => mendRoll(t.world, storyId, { messageId: mendView(t.world, storyId)[0]?.messageId, personId: who, how, ...(by === undefined ? {} : { by }) }, quiet);
  const has = (storyId: number, who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name);
  const reaction = (storyId: number, who: number): boolean => turnLeftNow(t.world, storyId, who)!.left.reaction;
  /** The saving throws someone made in lines of their own. */
  const checks = (storyId: number, who: number): { text: string; dice: DiceRoll }[] => dice(storyId).filter((d) => d.dice.check?.personId === who);

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const cls = (name: string, level: number, subclass = false) => ({ cls: `class:${name}`, level, species: null, background: null, choices: { method: "own", scores: plain, subclass } });
  // Wisdom 16 and a Proficiency Bonus of 3: a spell save DC of 14.
  const caster = (spells: string[]) => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });
  /** Sam, Sarah the Bard of level 7 beside them, and Walter. */
  const people = (mine: Record<string, unknown> = {}, theirs: Record<string, unknown> = {}, bard: Record<string, unknown> = { character: cls("bard", 7) }): void => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 2, vitals: vitals(60, 9), attacks: [fists], ...mine } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(40, 5), attacks: [fists], ...bard } as never);
    setSheet(t.world, walter(), { scores: { ...plain, wis: 16 }, proficiency: 3, vitals: vitals(200, 1), attacks: [fists], ...theirs } as never);
  };
  const scared = (storyId: number, who = sam(), more: Record<string, unknown> = {}): DiceRoll => rollCheckNow(t.world, storyId, { personId: who, kind: "save", ability: "wis", dc: 12, against: ["frightened"], ...more }, quiet);
  /** Sam and Sarah against Walter: Sam's turn, then Sarah's, then Walter's. */
  const brawl = async (): Promise<number> => {
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    t.play.send(t.world, storyId, { text: "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, storyId);
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const next = (storyId: number): void => void fightDo(t.world, storyId, { do: "next" }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const toWalter = (storyId: number): void => {
    next(storyId);
    next(storyId);
    expect(turn(storyId)).toBe(walter());
  };

  it("is offered the moment a saving throw against a fright fails, and the new roll has Advantage", async () => {
    people();
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    // A saving throw against nothing of the kind is not for it, and neither is a check.
    d20s(3);
    rollCheckNow(t.world, storyId, { personId: sam(), kind: "save", ability: "wis", dc: 12 }, quiet);
    expect(offers(storyId)).toEqual([]);
    rollCheckNow(t.world, storyId, { personId: sam(), kind: "check", ability: "wis", skill: "insight", dc: 12, against: ["frightened"] }, quiet);
    expect(offers(storyId)).toEqual([]);
    // One that holds needs nothing.
    d20s(15);
    scared(storyId);
    expect(offers(storyId)).toEqual([]);
    // A 3 against DC 12 fails, and Sarah can answer it.
    d20s(3);
    const failed = scared(storyId);
    expect(failed.check).toMatchObject({ success: false, dice: [3], mode: "normal", against: ["frightened"] });
    expect(offers(storyId)).toEqual([
      { messageId: expect.any(Number), personId: sam(), name: "Sam Calloway", how: "countercharm", by: sarah(), label: "Countercharm: roll it again with Advantage, Sarah's Reaction", words: "Sam Calloway's Wisdom saving throw failed by 9." },
    ]);
    // Made again: a 4 and a 17, and the higher counts.
    const before = t.world.listMessages(storyId).length;
    d20s(4, 17, 1);
    mend(storyId, sam(), "countercharm", sarah());
    expect(t.world.listMessages(storyId).length).toBe(before);
    expect(last(storyId)).toMatchObject({
      rolled: 17,
      total: 17,
      check: { success: true, dice: [4, 17], mode: "advantage" },
      mended: { personId: sam(), how: "countercharm", name: "Countercharm", anew: true, better: true, reaction: true, by: sarah(), from: "Sarah", plus: 0, made: true },
    });
    expect(last(storyId).check!.because).toContain("Countercharm: the roll is made again, and the new roll has Advantage.");
    expect(lastText(storyId)).toContain("d20 rolled 17 (the higher of 4 and 17), total 17. Succeeded.");
    expect(lastText(storyId)).toContain("Countercharm (Sarah's Reaction): Sam Calloway makes the Wisdom saving throw again with Advantage, and holds after all.");
    // A roll that was mended stands as it is.
    expect(offers(storyId)).toEqual([]);
  });

  it("is the Bard's for their own saving throw too, and for one against a charm", async () => {
    people();
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    d20s(2);
    rollCheckNow(t.world, storyId, { personId: sarah(), kind: "save", ability: "wis", dc: 12, against: ["charmed"] }, quiet);
    expect(offers(storyId)).toMatchObject([{ personId: sarah(), how: "countercharm", label: "Countercharm: roll it again with Advantage, their Reaction", words: "Sarah's Wisdom saving throw failed by 10." }]);
    expect(offers(storyId)[0]!.by).toBeUndefined();
    // Both dice fall short: the new roll stands all the same.
    d20s(5, 8);
    mend(storyId, sarah(), "countercharm");
    expect(last(storyId)).toMatchObject({ rolled: 8, check: { success: false, dice: [5, 8], mode: "advantage" }, mended: { how: "countercharm", made: false, reaction: true } });
    expect(last(storyId).mended!.by).toBeUndefined();
    expect(lastText(storyId)).toContain("Countercharm (their Reaction): Sarah makes the Wisdom saving throw again with Advantage, and fails it again.");
  });

  it("with Disadvantage on the roll, the new one has neither and throws one die", async () => {
    people();
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    d20s(15, 4);
    const failed = scared(storyId, sam(), { disadvantage: true });
    expect(failed.check).toMatchObject({ success: false, dice: [15, 4], mode: "disadvantage" });
    // One die, a 13: the 1 that would follow is never thrown.
    d20s(13, 1);
    mend(storyId, sam(), "countercharm", sarah());
    expect(last(storyId)).toMatchObject({ rolled: 13, check: { success: true, dice: [13], mode: "normal" }, mended: { made: true } });
    expect(last(storyId).check!.because).toContain("Advantage and Disadvantage cancel: one die.");
    // With Advantage already, the new roll has it still: two dice.
    d20s(3, 2);
    scared(storyId, sam(), { advantage: true });
    d20s(6, 14);
    mend(storyId, sam(), "countercharm", sarah());
    expect(last(storyId)).toMatchObject({ rolled: 14, check: { success: true, dice: [6, 14], mode: "advantage" } });
  });

  it("is not there for a Bard below level 7, one who is down or held, or anyone who is no Bard", async () => {
    people({}, {}, { character: cls("bard", 6) });
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    d20s(3);
    scared(storyId);
    expect(offers(storyId)).toEqual([]);
    // At level 7 it is; with the Bard Incapacitated it is not; nor at 0 Hit Points.
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(40, 5), attacks: [fists], character: cls("bard", 7) } as never);
    scared(storyId);
    expect(offers(storyId).map((o) => o.how)).toEqual(["countercharm"]);
    const card = BOOK_CONDITIONS.find((c) => c.name === "Incapacitated") ?? fail("no such condition");
    giveCondition(t.world, { ...card, cause: "", target: "", how: "", strength: 1, seen: "open" }, { personId: sarah(), origin: "player", since: "" });
    expect(has(storyId, sarah())).toEqual(["Incapacitated"]);
    scared(storyId);
    expect(offers(storyId)).toEqual([]);
  });

  it("takes the Bard's Reaction in a fight, which is back as their own turn begins, and is for their own side only", async () => {
    people({}, { casting: caster(["Fear"]) });
    const storyId = await brawl();
    toWalter(storyId);
    // Walter's Fear on Sam and Sarah, DC 14: Sam's 3 fails, Sarah's 15 holds.
    d20s(3, 15);
    const cast = castSpell(t.world, storyId, { personId: walter(), spell: "Fear", targets: [sam(), sarah()] }, quiet);
    expect(cast.cast!.results.map((r) => r.save!.success)).toEqual([false, true]);
    expect(has(storyId, sam())).toEqual(["Frightened"]);
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "countercharm", by: sarah(), words: "Sam Calloway's Wisdom saving throw failed by 11." }]);
    expect(reaction(storyId, sarah())).toBe(true);
    // Sam's saving throw again, a 5 and a 16. Sarah's own die is the 15 it was: the 1 that would follow is never thrown.
    d20s(5, 16, 1);
    mend(storyId, sam(), "countercharm", sarah());
    const again = last(storyId);
    expect(again.cast!.results.map((r) => [r.save!.success, r.save!.dice])).toEqual([
      [true, [5, 16]],
      [true, [15]],
    ]);
    expect(again.mended).toMatchObject({ how: "countercharm", by: sarah(), made: true, test: 0 });
    // The spell leaves nothing on Sam after all.
    expect(again.gives ?? []).toEqual([]);
    expect(has(storyId, sam())).toEqual([]);
    // Sarah's Reaction is gone until her own turn begins: the next such saving throw stands.
    expect(reaction(storyId, sarah())).toBe(false);
    d20s(3);
    scared(storyId);
    expect(offers(storyId)).toEqual([]);
    next(storyId);
    expect(turn(storyId)).toBe(sam());
    scared(storyId);
    expect(offers(storyId)).toEqual([]);
    next(storyId);
    expect(turn(storyId)).toBe(sarah());
    expect(reaction(storyId, sarah())).toBe(true);
    scared(storyId);
    expect(offers(storyId).map((o) => o.how)).toEqual(["countercharm"]);
    // Walter fights against her: his saving throw is not hers to answer.
    scared(storyId, walter());
    expect(offers(storyId)).toEqual([]);
  });

  it("is not for a Bard whom the failed saving throw itself keeps from acting", async () => {
    people({}, { casting: caster(["Hypnotic Pattern"]) });
    const storyId = await brawl();
    toWalter(storyId);
    // Sarah fails against the pattern and Sam holds: she is Charmed and can take no Reaction by the time one would come.
    d20s(15, 3);
    const cast = castSpell(t.world, storyId, { personId: walter(), spell: "Hypnotic Pattern", targets: [sam(), sarah()] }, quiet);
    expect(cast.cast!.results.map((r) => r.save!.success)).toEqual([true, false]);
    expect(has(storyId, sarah())).toEqual(expect.arrayContaining(["Charmed", "Incapacitated"]));
    expect(offers(storyId)).toEqual([]);
  });

  it("Intimidating Presence leaves the fright itself, and the saving throw at a turn's end can be answered", async () => {
    people({}, { character: cls("barbarian", 14, true) });
    const storyId = await brawl();
    toWalter(storyId);
    // DC 8 + 0 + 3 = 11. Sam's 3 fails.
    d20s(3);
    const used = useFeature(t.world, storyId, { personId: walter(), action: "intimidating-presence", targets: [sam()] }, quiet);
    expect(used.use!.saves![0]).toMatchObject({ targetId: sam(), dc: 11, success: false });
    expect(used.gives).toEqual([{ what: "frightened", personId: sam(), who: "Sam Calloway", by: walter(), source: "Intimidating Presence", until: "minute", save: { ability: "wis", dc: 11 } }]);
    expect(used.gives!.map(givenWords)).toEqual(["Sam Calloway is Frightened for a minute, with a saving throw to end it as each of their turns ends."]);
    expect(used.use!.notes.join(" ")).not.toMatch(/Give each/);
    expect(has(storyId, sam())).toEqual(["Frightened"]);
    // The moment it fails Sarah could answer it. It is let stand.
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "countercharm", by: sarah() }]);
    // Walter's turn passes, as the app passes it once it has played it: the moment is still there.
    next(storyId);
    expect(turn(storyId)).toBe(sam());
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "countercharm", by: sarah() }]);
    // Sam's turn ends with the saving throw again: a 3 fails, and the turn passes to Sarah.
    next(storyId);
    expect(turn(storyId)).toBe(sarah());
    expect(checks(storyId, sam())).toHaveLength(1);
    expect(checks(storyId, sam())[0]!.dice.check).toMatchObject({ success: false, dc: 11, against: ["frightened"], due: { by: walter(), source: "Intimidating Presence" } });
    expect(checks(storyId, sam())[0]!.text).toContain("Saving throw for Sam Calloway, Wisdom, against: Intimidating Presence. Difficulty: 11.");
    expect(has(storyId, sam())).toEqual(["Frightened"]);
    // It failed just now, so it can still be answered: Sarah's Reaction was there before the turn passed.
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "countercharm", by: sarah() }]);
    d20s(2, 18, 1);
    mend(storyId, sam(), "countercharm", sarah());
    // One line in its place, which lifts the fright, and the turn passes once more. Nothing is rolled a third time.
    expect(checks(storyId, sam())).toHaveLength(1);
    expect(checks(storyId, sam())[0]!.dice).toMatchObject({
      check: { success: true, dice: [2, 18], mode: "advantage", due: { by: walter(), source: "Intimidating Presence" } },
      lifts: [{ personId: sam(), by: walter(), source: "Intimidating Presence" }],
      mended: { how: "countercharm", made: true },
    });
    expect(has(storyId, sam())).toEqual([]);
    expect(turn(storyId)).toBe(sarah());
    expect(lastText(storyId)).toBe("It is Sarah's turn.");
    // Her own turn has begun, so her Reaction is there again.
    expect(reaction(storyId, sarah())).toBe(true);
  });

  it("a Reaction spent before the turn passed is not back for the saving throw made before it", async () => {
    people({}, { character: cls("barbarian", 14, true) });
    const storyId = await brawl();
    toWalter(storyId);
    d20s(3);
    useFeature(t.world, storyId, { personId: walter(), action: "intimidating-presence", targets: [sam()] }, quiet);
    // Sarah answers it at once, and both dice fall short: Sam is frightened, and her Reaction is spent.
    d20s(2, 4);
    mend(storyId, sam(), "countercharm", sarah());
    expect(last(storyId).mended).toMatchObject({ how: "countercharm", made: false });
    expect(has(storyId, sam())).toEqual(["Frightened"]);
    expect(reaction(storyId, sarah())).toBe(false);
    next(storyId);
    // Sam's turn ends, the saving throw fails again, and the turn is Sarah's. Her Reaction came back with her turn,
    // and that is after the roll: it is not for it.
    d20s(3);
    next(storyId);
    expect(turn(storyId)).toBe(sarah());
    expect(checks(storyId, sam())).toHaveLength(1);
    expect(reaction(storyId, sarah())).toBe(true);
    expect(offers(storyId)).toEqual([]);
  });

  it("a saving throw of a turn's end made again by Indomitable lifts what it should, and is not rolled a third time", async () => {
    // A Fighter of level 13 has Indomitable twice. Walter's spell save DC is 8 + 3 + 5 = 16.
    people({ proficiency: 5, character: cls("fighter", 13) }, { proficiency: 5, casting: caster(["Hold Person"]) });
    const storyId = await brawl();
    toWalter(storyId);
    d20s(2);
    castSpell(t.world, storyId, { personId: walter(), spell: "Hold Person", targets: [sam()] }, quiet);
    expect(has(storyId, sam())).toEqual(["Paralyzed"]);
    next(storyId);
    // Sam's turn ends: a 2 fails against DC 16.
    next(storyId);
    expect(turn(storyId)).toBe(sarah());
    expect(checks(storyId, sam())).toHaveLength(1);
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "indomitable" }]);
    // Made again it is a 1: with thirteen more, 14 against 16. It fails again, the turn passes, and that is all.
    d20s(1);
    mend(storyId, sam(), "indomitable");
    expect(checks(storyId, sam())).toHaveLength(1);
    expect(checks(storyId, sam())[0]!.dice).toMatchObject({ total: 14, check: { success: false, dc: 16, due: { by: walter(), source: "Hold Person" } }, mended: { how: "indomitable", made: false } });
    expect(checks(storyId, sam())[0]!.dice.lifts).toBeUndefined();
    expect(has(storyId, sam())).toEqual(["Paralyzed"]);
    expect(turn(storyId)).toBe(sarah());
    // A round on it fails once more, and this time the new roll holds: one line, which lifts it.
    next(storyId);
    next(storyId);
    expect(turn(storyId)).toBe(sam());
    d20s(2);
    next(storyId);
    expect(checks(storyId, sam())).toHaveLength(2);
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "indomitable" }]);
    d20s(19);
    mend(storyId, sam(), "indomitable");
    expect(checks(storyId, sam())).toHaveLength(2);
    expect(checks(storyId, sam())[1]!.dice).toMatchObject({ total: 32, check: { success: true }, lifts: [{ personId: sam(), by: walter(), source: "Hold Person" }], mended: { how: "indomitable", made: true } });
    expect(has(storyId, sam())).toEqual([]);
    expect(turn(storyId)).toBe(sarah());
  });

  it("and so does one whose die is thrown again by Heroic Inspiration", async () => {
    people({ character: { cls: "class:fighter", level: 1, background: null, species: "species:human", kin: "human", choices: null } }, { casting: caster(["Hold Person"]) }, {});
    const storyId = await brawl();
    toWalter(storyId);
    d20s(2);
    castSpell(t.world, storyId, { personId: walter(), spell: "Hold Person", targets: [sam()] }, quiet);
    next(storyId);
    next(storyId);
    expect(turn(storyId)).toBe(sarah());
    const [offer] = inspireView(t.world, storyId).filter((v) => v.personId === sam());
    expect(offer).toMatchObject({ personId: sam(), dice: [{ sides: 20, n: 2 }] });
    d20s(18);
    throwAgain(t.world, storyId, { messageId: offer!.messageId, at: offer!.dice[0]!.at }, quiet);
    expect(checks(storyId, sam())).toHaveLength(1);
    expect(checks(storyId, sam())[0]!.dice).toMatchObject({ check: { success: true, due: { by: walter(), source: "Hold Person" } }, lifts: [{ personId: sam(), by: walter(), source: "Hold Person" }] });
    expect(has(storyId, sam())).toEqual([]);
    expect(turn(storyId)).toBe(sarah());
  });

  it("Abjure Foes leaves a fright that the first damage ends", async () => {
    people({ scores: { ...plain, cha: 16 }, proficiency: 4, character: cls("paladin", 9) });
    const storyId = await brawl();
    // Walter's 3 fails against DC 8 + 3 + 4 = 15.
    d20s(3);
    const used = useFeature(t.world, storyId, { personId: sam(), action: "abjure-foes", targets: [walter()] }, quiet);
    expect(used.use!.saves![0]).toMatchObject({ targetId: walter(), dc: 15, success: false });
    expect(used.gives![0]).toEqual({ what: "frightened", personId: walter(), who: "Walter Brask", by: sam(), source: "Abjure Foes", until: "minute", hurt: true });
    expect(used.use!.notes.join(" ")).not.toMatch(/Give each/);
    expect(has(storyId, walter())).toEqual(["Frightened"]);
    // It lasts through turns, with no saving throw to end it.
    next(storyId);
    next(storyId);
    next(storyId);
    expect(turn(storyId)).toBe(sam());
    expect(has(storyId, walter())).toEqual(["Frightened"]);
    expect(checks(storyId, walter())).toEqual([]);
    // A blow ends it.
    d20s(15);
    expect(attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, quiet).attack!.hit).toBe(true);
    expect(has(storyId, walter())).toEqual([]);
  });

  it("Nature's Veil hides them until the end of their next turn", async () => {
    people({ scores: { ...plain, wis: 14 }, proficiency: 5, character: cls("ranger", 14) });
    const storyId = await brawl();
    const used = useFeature(t.world, storyId, { personId: sam(), action: "natures-veil" }, quiet);
    expect(used.gives).toEqual([{ what: "invisible", personId: sam(), who: "Sam Calloway", by: sam(), source: "Nature's Veil", until: "end" }]);
    expect(used.use!.notes.join(" ")).not.toMatch(/Give them/);
    expect(has(storyId, sam())).toEqual(["Invisible"]);
    // An attack on someone who cannot be seen has Disadvantage.
    toWalter(storyId);
    expect(attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, quiet).attack!.mode).toBe("disadvantage");
    // Through their next turn, and gone when it ends.
    next(storyId);
    expect(turn(storyId)).toBe(sam());
    expect(has(storyId, sam())).toEqual(["Invisible"]);
    next(storyId);
    expect(has(storyId, sam())).toEqual([]);
    expect(lastingNow(t.world, storyId).filter((g) => g.what === "invisible")).toEqual([]);
  });

  it("outside a fight nothing is kept, and the line says so", async () => {
    people({}, { character: cls("barbarian", 14, true) });
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    d20s(3);
    const used = useFeature(t.world, storyId, { personId: walter(), action: "intimidating-presence", targets: [sam()] }, quiet);
    expect(used.gives ?? []).toEqual([]);
    expect(used.use!.notes).toContain("No fight is on, so no turns count how long it lasts: give the card by hand if it should.");
    // The saving throw can be answered all the same.
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "countercharm", by: sarah() }]);
  });
});
