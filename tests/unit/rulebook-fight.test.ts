// A fight, the Full way. Each rule the code follows is held against the
// sentence of the book it comes from, and a fight played in a story is read
// back from the story's own lines.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { Attack } from "../../src/shared/rulebook-attack.ts";
import {
  applyFight,
  fightBecause,
  fightBlock,
  fightLine,
  fightNumbers,
  fightOf,
  initiativeNumbers,
  nextUp,
  orderFighters,
  pickTarget,
  planInitiative,
  sideGuess,
  throwInitiative,
  type FightEvent,
  type FightState,
  type Fighter,
  type NoTurn,
} from "../../src/shared/rulebook-fight.ts";
import type { Standing } from "../../src/shared/rulebook-full.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { bookPartFight, fightDo, fightEvents, fightLines, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const words = (id: string): string => {
  const view = book.section(id);
  if (!view) throw new Error(`The rule book has no section ${id}.`);
  return JSON.stringify(view.section.blocks).replace(/\u2019/g, "'");
};
const glossary = (name: string): string => words(`rules-glossary/rules-definitions/${name}`);
const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

const fighter = (personId: number, name: string, total: number, more: Partial<Fighter> = {}): Fighter => ({
  personId,
  name,
  side: "against",
  own: false,
  dice: [total],
  mode: "normal",
  bonus: 0,
  penalty: 0,
  total,
  surprised: false,
  because: [],
  ...more,
});

describe("Initiative, by the book", () => {
  const initiative = words("playing-the-game/combat/the-order-of-combat/initiative");

  it("is a Dexterity check with the sheet's Initiative bonus", () => {
    expect(initiative).toContain("they make a Dexterity check that determines their place in the Initiative order");
    const plan = planInitiative(3, [], { surprised: false });
    expect(plan).toEqual({ bonus: 3, penalty: 0, mode: "normal", because: [], lucky: false });
    expect(throwInitiative(plan, falls(12))).toEqual({ dice: [12], used: 12, total: 15, notes: [] });
  });

  it("has Disadvantage for someone surprised", () => {
    expect(initiative).toContain("If a combatant is surprised by combat starting, that combatant has Disadvantage on their Initiative roll");
    expect(glossary("surprise")).toContain("which causes it to have Disadvantage on its Initiative roll");
    const plan = planInitiative(2, [], { surprised: true });
    expect(plan.mode).toBe("disadvantage");
    expect(plan.because).toEqual(["Surprised: Disadvantage."]);
    expect(throwInitiative(plan, falls(17, 4))).toEqual({ dice: [17, 4], used: 4, total: 6, notes: [] });
  });

  it("has Advantage for someone Invisible, and the higher die counts", () => {
    expect(glossary("invisible-condition")).toContain("If you're Invisible when you roll Initiative, you have Advantage on the roll");
    const plan = planInitiative(1, ["Invisible"], { surprised: false });
    expect(plan.mode).toBe("advantage");
    expect(throwInitiative(plan, falls(3, 18))).toEqual({ dice: [3, 18], used: 18, total: 19, notes: [] });
  });

  it("has Disadvantage for someone Incapacitated, and for each condition that says they are", () => {
    expect(glossary("incapacitated-condition")).toContain("If you're Incapacitated when you roll Initiative, you have Disadvantage on the roll");
    for (const name of ["Incapacitated", "Paralyzed", "Petrified", "Stunned", "Unconscious"]) {
      if (name !== "Incapacitated") expect(glossary(`${name.toLowerCase()}-condition`), name).toMatch(/You have the Incapacitated/);
      expect(planInitiative(0, [name], { surprised: false }).mode, name).toBe("disadvantage");
    }
    // Counted once, however many conditions leave them so.
    expect(planInitiative(0, ["Stunned", "Paralyzed"], { surprised: false }).because).toEqual(["Stunned: they are Incapacitated, so Disadvantage on Initiative."]);
  });

  it("is moved by a condition exactly when its own sentences say so", () => {
    for (const card of BOOK_CONDITIONS) {
      const text = glossary(`${card.name.toLowerCase()}-condition`);
      const plan = planInitiative(0, [card.name], { surprised: false });
      const worse = card.name === "Incapacitated" || /You have the Incapacitated/.test(text) || /Disadvantage on (attack rolls and ability checks|ability checks and attack rolls)/.test(text);
      const better = /Invisible when you roll Initiative, you have Advantage/.test(text);
      expect(plan.mode, card.name).toBe(better ? "advantage" : worse ? "disadvantage" : "normal");
      const off = /the roll is reduced by 2 times your Exhaustion level/.test(text) ? 2 : 0;
      expect(plan.penalty, card.name).toBe(off);
    }
    // Exhaustion counts by its level.
    expect(planInitiative(2, ["Exhaustion 3"], { surprised: false })).toMatchObject({ penalty: 6, mode: "normal" });
    expect(throwInitiative(planInitiative(2, ["Exhaustion 3"], { surprised: false }), falls(10)).total).toBe(6);
  });

  it("comes to one die when there is a reason each way", () => {
    expect(words("playing-the-game/d20-tests/advantage-disadvantage/they-dont-stack")).toContain("If circumstances cause a roll to have both Advantage and Disadvantage, the roll has neither of them, and you roll one d20.");
    const plan = planInitiative(0, ["Invisible"], { surprised: true });
    expect(plan.mode).toBe("normal");
    expect(plan.because.at(-1)).toBe("Advantage and Disadvantage cancel: one die.");
  });

  it("ranks everyone from the highest to the lowest", () => {
    expect(initiative).toContain("The GM ranks the combatants, from highest to lowest Initiative. This is the order in which they act during each round.");
    const order = orderFighters([fighter(1, "A", 9), fighter(2, "B", 17), fighter(3, "C", 12)]);
    expect(order.map((f) => f.name)).toEqual(["B", "C", "A"]);
  });

  it("settles a tie the same way every time: the higher bonus, then your own character, then the order they were named in", () => {
    // The book leaves a tie to people: the app is the one who decides here.
    expect(initiative).toContain("If a tie occurs, the GM decides the order among tied monsters, and the players decide the order among tied characters");
    expect(orderFighters([fighter(1, "A", 12, { bonus: 1 }), fighter(2, "B", 12, { bonus: 3 })]).map((f) => f.name)).toEqual(["B", "A"]);
    expect(orderFighters([fighter(1, "A", 12), fighter(2, "B", 12, { own: true })]).map((f) => f.name)).toEqual(["B", "A"]);
    expect(orderFighters([fighter(1, "A", 12), fighter(2, "B", 12), fighter(3, "C", 12)]).map((f) => f.name)).toEqual(["A", "B", "C"]);
  });

  it("says one roll with its numbers", () => {
    expect(initiativeNumbers(fighter(1, "Sarah", 15, { dice: [12], bonus: 3 }))).toBe("Sarah: d20 12 + 3 = 15");
    expect(initiativeNumbers(fighter(1, "Sam", 3, { dice: [17, 4], mode: "disadvantage", bonus: -1 }))).toBe("Sam: d20 4 (the lower of 17 and 4) - 1 = 3");
    expect(initiativeNumbers(fighter(1, "Sam", 14, { dice: [3, 18], mode: "advantage", bonus: 2, penalty: 6 }))).toBe("Sam: d20 18 (the higher of 3 and 18) - 4 = 14");
  });
});

describe("rounds and turns, by the book", () => {
  const a = fighter(1, "A", 18, { side: "with", own: true });
  const b = fighter(2, "B", 14);
  const c = fighter(3, "C", 9);
  const everyone = (): "" => "";

  it("gives everyone one turn in a round, in the order, and then begins the next round", () => {
    expect(words("playing-the-game/combat/the-order-of-combat")).toContain("A round represents about 6 seconds in the game world. During a round, each participant in a battle takes a turn.");
    expect(words("playing-the-game/combat/the-order-of-combat/combat-step-by-step")).toContain("When everyone involved in the combat has had a turn, the round ends.");
    expect(words("playing-the-game/combat/the-order-of-combat/initiative")).toContain("The Initiative order remains the same from round to round.");
    const order = [a, b, c];
    expect(nextUp(order, -1, 1, everyone)).toEqual({ turn: 1, who: "A", round: 1, fresh: false, skipped: [] });
    expect(nextUp(order, 0, 1, everyone)).toEqual({ turn: 2, who: "B", round: 1, fresh: false, skipped: [] });
    expect(nextUp(order, 1, 1, everyone)).toEqual({ turn: 3, who: "C", round: 1, fresh: false, skipped: [] });
    expect(nextUp(order, 2, 1, everyone)).toEqual({ turn: 1, who: "A", round: 2, fresh: true, skipped: [] });
  });

  it("passes over the dead, the unconscious and those who have gone, and names them", () => {
    const why: Record<number, NoTurn | ""> = { 1: "", 2: "dead", 3: "down" };
    expect(nextUp([a, b, c], 0, 4, (id) => why[id] ?? "")).toEqual({
      turn: 1,
      who: "A",
      round: 5,
      fresh: true,
      skipped: [
        { personId: 2, who: "B", why: "dead" },
        { personId: 3, who: "C", why: "down" },
      ],
    });
    // As a fight begins, the first who can act has the first turn.
    expect(nextUp([a, b, c], -1, 1, (id) => (id === 1 ? "gone" : ""))).toEqual({ turn: 2, who: "B", round: 1, fresh: false, skipped: [{ personId: 1, who: "A", why: "gone" }] });
    // Nobody at all: there is no next turn.
    expect(nextUp([a, b, c], 1, 2, () => "dead")).toBeUndefined();
    expect(nextUp([], -1, 1, everyone)).toBeUndefined();
  });

  it("comes twice in the first round to a Thief quick enough, the second at 10 less", () => {
    const at = (personId: number, total: number, twice = false): Fighter => ({ ...a, personId, name: String(personId), total, ...(twice ? { twice: true as const } : {}) });
    const order = [at(1, 20, true), at(2, 15), at(3, 10), at(4, 4)];
    const turns: string[] = [];
    let now = { turn: 1, round: 1, again: undefined as true | undefined };
    for (let i = 0; i < 9; i++) {
      turns.push(`${now.round}:${now.turn}`);
      const next = nextUp(order, order.findIndex((f) => f.personId === now.turn), now.round, everyone, now.again)!;
      now = { turn: next.turn, round: next.round, again: next.again };
    }
    expect(turns).toEqual(["1:1", "1:2", "1:3", "1:1", "1:4", "2:1", "2:2", "2:3", "2:4"]);
  });

  it("is read back from what happened, in order", () => {
    const start: FightEvent = { type: "start", fighters: [a, b], turn: 1, skipped: [] };
    const toB: FightEvent = { type: "turn", turn: 2, who: "B", round: 1, fresh: false, skipped: [], note: "" };
    const toA: FightEvent = { type: "turn", turn: 1, who: "A", round: 2, fresh: true, skipped: [], note: "" };
    expect(fightOf([])).toBeNull();
    expect(fightOf([start])).toEqual({ round: 1, turn: 1, fighters: [a, b] });
    expect(fightOf([start, toB, toA])).toEqual({ round: 2, turn: 1, fighters: [a, b] });
    // Someone who joins takes the place their roll gives them.
    const joined = fightOf([start, toB, { type: "join", fighter: fighter(4, "D", 16) }]);
    expect(joined?.fighters.map((f) => f.name)).toEqual(["A", "D", "B"]);
    expect(joined?.turn).toBe(2);
    // Someone who leaves is out of the order.
    const left = fightOf([start, { type: "join", fighter: c }, { type: "leave", personId: 2, who: "B", turn: 1, round: 1, fresh: false, next: "", skipped: [], over: false }]);
    expect(left).toEqual({ round: 1, turn: 1, fighters: [a, c] });
    // The end, and a leaving that left nobody to fight, both end it; what comes after an end counts for nothing.
    expect(fightOf([start, toB, { type: "end" }])).toBeNull();
    expect(fightOf([start, { type: "leave", personId: 2, who: "B", turn: 1, round: 1, fresh: false, next: "", skipped: [], over: true }])).toBeNull();
    expect(fightOf([start, { type: "end" }, toB])).toBeNull();
    expect(applyFight(null, { type: "join", fighter: c })).toBeNull();
    // A second fight starts from nothing.
    expect(fightOf([start, toB, toA, { type: "end" }, { type: "start", fighters: [b, c], turn: 2, skipped: [] }])).toEqual({ round: 1, turn: 2, fighters: [b, c] });
  });

  it("has someone the app plays go for whoever struck them last, or else the first of the other side still standing", () => {
    const d = fighter(4, "D", 5, { side: "with" });
    const state: FightState = { round: 1, turn: 2, fighters: [a, b, c, d] };
    const all = (): boolean => true;
    expect(pickTarget(state, 2, all, null)?.name).toBe("A");
    expect(pickTarget(state, 2, all, 4)?.name).toBe("D");
    // Never their own side, even if one of them struck them.
    expect(pickTarget(state, 2, all, 3)?.name).toBe("A");
    // The one who struck them is down: the first of the others who stands.
    expect(pickTarget(state, 2, (id) => id !== 4 && id !== 1, 4)).toBeUndefined();
    expect(pickTarget(state, 2, (id) => id !== 1, 1)?.name).toBe("D");
    expect(pickTarget(state, 1, all, null)?.name).toBe("B");
    expect(pickTarget(state, 99, all, null)).toBeUndefined();
  });
});

describe("a fight in words", () => {
  const a = fighter(1, "Sam Calloway", 13, { dice: [12], bonus: 1, side: "with", own: true });
  const b = fighter(2, "Sarah", 15, { dice: [17, 12], mode: "disadvantage", bonus: 3, surprised: true, because: ["Surprised: Disadvantage."] });

  it("names the order and whose turn it is, and keeps every Initiative number out of the line", () => {
    const start: FightEvent = { type: "start", fighters: [b, a], turn: 2, skipped: [] };
    expect(fightLine(start)).toBe("A fight begins. They act in this order: Sarah, then Sam Calloway. Round 1. It is Sarah's turn.");
    expect(fightNumbers(start)).toBe("Initiative. Sarah: d20 12 (the lower of 17 and 12) + 3 = 15; Sam Calloway: d20 12 + 1 = 13.");
    expect(fightBecause(start)).toEqual(["Sarah: Surprised: Disadvantage."]);
    expect(fightLine({ type: "start", fighters: [b, a], turn: 1, skipped: [{ personId: 2, who: "Sarah", why: "down" }] })).toBe(
      "A fight begins. They act in this order: Sarah, then Sam Calloway. Sarah is down and takes no turn. Round 1. It is Sam Calloway's turn.",
    );
  });

  it("says each passing of the turn", () => {
    expect(fightLine({ type: "turn", turn: 1, who: "Sam Calloway", round: 1, fresh: false, skipped: [], note: "" })).toBe("It is Sam Calloway's turn.");
    expect(fightLine({ type: "turn", turn: 2, who: "Sarah", round: 2, fresh: true, skipped: [], note: "" })).toBe("Round 2 begins. It is Sarah's turn.");
    expect(
      fightLine({ type: "turn", turn: 1, who: "Sam Calloway", round: 3, fresh: true, skipped: [{ personId: 2, who: "Sarah", why: "dead" }, { personId: 3, who: "Walter Brask", why: "gone" }], note: "Dawn Reyes cannot act this turn." }),
    ).toBe("Dawn Reyes cannot act this turn. Sarah is dead and takes no turn. Walter Brask is no longer here and takes no turn. Round 3 begins. It is Sam Calloway's turn.");
    expect(fightNumbers({ type: "turn", turn: 1, who: "Sam Calloway", round: 1, fresh: false, skipped: [], note: "" })).toBe("");
  });

  it("says a joining, a leaving and the end", () => {
    expect(fightLine({ type: "join", fighter: b })).toBe("Sarah joins the fight.");
    expect(fightNumbers({ type: "join", fighter: b })).toBe("Initiative. Sarah: d20 12 (the lower of 17 and 12) + 3 = 15.");
    expect(fightBecause({ type: "join", fighter: b })).toEqual(["Sarah: Surprised: Disadvantage."]);
    expect(fightLine({ type: "leave", personId: 2, who: "Sarah", turn: 1, round: 1, fresh: false, next: "", skipped: [], over: false })).toBe("Sarah is out of the fight.");
    expect(fightLine({ type: "leave", personId: 2, who: "Sarah", turn: 1, round: 2, fresh: true, next: "Sam Calloway", skipped: [], over: false })).toBe(
      "Sarah is out of the fight. Round 2 begins. It is Sam Calloway's turn.",
    );
    expect(fightLine({ type: "leave", personId: 2, who: "Sarah", turn: 1, round: 1, fresh: false, next: "", skipped: [], over: true })).toBe("Sarah is out of the fight. The fight is over.");
    expect(fightLine({ type: "end" })).toBe("The fight is over.");
    expect(fightBecause({ type: "end" })).toEqual([]);
  });

  it("tells the narrator the round, the order and whose turn it is, and no roll", () => {
    expect(fightBlock({ round: 2, turn: 1, fighters: [b, a] })).toBe(
      "<fight>\nA fight is on, round 2. They act in this order, one turn each in a round: Sarah, then Sam Calloway. It is Sam Calloway's turn now. Sam Calloway fights alone against Sarah.\n</fight>",
    );
  });
});

describe("a fight in a story", () => {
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
  const walter = (): number => personId(t.world, "Walter Brask");
  const vitals = (hpMax: number, ac: number, initiative: number, more: Record<string, unknown> = {}) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const sword: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  const knife: Attack = { name: "Knife", reach: "either", span: "reach 5 ft. or range 20/60 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "" };
  /** Sam (+1 to Initiative) and Walter (no sheet) stand against Sarah (+3). */
  const ready = async (more: Record<string, unknown> = {}): Promise<number> => {
    // Enemies go by the plain rules for a turn here, which are what these tests are about (docs/rulebook.md R210).
    setSetting(t.world, { mode: "full", foesPlain: true });
    setSheet(t.world, sam(), { vitals: vitals(24, 15, 1), attacks: [sword] });
    setSheet(t.world, sarah(), { vitals: vitals(11, 13, 3, more), attacks: [knife] });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const act = (storyId: number, body: Record<string, unknown>): void => fightDo(t.world, storyId, body, { writing: false });
  const two = () => [
    { personId: sam(), side: "with", surprised: false },
    { personId: sarah(), side: "against", surprised: false },
  ];
  const three = () => [...two(), { personId: walter(), side: "with", surprised: false }];
  const begin = (storyId: number, fighters = two()): void => act(storyId, { do: "start", fighters });
  const hurt = (storyId: number, who: number, amount: number): void => {
    changeHitPoints(t.world, storyId, { personId: who, action: "damage", amount }, { writing: false });
  };
  const hpOf = (storyId: number, who: number): Standing => standingIn(t.world, storyId, who).standing;
  const give = (who: number, name: string) => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };
  const lines = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice");
  const last = (storyId: number): string => lines(storyId).at(-1)!.text;
  const now = (storyId: number) => {
    const state = fightNow(t.world, storyId);
    return state ? { round: state.round, turn: t.world.getPerson(state.turn)!.name, order: state.fighters.map((f) => f.name) } : null;
  };
  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  }

  it("is fought only in a world played the Full way", async () => {
    const storyId = await startStory(t);
    expect(() => begin(storyId)).toThrow(/the Full way/);
    setSetting(t.world, { mode: "light" });
    expect(() => begin(storyId)).toThrow(/the Full way/);
    expect(fightNow(t.world, storyId)).toBeNull();
    expect(fightLines(t.world, storyId)).toBe("");
    expect(bookPartFight(t.world)).not.toContain("A fight");
    setSetting(t.world, { mode: "full" });
    expect(bookPartFight(t.world)).toContain("A fight\nWhen a fight is on");
  });

  it("begins with everyone's Initiative rolled by the app from their sheet, highest first", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(10, 9, 14);
    begin(storyId, three());
    // Sam 10 + 1, Sarah 9 + 3, Walter 14 + 0 with no sheet.
    const state = fightNow(t.world, storyId)!;
    expect(state.fighters.map((f) => [f.name, f.total, f.bonus, f.side, f.own])).toEqual([
      ["Walter Brask", 14, 0, "with", false],
      ["Sarah", 12, 3, "against", false],
      ["Sam Calloway", 11, 1, "with", true],
    ]);
    expect(now(storyId)).toEqual({ round: 1, turn: "Walter Brask", order: ["Walter Brask", "Sarah", "Sam Calloway"] });
    expect(last(storyId)).toBe("A fight begins. They act in this order: Walter Brask, then Sarah, then Sam Calloway. Round 1. It is Walter Brask's turn.");
    const roll = lines(storyId).at(-1)!.dice!;
    expect(roll.fight?.type).toBe("start");
    expect(roll).not.toHaveProperty("book");
    expect(t.play.getState(t.world, storyId).rulebook?.fight).toEqual(state);
  });

  it("counts surprise and conditions in the roll", async () => {
    const storyId = await ready();
    give(sarah(), "Poisoned");
    bookDice.d20 = falls(15, 6, 18, 3);
    begin(storyId, [
      { personId: sam(), side: "with", surprised: true },
      { personId: sarah(), side: "against", surprised: false },
    ]);
    const state = fightNow(t.world, storyId)!;
    // Sam: the lower of 15 and 6, plus 1. Sarah: the lower of 18 and 3, plus 3.
    expect(state.fighters.map((f) => [f.name, f.dice, f.mode, f.total])).toEqual([
      ["Sam Calloway", [15, 6], "disadvantage", 7],
      ["Sarah", [18, 3], "disadvantage", 6],
    ]);
    expect(state.fighters[0]!.because).toEqual(["Surprised: Disadvantage."]);
    expect(state.fighters[1]!.because).toEqual(["Poisoned: Disadvantage on ability checks."]);
  });

  it("passes the turn down the order and begins the next round after the last", async () => {
    const storyId = await ready();
    begin(storyId);
    // Both rolled 10: Sarah 13, Sam 11.
    expect(now(storyId)).toEqual({ round: 1, turn: "Sarah", order: ["Sarah", "Sam Calloway"] });
    act(storyId, { do: "next" });
    expect(last(storyId)).toBe("It is Sam Calloway's turn.");
    expect(now(storyId)).toMatchObject({ round: 1, turn: "Sam Calloway" });
    act(storyId, { do: "next" });
    expect(last(storyId)).toBe("Round 2 begins. It is Sarah's turn.");
    expect(now(storyId)).toMatchObject({ round: 2, turn: "Sarah" });
  });

  it("passes over the dead and says so", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(10, 9, 3);
    begin(storyId, three());
    // Sam 11, Sarah 12, Walter 3: Sarah, Sam, Walter.
    act(storyId, { do: "next" });
    expect(now(storyId)).toMatchObject({ turn: "Sam Calloway" });
    hurt(storyId, sarah(), 11);
    expect(hpOf(storyId, sarah()).state).toBe("dead");
    act(storyId, { do: "next" });
    expect(last(storyId)).toBe("It is Walter Brask's turn.");
    act(storyId, { do: "next" });
    expect(last(storyId)).toBe("Sarah is dead and takes no turn. Round 2 begins. It is Sam Calloway's turn.");
    expect(now(storyId)).toMatchObject({ round: 2, turn: "Sam Calloway" });
  });

  it("rolls a Death Saving Throw as the turn of someone dying begins, in the same line", async () => {
    expect(words("playing-the-game/damage-and-healing/dropping-to-0-hit-points/death-saving-throws")).toContain("Whenever you start your turn with 0 Hit Points, you must make a Death Saving Throw");
    const storyId = await ready({ deathSaves: true });
    begin(storyId);
    act(storyId, { do: "next" });
    hurt(storyId, sarah(), 11);
    expect(hpOf(storyId, sarah()).state).toBe("dying");
    bookDice.d20 = falls(7);
    act(storyId, { do: "next" });
    expect(last(storyId)).toBe("Round 2 begins. It is Sarah's turn. Death Saving Throw for Sarah: d20 rolled 7. Failed. Sarah is still unconscious and dying.");
    const roll = lines(storyId).at(-1)!.dice!;
    expect(roll).toMatchObject({ sides: 20, rolled: 7, total: 7 });
    expect(roll.fight).toMatchObject({ type: "turn", turn: sarah(), round: 2, fresh: true });
    expect(roll.book).toMatchObject({ type: "death-save", personId: sarah(), rolled: 7 });
    expect(hpOf(storyId, sarah())).toMatchObject({ state: "dying", failures: 1, successes: 0 });
    // Undo takes the turn and the throw back together.
    t.play.undo(t.world, storyId);
    expect(hpOf(storyId, sarah())).toMatchObject({ state: "dying", failures: 0 });
    expect(now(storyId)).toMatchObject({ round: 1, turn: "Sam Calloway" });
  });

  it("passes over your own character while they lie at death's door", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(10, 9, 3);
    begin(storyId, three());
    // A blow the book says kills: the world leaves them at death's door, with no Death Saving Throw to make.
    hurt(storyId, sam(), 48);
    expect(hpOf(storyId, sam()).state).toBe("stable");
    act(storyId, { do: "next" });
    expect(last(storyId)).toBe("Sam Calloway is down and takes no turn. It is Walter Brask's turn.");
  });

  it("has the app play someone else's turn: their first attack, at whoever struck them last, and then the turn passes", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(10, 9, 3);
    begin(storyId, three());
    // Sarah first. Nobody has struck her: she goes for the first of the other side in the order, Sam.
    bookDice.d20 = falls(12);
    act(storyId, { do: "play" });
    const made = lines(storyId).slice(-2);
    expect(made[0]!.text).toBe("Attack roll for Sarah against Sam Calloway, with Knife: d20 rolled 12, plus 4, total 16 against Armor Class 15. It hits. Sam Calloway takes Piercing damage: a hard hurt. Sam Calloway is now hurt.");
    expect(made[0]!.dice!.attack).toMatchObject({ who: "Sarah", target: "Sam Calloway", name: "Knife", how: "melee", damage: [{ kind: "Piercing", dice: [4], sides: 4, plus: 2, total: 6 }] });
    expect(made[1]!.text).toBe("It is Sam Calloway's turn.");
    expect(hpOf(storyId, sam())).toMatchObject({ hp: 18 });

    // Walter strikes her with his bare hands; on her next turn she turns on him.
    act(storyId, { do: "next" });
    expect(now(storyId)).toMatchObject({ turn: "Walter Brask" });
    attackWith(t.world, storyId, { personId: walter(), targetId: sarah(), attack: "Unarmed Strike" }, { writing: false });
    act(storyId, { do: "next" });
    expect(now(storyId)).toMatchObject({ round: 2, turn: "Sarah" });
    act(storyId, { do: "play" });
    expect(lines(storyId).at(-2)!.dice!.attack).toMatchObject({ who: "Sarah", target: "Walter Brask" });
    expect(now(storyId)).toMatchObject({ round: 2, turn: "Sam Calloway" });
  });

  it("puts someone on the other side, tells the narrator who stands with whom, and takes it back with Undo", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(10, 9, 3);
    begin(storyId, three());
    const side = (): string => fightNow(t.world, storyId)!.fighters.find((f) => f.personId === sarah())!.side;
    expect(side()).toBe("against");
    act(storyId, { do: "side", personId: sarah(), side: "with" });
    expect(last(storyId)).toBe("Sarah fights beside the player's character from here on.");
    expect(side()).toBe("with");
    expect(now(storyId)).toMatchObject({ round: 1, turn: "Sarah" });
    expect(() => act(storyId, { do: "side", personId: sam(), side: "against" })).toThrow(/always on your side/);
    // The next fight anywhere in the world starts from the side they were last on.
    expect(t.play.getState(t.world, storyId).rulebook?.sides?.[sarah()]).toBe("with");
    t.play.undo(t.world, storyId);
    expect(side()).toBe("against");
    expect(t.play.getState(t.world, storyId).rulebook?.sides?.[sarah()]).toBe("against");
  });

  it("guesses a side from the last fight, then a Challenge Rating, then a class", () => {
    expect(sideGuess(undefined, undefined)).toBeUndefined();
    expect(sideGuess({ character: { cls: "class:wizard" } }, undefined)).toBe("with");
    expect(sideGuess({ character: {}, challenge: { rating: "1" } }, undefined)).toBe("against");
    expect(sideGuess({ character: {} }, "against")).toBe("against");
  });

  it("has someone who casts play a spell and not a punch, a slot only where it is worth one, and a healing spell for a dying friend", async () => {
    const storyId = await ready();
    const magic = (ability: "int" | "wis", spells: string[], slots: number[]) => ({ ...sheetOf(t.world, sarah()), attacks: [], casting: { ability, level: 1, slots, spells: spells.map((name) => ({ name })) } });
    const cast = (): string[] => lines(storyId).filter((m) => m.dice?.cast).map((m) => m.text);
    setSheet(t.world, sarah(), magic("int", ["Fire Bolt"], []));
    begin(storyId);
    act(storyId, { do: "play" });
    expect(cast()).toHaveLength(1);
    expect(cast()[0]).toContain("Fire Bolt");
    expect(lines(storyId).filter((m) => m.dice?.attack && !m.dice.cast)).toEqual([]);
    expect(now(storyId)).toMatchObject({ turn: "Sam Calloway" });

    // Sam is far from falling: the spell that costs a slot is stronger, and is spent.
    act(storyId, { do: "next" });
    setSheet(t.world, sarah(), magic("int", ["Fire Bolt", "Burning Hands"], [2]));
    act(storyId, { do: "play" });
    expect(cast().at(-1)).toContain("Burning Hands");
    // Nearly down: what costs nothing is enough.
    hurt(storyId, sam(), standingIn(t.world, storyId, sam()).standing.hp - 1);
    act(storyId, { do: "next" });
    act(storyId, { do: "play" });
    expect(cast().at(-1)).toContain("Fire Bolt");

    act(storyId, { do: "end" });
    changeHitPoints(t.world, storyId, { personId: sam(), action: "heal", amount: 30 }, { writing: false });
    setSheet(t.world, sarah(), magic("wis", ["Sacred Flame", "Cure Wounds"], [2]));
    setSheet(t.world, walter(), { vitals: vitals(10, 10, 0, { deathSaves: true }) });
    bookDice.d20 = falls(10, 9, 3);
    begin(storyId, [
      { personId: sam(), side: "with", surprised: false },
      { personId: sarah(), side: "against", surprised: false },
      { personId: walter(), side: "against", surprised: false },
    ]);
    while (now(storyId)!.turn !== "Sarah") act(storyId, { do: "next" });
    hurt(storyId, walter(), 10);
    expect(hpOf(storyId, walter()).state).toBe("dying");
    act(storyId, { do: "play" });
    expect(cast().at(-1)).toContain("Cure Wounds");
    expect(hpOf(storyId, walter()).state).toBe("up");
  });

  it("makes every attack a class has in a turn", async () => {
    const storyId = await ready();
    setSheet(t.world, sarah(), { ...sheetOf(t.world, sarah()), character: { cls: "class:fighter", level: 5, background: null, species: null, choices: null } });
    begin(storyId);
    act(storyId, { do: "play" });
    expect(lines(storyId).filter((m) => m.dice?.attack)).toHaveLength(2);
    expect(now(storyId)).toMatchObject({ turn: "Sam Calloway" });
  });

  it("never plays your own character, and says why a turn it plays comes to nothing", async () => {
    const storyId = await ready();
    begin(storyId);
    // Sarah is Stunned: she cannot attack, and the turn passes with a word on it.
    give(sarah(), "Stunned");
    act(storyId, { do: "play" });
    expect(last(storyId)).toBe("Sarah cannot attack this turn. It is Sam Calloway's turn.");
    expect(lines(storyId).filter((m) => m.dice?.attack)).toEqual([]);
    expect(() => act(storyId, { do: "play" })).toThrow(/does not play your own character/);
  });

  it("has someone the app plays do nothing when nobody on the other side stands", async () => {
    const storyId = await ready();
    begin(storyId);
    hurt(storyId, sam(), 48);
    act(storyId, { do: "play" });
    expect(last(storyId)).toBe("Sarah has nobody left standing to attack. Sam Calloway is down and takes no turn. Round 2 begins. It is Sarah's turn.");
    expect(lines(storyId).filter((m) => m.dice?.attack)).toEqual([]);
  });

  it("lets someone join with a roll of their own, and takes someone out of it", async () => {
    const storyId = await ready();
    begin(storyId);
    bookDice.d20 = falls(20);
    act(storyId, { do: "join", fighter: { personId: walter(), side: "with", surprised: false } });
    expect(last(storyId)).toBe("Walter Brask joins the fight.");
    // 20 with no bonus puts him first; the turn stays where it was.
    expect(now(storyId)).toEqual({ round: 1, turn: "Sarah", order: ["Walter Brask", "Sarah", "Sam Calloway"] });
    expect(() => act(storyId, { do: "join", fighter: { personId: walter(), side: "with", surprised: false } })).toThrow(/in the fight already/);

    // Someone whose turn it is not leaves: the turn stays.
    act(storyId, { do: "leave", personId: sam() });
    expect(last(storyId)).toBe("Sam Calloway is out of the fight.");
    expect(now(storyId)).toEqual({ round: 1, turn: "Sarah", order: ["Walter Brask", "Sarah"] });
    t.play.undo(t.world, storyId);
    expect(now(storyId)?.order).toEqual(["Walter Brask", "Sarah", "Sam Calloway"]);

    // The one whose turn it is leaves: it passes on as it would have.
    act(storyId, { do: "leave", personId: sarah() });
    expect(last(storyId)).toBe("Sarah is out of the fight. It is Sam Calloway's turn.");
    expect(now(storyId)).toEqual({ round: 1, turn: "Sam Calloway", order: ["Walter Brask", "Sam Calloway"] });

    // One of the last two leaves: there is nobody left to fight.
    act(storyId, { do: "leave", personId: walter() });
    expect(last(storyId)).toBe("Walter Brask is out of the fight. The fight is over.");
    expect(now(storyId)).toBeNull();
    expect(() => act(storyId, { do: "leave", personId: sam() })).toThrow(/No fight is on/);
  });

  it("ends when it is ended, and when a new scene begins", async () => {
    const storyId = await ready();
    begin(storyId);
    act(storyId, { do: "end" });
    expect(last(storyId)).toBe("The fight is over.");
    expect(now(storyId)).toBeNull();
    expect(() => act(storyId, { do: "next" })).toThrow(/No fight is on/);
    // Undo brings it back as it stood.
    t.play.undo(t.world, storyId);
    expect(now(storyId)).toMatchObject({ round: 1, turn: "Sarah" });

    t.play.endScene(t.world, storyId, { scene: { place: "The yard behind the house", storyTime: "2026-03-03T20:10", weather: "Rain" }, castIds: [sarah()] });
    await t.play.settled(t.world, storyId);
    expect(now(storyId)).toBeNull();
    expect(fightEvents(t.world, storyId).at(-1)).toEqual({ type: "end" });
    // Another can begin in the new scene.
    begin(storyId);
    expect(now(storyId)).toMatchObject({ round: 1 });
  });

  it("refuses what makes no sense, in words", async () => {
    const storyId = await ready();
    expect(() => act(storyId, { do: "next" })).toThrow(/No fight is on in this story/);
    expect(() => begin(storyId, [two()[0]!])).toThrow(/at least two people/);
    expect(() => begin(storyId, [two()[0]!, two()[0]!])).toThrow(/named for the fight twice/);
    expect(() => begin(storyId, [two()[0]!, { personId: personId(t.world, "Dawn Reyes"), side: "against", surprised: false }])).toThrow(/Dawn Reyes is not in the scene/);
    expect(() => begin(storyId, [two()[0]!, { personId: sarah(), side: "sideways", surprised: false }])).toThrow(/which side Sarah is on/);
    expect(() => begin(storyId, [two()[0]!, { personId: 99999, side: "with", surprised: false }])).toThrow(/isn't in this world/);
    expect(() => fightDo(t.world, storyId, { do: "start", fighters: two() }, { writing: true })).toThrow(/still writing/);
    begin(storyId);
    expect(() => begin(storyId)).toThrow(/already on/);
    expect(() => act(storyId, { do: "dance" })).toThrow(/Say what happens in the fight/);
    expect(() => act(storyId, { do: "leave", personId: walter() })).toThrow(/not in the fight/);
    // Everyone left in it is dead or down: there is no next turn to pass to.
    hurt(storyId, sarah(), 11);
    hurt(storyId, sam(), 48);
    expect(() => act(storyId, { do: "next" })).toThrow(/Nobody left in the fight can take a turn/);
  });

  it("tells the narrator the round, the order and whose turn it is, and no Initiative or Hit Point number", async () => {
    const storyId = await ready();
    begin(storyId);
    act(storyId, { do: "play" });
    await say(storyId, "I keep the table between us.");
    const reply = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const sent = t.play.promptView(t.world, storyId, reply.id, reply.variant!.id);
    const parts = sent.messages.flatMap((m) => m.parts);
    expect(parts.find((p) => p.label === "The fight")!.text).toBe(
      "<fight>\nA fight is on, round 1. They act in this order, one turn each in a round: Sarah, then Sam Calloway. It is Sam Calloway's turn now. Sam Calloway fights alone against Sarah.\n</fight>",
    );
    const dice = parts.filter((p) => p.label === "Dice").map((p) => p.text);
    expect(dice[0]).toBe("<dice>A fight begins. They act in this order: Sarah, then Sam Calloway. Round 1. It is Sarah's turn.</dice>");
    expect(dice.at(-1)).toBe("<dice>It is Sam Calloway's turn.</dice>");
    const everything = [...sent.system, ...parts].map((p) => p.text).join("\n");
    expect(everything).toContain("A fight\nWhen a fight is on, a block named <fight> before your reply gives the round");
    expect(everything).not.toMatch(/\d+ of \d+|\d+ Hit Points|Hit Points \d+|Initiative/);

    // Once it is over, the block is gone.
    act(storyId, { do: "end" });
    await say(storyId, "I let out a breath.");
    const after = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const later = t.play.promptView(t.world, storyId, after.id, after.variant!.id).messages.flatMap((m) => m.parts);
    expect(later.find((p) => p.label === "The fight")).toBeUndefined();
  });

  it("answers at its address", async () => {
    const storyId = await ready();
    const path = `/api/worlds/${t.world.id}/stories/${storyId}/book/fight`;
    const started = await call<PlayState>("POST", path, { do: "start", fighters: two() });
    expect(started.status).toBe(200);
    expect(started.json.rulebook?.fight).toMatchObject({ round: 1, turn: sarah() });
    const next = await call<PlayState>("POST", path, { do: "next" });
    expect(next.json.rulebook?.fight).toMatchObject({ round: 1, turn: sam() });
    const twice = await call<{ error: string }>("POST", path, { do: "start", fighters: two() });
    expect(twice.status).toBe(409);
    expect(twice.json.error).toMatch(/already on/);
    const ended = await call<PlayState>("POST", path, { do: "end" });
    expect(ended.json.rulebook?.fight).toBeNull();
  });
});
