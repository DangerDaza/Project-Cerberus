// Resting, the Full way. Each rule the code follows is held against the
// book's own sentences and data, and a rest taken in a story is read back
// from the story's own lines.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { ClassEntry, CreatureEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import { sheetFromClass } from "../../src/shared/rulebook-character.ts";
import { applyEvent, eventLine, freshStanding, hitDiceFromStatBlock, hitDieOf, readVitals, vitalsWords, type Standing } from "../../src/shared/rulebook-full.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { hitDiceSpent, hitDieHeals, restHead, restNumbers, restPlan, spendHitDice, type RestResult, type RestRoll } from "../../src/shared/rulebook-rest.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { bookPartRest, restEvents, restView, takeRest } from "../../src/server/rulebook/rest.ts";
import { hoursLater, makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string => JSON.stringify(blocksOf(id)).replace(/\u2019/g, "'");
const creatures = book.ofKind("creature") as CreatureEntry[];
const classes = book.ofKind("class") as ClassEntry[];
const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

describe("what the book says of a rest", () => {
  it("has the sentences the code follows", () => {
    const short = words("rules-glossary/rules-definitions/short-rest");
    expect(short).toContain("A Short Rest is a 1-hour period of downtime");
    expect(short).toContain("To start a Short Rest, you must have at least 1 Hit Point.");
    expect(short).toContain("roll the die and add your Constitution modifier to it. You regain Hit Points equal to the total (minimum of 1 Hit Point).");
    expect(short).toContain("You can decide to spend an additional Hit Point Die after each roll.");
    expect(short).toContain("Rolling Initiative");
    const long = words("rules-glossary/rules-definitions/long-rest");
    expect(long).toContain("at least 8 hours");
    expect(long).toContain("To start a Long Rest, you must have at least 1 Hit Point.");
    expect(long).toContain("You regain all lost Hit Points and all spent Hit Point Dice.");
    expect(long).toContain("During sleep, you have the Unconscious condition.");
    expect(long).toContain("Rolling Initiative");
    expect(words("playing-the-game/damage-and-healing/temporary-hit-points/duration")).toContain("until they're depleted or you finish a Long Rest");
    expect(words("rules-glossary/rules-definitions/exhaustion-condition")).toContain("Finishing a Long Rest removes 1 of your Exhaustion levels.");
    expect(words("rules-glossary/rules-definitions/hit-point-dice")).toContain("A creature can spend Hit Dice during a Short Rest to regain Hit Points.");
    expect(words("classes/warlock/warlock-class-features/level-1-pact-magic")).toContain("You regain all expended Pact Magic spell slots when you finish a Short or Long Rest.");
  });
});

describe("Hit Point Dice on a sheet", () => {
  it("reads every stat block's dice, and they give the average printed beside them", () => {
    let read = 0;
    const without: string[] = [];
    for (const c of creatures) {
      const hd = hitDiceFromStatBlock(c);
      if (!hd) {
        without.push(c.name);
        continue;
      }
      read += 1;
      const printed = /^(\d+)d(\d+)(?:\s*([+\u2212\u2013-])\s*(\d+))?$/.exec((c.hitPoints?.dice ?? "").trim()) ?? fail(`${c.name}: ${c.hitPoints?.dice}`);
      expect([hd.count, hd.die], c.name).toEqual([Number(printed[1]), Number(printed[2])]);
      const bonus = printed[4] ? (printed[3] === "+" ? 1 : -1) * Number(printed[4]) : 0;
      // The book's own sum: each die counts for half its faces plus a half, rounded down in all.
      expect(Math.floor((hd.count * (hd.die + 1)) / 2) + bonus, c.name).toBe(c.hitPoints?.average);
    }
    expect(read).toBe(331);
    // The five whose Hit Points depend on a spell or on whoever called them up.
    expect(without.sort()).toEqual(["Animated Object", "Avatar of Death", "Draconic Spirit", "Giant Insect", "Otherworldly Steed"]);
    const dragon = creatures.find((c) => c.name === "Adult Red Dragon") ?? fail("no Adult Red Dragon");
    const sheet = sheetFromStatBlock(dragon, book.entry(dragon.id)?.statBlock ?? fail("no stat block"));
    expect(sheet.sheet.vitals?.hitDice).toEqual(hitDiceFromStatBlock(dragon));
  });

  it("gives a character one die of their class's size for each level", () => {
    expect(classes).toHaveLength(12);
    for (const cls of classes) {
      const made = sheetFromClass(cls, 7, null, null, { full: true });
      expect(made.sheet.vitals?.hitDice, cls.name).toEqual({ count: 7, die: hitDieOf(cls) });
      expect(cls.coreTraits["Hit Point Die"], cls.name).toMatch(new RegExp(`^D${hitDieOf(cls)} per `));
    }
  });

  it("checks what a sheet is given", () => {
    const base = { hpMax: 20, ac: 12, speed: 30, initiative: 1 };
    expect(readVitals(base)).toMatchObject({ vitals: { hpMax: 20 } });
    expect("vitals" in readVitals(base) && (readVitals(base) as { vitals: { hitDice?: unknown } }).vitals.hitDice).toBeUndefined();
    expect(readVitals({ ...base, hitDice: { count: 5, die: 8 } })).toMatchObject({ vitals: { hitDice: { count: 5, die: 8 } } });
    expect(readVitals({ ...base, hitDice: { count: 0, die: 8 } })).toMatchObject({ vitals: { hpMax: 20 } });
    for (const bad of [{ count: 5, die: 7 }, { count: 100, die: 8 }, { count: 2.5, die: 8 }, { count: -1, die: 8 }, { die: 8 }, "5d8"]) {
      expect(readVitals({ ...base, hitDice: bad })).toEqual({ problem: "Hit Point Dice should be 1 to 99 dice of one size: d4, d6, d8, d10, d12 or d20." });
    }
    const read = readVitals({ ...base, hitDice: { count: 5, die: 8 } });
    expect("vitals" in read && vitalsWords(read.vitals)).toBe("Hit Points 20, Armor Class 12, speed 30 feet, Initiative +1. Hit Point Dice: 5d8.");
  });
});

describe("the rules of a rest", () => {
  it("heals a die's roll plus the Constitution modifier, and never less than 1", () => {
    expect(hitDieHeals(5, 2)).toBe(7);
    expect(hitDieHeals(1, -1)).toBe(1);
    expect(hitDieHeals(1, -3)).toBe(1);
    expect(hitDieHeals(4, 0)).toBe(4);
  });

  it("spends dice one at a time and stops at the Hit Point maximum", () => {
    const asked: number[] = [];
    const roll = (sides: number): number => {
      asked.push(sides);
      return 4;
    };
    // 10 of 24, d8 with +2: 6 each. Three dice reach 28, so the fourth is never rolled.
    expect(spendHitDice({ hp: 10, max: 24, die: 8, con: 2, ask: 5, roll })).toEqual({ dice: [4, 4, 4], healed: 18 });
    expect(asked).toEqual([8, 8, 8]);
    expect(spendHitDice({ hp: 10, max: 24, die: 8, con: 2, ask: 1, roll })).toEqual({ dice: [4], healed: 6 });
    expect(spendHitDice({ hp: 24, max: 24, die: 8, con: 2, ask: 3, roll })).toEqual({ dice: [], healed: 0 });
    expect(spendHitDice({ hp: 10, max: 24, die: 8, con: 2, ask: 0, roll })).toEqual({ dice: [], healed: 0 });
    expect(spendHitDice({ hp: 1, max: 9, die: 6, con: -4, ask: 3, roll: () => 2 })).toEqual({ dice: [2, 2, 2], healed: 3 });
  });

  it("reads the Hit Point Dice spent back from the rests in order", () => {
    const one = (kind: "short" | "long", dice: number[], personId = 1): RestRoll => ({
      kind,
      people: [personId],
      results: [{ personId, name: "Ada", dice, die: 8, con: 0, diceLeft: 0, diceOf: 5 }],
    });
    expect(hitDiceSpent([], 1)).toBe(0);
    expect(hitDiceSpent([one("short", [3, 4]), one("short", [5])], 1)).toBe(3);
    expect(hitDiceSpent([one("short", [3, 4]), one("short", [5], 2)], 1)).toBe(2);
    expect(hitDiceSpent([one("short", [3, 4]), one("long", []), one("short", [5])], 1)).toBe(1);
    expect(hitDiceSpent([one("short", [3, 4]), one("long", [], 2)], 1)).toBe(2);
  });

  it("a Long Rest brings all Hit Points back, ends Temporary Hit Points, and wakes someone knocked out", () => {
    const rest = { type: "rest", personId: 1, who: "Ada", max: 20 } as const;
    const hurt: Standing = { ...freshStanding(20), hp: 3, temp: 6 };
    expect(applyEvent(hurt, rest)).toEqual(freshStanding(20));
    const out: Standing = { ...freshStanding(20), hp: 1, state: "out" };
    expect(applyEvent(out, rest)).toEqual(freshStanding(20));
    // "To start a Long Rest, you must have at least 1 Hit Point."
    const stable: Standing = { ...freshStanding(20), hp: 0, state: "stable" };
    expect(applyEvent(stable, rest)).toEqual(stable);
    const dead: Standing = { ...freshStanding(20), hp: 0, state: "dead" };
    expect(applyEvent(dead, rest)).toEqual(dead);
    expect(eventLine(rest, { before: hurt, after: freshStanding(20), max: 20 })).toBe("Ada is rested and whole again. Ada is now unhurt.");
    expect(eventLine(rest, { before: out, after: freshStanding(20), max: 20 })).toBe("Ada has slept it off and come round. Ada is now unhurt.");
  });

  it("says a rest in words for the narrator and in numbers for the player", () => {
    const ada: RestResult = {
      personId: 1,
      name: "Ada",
      dice: [4, 7],
      die: 8,
      con: 2,
      diceLeft: 3,
      diceOf: 5,
      book: { type: "heal", personId: 1, who: "Ada", amount: 15, max: 30 },
      stood: { before: { ...freshStanding(30), hp: 10 }, after: { ...freshStanding(30), hp: 25 }, max: 30 },
    };
    const bo: RestResult = { personId: 2, name: "Bo", dice: [], die: 0, con: 0, diceLeft: 0, diceOf: 0 };
    expect(restHead({ kind: "short", results: [ada] })).toBe("Short Rest. Ada rests for an hour, doing nothing strenuous, and nothing breaks it.");
    expect(restHead({ kind: "long", results: [ada, bo] })).toBe("Long Rest. Ada and Bo rest for at least eight hours, most of them asleep, and nothing breaks it.");
    expect(restHead({ kind: "long", results: [ada, bo, { ...bo, name: "Cy" }] })).toMatch(/^Long Rest\. Ada, Bo and Cy rest for/);
    expect(restHead({ kind: "short", results: [ada, bo] })).not.toMatch(/Hit Point|slot|\d/);
    expect(restNumbers("short", ada)).toBe("Ada: 2 Hit Point Dice (d8+2): 4 + 2, 7 + 2. 15 healed. 25 of 30 Hit Points. 3 of 5 Hit Point Dice left.");
    expect(restNumbers("short", { ...ada, dice: [3], con: -1 })).toMatch(/^Ada: 1 Hit Point Die \(d8.1\): 3 \u2212 1\./);
    expect(restNumbers("short", bo)).toBe("Bo: No Hit Point Die spent.");
    expect(restNumbers("short", { ...bo, slots: true })).toBe("Bo: No Hit Point Die spent. Pact Magic slots are back.");
    const slept: RestResult = {
      personId: 1,
      name: "Ada",
      dice: [],
      die: 8,
      con: 2,
      diceLeft: 5,
      diceOf: 5,
      book: { type: "rest", personId: 1, who: "Ada", max: 30 },
      stood: { before: { ...freshStanding(30), hp: 10 }, after: freshStanding(30), max: 30 },
      slots: true,
      exhaustion: 2,
    };
    expect(restNumbers("long", slept)).toBe(
      "Ada: 30 of 30 Hit Points. All 5 Hit Point Dice are back. Spell slots and the day's spells are back. Exhaustion 2 is on their card, and a Long Rest takes one level off: change the card.",
    );
    expect(restPlan("short")).toContain("at least 1");
    expect(restPlan("long")).toContain("All lost Hit Points and all spent Hit Point Dice come back");
  });
});

describe("resting in a story", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = falls(10);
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
  /** Sam: 30 Hit Points, five d8 Hit Point Dice, Constitution 14 (+2), and spells. Sarah: 40 Hit Points and no Hit Point Dice. */
  const ready = async (casting: Record<string, unknown> = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), {
      scores: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 10 },
      proficiency: 3,
      vitals: vitals(30, { hitDice: { count: 5, die: 8 } }),
      casting: { ability: "wis", level: 5, slots: [4, 3, 2], spells: ["Bless", "Cure Wounds", "Hold Person", "Fire Bolt"].map((name) => ({ name })), ...casting },
    });
    setSheet(t.world, sarah(), { vitals: vitals(40) });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const rest = (storyId: number, kind: string, people: { personId: number; dice?: number }[]): RestRoll => takeRest(t.world, storyId, { kind, people }, { writing: false }).rest!;
  const hurt = (storyId: number, who: number, amount: number): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount }, { writing: false });
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const lines = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice");
  const last = (storyId: number): string => lines(storyId).at(-1)!.text;
  const diceOf = (storyId: number, who: number) => restView(t.world, storyId).find((r) => r.personId === who)!.hitDice;
  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  }

  it("is taken only in a world played the Full way, by people who can rest", async () => {
    const plain = await startStory(t, ["Sarah"]);
    expect(() => rest(plain, "short", [{ personId: sam() }])).toThrow(/Full way/);
    const storyId = await ready();
    expect(() => rest(storyId, "nap", [{ personId: sam() }])).toThrow(/Say which rest it is: a Short Rest or a Long Rest/);
    expect(() => rest(storyId, "short", [])).toThrow(/Say who rests/);
    expect(() => rest(storyId, "short", [{ personId: personId(t.world, "Dawn Reyes") }])).toThrow(/Dawn Reyes is not in the scene/);
    expect(() => rest(storyId, "short", [{ personId: sam(), dice: -1 }])).toThrow(/a whole number, 0 or more/);
    expect(() => rest(storyId, "short", [{ personId: sam(), dice: 6 }])).toThrow(/Sam Calloway has 5 Hit Point Dice left, not 6/);
    expect(() => rest(storyId, "short", [{ personId: sarah(), dice: 1 }])).toThrow(/Sarah has no Hit Point Dice on their sheet/);
    expect(() => takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: true })).toThrow(/still writing/);
    // At 0 Hit Points nobody starts a rest, and the dead do not rest.
    hurt(storyId, sam(), 30);
    expect(standingIn(t.world, storyId, sam()).standing.state).toBe("dying");
    expect(() => rest(storyId, "long", [{ personId: sam() }])).toThrow(/Sam Calloway has 0 Hit Points\. A rest starts with at least 1: heal them first/);
    changeHitPoints(t.world, storyId, { action: "dead", personId: sarah() }, { writing: false });
    expect(() => rest(storyId, "short", [{ personId: sarah() }])).toThrow(/Sarah is dead, and does not rest/);
    expect(restView(t.world, storyId).map((r) => r.why)).toEqual([
      "Sam Calloway has 0 Hit Points. A rest starts with at least 1: heal them first.",
      "Sarah is dead, and does not rest.",
      "",
    ]);
    expect(restEvents(t.world, storyId)).toHaveLength(0);
  });

  it("is refused while a fight is on, since rolling Initiative breaks a rest", async () => {
    const storyId = await ready();
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }] }, { writing: false });
    expect(() => rest(storyId, "short", [{ personId: sam() }])).toThrow(/A fight is on, and rolling Initiative breaks a rest\. End the fight first/);
    fightDo(t.world, storyId, { do: "end" }, { writing: false });
    expect(rest(storyId, "short", [{ personId: sam() }]).kind).toBe("short");
  });

  it("a Short Rest spends Hit Point Dice, heals by them, and Undo takes it back", async () => {
    const storyId = await ready();
    hurt(storyId, sam(), 20);
    hurt(storyId, sarah(), 10);
    expect(diceOf(storyId, sam())).toEqual({ die: 8, left: 5, of: 5, con: 2 });
    expect(diceOf(storyId, sarah())).toBeNull();
    // d8 rolls 4, plus 2: 6 each. Two dice: 10 becomes 22.
    const took = rest(storyId, "short", [{ personId: sam(), dice: 2 }, { personId: sarah() }]);
    expect(took.people).toEqual([sam(), sarah()]);
    expect(took.results[0]).toMatchObject({ dice: [4, 4], die: 8, con: 2, diceLeft: 3, diceOf: 5, book: { type: "heal", amount: 12 } });
    expect(took.results[1]).toMatchObject({ dice: [], diceOf: 0 });
    expect(took.results[1]!.book).toBeUndefined();
    expect(hp(storyId, sam())).toBe(22);
    expect(hp(storyId, sarah())).toBe(30);
    expect(last(storyId)).toBe("Short Rest. Sam Calloway and Sarah rest for an hour, doing nothing strenuous, and nothing breaks it. Sam Calloway is healed. Sam Calloway is now hurt.");
    expect(diceOf(storyId, sam())?.left).toBe(3);
    // The next rest has only what is left, and stops at full: 22 + 6 + 6 is past 30, so two of the three are rolled.
    expect(() => rest(storyId, "short", [{ personId: sam(), dice: 4 }])).toThrow(/has 3 Hit Point Dice left, not 4\. They come back with a Long Rest/);
    expect(rest(storyId, "short", [{ personId: sam(), dice: 3 }]).results[0]).toMatchObject({ dice: [4, 4], diceLeft: 1 });
    expect(hp(storyId, sam())).toBe(30);
    expect(rest(storyId, "short", [{ personId: sam(), dice: 1 }]).results[0]).toMatchObject({ dice: [], diceLeft: 1 });
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(hp(storyId, sam())).toBe(22);
    expect(diceOf(storyId, sam())?.left).toBe(3);
    t.play.undo(t.world, storyId);
    expect(hp(storyId, sam())).toBe(10);
    expect(diceOf(storyId, sam())?.left).toBe(5);
  });

  it("a Long Rest brings back Hit Points, Hit Point Dice, spell slots, and ends Concentration", async () => {
    const storyId = await ready();
    hurt(storyId, sam(), 20);
    hurt(storyId, sarah(), 10);
    rest(storyId, "short", [{ personId: sam(), dice: 2 }]);
    changeHitPoints(t.world, storyId, { action: "temp", personId: sarah(), amount: 5 }, { writing: false });
    castSpell(t.world, storyId, { personId: sam(), spell: "Cure Wounds", targets: [sarah()], slot: 2 }, { writing: false });
    castSpell(t.world, storyId, { personId: sam(), spell: "Hold Person", targets: [sarah()] }, { writing: false });
    expect(castingNow(t.world, storyId, sam())).toMatchObject({ spent: [0, 2, 0, 0, 0, 0, 0, 0, 0], holding: "Hold Person" });
    const took = rest(storyId, "long", [{ personId: sam() }, { personId: sarah() }]);
    expect(took.results[0]).toMatchObject({ dice: [], diceLeft: 5, diceOf: 5, book: { type: "rest" }, dropped: "Hold Person", slots: true });
    expect(took.results[1]!.slots).toBeUndefined();
    expect(hp(storyId, sam())).toBe(30);
    expect(standingIn(t.world, storyId, sarah()).standing).toMatchObject({ hp: 40, temp: 0 });
    expect(diceOf(storyId, sam())?.left).toBe(5);
    expect(castingNow(t.world, storyId, sam())).toMatchObject({ spent: [0, 0, 0, 0, 0, 0, 0, 0, 0], holding: "" });
    expect(last(storyId)).toBe(
      "Long Rest. Sam Calloway and Sarah rest for at least eight hours, most of them asleep, and nothing breaks it. Sam Calloway is rested and whole again. Sam Calloway is now unhurt. Sam Calloway is no longer concentrating on Hold Person. Sarah is rested and whole again. Sarah is now unhurt.",
    );
    hoursLater(t, storyId);
    // Someone who is whole and holds nothing leaves no more than the head of the line.
    rest(storyId, "long", [{ personId: sam() }]);
    expect(last(storyId)).toBe("Long Rest. Sam Calloway rests for at least eight hours, most of them asleep, and nothing breaks it.");
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(hp(storyId, sam())).toBe(22);
    expect(castingNow(t.world, storyId, sam())).toMatchObject({ spent: [0, 2, 0, 0, 0, 0, 0, 0, 0], holding: "Hold Person" });
  });

  it("brings Pact Magic back with a Short Rest, and a day's castings only with a Long Rest", async () => {
    const storyId = await ready({ slots: [], pact: { count: 2, level: 3 }, spells: [{ name: "Hold Person" }, { name: "Bless", per: 1 }] });
    castSpell(t.world, storyId, { personId: sam(), spell: "Hold Person", targets: [sarah()] }, { writing: false });
    castSpell(t.world, storyId, { personId: sam(), spell: "Bless" }, { writing: false });
    expect(castingNow(t.world, storyId, sam())).toMatchObject({ pactSpent: 1, used: { bless: 1 } });
    expect(rest(storyId, "short", [{ personId: sam() }]).results[0]!.slots).toBe(true);
    expect(castingNow(t.world, storyId, sam())).toMatchObject({ pactSpent: 0, used: { bless: 1 }, holding: "" });
    expect(() => castSpell(t.world, storyId, { personId: sam(), spell: "Bless" }, { writing: false })).toThrow(/once today already/);
    // With nothing spent, a Short Rest says nothing of slots.
    expect(rest(storyId, "short", [{ personId: sam() }]).results[0]!.slots).toBeUndefined();
    rest(storyId, "long", [{ personId: sam() }]);
    expect(castingNow(t.world, storyId, sam())).toMatchObject({ pactSpent: 0, used: {}, holding: "" });
  });

  it("wakes someone knocked out, and takes a level of Exhaustion off whoever has one", async () => {
    const storyId = await ready();
    changeHitPoints(t.world, storyId, { action: "damage", personId: sarah(), amount: 60, knockOut: true }, { writing: false });
    expect(standingIn(t.world, storyId, sarah()).standing).toMatchObject({ hp: 1, state: "out" });
    // The condition ends "at the end of" a Short Rest, die or no die, and they are left with the 1 Hit Point they have.
    rest(storyId, "short", [{ personId: sarah() }]);
    expect(standingIn(t.world, storyId, sarah()).standing).toMatchObject({ hp: 1, state: "up" });
    t.play.undo(t.world, storyId);
    expect(standingIn(t.world, storyId, sarah()).standing.state).toBe("out");
    const card = BOOK_CONDITIONS.find((c) => c.name === "Exhaustion")!;
    const input: ConditionInput = { ...card, name: "Exhaustion 2", cause: "", target: "", how: "", strength: 2, seen: "open" };
    giveCondition(t.world, input, { personId: sarah(), origin: "player", since: "" });
    const took = rest(storyId, "long", [{ personId: sarah() }, { personId: sam() }]);
    // The app changes the card itself (docs/rulebook.md R125; tests/unit/rulebook-rest-exhaustion.test.ts).
    expect(took.results[0]).toMatchObject({ eased: { from: 2, to: 1 }, book: { type: "rest" } });
    expect(took.results[0]!.exhaustion).toBeUndefined();
    expect(took.results[1]!.eased).toBeUndefined();
    expect(standingIn(t.world, storyId, sarah()).standing).toMatchObject({ hp: 40, state: "up" });
    expect(last(storyId)).toBe(
      "Long Rest. Sarah and Sam Calloway rest for at least eight hours, most of them asleep, and nothing breaks it. Sarah has slept it off and come round. Sarah is now unhurt. The rest takes one level of Exhaustion off Sarah: level 2 is level 1 now.",
    );
  });

  it("tells the narrator what a rest is, and gives it the line with no game number", async () => {
    const storyId = await ready();
    hurt(storyId, sam(), 20);
    rest(storyId, "short", [{ personId: sam(), dice: 2 }, { personId: sarah() }]);
    await say(storyId, "I get up.");
    const reply = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const sent = t.play.promptView(t.world, storyId, reply.id, reply.variant!.id);
    const parts = sent.messages.flatMap((m) => m.parts);
    expect(parts.filter((p) => p.label === "Dice").map((p) => p.text).at(-1)).toMatch(/^<dice>Short Rest\. Sam Calloway and Sarah rest for an hour/);
    const everything = [...sent.system, ...parts].map((p) => p.text).join("\n");
    expect(everything).toContain('Resting\nNobody is rested by your words alone.');
    expect(everything).toContain('A dice line that begins "Short Rest" or "Long Rest" says who rested');
    expect(everything).not.toMatch(/\d+ of \d+|\d+ Hit Points|Hit Points \d+|Hit Point Di/);
    setSetting(t.world, { mode: "light" });
    expect(bookPartRest(t.world)).not.toContain("Resting\n");
  });

  it("answers at its address, and the play screen is told what a rest could do for each person", async () => {
    const storyId = await ready();
    hurt(storyId, sam(), 20);
    const path = `/api/worlds/${t.world.id}/stories/${storyId}`;
    const took = await call<PlayState>("POST", `${path}/book/rest`, { kind: "short", people: [{ personId: sam(), dice: 1 }] });
    expect(took.status).toBe(200);
    expect(took.json.messages.at(-1)).toMatchObject({ kind: "dice", dice: { rest: { kind: "short", people: [sam()] } } });
    expect(took.json.rulebook?.rest?.map((r) => [r.name, r.own, r.hp, r.max, r.hitDice?.left ?? null, r.why])).toEqual([
      ["Sam Calloway", true, 16, 30, 4, ""],
      ["Sarah", false, 40, 40, null, ""],
      ["Walter Brask", false, 4, 4, null, ""],
    ]);
    const refused = await call<{ error: string }>("POST", `${path}/book/rest`, { kind: "short", people: [] });
    expect(refused.status).toBe(400);
    expect(refused.json.error).toBe("Say who rests.");
    setSetting(t.world, { mode: "light" });
    expect((await call<PlayState>("GET", path)).json.rulebook?.rest).toBeUndefined();
  });
});
