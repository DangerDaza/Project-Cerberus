// A rest takes a level of Exhaustion off by itself (docs/rulebook.md R125). The level is part of a card's name, so the
// rest gives the card its lower name, or ends it at level 1, as the rest's own doing: Undo gives the level back. Every
// rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { featuresAt } from "../../src/shared/rulebook-classes.ts";
import { BOOK_CONDITIONS, bookCondition } from "../../src/shared/rulebook-play.ts";
import { KEEPS_LABEL, easedBy, easedPlan, easedSays, exhaustionName, restNumbers, restPlan, type RestResult, type RestRoll } from "../../src/shared/rulebook-rest.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { cardsBack, cardsOf, endCards, endedBy } from "../../src/server/rulebook/cards.ts";
import { writeRoll } from "../../src/server/rulebook/dice.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { restView, takeRest } from "../../src/server/rulebook/rest.ts";
import { endCondition, giveCondition, listConditions, removeCondition, renameCondition, unnameCondition } from "../../src/server/rules/conditions.ts";
import { hoursLater, makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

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
  it("a Long Rest takes one level off, and at 0 the condition ends", () => {
    expect(words("rules-glossary/rules-definitions/long-rest")).toContain("Exhaustion Reduced. If you have the Exhaustion condition, its level decreases by 1.");
    const text = words("rules-glossary/rules-definitions/exhaustion-condition");
    expect(text).toContain("Removing Exhaustion Levels. Finishing a Long Rest removes 1 of your Exhaustion levels. When your Exhaustion level reaches 0, the condition ends.");
    expect(text).toContain("Exhaustion Levels. This condition is cumulative.");
  });

  it("a Short Rest takes none off, but for a Ranger who is Tireless", () => {
    expect(words("rules-glossary/rules-definitions/short-rest")).not.toContain("Exhaustion");
    expect(words("classes/ranger/ranger-class-features/level-10-tireless")).toContain("Decrease Exhaustion. Whenever you finish a Short Rest, your Exhaustion level, if any, decreases by 1.");
  });

  it("Exhaustion that comes of hunger or thirst cannot be removed until they eat or drink", () => {
    expect(words("rules-glossary/rules-definitions/dehydration-hazard")).toContain("Exhaustion caused by dehydration can't be removed until the creature drinks the full amount of water required for a day.");
    expect(words("rules-glossary/rules-definitions/malnutrition-hazard")).toContain("Exhaustion caused by malnutrition can't be removed until the creature eats the full amount of food required for a day.");
  });
});

describe("in words", () => {
  it("a card's name at each level, as the form that gives the card writes it", () => {
    expect([1, 2, 3, 5].map(exhaustionName)).toEqual(["Exhaustion", "Exhaustion 2", "Exhaustion 3", "Exhaustion 5"]);
    expect([1, 2, 3, 5].map((level) => bookCondition(exhaustionName(level)))).toEqual([1, 2, 3, 5].map((level) => ({ key: "exhaustion", level })));
  });

  it("one level off, none with hunger or thirst behind it", () => {
    expect(easedBy(3, false)).toEqual({ from: 3, to: 2 });
    expect(easedBy(1, false)).toEqual({ from: 1, to: 0 });
    expect(easedBy(3, true)).toEqual({ from: 3, to: 3, stays: true });
  });

  it("the line's sentence, the form's and the player's numbers", () => {
    expect(easedSays("Sarah", { from: 3, to: 2 })).toBe("The rest takes one level of Exhaustion off Sarah: level 3 is level 2 now.");
    expect(easedSays("Sarah", { from: 1, to: 0 })).toBe("Sarah's Exhaustion ends with the rest.");
    expect(easedSays("Sarah", { from: 3, to: 3, stays: true })).toBe("Sarah's Exhaustion stays at level 3: hunger or thirst keeps it.");
    expect(easedPlan(3, false)).toBe("Exhaustion 3: the rest takes one level off, and the card reads Exhaustion 2 after it.");
    expect(easedPlan(2, false)).toBe("Exhaustion 2: the rest takes one level off, and the card reads Exhaustion after it.");
    expect(easedPlan(1, false)).toBe("Exhaustion 1: the rest ends it, and the card is taken off them.");
    expect(easedPlan(3, true)).toBe("Exhaustion 3: it stays, since hunger or thirst keeps it.");
    expect(KEEPS_LABEL).toBe("It comes of hunger or thirst, and stays");
    const slept: RestResult = { personId: 1, name: "Ada", dice: [], die: 8, con: 2, diceLeft: 5, diceOf: 5, eased: { from: 3, to: 2 } };
    expect(restNumbers("long", slept)).toBe("Ada: All 5 Hit Point Dice are back. The card reads Exhaustion 2 now.");
    expect(restNumbers("long", { ...slept, eased: { from: 1, to: 0 } })).toBe("Ada: All 5 Hit Point Dice are back. The Exhaustion card is taken off them.");
    expect(restNumbers("long", { ...slept, eased: { from: 3, to: 3, stays: true } })).toBe("Ada: All 5 Hit Point Dice are back.");
    expect(restPlan("long")).toContain("and one level of Exhaustion comes off whoever has it.");
    expect(restPlan("short")).not.toContain("Exhaustion");
  });

  it("what did it is the rest by its name", () => {
    expect(endedBy({ rest: { kind: "long", people: [], results: [] } })).toBe("A Long Rest.");
    expect(endedBy({ rest: { kind: "short", people: [], results: [] } })).toBe("A Short Rest.");
  });

  it("a Ranger's Tireless is no longer left to the player", () => {
    const note = featuresAt("ranger", 10, true).find((f) => f.name === "Tireless")!;
    expect(note.ways).toEqual(["counted"]);
    expect(note.does).toContain("A Short Rest takes one level of Exhaustion off them: the app changes the card as the rest ends.");
  });

  it("a line names the cards it gave another name", () => {
    const line = (data: unknown) => ({ kind: "dice" as const, data: JSON.stringify({ label: "", sides: 0, rolled: 0, bonus: 0, total: 0, ...(data as object) }) });
    expect(cardsOf(line({ named: [{ id: 4, name: "Exhaustion 2" }] }))).toMatchObject({ cards: [], named: [{ id: 4, name: "Exhaustion 2" }] });
    expect(cardsOf(line({ cards: [3], named: [{ id: 4, name: "Exhaustion" }] }))).toMatchObject({ cards: [3], named: [{ id: 4, name: "Exhaustion" }] });
    expect(cardsOf(line({ named: [{ id: 4, name: " " }, { id: "4", name: "Exhaustion" }, null] }))).toBeNull();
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
  const scores = { str: 10, dex: 14, con: 12, int: 10, wis: 14, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  /** Sam is a Ranger of that level; Sarah and Walter Brask have a sheet and no class. */
  const ready = async (level = 5, species: string | null = null): Promise<number> => {
    setSheet(t.world, sam(), { scores, proficiency: 3, vitals: vitals(40, { hitDice: { count: level, die: 10 } }), character: { cls: "class:ranger", level, species, background: null, choices: { method: "own", scores, subclass: level >= 3 } } } as never);
    setSheet(t.world, sarah(), { vitals: vitals(40) });
    setSheet(t.world, walter(), { vitals: vitals(40) });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const take = (storyId: number, kind: string, people: { personId: number; dice?: number; keeps?: boolean }[]): DiceRoll => takeRest(t.world, storyId, { kind, people }, { writing: false });
  const rest = (storyId: number, kind: string, people: { personId: number; dice?: number; keeps?: boolean }[]): RestRoll => take(storyId, kind, people).rest!;
  const lines = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice");
  const last = (storyId: number): string => lines(storyId).at(-1)!.text;
  /** A card of Exhaustion at that level, given by hand. Answers its id. */
  const tired = (who: number, level: number): number => {
    const card = BOOK_CONDITIONS.find((c) => c.name === "Exhaustion")!;
    const input: ConditionInput = { ...card, name: exhaustionName(level), cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" })!.id;
  };
  /** The cards on somebody that have not ended, by name. */
  const cards = (who: number): string[] => listConditions(t.world.rules.open, { personId: who }).map((c) => c.name);
  /** The levels of Exhaustion their rolls count in this story. */
  const levels = (storyId: number, who: number): number[] => countedConditions(t.world, storyId, who).flatMap((c) => (bookCondition(c.name)?.key === "exhaustion" ? [bookCondition(c.name)!.level] : []));
  const undo = (storyId: number): void => void t.play.undo(t.world, storyId);
  const redo = (storyId: number): void => void t.play.redo(t.world, storyId);

  describe("a Long Rest", () => {
    it("takes one level off: the card reads the lower level, and it is the same card", async () => {
      const storyId = await ready();
      const id = tired(sarah(), 3);
      const before = listConditions(t.world.rules.open, { personId: sarah() })[0]!;
      const made = take(storyId, "long", [{ personId: sarah() }]);
      expect(made.rest!.results[0]!.eased).toEqual({ from: 3, to: 2 });
      expect(made.named).toEqual([{ id, name: "Exhaustion 2" }]);
      expect(made.cards).toBeUndefined();
      expect(last(storyId)).toBe("Long Rest. Sarah rests for at least eight hours, most of them asleep, and nothing breaks it. The rest takes one level of Exhaustion off Sarah: level 3 is level 2 now.");
      const after = listConditions(t.world.rules.open, { personId: sarah() });
      expect(after).toEqual([{ ...before, name: "Exhaustion 2" }]);
      expect(levels(storyId, sarah())).toEqual([2]);
    });

    it("level 2 becomes level 1, which is the card's plain name", async () => {
      const storyId = await ready();
      const id = tired(sarah(), 2);
      const made = take(storyId, "long", [{ personId: sarah() }]);
      expect(made.named).toEqual([{ id, name: "Exhaustion" }]);
      expect(cards(sarah())).toEqual(["Exhaustion"]);
      expect(levels(storyId, sarah())).toEqual([1]);
    });

    it("at level 1 the condition ends: the card is taken off them", async () => {
      const storyId = await ready();
      const id = tired(sarah(), 1);
      const made = take(storyId, "long", [{ personId: sarah() }]);
      expect(made.rest!.results[0]!.eased).toEqual({ from: 1, to: 0 });
      expect(made.cards).toEqual([id]);
      expect(made.named).toBeUndefined();
      expect(last(storyId)).toBe("Long Rest. Sarah rests for at least eight hours, most of them asleep, and nothing breaks it. Sarah's Exhaustion ends with the rest.");
      expect(cards(sarah())).toEqual([]);
      expect(listConditions(t.world.rules.open, { personId: sarah(), includeEnded: true }).map((c) => c.ended?.reason)).toEqual(["A Long Rest."]);
    });

    it("night after night, a level each: three, two, one, none", async () => {
      const storyId = await ready();
      tired(sarah(), 3);
      const seen: string[][] = [];
      for (let night = 0; night < 4; night++) {
        rest(storyId, "long", [{ personId: sarah() }]);
        seen.push(cards(sarah()));
        hoursLater(t, storyId);
      }
      expect(seen).toEqual([["Exhaustion 2"], ["Exhaustion"], [], []]);
      // The fourth night found nothing to take off, and says nothing of it.
      expect(last(storyId)).toBe("Long Rest. Sarah rests for at least eight hours, most of them asleep, and nothing breaks it.");
    });

    it("only whoever rests: somebody who sits the night out keeps their level", async () => {
      const storyId = await ready();
      tired(sarah(), 2);
      tired(walter(), 2);
      const took = rest(storyId, "long", [{ personId: sarah() }]);
      expect(took.results.map((x) => x.eased)).toEqual([{ from: 2, to: 1 }]);
      expect(cards(sarah())).toEqual(["Exhaustion"]);
      expect(cards(walter())).toEqual(["Exhaustion 2"]);
    });

    it("the player's own character is rested the same way", async () => {
      const storyId = await ready();
      tired(sam(), 2);
      const took = rest(storyId, "long", [{ personId: sam() }, { personId: sarah() }]);
      expect(took.results.map((x) => x.eased)).toEqual([{ from: 2, to: 1 }, undefined]);
      expect(last(storyId)).toContain("The rest takes one level of Exhaustion off Sam Calloway: level 2 is level 1 now.");
      expect(cards(sam())).toEqual(["Exhaustion"]);
    });

    it("with two cards of it on somebody the higher one is eased", async () => {
      const storyId = await ready();
      const low = tired(sarah(), 1);
      const high = tired(sarah(), 3);
      const made = take(storyId, "long", [{ personId: sarah() }]);
      expect(made.named).toEqual([{ id: high, name: "Exhaustion 2" }]);
      expect(listConditions(t.world.rules.open, { personId: sarah() }).map((c) => [c.id, c.name])).toEqual([[low, "Exhaustion"], [high, "Exhaustion 2"]]);
    });

    it("somebody with none hears nothing of it, and the line names no card", async () => {
      const storyId = await ready();
      const made = take(storyId, "long", [{ personId: sarah() }]);
      expect(made.rest!.results[0]!.eased).toBeUndefined();
      expect(made.cards).toBeUndefined();
      expect(made.named).toBeUndefined();
      expect(last(storyId)).not.toContain("Exhaustion");
    });
  });

  describe("hunger or thirst", () => {
    it("by the player's word the level stays, and the line says why", async () => {
      const storyId = await ready();
      tired(sarah(), 3);
      const made = take(storyId, "long", [{ personId: sarah(), keeps: true }]);
      expect(made.rest!.results[0]!.eased).toEqual({ from: 3, to: 3, stays: true });
      expect(made.named).toBeUndefined();
      expect(made.cards).toBeUndefined();
      expect(last(storyId)).toBe("Long Rest. Sarah rests for at least eight hours, most of them asleep, and nothing breaks it. Sarah's Exhaustion stays at level 3: hunger or thirst keeps it.");
      expect(cards(sarah())).toEqual(["Exhaustion 3"]);
    });

    it("it is said of each of them apart", async () => {
      const storyId = await ready();
      tired(sarah(), 2);
      tired(walter(), 2);
      const took = rest(storyId, "long", [{ personId: sarah(), keeps: true }, { personId: walter() }]);
      expect(took.results.map((x) => x.eased)).toEqual([{ from: 2, to: 2, stays: true }, { from: 2, to: 1 }]);
      expect(cards(sarah())).toEqual(["Exhaustion 2"]);
      expect(cards(walter())).toEqual(["Exhaustion"]);
    });

    it("said of somebody with no Exhaustion, it changes nothing", async () => {
      const storyId = await ready();
      const took = rest(storyId, "long", [{ personId: sarah(), keeps: true }]);
      expect(took.results[0]!.eased).toBeUndefined();
    });
  });

  describe("a Short Rest", () => {
    it("takes no level off", async () => {
      const storyId = await ready();
      tired(sarah(), 2);
      tired(sam(), 2);
      const made = take(storyId, "short", [{ personId: sarah() }, { personId: sam() }]);
      expect(made.rest!.results.map((x) => x.eased)).toEqual([undefined, undefined]);
      expect(made.named).toBeUndefined();
      expect(cards(sarah())).toEqual(["Exhaustion 2"]);
      expect(cards(sam())).toEqual(["Exhaustion 2"]);
      expect(last(storyId)).not.toContain("Exhaustion");
    });

    it("takes one off a Ranger of level 10, who is Tireless, and off nobody else who rests with them", async () => {
      const storyId = await ready(10);
      const id = tired(sam(), 2);
      tired(sarah(), 2);
      const made = take(storyId, "short", [{ personId: sam() }, { personId: sarah() }]);
      expect(made.rest!.results.map((x) => x.eased)).toEqual([{ from: 2, to: 1 }, undefined]);
      expect(made.named).toEqual([{ id, name: "Exhaustion" }]);
      expect(last(storyId)).toBe("Short Rest. Sam Calloway and Sarah rest for an hour, doing nothing strenuous, and nothing breaks it. The rest takes one level of Exhaustion off Sam Calloway: level 2 is level 1 now.");
      expect(cards(sam())).toEqual(["Exhaustion"]);
      expect(cards(sarah())).toEqual(["Exhaustion 2"]);
      // And their Long Rest takes one off as anybody's does.
      rest(storyId, "long", [{ personId: sam() }]);
      expect(cards(sam())).toEqual([]);
    });

    it("a Ranger of level 9 is not Tireless yet", async () => {
      const storyId = await ready(9);
      tired(sam(), 2);
      expect(rest(storyId, "short", [{ personId: sam() }]).results[0]!.eased).toBeUndefined();
      expect(cards(sam())).toEqual(["Exhaustion 2"]);
    });

    it("hunger or thirst keeps a Tireless Ranger's level as well", async () => {
      const storyId = await ready(10);
      tired(sam(), 2);
      expect(rest(storyId, "short", [{ personId: sam(), keeps: true }]).results[0]!.eased).toEqual({ from: 2, to: 2, stays: true });
      expect(cards(sam())).toEqual(["Exhaustion 2"]);
    });
  });

  describe("taken back", () => {
    it("Undo gives the level back, and \"Put it back\" takes it off again", async () => {
      const storyId = await ready();
      tired(sarah(), 3);
      rest(storyId, "long", [{ personId: sarah() }]);
      expect(cards(sarah())).toEqual(["Exhaustion 2"]);
      undo(storyId);
      expect(cards(sarah())).toEqual(["Exhaustion 3"]);
      expect(levels(storyId, sarah())).toEqual([3]);
      redo(storyId);
      expect(cards(sarah())).toEqual(["Exhaustion 2"]);
      undo(storyId);
      expect(cards(sarah())).toEqual(["Exhaustion 3"]);
    });

    it("a card the rest ended stands again", async () => {
      const storyId = await ready();
      tired(sarah(), 1);
      rest(storyId, "long", [{ personId: sarah() }]);
      expect(cards(sarah())).toEqual([]);
      undo(storyId);
      expect(cards(sarah())).toEqual(["Exhaustion"]);
      redo(storyId);
      expect(cards(sarah())).toEqual([]);
    });

    it("three nights taken back one by one: each gives its own level back", async () => {
      const storyId = await ready();
      tired(sarah(), 3);
      for (let night = 0; night < 3; night++) {
        rest(storyId, "long", [{ personId: sarah() }]);
        hoursLater(t, storyId);
      }
      expect(cards(sarah())).toEqual([]);
      const seen: string[][] = [];
      for (let night = 0; night < 3; night++) {
        undo(storyId);
        seen.push(cards(sarah()));
      }
      expect(seen).toEqual([["Exhaustion"], ["Exhaustion 2"], ["Exhaustion 3"]]);
      for (let night = 0; night < 3; night++) redo(storyId);
      expect(cards(sarah())).toEqual([]);
    });

    it("a card taken away for good after the rest stays away", async () => {
      const storyId = await ready();
      const id = tired(sarah(), 3);
      rest(storyId, "long", [{ personId: sarah() }]);
      expect(removeCondition(t.world.rules.open, id)).toBe(true);
      undo(storyId);
      expect(cards(sarah())).toEqual([]);
      redo(storyId);
      expect(cards(sarah())).toEqual([]);
    });

    it("a card ended by hand after the rest stays ended, and keeps no name the line gives again", async () => {
      const storyId = await ready();
      const id = tired(sarah(), 3);
      rest(storyId, "long", [{ personId: sarah() }]);
      undo(storyId);
      endCondition(t.world.rules.open, id, { reason: "A day in bed.", quote: "", until: "", origin: "player" });
      redo(storyId);
      expect(listConditions(t.world.rules.open, { personId: sarah(), includeEnded: true }).map((c) => [c.name, c.ended?.reason])).toEqual([["Exhaustion 3", "A day in bed."]]);
    });
  });

  describe("what the form is told", () => {
    it("who has Exhaustion and at which level, and who is Tireless", async () => {
      const storyId = await ready(10);
      tired(sam(), 2);
      tired(sarah(), 3);
      const view = restView(t.world, storyId);
      expect(view.find((p) => p.personId === sam())).toMatchObject({ exhaustion: 2, tireless: true });
      const hers = view.find((p) => p.personId === sarah())!;
      expect(hers.exhaustion).toBe(3);
      expect(hers.tireless).toBeUndefined();
      expect(view.find((p) => p.personId === walter())!.exhaustion).toBeUndefined();
      rest(storyId, "long", [{ personId: sarah() }]);
      expect(restView(t.world, storyId).find((p) => p.personId === sarah())!.exhaustion).toBe(2);
    });

    it("a Tireless Ranger with no Exhaustion is not marked: there is nothing to say", async () => {
      const storyId = await ready(10);
      const mine = restView(t.world, storyId).find((p) => p.personId === sam())!;
      expect(mine.exhaustion).toBeUndefined();
      expect(mine.tireless).toBeUndefined();
    });
  });

  describe("a card's name given by a line", () => {
    it("is only that line's to take back, and a card that has ended or is gone is not named", async () => {
      const storyId = await ready();
      const id = tired(sarah(), 3);
      const open = t.world.rules.open;
      expect(renameCondition(open, id, { name: "Exhaustion 2", reason: "A Long Rest.", until: "", messageId: 11 })).toBe(true);
      // Asked twice by the same line, it is named once.
      expect(renameCondition(open, id, { name: "Exhaustion 2", reason: "A Long Rest.", until: "", messageId: 11 })).toBe(false);
      expect(renameCondition(open, id, { name: "Exhaustion", reason: "A Long Rest.", until: "", messageId: 12 })).toBe(true);
      expect(cards(sarah())).toEqual(["Exhaustion"]);
      expect(unnameCondition(open, id, 99)).toBe(false);
      expect(unnameCondition(open, id, 12)).toBe(true);
      expect(cards(sarah())).toEqual(["Exhaustion 2"]);
      expect(unnameCondition(open, id, 11)).toBe(true);
      expect(cards(sarah())).toEqual(["Exhaustion 3"]);
      expect(renameCondition(open, id, { name: "  ", reason: "", until: "", messageId: 13 })).toBe(false);
      endCondition(open, id, { reason: "Rested.", quote: "", until: "", origin: "player" });
      expect(renameCondition(open, id, { name: "Exhaustion 2", reason: "", until: "", messageId: 13 })).toBe(false);
      expect(renameCondition(open, 999999, { name: "Exhaustion 2", reason: "", until: "", messageId: 13 })).toBe(false);
      expect(storyId).toBeGreaterThan(0);
    });

    it("a rest made again by Heroic Inspiration takes the level off once, and Undo finds it on the new line", async () => {
      const storyId = await ready(10, "species:human");
      const id = tired(sam(), 2);
      changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 20 }, { writing: false });
      bookDice.die = () => 2;
      const first = take(storyId, "short", [{ personId: sam(), dice: 1 }]);
      expect(first.named).toEqual([{ id, name: "Exhaustion" }]);
      expect(cards(sam())).toEqual(["Exhaustion"]);
      // The Hit Point Die is thrown again: the line is deleted and made anew, from the level they had before it.
      const [offer] = inspireView(t.world, storyId);
      expect(offer).toMatchObject({ personId: sam(), dice: [{ sides: 10, n: 2 }] });
      bookDice.die = () => 9;
      throwAgain(t.world, storyId, { messageId: offer!.messageId, at: offer!.dice[0]!.at }, { writing: false });
      const again = lines(storyId).at(-1)!.dice!;
      expect(again.rest!.results[0]).toMatchObject({ dice: [9], eased: { from: 2, to: 1 } });
      expect(again.named).toEqual([{ id, name: "Exhaustion" }]);
      expect(cards(sam())).toEqual(["Exhaustion"]);
      undo(storyId);
      expect(cards(sam())).toEqual(["Exhaustion 2"]);
    });

    it("a line made again gives the name back first, and the new line names the card as its own", async () => {
      const storyId = await ready();
      const id = tired(sarah(), 3);
      const scene = t.world.currentScene(storyId)!;
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, rest: { kind: "short", people: [sarah()], results: [] }, named: [{ id, name: "Exhaustion 2" }] };
      const first = writeRoll(t.world, { storyId, sceneId: scene.id, text: "Short Rest.", data });
      expect(cards(sarah())).toEqual(["Exhaustion 2"]);
      endCards(t.world, first);
      cardsBack(t.world, first);
      t.world.deleteMessage(first.id);
      expect(cards(sarah())).toEqual(["Exhaustion 3"]);
      writeRoll(t.world, { storyId, sceneId: scene.id, text: "Short Rest.", data });
      expect(cards(sarah())).toEqual(["Exhaustion 2"]);
      undo(storyId);
      expect(cards(sarah())).toEqual(["Exhaustion 3"]);
    });
  });
});
