// A roll of one's own that failed, mended the moment it fails (docs/rulebook.md
// R72): a Bardic Inspiration die that is held, Tactical Mind, Peerless Skill,
// Indomitable and Disciplined Survivor. The line is taken back and made again
// with the die added or the d20 thrown anew.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bardicDie } from "../../src/shared/rulebook-classes.ts";
import { bardicSides, diceHeld, failedWords, mendLabel, mendWords, mendersOf, testFor, type DieHeld, type Mended, type Mender, type Tested } from "../../src/shared/rulebook-mend.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { answerHit } from "../../src/server/rulebook/answer.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow } from "../../src/server/rulebook/full.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { mendRoll, mendTheirs, mendView } from "../../src/server/rulebook/mend.ts";
import { heldNow } from "../../src/server/rulebook/menders.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const said = (section: string): string =>
  JSON.stringify(book.section(section)?.section.blocks ?? "")
    .replace(/\u2019/g, "'")
    .replace(/[\u201c\u201d]/g, '\\"')
    .replace(/\*/g, "");

describe("what the book says", () => {
  it("each of them is chosen when the roll fails", () => {
    const bardic = said("classes/bard/bard-class-features/level-1-bardic-inspiration");
    expect(bardic).toContain(
      "Once within the next hour when the creature fails a D20 Test, the creature can roll the Bardic Inspiration die and add the number rolled to the d20, potentially turning the failure into a success. A Bardic Inspiration die is expended when it's rolled.",
    );
    expect(bardic).toContain("A creature can have only one Bardic Inspiration die at a time.");
    expect(bardic).toContain("The die becomes a d8 at level 5, a d10 at level 10, and a d12 at level 15.");
    expect(said("classes/fighter/fighter-class-features/level-2-tactical-mind")).toContain(
      "When you fail an ability check, you can expend a use of your Second Wind to push yourself toward success. Rather than regaining Hit Points, you roll 1d10 and add the number rolled to the ability check, potentially turning it into a success. If the check still fails, this use of Second Wind isn't expended.",
    );
    expect(said("classes/bard/bard-subclass-college-of-lore/level-14-peerless-skill")).toContain(
      "When you make an ability check or attack roll and fail, you can expend one use of Bardic Inspiration; roll the Bardic Inspiration die, and add the number rolled to the d20, potentially turning a failure into a success. On a failure, the Bardic Inspiration isn't expended.",
    );
    expect(said("classes/fighter/fighter-class-features/level-9-indomitable")).toContain("If you fail a saving throw, you can reroll it with a bonus equal to your Fighter level. You must use the new roll");
    expect(said("classes/monk/monk-class-features/level-14-disciplined-survivor")).toContain("whenever you make a saving throw and fail, you can expend 1 Focus Point to reroll it, and you must use the new roll.");
  });

  it("a D20 Test is an ability check, an attack roll or a saving throw", () => {
    expect(said("rules-glossary/rules-definitions/d20-test")).toContain("D20 Tests encompass the three main d20 rolls of the game: ability checks, attack rolls, and saving throws.");
  });

  it("a 1 on the die of an attack roll misses whatever is added, and a Short Rest is an hour", () => {
    expect(said("playing-the-game/d20-tests/attack-rolls/rolling-20-or-1")).toContain('If you roll a 1 on the d20 (a \\"natural 1\\") for an attack roll, the attack misses regardless of any modifiers or the target\'s AC.');
    expect(said("rules-glossary/rules-definitions/short-rest")).toContain("A Short Rest is a 1-hour period of downtime");
  });

  it("the die is the one the class's table gives", () => {
    for (const level of [1, 4, 5, 9, 10, 14, 15, 20]) expect(bardicSides(level)).toBe(bardicDie(level));
  });
});

describe("which roll is mended, and what is said of it", () => {
  const roll = (who: number, kind: Tested["kind"], short: number, more: Partial<Tested> = {}): Tested => ({ who, kind, what: kind === "attack" ? "the attack roll" : kind === "save" ? "the Wisdom saving throw" : "the Strength (Athletics) check", at: 0, count: 1, ok: short <= 0, short, ...more });
  const die: Mender = { id: "bardic-inspiration", name: "Bardic Inspiration", kinds: ["attack", "check", "save"], die: 6, from: "Sarah" };
  const again: Mender = { id: "indomitable", name: "Indomitable", kinds: ["save"], anew: true, plus: 9, spent: { id: "indomitable", by: 1 } };

  it("is the one of theirs that failed and fell least short", () => {
    const tests = [roll(1, "attack", 6), roll(2, "save", 1), roll(1, "attack", 2), roll(1, "attack", 0), roll(1, "attack", 4)];
    expect(testFor(tests, 1, die)).toBe(2);
    expect(testFor(tests, 2, die)).toBe(1);
    expect(testFor(tests, 3, die)).toBe(-1);
    // A roll that succeeded, one that failed without a die, and a 1 on the die of an attack are not for a die that is added.
    expect(testFor([roll(1, "attack", 0)], 1, die)).toBe(-1);
    expect(testFor([roll(1, "save", 5, { count: 0 })], 1, die)).toBe(-1);
    expect(testFor([roll(1, "attack", -3, { ok: false, flat: true })], 1, die)).toBe(-1);
  });

  it("is of a kind the way of mending is for", () => {
    expect(testFor([roll(1, "attack", 2), roll(1, "check", 3)], 1, again)).toBe(-1);
    expect(testFor([roll(1, "attack", 2), roll(1, "save", 3)], 1, again)).toBe(1);
  });

  it("is said in a sentence, with a button to match", () => {
    expect(failedWords("Sam Calloway", roll(1, "attack", 2))).toBe("Sam Calloway's attack roll missed by 2.");
    expect(failedWords("Sam Calloway", roll(1, "save", 3))).toBe("Sam Calloway's Wisdom saving throw failed by 3.");
    expect(mendLabel(die)).toBe("Add the Bardic Inspiration die (1d6)");
    expect(mendLabel(again)).toBe("Indomitable: roll it again with 9 more");
    expect(mendLabel({ id: "tactical-mind", name: "Tactical Mind", kinds: ["check"], die: 10 })).toBe("Tactical Mind: add 1d10");
    expect(mendLabel({ id: "disciplined-survivor", name: "Disciplined Survivor", kinds: ["save"], anew: true })).toBe("Disciplined Survivor: roll it again");
  });

  it("is told on the line that was made again", () => {
    const base: Mended = { personId: 1, who: "Sam Calloway", how: "bardic-inspiration", name: "Bardic Inspiration", test: 0, kind: "attack", what: "the attack roll", plus: 4, die: { sides: 6, n: 4 }, from: "Sarah", made: true };
    expect(mendWords(base)).toBe("Bardic Inspiration: Sam Calloway adds a 4 (1d6, given by Sarah) to the attack roll, and it hits after all.");
    expect(mendWords({ ...base, made: false })).toBe("Bardic Inspiration: Sam Calloway adds a 4 (1d6, given by Sarah) to the attack roll, and it still misses.");
    const mind: Mended = { personId: 1, who: "Sam Calloway", how: "tactical-mind", name: "Tactical Mind", test: 0, kind: "check", what: "the Strength (Athletics) check", plus: 3, die: { sides: 10, n: 3 }, made: false };
    expect(mendWords(mind)).toBe("Tactical Mind: Sam Calloway adds a 3 (1d10) to the Strength (Athletics) check, and it still fails. Nothing is spent for it.");
    expect(mendWords({ ...mind, made: true, spent: { id: "second-wind", by: 1 } })).toBe("Tactical Mind: Sam Calloway adds a 3 (1d10) to the Strength (Athletics) check, and it succeeds after all.");
    const anew: Mended = { personId: 1, who: "Sam Calloway", how: "indomitable", name: "Indomitable", test: 0, kind: "save", what: "the Wisdom saving throw", plus: 9, anew: true, spent: { id: "indomitable", by: 1 }, made: true };
    expect(mendWords(anew)).toBe("Indomitable: Sam Calloway makes the Wisdom saving throw again with 9 more, and holds after all.");
    expect(mendWords({ ...anew, how: "disciplined-survivor", name: "Disciplined Survivor", plus: 0, made: false })).toBe("Disciplined Survivor: Sam Calloway makes the Wisdom saving throw again, and fails it again.");
  });
});

describe("who can mend a roll", () => {
  const held: DieHeld = { personId: 1, who: "Sam Calloway", sides: 8, by: 2, from: "Sarah", since: "" };
  const ids = (m: Mender[]): string[] => m.map((x) => x.id);

  it("whoever holds a Bardic Inspiration die, whatever they are", () => {
    expect(mendersOf(null, {}, held)).toEqual([{ id: "bardic-inspiration", name: "Bardic Inspiration", kinds: ["attack", "check", "save"], die: 8, from: "Sarah" }]);
    expect(mendersOf(null, {}, undefined)).toEqual([]);
  });

  it("a class at its level, while there is something left to pay for it", () => {
    expect(ids(mendersOf({ key: "fighter", level: 1, sub: false }, { "second-wind": 2 }, undefined))).toEqual([]);
    expect(mendersOf({ key: "fighter", level: 2, sub: false }, { "second-wind": 2 }, undefined)).toEqual([{ id: "tactical-mind", name: "Tactical Mind", kinds: ["check"], die: 10, spent: { id: "second-wind", by: 1 }, ifMade: true }]);
    expect(ids(mendersOf({ key: "fighter", level: 2, sub: false }, { "second-wind": 0 }, undefined))).toEqual([]);
    expect(mendersOf({ key: "fighter", level: 13, sub: false }, { "second-wind": 0, indomitable: 2 }, undefined)).toEqual([{ id: "indomitable", name: "Indomitable", kinds: ["save"], anew: true, plus: 13, spent: { id: "indomitable", by: 1 } }]);
    expect(ids(mendersOf({ key: "fighter", level: 9, sub: false }, { "second-wind": 1, indomitable: 0 }, held))).toEqual(["bardic-inspiration", "tactical-mind"]);
    expect(mendersOf({ key: "monk", level: 14, sub: false }, { focus: 3 }, undefined)).toEqual([{ id: "disciplined-survivor", name: "Disciplined Survivor", kinds: ["save"], anew: true, spent: { id: "focus", by: 1 } }]);
    expect(ids(mendersOf({ key: "monk", level: 13, sub: false }, { focus: 3 }, undefined))).toEqual([]);
    expect(ids(mendersOf({ key: "monk", level: 14, sub: false }, { focus: 0 }, undefined))).toEqual([]);
    // Peerless Skill is the College of Lore's: the subclass the rule book gives a Bard.
    expect(mendersOf({ key: "bard", level: 14, sub: true }, { "bardic-inspiration": 1 }, undefined)).toEqual([{ id: "peerless-skill", name: "Peerless Skill", kinds: ["check", "attack"], die: 10, spent: { id: "bardic-inspiration", by: 1 }, ifMade: true }]);
    expect(ids(mendersOf({ key: "bard", level: 14, sub: false }, { "bardic-inspiration": 1 }, undefined))).toEqual([]);
    expect(ids(mendersOf({ key: "bard", level: 13, sub: true }, { "bardic-inspiration": 1 }, undefined))).toEqual([]);
  });
});

describe("a Bardic Inspiration die that is held", () => {
  const gives = (by: number, who: string, to: number, name: string, since = ""): { use: { personId: number; who: string; inspires: { personId: number; who: string; sides: number; since: string } } } => ({
    use: { personId: by, who, inspires: { personId: to, who: name, sides: 6, since } },
  });
  const never = (): null => null;
  const names = (held: DieHeld[]): string[] => held.map((h) => `${h.who} d${h.sides} from ${h.from}`);

  it("is held by whoever was given it, one each", () => {
    expect(names(diceHeld([gives(2, "Sarah", 1, "Sam Calloway"), gives(2, "Sarah", 3, "Callum Reyes")], never))).toEqual(["Sam Calloway d6 from Sarah", "Callum Reyes d6 from Sarah"]);
    expect(diceHeld([{ use: { personId: 2, who: "Sarah" } }, null], never)).toEqual([]);
  });

  it("is gone once it is rolled, whether or not the roll then succeeds", () => {
    const rolled = { mended: { personId: 1, how: "bardic-inspiration" } };
    expect(names(diceHeld([gives(2, "Sarah", 1, "Sam Calloway"), gives(2, "Sarah", 3, "Callum Reyes"), rolled], never))).toEqual(["Callum Reyes d6 from Sarah"]);
    // Another way of mending a roll leaves the die where it is.
    expect(diceHeld([gives(2, "Sarah", 1, "Sam Calloway"), { mended: { personId: 1, how: "indomitable" } }], never)).toHaveLength(1);
  });

  it("is gone with a rest, which is an hour at the least", () => {
    expect(diceHeld([gives(2, "Sarah", 1, "Sam Calloway"), { rest: { kind: "short" } }], never)).toEqual([]);
    expect(diceHeld([{ rest: { kind: "short" } }, gives(2, "Sarah", 1, "Sam Calloway")], never)).toHaveLength(1);
  });

  it("is gone after an hour by the story's clock, when the clock tells the hour", () => {
    const hours = (n: number | null) => (): number | null => n;
    const lines = [gives(2, "Sarah", 1, "Sam Calloway", "then"), "scene" as const];
    expect(diceHeld(lines, hours(0.5))).toHaveLength(1);
    expect(diceHeld(lines, hours(1))).toHaveLength(1);
    expect(diceHeld(lines, hours(1.5))).toEqual([]);
    // A clock that cannot tell: the die lasts as long as the scene it was given in.
    expect(diceHeld(lines, hours(null))).toEqual([]);
    expect(diceHeld([lines[0]!], hours(null))).toHaveLength(1);
    expect(diceHeld(["scene" as const, lines[0]!], hours(null))).toHaveLength(1);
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
  const mend = (storyId: number, who: number, how: string): void => mendRoll(t.world, storyId, { messageId: mendView(t.world, storyId)[0]?.messageId, personId: who, how }, quiet);
  const hp = (storyId: number, who: number): number => state(storyId).rulebook!.standing!.find((x) => x.personId === who)!.standing.hp;
  const left = (storyId: number, who: number, id: string): number =>
    usesView(t.world, storyId)
      .find((u) => u.personId === who)!
      .counted.find((c) => c.id === id)!.left;
  const refusal = (work: () => unknown): string => {
    try {
      work();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const plain = { str: 10, dex: 10, con: 12, int: 16, wis: 10, cha: 16 };
  const vitals = (hpMax: number, ac: number, initiative: number) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  // +5 to hit, 1d4 + 2: with a 10 on the d20 and a 2 on the die, 15 to hit and 4 damage.
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const cls = (name: string, level: number, subclass = false) => ({ cls: `class:${name}`, level, species: null, background: null, choices: { method: "own", scores: plain, subclass } });
  const caster = (spells: string[]) => ({ ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) });
  /** Sam, Sarah the Bard beside them, and Walter. Sam's sheet is what the test is about. */
  const people = (mine: Record<string, unknown>, theirs: Record<string, unknown> = {}): void => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], ...mine } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 2, vitals: vitals(20, 12, 5), attacks: [fists], character: cls("bard", 1) } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 18, 1), attacks: [fists], ...theirs } as never);
  };
  const inspire = (storyId: number, who: number): DiceRoll => useFeature(t.world, storyId, { personId: sarah(), action: "bardic-inspiration", target: who }, quiet);
  const climb = (storyId: number, dc: number, who = sam()): DiceRoll => rollCheckNow(t.world, storyId, { personId: who, kind: "check", ability: "str", skill: "athletics", dc }, quiet);
  const save = (storyId: number, dc: number, who = sam()): DiceRoll => rollCheckNow(t.world, storyId, { personId: who, kind: "save", ability: "wis", dc }, quiet);
  const fight = async (storyId: number): Promise<void> => {
    t.play.send(t.world, storyId, { text: "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, storyId);
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
  };
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);

  it("a Bard's die is kept for whoever was given it, and nobody holds two", async () => {
    people({});
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    const given = inspire(storyId, sam());
    expect(given.use!.inspires).toMatchObject({ personId: sam(), who: "Sam Calloway", sides: 6 });
    expect(given.use!.notes).toContain("Sam Calloway holds a d6. The app offers it the moment an attack roll, a check or a saving throw of theirs fails.");
    expect(state(storyId).rulebook!.bardic).toEqual([expect.objectContaining({ personId: sam(), sides: 6, by: sarah(), from: "Sarah" })]);
    // One of three uses is gone, and Sam cannot be given a second die while they hold the first.
    expect(left(storyId, sarah(), "bardic-inspiration")).toBe(2);
    expect(refusal(() => inspire(storyId, sam()))).toBe("Sam Calloway holds a Bardic Inspiration die already, and a creature can have only one at a time.");
    expect(left(storyId, sarah(), "bardic-inspiration")).toBe(2);
    inspire(storyId, walter());
    expect(heldNow(t.world, storyId).map((h) => h.who)).toEqual(["Sam Calloway", "Walter Brask"]);
    // Nothing has failed, so nothing is offered.
    expect(offers(storyId)).toEqual([]);
    // An hour of rest, and the dice are gone.
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(state(storyId).rulebook!.bardic).toBeUndefined();
  });

  it("a check that fails is offered the die, and the die is gone whether or not it is enough", async () => {
    people({});
    const storyId = await startStory(t, ["Sarah"]);
    inspire(storyId, sam());
    // A check that succeeds, and a roll by somebody who holds nothing: no offer.
    climb(storyId, 10);
    expect(offers(storyId)).toEqual([]);
    climb(storyId, 15, sarah());
    expect(offers(storyId)).toEqual([]);
    // 10 on the die and Strength +0: five short of DC 15.
    const failed = climb(storyId, 15);
    expect(failed.check).toMatchObject({ success: false });
    expect(offers(storyId)).toEqual([
      { messageId: expect.any(Number), personId: sam(), name: "Sam Calloway", how: "bardic-inspiration", label: "Add the Bardic Inspiration die (1d6)", words: "Sam Calloway's Strength (Athletics) check failed by 5." },
    ]);
    const before = dice(storyId).length;
    bookDice.die = () => 4;
    mend(storyId, sam(), "bardic-inspiration");
    // One line in place of the other: the same d20, four more, and still one short.
    expect(dice(storyId)).toHaveLength(before);
    expect(last(storyId)).toMatchObject({ rolled: 10, total: 14, check: { success: false, dice: [10] }, mended: { personId: sam(), how: "bardic-inspiration", plus: 4, die: { sides: 6, n: 4 }, from: "Sarah", made: false } });
    expect(last(storyId).check!.because).toContain("Bardic Inspiration: 4 more, a d6 given by Sarah.");
    expect(lastText(storyId)).toContain("Bardic Inspiration: Sam Calloway adds a 4 (1d6, given by Sarah) to the Strength (Athletics) check, and it still fails.");
    // "A Bardic Inspiration die is expended when it's rolled": nothing more is offered, on this line or the next.
    expect(state(storyId).rulebook!.bardic).toBeUndefined();
    expect(offers(storyId)).toEqual([]);
    expect(last(storyId).tape).toBeUndefined();
    climb(storyId, 15);
    expect(offers(storyId)).toEqual([]);
    // A second die, and this time it is enough.
    inspire(storyId, sam());
    climb(storyId, 14);
    mend(storyId, sam(), "bardic-inspiration");
    expect(last(storyId)).toMatchObject({ total: 14, check: { success: true }, mended: { made: true } });
    expect(lastText(storyId)).toContain("and it succeeds after all.");
  });

  it("is for the roll that failed just now, and for nothing later", async () => {
    people({});
    const storyId = await startStory(t, ["Sarah"]);
    inspire(storyId, sam());
    climb(storyId, 15);
    const offer = offers(storyId)[0]!;
    // Something else happens: the moment has passed, and the die waits for the next roll that fails.
    climb(storyId, 10, sarah());
    expect(offers(storyId)).toEqual([]);
    expect(refusal(() => mendRoll(t.world, storyId, { messageId: offer.messageId, personId: sam(), how: "bardic-inspiration" }, quiet))).toBe("That is for a roll of theirs that failed just now.");
    expect(state(storyId).rulebook!.bardic).toHaveLength(1);
    climb(storyId, 15);
    expect(refusal(() => mendRoll(t.world, storyId, { messageId: offers(storyId)[0]!.messageId, personId: sam(), how: "indomitable" }, quiet))).toBe("That is for a roll of theirs that failed just now.");
    expect(refusal(() => mendRoll(t.world, storyId, { messageId: offers(storyId)[0]!.messageId, personId: sam(), how: "bardic-inspiration" }, { writing: true }))).toContain("still writing");
  });

  it("an attack that misses is made again with the die, and deals its damage when that makes it hit", async () => {
    people({});
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    inspire(storyId, sam());
    await fight(storyId);
    // 15 against Armor Class 18.
    const missed = attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists", how: "melee" }, quiet);
    expect(missed.attack).toMatchObject({ hit: false });
    expect(hp(storyId, walter())).toBe(40);
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "bardic-inspiration", words: "Sam Calloway's attack roll missed by 3." }]);
    bookDice.die = () => 3;
    mend(storyId, sam(), "bardic-inspiration");
    // The same 10 on the d20 and three more: 18 hits, for 1d4 + 2 with the die at 3.
    expect(last(storyId)).toMatchObject({ rolled: 10, total: 18, attack: { hit: true, dice: [10] }, mended: { how: "bardic-inspiration", plus: 3, made: true } });
    expect(lastText(storyId)).toContain("Bardic Inspiration: Sam Calloway adds a 3 (1d6, given by Sarah) to the attack roll, and it hits after all.");
    expect(hp(storyId, walter())).toBe(35);
    // It was one attack, and it took the turn's one action once.
    expect(refusal(() => attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists", how: "melee" }, quiet))).not.toBe("");
    expect(dice(storyId).filter((d) => d.dice.attack?.personId === sam())).toHaveLength(1);
  });

  it("a 1 on the die of an attack roll is offered nothing", async () => {
    people({});
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    inspire(storyId, sam());
    await fight(storyId);
    d20s(1);
    expect(attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists", how: "melee" }, quiet).attack).toMatchObject({ hit: false });
    expect(offers(storyId)).toEqual([]);
    expect(state(storyId).rulebook!.bardic).toHaveLength(1);
  });

  it("a saving throw against a spell that fails is made good, and what the failure would have done never happens", async () => {
    people({}, { casting: caster(["Hold Person"]) });
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    inspire(storyId, sam());
    await fight(storyId);
    next(storyId);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    // Walter's spell save DC is 8 + 2 + 3 = 13 by their sheet; Sam's Wisdom saving throw is a 10.
    const cast = castSpell(t.world, storyId, { personId: walter(), spell: "Hold Person", targets: [sam()] }, quiet);
    const dc = cast.cast!.results[0]!.save!.dc;
    expect(cast.cast!.results[0]!.save).toMatchObject({ success: false });
    expect(cast.gives!.map((g) => `${g.what} ${g.personId}`)).toContain(`paralyzed ${sam()}`);
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "bardic-inspiration", words: `Sam Calloway's Wisdom saving throw failed by ${dc - 10}.` }]);
    bookDice.die = () => 6;
    mend(storyId, sam(), "bardic-inspiration");
    expect(last(storyId).cast!.results[0]!.save).toMatchObject({ success: true });
    expect(last(storyId).gives ?? []).toEqual([]);
    expect(last(storyId).mended).toMatchObject({ kind: "save", what: "the Wisdom saving throw", made: true });
    expect(lastText(storyId)).toContain("Bardic Inspiration: Sam Calloway adds a 6 (1d6, given by Sarah) to the Wisdom saving throw, and it succeeds after all.");
    // The spell was cast once, and its slot is spent once.
    expect(dice(storyId).filter((d) => d.dice.cast?.personId === walter())).toHaveLength(1);
  });

  it("a saving throw to hold a spell, in the line of an enemy's blow the app played, is mended and the turn passes again", async () => {
    people({ casting: caster(["Bless"]) }, {});
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    inspire(storyId, sam());
    await fight(storyId);
    castSpell(t.world, storyId, { personId: sam(), spell: "Bless", targets: [sam()] }, quiet);
    next(storyId);
    next(storyId);
    // Walter's attack roll is a 10, and Sam's saving throw to hold Bless a 2: with Constitution +1 and Bless's 2, 5 against DC 10.
    d20s(10, 2);
    fightDo(t.world, storyId, { do: "play", personId: walter() }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    const blow = dice(storyId).filter((d) => d.dice.attack?.personId === walter()).at(-1)!.dice;
    expect(blow).toMatchObject({ attack: { hit: true }, held: { kept: false } });
    expect(hp(storyId, sam())).toBe(26);
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "bardic-inspiration", words: "Sam Calloway's Constitution saving throw failed by 5." }]);
    bookDice.die = () => 5;
    d20s(20);
    mend(storyId, sam(), "bardic-inspiration");
    const again = dice(storyId).filter((d) => d.dice.attack?.personId === walter());
    // The same blow, with the same dice: only the saving throw has five more. Bless's own d4 on it is the 2 it was.
    expect(again).toHaveLength(1);
    expect(again[0]!.dice).toMatchObject({ rolled: 10, attack: { hit: true }, held: { kept: true, dice: [2] }, mended: { made: true, what: "the Constitution saving throw" } });
    expect(hp(storyId, sam())).toBe(26);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(last(storyId).fight).toMatchObject({ type: "turn" });
  });

  it("an attack mended into a hit can still be answered, and is made again with the die it had", async () => {
    // Walter holds the die here. Sam has Shield, and Armor Class 16: Walter's 15 misses by one.
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 16, 9), attacks: [fists], casting: caster(["Shield"]) } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 2, vitals: vitals(20, 12, 5), attacks: [fists], character: cls("bard", 1) } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 18, 1), attacks: [fists] } as never);
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    inspire(storyId, walter());
    await fight(storyId);
    next(storyId);
    next(storyId);
    expect(attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists", how: "melee" }, quiet).attack).toMatchObject({ hit: false });
    expect(state(storyId).rulebook!.answer).toBeUndefined();
    // An enemy's die is the app's to add, and nobody is asked about it (R237).
    expect(mendView(t.world, storyId)).toEqual([]);
    mendTheirs(t.world, storyId);
    expect(last(storyId)).toMatchObject({ total: 17, attack: { hit: true }, mended: { made: true } });
    expect(hp(storyId, sam())).toBe(26);
    expect(state(storyId).rulebook!.answer!.answers.map((a) => a.id)).toEqual(["shield"]);
    // Shield: the same 10 and the same 2 against Armor Class 21. A fresh die would be a 20.
    d20s(20);
    bookDice.die = () => 6;
    const answered = answerHit(t.world, storyId, { answer: "shield", personId: sam() }, quiet);
    expect(answered).toMatchObject({ rolled: 10, total: 17, answered: "Shield", attack: { hit: false }, mended: { plus: 2, die: { sides: 6, n: 2 }, made: false } });
    expect(hp(storyId, sam())).toBe(30);
    expect(lastText(storyId)).toContain("Bardic Inspiration: Walter Brask adds a 2 (1d6, given by Sarah) to the attack roll, and it still misses.");
    // The die was rolled, so it is gone.
    expect(state(storyId).rulebook!.bardic).toBeUndefined();
  });

  it("a die thrown again with Heroic Inspiration and then the Bardic die: the line says both, and both are spent", async () => {
    people({ character: { ...cls("fighter", 1), species: "species:human" } });
    const storyId = await startStory(t, ["Sarah"]);
    inspire(storyId, sam());
    d20s(4);
    climb(storyId, 15);
    const [mine] = inspireView(t.world, storyId);
    expect(mine!.dice.map((d) => d.n)).toEqual([4]);
    expect(offers(storyId)).toHaveLength(1);
    // Thrown again it is a 9: six short, and the Bardic die is still offered on the line made again.
    d20s(9);
    throwAgain(t.world, storyId, { messageId: mine!.messageId, at: mine!.dice[0]!.at }, quiet);
    expect(last(storyId)).toMatchObject({ rolled: 9, check: { success: false }, inspired: { was: 4, now: 9 } });
    expect(offers(storyId)).toMatchObject([{ words: "Sam Calloway's Strength (Athletics) check failed by 6." }]);
    bookDice.die = () => 6;
    d20s(1);
    mend(storyId, sam(), "bardic-inspiration");
    expect(last(storyId)).toMatchObject({ rolled: 9, total: 15, check: { success: true }, inspired: { was: 4, now: 9 }, mended: { plus: 6, made: true } });
    expect(lastText(storyId)).toMatch(/Heroic Inspiration: Sam Calloway threw one die again, a 4 on the d20 that became a 9\. Bardic Inspiration: Sam Calloway adds a 6 \(1d6, given by Sarah\) to the Strength \(Athletics\) check, and it succeeds after all\.$/);
    expect(left(storyId, sam(), "heroic-inspiration")).toBe(0);
    expect(state(storyId).rulebook!.bardic).toBeUndefined();
    expect(inspireView(t.world, storyId)).toEqual([]);
  });

  it("Tactical Mind is offered when a check fails, and Second Wind is spent only when the die is enough", async () => {
    people({ character: cls("fighter", 2) });
    const storyId = await startStory(t, ["Sarah"]);
    expect(usesView(t.world, storyId).find((u) => u.own)!.actions.map((a) => a.id)).toEqual(["second-wind", "action-surge"]);
    // A saving throw that fails and a check that succeeds are not for it.
    save(storyId, 20);
    expect(offers(storyId)).toEqual([]);
    climb(storyId, 10);
    expect(offers(storyId)).toEqual([]);
    climb(storyId, 15);
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "tactical-mind", label: "Tactical Mind: add 1d10", words: "Sam Calloway's Strength (Athletics) check failed by 5." }]);
    bookDice.die = () => 4;
    mend(storyId, sam(), "tactical-mind");
    expect(last(storyId)).toMatchObject({ total: 14, check: { success: false }, mended: { how: "tactical-mind", die: { sides: 10, n: 4 }, made: false } });
    expect(last(storyId).mended!.spent).toBeUndefined();
    expect(lastText(storyId)).toContain("Tactical Mind: Sam Calloway adds a 4 (1d10) to the Strength (Athletics) check, and it still fails. Nothing is spent for it.");
    expect(left(storyId, sam(), "second-wind")).toBe(2);
    // Once for each check that failed.
    expect(offers(storyId)).toEqual([]);
    climb(storyId, 15);
    bookDice.die = () => 5;
    mend(storyId, sam(), "tactical-mind");
    expect(last(storyId)).toMatchObject({ total: 15, check: { success: true }, mended: { made: true, spent: { id: "second-wind", by: 1 } } });
    expect(left(storyId, sam(), "second-wind")).toBe(1);
    // With no use of Second Wind left it is not offered.
    useFeature(t.world, storyId, { personId: sam(), action: "second-wind" }, quiet);
    climb(storyId, 15);
    expect(offers(storyId)).toEqual([]);
  });

  it("Indomitable makes the saving throw again with their Fighter level, and the new roll stands", async () => {
    people({ character: cls("fighter", 9) });
    const storyId = await startStory(t, ["Sarah"]);
    // A check that fails is for Tactical Mind and not for Indomitable.
    climb(storyId, 15);
    expect(offers(storyId).map((o) => o.how)).toEqual(["tactical-mind"]);
    d20s(12);
    const failed = save(storyId, 25);
    expect(failed.check).toMatchObject({ success: false, dice: [12] });
    expect(offers(storyId)).toMatchObject([{ personId: sam(), how: "indomitable", label: "Indomitable: roll it again with 9 more", words: "Sam Calloway's Wisdom saving throw failed by 13." }]);
    // Rolled again it is a 3: with nine more, 12 against DC 25. The new roll stands, though it is the lower one.
    d20s(3);
    mend(storyId, sam(), "indomitable");
    expect(last(storyId)).toMatchObject({ rolled: 3, total: 12, check: { success: false, dice: [3] }, mended: { how: "indomitable", anew: true, plus: 9, made: false, spent: { id: "indomitable", by: 1 } } });
    expect(last(storyId).check!.because).toContain("Indomitable: 9 more, and the roll is made again.");
    expect(lastText(storyId)).toContain("Indomitable: Sam Calloway makes the Wisdom saving throw again with 9 more, and fails it again.");
    expect(left(storyId, sam(), "indomitable")).toBe(0);
    // None left, so the next saving throw that fails stands.
    save(storyId, 25);
    expect(offers(storyId)).toEqual([]);
    // After a Long Rest it is there again, and this time it holds.
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, quiet);
    d20s(5);
    save(storyId, 20);
    d20s(11);
    mend(storyId, sam(), "indomitable");
    expect(last(storyId)).toMatchObject({ rolled: 11, total: 20, check: { success: true }, mended: { made: true } });
    expect(lastText(storyId)).toContain("Indomitable: Sam Calloway makes the Wisdom saving throw again with 9 more, and holds after all.");
  });

  it("with Disadvantage, a saving throw made again throws both its dice anew", async () => {
    people({ character: cls("fighter", 9) });
    const storyId = await startStory(t, ["Sarah"]);
    d20s(15, 4);
    const failed = rollCheckNow(t.world, storyId, { personId: sam(), kind: "save", ability: "wis", dc: 20, disadvantage: true }, quiet);
    expect(failed.check).toMatchObject({ success: false, dice: [15, 4], mode: "disadvantage" });
    d20s(18, 16, 1);
    mend(storyId, sam(), "indomitable");
    expect(last(storyId)).toMatchObject({ rolled: 16, total: 25, check: { success: true, dice: [18, 16], mode: "disadvantage" } });
  });

  it("a Monk's Disciplined Survivor makes it again for a Focus Point", async () => {
    people({ character: cls("monk", 14) });
    const storyId = await startStory(t, ["Sarah"]);
    const focus = left(storyId, sam(), "focus");
    d20s(2);
    save(storyId, 15);
    expect(offers(storyId)).toMatchObject([{ how: "disciplined-survivor", label: "Disciplined Survivor: roll it again" }]);
    d20s(19);
    mend(storyId, sam(), "disciplined-survivor");
    expect(last(storyId)).toMatchObject({ rolled: 19, check: { success: true }, mended: { how: "disciplined-survivor", anew: true, plus: 0, made: true, spent: { id: "focus", by: 1 } } });
    expect(left(storyId, sam(), "focus")).toBe(focus - 1);
    expect(lastText(storyId)).toContain("Disciplined Survivor: Sam Calloway makes the Wisdom saving throw again, and holds after all.");
  });

  it("a Bard's Peerless Skill adds their own die to their own roll, and spends the use only on a success", async () => {
    people({ character: cls("bard", 14, true) });
    const storyId = await startStory(t, ["Sarah"]);
    const uses = left(storyId, sam(), "bardic-inspiration");
    climb(storyId, 15);
    expect(offers(storyId)).toMatchObject([{ how: "peerless-skill", label: "Peerless Skill: add 1d10" }]);
    bookDice.die = () => 3;
    mend(storyId, sam(), "peerless-skill");
    expect(last(storyId)).toMatchObject({ check: { success: false }, mended: { made: false } });
    expect(left(storyId, sam(), "bardic-inspiration")).toBe(uses);
    climb(storyId, 15);
    bookDice.die = () => 9;
    mend(storyId, sam(), "peerless-skill");
    expect(last(storyId)).toMatchObject({ check: { success: true }, mended: { made: true, spent: { id: "bardic-inspiration", by: 1 } } });
    expect(left(storyId, sam(), "bardic-inspiration")).toBe(uses - 1);
    // A saving throw is not for it.
    save(storyId, 30);
    expect(offers(storyId)).toEqual([]);
  });
});
