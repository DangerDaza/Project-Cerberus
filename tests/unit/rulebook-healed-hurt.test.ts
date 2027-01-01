// Healed to all their Hit Points, nobody stays Hurt (docs/rulebook.md R224).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STARTER_CONDITIONS } from "../../src/shared/rules.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { giveCondition, listConditions } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("the Hurt tag and Hit Points", () => {
  let t: TestApp;
  let storyId: number;
  const die = bookDice.die;
  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const vitals = { hpMax: 20, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false };

  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
    const casting = { ability: "wis", level: 3, slots: [4, 2], pact: null, dc: null, attack: null, spells: [{ name: "Cure Wounds", per: null }] };
    setSheet(t.world, sam(), { vitals, casting } as never);
    setSheet(t.world, sarah(), { vitals } as never);
    storyId = await startStory(t, ["Sarah"]);
  });
  afterEach(() => {
    bookDice.die = die;
    t.cleanup();
  });

  const hurt = (origin: "notes" | "player" = "notes"): void => {
    const card = STARTER_CONDITIONS.find((c) => c.name === "Hurt")!;
    giveCondition(t.world, { ...card, cause: "", target: "her knee", how: "", strength: 2, seen: "open", storyId }, { personId: sarah(), origin, since: "" });
  };
  const tags = (): string[] => listConditions(t.world.rules.open, { personId: sarah() }).map((c) => c.name);
  const hp = (action: string, amount: number) => changeHitPoints(t.world, storyId, { personId: sarah(), action, amount }, quiet);
  const lastText = (): string => t.play.getState(t.world, storyId).messages.at(-1)!.text;

  it("healing that leaves them short of their maximum leaves the tag, and the rest of it takes it off", () => {
    hp("damage", 9);
    hurt();
    hp("heal", 5);
    expect(tags()).toEqual(["Hurt"]);
    hp("temp", 10);
    expect(tags()).toEqual(["Hurt"]);
    hp("heal", 4);
    expect(tags()).toEqual([]);
    expect(lastText()).toContain("Sarah is no longer Hurt.");
  });

  it("Undo brings it back, and putting the line back ends it again", () => {
    hp("damage", 3);
    hurt();
    hp("heal", 3);
    expect(tags()).toEqual([]);
    t.play.undo(t.world, storyId);
    expect(tags()).toEqual(["Hurt"]);
    t.play.redo(t.world, storyId);
    expect(tags()).toEqual([]);
  });

  it("a healing spell ends it", () => {
    hp("damage", 3);
    hurt();
    castSpell(t.world, storyId, { personId: sam(), spell: "Cure Wounds", targets: [sarah()] }, quiet);
    expect(tags()).toEqual([]);
  });

  it("a Long Rest ends it, with Hit Points to give back or none", () => {
    hurt();
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sarah() }] }, quiet);
    expect(tags()).toEqual([]);
  });

  it("a Short Rest that gives nothing back does not", () => {
    hurt();
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sarah() }] }, quiet);
    expect(tags()).toEqual(["Hurt"]);
  });

  it("damage ends nothing, and a tag given by hand stays", () => {
    hurt("player");
    hp("damage", 3);
    hp("heal", 3);
    expect(tags()).toEqual(["Hurt"]);
    expect(lastText()).not.toContain("no longer Hurt");
  });
});
