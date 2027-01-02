// Alter Self and Water Breathing (docs/rulebook.md R285), by the words of the two spells.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { srd } from "../../src/server/rulebook/library.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { lungsOf } from "../../src/server/rulebook/water.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import { ALTERS, ALTER_AGAIN, ALTER_SELF, AQUATIC, GROWTHS, LOOKS, alteredOf, altersFrom } from "../../src/shared/rulebook-alter.ts";
import { UNARMED } from "../../src/shared/rulebook-attack.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { spellFight, spellSays, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
const BREATHING = "Water Breathing";

let f: SpellFight;
beforeEach(() => void (f = spellFight([ALTER_SELF, BREATHING, "Freedom of Movement"])));
afterEach(() => f.done());
const again = (choice?: string, by = f.sam) => useFeature(f.t.world, f.storyId, { personId: by, action: `${ACT_ID}${ALTER_AGAIN}`, choice }, quiet);
const button = (by = f.sam) => (usesView(f.t.world, f.storyId).find((u) => u.personId === by)?.actions ?? []).find((a) => a.name === ALTER_AGAIN);
const form = (): string | undefined => alteredOf(lastingNow(f.t.world, f.storyId), f.sam)?.word;
const vitals = (id: number) => vitalsNow(f.t.world, f.storyId, id);

async function stands(ground = "open"): Promise<void> {
  await f.begin(ground);
  f.put(f.sam, 5, 5);
  f.put(f.sarah, 5, 6);
  f.put(f.walter, 6, 5);
}

describe("Alter Self", () => {
  it("is what the book says", () => {
    const text = spellSays("alter-self");
    for (const words of [
      "Choose one of the following options.",
      "you can take a Magic action to replace the option you chose with a different one.",
      "You can breathe underwater and gain a Swim Speed equal to your Speed.",
      "You grow claws (Slashing), fangs (Piercing), horns (Piercing), or hooves (Bludgeoning).",
      "it deals 1d6 damage of the type in parentheses instead of dealing the normal damage for your Unarmed Strike, and you use your spellcasting ability modifier for the attack and damage rolls rather than using Strength.",
      "For the duration, you can take a Magic action to change your appearance in this way again.",
    ])
      expect(text).toContain(words);
    for (const [name, kind] of Object.entries(GROWTHS)) expect(text).toContain(`${name.toLowerCase()} (${kind})`);
    for (const name of [AQUATIC, LOOKS]) expect(text).toContain(name);
  });

  it("has claws strike by the spellcasting ability, 1d6 of their own kind", async () => {
    f.sheet("sam", { scores: { str: 8, dex: 10, con: 10, int: 18, wis: 18, cha: 18 } });
    await stands();
    f.cast(ALTER_SELF, [], { choice: "Claws" });
    expect(form()).toBe("Claws");
    f.next();
    f.until(f.sam);
    f.dies(5);
    const roll = f.hit(f.sam, f.walter, UNARMED);
    expect(roll.attack).toMatchObject({ bonus: 4 + 3, damage: [{ sides: 6, kind: "Slashing", total: 9 }] });
  });

  it("breathes under water and swims as fast as it walks with gills, and not without", async () => {
    await stands();
    f.cast(ALTER_SELF, [], { choice: AQUATIC });
    expect(vitals(f.sam).swim).toBe(30);
    expect(lungsOf(f.t.world, f.storyId, f.sam).water).toBe(true);
    expect(vitals(f.sarah).swim).toBeUndefined();
    expect(lungsOf(f.t.world, f.storyId, f.sarah).water).toBe(false);
  });

  it("takes another option with a Magic action, a different one each time", async () => {
    await stands();
    f.cast(ALTER_SELF, [], { choice: "Fangs" });
    expect(button()?.why).not.toBe("");
    f.next();
    f.until(f.sam);
    expect(button()).toMatchObject({ why: "", asks: [{ kind: "choice", options: [{ id: AQUATIC }, { id: LOOKS }] }] });
    expect(() => again("Claws")).toThrow("Say what it becomes");
    again(AQUATIC);
    expect(form()).toBe(AQUATIC);
    expect(f.last().text).toContain("Sam Calloway sprouts gills and webs between the fingers.");
    expect(f.left(f.sam).actions).toBe(0);
    expect(f.holding(f.sam)).toBe(ALTER_SELF);
    expect(altersFrom(AQUATIC)).toEqual([LOOKS, ...Object.keys(GROWTHS)]);
    // How they look can be changed "in this way again".
    expect(altersFrom(LOOKS)).toEqual(ALTERS);
    f.takeBack();
    expect(form()).toBe("Fangs");
  });

  it("is over when the spell is", async () => {
    await stands();
    f.cast(ALTER_SELF, [], { choice: AQUATIC });
    f.cast(ALTER_SELF, [], { stop: true });
    expect(form()).toBeUndefined();
    expect(vitals(f.sam).swim).toBeUndefined();
    expect(button()).toBeUndefined();
  });
});

describe("Water Breathing", () => {
  it("reaches up to ten, who breathe air as well", async () => {
    expect(spellSays("water-breathing")).toContain("Affected creatures also retain their normal mode of respiration.");
    await stands();
    f.cast(BREATHING, [f.sam, f.sarah]);
    for (const id of [f.sam, f.sarah]) expect(lungsOf(f.t.world, f.storyId, id)).toEqual({ water: true, gills: false, holds: false });
    expect(lungsOf(f.t.world, f.storyId, f.walter).water).toBe(false);
    expect(f.holding(f.sam)).toBe("");
    expect(vitals(f.sam).swim).toBeUndefined();
  });
});

describe("Freedom of Movement", () => {
  it("gives a Swim Speed too", async () => {
    expect(JSON.stringify(srd().section("spells/spell-descriptions/freedom-of-movement")!.section.blocks)).toContain("Swim Speed equal to its Speed");
    await stands();
    f.cast("Freedom of Movement", [f.sarah]);
    expect(vitals(f.sarah).swim).toBe(30);
  });
});
