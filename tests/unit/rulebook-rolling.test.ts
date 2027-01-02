// Flaming Sphere: a sphere of fire on the map that burns whoever ends a turn beside it, and that its caster rolls
// (src/shared/rulebook-area.ts, src/shared/rulebook-zone.ts; docs/rulebook.md R247).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { areaWords, bestArea, laidWhy, spellArea, areaAt } from "../../src/shared/rulebook-zone.ts";
import type { Ground, Stand } from "../../src/shared/rulebook-map.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { lightWhere } from "../../src/server/rulebook/lit.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { zoneViews } from "../../src/server/rulebook/zones.ts";
import { spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

const SPHERE = "Flaming Sphere";

describe("what the book says", () => {
  it("of the sphere, the save and how it moves", () => {
    const says = spellSays("flaming-sphere");
    for (const line of [
      "You create a 5-foot-diameter sphere of fire in an unoccupied space on the ground within range.",
      "Any creature that ends its turn within 5 feet of the sphere makes a Dexterity saving throw, taking 2d6 Fire damage on a failed save or half as much damage on a successful one.",
      "As a Bonus Action, you can move the sphere up to 30 feet, rolling it along the ground. If you move the sphere into a creature's space, that creature makes the save against the sphere, and the sphere stops moving for the turn.",
      "When you move the sphere, you can direct it over barriers up to 5 feet tall and jump it across pits up to 10 feet wide.",
      "it sheds Bright Light in a 20-foot radius and Dim Light for an additional 20 feet.",
    ])
      expect(says).toContain(line);
  });
});

describe("where it can be and how it rolls", () => {
  const ground: Ground = { id: "x", name: "", rows: ["..........", "....#.....", "....#.....", "....#.....", "....#.....", "....#.....", "....#.....", ".........."] } as unknown as Ground;
  const area = spellArea(SPHERE)!;
  const me: Stand = { personId: 1, x: 0, y: 4, size: "medium" };
  const other = (x: number, y: number, size: Stand["size"] = "medium"): Stand => ({ personId: 2, x, y, size });
  const at = (x: number, y: number) => areaAt(area, me, { x, y });

  it("is made in a free square, its range counted to that square, and burns the nine squares about it", () => {
    expect(laidWhy(ground, me, area, at(2, 4), 60, undefined, [me, other(3, 4)])).toBe("");
    expect(laidWhy(ground, me, area, at(3, 4), 60, undefined, [me, other(3, 4)])).toMatch(/free space/);
    expect(laidWhy(ground, me, area, at(3, 4), 15, undefined, [me])).toBe("");
    expect(laidWhy(ground, me, area, at(3, 5), 10, undefined, [me])).toMatch(/15 feet away, and the spell reaches 10/);
  });

  it("rolls 30 feet, around walls and around whoever it is not meant for", () => {
    const why = (x: number, y: number, there: Stand[] = []) => laidWhy(ground, me, area, at(x, y), 60, at(2, 4), there);
    expect(why(2, 7)).toBe("");
    expect(why(4, 4)).toMatch(/solid/);
    // The wall is open at its ends: over the top it is 4 feet up and as many down.
    expect(why(5, 4)).toMatch(/Nothing leads there within 30 feet/);
    expect(why(5, 7)).toBe("");
    expect(why(9, 7)).toMatch(/35 feet from where it is, and it rolls up to 30/);
    expect(why(2, 4)).toMatch(/there already/);
    expect(why(2, 4, [other(2, 4)])).toBe("");
    // A corridor one square wide with somebody in it is shut, and it can be rolled into them.
    const narrow = { ...ground, rows: ["##########", "..........", "##########"] } as unknown as Ground;
    const inIt = (x: number) => laidWhy(narrow, { ...me, y: 1 }, area, at(x, 1), 60, at(2, 1), [other(4, 1)]);
    expect(inIt(4)).toBe("");
    expect(inIt(5)).toMatch(/Nothing leads there/);
  });

  it("is told as what it is, and not by the nine squares", () => {
    expect(areaWords(area)).toBe("a square of fire and the 5 feet around it");
  });

  it("goes over what is low on the ground", () => {
    const low = { ...ground, rows: ["##########", "..oo~~....", "##########"] } as unknown as Ground;
    expect(laidWhy(low, { ...me, y: 1 }, area, at(7, 1), 60, at(1, 1), [])).toBe("");
  });

  it("nobody's own pick puts it where somebody stands", () => {
    const foe = other(3, 7);
    const best = bestArea(ground, me, area, 60, [], [foe], [me], (x) => laidWhy(ground, me, area, x, 60, undefined, [me, foe]))!;
    expect([Math.floor(best.from.x), Math.floor(best.from.y)]).not.toEqual([3, 7]);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight([SPHERE, "Moonbeam", "Darkness"]);
  });
  afterEach(() => f.done());
  const begun = async (light?: "dark"): Promise<void> => {
    await f.begin("open", light);
    f.put(f.sam, 2, 13);
    f.put(f.sarah, 14, 13);
    f.put(f.walter, 6, 13);
  };
  const at = (x: number, y: number, more = {}) => f.cast(SPHERE, [], { area: { x, y }, ...more });
  const roll = (x: number, y: number) => at(x, y, { again: true });
  const near = () => f.held(f.walter).filter((g) => g.source === SPHERE).map((g) => g.what);
  const sits = () => zoneViews(f.t.world, f.storyId, boardNow(f.t.world, f.storyId)!).find((z) => z.source === SPHERE)?.sits;

  it("nobody saves as it is made, and whoever ends a turn within 5 feet does", async () => {
    await begun();
    const line = at(5, 13);
    expect(line.cast!.results.every((r) => !r.save && !r.book)).toBe(true);
    expect(f.hp(f.walter)).toBe(200);
    expect(near()).toContain("within");
    expect(sits()).toEqual({ x: 5, y: 13 });
    expect((line.cast!.own ?? []).join(" ")).toContain("Walter Brask stands in the heat of the sphere: a Dexterity saving throw as each of their turns ends there.");
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(200);
    f.d20s(2);
    f.dies(6);
    f.next();
    expect(f.hp(f.walter)).toBe(188);
  });

  it("half on a success, and nothing for whoever walked away", async () => {
    await begun();
    at(5, 13);
    f.until(f.walter);
    f.d20s(20);
    f.dies(6);
    f.next();
    expect(f.hp(f.walter)).toBe(194);
    f.until(f.walter);
    f.put(f.walter, 12, 5);
    f.next();
    expect(f.hp(f.walter)).toBe(194);
  });

  it("is refused in somebody's space, and its own caster burns beside it", async () => {
    await begun();
    expect(() => at(6, 13)).toThrow(/free space/);
    at(3, 13);
    f.d20s(2);
    f.dies(6);
    const was = f.hp(f.sam);
    f.next();
    expect(f.hp(f.sam)).toBe(was - 12);
  });

  it("rolls for a Bonus Action on a later turn: who it runs into saves at once, and again as their turn ends", async () => {
    await begun();
    at(3, 9);
    expect(near()).toEqual([]);
    expect(() => roll(6, 13)).toThrow(/later turns/);
    f.next();
    f.until(f.sam);
    f.d20s(2);
    f.dies(6);
    const line = roll(6, 13);
    expect([f.left(f.sam).bonus, f.left(f.sam).actions]).toEqual([false, 1]);
    expect(line.cast!.results.map((r) => r.targetId)).toEqual([f.walter]);
    expect(f.hp(f.walter)).toBe(188);
    expect(line.cast!.steered).toContain("The sphere rolls into the space of Walter Brask, and stops there.");
    expect(near()).toEqual(["within"]);
    expect(lastingNow(f.t.world, f.storyId).filter((g) => g.what === "lays" && g.source === SPHERE)).toHaveLength(1);
    f.until(f.walter);
    f.next();
    expect(f.hp(f.walter)).toBe(176);
    f.until(f.sam);
    // Off and back again: it comes into his space once more.
    expect(roll(6, 13).cast!.results).toHaveLength(1);
    expect(f.hp(f.walter)).toBe(164);
  });

  it("rolled beside somebody it asks nothing until their turn ends, and rolled away it lets them be", async () => {
    await begun();
    at(3, 9);
    f.next();
    f.until(f.sam);
    const line = roll(5, 12);
    expect(line.cast!.results).toHaveLength(0);
    expect(line.cast!.steered).toContain("The sphere rolls on. Walter Brask is within 5 feet of it.");
    expect(near()).toEqual(["within"]);
    f.next();
    f.until(f.sam);
    expect(roll(3, 8).cast!.steered).toContain("Walter Brask is no longer near it.");
    expect(near()).toEqual([]);
    f.next();
    f.until(f.sam);
    expect(() => roll(12, 8)).toThrow(/45 feet from where it is/);
  });

  it("gives light, and magical Darkness puts it out", async () => {
    f.sheet("sarah", { casting: { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: [{ name: "Darkness", per: 0, asLevel: 0 }] } });
    await begun("dark");
    expect(lightWhere(f.t.world, f.storyId, f.walter)).toBe("dark");
    at(8, 11);
    expect(lightWhere(f.t.world, f.storyId, f.walter)).toBe("bright");
    f.until(f.sarah);
    f.cast("Darkness", [], { area: { x: 9, y: 9 } }, f.sarah);
    expect(f.lines().at(-1)!.text).toContain("swallows the light of Flaming Sphere");
    expect(sits()).toBeUndefined();
  });

  it("with a higher spell slot it burns for 1d6 more a level", async () => {
    await begun();
    f.cast(SPHERE, [], { area: { x: 5, y: 13 }, slot: 4 });
    f.until(f.walter);
    f.d20s(2);
    f.dies(6);
    f.next();
    expect(f.hp(f.walter)).toBe(200 - 24);
  });

  it.each([
    [5, ["within"]],
    [10, []],
  ])("whoever is %i feet up: within 5 feet of it or not", async (feet, has) => {
    f.sheet("walter", { vitals: vitals(200, { fly: { feet: 30 } }) });
    await begun();
    f.until(f.walter);
    grab(f.t.world, f.storyId, { personId: f.walter, targetId: f.walter, does: "height", feet }, { writing: false });
    f.until(f.sam);
    at(5, 13);
    expect(near()).toEqual(has);
  });

  it("a beam moved to where nobody new stands says so", async () => {
    await begun();
    f.cast("Moonbeam", [], { area: { x: 6, y: 13 } });
    f.next();
    f.until(f.sam);
    const line = f.cast("Moonbeam", [], { area: { x: 12, y: 5 }, again: true });
    expect(line.cast!.steered).toBe("The beam moves on, and nobody new is in it. Walter Brask stands in it no more.");
  });
});
