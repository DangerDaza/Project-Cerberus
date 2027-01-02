// What somebody throws out of their pack by themselves, and what somebody of no class does with what they carry
// (docs/rulebook.md R266).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standOf } from "../../src/shared/rulebook-board.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { goodsOf, setGoods } from "../../src/server/rulebook/goods.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const quiet = { writing: false };
let f: SpellFight;
beforeEach(() => void (f = spellFight([])));
afterEach(() => f.done());

const hurt = (who: number, amount: number, kind = ""): void => void changeHitPoints(f.t.world, f.storyId, { personId: who, action: "damage", amount, kind }, quiet);
const has = (who: number, what: string): boolean => lastingNow(f.t.world, f.storyId).some((g) => g.personId === who && g.what === what);
const plays = (): { text: string; dice: DiceRoll }[] => {
  const before = f.lines().length;
  f.play();
  return f.lines().slice(before);
};
const why = (lines: { dice: DiceRoll }[]): string[] => lines.flatMap((l) => (l.dice.tell?.thinks ? [l.dice.tell.says] : []));
const carries = (who: number): string[] => goodsOf(f.t.world, who).things.filter((t) => t.count > 0).map((t) => `${t.count} ${t.name}`);
const actions = (who: number): string[] => usesView(f.t.world, f.storyId).find((u) => u.personId === who)?.actions.map((a) => a.name) ?? [];
const MACE = blow("Mace", 6, "Bludgeoning");

/** Sarah carries these and it is her turn, with Walter so many squares away from her. */
async function carrying(goods: string, more: { off?: number; walter?: Record<string, unknown>; sarah?: Record<string, unknown> } = {}): Promise<void> {
  f.sheet("walter", { vitals: vitals(60), attacks: [MACE], ...more.walter });
  f.sheet("sarah", { vitals: vitals(40), scores: { str: 8, dex: 18, con: 10, int: 10, wis: 10, cha: 10 }, attacks: [MACE], ...more.sarah });
  f.sheet("sam", { vitals: vitals(40), attacks: [MACE] });
  await f.begin("open");
  setGoods(f.t.world, f.sarah, goods);
  f.put(f.walter, 4 + (more.off ?? 3), 9);
  f.put(f.sam, 2, 9);
  f.put(f.sarah, 4, 9);
  f.until(f.sarah);
}

describe("a flask somebody carries", () => {
  it("is thrown where it does more than a blow, and is gone from their pack", async () => {
    await carrying("Two vials of acid", { walter: { scores: { str: 10, dex: 6, con: 10, int: 10, wis: 10, cha: 10 } } });
    f.d20s(2);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah has something in their pack for Walter Brask."]);
    expect(f.hp(f.walter)).toBeLessThan(60);
    expect(carries(f.sarah).join()).toContain("1 ");
  });

  it("sets them on fire from farther than a blow would get to them", async () => {
    await carrying("2 Alchemist's Fire", { off: 9, walter: { scores: { str: 10, dex: 6, con: 10, int: 10, wis: 10, cha: 10 } } });
    f.d20s(2);
    plays();
    expect(has(f.walter, "burning")).toBe(true);
  });

  it("is holy water only for what it harms", async () => {
    await carrying("Holy Water", { walter: { kind: "Humanoid" } });
    plays();
    expect(carries(f.sarah).join()).toContain("Holy Water");
    await carrying("Holy Water", { walter: { kind: "Undead" } });
    f.d20s(2);
    expect(why(plays())).toEqual(["Sarah has something in their pack for Walter Brask."]);
    expect(carries(f.sarah).join()).not.toContain("Holy Water");
  });

  it("is kept where it would do nothing", async () => {
    await carrying("Acid", { walter: { vitals: vitals(60, { immune: ["Acid"] }) } });
    plays();
    expect(carries(f.sarah).join()).toContain("Acid");
  });

  it("is a net that keeps somebody strong where they are", async () => {
    await carrying("Net", { walter: { attacks: [{ ...blow("Maul", 8, "Bludgeoning"), damage: [{ count: 4, sides: 8, plus: 4, kind: "Bludgeoning" }] }] } });
    f.d20s(2);
    expect(why(plays())).toEqual(["Sarah means to keep Walter Brask where they are, with a net."]);
    expect(has(f.walter, "restrained")).toBe(true);
  });

  it("is thrown by an enemy as well", async () => {
    await carrying("", { off: 9, walter: { scores: { str: 8, dex: 18, con: 10, int: 10, wis: 10, cha: 10 } } });
    setGoods(f.t.world, f.walter, "Alchemist's Fire");
    f.sheet("sarah", { vitals: vitals(40, { ac: 20 }), attacks: [MACE] });
    f.until(f.walter);
    f.d20s(2);
    plays();
    expect(has(f.sarah, "burning") || has(f.sam, "burning")).toBe(true);
  });
});

describe("somebody of no class", () => {
  it("has a button for what they carry", async () => {
    await carrying("Acid, Potion of Healing, Healer's Kit");
    expect(actions(f.sarah)).toEqual(expect.arrayContaining(["Acid", "Potion of Healing"]));
    hurt(f.sarah, 20);
    useFeature(f.t.world, f.storyId, { personId: f.sarah, action: "carried-potion-of-healing" }, quiet);
    expect(f.hp(f.sarah)).toBe(20 + 2 * 2 + 2);
    expect(carries(f.sarah).join()).not.toContain("Potion");
    expect(() => useFeature(f.t.world, f.storyId, { personId: f.sarah, action: "second-wind" }, quiet)).toThrow(/does not say which class/);
  });

  it("binds somebody's wounds with a healer's kit, and no roll", async () => {
    await carrying("Healer's Kit");
    hurt(f.sam, 40);
    const lines = plays();
    expect(why(lines)).toEqual(["Sarah kneels by Sam Calloway, who is dying."]);
    expect(lines.some((l) => l.dice.check)).toBe(false);
    expect(standingNow(f.t.world, f.storyId, f.sam).state).toBe("stable");
  });

  it("may give first aid with nothing in hand, to their own", async () => {
    await carrying("");
    expect(actions(f.sarah)).toEqual([]);
    hurt(f.sam, 40);
    expect(actions(f.sarah)).toContain("First aid");
    expect(actions(f.walter)).not.toContain("First aid");
  });
});
