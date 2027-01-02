// Call Lightning cast outdoors in a storm (docs/rulebook.md R272): what counts as one, the die more it throws for as long
// as it lasts, and the tick whoever casts can change. Against the rule book's own sentence.

import { afterEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { CALL_LIGHTNING, skyOver } from "../../src/shared/rulebook-storm.ts";
import { skyNow } from "../../src/server/rulebook/board.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

let f: SpellFight;
afterEach(() => f?.done());

const begun = async (weather: string, ground = "open"): Promise<void> => {
  f = spellFight([CALL_LIGHTNING]);
  f.sheet("sam", { vitals: vitals(60) });
  f.sheet("walter", { vitals: vitals(200) });
  const scene = f.t.world.currentScene(f.storyId)!;
  await f.begin(ground);
  const now = f.t.world.currentScene(f.storyId) ?? scene;
  f.t.world.updateScene(now.id, { place: now.place, storyTime: now.storyTime, weather });
  f.put(f.sam, 4, 4);
  f.put(f.sarah, 1, 14);
  f.put(f.walter, 12, 4);
  f.until(f.sam);
};
const strike = (more: Record<string, unknown> = {}): { dice: number; dealt: number; storm: boolean } => {
  const before = f.hp(f.walter);
  f.cast(CALL_LIGHTNING, [], { area: { x: 12, y: 4 }, ...more });
  const line = [...f.lines()].reverse().find((l) => l.dice.cast)!.dice.cast!;
  return { dice: line.rolled[0]!.dice.length, dealt: before - f.hp(f.walter), storm: line.storm === true };
};

describe("Call Lightning in a storm", () => {
  it("is what the book says it is", () => {
    const text = (srd().section("spells/spell-descriptions/call-lightning")!.section.blocks as RuleBlock[]).map((b) => ("text" in b ? b.text : "")).join("\n").replace(/\u2019/g, "'");
    expect(text).toContain("If you're outdoors in a storm when you cast this spell, the spell gives you control over that storm instead of creating a new one. Under such conditions, the spell's damage increases by 1d10.");
  });

  it("knows a storm from a word that only sounds like one", () => {
    const over = (weather: string, place = "A field", told = "", kind?: string) => skyOver({ kind, place, weather, told });
    for (const w of ["Thunderstorm", "stormy", "a snowstorm", "Rain and thunder", "the storm breaks"]) expect(over(w), w).toBe("storm");
    for (const w of ["", "rain", "clear", "no storm tonight", "calm before the storm", "The storm has passed"]) expect(over(w), w).toBe("open");
    expect(over("", "On deck in a tempest")).toBe("storm");
    expect(over("", "A field", "Overhead the storm finally breaks.")).toBe("storm");
    for (const told of ["Callum storms out of the yard.", "They had a brainstorm.", "He ducks behind the storm cellar."]) expect(over("", "A field", told), told).toBe("open");
    expect(over("Thunderstorm", "The kitchen", "", "room")).toBe("roof");
    expect(over("Thunderstorm", "A cave", "", "cave")).toBe("roof");
  });

  it("throws 1d10 more, and every time it is called down again", async () => {
    await begun("Thunderstorm");
    expect(skyNow(f.t.world, f.storyId)).toBe("storm");
    expect(f.view(CALL_LIGHTNING)!.storm).toBe(true);
    expect(strike()).toEqual({ dice: 4, dealt: 8, storm: true });
    expect(f.lines().some((l) => l.dice.cast?.own?.some((o) => o.includes("takes hold of the storm that is over them already")))).toBe(true);
    // The storm is theirs now: what the sky does after that changes nothing.
    const scene = f.t.world.currentScene(f.storyId)!;
    f.t.world.updateScene(scene.id, { place: scene.place, storyTime: scene.storyTime, weather: "clear" });
    f.next();
    f.until(f.sam);
    expect(f.view(CALL_LIGHTNING)!.storm).toBe(true);
    expect(strike({ again: true }).dice).toBe(4);
  });

  it("throws what it always did under a clear sky, and so for as long as it lasts", async () => {
    await begun("clear");
    expect(f.view(CALL_LIGHTNING)!.storm).toBe(false);
    expect(strike()).toEqual({ dice: 3, dealt: 6, storm: false });
    const scene = f.t.world.currentScene(f.storyId)!;
    f.t.world.updateScene(scene.id, { place: scene.place, storyTime: scene.storyTime, weather: "Thunderstorm" });
    f.next();
    f.until(f.sam);
    expect(strike({ again: true }).dice).toBe(3);
  });

  it("goes by what whoever casts says, where there is a sky", async () => {
    await begun("clear");
    expect(strike({ storm: true }).dice).toBe(4);
  });
  it("or says there is none", async () => {
    await begun("Thunderstorm");
    expect(strike({ storm: false }).dice).toBe(3);
  });

  it("has nothing to take hold of in a cave", async () => {
    await begun("Thunderstorm", "cave");
    expect(f.view(CALL_LIGHTNING)!.storm).toBeUndefined();
    expect(() => strike({ storm: true })).toThrow("they are not outdoors");
    expect(strike().dice).toBe(3);
  });
});
