// Heat Metal (docs/rulebook.md R152): the damage at the casting and again for a Bonus Action, the saving throw about
// letting go, and what red-hot metal does to whoever keeps it. Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HEAT_KEEPS, NO_METAL, ONLY_METAL, canDrop, metalFor, metalOf } from "../../src/shared/rulebook-heat-metal.ts";
import { givenWords } from "../../src/shared/rulebook-lasting.ts";
import { WEAPONS } from "../../src/shared/rulebook-mastery.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { rollCheckNow } from "../../src/server/rulebook/full.ts";
import { blow, spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

describe("what the book says", () => {
  it("hurts whoever touches the metal, with no roll to avoid it, and again for a Bonus Action", () => {
    const said = spellSays("heat-metal");
    expect(said).toContain("Choose a manufactured metal object, such as a metal weapon or a suit of Heavy or Medium metal armor, that you can see within range.");
    expect(said).toContain("Any creature in physical contact with the object takes 2d8 Fire damage when you cast the spell. Until the spell ends, you can take a Bonus Action on each of your later turns to deal this damage again if the object is within range.");
    expect(said).toContain("If a creature is holding or wearing the object and takes the damage from it, the creature must succeed on a Constitution saving throw or drop the object if it can. If it doesn't drop the object, it has Disadvantage on attack rolls and ability checks until the start of your next turn.");
    expect(said).toContain("The damage increases by 1d8 for each spell slot level above 2.");
  });
});

describe("what it can be on", () => {
  it("is a metal weapon, or Medium or Heavy armor that is not hide", () => {
    expect(metalOf({ attacks: [blow("Longsword"), blow("Quarterstaff"), blow("Bite"), blow("Longsword (two hands)")], worn: { armor: "Chain Mail", shield: true } })).toEqual(["Longsword", "Chain Mail"]);
    expect(metalOf({ attacks: [blow("Shortbow")], worn: { armor: "Hide Armor", shield: false } })).toEqual([]);
    expect(metalOf({ worn: { armor: "Studded Leather Armor", shield: false } })).toEqual([]);
    for (const name of NO_METAL) expect(WEAPONS.some((w) => w.name === name)).toBe(true);
    expect([canDrop("Longsword"), canDrop("Chain Mail")]).toEqual([true, false]);
  });

  it("is asked for only when there is more than one", () => {
    const one = { attacks: [blow("Dagger")] };
    const two = { attacks: [blow("Dagger"), blow("Mace")] };
    expect(metalFor("Bo", one, "")).toEqual({ object: "Dagger" });
    expect(metalFor("Bo", two, "")).toEqual({ problem: "Say which thing of Bo's glows: Dagger, Mace." });
    expect(metalFor("Bo", two, "mace")).toEqual({ object: "Mace" });
    expect(metalFor("Bo", two, "Longsword")).toEqual({ problem: "Bo has no Longsword of metal. Heat Metal can be on their Dagger, Mace." });
    expect(metalFor("Bo", { attacks: [blow("Claw")] }, "")).toHaveProperty("problem");
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Heat Metal", "Moonbeam"]);
    f.sheet("walter", { attacks: [blow("Longsword"), blow("Fists", 4, "Bludgeoning")] });
  });
  afterEach(() => f.done());

  it("is offered with everybody's metal, for one creature who is named", async () => {
    await f.begin();
    expect(f.view("Heat Metal")).toMatchObject({ most: 1, named: true, repeats: true, keeps: HEAT_KEEPS, choice: { what: "object", options: ["Longsword"], none: ONLY_METAL } });
    expect(() => f.cast("Heat Metal", [f.sarah])).toThrow(/holds no metal weapon/);
    expect(() => f.cast("Heat Metal")).toThrow();
  });

  it("deals its damage whatever the saving throw, and a failed one drops the weapon", async () => {
    await f.begin();
    f.cast("Heat Metal", [f.walter]);
    expect(f.hp(f.walter)).toBe(196);
    expect(f.last().text).toContain("drops the red-hot Longsword.");
    const [g] = f.held(f.walter);
    expect(g).toMatchObject({ what: "heated", word: "Longsword", amount: 0, spell: "Heat Metal" });
    expect(givenShort(g!)).toBe("Longsword dropped, red-hot");
    expect(givenWords(g!)).toContain("Walter Brask's Longsword lies on the ground, red-hot");
    expect(f.whats(f.walter)).toEqual(["heated"]);
  });

  it("a higher spell slot adds a d8 for each level above 2", async () => {
    await f.begin();
    f.cast("Heat Metal", [f.walter], { slot: 4 });
    expect(f.hp(f.walter)).toBe(192);
  });

  it("whoever saves keeps it, takes all the damage, and has Disadvantage until the caster's next turn", async () => {
    await f.begin();
    f.d20s(11);
    f.cast("Heat Metal", [f.walter]);
    expect(f.hp(f.walter)).toBe(196);
    expect(f.whats(f.walter)).toEqual(["heated", "scorched"]);
    f.until(f.walter);
    const roll = f.hit(f.walter, f.sam, "Longsword");
    expect(roll.attack!.mode).toBe("disadvantage");
    const check = rollCheckNow(f.t.world, f.storyId, { personId: f.walter, kind: "check", ability: "str", dc: 10 } as never, { writing: false } as never);
    expect(check.check!.mode).toBe("disadvantage");
    f.until(f.sam);
    expect(f.whats(f.walter)).toEqual(["heated"]);
  });

  it("armor cannot be dropped: they keep it on, saved or not", async () => {
    f.sheet("walter", { worn: { armor: "Plate Armor", shield: false } });
    await f.begin();
    f.cast("Heat Metal", [f.walter]);
    expect(f.held(f.walter).map((g) => [g.what, g.amount])).toEqual([["heated", 1], ["scorched", undefined]]);
    expect(f.last().text).toContain("keeps the red-hot Plate Armor on");
  });

  it("whoever fire does not hurt makes no saving throw and keeps it", async () => {
    f.sheet("walter", { attacks: [blow("Longsword")], vitals: vitals(200, { immune: ["Fire"] }) });
    await f.begin();
    const made = f.cast("Heat Metal", [f.walter]);
    expect(made.cast!.results[0]!.save).toBeUndefined();
    expect(f.hp(f.walter)).toBe(200);
    expect(f.held(f.walter).map((g) => [g.what, g.amount])).toEqual([["heated", 1]]);
  });

  it("deals it again for a Bonus Action on a later turn, to whoever still has it, and spends no spell slot", async () => {
    await f.begin();
    f.d20s(11);
    f.cast("Heat Metal", [f.walter]);
    expect(() => f.cast("Heat Metal", [], { again: true })).toThrow(/on a later turn/);
    f.next();
    f.until(f.sam);
    expect(() => f.cast("Heat Metal", [f.sarah], { again: true })).toThrow(/hurts nobody else/);
    const again = f.cast("Heat Metal", [], { again: true });
    expect(f.hp(f.walter)).toBe(192);
    expect(again.cast).toMatchObject({ how: "again", choice: "Longsword" });
    expect(f.left(f.sam).bonus).toBe(false);
    expect(f.left(f.sam).actions).toBe(1);
    expect(() => f.cast("Heat Metal", [], { again: true })).toThrow();
  });

  it("a dropped weapon hurts nobody, until its owner picks it up on their own turn to strike", async () => {
    await f.begin();
    f.cast("Heat Metal", [f.walter]);
    f.next();
    f.until(f.walter);
    const roll = f.hit(f.walter, f.sam, "Longsword");
    expect(roll.attack!.because).toContain("Walter Brask picks up the red-hot Longsword again.");
    expect(f.held(f.walter)[0]).toMatchObject({ what: "heated", amount: 1 });
    expect(f.holding()).toBe("Heat Metal");
    f.until(f.sam);
    f.cast("Heat Metal", [], { again: true });
    expect(f.hp(f.walter)).toBe(192);
    f.next();
    f.until(f.sam);
    expect(() => f.cast("Heat Metal", [], { again: true })).toThrow(/nobody touches it/);
  });

  it("is over with the Concentration on it", async () => {
    await f.begin();
    f.cast("Heat Metal", [f.walter]);
    f.next();
    f.until(f.sam);
    f.cast("Moonbeam", [f.walter]);
    expect(f.whats(f.walter)).not.toContain("heated");
    expect(() => f.cast("Heat Metal", [], { again: true })).toThrow(/no longer concentrating/);
  });

  it("outside a fight its damage is dealt, and again to the same thing", async () => {
    await f.story();
    f.cast("Heat Metal", [f.walter]);
    expect(f.hp(f.walter)).toBe(196);
    expect(f.held(f.walter)).toEqual([]);
    f.cast("Heat Metal", [f.walter], { again: true });
    expect(f.hp(f.walter)).toBe(192);
  });
});
