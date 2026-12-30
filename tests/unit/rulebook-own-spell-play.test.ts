// The spells a world has of its own, played (docs/rulebook.md R200). Every spell here is made up.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { sceneIds } from "../../src/server/rulebook/full.ts";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { sheetOf } from "../../src/server/rulebook/light.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { OWN } from "../helpers/ownspells.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

let f: SpellFight;
beforeEach(() => {
  f = spellFight(["Fire Bolt", "Fireball", "Mage Armor", ...OWN.map((s) => s.name)], OWN);
  f.sheet("sam", { attacks: [blow("Longsword"), blow("Longbow", 8, "Piercing", "ranged"), blow("Fists", 4, "Bludgeoning")] });
});
afterEach(() => f.done());
const cast = (name: string, who: number[] = [f.walter], more: Record<string, unknown> = {}) => f.cast(name, who, more);
const back = (): void => {
  f.next();
  f.until(f.sam);
};

describe("what a casting rolls", () => {
  it("grows a cantrip, with larger dice for somebody who is hurt", async () => {
    await f.begin();
    const first = cast("Gravel Toss").cast!.results[0]!;
    expect(first.damage[0]).toMatchObject({ sides: 6 });
    expect(first.damage[0]!.dice).toHaveLength(4);
    back();
    expect(cast("Gravel Toss").cast!.results[0]!.damage[0]).toMatchObject({ sides: 10 });
  });
  it("deals the type that was chosen, and refuses a casting with none", async () => {
    await f.begin();
    expect(() => cast("Loud Colours")).toThrow(/Say which damage type/);
    expect(cast("Loud Colours", [f.walter], { choice: "Necrotic" }).cast!.results[0]!.damage.map((d) => d.kind)).toEqual(["Thunder", "Necrotic"]);
  });
  it("rolls again only at whoever it was cast at, on a later turn, with a Bonus Action", async () => {
    await f.begin();
    cast("Tin Halo");
    expect(f.hp(f.walter)).toBe(196);
    expect(() => cast("Tin Halo", [], { again: true })).toThrow(/this turn/);
    back();
    expect(() => cast("Tin Halo", [f.sarah], { again: true })).toThrow(/nobody else/);
    cast("Tin Halo", [], { again: true });
    expect(f.hp(f.walter)).toBe(194);
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
  });
  it("pulls whoever it hits, and on a map they are nearer", async () => {
    await f.begin("open");
    f.put(f.sam, 2, 5);
    f.put(f.walter, 8, 5);
    cast("Fishing Line");
    expect(standOf(boardNow(f.t.world, f.storyId)!, f.walter)).toMatchObject({ x: 6, y: 5 });
  });
  it("has whoever is no Humanoid, or is being fought, succeed alone, and holds nothing then", async () => {
    await f.begin();
    const r = cast("Sweet Talk").cast!.results[0]!;
    expect(r.save).toMatchObject({ success: true });
    expect(f.holding()).toBe("");
  });
  it("is over once its caster turns on anybody", async () => {
    await f.begin();
    cast("Sweet Talk", [f.sarah]);
    expect(f.whats(f.sarah)).toEqual(["charmed"]);
    f.next();
    f.hit(f.sarah, f.walter);
    expect(f.whats(f.sarah)).toEqual(["charmed"]);
    f.until(f.sam);
    f.hit(f.sam, f.walter, "Longsword");
    expect(f.whats(f.sarah)).toEqual([]);
  });
  it("is over once its caster turns on somebody else, and not for a blow at the one it is on", async () => {
    await f.begin();
    cast("Glare");
    back();
    f.hit(f.sam, f.walter, "Longsword");
    expect(f.whats(f.walter)).toEqual(["goaded"]);
    f.next();
    f.hit(f.sarah, f.walter);
    expect(f.whats(f.walter)).toEqual([]);
  });
});

describe("a spell that goes with a hit", () => {
  it("throws everybody beside the one who was struck in with them", async () => {
    await f.begin("open");
    f.put(f.sam, 2, 5);
    f.put(f.walter, 8, 5);
    f.put(f.sarah, 9, 5);
    f.hit(f.sam, f.walter, "Longbow");
    const r = cast("Splinter Shot", []);
    expect(r.cast!.results.map((x) => x.targetId).sort()).toEqual([f.sarah, f.walter].sort());
    expect(() => cast("Splinter Shot", [])).toThrow();
  });
  it("wants a Ranged weapon where it says so", async () => {
    await f.begin();
    f.hit(f.sam, f.walter, "Longsword");
    expect(() => cast("Splinter Shot", [])).toThrow(/Ranged weapon/);
  });
  it("adds its dice to the blow, and drives them back when the saving throw fails", async () => {
    await f.begin();
    f.hit(f.sam, f.walter, "Longsword");
    const hp = f.hp(f.walter);
    cast("Ringing Blow", []);
    expect(f.hp(f.walter)).toBe(hp - 4);
    expect(f.whats(f.walter)).toEqual(["prone"]);
    expect(f.last().text).toContain("driven 10 feet back");
  });
  it("asks for its saving throw only when few enough Hit Points are left", async () => {
    await f.begin();
    f.hit(f.sam, f.walter, "Longsword");
    const r = cast("Last Word", [], { slot: 4 }).cast!.results[0]!;
    expect(r.save).toBeUndefined();
    // Its file says a higher slot adds nothing.
    expect(r.damage).toMatchObject([{ kind: "Force" }]);
    // A Longsword's d8 and one d10, every die a 2.
    expect(f.hp(f.walter)).toBe(200 - 4 - 2);
    expect(f.holding()).toBe("");
  });
  it("and does ask then", async () => {
    f.sheet("walter", { vitals: vitals(54) });
    await f.begin();
    f.hit(f.sam, f.walter, "Longsword");
    cast("Last Word", []);
    expect(f.whats(f.walter)).toEqual(["gone", "incapacitated"]);
    expect(f.holding()).toBe("Last Word");
  });
  it("deals its damage in place of the blow's", async () => {
    await f.begin();
    f.hit(f.sam, f.walter, "Longbow");
    cast("Spark Shaft", []);
    expect(f.hp(f.walter)).toBe(192);
  });
  it("and half of it after a miss, with the others near by thrown in", async () => {
    await f.begin("open");
    f.put(f.sam, 2, 5);
    f.put(f.walter, 8, 5);
    f.put(f.sarah, 8, 7);
    f.d20s(2, 2, 10);
    f.hit(f.sam, f.walter, "Longbow");
    expect(f.hp(f.walter)).toBe(200);
    cast("Spark Shaft", []);
    expect([f.hp(f.walter), f.hp(f.sarah)]).toEqual([196, 56]);
  });
});

describe("what it leaves on somebody", () => {
  it("gives Temporary Hit Points and answers whoever strikes by hand, until they are gone", async () => {
    await f.begin();
    cast("Nettle Coat", [], { slot: 2 });
    f.until(f.walter);
    f.dies(1);
    f.hit(f.walter, f.sam);
    expect(f.hp(f.walter)).toBe(193);
    f.dies(4);
    f.next();
    f.until(f.walter);
    f.dies(4, 4);
    f.hit(f.walter, f.sam);
    f.next();
    f.until(f.walter);
    f.hit(f.walter, f.sam);
    f.next();
    expect(f.whats(f.sam)).toEqual([]);
  });
  it("takes a d4 off attack rolls against them", async () => {
    await f.begin();
    cast("Soft Edges", []);
    f.until(f.walter);
    f.d20s(8);
    expect(f.hit(f.walter, f.sam).attack).toMatchObject({ hit: false });
  });
  it("takes a d4 off their next saving throw, and off no other", async () => {
    await f.begin();
    cast("Pin Prick");
    expect(f.whats(f.walter)).toEqual(["rattled"]);
    back();
    f.d20s(12);
    expect(cast("Gravel Toss").cast!.results[0]!.save).toMatchObject({ success: false });
    back();
    expect(cast("Gravel Toss").cast!.results[0]!.save).toMatchObject({ success: true });
  });
  it("takes a d6 off the attack rolls of whoever is muddled, until a saving throw ends it", async () => {
    await f.begin();
    cast("Wool Head");
    f.until(f.walter);
    f.d20s(8, 15);
    expect(f.hit(f.walter, f.sam).attack).toMatchObject({ hit: false });
    f.next();
    expect(f.whats(f.walter)).toEqual([]);
  });
  it("is on one weapon, with the damage chosen, and by the spell slot", async () => {
    await f.begin();
    cast("Copper Edge", [], { choice: "Longsword: Fire", slot: 3 });
    back();
    const roll = f.hit(f.sam, f.walter, "Longsword");
    expect(roll.attack).toMatchObject({ bonus: 7, because: ["Copper Edge: +2 to the attack roll and the damage roll.", "Copper Edge: 2d4 Fire damage more."] });
    expect(roll.attack!.damage.map((d) => d.kind)).toEqual(["Slashing", "Fire"]);
  });
  it("is an aura that holds only near its caster", async () => {
    await f.begin("open");
    f.put(f.sam, 2, 5);
    f.put(f.sarah, 3, 5);
    f.put(f.walter, 4, 5);
    f.sheet("sarah", { attacks: [blow("Unarmed Strike", 4, "Bludgeoning")] });
    cast("Hearth Ring", [f.sam, f.sarah]);
    f.next();
    expect(f.hit(f.sarah, f.walter, "Unarmed Strike").attack!.damage.map((d) => d.kind)).toEqual(["Bludgeoning", "Radiant"]);
    f.next();
    f.until(f.sarah);
    f.put(f.sam, 14, 5);
    expect(f.hit(f.sarah, f.walter, "Unarmed Strike").attack!.damage.map((d) => d.kind)).toEqual(["Bludgeoning"]);
  });
  it("leaves nothing of the half damage of a success to whoever stands in the ring", async () => {
    await f.begin();
    cast("Hearth Ring", [f.sam, f.sarah]);
    back();
    f.d20s(15);
    const hp = f.hp(f.sarah);
    cast("Loud Colours", [f.sarah], { choice: "Radiant" });
    expect(f.hp(f.sarah)).toBe(hp);
  });
});

describe("an area", () => {
  it("hurts with no saving throw, once a turn, and is moved with a Magic action", async () => {
    await f.begin();
    cast("Bee Box", [f.walter], { slot: 2 });
    expect(f.hp(f.walter)).toBe(194);
    back();
    expect(f.hp(f.walter)).toBe(188);
    expect(() => cast("Bee Box", [f.walter], { again: true })).toThrow(/already/);
    cast("Bee Box", [f.sarah], { again: true });
    expect(f.hp(f.sarah)).toBe(54);
    expect([f.whats(f.walter), f.whats(f.sarah)]).toEqual([[], ["within"]]);
    expect(f.left(f.sam).actions).toBe(0);
  });
  it("hurts as a turn starts and as it ends", async () => {
    await f.begin();
    cast("Cellar Night");
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(198);
    f.next();
    expect(f.hp(f.walter)).toBe(196);
  });
  it("silences and deafens whoever is in it, and nobody who left", async () => {
    f.sheet("walter", { casting: { ability: "int", level: 5, slots: [4], pact: null, dc: null, attack: null, spells: [{ name: "Fire Bolt", per: 0, asLevel: 0 }] } });
    await f.begin();
    cast("Kettle Storm");
    expect(f.whats(f.walter)).toEqual(["within", "hushed", "deafened"]);
    f.until(f.walter);
    expect(() => f.cast("Fire Bolt", [f.sam], {}, f.walter)).toThrow(/Verbal/);
    const hp = f.hp(f.walter);
    f.next();
    expect(f.hp(f.walter)).toBe(hp - 4);
  });
  it("is spent after so many times", async () => {
    await f.begin();
    cast("Three Darts");
    back();
    back();
    expect(f.hp(f.walter)).toBe(196);
    expect(f.whats(f.walter)).toEqual([]);
    back();
    expect(f.hp(f.walter)).toBe(196);
  });
});

describe("what it gives", () => {
  it("spends Hit Point Dice to heal, and no more than are left", async () => {
    f.sheet("sam", { vitals: vitals(60, { hitDice: { count: 3, die: 6 } }) });
    await f.begin();
    f.until(f.walter);
    f.dies(4);
    f.hit(f.walter, f.sam);
    f.until(f.sam);
    f.dies(1);
    const hp = f.hp(f.sam);
    cast("Deep Breath", []);
    expect(f.hp(f.sam)).toBe(hp + 2);
    back();
    cast("Deep Breath", [], { slot: 2 });
    expect(f.hp(f.sam)).toBe(hp + 3);
    back();
    expect(() => cast("Deep Breath", [])).toThrow(/no Hit Point Dice left/);
  });
  it("shares Temporary Hit Points out evenly", async () => {
    await f.begin();
    const r = cast("Shared Shell", [f.sam, f.sarah]);
    expect(r.cast!.results.map((x) => x.stood?.after.temp)).toEqual([11, 10]);
  });
  it("heals again on each later turn for nothing, once a turn", async () => {
    await f.begin();
    cast("Warm Hands", [f.sarah]);
    expect(() => cast("Warm Hands", [f.sarah], { again: true })).toThrow(/this turn/);
    back();
    cast("Warm Hands", [f.sarah], { again: true });
    expect(f.left(f.sam)).toMatchObject({ bonus: true, actions: 1 });
    expect(() => cast("Warm Hands", [f.sarah], { again: true })).toThrow(/this turn/);
  });
  it("gives two attacks with its casting, and two more with a Bonus Action later", async () => {
    await f.begin();
    cast("Busy Fingers", []);
    f.hit(f.sam, f.walter, "Longsword");
    f.hit(f.sam, f.walter, "Longsword");
    f.hit(f.sam, f.walter, "Longsword");
    expect(() => f.hit(f.sam, f.walter, "Longsword")).toThrow();
    back();
    cast("Busy Fingers", [], { again: true });
    for (let n = 0; n < 3; n++) f.hit(f.sam, f.walter, "Longsword");
  });
  it("is only words for one that is only words", async () => {
    await f.begin();
    cast("Far Whisper", []);
    expect(f.last().text).toContain("casts Far Whisper");
    expect(f.view("Far Whisper").ends).toBe("All of it is talk.");
  });
});

describe("a spirit it calls", () => {
  const dog = (): number => f.t.world.listPeople().find((p) => p.name.endsWith("Tin Dog"))!.id;
  it("comes with numbers from the spell slot, beside its caster, and acts right after them", async () => {
    await f.begin();
    cast("Call the Tin Dog", [], { slot: 4, choice: "Loyal" });
    const sheet = sheetOf(f.t.world, dog());
    expect(sheet.vitals).toMatchObject({ hpMax: 40, ac: 14, speed: 30, resist: ["Fire"], proof: ["poisoned"] });
    expect(sheet.attacks![0]).toMatchObject({ bonus: 3, damage: [{ count: 1, sides: 8, plus: 7, kind: "Piercing" }] });
    expect(sheet.multiattack).toContain("two Bite attacks");
    const fight = fightNow(f.t.world, f.storyId)!;
    expect(fight.fighters.map((x) => x.personId)).toEqual([f.sam, dog(), f.sarah, f.walter]);
    expect(fight.fighters[1]).toMatchObject({ side: "with", after: f.sam });
    f.next();
    expect(fightNow(f.t.world, f.storyId)!.turn).toBe(dog());
    f.hit(dog(), f.walter, "Bite");
    f.hit(dog(), f.walter, "Bite");
    expect(f.hp(f.walter)).toBe(182);
    expect(() => f.hit(dog(), f.walter, "Bite")).toThrow();
  });
  it("is gone when the spell is, and comes back the same person with the next casting", async () => {
    await f.begin();
    cast("Call the Tin Dog", [], { choice: "Loyal" });
    const id = dog();
    back();
    cast("Soft Edges", []);
    expect(sceneIds(f.t.world, f.storyId)).not.toContain(id);
    f.next();
    expect(fightNow(f.t.world, f.storyId)!.turn).toBe(f.sarah);
    f.until(f.sam);
    cast("Call the Tin Dog", [], { choice: "Rusty" });
    expect(dog()).toBe(id);
    expect(sheetOf(f.t.world, id).vitals).toMatchObject({ hpMax: 20, immune: ["Poison"] });
    expect(sceneIds(f.t.world, f.storyId)).toContain(id);
  });
  it("is gone at 0 Hit Points", async () => {
    await f.begin();
    cast("Call the Tin Dog", [], { choice: "Rusty" });
    f.until(f.walter);
    f.dies(20);
    f.hit(f.walter, dog());
    expect(f.hp(dog())).toBe(0);
    expect(sceneIds(f.t.world, f.storyId)).not.toContain(dog());
  });
  it("is taken back with the casting", async () => {
    await f.begin();
    cast("Call the Tin Dog", [], { choice: "Rusty" });
    f.takeBack();
    f.takeBack();
    expect(fightNow(f.t.world, f.storyId)!.fighters).toHaveLength(3);
    expect(f.holding()).toBe("");
  });
});
