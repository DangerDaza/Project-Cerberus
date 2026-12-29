// Delayed Blast Fireball (docs/rulebook.md R154): the bead's damage grows with its caster's turns, and it explodes by
// itself however the spell ends, once. Held against the book's own sentences.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BEAD, BEAD_KEEPS, beadBursts, beadGrew } from "../../src/shared/rulebook-bead.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { blow, spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

describe("what the book says", () => {
  it("explodes when the spell ends, with 12d6 and a die more for each turn and each slot level", () => {
    const said = spellSays("delayed-blast-fireball");
    expect(said).toContain("When the spell ends, the bead explodes, and each creature in a 20-foot-radius Sphere centered on that point makes a Dexterity saving throw. A creature takes Fire damage equal to the total accumulated damage on a failed save or half as much damage on a successful one.");
    expect(said).toContain("The spell's base damage is 12d6, and the damage increases by 1d6 whenever your turn ends and the spell hasn't ended.");
    expect(said).toContain("The base damage increases by 1d6 for each spell slot level above 7.");
  });

  it("in words", () => {
    expect(beadGrew(1)).toBe("The bead had 1 turn to grow: 1d6 more.");
    expect(beadBursts("Sam", ["Sarah", "Walter"])).toBe(`Spell. The bead of Sam's ${BEAD} explodes, with Sarah and Walter in the blast.`);
    expect(beadBursts("Sam", [])).toBe(`Spell. The bead of Sam's ${BEAD} explodes, and nobody is in the blast.`);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight([BEAD, "Bless"]);
  });
  afterEach(() => f.done());
  const bursts = () => f.lines().filter((l) => l.dice.cast?.spell === BEAD && l.dice.cast.how === "again");

  it("rolls nothing at the casting, and let go of at once it deals 12d6 for nothing of the turn", async () => {
    await f.begin();
    const made = f.cast(BEAD, [f.walter]);
    expect(made.cast!.results.every((r) => r.save === undefined)).toBe(true);
    expect(f.hp(f.walter)).toBe(200);
    expect(f.view(BEAD)).toMatchObject({ keeps: BEAD_KEEPS, repeats: true });
    const before = f.left(f.sam);
    f.cast(BEAD, [], { again: true });
    expect(f.hp(f.walter)).toBe(176);
    expect(f.holding()).toBe("");
    expect(f.left(f.sam).actions).toBe(before.actions);
    expect(f.left(f.sam).bonus).toBe(before.bonus);
    expect(f.last().text).toMatch(/^Spell\. The bead of Sam Calloway's Delayed Blast Fireball explodes, with Walter Brask in the blast\./);
    // It has exploded, and does so once.
    expect(() => f.cast(BEAD, [f.walter], { again: true })).toThrow("has exploded already");
  });

  it("grows by a die as each of its caster's turns ends, and by one for each slot level above 7", async () => {
    await f.begin();
    f.cast(BEAD, [f.walter], { slot: 9 });
    f.next();
    f.until(f.sam);
    f.next();
    f.until(f.sam);
    f.d20s(11);
    f.cast(BEAD, [], { again: true });
    // 12 + 2 for the slot + 2 turns, each die a 2: 32, and half of it on a success.
    expect(f.last().dice.cast!.rolled[0]!.dice).toHaveLength(16);
    expect(f.hp(f.walter)).toBe(184);
    expect(f.last().dice.cast!.own).toContain(beadGrew(2));
  });

  it("explodes by itself when the spell is given up, or another takes its place", async () => {
    await f.begin();
    f.cast(BEAD, [f.walter, f.sarah]);
    f.cast("", [], { stop: true });
    expect(bursts()).toHaveLength(1);
    expect(f.hp(f.walter)).toBe(176);
    expect(f.hp(f.sarah)).toBe(36);
    f.next();
    f.until(f.sam);
    f.cast(BEAD, [f.walter]);
    f.next();
    f.until(f.sam);
    f.cast("Bless", [f.sarah]);
    expect(bursts()).toHaveLength(2);
    expect(f.hp(f.walter)).toBe(176 - 26);
    // The spell that took its place is held still.
    expect(f.holding()).toBe("Bless");
  });

  it("a second bead leaves the first to explode, and is held on", async () => {
    await f.begin();
    f.cast(BEAD, [f.walter]);
    f.next();
    f.until(f.sam);
    f.cast(BEAD, [f.sarah], { slot: 8 });
    expect(bursts()).toHaveLength(1);
    expect(f.hp(f.walter)).toBe(174);
    expect(f.hp(f.sarah)).toBe(60);
    expect(f.holding()).toBe(BEAD);
  });

  it("explodes when a blow breaks the Concentration, and when it drops its caster", async () => {
    f.sheet("walter", { vitals: vitals(200), attacks: [blow("Axe", 100)] });
    await f.begin();
    f.cast(BEAD, [f.walter]);
    f.until(f.walter);
    // The blow hits, and the saving throw against it fails.
    f.d20s(15, 2);
    f.hit(f.walter, f.sam, "Axe");
    expect(f.holding()).toBe("");
    f.next();
    expect(bursts()).toHaveLength(1);
    expect(f.hp(f.walter)).toBeLessThan(200);
    f.until(f.sam);
    f.d20s(10);
    f.cast(BEAD, [f.walter], { slot: 8 });
    f.until(f.walter);
    f.dies(100, 2);
    f.d20s(15, 2);
    f.hit(f.walter, f.sam, "Axe");
    expect(f.hp(f.sam)).toBe(0);
    f.next();
    expect(bursts()).toHaveLength(2);
  });

  it("explodes after a minute", async () => {
    await f.begin();
    f.cast(BEAD, [f.walter]);
    for (let n = 0; n < 9; n++) {
      f.next();
      f.until(f.sam);
    }
    expect(f.holding()).toBe(BEAD);
    f.next();
    expect(bursts()).toHaveLength(1);
    expect(bursts()[0]!.dice.cast!.rolled[0]!.dice).toHaveLength(22);
    expect(f.holding()).toBe("");
  });

  it("taking back what ended the spell takes the explosion with it", async () => {
    await f.begin();
    f.cast(BEAD, [f.walter]);
    f.cast("", [], { stop: true });
    expect(f.hp(f.walter)).toBe(176);
    f.takeBack();
    expect(f.hp(f.walter)).toBe(200);
    expect(f.holding()).toBe(BEAD);
  });

  it("on a map whoever stands near the bead as it explodes is caught, and nobody else", async () => {
    await f.begin("open");
    f.put(f.sam, 9, 14);
    f.put(f.sarah, 8, 14);
    f.put(f.walter, 9, 4);
    f.cast(BEAD, [], { area: { x: 9, y: 4 } });
    expect(lastingNow(f.t.world, f.storyId).map((g) => g.what)).toEqual(["lays"]);
    // Walter walks out of it, and Sarah into it.
    f.put(f.walter, 9, 12);
    f.put(f.sarah, 9, 5);
    f.cast("", [], { stop: true });
    expect(f.hp(f.sarah)).toBe(36);
    expect(f.hp(f.walter)).toBe(200);
    expect(lastingNow(f.t.world, f.storyId)).toEqual([]);
    expect(bursts()[0]!.dice.board?.area).toMatchObject({ shape: "sphere", feet: 20, from: { x: 9, y: 4 } });
  });
});

describe("outside a fight", () => {
  it("waits for the player to say who is near when nobody was named", async () => {
    const f = spellFight([BEAD]);
    try {
      await f.story();
      f.cast(BEAD);
      f.cast("", [], { stop: true });
      f.cast(BEAD, [f.walter], { again: true });
      expect(f.hp(f.walter)).toBe(176);
    } finally {
      f.done();
    }
  });
});
