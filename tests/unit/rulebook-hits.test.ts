// What happens in an attack's damage without anyone saying so, and what a
// class's ticks are held to (docs/rulebook.md R60): Great Weapon Fighting,
// Savage Attacker, what the book gives once a turn, a Barbarian's Reckless
// Attack and Rage Damage. Each rule is held against the book's own sentence.

import { bookFeat } from "../../src/shared/rulebook-background.ts";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { AttackRoll, DamageRolled } from "../../src/shared/rulebook-attack.ts";
import {
  GRIPS,
  ONCE_A_TURN,
  featsOf,
  greatWeapon,
  greatWhy,
  heldTicks,
  hitWords,
  hitsNow,
  savage,
  strengthKnown,
  twoHands,
  withStrength,
  type TickScene,
} from "../../src/shared/rulebook-hits.ts";
import type { FightEvent } from "../../src/shared/rulebook-fight.ts";
import { plainSheet, type Sheet } from "../../src/shared/rulebook-play.ts";
import { strikeTicks } from "../../src/shared/rulebook-strikes.ts";
import type { ClassState } from "../../src/shared/rulebook-classes.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, listSheets, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (what: string): never => {
  throw new Error(what);
};
const words = (id: string): string =>
  JSON.stringify(book.section(id)?.section.blocks ?? fail(`no section ${id}`))
    .replace(/\u2019/g, "'")
    .replace(/\u2014/g, "-");
const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};
const scores = { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 };
const as = (cls: string, more: Record<string, unknown> = {}, sheet: Partial<Sheet> = {}): Sheet => ({ ...plainSheet(), scores, ...sheet, character: { cls: `class:${cls}`, level: 1, species: null, background: null, choices: null, ...more } }) as unknown as Sheet;
const part = (count: number, sides: number, plus = 0) => ({ count, sides, plus, kind: "Slashing" as const });
const weapon = (name: string, count = 1, sides = 8) => ({ name, damage: [part(count, sides, 3)] });
const rolled = (dice: number[], plus = 0): DamageRolled => ({ sides: 6, kind: "Slashing", plus, dice, total: dice.reduce((a, b) => a + b, 0) + plus });

describe("what the app keeps of the book's tables", () => {
  const weapons = JSON.parse(readFileSync(new URL("../../rulebooks/srd-5.2.1/entries/weapons.json", import.meta.url), "utf8")) as { name: string; category: string; properties: string[] }[];
  const backgrounds = JSON.parse(readFileSync(new URL("../../rulebooks/srd-5.2.1/entries/backgrounds.json", import.meta.url), "utf8")) as { id: string; feat: string }[];

  it("has every Melee weapon held in two hands, and the die a Versatile one then deals", () => {
    const fromBook = weapons
      .filter((w) => /Melee/.test(w.category))
      .map((w) => ({ name: w.name, two: w.properties.some((p) => p.startsWith("Two-Handed")), versatile: Number(/Versatile \(1d(\d+)\)/.exec(w.properties.join(", "))?.[1] ?? 0) }))
      .filter((w) => w.two || w.versatile > 0);
    expect(fromBook.length).toBe(15);
    expect([...GRIPS].sort((a, b) => a.name.localeCompare(b.name))).toEqual(fromBook.sort((a, b) => a.name.localeCompare(b.name)));
  });

  it("has the Origin feat each background gives", () => {
    const slug = (feat: string): string =>
      feat
        .replace(/\s*\(.*$/, "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-");
    for (const b of backgrounds) expect(bookFeat({ background: b.id })?.book, b.id).toBe(slug(b.feat));
  });

  it("goes by the book's own sentences", () => {
    expect(words("feats/feat-descriptions/fighting-style-feats/great-weapon-fighting")).toContain(
      "When you roll damage for an attack you make with a Melee weapon that you are holding with two hands, you can treat any 1 or 2 on a damage die as a 3. The weapon must have the Two-Handed or Versatile property to gain this benefit.",
    );
    expect(words("feats/feat-descriptions/origin-feats/savage-attacker")).toContain("Once per turn when you hit a target with a weapon, you can roll the weapon's damage dice twice and use either roll against the target.");
    expect(words("classes/barbarian/barbarian-class-features/level-2-reckless-attack")).toContain(
      "When you make your first attack roll on your turn, you can decide to attack recklessly. Doing so gives you Advantage on attack rolls using Strength until the start of your next turn, but attack rolls against you have Advantage during that time.",
    );
    expect(words("classes/barbarian/barbarian-class-features/level-1-rage")).toContain("When you make an attack using Strength-with either a weapon or an Unarmed Strike-and deal damage to the target, you gain a bonus to the damage");
    expect(words("classes/rogue/rogue-class-features/level-1-sneak-attack")).toContain(
      "Once per turn, you can deal an extra 1d6 damage to one creature you hit with an attack roll if you have Advantage on the roll and the attack uses a Finesse or a Ranged weapon.",
    );
    expect(words("classes/barbarian/barbarian-subclass-path-of-the-berserker/level-3-frenzy")).toContain("If you use Reckless Attack while your Rage is active");
    expect(words("classes/barbarian/barbarian-class-features/level-9-brutal-strike")).toContain("If you use Reckless Attack, you can forgo any Advantage on one Strength-based attack roll of your choice on your turn.");
  });
});

describe("how a weapon is held, and with which ability", () => {
  it("counts a Two-Handed weapon as held in two hands, and a Versatile one when it deals the bigger die", () => {
    expect(twoHands(weapon("Greatsword", 2, 6), "melee")).toBe(true);
    expect(twoHands(weapon("Greatsword +1", 2, 6), "melee")).toBe(true);
    expect(twoHands(weapon("Longsword", 1, 8), "melee")).toBe(false);
    expect(twoHands(weapon("Longsword", 1, 10), "melee")).toBe(true);
    expect(twoHands(weapon("Longsword (two hands)", 1, 8), "melee")).toBe(true);
    expect(twoHands(weapon("Shortsword", 1, 6), "melee")).toBe(false);
    expect(twoHands(weapon("Longbow", 1, 8), "ranged")).toBe(false);
    // A Spear that is thrown is held in no two hands.
    expect(twoHands(weapon("Spear", 1, 8), "ranged")).toBe(false);
    expect(twoHands(weapon("Claw", 1, 8), "melee")).toBe(false);
  });

  it("knows the ability of the book's weapons and of an Unarmed Strike, and nothing of an attack by another name", () => {
    const strong = as("fighter");
    const quick = as("fighter", {}, { scores: { ...scores, str: 10, dex: 16 } });
    expect(strengthKnown(strong, { name: "Greataxe" })).toBe(true);
    expect(strengthKnown(quick, { name: "Greataxe" })).toBe(true);
    expect(strengthKnown(strong, { name: "Longbow" })).toBe(false);
    expect(strengthKnown(strong, { name: "Rapier" })).toBe(true);
    expect(strengthKnown(quick, { name: "Rapier" })).toBe(false);
    expect(strengthKnown(quick, { name: "Unarmed Strike" })).toBe(true);
    expect(strengthKnown(as("monk", {}, { scores: { ...scores, str: 10, dex: 16 } }), { name: "Unarmed Strike" })).toBe(false);
    expect(strengthKnown(strong, { name: "Fists" })).toBeUndefined();
    expect(withStrength(strong, { name: "Fists" }, "melee")).toBe(true);
    expect(withStrength(strong, { name: "Thrown rock" }, "ranged")).toBe(false);
  });
});

describe("the feats someone has", () => {
  it("come from their background, their species and their Fighting Style", () => {
    expect(featsOf(plainSheet())).toEqual([]);
    expect(featsOf(as("fighter", { background: "background:soldier" }))).toEqual(["savage-attacker"]);
    expect(featsOf(as("fighter", { background: "background:criminal", born: { feat: "savage-attacker" } }))).toEqual(["alert", "savage-attacker"]);
    expect(featsOf(as("fighter", { background: "background:soldier", born: { feat: "savage-attacker" } }))).toEqual(["savage-attacker"]);
    expect(featsOf(as("fighter", { choices: { picks: { style: ["great-weapon-fighting"] } } }))).toEqual(["great-weapon-fighting"]);
  });

  it("are said on the panel before the roll, only where they will do something", () => {
    const both = as("fighter", { background: "background:soldier", choices: { picks: { style: ["great-weapon-fighting"] } } });
    expect(hitWords(both, weapon("Greatsword", 2, 6), "melee")).toEqual([
      "Great Weapon Fighting: a 1 or a 2 on the weapon's dice counts as 3.",
      "Savage Attacker: once a turn the weapon's dice are rolled twice, and the better roll stands.",
    ]);
    expect(hitWords(both, weapon("Longsword"), "melee")).toEqual(["Savage Attacker: once a turn the weapon's dice are rolled twice, and the better roll stands."]);
    expect(hitWords(both, weapon("Unarmed Strike"), "melee")).toEqual([]);
    expect(hitWords(as("fighter"), weapon("Greatsword", 2, 6), "melee")).toEqual([]);
  });
});

describe("what a feat does to the weapon's dice", () => {
  it("counts every die under 3 as a 3", () => {
    expect(greatWeapon(rolled([1, 2], 3))).toEqual({ rolled: { ...rolled([3, 3], 3) }, raised: 2 });
    expect(greatWeapon(rolled([3, 6], 3)).raised).toBe(0);
    expect(greatWeapon(rolled([1, 5], 3)).rolled.total).toBe(11);
    expect(greatWhy(1)).toBe("Great Weapon Fighting: a die of the weapon that fell under 3 counts as 3.");
    expect(greatWhy(2)).toBe("Great Weapon Fighting: 2 dice of the weapon that fell under 3 count as 3.");
  });

  it("keeps the better of two rolls", () => {
    const [low, high] = [rolled([2], 3), rolled([7], 3)];
    expect(savage(low, high)).toEqual({ rolled: high, why: "Savage Attacker: the weapon's dice were rolled twice, for 5 and for 10, and the better roll stands." });
    expect(savage(high, low).rolled).toBe(high);
    expect(savage(low, { ...low }).why).toBe("Savage Attacker: the weapon's dice were rolled twice, for 5 and for 5, and they came to the same.");
  });
});

describe("what is once a turn, read from the fight's lines", () => {
  const start = { fight: { type: "start", fighters: [], turn: 1, skipped: [] } as FightEvent };
  const turn = (who: number) => ({ fight: { type: "turn", turn: who, who: "", round: 1, fresh: false, skipped: [], note: "" } as FightEvent });
  const blow = (personId: number, extras: string[] = [], feats: string[] = []) => ({ attack: { personId, extras, feats } });

  it("counts nothing outside a fight", () => {
    const now = hitsNow([blow(1, ["sneak-attack", "reckless-attack"], ["savage-attacker"])]);
    expect([now.fighting, now.used(1), now.reckless.size]).toEqual([false, [], 0]);
  });

  it("gives everything back when a turn begins, anyone's", () => {
    const lines = [start, blow(1, ["sneak-attack"], ["savage-attacker"])];
    expect(hitsNow(lines).used(1)).toEqual(["sneak-attack", "savage-attacker"]);
    expect(hitsNow([...lines, turn(2)]).used(1)).toEqual([]);
  });

  it("keeps someone reckless until their own next turn begins, or they are out of it, or it ends", () => {
    const lines = [start, blow(1, ["reckless-attack"])];
    expect(hitsNow([...lines, turn(2), turn(3)]).reckless.has(1)).toBe(true);
    expect(hitsNow([...lines, turn(2), turn(3), turn(1)]).reckless.has(1)).toBe(false);
    expect(hitsNow([...lines, { fight: { type: "leave", personId: 1, who: "", turn: 2, round: 1, fresh: false, next: "", skipped: [], over: false } as FightEvent }]).reckless.has(1)).toBe(false);
    expect(hitsNow([...lines, { fight: { type: "end" } as FightEvent }]).reckless.size).toBe(0);
    expect(hitsNow([...lines, { fight: { type: "end" } as FightEvent }, start]).reckless.size).toBe(0);
  });
});

describe("the ticks the rules let stand", () => {
  const scene = (more: Partial<TickScene> = {}): TickScene => ({ fighting: true, mine: true, attacked: false, used: [], reckless: false, strength: true, ...more });

  it("leaves what is once a turn out of a second attack of the turn, and keeps the attack", () => {
    for (const [id, name] of Object.entries(ONCE_A_TURN)) {
      if (id === "frenzy" || id === "brutal-strike") continue;
      expect(heldTicks([id], scene({ used: [id] }))).toEqual({ ticks: [], why: [`${name} was left out: it is once a turn, and this turn has had it.`] });
      expect(heldTicks([id], scene())).toEqual({ ticks: [id], why: [] });
      // Outside a fight nobody counts turns.
      expect(heldTicks([id], scene({ fighting: false, used: [id] })).ticks).toEqual([id]);
    }
    // A Cunning Strike is paid with Sneak Attack dice, and goes with it.
    expect(heldTicks(["sneak-attack", "cunning-strike:Trip", "divine-strike:Radiant"], scene({ used: ["sneak-attack"] })).ticks).toEqual(["divine-strike:Radiant"]);
  });

  it("lets a Reckless Attack be decided only with the first attack of their own turn, made with Strength", () => {
    expect(heldTicks(["reckless-attack"], scene())).toEqual({ ticks: ["reckless-attack"], why: [] });
    expect(heldTicks(["reckless-attack"], scene({ attacked: true })).why).toEqual(["Reckless Attack was left out: it is decided with the first attack roll of their own turn."]);
    expect(heldTicks(["reckless-attack"], scene({ mine: false })).why).toEqual(["Reckless Attack was left out: it is decided with the first attack roll of their own turn."]);
    expect(heldTicks(["reckless-attack"], scene({ strength: false })).why).toEqual(["Reckless Attack was left out: it is for attacks made with Strength."]);
    // Already reckless: the tick says nothing new, and nothing is said of it.
    expect(heldTicks(["reckless-attack"], scene({ reckless: true, attacked: true }))).toEqual({ ticks: [], why: [] });
    // Outside a fight there are no turns, and every attack is the first.
    expect(heldTicks(["reckless-attack"], scene({ fighting: false, attacked: true })).ticks).toEqual(["reckless-attack"]);
  });

  it("gives a Berserker's Frenzy by itself: raging, reckless, in their own turn, and once", () => {
    expect(heldTicks([], scene({ berserk: true, reckless: true })).ticks).toEqual(["frenzy"]);
    expect(heldTicks(["reckless-attack"], scene({ berserk: true })).ticks).toEqual(["reckless-attack", "frenzy"]);
    for (const not of [{ reckless: false }, { strength: false }, { mine: false }, { used: ["frenzy"] }]) {
      expect(heldTicks([], scene({ berserk: true, reckless: true, ...not })), JSON.stringify(not)).toEqual({ ticks: [], why: [] });
    }
  });

  it("keeps what is for their own turn out of a blow struck in somebody else's", () => {
    for (const [id, name] of [["divine-strike", "Divine Strike"], ["primal-strike", "Primal Strike"]] as const) {
      expect(heldTicks([id], scene({ mine: false }))).toEqual({ ticks: [], why: [`${name} was left out: it is for their own turn.`] });
      expect(heldTicks([id], scene({ fighting: false, mine: false })).ticks).toEqual([id]);
    }
    // "Once per turn": a Sneak Attack and a Colossus Slayer go with an Opportunity Attack too.
    for (const id of ["sneak-attack", "colossus-slayer"]) expect(heldTicks([id], scene({ mine: false })).ticks).toEqual([id]);
  });

  it("gives Frenzy and a Brutal Strike only after a Reckless Attack", () => {
    // Nobody asks for a Frenzy, so nobody is told that there was none.
    expect(heldTicks(["frenzy"], scene())).toEqual({ ticks: [], why: [] });
    expect(heldTicks(["brutal-strike"], scene()).why).toEqual(["Brutal Strike was left out: it follows a Reckless Attack made with Strength."]);
    expect(heldTicks(["reckless-attack", "frenzy"], scene()).ticks).toEqual(["reckless-attack", "frenzy"]);
    expect(heldTicks(["frenzy", "brutal-strike"], scene({ reckless: true, attacked: true })).ticks).toEqual(["frenzy", "brutal-strike"]);
    expect(heldTicks(["frenzy"], scene({ reckless: true, used: ["frenzy"] })).why).toEqual(["Frenzy was left out: it is once a turn, and this turn has had it."]);
    expect(heldTicks(["frenzy"], scene({ reckless: true, strength: false })).ticks).toEqual([]);
  });

  it("adds Rage Damage where the weapon is known to be swung with Strength, and leaves it out where it is known not to be", () => {
    expect(heldTicks([], scene({ raging: true, known: true })).ticks).toEqual(["rage-damage"]);
    expect(heldTicks(["rage-damage"], scene({ raging: true, known: true })).ticks).toEqual(["rage-damage"]);
    expect(heldTicks(["rage-damage"], scene({ raging: true, known: false, strength: false }))).toEqual({ ticks: [], why: ["Rage Damage was left out: this attack is not made with Strength."] });
    // An attack by a name the book does not have goes by the tick.
    expect(heldTicks([], scene({ raging: true })).ticks).toEqual([]);
    expect(heldTicks(["rage-damage"], scene({ raging: true })).ticks).toEqual(["rage-damage"]);
    expect(heldTicks([], scene({ raging: false, known: true })).ticks).toEqual([]);
  });
});

describe("the ticks an attack is offered", () => {
  const state = (cls: string, level: number, sub = false): ClassState => ({ cls: `class:${cls}`, level, sub, scores, proficiency: 2 });
  const ids = (s: ClassState, on: string[], how: "melee" | "ranged", attack?: string): string[] => strikeTicks(s, on, how, attack === undefined ? {} : { attack }).map((t) => t.id);

  it("offers a Barbarian of level 2 a Reckless Attack, but not with a weapon made with Dexterity", () => {
    expect(ids(state("barbarian", 1), [], "melee", "Greataxe")).toEqual([]);
    expect(ids(state("barbarian", 2), [], "melee", "Greataxe")).toEqual(["reckless-attack"]);
    expect(ids(state("barbarian", 2), [], "ranged", "Longbow")).toEqual([]);
    expect(ids(state("barbarian", 2), ["rage"], "ranged", "Longbow")).toEqual([]);
    // A Handaxe is thrown with Strength: Rage Damage goes with it, and starts ticked.
    const thrown = strikeTicks(state("barbarian", 2), ["rage"], "ranged", { attack: "Handaxe" });
    expect(thrown.map((t) => [t.id, t.start])).toEqual([
      ["reckless-attack", false],
      ["rage-damage", true],
    ]);
  });

  it("offers a Rogue Sneak Attack only with a Finesse or a Ranged weapon, or an attack the book has no name for", () => {
    expect(ids(state("rogue", 1), [], "melee", "Shortsword")).toEqual(["sneak-attack"]);
    expect(ids(state("rogue", 1), [], "ranged", "Shortbow")).toEqual(["sneak-attack"]);
    expect(ids(state("rogue", 1), [], "melee", "Greatsword")).toEqual([]);
    expect(ids(state("rogue", 5), [], "melee", "Quarterstaff")).toEqual([]);
    expect(ids(state("rogue", 1), [], "melee", "Unarmed Strike")).toEqual([]);
    expect(ids(state("rogue", 1), [], "melee", "Hidden blade")).toEqual(["sneak-attack"]);
    expect(ids(state("rogue", 1), [], "melee")).toEqual(["sneak-attack"]);
  });
});

describe("in a story", () => {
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
    bookDice.d20 = () => 10;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const last = (storyId: number): AttackRoll => state(storyId).messages.at(-1)!.dice!.attack!;
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const attack = (name: string, count: number, sides: number, more: { reach?: "melee" | "ranged"; damage?: unknown[] } = {}) => ({
    name,
    reach: more.reach ?? ("melee" as const),
    span: more.reach === "ranged" ? "range 80/320 ft." : "reach 5 ft.",
    bonus: 5,
    damage: more.damage ?? [{ count, sides, plus: 3, kind: "Slashing" as const }],
    rider: "",
  });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  /** Sam, of a class, with these attacks; Sarah and Walter with their fists. Walter has Hit Points to spare. */
  const people = (cls: string, level: number, attacks: unknown[], more: Record<string, unknown> = {}, anew = false): void => {
    setSheet(t.world, sam(), {
      ...(anew ? { remade: true } : {}),
      scores,
      vitals: vitals(40, 9),
      attacks,
      character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores, subclass: level >= 3 }, ...more },
    } as never);
    setSheet(t.world, sarah(), { vitals: vitals(40, 5), attacks: [fists] });
    setSheet(t.world, walter(), { vitals: vitals(200, 1), attacks: [fists] });
  };
  const quiet = (): Promise<number> => startStory(t, ["Sarah", "Walter Brask"]);
  /** Sam and Sarah against Walter, with Sam's turn first. */
  const brawl = async (): Promise<number> => {
    const storyId = await quiet();
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, { writing: false });
  const round = (storyId: number): void => [1, 2, 3].forEach(() => next(storyId));
  const strike = (storyId: number, name: string, extras: string[] = [], more: Record<string, unknown> = {}): AttackRoll => {
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: name, extras, ...more }, { writing: false });
    return last(storyId);
  };
  /** Sarah steps up to Walter and strikes in her own turn, and it is Sam's again, with her beside him. */
  const withSarah = (storyId: number): void => {
    next(storyId);
    attackWith(t.world, storyId, { personId: sarah(), targetId: walter(), attack: "Fists" }, { writing: false });
    next(storyId);
    next(storyId);
  };
  const style = { choices: { method: "own", scores, subclass: false, picks: { style: ["great-weapon-fighting"] } } };

  it("counts a 1 or a 2 on a Greatsword's dice as 3 for whoever has Great Weapon Fighting", async () => {
    people("fighter", 1, [attack("Greatsword", 2, 6), attack("Longsword", 1, 8), attack("Longsword (two hands)", 1, 10)], style);
    const storyId = await quiet();
    bookDice.die = falls(1, 2);
    const before = hp(storyId, walter());
    const made = strike(storyId, "Greatsword");
    expect(made.damage[0]).toMatchObject({ dice: [3, 3], total: 9 });
    expect(made.because).toContain("Great Weapon Fighting: 2 dice of the weapon that fell under 3 count as 3.");
    expect(made.feats).toEqual(["great-weapon-fighting"]);
    expect(hp(storyId, walter())).toBe(before - 9);
    // The narrator is told what came of the blow, and none of the sums.
    expect(state(storyId).messages.at(-1)!.text).not.toContain("Great Weapon Fighting");
    // In one hand a Longsword gets nothing from it; in two it does.
    bookDice.die = () => 1;
    expect(strike(storyId, "Longsword")).toMatchObject({ damage: [{ dice: [1], total: 4 }] });
    expect(last(storyId).feats).toBeUndefined();
    expect(strike(storyId, "Longsword (two hands)").damage[0]).toMatchObject({ dice: [3], total: 6 });
    // Dice that came up 3 or more are left as they fell, and nothing is said.
    bookDice.die = () => 5;
    expect(strike(storyId, "Greatsword").because.join(" ")).not.toContain("Great Weapon Fighting");
  });

  it("leaves alone the dice that are not the weapon's own, and whoever has no such feat", async () => {
    const flaming = attack("Greatsword", 2, 6, { damage: [{ count: 2, sides: 6, plus: 3, kind: "Slashing" }, { count: 1, sides: 6, plus: 0, kind: "Fire" }] });
    people("fighter", 1, [flaming], style);
    const storyId = await quiet();
    bookDice.die = () => 1;
    expect(strike(storyId, "Greatsword").damage.map((d) => d.dice)).toEqual([[3, 3], [1]]);
    // A Fighting Style is not given up between levels: this is another Fighter, made anew.
    people("fighter", 1, [flaming], {}, true);
    expect(strike(storyId, "Greatsword").damage.map((d) => d.dice)).toEqual([[1, 1], [1]]);
  });

  it("rolls a Soldier's weapon dice twice and keeps the better, and outside a fight every time", async () => {
    people("fighter", 1, [attack("Longsword", 1, 8), { ...fists, name: "Unarmed Strike" }], { background: "background:soldier" });
    const storyId = await quiet();
    bookDice.die = falls(2, 7);
    const before = hp(storyId, walter());
    const made = strike(storyId, "Longsword");
    expect(made.damage[0]).toMatchObject({ dice: [7], total: 10 });
    expect(made.because).toContain("Savage Attacker: the weapon's dice were rolled twice, for 5 and for 10, and the better roll stands.");
    expect(made.feats).toEqual(["savage-attacker"]);
    expect(hp(storyId, walter())).toBe(before - 10);
    // The first roll stands when it is the better.
    bookDice.die = falls(7, 2);
    expect(strike(storyId, "Longsword").damage[0]).toMatchObject({ dice: [7], total: 10 });
    // An Unarmed Strike is no weapon.
    bookDice.die = falls(1, 4);
    const bare = strike(storyId, "Unarmed Strike");
    expect(bare.damage[0]).toMatchObject({ dice: [1] });
    expect(bare.feats).toBeUndefined();
    // A miss rolls nothing.
    bookDice.d20 = () => 1;
    expect(strike(storyId, "Longsword").feats).toBeUndefined();
  });

  it("gives both feats to whoever has both, each roll raised before the two are compared", async () => {
    people("fighter", 1, [attack("Greatsword", 2, 6)], { ...style, background: "background:soldier" });
    const storyId = await quiet();
    // Twice two dice: a 1 and a 6, then a 2 and a 2.
    bookDice.die = falls(1, 6, 2, 2);
    const made = strike(storyId, "Greatsword");
    expect(made.damage[0]).toMatchObject({ dice: [3, 6], total: 12 });
    expect(made.because).toEqual(expect.arrayContaining(["Savage Attacker: the weapon's dice were rolled twice, for 12 and for 9, and the better roll stands.", "Great Weapon Fighting: a die of the weapon that fell under 3 counts as 3."]));
    expect(made.feats).toEqual(["savage-attacker", "great-weapon-fighting"]);
  });

  it("holds Savage Attacker to once a turn in a fight, and a miss does not use it", async () => {
    people("fighter", 5, [attack("Longsword", 1, 8)], { background: "background:soldier" });
    const storyId = await brawl();
    bookDice.die = falls(2, 7);
    bookDice.d20 = () => 1;
    expect(strike(storyId, "Longsword").hit).toBe(false);
    bookDice.d20 = () => 10;
    expect(strike(storyId, "Longsword").feats).toEqual(["savage-attacker"]);
    round(storyId);
    bookDice.die = falls(2, 7);
    expect(strike(storyId, "Longsword").feats).toEqual(["savage-attacker"]);
    // The second attack of the same turn rolls once: the die that falls next stands.
    const second = strike(storyId, "Longsword");
    expect(second.feats).toBeUndefined();
    expect(second.damage[0]).toMatchObject({ dice: [2] });
    expect(second.because.join(" ")).not.toContain("Savage Attacker");
  });

  it("holds Sneak Attack to once a turn, to the right weapon and to an attack without Disadvantage", async () => {
    people("rogue", 1, [attack("Shortsword", 1, 6), attack("Dagger", 1, 4), attack("Greatsword", 2, 6)]);
    const storyId = await brawl();
    withSarah(storyId);
    const first = strike(storyId, "Shortsword", ["sneak-attack"]);
    expect(first.damage).toHaveLength(2);
    expect(first.extras).toEqual(["sneak-attack"]);
    // The second of two Light weapons, in the same turn.
    const second = strike(storyId, "Dagger", ["sneak-attack"]);
    expect(second.damage).toHaveLength(1);
    expect(second.because).toContain("Sneak Attack was left out: it is once a turn, and this turn has had it.");
    expect(second.extras).toBeUndefined();
    // Sarah's turn is another turn: a blow Sam strikes in it, at someone who turns to run, may be one again.
    next(storyId);
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Shortsword", extras: ["sneak-attack"] }, { writing: false, chance: "An Opportunity Attack, as Walter Brask turns to run." });
    expect(last(storyId).damage).toHaveLength(2);
    next(storyId);
    next(storyId);
    // A Greatsword is neither Finesse nor Ranged: the tick is not offered, and counts for nothing.
    expect(strike(storyId, "Greatsword", ["sneak-attack"]).damage).toHaveLength(1);
    round(storyId);
    const hard = strike(storyId, "Shortsword", ["sneak-attack"], { disadvantage: true });
    expect(hard.mode).toBe("disadvantage");
    expect(hard.damage).toHaveLength(1);
    expect(hard.because).toContain("Sneak Attack was left out: the attack is rolled with Disadvantage.");
    // It was not used, so a miss or a refusal costs nothing: the turn after has it.
    round(storyId);
    expect(strike(storyId, "Shortsword", ["sneak-attack"]).damage).toHaveLength(2);
  });

  it("gives a Reckless Attack its Advantage both ways until their next turn begins, and takes it back with the blow", async () => {
    people("barbarian", 5, [attack("Greataxe", 1, 12), attack("Longbow", 1, 8, { reach: "ranged" })]);
    const storyId = await brawl();
    const blow = (by: number, at: number): AttackRoll => {
      attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, { writing: false });
      return last(storyId);
    };
    const first = strike(storyId, "Greataxe", ["reckless-attack"]);
    expect(first.mode).toBe("advantage");
    expect(first.because).toContain("Reckless Attack: Advantage on an attack made with Strength.");
    expect(first.extras).toEqual(["reckless-attack"]);
    // The second attack of the turn has it without a tick; a shot does not.
    const second = strike(storyId, "Greataxe");
    expect(second.mode).toBe("advantage");
    expect(second.because).toContain("Reckless Attack: Advantage on their attacks made with Strength until their next turn begins.");
    next(storyId);
    next(storyId);
    const answer = blow(walter(), sam());
    expect(answer.mode).toBe("advantage");
    expect(answer.because).toContain("Reckless Attack: attack rolls against Sam Calloway have Advantage until their next turn begins.");
    // Walter is nobody's easier mark for it.
    next(storyId);
    expect(strike(storyId, "Greataxe").mode).toBe("normal");
    // Sam's turn has begun: it is over, both ways.
    next(storyId);
    next(storyId);
    expect(blow(walter(), sam()).mode).toBe("normal");
    next(storyId);
    // Decided with the first attack of the turn, and never with a shot.
    const shot = strike(storyId, "Longbow", ["reckless-attack"], { how: "ranged" });
    expect(shot.because).toContain("Reckless Attack was left out: it is for attacks made with Strength.");
    expect(shot.mode).not.toBe("advantage");
    expect(shot.extras).toBeUndefined();
    const late = strike(storyId, "Greataxe", ["reckless-attack"]);
    expect(late.mode).toBe("normal");
    expect(late.because).toContain("Reckless Attack was left out: it is decided with the first attack roll of their own turn.");
    // Taken back, a Reckless Attack is as if never made.
    round(storyId);
    strike(storyId, "Greataxe", ["reckless-attack"]);
    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/stories/${storyId}/book/fight/back`, { method: "POST", headers: { host: "localhost:42070", "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(200);
    expect(strike(storyId, "Greataxe").mode).toBe("normal");
  });

  it("gives a miss with a Reckless Attack its price all the same, against a spell's attack roll too", async () => {
    people("barbarian", 2, [attack("Greataxe", 1, 12)]);
    setSheet(t.world, walter(), { vitals: vitals(200, 1), attacks: [fists], casting: { ability: "int", level: 1, slots: [2], spells: [{ name: "Shocking Grasp" }] } } as never);
    const storyId = await brawl();
    bookDice.d20 = () => 1;
    expect(strike(storyId, "Greataxe", ["reckless-attack"])).toMatchObject({ hit: false, extras: ["reckless-attack"] });
    bookDice.d20 = () => 10;
    next(storyId);
    next(storyId);
    // A melee spell attack, from beside them.
    const bolt = castSpell(t.world, storyId, { personId: walter(), spell: "Shocking Grasp", targets: [sam()] }, { writing: false }).cast!.results[0]!.attack!;
    expect(bolt.mode).toBe("advantage");
    expect(bolt.because).toContain("Reckless Attack: attack rolls against Sam Calloway have Advantage until their next turn begins.");
    // Nobody asked for it by hand, and the line does not say anyone did.
    expect(bolt.because).not.toContain("Advantage, as asked.");
  });

  it("adds Rage Damage to a weapon swung with Strength without being asked, and never to a shot", async () => {
    people("barbarian", 2, [attack("Greataxe", 1, 12), attack("Longbow", 1, 8, { reach: "ranged" }), fists]);
    const storyId = await quiet();
    useFeature(t.world, storyId, { personId: sam(), action: "rage" }, { writing: false });
    const axe = strike(storyId, "Greataxe");
    expect(axe.because).toContain("Rage Damage: 2 more.");
    expect(axe.damage.reduce((sum, d) => sum + d.total, 0)).toBe(4 + 3 + 2);
    const bow = strike(storyId, "Longbow", ["rage-damage"], { how: "ranged" });
    expect(bow.because).toContain("Rage Damage was left out: this attack is not made with Strength.");
    expect(bow.damage.reduce((sum, d) => sum + d.total, 0)).toBe(4 + 3);
    // Fists are no weapon of the book's: the tick says.
    expect(strike(storyId, "Fists").because.join(" ")).not.toContain("Rage Damage");
    expect(strike(storyId, "Fists", ["rage-damage"]).because).toContain("Rage Damage: 2 more.");
  });

  it("gives a Berserker's Frenzy only after a Reckless Attack, and once a turn", async () => {
    people("barbarian", 5, [attack("Greataxe", 1, 12)]);
    const storyId = await brawl();
    useFeature(t.world, storyId, { personId: sam(), action: "rage" }, { writing: false });
    const plain = strike(storyId, "Greataxe", ["frenzy"]);
    expect(plain.because.join(" ")).not.toContain("Frenzy");
    expect(plain.damage).toHaveLength(2);
    round(storyId);
    // Nobody has to ask for it: "you deal extra damage to the first target you hit on your turn".
    const wild = strike(storyId, "Greataxe", ["reckless-attack"]);
    expect(wild.damage).toHaveLength(3);
    expect(wild.extras).toEqual(expect.arrayContaining(["reckless-attack", "frenzy", "rage-damage"]));
    const again = strike(storyId, "Greataxe", ["frenzy"]);
    expect(again.because).toContain("Frenzy was left out: it is once a turn, and this turn has had it.");
    expect(again.damage).toHaveLength(2);
  });
});
