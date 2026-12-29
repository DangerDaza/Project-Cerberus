// The weapons someone has the mastery of change only after a Long Rest, as
// each class's Weapon Mastery says. Filling a place that is still open is free.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClassEntry } from "../../src/shared/rulebook.ts";
import { readCharacter, type Character } from "../../src/shared/rulebook-levels.ts";
import { canTakeOff, swapProblem, swapRule, swapsLeft, swapsOne } from "../../src/shared/rulebook-mastery-swap.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { clearSheet, setSetting, setSheet, sheetOf, worldView } from "../../src/server/rulebook/light.ts";
import { addExperience } from "../../src/server/rulebook/levels.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { hoursLater, makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const who = (cls: string, masteries: string[], drilled?: string): Character => ({
  cls: `class:${cls}`,
  level: 3,
  background: null,
  species: null,
  choices: null,
  ...(masteries.length > 0 ? { masteries } : {}),
  ...(drilled ? { drilled } : {}),
});
const MAUL = "weapon:maul";
const MACE = "weapon:mace";
const CLUB = "weapon:club";
const SPEAR = "weapon:spear";
const MONDAY = "2026-01-05T08:00:00.000Z";
const TUESDAY = "2026-01-06T08:00:00.000Z";

describe("the book's words", () => {
  it("let a Barbarian and a Fighter change one weapon, and a Paladin, a Ranger and a Rogue all of them", () => {
    const said = (srd().ofKind("class") as ClassEntry[]).flatMap((c) => {
      const feature = c.features.find((f) => f.name === "Weapon Mastery");
      const text = JSON.stringify(feature ? srd().section(feature.section)?.section.blocks : "");
      if (text.includes("change one of those weapon choices")) return [[c.name, true]];
      return text.includes("change the kinds of weapons you chose") ? [[c.name, false]] : [];
    });
    expect(said).toEqual([
      ["Barbarian", true],
      ["Fighter", true],
      ["Paladin", false],
      ["Ranger", false],
      ["Rogue", false],
    ]);
    for (const [name, one] of said) expect(swapsOne(`class:${String(name).toLowerCase()}`), String(name)).toBe(one);
  });
});

describe("changing them", () => {
  it("is free for a place still open, and for another class", () => {
    expect(swapProblem(who("fighter", []), who("fighter", [MAUL, MACE, CLUB]), undefined)).toBe("");
    expect(swapProblem(who("fighter", [MAUL]), who("fighter", [MAUL, MACE]), undefined)).toBe("");
    expect(swapProblem(who("fighter", [MAUL]), who("rogue", [CLUB]), undefined)).toBe("");
    expect(swapRule(who("fighter", []), undefined)).toBeUndefined();
  });

  it("needs a Long Rest finished after the last change", () => {
    const next = who("fighter", [MACE, CLUB]);
    expect(swapProblem(who("fighter", [MAUL, CLUB]), next, undefined)).toMatch(/after they finish a Long Rest\.$/);
    expect(swapProblem(who("fighter", [MAUL, CLUB], TUESDAY), next, MONDAY)).toMatch(/none since the last time/);
    expect(swapProblem(who("fighter", [MAUL, CLUB], MONDAY), next, TUESDAY)).toBe("");
    // Taking one off and leaving the place open is a change too.
    expect(swapProblem(who("fighter", [MAUL, CLUB]), who("fighter", [CLUB]), undefined)).not.toBe("");
  });

  it("is one for a Fighter and any number for a Rogue", () => {
    expect(swapProblem(who("fighter", [MAUL, CLUB]), who("fighter", [MACE, SPEAR]), MONDAY)).toMatch(/one of the weapons/);
    expect(swapProblem(who("rogue", [MAUL, CLUB]), who("rogue", [MACE, SPEAR]), MONDAY)).toBe("");
    expect(swapsLeft(who("rogue", [MAUL, CLUB]), MONDAY)).toBe(2);
  });

  it("is what the list lets be taken off", () => {
    const held = swapRule(who("fighter", [MAUL, CLUB]), undefined);
    expect([canTakeOff(held, [MAUL, CLUB], MAUL), canTakeOff(held, [MAUL, CLUB, MACE], MACE)]).toEqual([false, true]);
    const rested = swapRule(who("fighter", [MAUL, CLUB]), MONDAY);
    expect([canTakeOff(rested, [MAUL, CLUB], MAUL), canTakeOff(rested, [CLUB], CLUB), canTakeOff(rested, [CLUB, MACE], MACE)]).toEqual([true, false, true]);
    expect(canTakeOff(undefined, [MAUL], MAUL)).toBe(true);
  });

  it("keeps a time only when it is one", () => {
    expect(readCharacter({ ...who("fighter", [MAUL]), drilled: MONDAY }).character?.drilled).toBe(MONDAY);
    expect(readCharacter({ ...who("fighter", [MAUL]), drilled: "long ago" }).character).not.toHaveProperty("drilled");
  });
});

describe("a sheet that is saved", () => {
  let t: TestApp;
  const sam = (): number => personId(t.world, "Sam Calloway");
  const save = (character: Character, more: Record<string, unknown> = {}) => setSheet(t.world, sam(), { character, vitals, ...more });
  const vitals = { hpMax: 30, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
  const mine = () => sheetOf(t.world, sam()).character?.masteries;
  const later = (): void => {
    vi.setSystemTime(Date.now() + 60_000);
  };
  const sleep = (storyId: number): void => {
    later();
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    later();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(MONDAY) });
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    t.cleanup();
    vi.useRealTimers();
  });

  it("changes one weapon for each Long Rest, whatever time it claims itself", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    save(who("fighter", []));
    save(who("fighter", [MAUL, CLUB]));
    expect(() => save(who("fighter", [MACE, CLUB]))).toThrow(/Long Rest/);
    expect(() => save(who("fighter", [MACE, CLUB], "2000-01-01T00:00:00.000Z"))).toThrow(/Long Rest/);
    expect(mine()).toEqual([MAUL, CLUB]);
    save(who("fighter", [MAUL, CLUB, SPEAR]));

    sleep(storyId);
    expect(worldView(t.world).rested?.[sam()]).toBeTruthy();
    expect(() => save(who("fighter", [MACE, "weapon:dagger", SPEAR]))).toThrow(/one of the weapons/);
    save(who("fighter", [MACE, CLUB, SPEAR]));
    expect(mine()).toEqual([MACE, CLUB, SPEAR]);
    // That rest is used. Experience from play does not bring it back.
    addExperience(t.world, storyId, { amount: 50 });
    expect(() => save(who("fighter", [MAUL, CLUB, SPEAR]))).toThrow(/none since the last time/);
    hoursLater(t, storyId);
    sleep(storyId);
    save(who("fighter", [MAUL, CLUB, SPEAR]));
  });

  it("does not count a rest that was taken back", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    save(who("fighter", [MAUL]));
    sleep(storyId);
    t.play.undo(t.world, storyId);
    expect(worldView(t.world).rested).toEqual({});
    expect(() => save(who("fighter", [MACE]))).toThrow(/Long Rest/);
  });

  it("is free again for someone made anew, and in a world not played the Full way", () => {
    save(who("fighter", [MAUL]));
    save(who("fighter", [MACE]), { remade: true });
    expect(mine()).toEqual([MACE]);
    clearSheet(t.world, sam());
    save(who("fighter", [MAUL]));
    setSetting(t.world, { mode: "light" });
    save(who("fighter", [CLUB]));
    expect(mine()).toEqual([CLUB]);
    expect(worldView(t.world)).not.toHaveProperty("rested");
  });
});
