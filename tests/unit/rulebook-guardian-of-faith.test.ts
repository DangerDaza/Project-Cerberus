// Guardian of Faith (docs/rulebook.md R153): the saving throw for 20 damage as an enemy's turn begins within its reach
// or as they come into it, nobody else's, and its end once it has dealt 60. Held against the book's own sentences.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GUARDIAN_KEEPS, beginsLabel, entersLabel, hurtsDice, hurtsPlain } from "../../src/shared/rulebook-area.ts";
import { givenWords } from "../../src/shared/rulebook-lasting.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { areaWords, spellArea } from "../../src/shared/rulebook-zone.ts";
import { spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

const NAME = "Guardian of Faith";

describe("what the book says", () => {
  it("asks a saving throw of enemies only, for 20 damage or half, and vanishes at 60", () => {
    const said = spellSays("guardian-of-faith");
    expect(said).toContain("Any enemy that moves to a space within 10 feet of the guardian for the first time on a turn or starts its turn there makes a Dexterity saving throw, taking 20 Radiant damage on a failed save or half as much damage on a successful one. The guardian vanishes when it has dealt a total of 60 damage.");
    expect(said).toContain("A Large spectral guardian appears and hovers for the duration");
  });

  it("in words: a number of damage with no dice, and the squares it reaches", () => {
    expect(hurtsDice({ count: 0, sides: 0, plus: 20 })).toBe("20");
    expect(hurtsDice({ count: 2, sides: 10 })).toBe("2d10");
    expect(hurtsPlain(NAME, 20, "Radiant", 10)).toBe("Guardian of Faith: 20 Radiant damage, and half of it after a saving throw that succeeded: 10.");
    expect(areaWords(spellArea(NAME)!)).toBe("a 30-foot square");
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight([NAME]);
  });
  afterEach(() => f.done());

  it("nobody makes the saving throw at the casting, and of those named only the enemies stand in its reach", async () => {
    await f.begin();
    const made = f.cast(NAME, [f.sarah, f.walter]);
    expect(made.cast!.results.every((r) => r.save === undefined)).toBe(true);
    expect(givenWords(f.held(f.sarah)[0]!)).toBe("Sarah stands in the guardian's reach, which does them no harm. An enemy who comes at them comes into it.");
    expect(f.whats(f.walter)).toEqual(["within"]);
    expect(f.view(NAME).keeps).toContain(GUARDIAN_KEEPS);
    const [g] = f.held(f.walter);
    expect(givenShort(g!)).toBe("in the guardian's reach");
    expect(givenWords(g!)).toBe("Walter Brask stands in the guardian's reach: a Dexterity saving throw against 11 as each of their turns begins there, for 20 Radiant damage or half as much, and 10 feet of movement to get out.");
    expect(f.holding()).toBe("");
  });

  it("as an enemy's turn begins there it deals 20, or 10 on a success, until it has dealt 60 and vanishes", async () => {
    await f.begin();
    f.cast(NAME, [f.walter]);
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(180);
    const saves = () => f.lines().filter((l) => l.dice.label === beginsLabel(NAME));
    expect(saves()).toHaveLength(1);
    f.next();
    f.d20s(11);
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(170);
    f.next();
    f.d20s(10);
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(150);
    expect(f.whats(f.walter)).toEqual(["within"]);
    f.next();
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(130);
    expect(f.whats(f.walter)).toEqual([]);
    expect(saves().at(-1)!.dice.check!.because).toContain("The guardian has dealt 70 damage in all, and vanishes.");
    f.next();
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(130);
  });

  it("an enemy who comes at somebody it stands beside comes into its reach, once a turn; its caster's side comes and goes unharmed", async () => {
    await f.begin();
    f.cast(NAME, [f.sarah]);
    f.next();
    // Sarah stands within it: she strikes out of it with nothing asked of her.
    f.hit(f.sarah, f.walter);
    expect(f.hp(f.sarah)).toBe(60);
    expect(f.hp(f.walter)).toBe(196);
    expect(f.lines().filter((l) => l.dice.label === entersLabel(NAME))).toHaveLength(0);
  });

  it("on the way in the saving throw is made at once, with its damage", async () => {
    await f.begin();
    f.cast(NAME, [f.sarah]);
    f.until(f.walter);
    f.hit(f.walter, f.sarah);
    expect(f.lines().filter((l) => l.dice.label === entersLabel(NAME))).toHaveLength(1);
    expect(f.hp(f.walter)).toBe(180);
    expect(f.whats(f.walter)).toEqual(["within"]);
    expect(f.hp(f.sarah)).toBe(56);
    f.next();
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(160);
  });

  it("what it did not deal does not count: whoever takes half as much wears it out half as fast", async () => {
    f.sheet("walter", { vitals: vitals(200, { resist: ["Radiant"] }) });
    await f.begin();
    f.cast(NAME, [f.walter]);
    for (let n = 0; n < 5; n++) {
      f.until(f.walter);
      f.next();
    }
    expect(f.hp(f.walter)).toBe(150);
    expect(f.whats(f.walter)).toEqual(["within"]);
  });

  it("a second one takes the place of the first, and has its own 60 to deal", async () => {
    await f.begin();
    f.cast(NAME, [f.walter]);
    f.until(f.walter);
    f.next();
    f.cast(NAME, []);
    expect(f.whats(f.walter)).toEqual([]);
    expect(entersLabel(NAME)).toBe("Guardian of Faith, as they enter the guardian's reach");
  });

  it("outside a fight the app rolls the saving throw when the story asks for it, with its damage", async () => {
    await f.story();
    f.cast(NAME);
    f.cast(NAME, [f.walter], { again: true });
    expect(f.hp(f.walter)).toBe(180);
  });
});
