// Maps drawn from the story's words, and the ones a world has of its own (docs/rulebook.md R133).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STORY_GROUND, groundFromWords, reaches, type PlaceWords } from "../../src/shared/rulebook-ground-make.ts";
import { readOwnGround } from "../../src/shared/rulebook-own-ground.ts";
import { boardNow, groundBefore } from "../../src/server/rulebook/board.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { keepGround, ownGrounds, removeGround } from "../../src/server/rulebook/grounds.ts";
import { setSetting, setSheet, worldView } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const says = (said: PlaceWords | string): string => groundFromWords(typeof said === "string" ? { place: said } : said, 1).says;

describe("a map from words", () => {
  it("takes the kind of place from the place's own name", () => {
    expect(says("The yard behind the house")).toContain("a yard with walls round it");
    expect(says("The temple courtyard")).toContain("a yard with walls round it");
    expect(says("The old mill's cellar")).toContain("a hollow in the rock");
    expect(says("A tavern with wooden tables")).toContain("a room, with tables");
    expect(says("The forest road, a fallen tree across it")).toBe("Drawn from the story's words: a way through trees, with a fallen tree.");
  });
  it("then from what the fight is called, then from the last place that was told of", () => {
    expect(says({ place: "Dunmarch", why: "Ambush at the ford" })).toContain("water across it");
    expect(says({ place: "Dunmarch", told: "They left the tavern and stopped in an alley. A cart stood there." })).toContain("a street between walls, with carts");
    expect(says({ place: "Dunmarch" })).toContain("open ground");
  });
  it("is as large as the words say", () => {
    const wide = (place: string): number => groundFromWords({ place }, 1).rows[0]!.length;
    expect(wide("A small room")).toBeLessThan(wide("A room"));
    expect(wide("A room")).toBeLessThan(wide("A great hall"));
  });
  it("is the same for the same words and number, and another for another number", () => {
    const of = (seed: number): string[] => groundFromWords({ place: "A cave" }, seed).rows;
    expect(of(3)).toEqual(of(3));
    expect(of(3)).not.toEqual(of(4));
  });
  it("can always be fought on: both sides begin on free squares, with a way between them", () => {
    const places = ["A cave", "A small cell with tables and pillars", "An alley with carts and crates", "A road through trees", "A river with boulders", "A library with shelves, tables, benches and crates", "A graveyard", "A courtyard with a fence and a well"];
    for (const place of places)
      for (let seed = 0; seed < 100; seed++) {
        const g = groundFromWords({ place }, seed);
        expect(g.rows.every((r) => r.length === g.rows[0]!.length && /^[.#To~]+$/.test(r))).toBe(true);
        for (const b of [g.begins.with, g.begins.against]) expect("#T").not.toContain(g.rows[b.y]![b.x]);
        expect(reaches(g.rows, g.begins.with, g.begins.against), `${place} ${seed}`).toBe(true);
      }
  });
});

const rows = ["########", "#......#", "#..oo..#", "#......#", "#......#", "########"];
const mine = { name: "The loft", rows, begins: { with: { x: 2, y: 4 }, against: { x: 5, y: 1 } } };

describe("a map that was drawn", () => {
  it("is read strictly", () => {
    expect(readOwnGround(mine).ground).toMatchObject(mine);
    const wrong = (change: object): string => readOwnGround({ ...mine, ...change }).error ?? "";
    expect(wrong({ name: "  " })).toMatch(/name/);
    expect(wrong({ rows: rows.slice(0, 4) })).toMatch(/from 6 to 30/);
    expect(wrong({ rows: [...rows.slice(0, 5), "#######"] })).toMatch(/from 6 to 30/);
    expect(wrong({ rows: rows.map((r) => r.replace("oo", "xx")) })).toMatch(/from 6 to 30/);
    expect(wrong({ begins: { with: { x: 0, y: 0 }, against: { x: 5, y: 1 } } })).toMatch(/in a wall/);
    expect(wrong({ begins: { with: { x: 5, y: 1 }, against: { x: 5, y: 1 } } })).toMatch(/same square/);
    expect(wrong({ begins: { with: { x: 2, y: 4 } } })).toMatch(/where each side/);
    expect(wrong({ rows: ["########", "#......#", "########", "#......#", "#......#", "########"] })).toMatch(/no way/);
    expect(readOwnGround(null).error).toBeTruthy();
  });
});

describe("in a world", () => {
  let t: TestApp;
  let storyId: number;
  const opts = { writing: false };
  const vitals = { hpMax: 60, ac: 10, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false };
  const start = (ground: string): void => {
    fightDo(t.world, storyId, { do: "start", ground, fighters: [{ personId: personId(t.world, "Sam Calloway"), side: "with", surprised: false }, { personId: personId(t.world, "Walter Brask"), side: "against", surprised: false }] }, opts);
  };
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    for (const name of ["Sam Calloway", "Walter Brask"]) setSheet(t.world, personId(t.world, name), { vitals } as never);
    storyId = await startStory(t, ["Walter Brask"]);
  });
  afterEach(() => t.cleanup());

  it("a fight is put on a map drawn from its scene, and on another drawing when asked again", () => {
    start(STORY_GROUND);
    const first = boardNow(t.world, storyId)!.ground;
    expect(first).toMatchObject({ id: STORY_GROUND, name: t.world.currentScene(storyId)!.place });
    expect(first.begins).toBeDefined();
    expect(boardNow(t.world, storyId)!.stands).toHaveLength(2);
    fightDo(t.world, storyId, { do: "map", ground: STORY_GROUND }, opts);
    expect(boardNow(t.world, storyId)!.ground.rows).not.toEqual(first.rows);
    expect(groundBefore(t.world)).toBe(STORY_GROUND);
  });

  it("a fight begun without a map is remembered, so the next one goes without as well, until a map is picked", () => {
    expect(groundBefore(t.world)).toBe(STORY_GROUND);
    start("none");
    expect(boardNow(t.world, storyId)).toBeNull();
    expect(groundBefore(t.world)).toBe("none");
    fightDo(t.world, storyId, { do: "map", ground: "ford" }, opts);
    expect(groundBefore(t.world)).toBe("ford");
  });

  it("a place too small for everyone is drawn larger, so that nobody is left without a square", () => {
    const words = { place: "A tiny hut" };
    const small = groundFromWords(words, 1);
    const roomy = groundFromWords(words, 1, true);
    expect(small.rows[0]!.length * small.rows.length).toBe(100);
    expect(roomy.rows[0]!.length * roomy.rows.length).toBe(320);
    const scene = t.world.currentScene(storyId)!;
    t.world.db.run("UPDATE scenes SET place = ? WHERE id = ?", "A tiny hut", scene.id);
    const fighters = Array.from({ length: 8 }, (_, i) => {
      const p = t.world.createPerson({ name: `Giant ${i + 1}`, role: "cast", summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" });
      setSheet(t.world, p.id, { vitals, size: "huge" } as never);
      t.world.setCastMember(scene.id, p.id, true, "");
      return { personId: p.id, side: i % 2 ? ("with" as const) : ("against" as const), surprised: false };
    });
    fightDo(t.world, storyId, { do: "start", ground: STORY_GROUND, fighters }, opts);
    const board = boardNow(t.world, storyId)!;
    expect(board.ground.rows[0]!.length).toBe(20);
    expect(board.stands).toHaveLength(8);
  });

  it("keeps maps of its own, draws over one and takes one out, and the fight on it stays as it is", () => {
    const kept = keepGround(t.world, mine);
    expect(worldView(t.world).grounds).toEqual([kept]);
    expect(() => keepGround(t.world, { ...mine, name: "the LOFT" })).toThrow(/already/);
    start(kept.id);
    expect(boardNow(t.world, storyId)!.ground).toMatchObject({ name: "The loft", rows });
    expect(boardNow(t.world, storyId)!.stands.map((s) => [s.x, s.y])).toEqual([[2, 4], [5, 1]]);
    keepGround(t.world, { ...kept, name: "The attic" });
    expect(ownGrounds(t.world).map((g) => [g.id, g.name])).toEqual([[kept.id, "The attic"]]);
    expect(groundBefore(t.world)).toBe(kept.id);
    removeGround(t.world, kept.id);
    expect(boardNow(t.world, storyId)!.ground.rows).toEqual(rows);
    // The next fight is offered a map there is.
    expect(groundBefore(t.world)).toBe(STORY_GROUND);
    expect(() => removeGround(t.world, kept.id)).toThrow(/no such map/);
    expect(() => keepGround(t.world, kept)).toThrow(/any more/);
  });
});
