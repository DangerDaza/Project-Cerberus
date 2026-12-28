// A condition card on a fighter is named on their card on the fight's screen (docs/rulebook.md R127). The screen is
// told which of the conditions that count on somebody are cards; what a line of the fight left it draws from the lines.
// What is said once and what twice is held against the rule book's own sentences.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { BOOK_CONDITIONS, type RulebookPlay } from "../../src/shared/rulebook-play.ts";
import { cardOnWords, cardsOn } from "../../src/shared/rulebook-short.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { endCondition, giveCondition } from "../../src/server/rules/conditions.ts";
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
  it("a condition is had once, however many things give it, and Exhaustion is the exception", () => {
    const text = words("rules-glossary/rules-definitions/condition");
    expect(text).toContain("A condition doesn't stack with itself; a recipient either has a condition or doesn't. The Exhaustion condition is an exception to that rule.");
    expect(text).toContain("The definition of a condition says how it affects its recipient, and various rules define how to end a condition.");
  });
});

describe("in words", () => {
  const none = new Set<string>();

  it("a card is named by the book's name in small letters, and Exhaustion with its level", () => {
    expect(cardsOn(["Poisoned"], none)).toEqual([{ name: "Poisoned", short: "poisoned" }]);
    expect(cardsOn(["Exhaustion"], none)).toEqual([{ name: "Exhaustion", short: "exhaustion" }]);
    expect(cardsOn(["Exhaustion 3"], none)).toEqual([{ name: "Exhaustion 3", short: "exhaustion 3" }]);
    expect(cardsOn(["Frightened", "Exhaustion 2"], none).map((c) => c.short)).toEqual(["frightened", "exhaustion 2"]);
    // However the card's name was typed.
    expect(cardsOn(["  poisoned "], none)).toEqual([{ name: "Poisoned", short: "poisoned" }]);
  });

  it("what the fighter's card already says is not said twice", () => {
    expect(cardsOn(["Poisoned", "Prone"], new Set(["poisoned"])).map((c) => c.short)).toEqual(["prone"]);
    expect(cardsOn(["Poisoned", "Prone"], new Set(["prone"])).map((c) => c.short)).toEqual(["poisoned"]);
    expect(cardsOn(["Poisoned", "Poisoned"], none).map((c) => c.short)).toEqual(["poisoned"]);
    // Two cards of Exhaustion at two levels are two cards, and both count (R126).
    expect(cardsOn(["Exhaustion", "Exhaustion 3"], none).map((c) => c.short)).toEqual(["exhaustion", "exhaustion 3"]);
  });

  it("a name that is none of the book's conditions is no part of it, and nobody under none has none", () => {
    expect(cardsOn(["Jealous", "Hurt"], none)).toEqual([]);
    expect(cardsOn([], none)).toEqual([]);
  });

  it("pointed at, it says that no turn ends it", () => {
    expect(cardOnWords("Sarah", "Poisoned")).toBe("Sarah has the Poisoned card: it lasts until it is ended, and no turn of the fight ends it.");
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
  const vitals = (hpMax: number) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Hold Person"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  const ready = async (): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists] } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists] } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  /** A fight with Sam and Sarah against Walter, on Sam's turn. */
  const begun = async (): Promise<number> => {
    const storyId = await ready();
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
    for (let n = 0; n < 6 && turn(storyId) !== sam(); n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(turn(storyId)).toBe(sam());
    return storyId;
  };
  const view = (storyId: number): RulebookPlay => t.play.getState(t.world, storyId).rulebook!;
  /** A card given by hand. Answers its id. */
  const card = (who: number, name: string, seen: ConditionInput["seen"] = "open"): number => {
    const from = BOOK_CONDITIONS.find((c) => c.name === name.replace(/ \d$/, ""))!;
    const input: ConditionInput = { ...from, name, cause: "", target: "", how: "", strength: 2, seen };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" })!.id;
  };

  it("with no card on anybody the screen is told of none", async () => {
    const storyId = await begun();
    expect(view(storyId).counted).toEqual({});
    expect(view(storyId).carded).toBeUndefined();
  });

  it("a card by hand is told as a card, for whoever has it and nobody else", async () => {
    const storyId = await begun();
    card(sarah(), "Poisoned");
    card(sam(), "Exhaustion 2");
    expect(view(storyId).counted).toEqual({ [sarah()]: ["Poisoned"], [sam()]: ["Exhaustion 2"] });
    expect(view(storyId).carded).toEqual({ [sarah()]: ["Poisoned"], [sam()]: ["Exhaustion 2"] });
  });

  it("what a line of the fight left counts for their rolls and is no card", async () => {
    const storyId = await begun();
    bookDice.d20 = () => 1;
    castSpell(t.world, storyId, { personId: sam(), spell: "Hold Person", targets: [walter()] }, quiet);
    expect(lastingNow(t.world, storyId).filter((g) => g.personId === walter()).map((g) => g.what)).toContain("paralyzed");
    expect(view(storyId).counted).toEqual({ [walter()]: ["Paralyzed"] });
    expect(view(storyId).carded).toBeUndefined();
    // A card beside it is the only card.
    card(walter(), "Poisoned");
    expect(view(storyId).counted[walter()]!.sort()).toEqual(["Paralyzed", "Poisoned"]);
    expect(view(storyId).carded).toEqual({ [walter()]: ["Poisoned"] });
  });

  it("a card of the same name as what a line left is told once, as the card", async () => {
    const storyId = await begun();
    bookDice.d20 = () => 1;
    castSpell(t.world, storyId, { personId: sam(), spell: "Hold Person", targets: [walter()] }, quiet);
    card(walter(), "Paralyzed");
    expect(view(storyId).counted).toEqual({ [walter()]: ["Paralyzed"] });
    expect(view(storyId).carded).toEqual({ [walter()]: ["Paralyzed"] });
    // The fighter's card has it from the line already, and does not say it twice.
    const said = new Set<string>(lastingNow(t.world, storyId).filter((g) => g.personId === walter()).map((g) => g.what));
    expect(cardsOn(view(storyId).carded![walter()]!, said)).toEqual([]);
  });

  it("a card the player may see and their character may not is told, and a sealed one never", async () => {
    const storyId = await begun();
    card(walter(), "Frightened", "hidden");
    card(sarah(), "Charmed", "sealed");
    expect(view(storyId).carded).toEqual({ [walter()]: ["Frightened"] });
    expect(view(storyId).counted).toEqual({ [walter()]: ["Frightened"] });
  });

  it("a card that has ended is told no longer", async () => {
    const storyId = await begun();
    const id = card(sarah(), "Poisoned");
    expect(view(storyId).carded).toEqual({ [sarah()]: ["Poisoned"] });
    endCondition(t.world.rules.open, id, { reason: "Cured.", quote: "", until: "", origin: "player" });
    expect(view(storyId).carded).toBeUndefined();
  });

  it("a card that is none of the book's conditions is not told to the fight", async () => {
    const storyId = await begun();
    const input: ConditionInput = { name: "Hurt", rank: "body", must: "", cant: "Put weight on their left leg", endsWhen: "It has healed", changes: "", cause: "", target: "", how: "", strength: 2, seen: "open" };
    expect(giveCondition(t.world, input, { personId: sarah(), origin: "player", since: "" })).toBeTruthy();
    expect(view(storyId).carded).toBeUndefined();
  });
});
