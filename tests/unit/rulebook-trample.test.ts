// Monsters that go over people and leave them lying (docs/rulebook.md R242): a Centaur Trooper's Trampling Charge and a
// Bulette's Deadly Leap, each by its own stat block's words, and then in a fight, with a map and without.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, actsOf } from "../../src/shared/rulebook-acts.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import type { Over, Swath } from "../../src/shared/rulebook-engulf.ts";
import { overlap, squaresApart, type Ground, type Other, type Stand } from "../../src/shared/rulebook-map.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { landsOn, readTrample, runsOver, windsOver } from "../../src/shared/rulebook-trample.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const entry = (name: string): CreatureEntry => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "");
const quiet = { writing: false };
const printed = (creature: string, name: string): string => plain(book.entry(entry(creature).id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name).startsWith(name))!.text);
const reads = (creature: string, name: string) => actsOf(beast(creature)).find((a) => a.name === name)!;
const CENTAUR = "Centaur Trooper";
const BULETTE = "Bulette";

describe("what the book says", () => {
  it("each is read from its own words", () => {
    expect(reads(CENTAUR, "Trampling Charge")).toMatchObject({
      bonus: true, ability: "str", dc: 14, limit: { is: "recharge", from: 5 }, half: false, prone: {}, leaves: [],
      who: { is: "over", moves: "through", size: "medium" }, damage: [{ count: 1, sides: 6, plus: 4, kind: "Bludgeoning" }],
    });
    expect(reads(BULETTE, "Deadly Leap")).toMatchObject({
      ability: "dex", dc: 15, half: true, prone: {}, leaves: [],
      who: { is: "over", moves: "leap", size: "large", feet: 15, costs: 5 }, damage: [{ count: 3, sides: 12, plus: 0, kind: "Bludgeoning" }],
    });
    expect(reads(BULETTE, "Deadly Leap").limit).toBeUndefined();
    const over = book.ofKind("creature").filter((c) => actsOf(beast(c.name)).some((a) => a.who.is === "over" && (a.who.moves === "through" || a.who.moves === "leap"))).map((c) => c.name);
    expect(over.sort()).toEqual([BULETTE, CENTAUR]);
    expect(readTrample(printed(BULETTE, "Deadly Leap").replace("15 feet", "a mile"))).toBeUndefined();
  });

  it("the sentences they go by", () => {
    expect(printed(CENTAUR, "Trampling Charge")).toContain("The centaur moves up to its Speed without provoking Opportunity Attacks and can move through the spaces of Medium or smaller creatures.");
    expect(printed(CENTAUR, "Trampling Charge")).toContain("Each creature whose space the centaur enters is targeted once by the following effect.");
    expect(printed(BULETTE, "Deadly Leap")).toContain("The bulette spends 5 feet of movement to jump to a space within 15 feet that contains one or more Large or smaller creatures.");
    expect(printed(BULETTE, "Deadly Leap")).toContain("Half damage, and the target is pushed 5 feet straight away from the bulette.");
  });
});

describe("the way it takes", () => {
  const open: Ground = { id: "test", name: "", rows: Array.from({ length: 12 }, () => ".".repeat(16)) };
  const me: Stand = { personId: 1, x: 2, y: 4, size: "large" };
  const other = (personId: number, x: number, y: number, more: Partial<Other> = {}): Other => ({ personId, x, y, size: "medium", ally: false, helpless: false, ...more });
  const through: Over = { is: "over", moves: "through", most: 99, size: "medium" };
  const leap: Over = { is: "over", moves: "leap", most: 99, size: "large", feet: 15, costs: 5 };
  const walks = (others: Other[], more: object = {}) => ({ walker: { ...me, ...more }, others, strikers: [] });
  const sets = (all: Swath[]): string[] => [...new Set(all.map((s) => [...s.caught].sort().join("+")))].sort();

  it("a charge runs on until it stands where nobody is", () => {
    // One step into the space of somebody right before it, at twice the cost, and one past their corner.
    expect(sets(runsOver(open, walks([other(2, 4, 4)]), 10, through))).toEqual([]);
    const ways = runsOver(open, walks([other(2, 4, 4)]), 15, through);
    expect(ways).toMatchObject([{ caught: [2], way: { feet: 15, past: [] } }]);
    expect(overlap({ ...me, ...ways[0]!.way.to }, other(2, 4, 4))).toBe(false);
    expect(sets(runsOver(open, walks([other(2, 4, 4), other(3, 7, 4)]), 50, through))).toContain("2+3");
  });

  it("and over nobody who is larger than its words have it", () => {
    expect(sets(runsOver(open, walks([other(2, 4, 4, { size: "large" }), other(3, 4, 5, { size: "large" })]), 50, through))).toEqual([]);
  });

  it("round a corner, where no straight line takes it over all of them", () => {
    const apart = [other(2, 5, 4), other(3, 5, 9)];
    expect(sets(runsOver(open, walks(apart), 60, through))).not.toContain("2+3");
    expect([...windsOver(open, walks(apart), 60, through, [2, 3])!.caught].sort()).toEqual([2, 3]);
    expect(windsOver(open, walks(apart), 20, through, [2, 3])).toBeUndefined();
  });

  it("a leap comes down on them, as far as it goes and for the feet it costs", () => {
    const far = (x: number): string[] => sets(landsOn(open, walks([other(2, x, 4)]), 5, leap));
    expect([far(5), far(7), far(8)]).toEqual([["2"], ["2"], []]);
    expect(landsOn(open, walks([other(2, 5, 4)]), 0, leap)).toEqual([]);
    expect(landsOn(open, walks([other(2, 5, 4)], { crawls: true }), 30, leap)).toEqual([]);
    expect(landsOn(open, walks([other(2, 5, 4, { size: "huge" })]), 30, leap)).toEqual([]);
    expect(sets(landsOn(open, walks([other(2, 5, 4), other(3, 5, 5)]), 5, leap))).toEqual(["2", "2+3", "3"]);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight(["Fire Bolt"]);
  });
  afterEach(() => f.done());

  const at = (who: number): Stand => standOf(boardNow(f.t.world, f.storyId)!, who)!;
  const uses = (name: string, ...targets: number[]): void => void useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}${name}`, targets }, quiet);
  const button = (name: string) => usesView(f.t.world, f.storyId).find((u) => u.personId === f.walter)!.actions.find((a) => a.id === `${ACT_ID}${name}`)!;
  /** Walter Brask is this monster in the middle of the open, with Sam two squares off it and Sarah behind him. */
  async function against(name: string, ground?: string): Promise<void> {
    const c = beast(name);
    f.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax: 200, initiative: 0 } });
    for (const who of ["sam", "sarah"] as const) f.sheet(who, { attacks: [blow("Fists", 4, "Bludgeoning")] });
    await f.begin(ground);
    f.until(f.walter);
    if (!ground) return;
    const { x, y } = at(f.walter);
    f.put(f.sam, x + 3, y);
    f.put(f.sarah, x + 5, y);
  }

  for (const ground of [undefined, "open"])
    describe(ground ? "on a map" : "with no map", () => {
      it("a Centaur Trooper rides over two of them as a Bonus Action, and they lie there", async () => {
        await against(CENTAUR, ground);
        const [sam, sarah] = [f.hp(f.sam), f.hp(f.sarah)];
        const before = f.left(f.walter);
        uses("Trampling Charge", f.sam, f.sarah);
        // A 2 on the d6, and 4.
        expect([f.hp(f.sam), f.hp(f.sarah)]).toEqual([sam - 6, sarah - 6]);
        expect([f.whats(f.sam), f.whats(f.sarah)]).toEqual([["prone"], ["prone"]]);
        const after = f.left(f.walter);
        expect([after.bonus, after.actions, after.feet]).toEqual([false, before.actions, before.feet]);
        expect(button("Trampling Charge").why).not.toBe("");
      });

      it("whoever withstands it stays on their feet, and is not hurt", async () => {
        await against(CENTAUR, ground);
        f.d20s(19);
        const hp = f.hp(f.sam);
        uses("Trampling Charge", f.sam);
        expect(f.hp(f.sam)).toBe(hp);
        expect(f.whats(f.sam)).toEqual([]);
      });

      it("a Bulette comes down on somebody, and they lie beside it", async () => {
        await against(BULETTE, ground);
        const hp = f.hp(f.sam);
        uses("Deadly Leap", f.sam);
        expect(f.hp(f.sam)).toBe(hp - 6);
        expect(f.whats(f.sam)).toEqual(["prone"]);
        expect(f.left(f.walter).actions).toBe(0);
        if (!ground) return;
        expect(f.left(f.walter).feet).toBe(5);
        expect(squaresApart(at(f.sam), at(f.walter))).toBe(1);
      });

      it("whoever is quick enough takes half, and is thrown clear of it", async () => {
        await against(BULETTE, ground);
        f.d20s(19);
        const hp = f.hp(f.sam);
        uses("Deadly Leap", f.sam);
        expect(f.hp(f.sam)).toBe(hp - 3);
        expect(f.whats(f.sam)).toEqual([]);
        expect(f.last().text).toContain("Sam Calloway is thrown clear of Walter Brask.");
        if (ground) expect(squaresApart(at(f.sam), at(f.walter))).toBe(1);
      });
    });

  it("on a map the charge goes on past them, and nobody gets an opening at it", async () => {
    await against(CENTAUR, "open");
    const { x, y } = at(f.walter);
    const sam = at(f.sam);
    // Sarah stands beside it as it sets off.
    f.put(f.sarah, x, y + 2);
    uses("Trampling Charge", f.sam);
    expect(at(f.walter).x).toBeGreaterThan(x);
    expect(overlap(at(f.walter), sam)).toBe(false);
    expect(at(f.sam)).toEqual(sam);
    expect(f.lines().some((l) => l.text.includes("Opportunity Attack"))).toBe(false);
    expect(f.lines().some((l) => /Walter Brask charges \d+ feet, and over whoever is in the way\./.test(l.text))).toBe(true);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(at(f.walter)).toMatchObject({ x, y });
    expect(f.whats(f.sam)).toEqual([]);
  });

  it("a leap goes no farther than 15 feet, and the walk and the landing are one thing to take back", async () => {
    await against(BULETTE, "open");
    const { x, y } = at(f.walter);
    f.put(f.sam, x + 6, y);
    f.put(f.sarah, x - 6, y);
    expect(() => uses("Deadly Leap", f.sam)).toThrow("Walter Brask cannot leap onto Sam Calloway from where they stand.");
    expect(button("Deadly Leap").why).toBe("There is nobody they can get over from where they stand.");
    f.put(f.sam, x + 4, y);
    f.put(f.sarah, x, y + 2);
    uses("Deadly Leap", f.sam);
    expect(f.lines().some((l) => /Walter Brask leaps \d+ feet, and comes down on whoever is there/.test(l.text))).toBe(true);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(at(f.walter)).toMatchObject({ x, y });
    expect(f.whats(f.sam)).toEqual([]);
  });

  it("the app's own centaur and bulette do it by themselves", async () => {
    for (const [name, act] of [[CENTAUR, "Trampling Charge"], [BULETTE, "Deadly Leap"]] as const) {
      const g = spellFight(["Fire Bolt"]);
      try {
        const c = beast(name);
        g.sheet("walter", { ...c, vitals: { ...c.vitals!, hpMax: 200, initiative: 0 } });
        for (const who of ["sam", "sarah"] as const) g.sheet(who, { attacks: [blow("Fists", 4, "Bludgeoning")] });
        await g.begin("open");
        g.until(g.walter);
        const { x, y } = standOf(boardNow(g.t.world, g.storyId)!, g.walter)!;
        g.put(g.sam, x + 4, y);
        g.put(g.sarah, x + 4, y + 1);
        const began = Date.now();
        g.play();
        const took = Date.now() - began;
        expect(g.lines().some((l) => l.text.includes(`Walter Brask uses ${act}.`)), name).toBe(true);
        expect(took, name).toBeLessThan(4000);
      } finally {
        g.done();
      }
    }
  });
});
