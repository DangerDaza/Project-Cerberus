// The list the weapons someone has the mastery of are chosen from: what it
// says of each weapon is held against the rule book's own Weapons table, and
// a choice made on the sheet has to be the one a fight goes by.

import { describe, expect, it } from "vitest";
import type { ClassEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { attackFromWeapon } from "../../src/shared/rulebook-attack.ts";
import { levelUp, readCharacter, type Character } from "../../src/shared/rulebook-levels.ts";
import { masteryOf } from "../../src/shared/rulebook-mastery.ts";
import { MASTERY_WORDS } from "../../src/shared/rulebook-picks.ts";
import { plainSheet, type Sheet } from "../../src/shared/rulebook-play.ts";
import { damageWords, firstKinds, handsOf, handsWords, isLight, masteriesChosen, otherProperties, weaponGroups, withMasteries } from "../../src/shared/rulebook-weapon-list.ts";
import { srd } from "../../src/server/rulebook/library.ts";

const weapons = srd().ofKind("weapon") as WeaponEntry[];
const named = (name: string): WeaponEntry => weapons.find((w) => w.name === name)!;
const names = (groups: { weapons: WeaponEntry[] }[]): string[] => groups.flatMap((g) => g.weapons.map((w) => w.name));

describe("what the list says of a weapon", () => {
  it("is its damage, the hands it takes, and whether it is Light", () => {
    expect([damageWords(named("Longsword")), handsWords(named("Longsword")), isLight(named("Longsword"))]).toEqual(["1d8 Slashing, 1d10 in two hands", "One or two", false]);
    expect([damageWords(named("Greatsword")), handsWords(named("Greatsword")), isLight(named("Greatsword"))]).toEqual(["2d6 Slashing", "Two", false]);
    expect([damageWords(named("Dagger")), handsWords(named("Dagger")), isLight(named("Dagger"))]).toEqual(["1d4 Piercing", "One", true]);
    expect(handsWords(named("Lance"))).toBe("Two (unless mounted)");
    expect(otherProperties(named("Dagger"))).toEqual(["Finesse", "Thrown (Range 20/60)"]);
    expect(otherProperties(named("Longsword"))).toEqual([]);
  });
  it("leaves out no property of any weapon, and has words for every mastery", () => {
    for (const w of weapons) {
      const said = otherProperties(w).length + (isLight(w) ? 1 : 0) + (handsOf(w) === "one" ? 0 : 1);
      expect(said, w.name).toBe(w.properties.length);
      expect(MASTERY_WORDS[w.mastery], w.name).toBeTruthy();
    }
  });
});

describe("the list", () => {
  it("has all 38 weapons by the table's kinds, and by name within a kind", () => {
    const groups = weaponGroups(weapons);
    expect(groups.map((g) => [g.category, g.weapons.length])).toEqual([
      ["Simple Melee Weapons", 10],
      ["Simple Ranged Weapons", 4],
      ["Martial Melee Weapons", 18],
      ["Martial Ranged Weapons", 6],
    ]);
    for (const g of groups) expect(g.weapons.map((w) => w.name)).toEqual(g.weapons.map((w) => w.name).sort((a, b) => a.localeCompare(b)));
  });
  it("is narrowed by name, mastery, how a weapon is held, and what a class can choose", () => {
    expect(names(weaponGroups(weapons, { find: " SWORD " }))).toEqual(["Greatsword", "Longsword", "Shortsword"]);
    expect(names(weaponGroups(weapons, { mastery: "Graze" }))).toEqual(["Glaive", "Greatsword"]);
    expect(names(weaponGroups(weapons, { held: "light" }))).toEqual(weaponGroups(weapons).flatMap((g) => g.weapons.filter(isLight).map((w) => w.name)));
    // A Versatile weapon is held either way.
    for (const held of ["one", "two"] as const) expect(names(weaponGroups(weapons, { held }))).toContain("Longsword");
    expect(names(weaponGroups(weapons, { held: "one" }))).not.toContain("Maul");
    expect(names(weaponGroups(weapons, { held: "two" }))).not.toContain("Mace");
    expect(names(weaponGroups(weapons, { among: ["weapon:mace"] }))).toEqual(["Mace"]);
    expect(weaponGroups(weapons, { find: "spoon" })).toEqual([]);
  });
});

describe("choosing on the sheet", () => {
  const paladin: Character = { cls: "class:paladin", level: 1, background: null, species: null, choices: null };
  const attack = (name: string) => attackFromWeapon(named(name), plainSheet(), { proficient: true });
  const sheetOf = (made: { character: Character; attacks: Sheet["attacks"] }): Sheet => ({ ...plainSheet(), ...made });
  const attacks = [attack("Mace"), { ...attack("Longsword"), name: "Longsword +1" }, attack("Flail")];

  it("is what a fight goes by, on a sheet that keeps no choices of the steps", () => {
    expect(firstKinds({ attacks }, 2)).toEqual(["Mace", "Longsword"]);
    const made = withMasteries({ character: paladin, attacks }, ["weapon:longsword", "weapon:flail"], weapons);
    expect(masteriesChosen(made.character)).toEqual(["weapon:longsword", "weapon:flail"]);
    expect(made.attacks.map((a) => masteryOf(sheetOf(made), a))).toEqual([undefined, "Sap", "Sap"]);
    expect(made.attacks[1]!.rider).toBe(`${attacks[1]!.rider} Mastery, Sap: ${MASTERY_WORDS.Sap}`);
    // Saved and read again, it is the same.
    expect(readCharacter(JSON.parse(JSON.stringify(made.character))).character).toEqual(made.character);
    // Changed again: the one taken off leaves nothing behind on its attack.
    const again = withMasteries(made, ["weapon:mace"], weapons);
    expect(again.attacks.map((a) => masteryOf(sheetOf(again), a))).toEqual(["Sap", undefined, undefined]);
    expect(again.attacks[1]).toEqual(attacks[1]);
    // And with none chosen the sheet is as it was.
    expect(withMasteries(again, [], weapons)).toEqual({ character: paladin, attacks });
  });
  it("is kept among the choices of the steps where the sheet has them", () => {
    const choices = { picks: { style: ["defense"], masteries: ["weapon:mace"] } } as unknown as Character["choices"];
    const made = withMasteries({ character: { ...paladin, choices }, attacks }, ["weapon:flail"], weapons);
    expect(made.character.choices!.picks).toEqual({ style: ["defense"], masteries: ["weapon:flail"] });
    expect(made.character).not.toHaveProperty("masteries");
    expect(made.attacks.map((a) => masteryOf(sheetOf(made), a))).toEqual([undefined, undefined, "Sap"]);
  });
  it("stays through a level, which says when it brings one more", () => {
    const fighter = srd().ofKind("class").find((c) => c.id === "class:fighter") as ClassEntry;
    const made = withMasteries({ character: { ...paladin, cls: "class:fighter", level: 3 }, attacks }, ["weapon:mace"], weapons);
    const up = levelUp(sheetOf(made), { cls: fighter, background: null, species: null, book: { armor: [], weapons, spells: [] } }, null, { full: true });
    expect(up.sheet.character).toMatchObject({ level: 4, masteries: ["weapon:mace"] });
    expect(up.left).toContain("Level 4 gives the mastery of 1 more kind of weapon: choose under Weapon Mastery.");
  });
});
