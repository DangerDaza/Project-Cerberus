// A Wraith's Create Specter (docs/rulebook.md R258): the spirit of a Humanoid who died in the last minute rises as a
// Specter, on the Wraith's side.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { raisesOf } from "../../src/shared/rulebook-raises.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { sheetOf } from "../../src/server/rulebook/light.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const entry = (name: string) => book.ofKind("creature").find((x) => x.name === name) as CreatureEntry;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const RAISE = "Create Specter";
const quiet = { writing: false };

describe("what the book says", () => {
  it("is read for the Wraith, and for nobody else", () => {
    expect(book.ofKind("creature").filter((c) => raisesOf(beast(c.name)).length > 0).map((c) => c.name)).toEqual(["Wraith"]);
    expect(raisesOf(beast("Wraith"))).toMatchObject([{ name: RAISE, into: "Specter", within: 10, most: 7 }]);
  });
});

describe("in a fight", () => {
  let f: SpellFight;
  beforeEach(() => {
    f = spellFight([]);
  });
  afterEach(() => f.done());

  const wraith = (initiative: number) => ((s) => ({ ...s, vitals: { ...s.vitals!, initiative } }))(beast("Wraith"));
  const dies = (who: number) => changeHitPoints(f.t.world, f.storyId, { personId: who, action: "dead" }, quiet);
  const raise = (target?: number, by = f.sam) => useFeature(f.t.world, f.storyId, { personId: by, action: `${ACT_ID}${RAISE}`, ...(target === undefined ? {} : { target }) }, quiet);
  const view = () => usesView(f.t.world, f.storyId).find((u) => u.personId === f.sam)!.actions.find((a) => a.name === RAISE)!;
  const risen = () => fightNow(f.t.world, f.storyId)!.fighters.filter((x) => x.name.startsWith("Specter"));
  const at = (who: number) => ((s) => s && [s.x, s.y])(standOf(boardNow(f.t.world, f.storyId)!, who));

  const ours = async (sarah: Partial<Sheet> = {}) => {
    f.sheet("sam", { ...wraith(20), casting: undefined });
    f.sheet("sarah", sarah);
    f.sheet("walter", { vitals: vitals(200, { initiative: 0 }) });
    await f.begin("open");
    f.put(f.sam, 5, 5);
    f.put(f.sarah, 7, 5);
    f.put(f.walter, 12, 12);
  };

  it("raises whoever has just died, where they lie and on the Wraith's side", async () => {
    await ours();
    expect(view()).toMatchObject({ takes: "action", why: "No Humanoid who died in the last minute lies within 10 feet of them." });
    dies(f.sarah);
    expect(view()).toMatchObject({ why: "", asks: [{ kind: "target", only: [f.sarah] }] });
    expect(() => raise()).toThrow("Say whose spirit Create Specter is for.");
    raise(f.sarah);
    const [specter] = risen();
    expect(specter).toMatchObject({ name: "Specter", side: "with", after: f.sam });
    expect(f.lines().at(-2)!.text).toBe("Special action. Sam Calloway uses Create Specter. The spirit of Sarah tears loose from the body and rises as Specter, and does as Sam Calloway wills.");
    expect(at(specter!.personId)).toEqual([7, 5]);
    expect(standingNow(f.t.world, f.storyId, specter!.personId)).toMatchObject({ hp: 22, state: "up" });
    expect(sheetOf(f.t.world, specter!.personId)).toMatchObject({ kind: "Undead", piece: { of: f.sarah, by: f.sam } });
    expect(f.left(f.sam)).toMatchObject({ actions: 0, bonus: true });
    // It acts right after the Wraith.
    f.next();
    expect(fightNow(f.t.world, f.storyId)!.turn).toBe(specter!.personId);
    // No spirit is there twice.
    f.until(f.sam);
    expect(view().why).toBe("No Humanoid who died in the last minute lies within 10 feet of them.");
    expect(() => raise(f.sarah)).toThrow("Sarah's spirit has risen already.");
  });

  it("is one thing to take back", async () => {
    await ours();
    dies(f.sarah);
    raise(f.sarah);
    const id = risen()[0]!.personId;
    f.t.play.takeBackInFight(f.t.world, f.storyId);
    expect(risen()).toEqual([]);
    expect(f.left(f.sam)).toMatchObject({ actions: 1 });
    // And the same one rises again.
    raise(f.sarah);
    expect(risen().map((x) => x.personId)).toEqual([id]);
  });

  it("wants somebody who is dead, near, a Humanoid, and not dead for long", async () => {
    await ours({ kind: "Beast" });
    expect(() => raise(f.sarah)).toThrow("No Humanoid who died in the last minute");
    dies(f.sarah);
    expect(() => raise(f.sarah)).toThrow("Sarah was no Humanoid, and no other spirit answers.");
    f.done();
    f = spellFight([]);
    await ours();
    dies(f.sarah);
    f.put(f.sarah, 9, 5);
    expect(() => raise(f.sarah)).toThrow("Sam Calloway");
    f.put(f.sarah, 7, 5);
    for (let n = 0; n < 10; n++) {
      f.next();
      f.until(f.sam);
    }
    expect(() => raise(f.sarah)).toThrow("Sarah has been dead for longer than a minute.");
  });

  it("has somebody in the way rise beside the body", async () => {
    await ours();
    dies(f.sarah);
    f.put(f.walter, 7, 5);
    raise(f.sarah);
    const [x, y] = at(risen()[0]!.personId)!;
    expect([x, y]).not.toEqual([7, 5]);
    expect(Math.max(Math.abs(x! - 7), Math.abs(y! - 5))).toBe(1);
  });

  it("is done by a Wraith the app plays, and what rises fights for it", async () => {
    f.sheet("sam", {});
    f.sheet("sarah", {});
    f.sheet("walter", { ...wraith(0) });
    await f.begin("open");
    dies(f.sarah);
    f.until(f.walter);
    f.put(f.sam, 1, 1);
    f.put(f.sarah, 15, 13);
    f.put(f.walter, 16, 14);
    f.play();
    expect(risen()).toMatchObject([{ side: "against", after: f.walter }]);
    const id = risen()[0]!.personId;
    expect(fightNow(f.t.world, f.storyId)!.turn).toBe(id);
    f.play();
    expect(f.lines().some((l) => l.dice.tell?.moved?.personId === id)).toBe(true);
  });
});
