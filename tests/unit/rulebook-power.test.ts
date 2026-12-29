// Spells that go by Hit Points or give them all back, and four that take hold in a way of their own (docs/rulebook.md
// R155 to R158): Power Word Kill, Stun and Heal, Mass Heal, Heal, Divine Word, Phantasmal Killer, Phantasmal Force,
// Prismatic Spray, Flesh to Stone, Irresistible Dance and Foresight.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { blow, spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

const SPELLS = ["Power Word Kill", "Power Word Stun", "Power Word Heal", "Mass Heal", "Heal", "Divine Word", "Phantasmal Killer", "Phantasmal Force", "Prismatic Spray", "Flesh to Stone", "Irresistible Dance", "Foresight", "Hold Person", "Hypnotic Pattern"];
let f: SpellFight;
beforeEach(() => {
  f = spellFight(SPELLS);
});
afterEach(() => f.done());

const walterHas = (hpMax: number, more: Record<string, unknown> = {}): void => f.sheet("walter", { vitals: vitals(hpMax), ...more });
const state = (who: number): string => standingIn(f.t.world, f.storyId, who).standing.state;
const inFight = (who: number): boolean => fightNow(f.t.world, f.storyId)?.fighters.some((x) => x.personId === who) === true;
const round = (): void => {
  f.next();
  f.until(f.sam);
};

describe("what the book says of each", () => {
  const SAID: Record<string, string[]> = {
    "power-word-kill": ["If the target has 100 Hit Points or fewer, it dies. Otherwise, it takes 12d12 Psychic damage."],
    "power-word-stun": ["If the target has 150 Hit Points or fewer, it has the Stunned condition. Otherwise, its Speed is 0 until the start of your next turn.", "The Stunned target makes a Constitution saving throw at the end of each of its turns, ending the condition on itself on a success."],
    "power-word-heal": ["The target regains all its Hit Points. If the creature has the Charmed, Frightened, Paralyzed, Poisoned, or Stunned condition, the condition ends."],
    "mass-heal": ["You restore up to 700 Hit Points, divided as you choose among any number of creatures that you can see within range. Creatures healed by this spell also have the Blinded, Deafened, and Poisoned conditions removed from them."],
    heal: ["This spell also ends the Blinded, Deafened, and Poisoned conditions on the target."],
    "divine-word": ["On a failed save, a target that has 50 Hit Points or fewer suffers an effect based on its current Hit Points", "a Celestial, an Elemental, a Fey, or a Fiend target that fails its save is forced back to its plane of origin"],
    "phantasmal-killer": ["On a failed save, the target takes 4d10 Psychic damage and has Disadvantage on ability checks and attack rolls for the duration. On a successful save, the target takes half as much damage, and the spell ends.", "On a failed save, it takes the Psychic damage again. On a successful save, the spell ends."],
    "phantasmal-force": ["The target can take a Study action to examine the phantasm with an Intelligence (Investigation) check against your spell save DC. If the check succeeds, the target realizes that the phantasm is an illusion, and the spell ends.", "On each of your turns, such a phantasm can deal 2d8 Psychic damage to the target"],
    "prismatic-spray": ["For each target, roll 1d8 to determine which color ray affects it, consulting the Prismatic Rays table."],
    "flesh-to-stone": ["On a failed save, it has the Restrained condition for the duration. On a successful save, its Speed is 0 until the start of your next turn. Constructs automatically succeed on the save.", "If it successfully saves against this spell three times, the spell ends. If it fails its saves three times, it is turned to stone and has the Petrified condition for the duration."],
    "irresistible-dance": ["While Charmed, the target dances comically, must use all its movement to dance in place, and has Disadvantage on Dexterity saving throws and attack rolls, and other creatures have Advantage on attack rolls against it. On each of its turns, the target can take an action to collect itself and repeat the save, ending the spell on itself on a success."],
    foresight: ["For the duration, the target has Advantage on D20 Tests, and other creatures have Disadvantage on attack rolls against it. The spell ends early if you cast it again."],
  };
  for (const [id, sentences] of Object.entries(SAID)) it(id, () => sentences.forEach((s) => expect(spellSays(id)).toContain(s)));
});

describe("the words of power", () => {
  it("Power Word Kill kills whoever has 100 Hit Points or fewer, and hurts whoever has more", async () => {
    await f.begin();
    const hurt = f.cast("Power Word Kill", [f.walter]);
    expect(hurt.cast!.results[0]).not.toHaveProperty("save");
    expect(f.hp(f.walter)).toBe(176);
    f.done();
    f = spellFight(SPELLS);
    walterHas(100);
    await f.begin();
    const dead = f.cast("Power Word Kill", [f.walter]);
    expect(dead.cast!.results[0]!.damage).toEqual([]);
    expect(state(f.walter)).toBe("dead");
    expect(f.last().text).toContain("Walter Brask is dead.");
    f.takeBack();
    expect(state(f.walter)).toBe("up");
  });

  it("Power Word Stun asks no roll as it is cast, and a Constitution saving throw at each turn's end", async () => {
    walterHas(150);
    await f.begin();
    expect(() => f.cast("Power Word Stun")).toThrow("Say who Power Word Stun is cast at.");
    expect(f.cast("Power Word Stun", [f.walter]).cast!.results[0]).not.toHaveProperty("save");
    expect(f.whats(f.walter)).toEqual(["stunned"]);
    round();
    expect(f.whats(f.walter)).toEqual(["stunned"]);
    f.d20s(15);
    round();
    expect(f.whats(f.walter)).toEqual([]);
  });

  it("Power Word Stun stops whoever has more than 150 where they stand until the caster's next turn", async () => {
    await f.begin();
    f.cast("Power Word Stun", [f.walter]);
    expect(f.whats(f.walter)).toEqual(["speed"]);
    expect(vitalsNow(f.t.world, f.storyId, f.walter).speed).toBe(0);
    round();
    expect(f.whats(f.walter)).toEqual([]);
  });

  it("Power Word Heal gives everything back and ends what holds them, with what rides on it", async () => {
    f.sheet("walter", { casting: { ability: "int", level: 9, slots: [4, 3, 3, 3, 1, 0, 0, 0, 0], pact: null, dc: 15, attack: null, spells: [{ name: "Hypnotic Pattern", per: 0, asLevel: 0 }] } });
    await f.begin();
    f.next();
    f.until(f.walter);
    f.cast("Hypnotic Pattern", [f.sarah], {}, f.walter);
    expect(f.whats(f.sarah)).toEqual(["charmed", "incapacitated", "speed"]);
    f.next();
    f.until(f.sam);
    f.cast("Power Word Heal", [f.sarah]);
    expect(f.whats(f.sarah)).toEqual([]);
    expect(f.last().text).toContain("Sarah is no longer Charmed.");
    f.takeBack();
    expect(f.whats(f.sarah)).toEqual(["charmed", "incapacitated", "speed"]);
  });

  it("Power Word Heal brings back somebody who is down, and does nothing for the dead", async () => {
    await f.begin();
    f.next();
    f.until(f.walter);
    f.dies(60);
    f.hit(f.walter, f.sarah);
    expect(state(f.sarah)).toBe("dead");
    f.next();
    f.until(f.sam);
    expect(() => f.cast("Power Word Heal", [f.sarah])).toThrow("Sarah is dead, and Power Word Heal does nothing for the dead.");
  });

  it("Mass Heal gives each what they lack, in the order named, until 700 are given", async () => {
    f.sheet("sarah", { vitals: vitals(900) });
    f.sheet("sam", { vitals: vitals(100) });
    await f.begin();
    f.next();
    f.until(f.walter);
    f.dies(700);
    f.hit(f.walter, f.sarah);
    expect(f.hp(f.sarah)).toBe(198);
    f.dies(2);
    f.next();
    f.until(f.sam);
    f.cast("Mass Heal", [f.sarah, f.sam]);
    expect(f.hp(f.sarah)).toBe(898);
    expect(f.hp(f.sam)).toBe(100);
  });
});

describe("Divine Word", () => {
  const cases: [number, string[]][] = [
    [30, ["blinded", "deafened", "stunned"]],
    [40, ["blinded", "deafened"]],
    [50, ["deafened"]],
    [51, []],
  ];
  for (const [hp, whats] of cases)
    it(`leaves ${whats.join(", ") || "nothing"} at ${hp} Hit Points`, async () => {
      walterHas(hp);
      await f.begin();
      f.cast("Divine Word", [f.walter]);
      expect(f.whats(f.walter)).toEqual(whats);
    });

  it("kills at 20, and nobody who makes the saving throw", async () => {
    walterHas(20);
    await f.begin();
    f.d20s(11);
    f.cast("Divine Word", [f.walter]);
    expect(state(f.walter)).toBe("up");
    f.takeBack();
    f.d20s(10);
    f.cast("Divine Word", [f.walter]);
    expect(state(f.walter)).toBe("dead");
  });

  it("forces a Fiend back to its plane, out of the fight", async () => {
    walterHas(200, { kind: "Fiend" });
    await f.begin();
    f.cast("Divine Word", [f.walter]);
    expect(f.lines().some((l) => l.text.includes("Walter Brask is forced back to the plane they came from"))).toBe(true);
    expect(inFight(f.walter)).toBe(false);
  });
});

describe("Phantasmal Killer", () => {
  it("hurts again on each failed saving throw, makes attacks and checks worse, and ends for good on a success", async () => {
    await f.begin();
    f.cast("Phantasmal Killer", [f.walter], { slot: 4 });
    expect(f.hp(f.walter)).toBe(192);
    expect(f.whats(f.walter)).toEqual(["scorched"]);
    f.next();
    f.until(f.walter);
    const worse = f.hit(f.walter, f.sam);
    expect(worse.attack!.because).toContain("Phantasmal Killer: Disadvantage.");
    f.next();
    f.until(f.sam);
    expect(f.hp(f.walter)).toBe(184);
    expect(f.holding()).toBe("Phantasmal Killer");
    f.d20s(15);
    round();
    expect(f.hp(f.walter)).toBe(184);
    expect(f.whats(f.walter)).toEqual([]);
    expect(f.holding()).toBe("");
  });

  it("deals half and is over at once when they make the first", async () => {
    await f.begin();
    f.d20s(11);
    f.cast("Phantasmal Killer", [f.walter], { slot: 4 });
    expect(f.hp(f.walter)).toBe(196);
    expect(f.holding()).toBe("");
  });
});

describe("Phantasmal Force", () => {
  it("hurts whoever believes in it once in each of its caster's turns, for nothing of the turn", async () => {
    await f.begin();
    f.cast("Phantasmal Force", [f.walter]);
    expect(f.whats(f.walter)).toEqual(["phantasm"]);
    const strike = f.cast("Phantasmal Force", [], { again: true });
    expect(strike.cast!.results[0]).not.toHaveProperty("save");
    expect(f.hp(f.walter)).toBe(196);
    expect(() => f.cast("Phantasmal Force", [], { again: true })).toThrow("this turn already");
    f.next();
    expect(() => f.cast("Phantasmal Force", [], { again: true })).toThrow("own turn");
    f.until(f.sam);
    expect(f.left(f.sam).actions).toBe(1);
    f.cast("Phantasmal Force", [], { again: true });
    expect(f.left(f.sam).actions).toBe(1);
    expect(f.hp(f.walter)).toBe(192);
  });

  it("is seen through with an action and an Investigation check, which ends it", async () => {
    await f.begin();
    f.cast("Phantasmal Force", [f.walter]);
    f.next();
    f.until(f.walter);
    f.d20s(15);
    const line = grab(f.t.world, f.storyId, { personId: f.walter, targetId: f.walter, does: "break" }, { writing: false });
    expect(line.use!.saves![0]).toMatchObject({ ability: "int", skill: "investigation", success: true });
    expect(f.whats(f.walter)).toEqual([]);
    expect(f.holding()).toBe("");
    expect(f.left(f.walter).actions).toBe(0);
  });
});

describe("Prismatic Spray", () => {
  const spray = async (color: number, ...more: number[]): Promise<void> => {
    await f.begin();
    f.dies(color, ...more, 2);
    f.cast("Prismatic Spray", [f.walter]);
  };
  it("deals 12d6 of the color's damage, half on a success", async () => {
    await spray(3);
    expect(f.hp(f.walter)).toBe(176);
    expect(f.last().dice.cast!.results[0]!.damage[0]!.kind).toBe("Lightning");
    expect(f.last().text).toContain("The yellow ray strikes Walter Brask.");
    f.takeBack();
    round();
    f.d20s(11);
    f.dies(3, 2);
    f.cast("Prismatic Spray", [f.walter]);
    expect(f.hp(f.walter)).toBe(188);
  });
  it("strikes twice on an 8, and never with a third", async () => {
    await spray(8, 8, 1, 2);
    expect(f.hp(f.walter)).toBe(152);
    expect(f.last().text).toContain("Two rays strike Walter Brask, red and orange.");
  });
  it("turns to stone with the indigo ray after three that fail", async () => {
    await spray(6);
    expect(f.whats(f.walter)).toEqual(["restrained"]);
    round();
    round();
    expect(f.whats(f.walter)).toEqual(["restrained"]);
    round();
    expect(f.whats(f.walter)).toEqual(["petrified"]);
    expect(vitalsNow(f.t.world, f.storyId, f.walter).resist).toContain("Fire");
  });
  it("blinds with the violet ray, and sends them away when the caster's next turn begins", async () => {
    await spray(7);
    expect(f.whats(f.walter)).toEqual(["blinded"]);
    f.next();
    f.until(f.walter);
    expect(inFight(f.walter)).toBe(true);
    f.next();
    expect(inFight(f.walter)).toBe(false);
  });
  it("the violet ray lets go of whoever makes that saving throw", async () => {
    await spray(7);
    f.next();
    f.until(f.walter);
    f.d20s(15);
    f.next();
    f.until(f.sam);
    expect(f.whats(f.walter)).toEqual([]);
    expect(inFight(f.walter)).toBe(true);
  });
});

describe("Flesh to Stone", () => {
  it("counts three of a kind, not needing them one after the other", async () => {
    await f.begin();
    f.cast("Flesh to Stone", [f.walter]);
    expect(f.whats(f.walter)).toEqual(["restrained"]);
    f.d20s(15);
    round();
    round();
    expect(f.whats(f.walter)).toEqual(["restrained"]);
    f.d20s(5);
    round();
    expect(f.whats(f.walter)).toEqual(["restrained"]);
    f.d20s(15);
    round();
    expect(f.whats(f.walter)).toEqual([]);
    expect(f.holding()).toBe("");
  });
  it("turns them to stone on the third that fails, for as long as it is held", async () => {
    await f.begin();
    f.cast("Flesh to Stone", [f.walter]);
    round();
    round();
    round();
    expect(f.whats(f.walter)).toEqual(["petrified"]);
    f.cast("", [], { stop: true });
    expect(f.whats(f.walter)).toEqual([]);
  });
  it("stops whoever makes it for a round, and a Construct makes it without a roll", async () => {
    walterHas(200, { kind: "Construct" });
    await f.begin();
    const line = f.cast("Flesh to Stone", [f.walter]);
    expect(line.cast!.results[0]!.save).toMatchObject({ dice: [], success: true });
    expect(f.whats(f.walter)).toEqual(["speed"]);
    expect(f.holding()).toBe("");
  });
});

describe("Irresistible Dance", () => {
  it("has them dance on the spot, easier to hit and worse at hitting, until an action and a saving throw end it", async () => {
    await f.begin();
    f.cast("Irresistible Dance", [f.walter]);
    expect(f.whats(f.walter)).toEqual(["charmed", "dances", "speed", "exposed"]);
    expect(rollCheckNow(f.t.world, f.storyId, { personId: f.walter, kind: "save", ability: "dex", dc: 10, label: "" }, { writing: false }).check!.mode).toBe("disadvantage");
    f.next();
    f.until(f.sarah);
    expect(f.hit(f.sarah, f.walter).attack!.mode).toBe("advantage");
    f.next();
    f.until(f.walter);
    expect(f.hit(f.walter, f.sarah).attack!.mode).toBe("disadvantage");
    f.next();
    f.until(f.walter);
    f.d20s(15);
    grab(f.t.world, f.storyId, { personId: f.walter, targetId: f.walter, does: "break" }, { writing: false });
    expect(f.last().text).toContain("stands still again");
    expect(f.whats(f.walter)).toEqual([]);
    expect(f.holding()).toBe("");
  });
  it("keeps whoever makes it dancing to the end of their next turn, and no longer", async () => {
    await f.begin();
    f.d20s(11);
    f.cast("Irresistible Dance", [f.walter]);
    expect(f.whats(f.walter)).toEqual(["speed"]);
    expect(f.holding()).toBe("");
    round();
    expect(f.whats(f.walter)).toEqual([]);
  });
});

describe("Foresight", () => {
  it("gives Advantage on every d20 and makes them harder to hit, for one creature at a time", async () => {
    f.sheet("walter", { attacks: [blow("Fists", 4, "Bludgeoning")] });
    await f.story();
    f.cast("Foresight", [f.sarah]);
    for (const kind of ["check", "save"] as const) expect(rollCheckNow(f.t.world, f.storyId, { personId: f.sarah, kind, ability: "wis", dc: 10, label: "" }, { writing: false }).check!.mode, kind).toBe("advantage");
    expect(f.hit(f.sarah, f.walter).attack!.mode).toBe("advantage");
    expect(f.hit(f.walter, f.sarah).attack!.mode).toBe("disadvantage");
    f.cast("Foresight", [f.sam]);
    expect(f.whats(f.sarah)).toEqual([]);
    expect(f.whats(f.sam)).toHaveLength(4);
  });
});
