// Magic Weapon (docs/rulebook.md R141): the app makes one nonmagical weapon a magic weapon for an hour, with the
// spell's bonus on its attack rolls and damage rolls, and ends an earlier casting when its caster casts it again.
// Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { Attack, DamagePart } from "../../src/shared/rulebook-attack.ts";
import { givenWords, type Given } from "../../src/shared/rulebook-lasting.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { MAGIC_WEAPON_KEEPS, spellLeaves } from "../../src/shared/rulebook-spell-leaves.ts";
import { MAGIC_WEAPON, ONLY_WEAPON, honedAttack, honedOn, honedWhy, isMagic, isMagicWeapon, magicWeaponBonus, plainWeapons, spelledAttack, weaponFor } from "../../src/shared/rulebook-spell-weapons.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { spellNamed, srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);

const SAM = "Sam Calloway";
const WALTER = "Walter Brask";
const weapon = (name: string, bonus = 5, plus = 3, sides = 8, kind: DamagePart["kind"] = "Slashing", reach: Attack["reach"] = "melee"): Attack => ({ name, reach, span: reach === "melee" ? "reach 5 ft." : "range 80/320 ft.", bonus, damage: [{ count: 1, sides, plus, kind }], rider: "" });
const honed = (personId: number, word: string, amount: number, by = 1): Given => ({ what: "honed", personId, who: "Sarah", by, source: MAGIC_WEAPON, until: "fight", minutes: 60, amount, word, alone: true });

describe("what the book says", () => {
  it("has the spell make a nonmagical weapon a magic weapon with a bonus to its attack rolls and damage rolls", () => {
    const said = words("spells/spell-descriptions/magic-weapon");
    expect(said).toContain("You touch a nonmagical weapon. Until the spell ends, that weapon becomes a magic weapon with a +1 bonus to attack rolls and damage rolls. The spell ends early if you cast it again.");
    expect(said).toContain("The bonus increases to +2 with a level 3\u20135 spell slot. The bonus increases to +3 with a level 6+ spell slot.");
    expect(spellNamed(MAGIC_WEAPON)).toMatchObject({ level: 2, castingTime: "Bonus Action", range: "Touch", duration: "1 hour", concentration: false });
  });

  it("has the same spell cast twice not add up", () => {
    expect(words("spells/casting-spells/effects/combining-spell-effects")).toContain("the most potent effect\u2014such as the highest bonus\u2014from those castings applies while their durations overlap");
  });
});

describe("the rules by themselves", () => {
  it("knows the spell by its name", () => {
    expect(isMagicWeapon("Magic Weapon")).toBe(true);
    expect(isMagicWeapon("Elemental Weapon")).toBe(false);
  });

  it("gives +1, +2 with a level 3 to 5 spell slot and +3 with a level 6 or higher one", () => {
    expect([2, 3, 4, 5, 6, 7, 8, 9].map(magicWeaponBonus)).toEqual([1, 2, 2, 2, 3, 3, 3, 3]);
  });

  it("takes a bonus written in a weapon's name as the sign of a magic weapon", () => {
    expect(isMagic({ name: "Longsword" })).toBe(false);
    expect(isMagic({ name: "Longsword (two hands)" })).toBe(false);
    expect(isMagic({ name: "Longsword +1" })).toBe(true);
    expect(isMagic({ name: "Dagger +2 (thrown)" })).toBe(true);
  });

  it("lists somebody's nonmagical weapons by the book's names, each once: a fist or a bite is none", () => {
    const attacks = [{ name: "Longsword" }, { name: "Longsword (two hands)" }, { name: "Bite" }, { name: "Shortbow +1" }, { name: "Dagger" }, { name: "Unarmed Strike" }];
    expect(plainWeapons(attacks)).toEqual(["Longsword", "Dagger"]);
    expect(plainWeapons([{ name: "Claw" }, { name: "Fists" }])).toEqual([]);
  });

  it("settles which weapon it is on: the one named, or the only one they have", () => {
    const two = [{ name: "Dagger" }, { name: "Shortbow" }, { name: "Mace +1" }];
    expect(weaponFor("Sarah", [{ name: "Longsword" }, { name: "Fists" }], "")).toEqual({ weapon: "Longsword" });
    expect(weaponFor("Sarah", two, "shortbow")).toEqual({ weapon: "Shortbow" });
    expect(weaponFor("Sarah", two, "")).toEqual({ problem: "Say which weapon of Sarah's Magic Weapon is on: Dagger, Shortbow." });
    expect(weaponFor("Sarah", two, "Longsword")).toEqual({ problem: "Sarah has no Longsword. Magic Weapon is for one of theirs: Dagger, Shortbow." });
    // "You touch a nonmagical weapon."
    expect(weaponFor("Sarah", two, "Mace")).toEqual({ problem: "Sarah's Mace +1 is a magic weapon already, and Magic Weapon is for a nonmagical weapon." });
    expect(weaponFor("Sarah", [{ name: "Mace +1" }, { name: "Bite" }], "")).toEqual({ problem: "Sarah has no nonmagical weapon for Magic Weapon to be on." });
    expect(weaponFor("Sarah", [{ name: "Bite" }], "Longsword")).toEqual({ problem: "Sarah has no nonmagical weapon for Magic Weapon to be on." });
  });

  it("finds the Magic Weapon on the weapon an attack is made with, and takes the highest of two", () => {
    const on = [honed(7, "Longsword", 1), honed(8, "Dagger", 2)];
    expect(honedOn(on, 7, { name: "Longsword" })).toBe(1);
    expect(honedOn(on, 7, { name: "Longsword (two hands)" })).toBe(1);
    expect(honedOn(on, 7, { name: "Dagger" })).toBe(0);
    expect(honedOn(on, 8, { name: "Longsword" })).toBe(0);
    expect(honedOn(on, 7, { name: "Fists" })).toBe(0);
    // A weapon that is magic already is another weapon than the one the spell is on.
    expect(honedOn(on, 7, { name: "Longsword +1" })).toBe(0);
    // "the most potent effect ... from those castings applies"
    expect(honedOn([...on, honed(7, "Longsword", 3, 2)], 7, { name: "Longsword" })).toBe(3);
  });

  it("adds the bonus to the attack roll and to the weapon's own damage roll", () => {
    const flaming: Pick<Attack, "bonus" | "damage"> = { bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }, { count: 1, sides: 6, plus: 0, kind: "Fire" }] };
    expect(honedAttack(flaming, 2)).toEqual({ bonus: 7, damage: [{ count: 1, sides: 8, plus: 5, kind: "Slashing" }, { count: 1, sides: 6, plus: 0, kind: "Fire" }] });
    expect(honedWhy(2)).toBe("Magic Weapon: +2 to the attack roll and the damage roll.");
  });

  it("is part of an attack as a spell has it made, beside Shillelagh", () => {
    const sheet = { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10 }, casting: { ability: "wis", level: 1 }, character: null } as never;
    const staff = weapon("Quarterstaff", 2, 0, 6, "Bludgeoning");
    const plain = spelledAttack(sheet, staff, "melee", { trueStrike: false, cudgel: false });
    expect(plain).toMatchObject({ bonus: 2, why: [] });
    const made = spelledAttack(sheet, staff, "melee", { trueStrike: false, cudgel: false, honed: 1 });
    expect(made).toMatchObject({ bonus: 3, damage: [{ count: 1, sides: 6, plus: 1 }], why: ["Magic Weapon: +1 to the attack roll and the damage roll."] });
    const both = spelledAttack(sheet, staff, "melee", { trueStrike: false, cudgel: true, honed: 1 });
    expect(both).toMatchObject({ bonus: 6, damage: [{ count: 1, sides: 8, plus: 4 }] });
    expect(both.why.at(-1)).toBe("Magic Weapon: +1 to the attack roll and the damage roll.");
  });

  it("is on the list of what spells leave: one weapon, for an hour", () => {
    expect(spellLeaves(MAGIC_WEAPON)).toMatchObject({ on: "target", most: 1, leaves: [{ what: "honed", until: "fight", minutes: 60 }], says: MAGIC_WEAPON_KEEPS });
  });

  it("says what it is in a sentence and on a fighter's card", () => {
    expect(givenWords(honed(7, "Longsword", 2))).toContain("Sarah's Longsword is a magic weapon, with +2 to its attack rolls and damage rolls");
    expect(givenShort(honed(7, "Longsword", 2))).toBe("magic Longsword, +2");
  });
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  const sam = (): number => personId(t.world, SAM);
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, WALTER);
  const fists = weapon("Fists", 5, 2, 4, "Bludgeoning");
  const vitals = (initiative: number) => ({ hpMax: 40, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true });
  const casting = (level = 5, slots = [4, 3, 2]) => ({ ability: "wis", level, slots, pact: null, dc: null, attack: null, spells: [{ name: MAGIC_WEAPON, per: 0, asLevel: 0 }] });

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  /**
   * Sam casts and has a Longsword and their fists; Sarah casts too, and has a Dagger and a Shortbow; Walter has a
   * Mace that is magic already, and his fists.
   */
  async function ready(more: { level?: number; slots?: number[] } = {}): Promise<number> {
    setSheet(t.world, sam(), { vitals: vitals(9), attacks: [weapon("Longsword"), weapon("Longsword (two hands)", 5, 3, 10), fists], casting: casting(more.level, more.slots) } as never);
    setSheet(t.world, sarah(), { vitals: vitals(5), attacks: [weapon("Dagger", 4, 2, 4, "Piercing"), weapon("Shortbow", 4, 2, 6, "Piercing", "ranged")], casting: casting() } as never);
    setSheet(t.world, walter(), { vitals: vitals(1), attacks: [weapon("Mace +1", 6, 4, 6, "Bludgeoning"), fists] } as never);
    return startStory(t, ["Sarah", WALTER]);
  }
  const cast = (storyId: number, targets: number[], more: Record<string, unknown> = {}, by = sam()): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: MAGIC_WEAPON, targets, ...more }, quiet);
  const strike = (storyId: number, by: number, at: number, attack: string, how: "melee" | "ranged" = "melee"): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, how }, quiet);
  /** The attack's bonus, and what its own damage came to: the die is always 2. */
  const made = (roll: DiceRoll): [number, number] => [roll.attack!.bonus, roll.attack!.damage[0]!.total];
  const lines = (storyId: number): number => t.world.listMessages(storyId).length;
  const mine = (storyId: number, who = sam()) => castingView(t.world, storyId).find((c) => c.personId === who)!;
  const slotsLeft = (storyId: number, who = sam()): number[] => mine(storyId, who).slots.map((s) => s.left);
  const on = (storyId: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.what === "honed");
  const fight = (storyId: number, ground?: string): void => {
    fightDo(t.world, storyId, { do: "start", ...(ground ? { ground } : {}), fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] } as never, quiet);
  };
  const next = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "next" }, quiet);
  };
  const until = (storyId: number, who: number): void => {
    for (let i = 0; i < 6 && fightNow(t.world, storyId)!.turn !== who; i++) next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(who);
  };

  it("cast on nobody, it is on its caster's only nonmagical weapon: +1 to its attack rolls and damage rolls", async () => {
    const storyId = await ready();
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([5, 5]);
    const roll = cast(storyId, []);
    expect(roll.gives).toEqual([expect.objectContaining({ what: "honed", personId: sam(), by: sam(), source: MAGIC_WEAPON, word: "Longsword", amount: 1, minutes: 60, alone: true })]);
    expect(slotsLeft(storyId)).toEqual([4, 2, 2]);
    expect(t.world.listMessages(storyId).at(-1)!.text).toBe("Spell. Sam Calloway casts Magic Weapon, on their Longsword.");
    expect(roll.cast).toMatchObject({ spell: MAGIC_WEAPON, slot: 2, choice: "Longsword" });
    const blow = strike(storyId, sam(), walter(), "Longsword");
    expect(made(blow)).toEqual([6, 6]);
    expect(blow.attack!.because).toContain("Magic Weapon: +1 to the attack roll and the damage roll.");
    // The same weapon held in two hands is that weapon still; their fists are no weapon.
    expect(made(strike(storyId, sam(), walter(), "Longsword (two hands)"))).toEqual([6, 6]);
    const punch = strike(storyId, sam(), walter(), "Fists");
    expect(made(punch)).toEqual([5, 4]);
    expect(punch.attack!.because).not.toContain("Magic Weapon: +1 to the attack roll and the damage roll.");
  });

  it("the bonus is +2 with a level 3 spell slot and +3 with a level 6 one", async () => {
    const storyId = await ready({ level: 11, slots: [4, 3, 3, 3, 2, 1] });
    cast(storyId, [], { slot: 3 });
    expect(on(storyId)).toMatchObject([{ amount: 2 }]);
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([7, 7]);
    cast(storyId, [], { slot: 6 });
    expect(on(storyId)).toMatchObject([{ amount: 3 }]);
    const blow = strike(storyId, sam(), walter(), "Longsword");
    expect(made(blow)).toEqual([8, 8]);
    expect(blow.attack!.because).toContain("Magic Weapon: +3 to the attack roll and the damage roll.");
  });

  it("cast on somebody with two weapons, it has to be said which, before anything is spent", async () => {
    const storyId = await ready();
    const before = lines(storyId);
    expect(() => cast(storyId, [sarah()])).toThrow("Say which weapon of Sarah's Magic Weapon is on: Dagger, Shortbow.");
    expect(() => cast(storyId, [sarah()], { choice: "Longsword" })).toThrow("Sarah has no Longsword. Magic Weapon is for one of theirs: Dagger, Shortbow.");
    expect(lines(storyId)).toBe(before);
    expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
    cast(storyId, [sarah()], { choice: "Shortbow" });
    expect(t.world.listMessages(storyId).at(-1)!.text).toBe("Spell. Sam Calloway casts Magic Weapon at Sarah, on their Shortbow.");
    expect(on(storyId)).toMatchObject([{ personId: sarah(), by: sam(), word: "Shortbow", amount: 1 }]);
    expect(made(strike(storyId, sarah(), walter(), "Shortbow", "ranged"))).toEqual([5, 5]);
    expect(made(strike(storyId, sarah(), walter(), "Dagger"))).toEqual([4, 4]);
    // It is Sarah's weapon that is magic, not Sam's.
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([5, 5]);
  });

  it("is for one creature's weapon", async () => {
    const storyId = await ready();
    expect(() => cast(storyId, [sam(), sarah()])).toThrow("Magic Weapon is for one creature.");
    expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
  });

  it("is not cast on a weapon that is magic already, nor on somebody with no weapon", async () => {
    const storyId = await ready();
    expect(() => cast(storyId, [walter()])).toThrow("Walter Brask has no nonmagical weapon for Magic Weapon to be on.");
    expect(() => cast(storyId, [walter()], { choice: "Mace" })).toThrow("Walter Brask's Mace +1 is a magic weapon already, and Magic Weapon is for a nonmagical weapon.");
    expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
    expect(on(storyId)).toEqual([]);
  });

  it("cast again by the same caster, the first one ends: outside a fight", async () => {
    const storyId = await ready();
    cast(storyId, []);
    cast(storyId, [sarah()], { choice: "Dagger" });
    expect(on(storyId)).toMatchObject([{ personId: sarah(), word: "Dagger" }]);
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([5, 5]);
    expect(made(strike(storyId, sarah(), walter(), "Dagger"))).toEqual([5, 5]);
    // And on another weapon of the same wielder.
    cast(storyId, [sarah()], { choice: "Shortbow" });
    expect(on(storyId)).toMatchObject([{ personId: sarah(), word: "Shortbow" }]);
    expect(made(strike(storyId, sarah(), walter(), "Dagger"))).toEqual([4, 4]);
  });

  it("cast again by the same caster, the first one ends: in a fight", async () => {
    const storyId = await ready();
    fight(storyId);
    until(storyId, sam());
    const first = cast(storyId, []);
    expect(first.spends?.costs).toEqual(["bonus", "slot"]);
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([6, 6]);
    next(storyId);
    until(storyId, sam());
    cast(storyId, [sarah()], { choice: "Dagger" });
    expect(on(storyId)).toMatchObject([{ personId: sarah(), word: "Dagger" }]);
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([5, 5]);
  });

  it("another caster's Magic Weapon is their own: it ends nobody else's, and two on one weapon do not add up", async () => {
    const storyId = await ready();
    cast(storyId, []);
    cast(storyId, [], { choice: "Dagger" }, sarah());
    expect(on(storyId)).toHaveLength(2);
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([6, 6]);
    expect(made(strike(storyId, sarah(), walter(), "Dagger"))).toEqual([5, 5]);
    // Sarah casts it on Sam's Longsword with a level 3 spell slot: the higher bonus counts, +2 and not +3.
    cast(storyId, [sam()], { slot: 3 }, sarah());
    expect(on(storyId).map((g) => [g.by, g.personId, g.word, g.amount])).toEqual([
      [sam(), sam(), "Longsword", 1],
      [sarah(), sam(), "Longsword", 2],
    ]);
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([7, 7]);
    // Hers on her Dagger ended as she cast it again.
    expect(made(strike(storyId, sarah(), walter(), "Dagger"))).toEqual([4, 4]);
  });

  it("lasts past the fight it was cast in, and an hour of rest ends it", async () => {
    const storyId = await ready();
    fight(storyId);
    until(storyId, sam());
    cast(storyId, []);
    fightDo(t.world, storyId, { do: "end" }, quiet);
    expect(on(storyId)).toMatchObject([{ personId: sam(), word: "Longsword" }]);
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([6, 6]);
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(on(storyId)).toEqual([]);
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([5, 5]);
  });

  it("asks no Concentration: its caster going down ends nothing", async () => {
    const storyId = await ready();
    expect(cast(storyId, [sarah()], { choice: "Dagger" }).cast).toMatchObject({ concentration: false });
    changeHitPoints(t.world, storyId, { personId: sam(), action: "damage", amount: 40, kind: "Fire" }, quiet);
    expect(standingIn(t.world, storyId, sam()).standing.hp).toBe(0);
    expect(on(storyId)).toMatchObject([{ personId: sarah(), word: "Dagger" }]);
    expect(made(strike(storyId, sarah(), walter(), "Dagger"))).toEqual([5, 5]);
  });

  it("taken back, the weapon is as it was and the spell slot is theirs again", async () => {
    const storyId = await ready();
    cast(storyId, []);
    t.play.undo(t.world, storyId);
    expect(on(storyId)).toEqual([]);
    expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
    expect(made(strike(storyId, sam(), walter(), "Longsword"))).toEqual([5, 5]);
  });

  it("only cast, with nothing rolled, the app keeps nothing and asks for no weapon", async () => {
    const storyId = await ready();
    cast(storyId, [sarah()], { plain: true });
    expect(on(storyId)).toEqual([]);
    expect(slotsLeft(storyId)).toEqual([4, 2, 2]);
  });

  it("a Critical Hit doubles the weapon's dice and not the bonus", async () => {
    const storyId = await ready();
    cast(storyId, []);
    bookDice.d20 = () => 20;
    const blow = strike(storyId, sam(), walter(), "Longsword");
    expect(blow.attack).toMatchObject({ crit: true, bonus: 6 });
    // 2d8 of 2 each, + 3 + 1.
    expect(blow.attack!.damage[0]!.total).toBe(8);
  });

  it("the form offers the nonmagical weapons of everybody in the scene, and none has to be said for an only one", async () => {
    const storyId = await ready();
    const spell = mine(storyId).spells.find((s) => s.name === MAGIC_WEAPON)!;
    expect(spell.choice).toEqual({ what: "weapon", options: ["Dagger", "Longsword", "Shortbow"], none: ONLY_WEAPON });
    expect(spell.most).toBe(1);
    expect(spell.named).toBeUndefined();
    expect(spell.keeps).toContain(MAGIC_WEAPON_KEEPS);
    expect(spell.keeps).toContain("It is kept outside a fight too");
  });

  describe("on a map", () => {
    /** A fight on the open ground, with Sam at 9,11 and Sarah where the test puts her. */
    function begin(storyId: number, at: Square): void {
      fight(storyId, "open");
      const stands = [
        { personId: sam(), size: "medium" as const, x: 9, y: 11 },
        { personId: sarah(), size: "medium" as const, ...at },
        { personId: walter(), size: "medium" as const, x: 2, y: 2 },
      ];
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands } };
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
      until(storyId, sam());
    }

    it("it is a spell of touch: the weapon's wielder has to be within 5 feet", async () => {
      const storyId = await ready();
      begin(storyId, { x: 9, y: 9 });
      expect(() => cast(storyId, [sarah()], { choice: "Dagger" })).toThrow("Sarah is 10 feet away, and this spell reaches 5 feet. Walk nearer first.");
      expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
      // Their own weapon is in their hand.
      cast(storyId, []);
      expect(on(storyId)).toMatchObject([{ personId: sam(), word: "Longsword" }]);
    });

    it("and beside them it is cast", async () => {
      const storyId = await ready();
      begin(storyId, { x: 9, y: 10 });
      cast(storyId, [sarah()], { choice: "Dagger" });
      expect(on(storyId)).toMatchObject([{ personId: sarah(), word: "Dagger" }]);
    });
  });
});
