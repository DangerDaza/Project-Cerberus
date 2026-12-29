// Harm told in the story outside a fight is really dealt, with the rule
// book's own dice (docs/rulebook.md R174).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { firstCall, harmTagsOf, readCalls, withoutSpellTags } from "../../src/shared/rulebook-spell-call.ts";
import { harmDice } from "../../src/shared/rulebook-harm.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const TAG = '<harm at="Bob, Sarah" by="a falling beam" how="deadly" kind="Bludgeoning" save="Dexterity" />';

describe("a call for harm", () => {
  it("is read from the line, whatever words an AI chooses", () => {
    expect(readCalls(TAG)).toEqual([{ harm: true, at: ["Bob", "Sarah"], by: "a falling beam", size: "deadly", kind: "Bludgeoning", save: "dex" }]);
    expect(readCalls('<harm by="the drop" feet="about 30 feet" water="yes"></harm>')[0]).toMatchObject({ at: [], feet: 30, water: true });
    expect(readCalls('<harm by="a candle" how="a light singe" kind="hot" />')[0]).toMatchObject({ size: "slight", kind: "" });
    expect(readCalls('<harm by="a candle" how="" />')[0]).toMatchObject({ size: "serious" });
    expect(readCalls('<harm at="Bob" />')).toEqual([]);
  });

  it("is the same from a tool, is taken out of the words, and ends the reply", () => {
    expect(harmTagsOf({ harms: [{ at: ["Bob", "Sarah"], by: "a falling beam", how: "deadly", kind: "Bludgeoning", save: "Dexterity" }] })).toBe(TAG);
    for (const odd of [{}, { harms: 4 }, { harms: [null, { at: {}, feet: {} }] }]) expect(() => readCalls(harmTagsOf(odd as never))).not.toThrow();
    for (const end of [TAG, "<ha", '<harm at="Bo']) expect(withoutSpellTags(`It gives. ${end}`)).toBe("It gives.");
    expect(firstCall(`It gives. ${TAG} And Bob dies.`)).toMatchObject({ past: true });
    expect(firstCall(`${TAG}\n<spell name="Shield" />`)?.calls).toHaveLength(2);
  });

  it("is dealt with the dice of the book's own traps, by level", () => {
    expect(harmDice("deadly", 1)).toEqual({ count: 2, sides: 10, dc: 13 });
    expect(harmDice("deadly", 20)).toEqual({ count: 18, sides: 10, dc: 19 });
    expect(harmDice("serious", 5)).toEqual({ count: 2, sides: 10, dc: 13 });
    expect(harmDice("slight", 20)).toMatchObject({ count: 1, sides: 4 });
  });
});

describe("harm told in the story", () => {
  let t: TestApp;
  let storyId: number;
  const { d20, die } = bookDice;
  const id = (name: string): number => personId(t.world, name);
  const sam = (): number => id("Sam Calloway");
  const sarah = (): number => id("Sarah");
  const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const shown = () => t.play.getState(t.world, storyId).messages.filter((m) => m.kind !== "scene");
  const kinds = (): string[] => shown().map((m) => (m.kind === "dice" ? "dice" : m.role));
  const last = (): string => shown().filter((m) => m.kind === "dice").at(-1)!.text;
  const hp = (who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const say = async (text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };

  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), { scores, proficiency: 2, vitals: vitals(40) } as never);
    setSheet(t.world, sarah(), { scores, proficiency: 2, vitals: vitals(40) } as never);
    storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    await say("We look about.");
    bookDice.d20 = () => 2;
    bookDice.die = () => 4;
  });
  afterEach(() => {
    Object.assign(bookDice, { d20, die });
    t.cleanup();
  });

  it("is a fall, by its feet, and the narrator goes on from it", async () => {
    await say("I slip. This does harm: by=the drop feet=30.");
    expect(kinds().slice(-4)).toEqual(["player", "narrator", "dice", "narrator"]);
    expect(hp(sam())).toBe(28);
    expect(last()).toContain("A fall of 30 feet.");
    expect(shown().map((m) => m.text).join("\n")).not.toContain("<harm");
    expect(standinHeard.findLast((h) => h.last.includes("Who can cast") || h.last.includes("settle what was cast"))!.last).toContain("what harm was done");
    await say("I hop. This does harm: by=the kerb feet=5.");
    expect(hp(sam())).toBe(28);
    expect(last()).toContain("too little to harm");
  });

  it("is halved by a clean dive into water", async () => {
    bookDice.d20 = () => 20;
    await say("I jump. This does harm: by=the cliff feet=50 water=yes.");
    expect(hp(sam())).toBe(30);
  });

  it("reaches several, each with a saving throw, from the same dice, by tool as by line", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-tools" });
    const falls = [2, 20];
    bookDice.d20 = () => falls.shift() ?? 10;
    await say("Look out. This does harm: at=Sam Calloway, Sarah by=a falling beam how=deadly kind=Bludgeoning save=Dexterity.");
    expect(kinds().slice(-5)).toEqual(["player", "narrator", "dice", "dice", "narrator"]);
    expect([hp(sam()), hp(sarah())]).toEqual([32, 36]);
  });

  it("asks a Rogue's Evasion, and what somebody resists", async () => {
    setSheet(t.world, sam(), { scores, proficiency: 2, vitals: vitals(40), features: ["evasion"] } as never);
    setSheet(t.world, sarah(), { scores, proficiency: 2, vitals: vitals(40, { immune: ["Fire"] }) } as never);
    await say("Fire. This does harm: at=Sam Calloway, Sarah by=the blaze how=deadly kind=Fire save=Dexterity.");
    expect([hp(sam()), hp(sarah())]).toEqual([36, 40]);
  });

  it("is told, not counted, for somebody who is only in the story's words, and does nothing to the dead", async () => {
    await say("Look out. This does harm: at=the boy by=a falling beam how=deadly.");
    expect(last()).toBe("The boy is reached by a falling beam.");
    expect(t.world.listMessages(storyId).filter((m) => m.kind === "dice").at(-1)!.text).toContain("No count is kept");
    changeHitPoints(t.world, storyId, { action: "dead", personId: sarah() }, { writing: false });
    await say("Look out. This does harm: at=Sarah by=a falling beam how=deadly.");
    expect(last()).toContain("No harm done by a falling beam.");
    expect(kinds().at(-1)).toBe("narrator");
  });

  it("waits again once taken back, and leaves a fight alone", async () => {
    const { inARow } = t.play as unknown as { inARow: Map<string, number> };
    t.play.send(t.world, storyId, { text: "I slip. This does harm: by=the drop feet=30.", note: "" });
    inARow.set(`${t.world.id}:${storyId}`, 3);
    await t.play.settled(t.world, storyId);
    expect(hp(sam())).toBe(28);
    t.play.undo(t.world, storyId);
    expect(hp(sam())).toBe(40);
    await say("I wait.");
    expect(hp(sam())).toBe(28);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }] }, { writing: false });
    await say("I slip. This does harm: by=the drop feet=30.");
    expect(hp(sam())).toBe(28);
  });
});
