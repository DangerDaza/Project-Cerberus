// Monsters that go over people and take them in (docs/rulebook.md R235): a Gelatinous Cube's Engulf and a Water
// Elemental's Whelm, each by its own stat block's words, and then in a fight, with a map and without. And getting
// somebody out of them, which is a friend's to do as well.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, actsOf } from "../../src/shared/rulebook-acts.ts";
import { boardOf, insideOf, standOf } from "../../src/shared/rulebook-board.ts";
import { chokedLevels } from "../../src/shared/rulebook-clings.ts";
import { breakButton, breakable, freeable } from "../../src/shared/rulebook-breakfree.ts";
import { asideOf, bulk, engulfGives, readOver, swathsOf, type Over } from "../../src/shared/rulebook-engulf.ts";
import { givenWords, lastingOf, type Given } from "../../src/shared/rulebook-lasting.ts";
import { overlap, squaresApart, type Ground, type Other, type Stand } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { outOfReach } from "../../src/shared/rulebook-wards.ts";
import { boardNow, mapView, walkWay } from "../../src/server/rulebook/board.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "");
const quiet = { writing: false };
const printed = (creature: string, name: string): string => plain(book.entry(entry(creature).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name).startsWith(name))!.text);
const reads = (creature: string, name: string) => actsOf(beast(creature)).find((a) => a.name === name)!;
const CUBE = "Gelatinous Cube";
const WATER = "Water Elemental";
const MOUND = "Shambling Mound";

describe("what the book says", () => {
  it("two monsters go over whoever is in the way, and each is read from its own words", () => {
    const acid = { count: 3, sides: 6, plus: 0, kind: "Acid" };
    expect(reads(CUBE, "Engulf")).toMatchObject({ ability: "dex", dc: 12, who: { is: "over", moves: "speed", most: 4 }, damage: [acid], half: true, engulfs: { breaks: 12, saps: acid, what: ["restrained"], stings: acid } });
    expect(reads(WATER, "Whelm")).toMatchObject({
      ability: "str", dc: 15, limit: { is: "recharge", from: 4 }, who: { is: "over", moves: "own", most: 2 }, damage: [{ count: 4, sides: 8, plus: 4, kind: "Bludgeoning" }], half: true,
      grip: { escape: 14, what: ["restrained"], saps: { count: 2, sides: 8, plus: 0, kind: "Bludgeoning" }, size: "large", sweeps: { breaks: 14, drowns: true } },
    });
    expect(book.ofKind("creature").filter((c) => actsOf(beast(c.name)).some((a) => a.who.is === "over" && (a.engulfs || a.grip))).map((c) => c.name).sort()).toEqual([CUBE, WATER]);
    expect(readOver("Strength Saving Throw: DC 15, each creature in the elemental's space. Failure: The target is wet.")).toBeUndefined();
  });

  it("a Shambling Mound's Engulf is a grip, with whoever it has in its space", () => {
    expect(reads(MOUND, "Engulf").grip).toMatchObject({ escape: 14, one: true, sweeps: { light: true }, starts: { count: 3, sides: 6, kind: "Lightning" } });
    expect(printed(MOUND, "Engulf")).toContain("The target is pulled into the shambling mound's space");
    expect(printed(MOUND, "Engulf")).toContain("When the shambling mound moves, the Grappled target moves with it, costing it no extra movement.");
  });

  it("the sentences they go by", () => {
    const cube = printed(CUBE, "Ooze Cube");
    expect(cube).toContain("the cube can hold one Large creature or up to four Medium or Small creatures inside itself at a time.");
    expect(cube).toContain("As an action, a creature within 5 feet of the cube can pull a creature or an object out of the cube by succeeding on a DC 12 Strength (Athletics) check, and the puller takes 10 (3d6) Acid damage.");
    expect(printed(CUBE, "Engulf")).toContain("If there is no unoccupied space, the target fails the save instead.");
    expect(printed(WATER, "Water Form")).toContain("The elemental can enter an enemy's space and stop there.");
    expect(printed(WATER, "Whelm")).toContain("is suffocating unless it can breathe water");
  });

  it("whoever breathes water is known by their own stat block", () => {
    const wet = book.ofKind("creature").filter((c) => beast(c.name).features?.includes("breathes-water")).map((c) => c.name);
    for (const name of ["Merfolk Skirmisher", "Giant Toad", "Hunter Shark", "Kraken"]) expect(wet, name).toContain(name);
    for (const name of ["Goblin Warrior", CUBE, "Wolf"]) expect(wet, name).not.toContain(name);
  });
});

describe("the way it takes", () => {
  const open: Ground = { id: "test", name: "", rows: Array.from({ length: 12 }, () => ".".repeat(16)) };
  const me: Stand = { personId: 1, x: 2, y: 4, size: "large" };
  const other = (personId: number, x: number, y: number, more: Partial<Other> = {}): Other => ({ personId, x, y, size: "medium", ally: false, helpless: false, ...more });
  const go = (others: Other[], feet: number, over: Over = { is: "over", moves: "speed", most: 4 }, room = 4, more: object = {}) => swathsOf(open, { walker: me, others, strikers: [] }, feet, over, room, more);
  const sets = (all: ReturnType<typeof go>): string[] => [...new Set(all.map((s) => [...s.caught].sort().join("+")))].sort();

  it("goes as far as its feet take it, where somebody's space is twice as hard to go through", () => {
    // It fills two squares by two, so somebody two squares from its corner is one step away, and that step costs 10 feet.
    expect(sets(go([other(2, 4, 4)], 5))).toEqual([]);
    expect(go([other(2, 4, 4)], 10).map((s) => s.way.feet)).toContain(10);
    expect(sets(go([other(2, 5, 4)], 10))).toEqual([]);
    expect(sets(go([other(2, 5, 4)], 15))).toEqual(["2"]);
  });

  it("takes in no more than it has room for, and nobody who is too large", () => {
    const row = [other(2, 4, 4), other(3, 4, 5)];
    expect(sets(go(row, 15))).toContain("2+3");
    expect(sets(go(row, 15, undefined, 1)).every((s) => s.length === 1)).toBe(true);
    expect(sets(go([other(2, 4, 4, { size: "large" })], 15))).toEqual(["2"]);
    expect(sets(go([other(2, 4, 4, { size: "large" })], 15, undefined, 3))).toEqual([]);
    expect(sets(go([other(2, 4, 4, { size: "huge" })], 30))).toEqual([]);
    expect([bulk("medium", 4), bulk("large", 4), bulk("huge", 4)]).toEqual([1, 4, null]);
  });

  it("a friend in the way is caught as well, and no friend is stood upon", () => {
    expect(sets(go([other(2, 4, 4, { ally: true })], 15))).toEqual(["2"]);
    const own: Over = { is: "over", moves: "own", most: 2 };
    expect(sets(go([other(2, 4, 4, { ally: true })], 15, own, 2))).toEqual([]);
    expect(sets(go([other(2, 4, 4)], 15, own, 2))).toEqual(["2"]);
  });

  it("whoever is in its space already is caught without a step", () => {
    const own: Over = { is: "over", moves: "own", most: 2 };
    expect(go([], 0, own, 1, { has: [7] })).toMatchObject([{ caught: [7], way: { path: [], feet: 0 } }]);
  });

  it("whoever gets out of its way stands beside it, or nowhere", () => {
    const over = { ...me, x: 4, y: 4 };
    const at = asideOf(open, over, { personId: 2, x: 4, y: 4, size: "medium" }, [])!;
    expect(squaresApart({ ...at, size: "medium" }, over)).toBe(1);
    const walled: Ground = { id: "test", name: "", rows: ["####", "#..#", "#..#", "####"] };
    expect(asideOf(walled, { ...me, x: 1, y: 1 }, { personId: 2, x: 1, y: 1, size: "medium" }, [])).toBeUndefined();
  });
});

describe("what it leaves on somebody", () => {
  const act = reads(CUBE, "Engulf").engulfs!;
  const on = (chokes: boolean): Given[] => lastingOf([{ fight: { type: "start", order: [] } } as never, { gives: engulfGives({ personId: 1, who: "Sam", by: 3, source: "Engulf" }, act, ["restrained"], chokes) } as never]);

  it("they are out of everybody's reach, with a way out of their own and for a friend", () => {
    const now = on(true);
    expect(now.map((g) => g.what).sort()).toEqual(["choking", "hushed", "restrained", "swallowed"]);
    expect(on(false).map((g) => g.what)).not.toContain("choking");
    const who = (id: number) => ({ id, name: `P${id}` });
    expect(outOfReach(now, who(2), who(1))).toBe("P1 has been engulfed, and nothing outside gets to them.");
    expect(outOfReach(now, who(1), who(2))).toBe("P1 has been engulfed, and gets at nothing outside.");
    expect(outOfReach(now, who(1), who(3))).toBe("");
    expect(breakable(now, 1)).toHaveLength(1);
    expect(freeable(now, [1])).toHaveLength(1);
    expect(breakButton("Engulf", "", "Bob")).toBe("Get out of Bob");
    expect(breakButton("Engulf", "", "Bob", "Sam")).toBe("Pull Sam out of Bob");
  });

  it("says what it does, and what pulling them out does", () => {
    const words = givenWords(on(true).find((g) => g.what === "swallowed")!);
    expect(words).toContain("Sam has been engulfed, and nothing outside gets to them");
    expect(words).toContain("3d6 Acid damage to whoever pulls them out of it");
  });

  it("whoever has hold of somebody in its space has others get at them as at it", () => {
    const line = (gives: unknown[]) => ({ gives }) as never;
    const stands: Stand[] = [{ personId: 1, x: 6, y: 2, size: "medium" }, { personId: 2, x: 4, y: 3, size: "medium" }, { personId: 3, x: 2, y: 2, size: "large" }];
    const ground: Ground = { id: "test", name: "", rows: Array.from({ length: 8 }, () => ".".repeat(8)) };
    const swept = { what: "swept", personId: 1, who: "Sam", by: 3, source: "Whelm", until: "fight", upon: "grappled" };
    const start = { fight: { type: "start", order: [] }, board: { ground, stands } } as never;
    const board = boardOf([start, line([swept])])!;
    expect(board.stands.map((s) => s.personId)).toEqual([2, 3]);
    expect(standOf(board, 1)).toEqual({ personId: 1, x: 2, y: 2, size: "large" });
    expect(insideOf(board, 1)).toBeUndefined();
    // With the end of the grip they are beside it, as large as they were.
    const after = boardOf([start, line([swept]), { lifts: [{ personId: 1, what: "grappled", by: 3, source: "Whelm" }] } as never])!;
    const sam = standOf(after, 1)!;
    expect(sam.size).toBe("medium");
    expect(squaresApart(sam, standOf(after, 3)!)).toBe(1);
  });
});

/** Enough to fell whatever has 40 Hit Points, and nothing with 200. */
const AXE = { ...blow("Axe"), damage: [{ count: 1, sides: 8, plus: 50, kind: "Slashing" as const }] };

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Fire Bolt", "Fireball"]);
  });
  afterEach(() => f.done());

  const board = () => boardNow(f.t.world, f.storyId)!;
  const at = (who: number): Stand => standOf(board(), who)!;
  const uses = (name: string, ...targets: number[]): void => void useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}${name}`, targets }, quiet);
  const pulls = (who: number, held: number, source: string): void => void grab(f.t.world, f.storyId, { personId: who, targetId: held, does: "break", by: f.walter, source }, quiet);
  /** Walter Brask walks so many squares that way, as the app has him do on his turn. */
  const walks = (by: { x: number; y: number }, squares: number): void => {
    const { x, y } = at(f.walter);
    walkWay(f.t.world, f.storyId, f.walter, { path: Array.from({ length: squares }, (_, i) => ({ x: x + by.x * (i + 1), y: y + by.y * (i + 1) })), feet: squares * 5, to: { x: x + by.x * squares, y: y + by.y * squares }, past: [], into: [], hurts: [] });
  };
  const lineWith = (words: string): string | undefined => f.lines().map((l) => l.text).findLast((x) => x.includes(words));
  /** Walter Brask is this monster, with Hit Points of his own, in the middle of the open. Sam stands a square off it, and Sarah behind Sam. */
  async function against(name: string, ground?: string, hpMax = 200, more: object = {}): Promise<void> {
    const c = beast(name);
    f.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax, initiative: 0 } });
    for (const who of ["sam", "sarah"] as const) f.sheet(who, { attacks: [blow("Fists", 4, "Bludgeoning"), AXE], ...more });
    await f.begin(ground);
    f.until(f.walter);
    if (!ground) return;
    const { x, y } = at(f.walter);
    f.put(f.sam, x + 2, y);
    f.put(f.sarah, x + 2, y + 3);
  }

  for (const ground of [undefined, "open"])
    describe(ground ? "on a map" : "with no map", () => {
      it("a Gelatinous Cube closes over somebody, and the acid and the want of air are at them from then on", async () => {
        await against(CUBE, ground);
        const before = f.hp(f.sam);
        uses("Engulf", f.sam);
        expect(f.last().text).toContain("Walter Brask closes over Sam Calloway, who hangs in it and can hardly move or breathe.");
        expect(f.whats(f.sam).sort()).toEqual(["choking", "hushed", "restrained", "swallowed"]);
        expect(f.hp(f.sam)).toBe(before - 6);
        expect(f.left(f.walter).actions).toBe(0);
        f.next();
        f.until(f.sam);
        // No word of theirs comes out of there.
        expect(() => f.cast("Fire Bolt", [f.walter])).toThrow();
        f.next();
        expect(lineWith("Sam Calloway cannot breathe")).toBeDefined();
        expect(chokedLevels(lastingNow(f.t.world, f.storyId), f.sam)).toBe(1);
        f.until(f.walter);
        expect(f.hp(f.sam)).toBe(before - 12);
        expect(lineWith("Acid damage")).toContain("Engulf");
      });

      it("they fight their way out of it, and are on their feet", async () => {
        await against(CUBE, ground);
        uses("Engulf", f.sam);
        f.next();
        f.until(f.sam);
        pulls(f.sam, f.sam, "Engulf");
        expect(f.last().text).toContain("Sam Calloway fights to get out of Walter Brask.");
        expect(f.last().text).toContain("Walter Brask keeps hold of Sam Calloway.");
        expect(f.whats(f.sam)).toContain("swallowed");
        f.next();
        f.until(f.sam);
        const hp = f.hp(f.sam);
        f.d20s(19);
        pulls(f.sam, f.sam, "Engulf");
        expect(f.last().text).toContain("Sam Calloway is out of it.");
        // With air to breathe again, the Exhaustion the want of it gave goes as well.
        expect(f.whats(f.sam)).toEqual([]);
        expect(f.hp(f.sam)).toBe(hp);
        if (ground) expect(squaresApart(at(f.sam), at(f.walter))).toBe(1);
      });

      it("a friend pulls them out, and the acid has the friend's arms", async () => {
        await against(CUBE, ground);
        uses("Engulf", f.sam);
        f.next();
        f.until(f.sarah);
        if (ground) f.put(f.sarah, at(f.walter).x + 2, at(f.walter).y);
        const hp = f.hp(f.sarah);
        f.d20s(12);
        pulls(f.sarah, f.sam, "Engulf");
        expect(lineWith("reaches into")).toContain("Sarah reaches into Walter Brask to pull Sam Calloway out.");
        expect(f.whats(f.sam)).toEqual([]);
        expect(f.hp(f.sarah)).toBe(hp - 6);
        expect(f.left(f.sarah).actions).toBe(0);
        // Both lines are one thing she did.
        f.t.play.takeBackInFight(f.t.world, f.storyId);
        expect(f.whats(f.sam)).toContain("swallowed");
        expect(f.hp(f.sarah)).toBe(hp);
        // And it costs her the same where he stays in there.
        f.d20s(5);
        pulls(f.sarah, f.sam, "Engulf");
        expect(f.whats(f.sam)).toContain("swallowed");
        expect(f.hp(f.sarah)).toBe(hp - 6);
      });

      it("slain, it falls apart and lets them go", async () => {
        await against(CUBE, ground, 40);
        uses("Engulf", f.sam);
        f.next();
        f.until(f.sarah);
        if (ground) f.put(f.sarah, at(f.walter).x + 2, at(f.walter).y);
        f.hit(f.sarah, f.walter, "Axe");
        expect(f.whats(f.sam)).toEqual([]);
        expect(lineWith("is out of it")).toBe("Sam Calloway is out of it.");
      });

      it("whoever is quick enough takes half, and is not in it", async () => {
        await against(CUBE, ground);
        f.d20s(12);
        const hp = f.hp(f.sam);
        uses("Engulf", f.sam);
        expect(f.hp(f.sam)).toBe(hp - 3);
        expect(f.whats(f.sam)).toEqual([]);
        if (ground) expect(overlap(at(f.sam), at(f.walter))).toBe(false);
      });

      it("a Water Elemental sweeps somebody up in a grip, and they drown in it", async () => {
        await against(WATER, ground);
        const hp = f.hp(f.sam);
        uses("Whelm", f.sam);
        expect(f.hp(f.sam)).toBe(hp - 12);
        expect(f.last().text).toContain("Walter Brask sweeps Sam Calloway up, and there is no air in it.");
        expect(f.whats(f.sam).sort()).toEqual(["choking", "grappled", "restrained", "swept"]);
        f.next();
        f.until(f.sarah);
        // He is in there and no farther: a friend gets at him still, and can pull him out of it, at no cost.
        if (ground) f.put(f.sarah, at(f.walter).x + 2, at(f.walter).y);
        const hers = f.hp(f.sarah);
        f.d20s(14);
        pulls(f.sarah, f.sam, "Whelm");
        expect(f.whats(f.sam)).toEqual([]);
        expect(f.hp(f.sarah)).toBe(hers);
        if (ground) expect(at(f.sam)).toMatchObject({ size: "medium" });
      });

      it("and is out of that grip as of any other, and not by pulling at it", async () => {
        await against(WATER, ground);
        uses("Whelm", f.sam);
        f.next();
        f.until(f.sam);
        expect(() => pulls(f.sam, f.sam, "Whelm")).toThrow("Nothing holds Sam Calloway that an action of theirs ends.");
        f.d20s(14);
        grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.walter, does: "escape" }, quiet);
        expect(f.whats(f.sam)).toEqual([]);
      });

      it("whoever breathes water has air in it", async () => {
        await against(WATER, ground, 200, { features: ["breathes-water"] });
        uses("Whelm", f.sam);
        expect(f.last().text).toContain("Walter Brask sweeps Sam Calloway up.");
        expect(f.whats(f.sam)).not.toContain("choking");
      });
    });

  it("on a map the cube comes over them with its Speed once more, and nobody gets an opening at it", async () => {
    await against(CUBE, "open");
    const { x, y } = at(f.walter);
    f.put(f.sam, x + 3, y);
    f.put(f.sarah, x, y + 2);
    const feet = f.left(f.walter);
    uses("Engulf", f.sam);
    expect(at(f.walter).x).toBeGreaterThan(x);
    expect(f.left(f.walter).feet).toEqual(feet.feet);
    expect(f.lines().some((l) => l.text.includes("Opportunity Attack"))).toBe(false);
    expect(insideOf(board(), f.sam)).toBe(f.walter);
    expect(mapView(f.t.world, f.storyId)!.inside).toHaveLength(1);
    // Two lines, and one thing it did.
    const [walk, use] = f.lines().slice(-2);
    expect(walk!.dice.tell!.moved).toMatchObject({ personId: f.walter, over: "Engulf" });
    expect(use!.dice.use!.saves).toHaveLength(1);
    // And what it has inside goes where it goes.
    f.next();
    f.until(f.walter);
    walks({ x: 0, y: 1 }, 3);
    expect(standOf(board(), f.sam)).toMatchObject({ x: at(f.walter).x, y: at(f.walter).y });
  });

  it("gets over nobody who is too far for it, and says so", async () => {
    await against(CUBE, "open");
    f.put(f.sam, at(f.walter).x + 6, at(f.walter).y);
    f.put(f.sarah, at(f.walter).x + 6, at(f.walter).y + 2);
    expect(() => uses("Engulf", f.sam)).toThrow("Walter Brask cannot get over Sam Calloway from where they stand.");
    expect(f.left(f.walter).actions).toBe(1);
    const view = usesView(f.t.world, f.storyId).find((u) => u.personId === f.walter)!.actions.find((a) => a.name === "Engulf")!;
    expect(view.why).toBe("There is nobody they can get over from where they stand.");
  });

  it("catches two at once, and one save apart from the other", async () => {
    await against(CUBE, "open");
    f.put(f.sarah, at(f.walter).x + 2, at(f.walter).y + 1);
    f.d20s(5, 18);
    uses("Engulf", f.sam, f.sarah);
    const { saves } = f.last().dice.use!;
    expect(saves).toHaveLength(2);
    const [inIt, out] = saves![0]!.success ? [f.sarah, f.sam] : [f.sam, f.sarah];
    expect(insideOf(board(), inIt)).toBe(f.walter);
    expect(squaresApart(at(out), at(f.walter))).toBe(1);
    expect(overlap(at(out), at(f.walter))).toBe(false);
  });

  it("a saving throw it asked for is made again from where the cube stands by then", async () => {
    // Sarah has Heroic Inspiration, as every Human does after a Long Rest.
    const human = { cls: "class:rogue", level: 1, species: "species:human", background: null, choices: { method: "own", scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, subclass: false } };
    await against(CUBE, "open", 200, { character: human });
    f.put(f.sam, at(f.walter).x + 9, at(f.walter).y);
    f.put(f.sarah, at(f.walter).x + 3, at(f.walter).y);
    const from = at(f.walter);
    f.d20s(5);
    uses("Engulf", f.sarah);
    expect(f.whats(f.sarah)).toContain("swallowed");
    const stood = at(f.walter);
    const made = f.lines().length;
    const hers = inspireView(f.t.world, f.storyId).find((v) => v.personId === f.sarah)!;
    f.d20s(18);
    throwAgain(f.t.world, f.storyId, { messageId: hers.messageId, at: hers.dice.find((d) => d.sides === 20)!.at }, quiet);
    expect(f.lines()).toHaveLength(made);
    expect(at(f.walter)).toMatchObject({ x: stood.x, y: stood.y });
    expect(f.whats(f.sarah)).toEqual([]);
    expect(squaresApart(at(f.sarah), stood)).toBe(1);
    // The walk and the action are still one thing to take back.
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(at(f.walter)).toEqual(from);
    expect(f.left(f.walter).actions).toBe(1);
  });

  it("the elemental takes two along, and hurts whoever it has in it again without a step", async () => {
    await against(WATER, "open");
    f.put(f.sarah, at(f.walter).x + 2, at(f.walter).y + 1);
    uses("Whelm", f.sam, f.sarah);
    expect(f.whats(f.sam)).toContain("swept");
    expect(f.whats(f.sarah)).toContain("swept");
    const was = at(f.walter);
    f.next();
    f.until(f.walter);
    // A 2 on the d6 does not bring it back; the next turn's 6 does.
    expect(() => uses("Whelm", f.sam)).toThrow("Whelm is used up");
    f.next();
    f.until(f.sarah);
    f.dies(6);
    f.next();
    f.until(f.walter);
    f.dies(2);
    const hp = f.hp(f.sam);
    uses("Whelm", f.sam);
    expect(f.last().dice.use!.saves).toHaveLength(2);
    expect(f.hp(f.sam)).toBe(hp - 12);
    expect(at(f.walter)).toMatchObject({ x: was.x, y: was.y });
  });

  it("a fireball gets whoever the elemental has as it gets the elemental, and spares whoever the cube has", async () => {
    for (const [name, act, both] of [[WATER, "Whelm", true], [CUBE, "Engulf", false]] as const) {
      await against(name, "open");
      f.put(f.sarah, at(f.walter).x + 2, at(f.walter).y);
      f.put(f.sam, at(f.walter).x + 8, at(f.walter).y);
      uses(act, f.sarah);
      expect(f.whats(f.sarah).length, name).toBeGreaterThan(0);
      f.next();
      f.until(f.sam);
      f.cast("Fireball", [f.walter]);
      expect(f.last().dice.cast!.results.map((r) => r.targetId).sort(), name).toEqual((both ? [f.sarah, f.walter] : [f.walter]).sort());
    }
  });

  it("whoever goes down to 0 in the cube is in it all the same, and the elemental leaves them beside it", async () => {
    for (const [name, act, has] of [[CUBE, "Engulf", true], [WATER, "Whelm", false]] as const) {
      // The world spares Sam Calloway, who lies there at 0 Hit Points.
      await against(name, "open", 200, { vitals: vitals(3) });
      f.put(f.sarah, at(f.walter).x + 9, at(f.walter).y);
      uses(act, f.sam);
      expect(f.hp(f.sam), name).toBe(0);
      expect(f.whats(f.sam).some((w) => w === "swallowed" || w === "swept"), name).toBe(has);
      expect(overlap(at(f.sam), at(f.walter)), name).toBe(has);
    }
  });

  it("the grip over, they stand beside it: the elemental is down, or cannot act", async () => {
    await against(WATER, "open", 40);
    uses("Whelm", f.sam);
    f.next();
    f.until(f.sarah);
    f.put(f.sarah, at(f.walter).x + 2, at(f.walter).y);
    f.hit(f.sarah, f.walter, "Axe");
    expect(lastingNow(f.t.world, f.storyId).some((g) => g.what === "swept")).toBe(false);
    expect(at(f.sam).size).toBe("medium");
    expect(board().inside).toBeUndefined();
  });

  it("a Shambling Mound has whoever it engulfs in its space, and is no slower for it", async () => {
    await against(MOUND, "open");
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Engulf`, target: f.sam }, quiet);
    expect(f.whats(f.sam).sort()).toEqual(["blinded", "grappled", "restrained", "swept"]);
    expect(at(f.sam)).toMatchObject({ x: at(f.walter).x, y: at(f.walter).y, size: "large" });
    f.next();
    f.until(f.walter);
    walks({ x: 0, y: -1 }, 2);
    expect(f.last().dice.spends!.feet).toBe(10);
    expect(at(f.sam)).toMatchObject({ x: at(f.walter).x, y: at(f.walter).y });
  });

  it("is told in words, and a friend pulls them out in words", async () => {
    await against(CUBE, "open");
    uses("Engulf", f.sam);
    f.next();
    f.until(f.sam);
    f.d20s(19);
    await tellInFight(f.t.app, f.t.world, f.storyId, { text: "I break free of Walter Brask." }, quiet);
    const asked = standinHeard.map((h) => JSON.stringify(h)).findLast((x) => x.includes("# Against them"))!;
    expect(asked).toContain("In the middle of: Walter Brask, and carried along by it. Somebody beside it can pull them out.");
    expect(f.whats(f.sam)).toEqual([]);
  });
});

describe("played by the app", () => {
  for (const [name, says] of [[CUBE, "closes over"], [WATER, "sweeps"]] as const)
    for (const ground of [undefined, "open"])
      it(`a ${name} ${ground ? "on a map" : "with no map"} goes over somebody, and a friend who thinks gets them out`, async () => {
        const f = spellFight([]);
        try {
          const c = beast(name);
          f.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax: 200, initiative: 0 } });
          await f.begin(ground);
          f.until(f.walter);
          if (ground) {
            const at = standOf(boardNow(f.t.world, f.storyId)!, f.walter)!;
            f.put(f.sam, at.x + 4, at.y);
            f.put(f.sarah, at.x + 5, at.y + 3);
          }
          f.play();
          const said = (): string[] => f.lines().map((l) => l.text);
          expect(said().some((x) => x.includes(says))).toBe(true);
          const inIt = [f.sam, f.sarah].filter((id) => f.whats(id).some((w) => w === "swallowed" || w === "swept"));
          expect(inIt.length).toBeGreaterThan(0);
          const friend = [f.sam, f.sarah].find((id) => !inIt.includes(id));
          if (friend === undefined) return;
          f.until(friend);
          f.d20s(18);
          f.play();
          expect(said().some((x) => x.includes("reaches into"))).toBe(true);
          expect(f.whats(inIt[0]!).filter((w) => w === "swallowed" || w === "swept")).toEqual([]);
        } finally {
          f.done();
        }
      });
});
