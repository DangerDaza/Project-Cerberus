// Exhaustion slows (docs/rulebook.md R126): 5 feet off somebody's Speed for each level, wherever the app counts Speed.
// Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { tooFar } from "../../src/shared/rulebook-area.ts";
import { BOOK_CONDITIONS, EXHAUSTION_SLOWS, tiredFeet, tiredSpeed, tiredWords } from "../../src/shared/rulebook-play.ts";
import { exhaustionName } from "../../src/shared/rulebook-rest.ts";
import { feetLeft } from "../../src/shared/rulebook-turn.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { endCondition, giveCondition, removeCondition } from "../../src/server/rules/conditions.ts";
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
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);

describe("what the book says", () => {
  it("Exhaustion takes 5 feet off Speed for each level, and its levels add up", () => {
    const text = words("rules-glossary/rules-definitions/exhaustion-condition");
    expect(text).toContain("Speed Reduced. Your Speed is reduced by a number of feet equal to 5 times your Exhaustion level.");
    expect(text).toContain("Exhaustion Levels. This condition is cumulative. Each time you receive it, you gain 1 Exhaustion level.");
    expect(EXHAUSTION_SLOWS).toBe(5);
  });

  it("the Dash action gives extra movement equal to their Speed, which is the slowed one", () => {
    expect(words("rules-glossary/rules-definitions/dash-action")).toContain("When you take the Dash action, you gain extra movement for the current turn. The increase equals your Speed after applying any modifiers.");
  });
});

describe("in words and numbers", () => {
  it("5 feet for each level, from the names of the cards that count", () => {
    expect(tiredFeet([])).toBe(0);
    expect(tiredFeet(["Poisoned", "Prone"])).toBe(0);
    expect([1, 2, 3, 4, 5].map((level) => tiredFeet([exhaustionName(level)]))).toEqual([5, 10, 15, 20, 25]);
    expect(tiredFeet(["Poisoned", "Exhaustion 2"])).toBe(10);
    expect(tiredFeet(["exhaustion level 3"])).toBe(15);
    // A name that is not the book's condition slows nobody.
    expect(tiredFeet(["Exhausted", "Tired out"])).toBe(0);
  });

  it("two cards of it count together, as they do for a roll", () => {
    expect(tiredFeet(["Exhaustion", "Exhaustion 3"])).toBe(20);
  });

  it("what the screens say", () => {
    expect(tiredWords(10)).toBe("Exhaustion: 10 feet off their Speed");
    expect(tiredSpeed()).toBe("Their Speed is 5 feet less for each level.");
    expect(tiredSpeed(3)).toBe("Their Speed is 15 feet less: 5 for each level.");
  });
});

describe("in a story", () => {
  let t: TestApp;
  const d20 = bookDice.d20;
  const die = bookDice.die;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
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
  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Entangle"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /** Everyone walks 30 feet. Sam casts Entangle with a spell save DC of 11, and nobody adds anything to a Strength saving throw: an 11 on the d20 makes it. */
  const ready = async (hers: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], ...hers } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists] } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  /** A fight with Sam and Sarah against Walter, on Sam's turn. They act in that order. */
  const begun = async (hers: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await ready(hers);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    for (let n = 0; n < 6 && turn(storyId) !== sam(); n++) next(storyId);
    expect(turn(storyId)).toBe(sam());
    return storyId;
  };
  /** Sarah made the saving throw and stands in Sam's plants, free, and it is her turn: the way out costs 20 feet of movement. */
  const there = async (): Promise<number> => {
    const storyId = await begun();
    bookDice.d20 = () => 11;
    castSpell(t.world, storyId, { personId: sam(), spell: "Entangle", targets: [sarah()] }, quiet);
    next(storyId);
    expect(turn(storyId)).toBe(sarah());
    expect(lastingNow(t.world, storyId).filter((g) => g.personId === sarah()).map((g) => g.what)).toEqual(["within"]);
    return storyId;
  };
  const leave = (storyId: number, who: number, more: Record<string, unknown> = {}): DiceRoll => grab(t.world, storyId, { personId: who, targetId: who, does: "leave", ...more }, quiet);
  const speed = (storyId: number, who: number): number => vitalsNow(t.world, storyId, who).speed;
  const feet = (storyId: number, who: number): number => feetLeft(turnLeftNow(t.world, storyId, who)!.left, speed(storyId, who));
  /** A card given by hand. Answers its id. */
  const card = (who: number, name: string): number => {
    const from = BOOK_CONDITIONS.find((c) => c.name === name.replace(/ \d$/, ""))!;
    const input: ConditionInput = { ...from, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" })!.id;
  };
  const tired = (who: number, level: number): number => card(who, exhaustionName(level));

  it("5 feet off for each level, from 30 down to 5", async () => {
    const storyId = await ready();
    expect(speed(storyId, sarah())).toBe(30);
    const seen: number[] = [];
    for (let level = 1; level <= 5; level++) {
      const id = tired(sarah(), level);
      seen.push(speed(storyId, sarah()));
      expect(removeCondition(t.world.rules.open, id)).toBe(true);
    }
    expect(seen).toEqual([25, 20, 15, 10, 5]);
    expect(speed(storyId, sarah())).toBe(30);
    // Nobody else is slowed by it.
    tired(sarah(), 2);
    expect(speed(storyId, sam())).toBe(30);
    expect(speed(storyId, walter())).toBe(30);
  });

  it("never below 0", async () => {
    const storyId = await ready({ vitals: vitals(60, { speed: 20 }) });
    tired(sarah(), 5);
    expect(speed(storyId, sarah())).toBe(0);
  });

  it("two cards of it count together", async () => {
    const storyId = await ready();
    tired(sarah(), 1);
    tired(sarah(), 3);
    expect(speed(storyId, sarah())).toBe(10);
  });

  it("somebody held has a Speed of 0 all the same", async () => {
    const storyId = await ready();
    tired(sarah(), 2);
    card(sarah(), "Grappled");
    expect(speed(storyId, sarah())).toBe(0);
  });

  it("a card that has ended slows nobody", async () => {
    const storyId = await ready();
    const id = tired(sarah(), 3);
    expect(speed(storyId, sarah())).toBe(15);
    endCondition(t.world.rules.open, id, { reason: "Rested.", quote: "", until: "", origin: "player" });
    expect(speed(storyId, sarah())).toBe(30);
  });

  it("a Long Rest takes a level off, and 5 feet come back with it; Undo takes them away again", async () => {
    const storyId = await ready();
    tired(sarah(), 2);
    expect(speed(storyId, sarah())).toBe(20);
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sarah() }] }, quiet);
    expect(speed(storyId, sarah())).toBe(25);
    t.play.undo(t.world, storyId);
    expect(speed(storyId, sarah())).toBe(20);
  });

  describe("in a fight", () => {
    it("the feet of a turn are the slowed Speed's, and nobody else's turn is shorter", async () => {
      const storyId = await begun();
      tired(sarah(), 2);
      expect(feet(storyId, sam())).toBe(30);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(feet(storyId, sarah())).toBe(20);
    });

    it("at level 2 the 20 feet out of Entangle's plants are all a turn has", async () => {
      const storyId = await there();
      tired(sarah(), 2);
      const made = leave(storyId, sarah());
      expect(made.spends).toEqual({ personId: sarah(), costs: [], feet: 20 });
      expect(feet(storyId, sarah())).toBe(0);
    });

    it("at level 3 the turn's 15 feet do not take them out, and the Dash action does", async () => {
      const storyId = await there();
      tired(sarah(), 3);
      expect(() => leave(storyId, sarah())).toThrow(tooFar("Sarah", "Entangle", 20, 15, true));
      expect(tooFar("Sarah", "Entangle", 20, 15, true)).toBe("Getting out of the plants takes 20 feet of movement (every foot there costs 1 extra), and Sarah has 15 left this turn. The Dash action gives more.");
      // The Dash action gives their Speed again: 15 more, and 30 in all.
      const made = leave(storyId, sarah(), { dash: true });
      expect(made.spends).toMatchObject({ personId: sarah(), costs: ["action"], feet: 20, dash: true });
      expect(feet(storyId, sarah())).toBe(10);
    });

    it("at level 5 not even the Dash action takes them out: 5 feet and 5 more", async () => {
      const storyId = await there();
      tired(sarah(), 5);
      expect(() => leave(storyId, sarah(), { dash: true })).toThrow(tooFar("Sarah", "Entangle", 20, 5, false));
    });

    it("without the card the same turn walks out as it always did", async () => {
      const storyId = await there();
      const made = leave(storyId, sarah());
      expect(made.spends).toEqual({ personId: sarah(), costs: [], feet: 20 });
      expect(feet(storyId, sarah())).toBe(10);
    });
  });
});
