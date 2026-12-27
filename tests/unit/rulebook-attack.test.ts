// Attacks, the Full way. Every rule the code follows is held against a
// sentence of the book, and the reader of stat block attacks against every
// attack the book prints.

import { bestOf, holds, readMultiattack } from "../../src/shared/rulebook-multiattack.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { ConditionInput } from "../../src/shared/rules.ts";
import {
  ATTACKS_MOST,
  ATTACK_EFFECTS,
  COVER_AC,
  PLAIN_ATTACK,
  UNARMED,
  attackFromWeapon,
  attackLine,
  attackWords,
  attacksFromStatBlock,
  attacksOf,
  averageOf,
  conditionsFor,
  damageNumbers,
  damageTaken,
  damageWords,
  planAttack,
  readAttacks,
  readDice,
  rollDamage,
  throwAttack,
  unarmedStrike,
  weaponAbility,
  type Attack,
  type AttackInput,
} from "../../src/shared/rulebook-attack.ts";
import { freshStanding, type Standing } from "../../src/shared/rulebook-full.ts";
import { BOOK_CONDITIONS, BOOK_EFFECTS, plainSheet, type Sheet } from "../../src/shared/rulebook-play.ts";
import type { CreatureEntry, RuleStatBlock, WeaponEntry } from "../../src/shared/rulebook.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { bookEvents, bookPartFull, changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, checkSheet, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const creatures = book.ofKind("creature") as CreatureEntry[];
const weapons = book.ofKind("weapon") as WeaponEntry[];
function fail(what: string): never {
  throw new Error(`The rule book has ${what}.`);
}
const blockOf = (name: string): RuleStatBlock => {
  const entry = creatures.find((c) => c.name === name) ?? fail(`no stat block ${name}`);
  return book.entry(entry.id)?.statBlock ?? fail(`no printed stat block for ${name}`);
};
const weapon = (name: string): WeaponEntry => weapons.find((w) => w.name === name) ?? fail(`no weapon ${name}`);
const words = (id: string): string => {
  const view = book.section(id);
  if (!view) throw new Error(`The rule book has no section ${id}.`);
  return JSON.stringify(view.section.blocks).replace(/\u2019/g, "'");
};
const glossary = (name: string): string => words(`rules-glossary/rules-definitions/${name}`);
const attackOf = (creature: string, name: string): Attack => attacksFromStatBlock(blockOf(creature)).attacks.find((a) => a.name === name) ?? fail(`no attack ${name} on ${creature}`);

/** A sheet with these scores and a Proficiency Bonus of +2. */
const sheetWith = (scores: Partial<Sheet["scores"]>, proficiency = 2): Sheet => ({ ...plainSheet(), scores: { ...plainSheet().scores, ...scores }, proficiency });
const sword: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
const bow: Attack = { name: "Shortbow", reach: "ranged", span: "range 80/320 ft.", bonus: 4, damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }], rider: "" };
const plan = (attack: Attack, more: Partial<AttackInput> = {}, own: string[] = [], theirs: string[] = [], ac = 13) =>
  planAttack(attack, own, theirs, ac, { ...PLAIN_ATTACK, how: attack.reach === "ranged" ? "ranged" : "melee", close: attack.reach !== "ranged", ...more });
/** A d20 that falls as told, one number after another. */
const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

describe("an attack roll, by the book", () => {
  it("hits when it equals or exceeds the Armor Class", () => {
    expect(words("playing-the-game/d20-tests/attack-rolls")).toContain("An attack roll hits if the roll equals or exceeds the target's Armor Class");
    expect(throwAttack(plan(sword), falls(8))).toEqual({ dice: [8], used: 8, total: 13, hit: true, crit: false, notes: [] });
    expect(throwAttack(plan(sword), falls(7))).toMatchObject({ total: 12, hit: false, crit: false });
  });

  it("hits on a 20 whatever the Armor Class, as a Critical Hit, and misses on a 1 whatever the bonus", () => {
    const text = words("playing-the-game/d20-tests/attack-rolls/rolling-20-or-1");
    expect(text).toMatch(/roll a 20 on the d20[^.]*the attack hits regardless of any modifiers or the target's AC/);
    expect(text).toMatch(/roll a 1 on the d20[^.]*the attack misses regardless of any modifiers or the target's AC/);
    expect(glossary("critical-hit")).toContain("If you roll a 20 on the d20 for an attack roll, you score a Critical Hit");
    expect(throwAttack(plan(sword, {}, [], [], 40), falls(20))).toMatchObject({ hit: true, crit: true });
    expect(throwAttack(plan({ ...sword, bonus: 30 }, {}, [], [], 5), falls(1))).toMatchObject({ total: 31, hit: false, crit: false });
    // A 19 is no Critical Hit, however far over it goes.
    expect(throwAttack(plan(sword), falls(19))).toMatchObject({ hit: true, crit: false });
  });

  it("adds what cover gives to the Armor Class, and makes no attack through total cover", () => {
    const text = words("playing-the-game/combat/cover");
    expect(text).toContain("+2 bonus to AC and Dexterity saving throws");
    expect(text).toContain("+5 bonus to AC and Dexterity saving throws");
    expect(text).toMatch(/Can.t be targeted directly/);
    expect(COVER_AC).toEqual({ none: 0, half: 2, "three-quarters": 5, total: 0 });
    expect(plan(sword, { cover: "half" }).ac).toBe(15);
    expect(plan(sword, { cover: "three-quarters" }).ac).toBe(18);
    expect(throwAttack(plan(sword, { cover: "half" }), falls(9))).toMatchObject({ total: 14, hit: false });
    const none = plan(sword, { cover: "total" });
    expect(none.cannot).toMatch(/total cover/);
    expect(throwAttack(none, falls(20))).toEqual({ dice: [], used: 0, total: 0, hit: false, crit: false, notes: [] });
  });

  it("rolls two dice with Advantage or Disadvantage, and one when there is some of each", () => {
    expect(throwAttack(plan(sword, { advantage: true }), falls(3, 17))).toMatchObject({ dice: [3, 17], used: 17, hit: true });
    expect(throwAttack(plan(sword, { disadvantage: true }), falls(3, 17))).toMatchObject({ dice: [3, 17], used: 3, hit: false });
    const both = plan(sword, { advantage: true }, ["Poisoned", "Prone"]);
    expect(both.mode).toBe("normal");
    expect(both.because).toContain("Advantage and Disadvantage cancel: one die.");
    expect(throwAttack(both, falls(3, 17)).dice).toEqual([3]);
  });

  it("is harder from a distance: beyond normal range, and with an enemy beside them", () => {
    expect(words("equipment/weapons/properties/range")).toContain("When attacking a target beyond normal range, you have Disadvantage on the attack roll");
    expect(words("playing-the-game/combat/ranged-attacks/ranged-attacks-in-close-combat")).toContain(
      "you have Disadvantage on the roll if you are within 5 feet of an enemy who can see you and doesn't have the Incapacitated condition",
    );
    expect(plan(bow).mode).toBe("normal");
    expect(plan(bow, { longRange: true }).mode).toBe("disadvantage");
    expect(plan(bow, { crowded: true }).mode).toBe("disadvantage");
    // Beside the target itself, unless the target cannot act or cannot see them.
    expect(plan(bow, { close: true }).mode).toBe("disadvantage");
    expect(plan(bow, { close: true }, [], ["Stunned"]).mode).toBe("advantage");
    expect(plan(bow, { close: true }, [], ["Blinded"]).mode).toBe("advantage");
    expect(plan(bow, { close: true }, ["Invisible"]).mode).toBe("advantage");
    // None of this touches a blow by hand.
    expect(plan(sword, { longRange: true, crowded: true }).mode).toBe("normal");
  });

  it("takes two off the roll for each level of Exhaustion", () => {
    expect(glossary("exhaustion-condition")).toContain("When you make a D20 Test, the roll is reduced by 2 times your Exhaustion level");
    const tired = plan(sword, {}, ["Exhaustion 3"]);
    expect(tired.penalty).toBe(6);
    expect(throwAttack(tired, falls(13))).toMatchObject({ total: 12, hit: false });
    expect(throwAttack(tired, falls(14))).toMatchObject({ total: 13, hit: true });
  });
});

describe("what each of the book's conditions does to an attack", () => {
  it("has all fifteen, and only those", () => {
    expect(Object.keys(ATTACK_EFFECTS).sort()).toEqual(Object.keys(BOOK_EFFECTS).sort());
    expect(Object.keys(ATTACK_EFFECTS).sort()).toEqual(BOOK_CONDITIONS.map((c) => c.name.toLowerCase()).sort());
  });

  it("says of each what its own sentences in the book say", () => {
    for (const [key, effect] of Object.entries(ATTACK_EFFECTS)) {
      const text = glossary(`${key}-condition`);
      const expected: Record<string, unknown> = {};
      if (/your attack rolls have Advantage/.test(text)) expected.own = "advantage";
      if (/your attack rolls have Disadvantage|You have Disadvantage on attack rolls(?: and ability checks)?\./.test(text)) expected.own = "disadvantage";
      if (/Disadvantage on ability checks and attack rolls while the source of fear is within line of sight/.test(text)) expected.own = "disadvantage-in-sight";
      if (/Disadvantage on attack rolls against any target other than the grappler/.test(text)) expected.own = "disadvantage-on-others";
      if (/You can't take any action/.test(text) || /You have the Incapacitated/.test(text)) expected.noAction = true;
      if (/Attack rolls against you have Advantage/.test(text)) expected.against = "advantage";
      if (/Attack rolls against you have Disadvantage/.test(text)) expected.against = "disadvantage";
      if (/An attack roll against you has Advantage if the attacker is within 5 feet of you\. Otherwise, that attack roll has Disadvantage/.test(text)) expected.against = "prone";
      if (/Any attack roll that hits you is a Critical Hit if the attacker is within 5 feet of you/.test(text)) expected.critClose = true;
      if (/You can't see/.test(text)) expected.blind = true;
      if (/You have the Incapacitated and Prone conditions/.test(text)) expected.prone = true;
      expect(effect, key).toEqual(expected);
    }
  });

  it("gives the attacker Disadvantage when they are Blinded, Poisoned, Prone or Restrained, and Advantage when Invisible", () => {
    for (const name of ["Blinded", "Poisoned", "Prone", "Restrained"]) expect(plan(sword, {}, [name]).mode, name).toBe("disadvantage");
    expect(plan(sword, {}, ["Invisible"]).mode).toBe("advantage");
    // A condition that is none of the book's moves nothing.
    expect(plan(sword, {}, ["Furious", "In love"])).toMatchObject({ mode: "normal", because: [] });
  });

  it("counts fear only while what they fear is in sight, and a hold only against others", () => {
    expect(plan(sword, {}, ["Frightened"]).mode).toBe("disadvantage");
    expect(plan(sword, { fearOutOfSight: true }, ["Frightened"]).mode).toBe("normal");
    expect(plan(sword, {}, ["Grappled"]).mode).toBe("disadvantage");
    expect(plan(sword, { onGrappler: true }, ["Grappled"]).mode).toBe("normal");
  });

  it("lets nobody attack who cannot act", () => {
    for (const name of ["Incapacitated", "Paralyzed", "Petrified", "Stunned", "Unconscious"]) {
      const none = plan(sword, {}, [name]);
      expect(none.cannot, name).toBe(`${name}: they cannot act, so they cannot attack.`);
      expect(throwAttack(none, falls(20)).hit).toBe(false);
    }
  });

  it("gives Advantage against someone Blinded, Paralyzed, Petrified, Restrained, Stunned or Unconscious, and Disadvantage against someone Invisible", () => {
    for (const name of ["Blinded", "Paralyzed", "Petrified", "Restrained", "Stunned", "Unconscious"]) expect(plan(sword, {}, [], [name]).mode, name).toBe("advantage");
    expect(plan(sword, {}, [], ["Invisible"]).mode).toBe("disadvantage");
  });

  it("has someone on the ground easier to hit from beside them and harder from farther off", () => {
    expect(plan(sword, { close: true }, [], ["Prone"]).mode).toBe("advantage");
    expect(plan(sword, { close: false }, [], ["Prone"]).mode).toBe("disadvantage");
    expect(plan(bow, {}, [], ["Prone"]).mode).toBe("disadvantage");
    // Unconscious lays them down too: from a distance its Advantage and the ground's Disadvantage cancel.
    expect(plan(bow, {}, [], ["Unconscious"]).mode).toBe("normal");
    expect(plan(sword, { close: true }, [], ["Unconscious", "Prone"]).because.filter((b) => b.includes("on the ground"))).toHaveLength(1);
  });

  it("makes a hit from within 5 feet on someone Paralyzed or Unconscious a Critical Hit", () => {
    for (const name of ["Paralyzed", "Unconscious"]) {
      const beside = plan(sword, { close: true }, [], [name]);
      expect(beside.critOnHit, name).toBe(true);
      expect(throwAttack(beside, falls(2, 9))).toMatchObject({ used: 9, hit: true, crit: true });
      // A miss is still a miss.
      expect(throwAttack(beside, falls(2, 3))).toMatchObject({ hit: false, crit: false });
      expect(plan(bow, {}, [], [name]).critOnHit).toBe(false);
    }
    expect(plan(sword, { close: true }, [], ["Stunned"]).critOnHit).toBe(false);
  });

  it("counts someone who is down as Unconscious, from the story and not from a card", () => {
    expect(words("playing-the-game/damage-and-healing/dropping-to-0-hit-points/falling-unconscious")).toMatch(/Unconscious condition/);
    expect(glossary("knocking-out-a-creature")).toContain("The creature then has the Unconscious condition");
    const at = (state: Standing["state"]): Standing => ({ ...freshStanding(10), state });
    expect(conditionsFor(["Poisoned"], at("up"))).toEqual(["Poisoned"]);
    expect(conditionsFor(["Poisoned"], undefined)).toEqual(["Poisoned"]);
    for (const state of ["out", "dying", "stable"] as const) expect(conditionsFor(["Poisoned"], at(state))).toEqual(["Poisoned", "Unconscious"]);
    expect(conditionsFor(["Unconscious"], at("dying"))).toEqual(["Unconscious"]);
  });
});

describe("damage, by the book", () => {
  it("rolls the dice twice on a Critical Hit and adds the modifier once", () => {
    const text = words("playing-the-game/damage-and-healing/critical-hits");
    expect(text).toContain("Roll the attack's damage dice twice, add them together, and add any relevant modifiers as normal");
    expect(text).toContain("roll 2d4 for the damage rather than 1d4");
    const die = (sides: number): number => sides - 1;
    expect(rollDamage(sword.damage, false, die)).toEqual([{ kind: "Slashing", dice: [7], sides: 8, plus: 3, total: 10 }]);
    expect(rollDamage(sword.damage, true, die)).toEqual([{ kind: "Slashing", dice: [7, 7], sides: 8, plus: 3, total: 17 }]);
    // Every lot of dice the attack has is doubled, not only the first.
    const flame: Attack = { ...sword, damage: [...sword.damage, { count: 2, sides: 6, plus: 0, kind: "Fire" }] };
    expect(rollDamage(flame.damage, true, die).map((d) => d.dice.length)).toEqual([2, 4]);
  });

  it("can come to 0 but never below, and adds nothing to an amount that is not rolled", () => {
    const text = words("playing-the-game/damage-and-healing/damage-rolls");
    expect(text).toContain("it's possible to deal 0 damage but not negative damage");
    expect(text).toContain("you don't add your ability modifier to a fixed damage amount that doesn't use a roll, such as the damage of a Blowgun");
    expect(rollDamage([{ count: 1, sides: 4, plus: -3, kind: "Piercing" }], false, () => 1)).toMatchObject([{ total: 0 }]);
    expect(rollDamage([{ count: 0, sides: 0, plus: 1, kind: "Piercing" }], true, () => 4)).toEqual([{ kind: "Piercing", dice: [], sides: 0, plus: 1, total: 1 }]);
  });

  it("takes each type through their defences by itself", () => {
    const rolled = rollDamage(
      [
        { count: 1, sides: 8, plus: 3, kind: "Slashing" },
        { count: 2, sides: 6, plus: 0, kind: "Fire" },
      ],
      false,
      () => 4,
    );
    expect(damageTaken(rolled, { resist: [], immune: [], vulnerable: [] })).toEqual({ dealt: 15, taken: 15, because: [] });
    expect(damageTaken(rolled, { resist: ["Fire"], immune: [], vulnerable: [] })).toEqual({ dealt: 15, taken: 11, because: ["Resists Fire damage: halved."] });
    expect(damageTaken(rolled, { resist: [], immune: ["Slashing"], vulnerable: ["Fire"] })).toMatchObject({ dealt: 15, taken: 16 });
  });

  it("says the dice as they fell, for the player", () => {
    expect(damageNumbers(rollDamage(sword.damage, false, () => 5))).toBe("1d8 + 3 Slashing: 5 + 3 = 8");
    expect(damageNumbers(rollDamage([{ count: 2, sides: 6, plus: 0, kind: "Fire" }], false, () => 2))).toBe("2d6 Fire: 2 + 2 = 4");
    expect(damageNumbers(rollDamage([{ count: 0, sides: 0, plus: 1, kind: "Piercing" }], false, () => 2))).toBe("1 Piercing");
    expect(damageWords(sword.damage)).toBe("1d8 + 3 Slashing");
    expect(damageWords([])).toBe("no damage");
    expect(attackWords(sword)).toBe("Longsword: +5 to hit, reach 5 ft. 1d8 + 3 Slashing.");
  });
});

describe("the attacks in the book's stat blocks", () => {
  const all = creatures.map((c) => ({ name: c.name, block: book.entry(c.id)?.statBlock ?? fail(`no printed stat block for ${c.name}`) }));
  const printed = all.flatMap(({ name, block }) =>
    block.sections.flatMap((s) => s.entries.filter((e) => /Attack Roll/.test(e.text)).map((e) => ({ creature: name, name: e.name, text: e.text.replace(/\u2019/g, "'") }))),
  );

  it("reads every attack the book prints: 423 with a bonus of their own, and six it can only name", () => {
    expect(all).toHaveLength(336);
    expect(printed).toHaveLength(429);
    let read = 0;
    const noted: string[] = [];
    for (const { name, block } of all) {
      const { attacks, notes } = attacksFromStatBlock(block);
      read += attacks.length;
      for (const n of notes) if (!n.startsWith("Multiattack:")) noted.push(`${name}: ${n}`);
      expect(attacks.length, name).toBeLessThanOrEqual(ATTACKS_MOST);
      // Each is something a sheet will keep as it is.
      const kept = readAttacks(attacks);
      expect(kept, name).toEqual({ attacks });
    }
    expect(read).toBe(423);
    expect(noted.map((n) => n.split(":")[0]).sort()).toEqual(["Animated Object", "Avatar of Death", "Draconic Spirit", "Giant Insect", "Giant Insect", "Otherworldly Steed"]);
    expect(noted.find((n) => n.startsWith("Avatar of Death"))).toMatch(/hits without a roll/);
    expect(noted.find((n) => n.startsWith("Animated Object"))).toMatch(/spell attack modifier of whoever called Animated Object up/);
  });

  it("takes the bonus and the dice exactly as printed: the average the book prints is the average of the dice read", () => {
    let parts = 0;
    for (const { name, block } of all) {
      const texts = new Map(block.sections.flatMap((s) => s.entries.map((e) => [e.name.replace(/\*+/g, "").trim(), e.text] as const)));
      for (const a of attacksFromStatBlock(block).attacks) {
        const text = (texts.get(a.name) ?? fail(`no entry ${a.name} on ${name}`)).replace(/[\u2212\u2013]/g, "-");
        expect(text, `${name}, ${a.name}`).toMatch(new RegExp(`Attack Roll:?\\*{0,2}:?\\s*\\${a.bonus < 0 ? "-" : "+"}${Math.abs(a.bonus)}\\b`));
        for (const p of a.damage) {
          parts++;
          const shown = p.count > 0 ? `${averageOf(p)} (${p.count}d${p.sides}${p.plus > 0 ? ` + ${p.plus}` : p.plus < 0 ? ` - ${Math.abs(p.plus)}` : ""}) ${p.kind} damage` : `${p.plus} ${p.kind} damage`;
          expect(text, `${name}, ${a.name}`).toContain(shown);
        }
      }
    }
    expect(parts).toBeGreaterThan(540);
  });

  it("reads a plain attack", () => {
    expect(attackOf("Wolf", "Bite")).toEqual({
      name: "Bite",
      reach: "melee",
      span: "reach 5 ft.",
      bonus: 4,
      damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" }],
      rider: "If the target is a Medium or smaller creature, it has the Prone condition.",
    });
    expect(attackOf("Guard", "Spear")).toMatchObject({ reach: "either", span: "reach 5 ft. or range 20/60 ft.", bonus: 3, damage: [{ count: 1, sides: 6, plus: 1, kind: "Piercing" }], rider: "" });
    expect(attackOf("Scout", "Longbow")).toMatchObject({ reach: "ranged", span: "range 150/600 ft.", bonus: 4 });
  });

  it("reads two kinds of damage, and leaves damage that only sometimes applies in the words", () => {
    const whip = attackOf("Balor", "Flame Whip");
    expect(whip.damage.map((p) => p.kind)).toEqual(["Force", "Fire"]);
    // "plus 2 (1d4) Slashing damage if the attack roll had Advantage" is not rolled.
    const goblin = attackOf("Goblin Warrior", "Scimitar");
    expect(goblin.damage).toEqual([{ count: 1, sides: 6, plus: 2, kind: "Slashing" }]);
    expect(goblin.rider).toBe("Plus 2 (1d4) Slashing damage if the attack roll had Advantage.");
    // "or 6 (1d8 + 2) Piercing damage if the target is Bloodied" is not rolled either.
    const hawk = attackOf("Blood Hawk", "Beak");
    expect(hawk.damage).toHaveLength(1);
    expect(hawk.rider).toMatch(/^Or 6 \(1d8 \+ 2\) Piercing damage if the target is Bloodied\.$/);
    // An aside between dashes is kept as words, and the damage after it is still read.
    const mimic = attackOf("Mimic", "Bite");
    expect(mimic.damage).toEqual([
      { count: 1, sides: 8, plus: 3, kind: "Piercing" },
      { count: 1, sides: 8, plus: 0, kind: "Acid" },
    ]);
    expect(mimic.rider).toMatch(/^With Advantage if the target is Grappled by the mimic\. Or 12 \(2d8 \+ 3\) Piercing damage if the target is Grappled by the mimic\.$/);
    // Damage of a type the stat block leaves open stays in the words.
    const half = attackOf("Half-Dragon", "Claw");
    expect(half.damage).toHaveLength(1);
    expect(half.rider).toMatch(/^Plus 7 \(2d6\) damage of the type chosen/);
  });

  it("reads the odd ways the book writes one", () => {
    // A minus written with a dash that is not the keyboard's.
    expect(attackOf("Jackal", "Bite").damage).toEqual([{ count: 1, sides: 4, plus: -1, kind: "Piercing" }]);
    // An attack that only takes hold: no damage, and the words say what it does.
    const roper = attackOf("Roper", "Tentacle");
    expect(roper.damage).toEqual([]);
    expect(roper.rider).toMatch(/^The target has the Grappled condition/);
    // "feet" for "ft.", and a name with its form in brackets.
    expect(printed.filter((p) => /reach \d+ feet|range \d+ feet/.test(p.text)).length).toBeGreaterThan(0);
    for (const { block } of all) for (const a of attacksFromStatBlock(block).attacks) expect(a.span, a.name).toMatch(/^(reach \d+ ft\.|range \d+(\/\d+)? ft\.|reach \d+ ft\. or range \d+(\/\d+)? ft\.)$/);
    expect(attackOf("Werewolf", "Bite (Wolf or Hybrid Form Only)").bonus).toBe(5);
  });

  it("reads a Multiattack into the attacks it holds, for every creature that states its number", () => {
    const of = (name: string) => {
      const { attacks, multiattack } = attacksFromStatBlock(blockOf(name));
      return readMultiattack(multiattack, attacks);
    };
    const can = (name: string, ...made: string[]): boolean => holds(of(name), made);
    expect(attacksFromStatBlock(blockOf("Brown Bear")).notes).toEqual([]);
    expect([can("Brown Bear", "Claw", "Bite"), can("Brown Bear", "Bite", "Bite")]).toEqual([true, false]);
    expect([can("Bandit Captain", "Pistol", "Scimitar"), can("Bandit Captain", "Pistol", "Pistol", "Pistol")]).toEqual([true, false]);
    // "It can replace one attack with a Tail attack."
    expect([can("Dragon Turtle", "Bite", "Tail", "Bite"), can("Dragon Turtle", "Tail", "Tail")]).toEqual([true, false]);
    // One way or the other, never half of each.
    expect([can("Barbed Devil", "Hurl Flame", "Hurl Flame"), can("Barbed Devil", "Claws", "Hurl Flame")]).toEqual([true, false]);
    expect(of("Hydra")[0]!.slots).toHaveLength(5);
    expect(of("Clay Golem")).toHaveLength(1);
    expect(bestOf(of("Barbed Devil"), (n) => (n === "Hurl Flame" ? 17 : 9))).toEqual(["Hurl Flame", "Hurl Flame"]);
    expect(bestOf(of("Dragon Turtle"), (n) => (n === "Tail" ? 20 : 9)).sort()).toEqual(["Bite", "Bite", "Tail"]);
    const has = all.filter(({ block }) => block.sections.some((s) => s.entries.some((e) => /^multiattack/i.test(e.name))));
    const unread = has.filter(({ block }) => !attacksFromStatBlock(block).multiattack).map((x) => x.name);
    expect(has).toHaveLength(181);
    // Theirs hangs on whoever called them up, and is said in the sheet's notes.
    expect(unread.sort()).toEqual(["Avatar of Death", "Draconic Spirit", "Giant Insect"]);
  });

  it("comes with the rest of a sheet filled from a stat block", () => {
    const entry = creatures.find((c) => c.name === "Wolf")!;
    const made = sheetFromStatBlock(entry, blockOf("Wolf"));
    expect(made.sheet.attacks).toEqual([attackOf("Wolf", "Bite")]);
    expect(checkSheet(made.sheet).attacks).toEqual(made.sheet.attacks);
    // Without the printed stat block, as Light fills a sheet, there are none.
    expect(sheetFromStatBlock(entry).sheet).not.toHaveProperty("attacks");
  });
});

describe("an attack with one of the book's weapons", () => {
  const strong = sheetWith({ str: 16, dex: 14 });
  const quick = sheetWith({ str: 10, dex: 18 });

  it("has all 38 weapons, each of which makes an attack a sheet will keep", () => {
    expect(weapons).toHaveLength(38);
    for (const w of weapons) {
      const a = attackFromWeapon(w, strong, { proficient: true });
      expect(readAttacks([a]), w.name).toEqual({ attacks: [a] });
      expect(a.damage, w.name).toHaveLength(1);
      expect(a.damage[0]!.kind, w.name).not.toBe("");
    }
  });

  it("uses Strength in the hand and Dexterity from a distance, and the better of the two with Finesse", () => {
    const table = words("playing-the-game/d20-tests/attack-rolls/ability-modifier");
    expect(table).toContain('["Strength","Melee attack with a weapon or an Unarmed Strike');
    expect(table).toContain('["Dexterity","Ranged attack with a weapon"]');
    expect(words("equipment/weapons/properties/finesse")).toContain("use your choice of your Strength or Dexterity modifier for the attack and damage rolls");
    expect(weaponAbility(weapon("Longsword"), quick)).toBe("str");
    expect(weaponAbility(weapon("Longbow"), strong)).toBe("dex");
    expect(weaponAbility(weapon("Rapier"), strong)).toBe("str");
    expect(weaponAbility(weapon("Rapier"), quick)).toBe("dex");
    // A Dart is a ranged weapon with Finesse.
    expect(weaponAbility(weapon("Dart"), strong)).toBe("str");
  });

  it("adds the Proficiency Bonus only with proficiency, and the same modifier to the damage", () => {
    expect(words("equipment/weapons/weapon-proficiency")).toContain("you must have proficiency with it to add your Proficiency Bonus to an attack roll you make with it");
    expect(words("playing-the-game/damage-and-healing/damage-rolls")).toContain("you add your ability modifier—the same modifier used for the attack roll—to the damage roll");
    expect(attackFromWeapon(weapon("Longsword"), strong, { proficient: true })).toMatchObject({
      name: "Longsword",
      reach: "melee",
      span: "reach 5 ft.",
      bonus: 5,
      damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }],
    });
    const without = attackFromWeapon(weapon("Longsword"), strong, { proficient: false });
    expect(without.bonus).toBe(3);
    expect(without.rider).toContain("Not proficient with it");
    expect(attackFromWeapon(weapon("Greatsword"), strong, { proficient: true }).damage).toEqual([{ count: 2, sides: 6, plus: 3, kind: "Slashing" }]);
    expect(attackFromWeapon(weapon("Longbow"), strong, { proficient: true })).toMatchObject({ reach: "ranged", span: "range 150/600 ft.", bonus: 4, damage: [{ count: 1, sides: 8, plus: 2, kind: "Piercing" }] });
  });

  it("deals a Versatile weapon's bigger die in two hands", () => {
    expect(words("equipment/weapons/properties/versatile")).toContain("The weapon deals that damage when used with two hands to make a melee attack");
    const two = attackFromWeapon(weapon("Longsword"), strong, { proficient: true, twoHands: true });
    expect(two).toMatchObject({ name: "Longsword (two hands)", damage: [{ count: 1, sides: 10, plus: 3 }] });
    // Two hands change nothing on a weapon that is not Versatile.
    expect(attackFromWeapon(weapon("Mace"), strong, { proficient: true, twoHands: true })).toMatchObject({ name: "Mace", damage: [{ count: 1, sides: 6 }] });
  });

  it("can be thrown when the book says so, with the ability it is used with in the hand", () => {
    expect(words("equipment/weapons/properties/thrown")).toContain("use the same ability modifier for the attack and damage rolls that you use for a melee attack with that weapon");
    expect(attackFromWeapon(weapon("Handaxe"), strong, { proficient: true })).toMatchObject({ reach: "either", span: "reach 5 ft. or range 20/60 ft.", bonus: 5 });
    expect(attackFromWeapon(weapon("Dart"), strong, { proficient: true })).toMatchObject({ reach: "ranged", span: "range 20/60 ft." });
    expect(attackFromWeapon(weapon("Glaive"), strong, { proficient: true }).span).toBe("reach 10 ft.");
  });

  it("adds nothing to a Blowgun's 1", () => {
    expect(attackFromWeapon(weapon("Blowgun"), quick, { proficient: true })).toMatchObject({ bonus: 6, damage: [{ count: 0, sides: 0, plus: 1, kind: "Piercing" }] });
  });

  it("says when a Heavy weapon is in hands too weak for it", () => {
    expect(words("equipment/weapons/properties/heavy")).toMatch(/Disadvantage on attack rolls with a Heavy weapon if it.s a Melee weapon and your Strength score isn.t at least 13 or if it.s a Ranged weapon and your Dexterity score isn.t at least 13/);
    expect(attackFromWeapon(weapon("Greataxe"), sheetWith({ str: 12 }), { proficient: true }).rider).toContain("their Strength is under 13: every attack with it is rolled with Disadvantage");
    expect(attackFromWeapon(weapon("Greataxe"), sheetWith({ str: 13 }), { proficient: true }).rider).not.toContain("Disadvantage");
    expect(attackFromWeapon(weapon("Longbow"), sheetWith({ str: 18, dex: 12 }), { proficient: true }).rider).toContain("their Dexterity is under 13");
  });

  it("gives everyone the Unarmed Strike", () => {
    expect(glossary("unarmed-strike")).toContain(
      "Your bonus to the roll equals your Strength modifier plus your Proficiency Bonus. On a hit, the target takes Bludgeoning damage equal to 1 plus your Strength modifier.",
    );
    expect(unarmedStrike(strong)).toEqual({ name: UNARMED, reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 0, sides: 0, plus: 4, kind: "Bludgeoning" }], rider: "" });
    // With a Strength of 8 the blow comes to 0, never less.
    const weak = unarmedStrike(sheetWith({ str: 8 }));
    expect(weak.bonus).toBe(1);
    expect(rollDamage(weak.damage, false, () => 1)[0]!.total).toBe(0);
    expect(attacksOf(plainSheet()).map((a) => a.name)).toEqual([UNARMED]);
    expect(attacksOf({ ...plainSheet(), attacks: [sword] }).map((a) => a.name)).toEqual(["Longsword", UNARMED]);
    // A sheet that has its own Unarmed Strike keeps that one.
    const monk: Attack = { ...unarmedStrike(strong), damage: [{ count: 1, sides: 6, plus: 3, kind: "Bludgeoning" }] };
    expect(attacksOf({ ...plainSheet(), attacks: [monk] })).toEqual([monk]);
  });
});

describe("the attacks a sheet keeps", () => {
  it("reads damage as a person types it", () => {
    expect(readDice("1d8 + 3", "Slashing")).toEqual({ count: 1, sides: 8, plus: 3, kind: "Slashing" });
    expect(readDice("2d6")).toEqual({ count: 2, sides: 6, plus: 0, kind: "" });
    expect(readDice("1d4-1")).toEqual({ count: 1, sides: 4, plus: -1, kind: "" });
    expect(readDice("1", "Piercing")).toEqual({ count: 0, sides: 0, plus: 1, kind: "Piercing" });
    for (const bad of ["", "d8", "1d", "1d1", "99d6", "a lot", "1d8 + x"]) expect(readDice(bad), bad).toBeUndefined();
  });

  it("refuses what is out of bounds in plain words, and mends nothing quietly", () => {
    const one = (more: Record<string, unknown>) => readAttacks([{ ...sword, ...more }]);
    expect(readAttacks(undefined)).toEqual({ attacks: [] });
    expect(readAttacks("swords")).toEqual({ problem: "A sheet's attacks are a list." });
    expect(one({ name: " " })).toEqual({ problem: "Each attack needs a name." });
    expect(one({ reach: "far" })).toEqual({ problem: '"Longsword" must be melee, ranged or either.' });
    expect(one({ bonus: 31 })).toEqual({ problem: 'The bonus of "Longsword" must be a whole number from -10 to 30.' });
    expect(one({ damage: [{ count: 1, sides: 8, plus: 0, kind: "Sharp" }] })).toEqual({ problem: '"Sharp" is not one of the rule book\'s types of damage.' });
    expect(one({ damage: [{ count: 1, sides: 1, plus: 0, kind: "" }] })).toEqual({ problem: 'A die of "Longsword" needs at least 2 sides.' });
    expect(readAttacks([sword, { ...sword, name: "longsword" }])).toEqual({ problem: 'There are two attacks called "longsword". Give each its own name.' });
    expect(readAttacks(Array.from({ length: 13 }, (_, i) => ({ ...sword, name: `Sword ${i}` })))).toEqual({ problem: "A sheet holds at most 12 attacks." });
    expect(one({ damage: [{ count: 1, sides: 8, plus: 3, kind: "slashing" }] })).toEqual({ attacks: [sword] });
  });

  it("is kept with the sheet, and a sheet with none keeps no empty list", () => {
    expect(checkSheet({ attacks: [sword] }).attacks).toEqual([sword]);
    expect(checkSheet({ attacks: [] })).not.toHaveProperty("attacks");
    expect(checkSheet({})).not.toHaveProperty("attacks");
    expect(() => checkSheet({ attacks: [{ ...sword, bonus: 99 }] })).toThrow(/bonus of "Longsword"/);
  });
});

describe("an attack in a story", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.die = () => 4;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const vitals = (hpMax: number, ac: number, more: Record<string, unknown> = {}) => ({ hpMax, ac, speed: 30, initiative: 1, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  /** Sam has a sword and 24 Hit Points behind an Armor Class of 15; the other has a knife and 11 behind 13. */
  const knife: Attack = { name: "Knife", reach: "either", span: "reach 5 ft. or range 20/60 ft.", bonus: 4, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" }], rider: "The wound bleeds." };
  const ready = async (more: Record<string, unknown> = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), { vitals: vitals(24, 15), attacks: [sword] });
    setSheet(t.world, sarah(), { vitals: vitals(11, 13, more), attacks: [knife] });
    return startStory(t);
  };
  const strike = (storyId: number, more: Record<string, unknown> = {}) => attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Longsword", ...more }, { writing: false });
  const hpOf = (storyId: number, who: number): Standing => standingIn(t.world, storyId, who).standing;
  const give = (who: number, name: string) => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name.replace(/ \d$/, ""))!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };
  const lines = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice");
  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  }

  it("is rolled only in a world played the Full way", async () => {
    const storyId = await startStory(t);
    expect(() => strike(storyId)).toThrow(/the Full way/);
    setSetting(t.world, { mode: "light" });
    expect(() => strike(storyId)).toThrow(/the Full way/);
  });

  it("hits, rolls the damage, and takes it off the target's Hit Points in one line of the story", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(9);
    const roll = strike(storyId);
    expect(roll).toMatchObject({ sides: 20, rolled: 9, bonus: 5, total: 14 });
    expect(roll.attack).toEqual({
      personId: sam(),
      who: "Sam Calloway",
      targetId: sarah(),
      target: "Sarah",
      name: "Longsword",
      how: "melee",
      mode: "normal",
      dice: [9],
      bonus: 5,
      penalty: 0,
      ac: 13,
      hit: true,
      crit: false,
      because: [],
      damage: [{ kind: "Slashing", dice: [4], sides: 8, plus: 3, total: 7 }],
      rider: "",
    });
    expect(roll.book).toMatchObject({ type: "damage", personId: sarah(), amount: 7, taken: 7, kind: "Slashing", crit: false, knockOut: false, max: 11, fate: "dies" });
    expect(hpOf(storyId, sarah())).toMatchObject({ hp: 4, state: "up" });
    expect(lines(storyId).map((m) => m.text)).toEqual([
      "Attack roll for Sam Calloway against Sarah, with Longsword: d20 rolled 9, plus 5, total 14 against Armor Class 13. It hits. Sarah takes Slashing damage: a grave hurt. Sarah is now Bloodied: badly hurt.",
    ]);
  });

  it("misses, and then nothing happens to anyone's Hit Points", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(7);
    const roll = strike(storyId);
    expect(roll.attack).toMatchObject({ hit: false, damage: [], rider: "" });
    expect(roll).not.toHaveProperty("book");
    expect(bookEvents(t.world, storyId)).toEqual([]);
    expect(hpOf(storyId, sarah())).toEqual(freshStanding(11));
    expect(lines(storyId).at(-1)!.text).toBe("Attack roll for Sam Calloway against Sarah, with Longsword: d20 rolled 7, plus 5, total 12 against Armor Class 13. It misses.");
    bookDice.d20 = falls(1);
    expect(strike(storyId).attack).toMatchObject({ hit: false });
    expect(lines(storyId).at(-1)!.text).toMatch(/d20 rolled 1, plus 5, total 6 against Armor Class 13\. A 1 on the die: it misses, whatever the total\.$/);
  });

  it("doubles the dice on a 20, and a monster brought to 0 dies", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(20);
    const roll = strike(storyId);
    expect(roll.attack).toMatchObject({ hit: true, crit: true, damage: [{ dice: [4, 4], plus: 3, total: 11 }] });
    expect(roll.book).toMatchObject({ crit: true, taken: 11 });
    expect(hpOf(storyId, sarah())).toMatchObject({ hp: 0, state: "dead" });
    expect(lines(storyId).at(-1)!.text).toBe(
      "Attack roll for Sam Calloway against Sarah, with Longsword: d20 rolled 20, plus 5, total 25 against Armor Class 13. A 20 on the die: a Critical Hit. Sarah takes Slashing damage: a grave hurt, from a Critical Hit. Sarah dies.",
    );
    // The dead are attacked no more, and attack nobody.
    expect(() => strike(storyId)).toThrow("Sarah is dead already.");
    expect(() => attackWith(t.world, storyId, { personId: sarah(), targetId: sam(), attack: "Knife" }, { writing: false })).toThrow("Sarah is dead, and attacks nobody.");
  });

  it("never lets a blow kill the player's own character unless the world says the dice may", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(20);
    bookDice.die = () => 4;
    setSheet(t.world, sarah(), { vitals: vitals(11, 13), attacks: [{ ...knife, damage: [{ count: 10, sides: 4, plus: 2, kind: "Piercing" }] }] });
    // 20 dice of 4 and 2 more: 82, far past twice what Sam has.
    const roll = attackWith(t.world, storyId, { personId: sarah(), targetId: sam(), attack: "Knife" }, { writing: false });
    expect(roll.book).toMatchObject({ taken: 82, fate: "spared" });
    expect(hpOf(storyId, sam())).toMatchObject({ hp: 0, state: "stable", spared: true });
    expect(lines(storyId).at(-1)!.text).toMatch(/Sam Calloway is left unconscious at death's door and does not die: down, and no longer dying\.$/);
    t.play.undo(t.world, storyId);
    setSetting(t.world, { ownMayDie: true });
    attackWith(t.world, storyId, { personId: sarah(), targetId: sam(), attack: "Knife" }, { writing: false });
    expect(hpOf(storyId, sam())).toMatchObject({ state: "dead" });
  });

  it("knocks someone out with a blow by hand, and not with one thrown", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(20);
    const roll = strike(storyId, { knockOut: true });
    expect(roll.book).toMatchObject({ knockOut: true });
    expect(hpOf(storyId, sarah())).toMatchObject({ hp: 1, state: "out" });
    expect(lines(storyId).at(-1)!.text).toMatch(/Sarah is knocked out: unconscious, alive, and not dying\.$/);
    t.play.undo(t.world, storyId);
    // Thrown, the same knife kills.
    setSheet(t.world, sam(), { vitals: vitals(24, 15), attacks: [{ ...knife, damage: [{ count: 3, sides: 4, plus: 2, kind: "Piercing" }] }] });
    const thrown = attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Knife", how: "ranged", knockOut: true }, { writing: false });
    expect(thrown.attack).toMatchObject({ how: "ranged", because: ["Only a melee attack can knock someone out: this one cannot."] });
    expect(thrown.book).toMatchObject({ knockOut: false });
    expect(hpOf(storyId, sarah())).toMatchObject({ state: "dead" });
  });

  it("counts the conditions on both of them, and someone who is down as Unconscious", async () => {
    const storyId = await ready();
    // She has 30 Hit Points here and makes Death Saving Throws, so a blow at 0 does not kill her outright.
    setSheet(t.world, sarah(), { vitals: vitals(30, 13, { deathSaves: true }), attacks: [knife] });
    give(sam(), "Poisoned");
    bookDice.d20 = falls(18, 3);
    const worse = strike(storyId);
    expect(worse.attack).toMatchObject({ mode: "disadvantage", dice: [18, 3], hit: false, because: ["Poisoned: Disadvantage on their attacks."] });
    // The narrator's line never names the condition.
    expect(lines(storyId).at(-1)!.text).toBe(
      "Attack roll for Sam Calloway against Sarah, with Longsword: d20 rolled 3 (the lower of 18 and 3), plus 5, total 8 against Armor Class 13. It misses.",
    );
    // Bring her down by hand: she makes Death Saving Throws, so she lies dying.
    changeHitPoints(t.world, storyId, { personId: sarah(), action: "damage", amount: 30 }, { writing: false });
    expect(hpOf(storyId, sarah())).toMatchObject({ state: "dying" });
    // Down, she cannot attack.
    expect(() => attackWith(t.world, storyId, { personId: sarah(), targetId: sam(), attack: "Knife" }, { writing: false })).toThrow("Unconscious: they cannot act, so they cannot attack.");
    // A blow at her from beside her: Advantage for Unconscious and for lying on the ground against Poisoned's Disadvantage, one die, and a hit is a Critical Hit.
    bookDice.d20 = falls(9);
    const blow = strike(storyId);
    expect(blow.attack).toMatchObject({ mode: "normal", dice: [9], hit: true, crit: true });
    expect(blow.attack!.because).toContain("The target is Unconscious and within 5 feet: a hit is a Critical Hit.");
    // A Critical Hit on someone at 0 is two failed Death Saving Throws.
    expect(hpOf(storyId, sarah())).toMatchObject({ state: "dying", failures: 2 });
    expect(lines(storyId).at(-1)!.text).toMatch(/It hits, and it is a Critical Hit\. Sarah takes Slashing damage: .* Sarah was already down, and is closer to death\.$/);
  });

  it("takes each type of damage through the target's defences", async () => {
    const storyId = await ready({ resist: ["Slashing"], immune: ["Fire"] });
    setSheet(t.world, sam(), { vitals: vitals(24, 15), attacks: [{ ...sword, damage: [...sword.damage, { count: 2, sides: 6, plus: 0, kind: "Fire" }] }] });
    bookDice.d20 = falls(15);
    const roll = strike(storyId);
    // 7 Slashing halved to 3, and 8 Fire not taken at all.
    expect(roll.book).toMatchObject({ amount: 15, taken: 3, kind: "", because: ["Resists Slashing damage: halved.", "Immune to Fire damage: none of it is taken."] });
    expect(hpOf(storyId, sarah())).toMatchObject({ hp: 8 });
  });

  it("gives everyone the Unarmed Strike, and a hit that does nothing says so", async () => {
    const storyId = await ready();
    setSheet(t.world, sarah(), { scores: { str: 8 }, vitals: vitals(11, 13) });
    bookDice.d20 = falls(19);
    const roll = attackWith(t.world, storyId, { personId: sarah(), targetId: sam(), attack: "unarmed strike" }, { writing: false });
    expect(roll.attack).toMatchObject({ name: UNARMED, bonus: 1, hit: true, damage: [{ kind: "Bludgeoning", dice: [], plus: 0, total: 0 }] });
    expect(hpOf(storyId, sam())).toEqual(freshStanding(24));
    expect(lines(storyId).at(-1)!.text).toMatch(/It hits\. Sam Calloway takes Bludgeoning damage and is not harmed by it at all\. Sam Calloway is unhurt\.$/);
  });

  it("refuses what makes no sense, in plain words", async () => {
    const storyId = await ready();
    expect(() => strike(storyId, { attack: "Halberd" })).toThrow(/Sam Calloway has no attack by that name/);
    expect(() => strike(storyId, { targetId: sam() })).toThrow(/Nobody attacks themselves/);
    expect(() => strike(storyId, { targetId: 99999 })).toThrow(/Say who attacks, and whom/);
    expect(() => strike(storyId, { cover: "total" })).toThrow(/total cover/);
    expect(() => attackWith(t.world, storyId, { personId: sam(), targetId: sarah(), attack: "Longsword" }, { writing: true })).toThrow(/still writing/);
    expect(lines(storyId)).toEqual([]);
  });

  it("comes off with Undo, and the narrator is sent the line with no number of Hit Points in it", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(9);
    strike(storyId);
    expect(hpOf(storyId, sarah())).toMatchObject({ hp: 4 });
    t.play.undo(t.world, storyId);
    expect(hpOf(storyId, sarah())).toEqual(freshStanding(11));
    expect(lines(storyId)).toEqual([]);

    strike(storyId);
    await say(storyId, "I step back and watch her.");
    const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const sent = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    const parts = sent.messages.flatMap((m) => m.parts);
    expect(parts.filter((p) => p.label === "Dice").map((p) => p.text)).toEqual([
      "<dice>Attack roll for Sam Calloway against Sarah, with Longsword: d20 rolled 9, plus 5, total 14 against Armor Class 13. It hits. Sarah takes Slashing damage: a grave hurt. Sarah is now Bloodied: badly hurt.</dice>",
    ]);
    expect(parts.find((p) => p.label === "How they stand")!.text).toContain("- Sarah: Bloodied: badly hurt.");
    const everything = [...sent.system, ...parts].map((p) => p.text).join("\n");
    expect(everything).not.toMatch(/\d+ of \d+|\d+ Hit Points|Hit Points \d+/);
    expect(bookPartFull(t.world)).toContain('A dice line that begins "Attack roll" says who struck at whom');
  });

  it("answers at its address", async () => {
    const storyId = await ready();
    bookDice.d20 = falls(9);
    const made = await call<PlayState>("POST", `/api/worlds/${t.world.id}/stories/${storyId}/book/attack`, { personId: sam(), targetId: sarah(), attack: "Longsword" });
    expect(made.status).toBe(200);
    expect(made.json.messages.at(-1)).toMatchObject({ kind: "dice", dice: { attack: { hit: true, name: "Longsword" }, book: { type: "damage", taken: 7 }, stood: { after: { hp: 4 } } } });
    expect(made.json.rulebook!.standing!.find((s) => s.name === "Sarah")).toMatchObject({ standing: { hp: 4 }, words: "Bloodied: badly hurt" });
    expect(made.json.rulebook!.sheets[sam()]!.attacks).toEqual([sword]);
    const bad = await call<{ error: string }>("POST", `/api/worlds/${t.world.id}/stories/${storyId}/book/attack`, { personId: sam(), targetId: sarah(), attack: "Halberd" });
    expect(bad.status).toBe(400);
    expect(sheetOf(t.world, sam()).attacks).toEqual([sword]);
  });
});

describe("the line the narrator reads", () => {
  it("says who, at whom, with what, the die, and whether it hit", () => {
    const base = { personId: 1, who: "Ada", targetId: 2, target: "the Wolf", name: "Longsword", how: "melee" as const, mode: "normal" as const, bonus: 5, penalty: 0, ac: 13, because: [], damage: [], rider: "" };
    expect(attackLine({ ...base, dice: [9], hit: true, crit: false })).toBe("Attack roll for Ada against the Wolf, with Longsword: d20 rolled 9, plus 5, total 14 against Armor Class 13. It hits.");
    expect(attackLine({ ...base, dice: [4, 16], mode: "advantage", hit: true, crit: false })).toContain("d20 rolled 16 (the higher of 4 and 16), plus 5, total 21");
    expect(attackLine({ ...base, dice: [10], bonus: 0, hit: false, crit: false })).toBe("Attack roll for Ada against the Wolf, with Longsword: d20 rolled 10, total 10 against Armor Class 13. It misses.");
    expect(attackLine({ ...base, dice: [12], bonus: 1, penalty: 4, hit: false, crit: false })).toContain("d20 rolled 12, minus 3, total 9");
  });
});
