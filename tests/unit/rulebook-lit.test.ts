// How light it is in a fight, and who sees whom by it (src/shared/rulebook-lit.ts, src/server/rulebook/lit.ts;
// docs/rulebook.md R244).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFightTag } from "../../src/shared/rulebook-call.ts";
import { groundOf } from "../../src/shared/rulebook-grounds.ts";
import { lightAtHour, lightFor, lightFrom, lightOn, lightSaid, litBy, lostInDark, readDarkvision, type Lighting } from "../../src/shared/rulebook-lit.ts";
import type { Ground } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitOf } from "../../src/shared/rulebook-traits.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { hideView } from "../../src/server/rulebook/hide.ts";
import { darkvisionOf, inSun, lightWhere } from "../../src/server/rulebook/lit.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { searchView } from "../../src/server/rulebook/search.ts";
import { unseenNow } from "../../src/server/rulebook/sight.ts";
import { stanceNow } from "../../src/server/rulebook/stance.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const said = (id: string): string => JSON.stringify(book.section(id)).replace(/\\u2019|\u2019/g, "'").replace(/\*/g, "");
const beasts = book.ofKind("creature") as CreatureEntry[];
const creature = (name: string): CreatureEntry => beasts.find((c) => c.name === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(creature(name), book.entry(creature(name).id)!.statBlock!).sheet as Sheet;
const traits = (name: string) => (beast(name).acts ?? []).filter((a) => a.trait);

describe("the light of a place, by what the story says", () => {
  it("out of doors is the hour's", () => {
    expect([0, 359, 360, 419, 420, 720, 1139, 1140, 1259, 1260, 1439].map(lightAtHour)).toEqual(["dark", "dark", "dim", "dim", "bright", "bright", "bright", "dim", "dim", "dark", "dark"]);
    expect(said("playing-the-game/exploration/vision-and-light/light")).toContain("The soft light of twilight and dawn also counts as Dim Light.");
    expect(said("playing-the-game/exploration/vision-and-light/light")).toContain("Characters face Darkness outdoors at night (even most moonlit nights), within the confines of an unlit dungeon, or in an area of magical Darkness.");
  });

  const at = (place: string, hour: number | null, more: Partial<Parameters<typeof lightFrom>[0]> = {}) => lightFrom({ place, minute: hour === null ? null : hour * 60, ...more });
  const sun: Lighting = { level: "bright", sun: true };

  it("by day it is the sun's, unless there is cloud or rain", () => {
    expect(at("The market square", 12)).toEqual(sun);
    expect(at("The market square", 12, { weather: "Heavy rain" })).toEqual({ level: "bright" });
    expect(at("The market square", 12, { told: "Snow falls on the stalls." })).toEqual({ level: "bright" });
    // A story with no clock says nothing of the sun.
    expect(at("The market square", null)).toEqual({ level: "bright" });
    expect(at("The market square", 20)).toEqual({ level: "dim" });
    expect(at("The market square", 23)).toEqual({ level: "dark" });
  });

  it("a room has its lamps and a cave has none", () => {
    expect(at("The taproom", 23, { kind: "room" })).toEqual({ level: "bright" });
    expect(at("The taproom at night", 23, { kind: "room" })).toEqual({ level: "bright" });
    expect(at("An unlit cellar", 12, { kind: "room" })).toEqual({ level: "dark" });
    expect(at("The old mine", 12, { kind: "cave" })).toEqual({ level: "dark" });
    expect(at("A torchlit cavern", 12, { kind: "cave" })).toEqual({ level: "dim" });
  });

  it("the place's own words come before the hour", () => {
    expect(at("The docks at midnight", 12)).toEqual({ level: "dark" });
    expect(at("The docks", 23, { told: "The lanterns along the quay burn low." })).toEqual({ level: "dim" });
    // "even most moonlit nights" are Darkness, and a full moon "might bathe the land in Dim Light".
    expect(at("A moonlit road", 23)).toEqual({ level: "dark" });
    expect(at("The road under a full moon", 23)).toEqual({ level: "dim" });
    expect(at("A dark alley", 12)).toEqual({ level: "dim" });
    expect(at("A dark alley", 23)).toEqual({ level: "dark" });
    // Somebody's name is no time of day.
    expect(at("Dawn Reyes's yard", 12)).toEqual(sun);
  });

  it("the narrator's word for it is read, and nothing is made of any other", () => {
    expect(["dark", "Darkness", "moonlight", "a full moon", "dusk", "dim", "broad daylight", "sunlight", "bright", "lamplight and lanterns", "cold"].map(lightSaid)).toEqual(["dark", "dark", "dark", "dim", "dim", "dim", "sun", "sun", "bright", "bright", undefined]);
    expect(readFightTag('They draw. <fight against="Walter Brask" light="dark" />')?.light).toBe("dark");
  });
});

describe("what a light reaches", () => {
  const open = (rows: string[], light: Lighting): Ground => ({ name: "A floor", rows, light }) as Ground;
  const row = ".".repeat(20);
  const at = (x: number, y = 1) => ({ personId: x + 1, x, y, size: "medium" as const });

  it("Bright Light so far and Dim Light as far again, and no farther than a wall", () => {
    const g = open([row, row, row], { level: "dark", fires: [{ x: 0, y: 1 }] });
    const lit = litBy(g, g.light!, []);
    expect([0, 4, 5, 8, 9].map((x) => lightOn(lit, at(x)))).toEqual(["bright", "bright", "dim", "dim", "dark"]);
    const walled = open([row, row, row].map((r) => `${r.slice(0, 3)}#${r.slice(4)}`), g.light!);
    expect([2, 4, 6].map((x) => lightOn(litBy(walled, walled.light!, []), at(x)))).toEqual(["bright", "dark", "dark"]);
  });

  it("a light of somebody's own goes where they go, and Bright Light is not made brighter", () => {
    const g = open([row, row, row], { level: "dim" });
    const lit = litBy(g, g.light!, [{ at: at(10), bright: 10, dim: 10 }]);
    expect([7, 8, 12, 13].map((x) => lightOn(lit, at(x)))).toEqual(["dim", "bright", "bright", "dim"]);
    const day = litBy(g, { level: "bright", sun: true }, [{ at: at(10), bright: 10, dim: 10 }]);
    expect(day.squares.size).toBe(0);
  });

  it("Darkvision sees in the dark as far as it goes, and no farther", () => {
    const g = open([row, row, row], { level: "dark" });
    const lit = litBy(g, g.light!, []);
    expect(lostInDark(lit, at(0), at(12), 60)).toBe(false);
    expect(lostInDark(lit, at(0), at(13), 60)).toBe(true);
    expect(lightFor(lit, at(0), at(12), 60)).toBe("dim");
    expect(lightFor(litBy(g, { level: "dim" }, []), at(0), at(12), 60)).toBe("bright");
    expect(said("rules-glossary/rules-definitions/darkvision")).toContain("you can see in Dim Light within a specified range as if it were Bright Light and in Darkness within that range as if it were Dim Light");
  });

  it("the ready grounds with a fire on them say where it burns", () => {
    for (const id of ["open", "yard", "road", "room", "ford", "cave"]) expect(groundOf(id)).toBeDefined();
  });
});

describe("who sees in the dark, by the book's own stat blocks", () => {
  it("everybody whose Senses say so, and nobody else", () => {
    for (const c of beasts) {
      const senses = c.fields.Senses ?? "";
      const has = beast(c.name).vitals!.darkvision;
      expect([c.name, has !== undefined]).toEqual([c.name, /Darkvision/.test(senses)]);
      if (has) expect(senses.replace(/\*/g, "")).toContain(`Darkvision ${has.feet} ft.`);
    }
    expect(readDarkvision("Darkvision 120 ft. (unimpeded by magical Darkness); Passive Perception 13")).toEqual({ feet: 120, magic: true });
    expect(readDarkvision("Blindsight 60 ft.; Passive Perception 9")).toBeUndefined();
  });

  it("the Traits about light are all read", () => {
    const of = (is: "shines" | "wilts"): string[] => beasts.filter((c) => traitOf(beast(c.name), is)).map((c) => c.name).sort();
    expect(of("shines")).toEqual(["Azer Sentinel", "Fire Elemental", "Giant Fire Beetle", "Nightmare", "Will-o\u2019-Wisp"]);
    expect(of("wilts")).toEqual(["Cloaker", "Drider", "Kobold Warrior", "Shadow", "Specter", "Vampire", "Vampire Spawn", "Wight", "Wraith"]);
  });
});

describe("a fight in the dark", () => {
  let f: SpellFight;
  beforeEach(() => void (f = spellFight(["Magic Missile", "Fire Bolt", "Darkness"])));
  afterEach(() => f.done());
  const beside = (): void => {
    f.put(f.sam, 4, 4);
    f.put(f.walter, 5, 4);
    f.put(f.sarah, 4, 8);
  };
  const night = (feet = 60, more: Record<string, unknown> = {}) => ({ vitals: vitals(200, { darkvision: { feet, ...more } }) });

  it("begins as the story has it: an evening out of doors is dim, a cave dark, and a room bright", async () => {
    await f.begin("open");
    expect(boardNow(f.t.world, f.storyId)!.ground.light).toEqual({ level: "dim" });
    fightDo(f.t.world, f.storyId, { do: "map", ground: "cave" }, { writing: false });
    expect(boardNow(f.t.world, f.storyId)!.ground.light).toMatchObject({ level: "dark" });
    fightDo(f.t.world, f.storyId, { do: "map", ground: "room" }, { writing: false });
    expect(boardNow(f.t.world, f.storyId)!.ground.light).toMatchObject({ level: "bright" });
  });

  it("nobody sees anybody: each blow is at somebody unseen by somebody unseen", async () => {
    await f.begin("open", "dark");
    beside();
    expect(unseenNow(f.t.world, f.storyId, f.sam, f.walter)).toEqual({ source: "dark", inside: "seen" });
    const roll = f.hit(f.sam, f.walter);
    expect(roll.attack!.because.join(" ")).toContain("in the dark");
    expect(roll.attack!.dice).toHaveLength(1);
  });

  it("whoever sees in it strikes with Advantage, and is struck at with Disadvantage", async () => {
    f.sheet("walter", night());
    await f.begin("open", "dark");
    beside();
    expect(unseenNow(f.t.world, f.storyId, f.walter, f.sam)).toBeUndefined();
    f.d20s(18, 3);
    const mine = f.hit(f.sam, f.walter);
    expect([mine.attack!.dice, mine.attack!.hit]).toEqual([[18, 3], false]);
    f.until(f.walter);
    f.d20s(3, 18);
    const his = f.hit(f.walter, f.sam);
    expect([his.attack!.dice, his.attack!.hit]).toEqual([[3, 18], true]);
    // Farther off than it goes they see no better than anybody.
    f.put(f.walter, 4, 4 + 11);
    f.put(f.sam, 17, 3);
    expect(unseenNow(f.t.world, f.storyId, f.walter, f.sam)).toMatchObject({ source: "dark" });
  });

  it("a spell for somebody they can see finds nobody in the dark", async () => {
    await f.begin("open", "dark");
    beside();
    expect(() => f.cast("Magic Missile", [f.walter, f.walter, f.walter])).toThrow(/cannot see Walter Brask in the dark/);
    // Fire Bolt asks for no sight: neither sees the other, so the one makes up for the other.
    const bolt = f.cast("Fire Bolt", [f.walter]).cast!.results[0]!.attack!;
    expect([bolt.mode, bolt.because.join(" ")]).toEqual(["normal", expect.stringContaining("in the dark")]);
  });

  it("a light shows whoever stands in it, to those in the dark as well", async () => {
    f.sheet("walter", { acts: traits("Giant Fire Beetle") });
    await f.begin("open", "dark");
    f.put(f.sam, 2, 4);
    f.put(f.walter, 9, 4);
    f.put(f.sarah, 8, 4);
    expect([f.sam, f.walter, f.sarah].map((id) => lightWhere(f.t.world, f.storyId, id))).toEqual(["dark", "bright", "bright"]);
    expect(unseenNow(f.t.world, f.storyId, f.sam, f.walter)).toBeUndefined();
    expect(unseenNow(f.t.world, f.storyId, f.walter, f.sam)).toMatchObject({ source: "dark" });
    // And in dim light everybody is seen.
    fightDo(f.t.world, f.storyId, { do: "light", light: "dim" }, { writing: false });
    expect(unseenNow(f.t.world, f.storyId, f.walter, f.sam)).toBeUndefined();
  });

  it("nobody strikes at whoever walks out of their reach unseen", async () => {
    f.sheet("walter", night());
    await f.begin("open", "dark");
    beside();
    expect(unseenNow(f.t.world, f.storyId, f.walter, f.sam)).toBeUndefined();
    f.sheet("walter", {});
    expect(unseenNow(f.t.world, f.storyId, f.walter, f.sam)).toMatchObject({ source: "dark" });
  });

  it("the light is changed by a word, and taken back", async () => {
    await f.begin("open", "dark");
    beside();
    fightDo(f.t.world, f.storyId, { do: "light", light: "bright" }, { writing: false });
    expect(f.last().text).toContain("It is bright where they fight now.");
    expect(unseenNow(f.t.world, f.storyId, f.sam, f.walter)).toBeUndefined();
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(unseenNow(f.t.world, f.storyId, f.sam, f.walter)).toMatchObject({ source: "dark" });
    expect(() => fightDo(f.t.world, f.storyId, { do: "light", light: "purple" }, { writing: false })).toThrow(/how light it is/);
  });

  it("a devil sees through a Darkness spell, and ordinary Darkvision does not", async () => {
    f.sheet("walter", night());
    await f.begin("open", "bright");
    beside();
    f.cast("Darkness", [], { area: { x: 4, y: 4 } });
    expect(unseenNow(f.t.world, f.storyId, f.walter, f.sam)).toMatchObject({ source: "Darkness" });
    f.sheet("walter", night(120, { magic: true }));
    expect(unseenNow(f.t.world, f.storyId, f.walter, f.sam)).toBeUndefined();
  });

  it("what a species gives counts beside the sheet, and a fight on no map keeps no light", async () => {
    await f.begin();
    expect(lightWhere(f.t.world, f.storyId, f.sam)).toBeUndefined();
    expect(unseenNow(f.t.world, f.storyId, f.sam, f.walter)).toBeUndefined();
    expect(darkvisionOf(f.t.world, f.storyId, f.sam)).toEqual({ feet: 0 });
  });

  it("somebody hides in the dark from whoever does not see there, and from nobody who does", async () => {
    await f.begin("open", "dark");
    beside();
    expect(hideView(f.t.world, f.storyId)).toEqual({ personId: f.sam });
    f.sheet("walter", night());
    expect(hideView(f.t.world, f.storyId)).toBeUndefined();
  });

  it("a Shadow hides out of the light for its Bonus Action", async () => {
    f.sheet("sam", { features: beast("Shadow").features! });
    expect(beasts.filter((c) => beast(c.name).features?.includes("gloom-hide")).map((c) => c.name)).toEqual(["Shadow"]);
    await f.begin("open", "dark");
    beside();
    expect(hideView(f.t.world, f.storyId)).toEqual({ personId: f.sam, quick: true });
    f.d20s(19);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.sam, does: "hide" }, { writing: false });
    expect([f.left(f.sam).actions, f.left(f.sam).bonus]).toEqual([1, false]);
  });

  it("somebody hidden in dim light is looked for at Disadvantage", async () => {
    await f.begin("yard", "dark");
    beside();
    f.d20s(16);
    grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.sam, does: "hide" }, { writing: false });
    expect(stanceNow(f.t.world, f.storyId).hidden.has(f.sam)).toBe(true);
    fightDo(f.t.world, f.storyId, { do: "light", light: "dim" }, { writing: false });
    f.until(f.walter);
    f.d20s(19, 4);
    expect(searchView(f.t.world, f.storyId, f.walter)!.whom).toMatchObject([{ personId: f.sam, chance: 0.0625 }]);
    const roll = grab(f.t.world, f.storyId, { personId: f.walter, targetId: f.walter, does: "search" }, { writing: false });
    expect(roll.use!.saves![0]).toMatchObject({ dice: [19, 4], success: false });
    expect(roll.use!.saves![0]!.because!.join(" ")).toContain("is in dim light: Disadvantage.");
    expect(said("rules-glossary/rules-definitions/lightly-obscured")).toContain("You have Disadvantage on Wisdom (Perception) checks to see something in a Lightly Obscured space.");
  });

  it("a kobold in the sun rolls its attacks and ability checks at Disadvantage, and in the shade it does not", async () => {
    f.sheet("walter", { acts: traits("Kobold Warrior") });
    await f.begin("open", "sun");
    beside();
    expect(inSun(f.t.world, f.storyId, f.walter)).toBe(true);
    f.until(f.walter);
    f.d20s(18, 3);
    const roll = f.hit(f.walter, f.sam);
    expect([roll.attack!.dice, roll.attack!.because.join(" ")]).toEqual([[18, 3], expect.stringContaining("in the sun")]);
    f.d20s(18, 3);
    expect(rollCheckNow(f.t.world, f.storyId, { personId: f.walter, kind: "check", ability: "dex", dc: 10 }, { writing: false }).check!.dice).toEqual([18, 3]);
    f.d20s(18, 3);
    expect(rollCheckNow(f.t.world, f.storyId, { personId: f.walter, kind: "save", ability: "dex", dc: 10 }, { writing: false }).check!.dice).toEqual([18]);
    fightDo(f.t.world, f.storyId, { do: "light", light: "bright" }, { writing: false });
    expect(inSun(f.t.world, f.storyId, f.walter)).toBe(false);
  });

  it("a vampire spawn burns as its turn begins in the sun", async () => {
    f.sheet("walter", { acts: traits("Vampire Spawn") });
    await f.begin("open", "sun");
    f.until(f.walter);
    expect(standingIn(f.t.world, f.storyId, f.walter).standing.hp).toBe(180);
    expect(JSON.stringify(book.entry("creature:vampire-spawn"))).toContain("20 Radiant damage if it starts its turn in sunlight");
  });
});
