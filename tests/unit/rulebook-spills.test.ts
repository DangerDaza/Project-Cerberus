// What is laid on the ground of a fight's map out of a pack (docs/rulebook.md R238): Ball Bearings, Caltrops and a
// Hunting Trap, what each does to whoever comes into it, getting out of the trap, and what is in a pack of gear. Each
// against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ActionView, UseRequest } from "../../src/shared/rulebook-classes.ts";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { carriedNamed } from "../../src/shared/rulebook-carried.ts";
import { PACKS, inPack, opensSays, packsHold, takesOne, withPacks } from "../../src/shared/rulebook-packs.ts";
import { SPILLS, TRAP, TRAP_DC, spillName, spillOf } from "../../src/shared/rulebook-spills.ts";
import { gatherAsks } from "../../src/shared/rulebook-wield.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { boardNow, walkWay } from "../../src/server/rulebook/board.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { gatherShots, goodsOf, setGoods } from "../../src/server/rulebook/goods.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES } from "../../src/server/rulebook/tellwords.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const words = (id: string): string =>
  (book.section(id)?.section.blocks ?? book.entry(id)!.at.section.blocks)
    .map((b: RuleBlock) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
const gear = (id: string): string => words(`equipment/adventuring-gear/${id}`);

describe("what the book says", () => {
  it("of what is laid on the ground", () => {
    const [balls, caltrops, trap] = SPILLS as [(typeof SPILLS)[0], (typeof SPILLS)[0], (typeof SPILLS)[0]];
    expect(gear("ball-bearings-1-gp")).toContain(`They spread to cover a level, ${balls.feet}-foot-square area within ${balls.within} feet of yourself.`);
    expect(gear("ball-bearings-1-gp")).toContain(`A creature that enters this area for the first time on a turn must succeed on a DC ${balls.dc} Dexterity saving throw or have the Prone condition.`);
    expect(gear("ball-bearings-1-gp")).toContain(`It takes ${balls.minutes} minutes to recover the Ball Bearings.`);
    expect(gear("caltrops-1-gp")).toContain(`to cover a ${caltrops.feet}-foot-square area within ${caltrops.within} feet of yourself.`);
    expect(gear("caltrops-1-gp")).toContain(`must succeed on a DC ${caltrops.dc} Dexterity saving throw or take ${caltrops.hurts!.plus} Piercing damage and have its Speed reduced to 0 until the start of its next turn.`);
    expect(gear("caltrops-1-gp")).toContain(`It takes ${caltrops.minutes} minutes to recover the Caltrops.`);
    expect(gear("hunting-trap-5-gp")).toContain(`A creature that steps on the plate must succeed on a DC ${trap.dc} Dexterity saving throw or take ${trap.hurts!.count}d${trap.hurts!.sides} Piercing damage and have its Speed reduced to 0`);
    expect(gear("hunting-trap-5-gp")).toContain("its movement is limited by the length of the chain (typically 3 feet).");
    expect(gear("hunting-trap-5-gp")).toContain(`A creature can use its action to make a DC ${TRAP_DC} Strength (Athletics) check, freeing itself or another creature within its reach on a success. Each failed check deals 1 Piercing damage to the trapped creature.`);
    for (const id of ["ball-bearings-1-gp", "caltrops-1-gp", "hunting-trap-5-gp"]) expect(gear(id)).toContain("Utilize action");
  });
  it("of what is in each pack", () => {
    for (const [name, list] of Object.entries(PACKS)) {
      const id = ["burglars-pack-16-gp", "diplomats-pack-39-gp", "dungeoneers-pack-12-gp", "entertainers-pack-40-gp", "explorers-pack-10-gp", "priests-pack-33-gp", "scholars-pack-40-gp"].find((x) => x.startsWith(name.toLowerCase().replace(/'/g, "").replace(/ /g, "-")))!;
      expect(gear(id).replace(/\s+/g, " "), name).toContain(list);
      expect(inPack(name).length, name).toBeGreaterThan(5);
    }
  });
});

describe("packs", () => {
  it("hold what they hold beside what is loose, and are opened by the first thing used out of them", () => {
    const has = withPacks([{ name: "Dungeoneer's Pack", count: 1 }, { name: "Caltrops", count: 1 }]);
    expect(has.find((x) => x.name === "Caltrops")!.count).toBe(2);
    expect(has.find((x) => /oil/i.test(x.name))!.count).toBe(2);
    expect(takesOne([{ name: "Dungeoneer's Pack", count: 1 }, { name: "Caltrops", count: 1 }], "Caltrops")).toEqual({ things: [{ name: "Caltrops", count: -1 }] });
    const opened = takesOne([{ name: "Dungeoneer's Pack", count: 1 }], "Caltrops");
    expect(opened.opens).toBe("Dungeoneer's Pack");
    expect(opened.things[0]).toEqual({ name: "Dungeoneer's Pack", count: -1 });
    expect(opened.things.some((x) => x.name === "Caltrops")).toBe(false);
    expect(opened.things.find((x) => /torch/i.test(x.name))!.count).toBe(10);
  });
  it("gives a second one of the same kind a name of its own", () => {
    expect(spillName("Caltrops", [])).toBe("Caltrops");
    expect(spillName("Caltrops", ["Caltrops"])).toBe("Caltrops (2)");
    expect(spillOf("Caltrops (2)")).toBe(spillOf("Caltrops"));
  });
});

describe("laid in a fight", () => {
  let f: SpellFight;
  const fighter = (level = 5): Record<string, unknown> => ({ character: { cls: "class:fighter", level }, attacks: [blow("Spear")] });
  beforeEach(() => {
    f = spellFight([]);
  });
  afterEach(() => f.done());
  /** Sam with a pack at (8,13), Walter Brask at (8,8) and Sarah well out of the way, on open ground. */
  const begun = async (pack: string, more: { sam?: Record<string, unknown>; walter?: Record<string, unknown> } = {}): Promise<void> => {
    f.sheet("sam", { ...fighter(), ...more.sam });
    f.sheet("walter", { attacks: [blow("Club", 4, "Bludgeoning")], ...more.walter });
    setGoods(f.t.world, f.sam, pack);
    await f.begin("open");
    f.put(f.sam, 8, 13);
    f.put(f.walter, 8, 8);
    f.put(f.sarah, 2, 14);
  };
  const offered = (id: string, who = f.sam): ActionView | undefined => usesView(f.t.world, f.storyId).find((u) => u.personId === who)?.actions.find((a) => a.id === id);
  const use = (action: string, more: Partial<UseRequest> = {}): DiceRoll => useFeature(f.t.world, f.storyId, { personId: f.sam, action, ...more }, { writing: false });
  const walk = (who: number, ...path: [number, number][]): boolean => walkWay(f.t.world, f.storyId, who, { path: path.map(([x, y]) => ({ x, y })), feet: path.length * 5, to: { x: path.at(-1)![0], y: path.at(-1)![1] }, past: [], into: [], hurts: [] } as never);
  const at = (who: number): [number, number] => {
    const s = boardNow(f.t.world, f.storyId)!.stands.find((x) => x.personId === who)!;
    return [s.x, s.y];
  };
  const lying = (): string[] => lastingNow(f.t.world, f.storyId).flatMap((g) => (g.what === "lays" ? [g.source] : []));
  const has = (name: string): number => goodsOf(f.t.world, f.sam).things.find((x) => x.name === name)?.count ?? 0;

  it("caltrops are an action, lie where they were pointed at, and stop whoever treads on one", async () => {
    await begun("2 Caltrops");
    expect(offered("carried-caltrops")).toMatchObject({ takes: "action", why: "" });
    use("carried-caltrops", { place: { x: 8, y: 12 } });
    expect(f.last().text).toContain("Sam Calloway spreads a bag of caltrops over the ground.");
    expect(has("Caltrops")).toBe(1);
    expect(lying()).toEqual(["Caltrops"]);
    expect(f.left(f.sam).actions).toBe(0);
    f.until(f.walter);
    // A 10 against DC 15.
    walk(f.walter, [8, 9], [8, 10], [8, 11], [8, 12]);
    expect(at(f.walter)).toEqual([8, 12]);
    expect(f.hp(f.walter)).toBe(199);
    expect(f.held(f.walter).find((g) => g.what === "speed")).toMatchObject({ source: "Caltrops", until: "their-start" });
    expect(f.last().text).toContain("against: Caltrops, as they come onto the caltrops. Difficulty: 15.");
    expect(f.last().dice.check!.because).toContain("Walter Brask treads on a caltrop, and goes no farther for now.");
    expect(f.lines().at(-2)!.text).toContain("walks 20 feet, onto the caltrops");
    // Until the start of their next turn, and staying where they are asks nothing of them.
    const before = f.lines().length;
    f.until(f.sam);
    f.until(f.walter);
    expect(f.held(f.walter).filter((g) => g.what === "speed")).toEqual([]);
    expect(f.lines().slice(before).filter((l) => /caltrop/i.test(l.text))).toEqual([]);
  });

  it("who makes the saving throw walks on", async () => {
    await begun("Caltrops");
    use("carried-caltrops", { place: { x: 8, y: 12 } });
    f.until(f.walter);
    f.d20s(15);
    walk(f.walter, [8, 9], [8, 10], [8, 11], [8, 12], [7, 12]);
    expect(at(f.walter)).toEqual([7, 12]);
    expect(f.hp(f.walter)).toBe(200);
    expect(f.lines().some((l) => l.dice.check?.because?.includes("Walter Brask picks their way between the caltrops."))).toBe(true);
    expect(f.last().text).toContain("off the caltrops");
    expect(f.held(f.walter)).toEqual([]);
  });

  it("ball bearings cover four squares and bring whoever comes onto them down", async () => {
    await begun("Ball Bearings");
    use("carried-ball-bearings", { place: { x: 8, y: 12 } });
    f.until(f.walter);
    f.d20s(9);
    walk(f.walter, [8, 9], [8, 10], [8, 11]);
    expect(f.whats(f.walter)).toContain("prone");
    expect(f.hp(f.walter)).toBe(200);
  });

  it("a trap snaps once, holds until a check gets them out, and every failed one costs them a point", async () => {
    await begun("Hunting Trap");
    use("carried-hunting-trap", { place: { x: 8, y: 12 } });
    f.until(f.walter);
    walk(f.walter, [8, 9], [8, 10], [8, 11], [8, 12]);
    expect(f.hp(f.walter)).toBe(198);
    expect(lying()).toEqual([]);
    expect(f.held(f.walter).find((g) => g.source === TRAP)).toMatchObject({ what: "speed", breaks: 13, until: "fight" });
    f.until(f.sam);
    f.until(f.walter);
    expect(f.held(f.walter).some((g) => g.source === TRAP)).toBe(true);
    // The app plays an enemy: it pulls at the trap, or strikes at who stands beside it.
    grab(f.t.world, f.storyId, { personId: f.walter, does: "break" }, { writing: false });
    expect(f.hp(f.walter)).toBe(197);
    expect(f.last().text).toMatch(/1 Piercing/);
    f.until(f.sam);
    f.until(f.walter);
    f.d20s(13);
    grab(f.t.world, f.storyId, { personId: f.walter, does: "break" }, { writing: false });
    expect(f.held(f.walter).some((g) => g.source === TRAP)).toBe(false);
    expect(f.hp(f.walter)).toBe(197);
  });

  it("nobody who stands there already, or flies over it, or has made theirs this turn makes one", async () => {
    await begun("Caltrops");
    f.put(f.walter, 8, 12);
    use("carried-caltrops", { place: { x: 8, y: 12 } });
    expect(f.hp(f.walter)).toBe(200);
    expect(f.held(f.walter).some((g) => g.what === "within" && g.source === "Caltrops")).toBe(true);
    f.until(f.walter);
    expect(f.hp(f.walter)).toBe(200);
    f.d20s(20, 1);
    walk(f.walter, [8, 11]);
    walk(f.walter, [8, 12]);
    walk(f.walter, [8, 11]);
    walk(f.walter, [8, 12]);
    expect(f.hp(f.walter)).toBe(200);
    expect(f.lines().filter((l) => l.dice.check?.because?.some((x) => x.includes("between the caltrops")))).toHaveLength(1);
  });

  it("is laid only within reach, on free ground, and only in a fight on a map", async () => {
    await begun("Caltrops");
    expect(() => use("carried-caltrops", { place: { x: 8, y: 10 } })).toThrow(/5 feet/);
    expect(has("Caltrops")).toBe(1);
    expect(f.left(f.sam).actions).toBe(1);
    // Ball Bearings want "a level, 10-foot-square area", and a boulder is none.
    setGoods(f.t.world, f.sam, "Caltrops, Ball Bearings");
    f.put(f.sam, 12, 14);
    expect(() => use("carried-ball-bearings", { place: { x: 14, y: 13 } })).toThrow(/level ground/);
    f.put(f.sam, 8, 13);
    // With no place given it goes between them and the nearest enemy.
    use("carried-caltrops");
    expect(f.last().dice.gives!.find((g) => g.what === "lays")!.at).toMatchObject({ from: { x: 8.5, y: 12.5 } });
  });

  it("outside a fight, and in one with no map, nothing is laid, and the reason is there to read", async () => {
    f.sheet("sam", fighter());
    setGoods(f.t.world, f.sam, "Caltrops");
    await f.story();
    expect(offered("carried-caltrops")!.why).toMatch(/say in the story where it goes/i);
    expect(() => use("carried-caltrops")).toThrow(/map of a fight/);
    expect(has("Caltrops")).toBe(1);
  });

  it("a second bag lies beside the first under a name of its own, and both are there for the map", async () => {
    await begun("2 Caltrops");
    use("carried-caltrops", { place: { x: 8, y: 12 } });
    f.next();
    f.until(f.sam);
    use("carried-caltrops", { place: { x: 9, y: 12 } });
    expect(lying().sort()).toEqual(["Caltrops", "Caltrops (2)"]);
    expect(has("Caltrops")).toBe(0);
  });

  it("whoever is driven onto it makes one too, and a trap's chain holds against a push", async () => {
    await begun("Caltrops, Hunting Trap");
    use("carried-caltrops", { place: { x: 8, y: 12 } });
    f.until(f.sarah);
    f.put(f.walter, 8, 11);
    f.put(f.sarah, 8, 10);
    const shove = (): DiceRoll => grab(f.t.world, f.storyId, { personId: f.sarah, targetId: f.walter, does: "push" }, { writing: false });
    f.d20s(1);
    shove();
    expect(at(f.walter)).toEqual([8, 12]);
    expect(f.lines().some((l) => l.dice.check?.because?.some((x) => x.includes("treads on a caltrop")))).toBe(true);
    // And out of a trap nobody is pushed.
    f.next();
    f.until(f.sam);
    use("carried-hunting-trap", { place: { x: 7, y: 12 } });
    f.until(f.walter);
    walk(f.walter, [7, 12]);
    expect(f.held(f.walter).some((g) => g.source === TRAP)).toBe(true);
    f.next();
    f.until(f.sarah);
    f.put(f.sarah, 8, 12);
    shove();
    expect(at(f.walter)).toEqual([7, 12]);
    expect(f.last().text).toContain("The chain of the hunting trap keeps Walter Brask where they are.");
  });

  it("whoever flies goes over it, and comes onto it by coming down", async () => {
    await begun("Caltrops", { walter: { vitals: vitals(200, { fly: { feet: 60 } }) } });
    use("carried-caltrops", { place: { x: 8, y: 12 } });
    f.until(f.walter);
    walkWay(f.t.world, f.storyId, f.walter, { path: [9, 10, 11, 12].map((y) => ({ x: 8, y })), feet: 20, to: { x: 8, y: 12 }, past: [], into: [], hurts: [], rise: { feet: 10, to: 10 } } as never);
    expect(at(f.walter)).toEqual([8, 12]);
    expect(f.whats(f.walter)).not.toContain("within");
    expect(f.hp(f.walter)).toBe(200);
    // Down on the ground they are on it, and that is coming onto it.
    grab(f.t.world, f.storyId, { personId: f.walter, targetId: f.walter, does: "height", feet: 0 }, { writing: false });
    expect(f.hp(f.walter)).toBe(199);
  });

  it("an enemy the app plays goes round it where there is a way round, and pulls at the trap that holds them", async () => {
    await begun("Hunting Trap");
    use("carried-hunting-trap", { place: { x: 8, y: 12 } });
    f.next();
    f.until(f.walter);
    f.play();
    expect(at(f.walter)).not.toEqual([8, 12]);
    expect(f.hp(f.walter)).toBe(200);
    expect(lying()).toEqual([TRAP]);
  });

  it("held in the trap with nobody in reach, an enemy the app plays pulls at it", async () => {
    await begun("Hunting Trap");
    use("carried-hunting-trap", { place: { x: 8, y: 12 } });
    f.until(f.walter);
    f.dies(1);
    walk(f.walter, [8, 9], [8, 10], [8, 11], [8, 12]);
    f.put(f.sam, 3, 3);
    f.next();
    f.until(f.walter);
    f.d20s(19);
    f.play();
    expect(f.lines().some((l) => l.text.includes("strains to pull the hunting trap off their own leg"))).toBe(true);
    expect(f.held(f.walter).some((g) => g.source === TRAP)).toBe(false);
  });

  it("a friend beside them frees somebody, and nobody farther off does", async () => {
    await begun("Hunting Trap");
    use("carried-hunting-trap", { place: { x: 8, y: 12 } });
    f.until(f.sarah);
    f.put(f.sarah, 8, 11);
    f.d20s(1);
    walk(f.sarah, [8, 12]);
    expect(f.hp(f.sarah)).toBe(58);
    f.next();
    f.until(f.sam);
    f.put(f.sam, 8, 15);
    const free = (): DiceRoll => grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.sarah, does: "break" }, { writing: false });
    expect(free).toThrow(/reach|feet/);
    f.put(f.sam, 8, 13);
    f.d20s(12);
    free();
    expect(f.hp(f.sarah)).toBe(57);
    expect(f.last().text).toContain("strains to pull the hunting trap off Sarah");
    f.next();
    f.until(f.sam);
    f.d20s(13);
    free();
    expect(f.held(f.sarah)).toEqual([]);
  });

  it("stays where it lies when whoever laid it goes down, and when they leave", async () => {
    await begun("Caltrops");
    use("carried-caltrops", { place: { x: 8, y: 12 } });
    changeHitPoints(f.t.world, f.storyId, { action: "damage", personId: f.sam, amount: 60, kind: "" }, { writing: false });
    expect(lying()).toEqual(["Caltrops"]);
    f.until(f.walter);
    f.put(f.walter, 8, 11);
    walk(f.walter, [8, 12]);
    expect(f.hp(f.walter)).toBe(199);
    fightDo(f.t.world, f.storyId, { do: "leave", personId: f.sam }, { writing: false });
    expect(lying()).toEqual(["Caltrops"]);
  });

  it("whoever it hurts was struck by nobody, and no spell did it", async () => {
    await begun("Caltrops");
    use("carried-caltrops", { place: { x: 8, y: 12 } });
    f.until(f.walter);
    walk(f.walter, [8, 9], [8, 10], [8, 11], [8, 12]);
    expect(f.last().dice.check).not.toHaveProperty("spell");
    expect(JSON.stringify(f.last().dice)).not.toContain("dealer");
  });

  it("is picked up again after the fight, all of it, once", async () => {
    await begun("2 Caltrops, Hunting Trap");
    use("carried-caltrops", { place: { x: 8, y: 12 } });
    f.next();
    f.until(f.sam);
    use("carried-caltrops", { place: { x: 9, y: 12 } });
    f.next();
    f.until(f.sam);
    use("carried-hunting-trap", { place: { x: 7, y: 12 } });
    const gather = () => f.t.play.getState(f.t.world, f.storyId).rulebook?.goods?.find((g) => g.personId === f.sam)?.gather;
    expect(gather()).toBeUndefined();
    fightDo(f.t.world, f.storyId, { do: "end", how: "won" }, { writing: false });
    expect(gather()).toEqual([{ thing: "Caltrops", shot: 2, back: 2, laid: 10 }, { thing: "Hunting Trap", shot: 1, back: 1, laid: 0 }]);
    expect(gatherAsks("Sam", gather()!)).toBe("In the fight that just ended Sam laid 2 Caltrops and 1 Hunting Trap on the ground. Picking all of it up takes 20 minutes.");
    gatherShots(f.t.world, f.storyId, { personId: f.sam }, { writing: false });
    expect([has("Caltrops"), has("Hunting Trap")]).toEqual([2, 1]);
    expect(f.last().text).toBe("Sam Calloway spends 20 minutes picking up what they laid on the ground in the fight: 2 Caltrops and 1 Hunting Trap.");
    expect(gather()).toBeUndefined();
  });

  it("told in a fight, it is laid as the button would, out of the pack it is in", async () => {
    await begun("Dungeoneer's Pack");
    expect(packsHold(goodsOf(f.t.world, f.sam).things, (name) => carriedNamed(name) !== undefined)).toEqual(["in the Dungeoneer's Pack: Caltrops, 2 flasks of Oil, Rope, Tinderbox, 10 Torches"]);
    await tellInFight(f.t.app, f.t.world, f.storyId, { text: "I spread the caltrops in front of me." }, { writing: false });
    expect(lying()).toEqual(["Caltrops"]);
    expect(f.left(f.sam).actions).toBe(0);
    expect(has("Dungeoneer's Pack")).toBe(0);
    expect(TELL_RULES).toContain("Caltrops, Ball Bearings and a Hunting Trap are laid on the ground");
    expect(["a bag of caltrops", "Pouch of Ball Bearings", "hunting traps"].map(carriedNamed)).toEqual(["carried-caltrops", "carried-ball-bearings", "carried-hunting-trap"]);
  });

  it("taken back, it is in the pack again and no longer on the ground", async () => {
    await begun("Dungeoneer's Pack");
    expect(offered("carried-caltrops")).toMatchObject({ why: "" });
    use("carried-caltrops", { place: { x: 8, y: 12 } });
    expect(f.last().dice.use!.notes).toContain(opensSays("Sam Calloway", "Dungeoneer's Pack"));
    expect(has("Dungeoneer's Pack")).toBe(0);
    expect(has("Torches") + has("Torch")).toBe(10);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(lying()).toEqual([]);
    expect(has("Dungeoneer's Pack")).toBe(1);
  });

  it("Fast Hands makes it a Bonus Action of a Thief's", async () => {
    await begun("Caltrops", { sam: { character: { cls: "class:rogue", level: 3, species: null, background: null, choices: { method: "own", scores: { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 }, subclass: true } } } });
    expect(offered("carried-caltrops")?.takes).toBe("bonus");
  });
});
