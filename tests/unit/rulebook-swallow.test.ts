// Monsters that swallow somebody whole (docs/rulebook.md R234): a Giant Toad and a Giant Frog, and the five great ones.
// Each by its own stat block's words, and then in a fight, with a map and without.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, actsOf } from "../../src/shared/rulebook-acts.ts";
import { insideOf, standOf } from "../../src/shared/rulebook-board.ts";
import { lastingOf, type Given } from "../../src/shared/rulebook-lasting.ts";
import { squaresApart } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { fullWhy, insideWalk, swallowGives, swallowedBy, swallowedIn, type Swallows } from "../../src/shared/rulebook-swallow.ts";
import { outOfReach } from "../../src/shared/rulebook-wards.ts";
import { boardNow, mapView, walkTo } from "../../src/server/rulebook/board.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "");
const quiet = { writing: false };
const printed = (creature: string): string => plain(book.entry(entry(creature).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name) === "Swallow")!.text);
const reads = (creature: string) => actsOf(beast(creature)).find((a) => a.swallows)!;

describe("what the book says", () => {
  it("seven monsters swallow somebody, and each is read from its own words", () => {
    const acid = (count: number, sides = 6) => ({ count, sides, kind: "Acid" });
    const dark = ["blinded", "restrained"];
    const all: Record<string, Partial<Swallows>> = {
      Behir: { most: 1, what: dark as never, hurts: [acid(6)] as never, when: "begins", spits: { damage: 30, dc: 14 }, out: 15 },
      "Giant Frog": { most: 1, what: dark as never, hurts: [acid(2, 4)] as never, when: "once", out: 5, bars: "Bite" },
      "Giant Toad": { most: 1, what: dark as never, hurts: [acid(3)] as never, when: "ends", out: 5, bars: "Bite" },
      Kraken: { size: "large", most: 4, what: ["restrained"], hurts: [acid(7)] as never, when: "theirs", spits: { damage: 50, dc: 25 }, out: 15 },
      "Purple Worm": { most: 3, what: dark as never, hurts: [acid(5)] as never, when: "begins", spits: { damage: 30, dc: 21 }, out: 20 },
      Remorhaz: { most: 2, what: dark as never, hurts: [acid(3), { count: 3, sides: 6, kind: "Fire" }] as never, when: "begins", spits: { damage: 30, dc: 15 }, out: 15 },
      Tarrasque: { most: 6, what: dark as never, hurts: [acid(16)] as never, when: "begins", spits: { damage: 60, dc: 20 }, out: 20, stays: true },
    };
    expect(book.ofKind("creature").filter((c) => actsOf(beast(c.name)).some((a) => a.swallows)).map((c) => c.name).sort()).toEqual(Object.keys(all).sort());
    for (const [name, s] of Object.entries(all)) expect(reads(name).swallows, name).toMatchObject(s);
    // The two small ones ask no saving throw: whoever they hold goes down.
    expect(Object.keys(all).filter((name) => reads(name).sure)).toEqual(["Giant Frog", "Giant Toad"]);
  });

  it("the sentences the toad's and the frog's go by", () => {
    expect(printed("Giant Toad")).toBe(
      "The toad swallows a Medium or smaller target it is grappling. While swallowed, the target isn't Grappled but has the Blinded and Restrained conditions, and it has Total Cover against attacks and other effects outside the toad. In addition, the target takes 10 (3d6) Acid damage at the end of each of the toad's turns. The toad can have only one target swallowed at a time, and it can't use Bite while it has a swallowed target. If the toad dies, a swallowed creature is no longer Restrained and can escape from the corpse using 5 feet of movement, exiting with the Prone condition.",
    );
    expect(printed("Giant Frog")).toContain("At the end of the frog's next turn, the swallowed target takes 5 (2d4) Acid damage. If that damage doesn't kill it, the frog disgorges it, causing it to exit Prone.");
  });
});

describe("what it leaves on somebody", () => {
  const base = { personId: 1, who: "Sam", by: 3, source: "Swallow" };
  const toad = reads("Giant Toad").swallows!;
  const on = (s: Swallows): Given[] => lastingOf([{ fight: { type: "start", order: [] } } as never, { gives: swallowGives(base, s) } as never]);

  it("shuts them in with what did it, and it cannot bite meanwhile", () => {
    const now = on(toad);
    expect(now.map((g) => g.what).sort()).toEqual(["blinded", "restrained", "swallowed"]);
    expect(swallowedIn(now, 1)).toMatchObject({ by: 3, climbs: 5, bars: "Bite" });
    expect(swallowedBy(now, 3)).toHaveLength(1);
    expect(fullWhy(now, 3, "Bite")).toBe("It has Sam inside, and makes no Bite attack meanwhile.");
    expect(fullWhy(now, 3, "Claw")).toBe("");
    const who = (id: number) => ({ id, name: `P${id}` });
    expect(outOfReach(now, who(1), who(3))).toBe("");
    // What it does itself to whoever is inside is its own words' doing, and no blow of its gets in there.
    expect(outOfReach(now, who(3), who(1))).toContain("nothing outside gets to them");
    expect(outOfReach(now, who(1), who(2))).toContain("gets at nothing outside");
    expect(outOfReach(now, who(2), who(1))).toContain("nothing outside gets to them");
    expect(outOfReach(now, who(2), who(3))).toBe("");
  });

  it("two in the same one get at each other, and two in two do not", () => {
    const both = (by: number): Given[] => [...swallowGives(base, toad), ...swallowGives({ personId: 2, who: "Sarah", by, source: "Swallow" }, toad)];
    const who = (id: number) => ({ id, name: `P${id}` });
    expect(outOfReach(both(3), who(1), who(2))).toBe("");
    expect(outOfReach(both(4), who(1), who(2))).not.toBe("");
  });

  it("says why they do not walk", () => {
    expect(insideWalk("Sam", "Bob", null)).toBe("Sam is inside Bob, and goes wherever Bob does.");
    expect(insideWalk("Sam", "Bob", 5)).toContain("takes 5 feet of their movement");
  });
});

/** Enough to fell whatever has 40 Hit Points, and nothing with 200. */
const AXE = { ...blow("Axe"), damage: [{ count: 1, sides: 8, plus: 50, kind: "Slashing" }] };

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Fire Bolt", "Fireball", "Burning Hands", "Cure Wounds", "Misty Step"]);
  });
  afterEach(() => f.done());

  const swallows = (at = f.sam): void => void useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Swallow`, target: at }, quiet);
  const climb = (who = f.sam): void => void grab(f.t.world, f.storyId, { personId: who, targetId: f.walter, does: "release" }, quiet);
  /** Walter Brask is this monster, with Hit Points of his own. */
  async function against(name: string, ground?: string, hpMax = 200, more: object = {}): Promise<void> {
    const c = beast(name);
    f.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax, initiative: 0 } });
    for (const who of ["sam", "sarah"] as const) f.sheet(who, { attacks: [blow("Fists", 4, "Bludgeoning"), AXE], ...more });
    await f.begin(ground);
    f.until(f.walter);
    if (!ground) return;
    const at = standOf(boardNow(f.t.world, f.storyId)!, f.walter)!;
    f.put(f.sam, at.x + 2, at.y);
    f.put(f.sarah, at.x + 2, at.y + 2);
  }
  /** It bites, and in its next turn swallows whom it holds. */
  async function inside(name: string, ground?: string, hpMax = 200, more: object = {}): Promise<void> {
    await against(name, ground, hpMax, more);
    f.hit(f.walter, f.sam, "Bite");
    expect(f.whats(f.sam)).toContain("grappled");
    f.next();
    f.until(f.walter);
    swallows();
  }
  const lineWith = (words: string): string | undefined => f.lines().map((l) => l.text).findLast((x) => x.includes(words));

  it("a Giant Toad swallows whom it holds without a saving throw, and the acid comes as each of its turns ends", async () => {
    await against("Giant Toad");
    expect(() => swallows()).toThrow();
    f.hit(f.walter, f.sam, "Bite");
    f.next();
    f.until(f.walter);
    const before = f.hp(f.sam);
    swallows();
    expect(f.last().text).toBe("Special action. Walter Brask uses Swallow. Walter Brask swallows Sam Calloway whole. It is dark in there, and Sam Calloway can hardly move.");
    expect(f.whats(f.sam).sort()).toEqual(["blinded", "restrained", "swallowed"]);
    expect(f.hp(f.sam)).toBe(before);
    f.next();
    expect(f.hp(f.sam)).toBe(before - 6);
    expect(lineWith("Acid damage")).toContain("Swallow: 3d6 as Walter Brask's turn ends, 2 + 2 + 2 = 6.");
    f.until(f.walter);
    expect(f.hp(f.sam)).toBe(before - 6);
    // It has room for one, and its mouth is no use to it meanwhile.
    expect(() => f.hit(f.walter, f.sarah, "Bite")).toThrow("It has Sam Calloway inside, and makes no Bite attack meanwhile.");
    f.next();
    expect(f.hp(f.sam)).toBe(before - 12);
  });

  it("nobody outside gets at them, and they get at nothing but what swallowed them", async () => {
    await inside("Giant Toad");
    f.next();
    f.until(f.sam);
    expect(() => f.cast("Fire Bolt", [f.sarah])).toThrow("Sam Calloway has been swallowed, and gets at nothing outside.");
    expect(() => f.hit(f.sam, f.sarah)).toThrow("gets at nothing outside");
    f.hit(f.sam, f.walter);
    // Blinded and Restrained both trouble a blow from in there.
    expect(f.last().dice.attack).toMatchObject({ targetId: f.walter });
    expect(f.last().text).toContain("the lower of");
    f.until(f.sarah);
    expect(() => f.hit(f.sarah, f.sam)).toThrow("Sam Calloway has been swallowed, and nothing outside gets to them.");
    f.hit(f.sarah, f.walter);
  });

  it("dead, it lets them climb out for 5 feet, and they lie on the ground", async () => {
    await inside("Giant Toad", undefined, 40);
    f.next();
    f.until(f.sam);
    expect(() => climb()).toThrow("Sam Calloway is inside Walter Brask, and there is no way out while it lives.");
    f.until(f.sarah);
    f.hit(f.sarah, f.walter, "Axe");
    expect(f.whats(f.sam).sort()).toEqual(["blinded", "swallowed"]);
    // In their own turn, not in somebody else's.
    expect(() => climb()).toThrow("takes a turn of their own");
    f.until(f.sam);
    const feet = f.left(f.sam).feet;
    climb();
    expect(f.last().text).toBe("Sam Calloway climbs out of Walter Brask, and lies on the ground.");
    expect(f.whats(f.sam)).toEqual(["prone"]);
    expect(f.left(f.sam).feet - feet).toBe(5);
    // And the app's "Take it back" puts them in there again.
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(f.whats(f.sam).sort()).toEqual(["blinded", "swallowed"]);
  });

  it("whoever lies in a dead one with no strength to move is pulled out of it", async () => {
    await inside("Giant Toad", undefined, 40);
    f.dies(6);
    for (let n = 0; n < 4 && f.hp(f.sam) > 0; n++) {
      f.next();
      if (f.hp(f.sam) > 0) f.until(f.walter);
    }
    expect(f.hp(f.sam)).toBe(0);
    expect(f.whats(f.sam)).toContain("swallowed");
    f.until(f.sarah);
    f.hit(f.sarah, f.walter, "Axe");
    expect(lineWith("is pulled out")).toBe("Sam Calloway is pulled out of Walter Brask, and lies on the ground.");
    expect(f.whats(f.sam)).not.toContain("swallowed");
  });

  it("a companion climbs out by itself as its turn begins", async () => {
    await against("Giant Toad", undefined, 40);
    f.hit(f.walter, f.sarah, "Bite");
    f.next();
    f.until(f.walter);
    swallows(f.sarah);
    f.next();
    f.until(f.sam);
    f.hit(f.sam, f.walter, "Axe");
    expect(f.whats(f.sarah)).toContain("swallowed");
    f.next();
    if (f.whats(f.sarah).includes("swallowed")) f.play();
    expect(lineWith("climbs out of")).toBe("Sarah climbs out of Walter Brask, and lies on the ground.");
  });

  it("swallowed is taken back in one go", async () => {
    await inside("Giant Toad");
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(f.whats(f.sam)).toEqual(["grappled"]);
  });

  it("a Giant Frog keeps them until the end of its next turn, hurts them once and spits them out", async () => {
    await inside("Giant Frog", undefined, 200, { size: "small" });
    const before = f.hp(f.sam);
    f.next();
    expect(f.hp(f.sam)).toBe(before);
    f.until(f.walter);
    expect(f.whats(f.sam)).toContain("swallowed");
    f.next();
    expect(f.hp(f.sam)).toBe(before - 4);
    expect(lineWith("spits")).toBe("Walter Brask spits Sam Calloway out, and they land on the ground.");
    expect(f.lines().findLast((l) => l.text.includes("spits"))!.dice.gives).toMatchObject([{ what: "prone", personId: f.sam }]);
    // Their own turn begins then, and they get up with half of their feet.
    expect(f.whats(f.sam)).toEqual([]);
    f.until(f.walter);
    f.hit(f.walter, f.sarah, "Bite");
  });

  it("and cannot get anybody down who is larger than Small", async () => {
    await against("Giant Frog");
    f.hit(f.walter, f.sam, "Bite");
    f.next();
    f.until(f.walter);
    expect(() => swallows()).toThrow();
    expect(f.whats(f.sam)).toContain("grappled");
  });

  it("whoever its acid kills is not spat out", async () => {
    await against("Giant Frog", undefined, 200, { size: "small", vitals: vitals(10) });
    f.hit(f.walter, f.sarah, "Bite");
    f.next();
    f.until(f.walter);
    swallows(f.sarah);
    f.dies(4);
    f.next();
    f.until(f.walter);
    f.next();
    expect(lineWith("dies")).toContain("Sarah dies.");
    expect(lineWith("spits")).toBeUndefined();
    // It has nobody alive in there, and can bite again.
    expect(swallowedBy(lastingNow(f.t.world, f.storyId), f.walter)).toEqual([]);
    f.until(f.walter);
    f.hit(f.walter, f.sam, "Bite");
  });

  it("a Behir asks a saving throw, hurts them as its turn begins, and has to keep them down", async () => {
    await against("Behir");
    f.d20s(2);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Constrict`, target: f.sam }, quiet);
    expect(f.whats(f.sam)).toContain("grappled");
    f.next();
    f.until(f.walter);
    swallows();
    expect(lineWith("uses Swallow")).toContain("Saving throw for Sam Calloway, Dexterity");
    expect(f.whats(f.sam).sort()).toEqual(["blinded", "restrained", "swallowed"]);
    const before = f.hp(f.sam);
    f.next();
    expect(f.hp(f.sam)).toBe(before);
    f.until(f.sam);
    // Less than 30 in one turn troubles it little.
    f.d20s(15);
    f.hit(f.sam, f.walter, "Fists");
    f.next();
    expect(lineWith("keep down")).toBeUndefined();
    f.until(f.walter);
    expect(f.hp(f.sam)).toBe(before - 12);
    f.until(f.sam);
    f.hit(f.sam, f.walter, "Axe");
    f.d20s(20);
    f.next();
    const keeps = () => f.lines().findLast((l) => l.text.includes("keep down"))!;
    expect(keeps().text).toContain("Succeeded.");
    expect(keeps().dice.check!.because).toContain("Walter Brask keeps down what it swallowed.");
    expect(f.whats(f.sam)).toContain("swallowed");
    f.until(f.sam);
    f.d20s(15);
    f.hit(f.sam, f.walter, "Axe");
    f.d20s(2);
    f.next();
    expect(keeps().text).toContain("Difficulty: 14.");
    expect(keeps().text).toContain("Failed.");
    expect(keeps().dice.check!.because).toContain("Walter Brask spits Sam Calloway out, and they land on the ground.");
    expect(f.whats(f.sam)).toEqual(["prone"]);
  });

  it("a Kraken bites them as they go down, leaves them their eyes, and hurts them as their own turn begins", async () => {
    await against("Kraken");
    f.d20s(10);
    f.hit(f.walter, f.sam, "Tentacle");
    expect(f.whats(f.sam)).toContain("grappled");
    f.next();
    f.until(f.walter);
    f.d20s(2);
    const before = f.hp(f.sam);
    swallows();
    expect(f.hp(f.sam)).toBe(before - 16);
    expect(f.whats(f.sam).sort()).toEqual(["restrained", "swallowed"]);
    f.next();
    expect(f.hp(f.sam)).toBe(before - 16 - 14);
    f.cast("Misty Step", []);
    expect(f.whats(f.sam)).toEqual([]);
  });

  it("nobody gets out of a Tarrasque in a blink", async () => {
    await against("Tarrasque");
    f.d20s(10);
    f.hit(f.walter, f.sam, "Bite");
    f.next();
    f.until(f.walter);
    f.d20s(2);
    swallows();
    expect(f.whats(f.sam).sort()).toEqual(["blinded", "restrained", "swallowed"]);
    f.next();
    f.until(f.sam);
    expect(() => f.cast("Misty Step", [])).toThrow("Sam Calloway is inside Walter Brask, and cannot teleport out of it.");
  });

  it("nor out of a toad, where they cannot see where to", async () => {
    await inside("Giant Toad");
    f.next();
    f.until(f.sam);
    expect(() => f.cast("Misty Step", [])).toThrow("Misty Step goes to a space its caster can see, and Sam Calloway is Blinded.");
  });

  it("a Druid in a frog's shape swallows somebody too, and lets go of them with the shape", async () => {
    const scores = { str: 10, dex: 12, con: 14, int: 10, wis: 16, cha: 10 };
    f.sheet("walter", { size: "small" });
    f.sheet("sam", { remade: true, casting: null, scores, character: { cls: "class:druid", level: 4, background: null, species: null, choices: { method: "own", scores, picks: { forms: ["creature:giant-frog"] } } } });
    await f.begin();
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: "wild-shape", choice: "creature:giant-frog" }, quiet);
    f.hit(f.sam, f.walter, "Bite");
    expect(f.whats(f.walter)).toContain("grappled");
    f.next();
    f.until(f.sam);
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: `${ACT_ID}Swallow`, target: f.walter }, quiet);
    expect(f.whats(f.walter)).toContain("swallowed");
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: "wild-shape-end" }, quiet);
    expect(f.whats(f.walter)).toEqual(["prone"]);
    expect(f.last().text).toBe("Walter Brask is pulled out of Sam Calloway, and lies on the ground.");
  });

  describe("on a map", () => {
    const board = () => boardNow(f.t.world, f.storyId)!;

    it("they take no square, are where it is, and come out on the nearest free one", async () => {
      await inside("Giant Toad", "open", 40);
      expect(board().stands.map((s) => s.personId).sort()).toEqual([f.sarah, f.walter].sort());
      expect(insideOf(board(), f.sam)).toBe(f.walter);
      const toad = standOf(board(), f.walter)!;
      expect(standOf(board(), f.sam)).toMatchObject({ x: toad.x, y: toad.y });
      expect(mapView(f.t.world, f.storyId)!.inside).toMatchObject([{ personId: f.sam, by: f.walter }]);
      f.next();
      f.until(f.sam);
      expect(() => walkTo(f.t.world, f.storyId, { personId: f.sam, to: { x: toad.x + 3, y: toad.y } }, quiet)).toThrow("Sam Calloway is inside Walter Brask, and goes wherever Walter Brask does.");
      f.until(f.sarah);
      f.hit(f.sarah, f.walter, "Axe");
      f.until(f.sam);
      climb();
      expect(board().inside ?? []).toEqual([]);
      const out = standOf(board(), f.sam)!;
      expect(board().stands.filter((s) => s.x === out.x && s.y === out.y)).toHaveLength(1);
      expect(squaresApart(out, standOf(board(), f.walter)!)).toBeLessThanOrEqual(1);
    });

    it("go where it goes", async () => {
      await inside("Giant Toad", "open");
      f.next();
      f.until(f.walter);
      const was = standOf(board(), f.walter)!;
      f.put(f.sarah, was.x - 5, was.y);
      f.play();
      const walk = lineWith("Walter Brask walks")!;
      expect(walk).toContain("beside Sarah");
      expect(walk).not.toContain("Sam Calloway");
      const toad = standOf(board(), f.walter)!;
      expect(toad.x).toBeLessThan(was.x);
      expect(standOf(board(), f.sam)).toMatchObject({ x: toad.x, y: toad.y });
    });

    it("a spell cast in there goes off in there, and one from outside leaves them be", async () => {
      await inside("Giant Toad", "open");
      f.next();
      f.until(f.sam);
      const [sam, sarah] = [f.hp(f.sam), f.hp(f.sarah)];
      f.cast("Fireball", []);
      expect(f.last().dice.cast!.results.map((r) => r.targetId).sort()).toEqual([f.sam, f.walter].sort());
      expect(f.hp(f.sam)).toBeLessThan(sam);
      expect(f.hp(f.sarah)).toBe(sarah);
      f.next();
      f.until(f.sam);
      // What goes off in front of its caster spares them.
      f.cast("Burning Hands", []);
      expect(f.last().dice.cast!.results.map((r) => r.targetId)).toEqual([f.walter]);
    });

    it("a fireball from outside gets the toad alone", async () => {
      await against("Giant Toad", "open");
      f.hit(f.walter, f.sarah, "Bite");
      f.next();
      f.until(f.walter);
      swallows(f.sarah);
      f.next();
      f.until(f.sam);
      const toad = standOf(board(), f.walter)!;
      f.put(f.sam, toad.x - 7, toad.y);
      const sarah = f.hp(f.sarah);
      f.cast("Fireball", [f.walter]);
      expect(f.last().dice.cast!.results.map((r) => r.targetId)).toEqual([f.walter]);
      expect(f.hp(f.sarah)).toBe(sarah);
    });
  });

  it("is told in words, and broken out of in words", async () => {
    await inside("Giant Toad", undefined, 40);
    f.next();
    f.until(f.sarah);
    f.hit(f.sarah, f.walter, "Axe");
    f.until(f.sam);
    await tellInFight(f.t.app, f.t.world, f.storyId, { text: "I break free of Walter Brask." }, quiet);
    const asked = standinHeard.map((h) => JSON.stringify(h)).findLast((x) => x.includes("# Against them"))!;
    expect(asked).toContain("Swallowed whole, and inside: Walter Brask, which is dead: they can climb out of it.");
    expect(f.whats(f.sam)).toEqual(["prone"]);
  });
});

describe("played by the app", () => {
  for (const [name, ground] of [["Giant Toad", undefined], ["Giant Toad", "open"], ["Giant Frog", "open"], ["Behir", "open"]] as const)
    it(`a ${name} ${ground ? "on a map" : "with no map"} swallows whom it holds, and finds something to do meanwhile`, async () => {
      const f = spellFight([]);
      try {
        const c = beast(name);
        f.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax: 200, initiative: 0 } });
        f.sheet("sam", { size: "small" });
        await f.begin(ground);
        f.until(f.walter);
        if (ground) {
          const at = standOf(boardNow(f.t.world, f.storyId)!, f.walter)!;
          f.put(f.sam, at.x + 2, at.y);
          f.put(f.sarah, at.x + 2, at.y + 2);
        }
        f.d20s(15);
        for (let n = 0; n < 3; n++) {
          f.until(f.walter);
          f.play();
        }
        const said = f.lines().map((l) => l.text);
        expect(said.some((x) => x.includes("swallows Sam Calloway whole"))).toBe(true);
        expect(said.filter((x) => x.startsWith("Attack roll for Walter Brask against Sarah")).length).toBeGreaterThan(0);
      } finally {
        f.done();
      }
    });
});
