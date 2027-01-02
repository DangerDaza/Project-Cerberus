// Spells that are cast once and strike again with a later action, and ending one before its time
// (src/shared/rulebook-goes-on.ts; docs/rulebook.md R246). Each against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOING_ON, endable, goesOn } from "../../src/shared/rulebook-goes-on.ts";
import { handsWhy } from "../../src/shared/rulebook-grapple.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { castAndStrike, castSpell, castingView, effectOf } from "../../src/server/rulebook/cast.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { spellNamed } from "../../src/server/rulebook/library.ts";
import { blow, spellFight, spellSays, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };

describe("what the book says", () => {
  const says: Record<string, string[]> = {
    "Produce Flame": ["Until the spell ends, you can take a Magic action to hurl fire at a creature or an object within 60 feet of you.", "The spell ends if you cast it again."],
    "Flame Blade": ["As a Magic action, you can make a melee spell attack with the fiery blade."],
    "Vampiric Touch": ["Make a melee spell attack against one creature within reach.", "you regain Hit Points equal to half the amount of Necrotic damage dealt", "Until the spell ends, you can make the attack again on each of your turns as a Magic action, targeting the same creature or a different one."],
    "Spiritual Weapon": ["As a Bonus Action on your later turns, you can move the force up to 20 feet and repeat the attack against a creature within 5 feet of it."],
    "Arcane Sword": ["On your later turns, you can take a Bonus Action to move the sword up to 30 feet to a spot you can see and repeat the attack against the same target or a different one."],
    "Arcane Hand": ["When you cast the spell and as a Bonus Action on your later turns, you can move the hand up to 60 feet and then cause one of the following effects"],
    "Conjure Fey": ["As a Bonus Action on your later turns, you can teleport the spirit to an unoccupied space you can see within 30 feet of the space it left and make the attack against a creature within 5 feet of it."],
    "Call Lightning": ["Until the spell ends, you can take a Magic action to call down lightning in that way again, targeting the same point or a different one."],
    Sunbeam: ["Until the spell ends, you can take a Magic action to create a new Line of radiance."],
  };
  it("of each of them, and what it takes", () => {
    expect(Object.keys(says).sort()).toEqual([...GOING_ON].sort());
    for (const [name, lines] of Object.entries(says)) {
      for (const s of lines) expect(spellSays(spellNamed(name)!.id.replace("spell:", "")), name).toContain(s);
      const said = lines.join(" ");
      expect(goesOn(name)!.takes, name).toBe(/Bonus Action/.test(said) ? "bonus" : "magic");
      expect(goesOn(name)!.later === true, name).toBe(/later turns/.test(said));
    }
  });

  it("nothing is rolled as Produce Flame and Flame Blade are cast, and every other one strikes at once", () => {
    for (const name of GOING_ON) expect(effectOf(spellNamed(name)!)?.when, name).toBe(goesOn(name)!.waits ? "later" : "cast");
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Produce Flame", "Flame Blade", "Vampiric Touch", "Spiritual Weapon", "Call Lightning", "Light", "Mage Armor", "Bless", "Continual Flame"]);
  });
  afterEach(() => f.done());
  const begun = async (x = 2, y = 12): Promise<void> => {
    await f.begin("open");
    f.put(f.sam, 2, 13);
    f.put(f.sarah, 12, 13);
    f.put(f.walter, x, y);
  };
  const again = (name: string, targets: number[] = [], more = {}) => f.cast(name, targets, { again: true, ...more });
  const view = (name: string) => castingView(f.t.world, f.storyId).find((c) => c.personId === f.sam)!.spells.find((s) => s.name === name)!;

  it("Produce Flame is a Bonus Action and hurls nothing; hurling it is a Magic action, in the same turn or a later one", async () => {
    await begun(2, 3);
    f.d20s(15);
    f.cast("Produce Flame");
    expect(f.hp(f.walter)).toBe(200);
    expect([f.left(f.sam).bonus, f.left(f.sam).actions]).toEqual([false, 1]);
    expect(view("Produce Flame").going).toMatchObject({ takes: "magic", waits: true });
    const line = again("Produce Flame", [f.walter]);
    expect(line.cast!.results[0]!.attack!.hit).toBe(true);
    expect(f.hp(f.walter)).toBeLessThan(200);
    expect(f.left(f.sam).actions).toBe(0);
    expect(() => again("Produce Flame", [f.walter])).toThrow(/action/i);
    f.next();
    f.until(f.sam);
    expect(again("Produce Flame", [f.walter]).cast!.results).toHaveLength(1);
  });

  it("it reaches 60 feet and no farther", async () => {
    await begun(17, 1);
    f.put(f.sam, 2, 15);
    f.cast("Produce Flame");
    expect(() => again("Produce Flame", [f.walter])).toThrow(/reaches 60 feet/);
  });

  it("it cannot be hurled before it is cast, nor once it is ended, and ending it takes nothing of the turn", async () => {
    await begun();
    expect(() => again("Produce Flame", [f.walter])).toThrow(/has not cast Produce Flame/);
    f.cast("Produce Flame");
    const casting = castingView(f.t.world, f.storyId).find((c) => c.personId === f.sam)!;
    expect(casting.ends).toEqual(["Produce Flame"]);
    castSpell(f.t.world, f.storyId, { personId: f.sam, spell: "", dismiss: "Produce Flame" }, quiet);
    expect(f.last().text).toContain("Sam Calloway lets Produce Flame end.");
    expect(f.left(f.sam).actions).toBe(1);
    expect(lastingNow(f.t.world, f.storyId).some((g) => g.source === "Produce Flame")).toBe(false);
    expect(view("Produce Flame").going).toBeUndefined();
    expect(() => again("Produce Flame", [f.walter])).toThrow("Sam Calloway's Produce Flame has gone out, so there is nothing to strike with. It has to be cast again.");
    expect(() => castSpell(f.t.world, f.storyId, { personId: f.sam, spell: "", dismiss: "Produce Flame" }, quiet)).toThrow(/no spell of that name going/);
  });

  it("the flame and the blade are held in a hand: with a shield there is none left for a weapon, and with no hand free they are not cast", async () => {
    const sword = blow("Longsword", 6);
    f.sheet("sam", { attacks: [sword], worn: { armor: "", shield: true } });
    await begun();
    f.cast("Produce Flame");
    expect(handsWhy({ worn: { armor: "", shield: true } }, lastingNow(f.t.world, f.storyId), f.sam, sword, "melee")).toBe("Longsword takes a hand, and none is free while they hold Produce Flame. End it first, or use something else.");
    f.next();
    f.until(f.sam);
    expect(() => f.cast("Flame Blade")).toThrow("Flame Blade takes a free hand, and Sam Calloway has none while they hold a shield and Produce Flame.");
    castSpell(f.t.world, f.storyId, { personId: f.sam, spell: "", dismiss: "Produce Flame" }, quiet);
    f.cast("Flame Blade");
    expect(f.holding(f.sam)).toBe("Flame Blade");
  });

  it("Flame Blade strikes within reach for a Magic action, and is gone with Concentration", async () => {
    await begun(2, 9);
    f.d20s(15);
    f.cast("Flame Blade");
    expect(f.hp(f.walter)).toBe(200);
    expect(() => again("Flame Blade", [f.walter])).toThrow(/reaches 5 feet/);
    f.put(f.walter, 2, 12);
    again("Flame Blade", [f.walter]);
    expect(f.hp(f.walter)).toBeLessThan(200);
    expect([f.left(f.sam).actions, f.left(f.sam).bonus]).toEqual([0, false]);
    castSpell(f.t.world, f.storyId, { personId: f.sam, spell: "", stop: true }, quiet);
    expect(lastingNow(f.t.world, f.storyId).some((g) => g.source === "Flame Blade")).toBe(false);
  });

  it("Spiritual Weapon strikes again for a Bonus Action and no slot, on a later turn", async () => {
    await begun();
    f.d20s(15);
    f.cast("Spiritual Weapon", [f.walter]);
    const was = f.hp(f.walter);
    expect(was).toBeLessThan(200);
    expect(() => again("Spiritual Weapon", [f.walter])).toThrow("Sam Calloway cast Spiritual Weapon this turn, and it strikes again on a later one. Wait for their next turn.");
    f.next();
    f.until(f.sam);
    const line = again("Spiritual Weapon", [f.walter]);
    expect(line.cast!.how).toBe("again");
    expect(f.hp(f.walter)).toBeLessThan(was);
    expect([f.left(f.sam).actions, f.left(f.sam).bonus]).toEqual([1, false]);
  });

  it("Vampiric Touch is for somebody within reach, and gives its caster back half of what it takes", async () => {
    await begun(2, 9);
    f.d20s(15);
    changeHitPoints(f.t.world, f.storyId, { personId: f.sam, action: "damage", amount: 30 }, quiet);
    expect(() => f.cast("Vampiric Touch", [f.walter])).toThrow(/reaches 5 feet/);
    f.put(f.walter, 2, 12);
    const line = f.cast("Vampiric Touch", [f.walter]);
    // 3d6, a 2 on each.
    expect(f.hp(f.walter)).toBe(194);
    expect(f.hp(f.sam)).toBe(33);
    expect(line.cast!.own).toContain("Vampiric Touch: 3 Hit Points for Sam Calloway, half the Necrotic damage it dealt.");
    f.next();
    f.until(f.sam);
    const was = f.hp(f.sam);
    again("Vampiric Touch", [f.walter]);
    expect(f.hp(f.sam)).toBe(was + 3);
    f.next();
    f.until(f.sam);
    f.d20s(2);
    const now = f.hp(f.sam);
    again("Vampiric Touch", [f.walter]);
    expect(f.hp(f.sam)).toBe(now);
  });

  it("Call Lightning comes down again where its caster points, for a Magic action", async () => {
    await begun(2, 3);
    f.d20s(2);
    f.cast("Call Lightning", [], { area: { x: 2.5, y: 3.5 } });
    const was = f.hp(f.walter);
    expect(was).toBeLessThan(200);
    f.next();
    f.until(f.sam);
    f.d20s(2);
    f.put(f.walter, 8, 3);
    const line = again("Call Lightning", [], { area: { x: 8.5, y: 3.5 } });
    expect(line.cast!.results.map((r) => r.targetId)).toEqual([f.walter]);
    expect(f.hp(f.walter)).toBeLessThan(was);
    expect(f.left(f.sam).actions).toBe(0);
  });

  it("nobody Incapacitated ends a spell, and what is concentrated on or lasts until dispelled is not ended so", async () => {
    await begun();
    f.cast("Light");
    f.next();
    f.until(f.sam);
    f.cast("Continual Flame");
    f.next();
    f.until(f.sam);
    f.cast("Bless", [f.sam]);
    const on = lastingNow(f.t.world, f.storyId);
    expect(endable(on, f.sam, (n) => spellNamed(n)?.duration)).toEqual(["Light"]);
    expect(() => castSpell(f.t.world, f.storyId, { personId: f.sam, spell: "", dismiss: "Continual Flame" }, quiet)).toThrow(/no spell of that name going/);
    giveCondition(f.t.world, { ...BOOK_CONDITIONS.find((c) => c.name === "Stunned")!, cause: "", target: "", how: "", strength: 1, seen: "open" }, { personId: f.sam, origin: "player", since: "" });
    expect(() => castSpell(f.t.world, f.storyId, { personId: f.sam, spell: "", dismiss: "Light" }, quiet)).toThrow("Stunned: Sam Calloway cannot end a spell before its time.");
  });

  it("told in the story, the flame is called up and hurled in one go, and a Spiritual Weapon that is there strikes again", async () => {
    await begun();
    f.d20s(15);
    castAndStrike(f.t.world, f.storyId, { personId: f.sam, spell: "Produce Flame", targets: [f.walter] }, quiet);
    expect([f.left(f.sam).actions, f.left(f.sam).bonus]).toEqual([0, false]);
    expect(f.hp(f.walter)).toBeLessThan(200);
    f.next();
    f.until(f.sam);
    castAndStrike(f.t.world, f.storyId, { personId: f.sam, spell: "Spiritual Weapon", targets: [f.walter] }, quiet);
    const slots = () => castingView(f.t.world, f.storyId).find((c) => c.personId === f.sam)!.slots.map((s) => s.left);
    const left = slots();
    f.next();
    f.until(f.sam);
    const line = castAndStrike(f.t.world, f.storyId, { personId: f.sam, spell: "Spiritual Weapon", targets: [f.walter] }, quiet);
    expect(line.cast!.how).toBe("again");
    expect(slots()).toEqual(left);
  });
});
