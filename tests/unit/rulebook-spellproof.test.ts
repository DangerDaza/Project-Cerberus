// What no spell gets past: a Rakshasa's Greater Magic Resistance, a Tarrasque's shell, and a golem that keeps its shape
// (docs/rulebook.md R288).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { featuresFromStatBlock } from "../../src/shared/rulebook-features.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitsOf } from "../../src/shared/rulebook-traits.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2013/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = (name: string): CreatureEntry => (book.ofKind("creature") as CreatureEntry[]).find((x) => x.name === name)!;
const block = (name: string) => book.entry(entry(name).id)!.statBlock!;
const saysOf = (name: string, trait: string): string => plain(block(name).sections.flatMap((s) => s.entries).find((e) => e.name === trait)!.text);
const beast = (name: string): Record<string, unknown> => sheetFromStatBlock(entry(name), block(name)).sheet as unknown as Record<string, unknown>;

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Fire Bolt", "Magic Missile", "Scorching Ray", "Bane", "Fireball", "Polymorph", "Acid Arrow", "Levitate", "Ice Knife"])));
afterEach(() => f.done());

/** Walter as one of them in the open, with its traits alone and a low Armor Class. Sam's turn is on. */
async function facing(name: string): Promise<void> {
  const own = beast(name);
  f.sheet("walter", { features: own.features, kind: own.kind, size: "medium", acts: (own.acts as { trait?: true }[] | undefined)?.filter((a) => a.trait) ?? [], vitals: vitals(200), attacks: [blow("Claw")] });
  await f.begin("open");
  f.put(f.sam, 2, 8);
  f.put(f.sarah, 2, 10);
  f.put(f.walter, 10, 8);
  f.until(f.sam);
}

describe("the book on what no spell gets past", () => {
  it("is read word for word", () => {
    expect(saysOf("Rakshasa", "Greater Magic Resistance")).toContain("The rakshasa automatically succeeds on saving throws against spells and other magical effects, and the attack rolls of spells automatically miss it.");
    expect(featuresFromStatBlock(block("Rakshasa"))).toContain("greater-magic-resistance");
    expect(featuresFromStatBlock(block("Rakshasa"))).not.toContain("magic-resistance");
    expect(saysOf("Tarrasque", "Reflective Carapace")).toBe("If the tarrasque is targeted by a Magic Missile spell or a spell that requires a ranged attack roll, roll 1d6. On a 1-5, the tarrasque is unaffected. On a 6, the tarrasque is unaffected and reflects the spell, turning the caster into the target.");
    expect(traitsOf(beast("Tarrasque") as never).map((t) => t.does.is)).toContain("reflects");
    for (const name of ["Clay Golem", "Flesh Golem", "Iron Golem", "Stone Golem"]) {
      expect(saysOf(name, "Immutable Form")).toBe("The golem can't shape-shift.");
      expect(traitsOf(beast(name) as never).map((t) => t.does.is), name).toContain("fixed");
    }
  });
});

describe("a Rakshasa", () => {
  it("is missed by every attack roll of a spell, a 20 among them, and by no blow of a weapon for it", async () => {
    await facing("Rakshasa");
    f.d20s(20);
    const { result } = { result: f.cast("Fire Bolt", [f.walter]).cast!.results[0]! };
    expect(result.attack).toMatchObject({ hit: false, crit: false });
    expect(result.attack!.because).toContain("Greater Magic Resistance: the attack roll of a spell misses it.");
    expect(f.hp(f.walter)).toBe(200);
    f.until(f.sarah);
    f.put(f.sarah, 9, 8);
    f.d20s(19);
    expect(f.hit(f.sarah, f.walter, "Unarmed Strike").attack!.hit).toBe(true);
  });

  it("succeeds on every saving throw against a spell with no die, and takes the half of it", async () => {
    await facing("Rakshasa");
    const save = (f.put(f.walter, 7, 8), f.cast("Bane", [f.walter])).cast!.results[0]!.save!;
    expect(save).toMatchObject({ dice: [], success: true });
    expect(save.because).toContain("Greater Magic Resistance: it succeeds against any spell.");
    expect(f.whats(f.walter)).toEqual([]);
    f.until(f.walter);
    f.until(f.sam);
    f.dies(4, 4, 4, 4, 4, 4, 4, 4);
    f.cast("Fireball", [f.walter], { area: { x: 10, y: 8 } });
    expect(f.last().dice.cast!.results[0]!.save).toMatchObject({ dice: [], success: true });
    expect(f.hp(f.walter)).toBe(184);
  });
});

describe("a Rakshasa and what else is on it", () => {
  it("succeeds against a spell even while it is Paralyzed", async () => {
    await facing("Rakshasa");
    giveCondition(f.t.world, { ...BOOK_CONDITIONS.find((c) => c.name === "Paralyzed")!, cause: "", target: "", how: "", strength: 1, seen: "open" }, { personId: f.walter, origin: "player", since: "" });
    const save = f.cast("Fireball", [f.walter], { area: { x: 10, y: 8 } }).cast!.results[0]!.save!;
    expect(save).toMatchObject({ dice: [], success: true });
  });

  it("lets a spell of its own side happen where it may be willing", async () => {
    await facing("Rakshasa");
    f.sheet("sarah", { features: beast("Rakshasa").features, vitals: vitals(60) });
    await f.begin("open");
    f.until(f.sam);
    f.put(f.sam, 2, 8);
    f.put(f.sarah, 2, 10);
    const save = f.cast("Levitate", [f.sarah]).cast!.results[0]!.save!;
    expect(save.success).toBe(false);
    expect(save.because.join(" ")).toContain("is willing, and makes no saving throw.");
  });
});

describe("a Tarrasque's shell", () => {
  it("lets no such spell through, whatever the attack roll came to", async () => {
    await facing("Tarrasque");
    f.dies(5);
    f.d20s(20);
    const line = f.cast("Acid Arrow", [f.walter]);
    expect(line.cast!.results[0]!.attack).toMatchObject({ hit: false });
    // "On a miss, the arrow splashes the target with acid": unaffected is more than a miss.
    expect(f.hp(f.walter)).toBe(200);
    expect(f.last().text).toContain("casts Acid Arrow at Walter Brask. Acid Arrow glances off Walter Brask and does nothing.");
    expect(JSON.stringify(line)).toContain("Reflective Carapace: a 5 on 1d6, and the spell glances off Walter Brask.");
    f.until(f.walter);
    f.until(f.sam);
    f.dies(1);
    f.cast("Magic Missile", [f.walter]);
    expect(f.hp(f.walter)).toBe(200);
    expect(f.last().text).toContain("their Reflective Carapace lets none of them through");
  });

  it("sends it back at its caster on a 6, all of it", async () => {
    await facing("Tarrasque");
    f.dies(6);
    f.d20s(19);
    f.cast("Fire Bolt", [f.walter]);
    expect(f.hp(f.walter)).toBe(200);
    expect(f.hp(f.sam)).toBeLessThan(60);
    expect(f.last().text).toContain("casts Fire Bolt at Walter Brask. Fire Bolt flies back from Walter Brask, at Sam Calloway.");
    expect(JSON.stringify(f.last().dice)).toContain("the spell flies back from Walter Brask at Sam Calloway.");
    f.takeBack();
    expect(f.hp(f.sam)).toBe(60);
    f.dies(6, 4, 4, 4);
    f.cast("Magic Missile", [f.walter]);
    expect(f.hp(f.walter)).toBe(200);
    expect(f.hp(f.sam)).toBe(45);
  });

  it("keeps out the burst of an Ice Knife with the blade of it", async () => {
    await facing("Tarrasque");
    f.dies(3);
    f.d20s(19, 2);
    f.cast("Ice Knife", [f.walter]);
    expect(f.hp(f.walter)).toBe(200);
  });

  it("is no help against a spell that asks for a saving throw", async () => {
    await facing("Tarrasque");
    f.d20s(2);
    f.cast("Fireball", [f.walter], { area: { x: 10, y: 8 } });
    expect(f.hp(f.walter)).toBeLessThan(200);
    expect(JSON.stringify(f.last().dice)).not.toContain("Carapace");
  });
});

describe("a golem", () => {
  it("is given no other shape", async () => {
    await facing("Stone Golem");
    const save = f.cast("Polymorph", [f.walter], { choice: "Frog" }).cast!.results[0]!.save!;
    expect(save).toMatchObject({ dice: [], success: true });
    expect(save.because).toContain("Immutable Form: nothing gives it another shape, and it succeeds without a roll.");
  });
});
