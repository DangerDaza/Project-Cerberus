// A Hydra's heads (docs/rulebook.md R254): one dies for 25 damage in one turn, two grow for it unless it was burnt, it bites as
// often as it has heads, and each beyond the first strikes at somebody who goes.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { headsOf } from "../../src/shared/rulebook-heads.ts";
import { readMultiattack } from "../../src/shared/rulebook-multiattack.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitOf } from "../../src/shared/rulebook-traits.ts";
import { wayTo, waysOf } from "../../src/shared/rulebook-board.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { boardNow, walkOf, walkWay } from "../../src/server/rulebook/board.ts";
import { linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSetting } from "../../src/server/rulebook/light.ts";
import { sheetIn } from "../../src/server/rulebook/shape.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\*/g, "").replace(/\s+/g, " ");
const creatures = book.ofKind("creature") as CreatureEntry[];
const hydra = creatures.find((x) => x.name === "Hydra")!;
const beast = sheetFromStatBlock(hydra, book.entry(hydra.id)!.statBlock!).sheet as Sheet;
const printed = (name: string): string => plain(book.entry(hydra.id)!.statBlock!.sections.flatMap((s) => s.entries).find((e) => plain(e.name).startsWith(name))!.text);
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Fire Bolt"])));
afterEach(() => f.done());

const heads = (): number | undefined => headsOf(sheetIn(f.t.world, f.storyId, f.walter), lastingNow(f.t.world, f.storyId), f.walter);
const harm = (amount: number, kind = "Slashing"): void => void changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount, kind }, quiet);
const texts = (from = 0): string => f.lines().slice(from).map((l) => l.text).join("\n");
const bites = (from: number): number => f.lines().slice(from).filter((l) => l.dice.attack?.personId === f.walter && l.dice.attack.name === "Bite").length;
const begins = async (more: Partial<NonNullable<Sheet["vitals"]>> = {}): Promise<void> => {
  f.sheet("sam", { attacks: [blow("Longsword", 6)], vitals: vitals(400) });
  f.sheet("sarah", { attacks: [blow("Longsword", 6)], vitals: vitals(400) });
  f.sheet("walter", { ...beast, vitals: { ...beast.vitals!, initiative: 0, ...more } });
  await f.begin("open", "sun");
  f.put(f.walter, 9, 8, "huge");
  f.put(f.sam, 12, 8);
  f.put(f.sarah, 12, 10);
};

describe("what the book says", () => {
  it("is read from its Traits and its Multiattack", () => {
    expect(printed("Multiple Heads")).toBe(
      "The hydra has five heads. Whenever the hydra takes 25 damage or more on a single turn, one of its heads dies. The hydra dies if all its heads are dead. At the end of each of its turns when it has at least one living head, the hydra grows two heads for each of its heads that died since its last turn, unless it has taken Fire damage since its last turn. The hydra regains 20 Hit Points when it grows new heads.",
    );
    expect(traitOf(beast, "heads")!.does).toEqual({ is: "heads", count: 5, least: 25, grows: 2, amount: 20, stops: ["Fire"] });
    expect(printed("Reactive Heads")).toBe("For each head the hydra has beyond one, it gets an extra Reaction that can be used only for Opportunity Attacks.");
    expect(traitOf(beast, "snaps")).toBeDefined();
    expect(printed("Multiattack")).toBe("The hydra makes as many Bite attacks as it has heads.");
    expect(readMultiattack(beast.multiattack, beast.attacks!)[0]!.slots).toHaveLength(5);
  });
});

describe("a Hydra's heads", () => {
  it("one dies for 25 damage in one turn, however it was dealt, and no second one in the same turn", async () => {
    await begins();
    harm(24);
    expect(heads()).toBe(5);
    harm(1);
    expect(heads()).toBe(4);
    expect(f.last().text).toBe("Multiple Heads. One of Walter Brask's heads dies. It has four left.");
    harm(40);
    expect(heads()).toBe(4);
    f.next();
    harm(25);
    expect(heads()).toBe(3);
  });

  it("bite as often as there are of them, and two grow for each that died as its turn ends", async () => {
    await begins();
    harm(30);
    f.next();
    harm(30);
    f.until(f.walter);
    const n = f.lines().length;
    const hurt = f.hp(f.walter);
    f.play();
    expect(bites(n)).toBe(3);
    expect(heads()).toBe(7);
    expect(texts(n)).toContain("Multiple Heads. Four new heads grow on Walter Brask. It has seven now.");
    expect(f.hp(f.walter)).toBe(hurt + 20);
    f.until(f.walter);
    const m = f.lines().length;
    f.play();
    expect(bites(m)).toBe(7);
    expect(heads()).toBe(7);
  });

  it("do not grow again once fire got at it, nor later for those that died before", async () => {
    await begins();
    harm(30);
    f.next();
    harm(1, "Fire");
    f.until(f.walter);
    f.next();
    expect(heads()).toBe(4);
    expect(texts()).toContain("Multiple Heads. Fire damage keeps new heads from growing on Walter Brask.");
    f.until(f.walter);
    f.next();
    expect(heads()).toBe(4);
  });

  it("are the end of it once the last is dead", async () => {
    await begins({ hpMax: 400 });
    for (let i = 0; i < 5; i++) {
      harm(1, "Fire");
      harm(24);
      if (i < 4) f.next();
    }
    expect(f.hp(f.walter)).toBe(0);
    expect(texts()).toContain("Multiple Heads. The last of Walter Brask's heads dies, and Walter Brask with it.");
  });

  it("come back with the blow that took one, and go with the turn that grew them", async () => {
    await begins();
    f.d20s(19);
    f.sheet("sam", { attacks: [{ ...blow("Longsword", 6), damage: [{ count: 1, sides: 6, plus: 40, kind: "Slashing" }] }], vitals: vitals(400) });
    const n = f.lines().length;
    f.hit(f.sam, f.walter, "Longsword");
    expect(heads()).toBe(4);
    expect(linesToTakeBack(f.t.world, f.storyId)).toBe(f.lines().length - n);
    f.takeBack();
    expect(heads()).toBe(5);
    f.hit(f.sam, f.walter, "Longsword");
    f.until(f.walter);
    const hurt = f.hp(f.walter);
    f.next();
    expect(heads()).toBe(6);
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect([heads(), f.hp(f.walter)]).toEqual([4, hurt]);
  });
});

describe("its Reactive Heads", () => {
  const leave = (who: number, x: number, y: number): void => {
    const board = boardNow(f.t.world, f.storyId)!;
    const v = walkOf(f.t.world, f.storyId, who)!;
    walkWay(f.t.world, f.storyId, who, wayTo(waysOf(board.ground, v, v.feet), v, { x, y })!);
  };

  it("strike at everybody who goes, and leave its own Reaction for last", async () => {
    setSetting(f.t.world, { mode: "full", foesPlain: true });
    await begins();
    let n = f.lines().length;
    leave(f.sam, 17, 8);
    expect(bites(n)).toBe(1);
    expect(f.left(f.walter)).toMatchObject({ reaction: true, parted: 1, extra: 3 });
    f.next();
    n = f.lines().length;
    leave(f.sarah, 17, 10);
    expect(bites(n)).toBe(1);
    expect(f.left(f.walter)).toMatchObject({ reaction: true, parted: 2, extra: 2 });
    f.next();
    f.next();
    expect(f.left(f.walter)).toMatchObject({ reaction: true, extra: 4 });
  });

  it("are as many as it has heads beyond one", async () => {
    await begins();
    harm(25);
    expect(f.left(f.walter).extra).toBe(3);
  });
});
