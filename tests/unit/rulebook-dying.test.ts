// Someone dying outside a fight makes their Death Saving Throws as the story
// goes on, and can be saved (docs/rulebook.md R175).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("someone dying outside a fight", () => {
  let t: TestApp;
  let storyId: number;
  const { d20, die } = bookDice;
  const id = (name: string): number => personId(t.world, name);
  const sam = (): number => id("Sam Calloway");
  const sarah = (): number => id("Sarah");
  const walter = (): number => id("Walter Brask");
  const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = { hpMax: 20, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
  const dice = () => t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice");
  const saves = (): number => dice().filter((m) => m.dice?.book?.type === "death-save").length;
  const stands = (who: number) => standingIn(t.world, storyId, who).standing;
  const say = async (text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const down = () => changeHitPoints(t.world, storyId, { action: "damage", personId: sarah(), amount: 20 }, { writing: false });

  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), { scores, proficiency: 2, vitals, casting: { ability: "wis", level: 1, slots: [2], spells: [{ name: "Spare the Dying" }] } } as never);
    setSheet(t.world, sarah(), { scores, proficiency: 2, vitals } as never);
    storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    await say("We look about.");
    bookDice.d20 = () => 5;
    bookDice.die = () => 1;
  });
  afterEach(() => {
    Object.assign(bookDice, { d20, die });
    t.cleanup();
  });

  it("has one line of grace, then rolls once each time the player goes on, until it is over", async () => {
    down();
    await say("Sarah!");
    expect(saves()).toBe(0);
    await say("I look at the door.");
    expect(saves()).toBe(1);
    t.play.continueStory(t.world, storyId, { note: "" });
    await t.play.settled(t.world, storyId);
    expect(stands(sarah())).toMatchObject({ state: "dying", failures: 2 });
    await say("I wait.");
    expect(stands(sarah()).state).toBe("dead");
    await say("No.");
    expect(saves()).toBe(3);
  });

  it("has that line also when the story itself brought them down", async () => {
    await say("The wall goes. This does harm: at=Sarah by=the drop feet=200.");
    expect(stands(sarah()).state).toBe("dying");
    await say("Sarah!");
    expect(saves()).toBe(0);
    await say("I look at the door.");
    expect(saves()).toBe(1);
  });

  it("is saved by Spare the Dying in that line, and rolls no more", async () => {
    down();
    await say("Hold on. This is cast: Spare the Dying at Sarah.");
    expect(stands(sarah()).state).toBe("stable");
    await say("I sit down.");
    await say("I wait.");
    expect(saves()).toBe(0);
  });

  it("is saved with no sheet, whether the app counted them or only the story did", async () => {
    await say("Hold on. This is cast: Spare the Dying at Walter Brask.");
    expect(dice().map((m) => m.text).join("\n")).not.toMatch(/Not (?:cast|done)/);
    expect(dice().at(-1)!.text).toContain("Walter Brask");
    bookDice.d20 = () => 15;
    await say("Hold on. This is cast: First Aid at Walter Brask.");
    expect(dice().map((m) => m.text).join("\n")).not.toMatch(/Not (?:cast|done)/);
    expect(dice().at(-1)!.text).toContain("Walter Brask");
    await say("Hold on. This is cast: First Aid at the boy.");
    expect(dice().at(-1)!.text).toContain("first aid for the boy");
    expect(stands(walter()).state).toBe("up");
  });

  it("is left to the fight while one is on", async () => {
    down();
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, { writing: false });
    const before = saves();
    await say("I look at her.");
    await say("I look again.");
    expect(saves()).toBe(before);
  });
});
