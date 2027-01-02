// A Frost Giant's War Cry (docs/rulebook.md R278).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { srd } from "../../src/server/rulebook/library.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { standingView } from "../../src/server/rulebook/full.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { ACT_ID, actsFromStatBlock, readActs } from "../../src/shared/rulebook-acts.ts";
import { criesOf } from "../../src/shared/rulebook-cries.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const beasts = book.ofKind("creature") as CreatureEntry[];
const entry = (name: string): CreatureEntry => beasts.find((e) => e.name === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };

describe("War Cry on a sheet", () => {
  it("is read from the one stat block that has it, and kept", () => {
    const has = beasts.filter((e) => criesOf({ acts: actsFromStatBlock(book.entry(e.id)!.statBlock!).acts }).length > 0);
    expect(has.map((e) => e.name)).toEqual(["Frost Giant"]);
    expect(criesOf(beast("Frost Giant"))).toMatchObject([{ name: "War Cry", limit: { is: "recharge", from: 5 }, gives: { count: 2, sides: 10, plus: 5 } }]);
    expect(readActs(beast("Frost Giant").acts)).toEqual(beast("Frost Giant").acts);
  });
});

describe("War Cry in a fight", () => {
  let f: SpellFight;
  const cry = (target: number, by = f.sam) => useFeature(f.t.world, f.storyId, { personId: by, action: `${ACT_ID}War Cry`, target }, quiet);
  const view = (by = f.sam) => usesView(f.t.world, f.storyId).find((u) => u.personId === by)!.actions.find((a) => a.name === "War Cry")!;
  const temp = (id: number): number => standingView(f.t.world, f.storyId).find((s) => s.personId === id)!.standing.temp;
  const is = (id: number, name: string): void => void giveCondition(f.t.world, { ...BOOK_CONDITIONS.find((c) => c.name === name)!, cause: "", target: "", how: "", strength: 1, seen: "open" }, { personId: id, origin: "player", since: "" });
  beforeEach(() => {
    f = spellFight([]);
    f.sheet("sam", beast("Frost Giant") as never);
  });
  afterEach(() => f.done());

  it("gives somebody Temporary Hit Points and Advantage on attack rolls until the giant's next turn", async () => {
    await f.begin();
    expect(view()).toMatchObject({ why: "", takes: "bonus", asks: [{ kind: "target", self: true, others: true }] });
    cry(f.sarah);
    expect(f.last().text).toContain("Sam Calloway roars, and Sarah takes heart from it.");
    expect(temp(f.sarah)).toBe(9);
    expect(f.whats(f.sarah)).toContain("bold");
    expect(f.left(f.sam).bonus).toBe(false);
    f.until(f.sarah);
    f.d20s(3, 17);
    expect(f.hit(f.sarah, f.walter).attack).toMatchObject({ mode: "advantage" });
    f.d20s(10);
    f.until(f.sam);
    expect(f.whats(f.sarah)).not.toContain("bold");
    expect(temp(f.sarah)).toBe(9);
  });

  it("is for the giant itself as well, and is taken back with one press", async () => {
    await f.begin();
    cry(f.sam);
    expect(f.last().text).toContain("Sam Calloway roars, and is ready for anything.");
    expect([temp(f.sam), f.whats(f.sam)]).toEqual([9, ["bold"]]);
    f.takeBack();
    expect([temp(f.sam), f.whats(f.sam), view().why]).toEqual([0, [], ""]);
  });

  it("comes back on a 5 or a 6", async () => {
    await f.begin();
    cry(f.sam);
    f.next();
    f.until(f.sam);
    expect(view().why).toContain("War Cry is used up.");
    expect(() => cry(f.sam)).toThrow("War Cry is used up.");
    f.dies(5);
    f.next();
    f.until(f.sam);
    expect(view().why).toBe("");
  });

  it("keeps whichever Temporary Hit Points are more", async () => {
    await f.begin();
    f.dies(10);
    cry(f.sarah);
    expect(temp(f.sarah)).toBe(25);
    f.dies(6);
    f.next();
    f.until(f.sam);
    f.dies(2);
    cry(f.sarah);
    expect(temp(f.sarah)).toBe(25);
    expect(f.last().text).toContain("Sarah keeps the 25 Temporary Hit Points they have");
    expect(f.whats(f.sarah)).toContain("bold");
  });

  it("is nothing to whoever neither sees nor hears it", async () => {
    await f.begin();
    is(f.sarah, "Deafened");
    expect(() => cry(f.sarah)).not.toThrow();
    f.takeBack();
    is(f.sarah, "Blinded");
    expect(() => cry(f.sarah)).toThrow("Sarah can neither see nor hear Sam Calloway.");
    expect((view().asks[0] as { only?: number[] }).only).toEqual([f.sam, f.walter]);
  });

  it("is for a fight", async () => {
    await f.story();
    expect(view().why).toBe("It is for a fight. Outside one the story tells it.");
    expect(() => cry(f.sam)).toThrow("It is for a fight.");
  });

  it("the app's giant roars before it strikes", async () => {
    f.sheet("sam", {});
    f.sheet("walter", beast("Frost Giant") as never);
    await f.begin("open");
    f.until(f.walter);
    f.play();
    const lines = f.lines().map((l) => l.text);
    const at = lines.findIndex((t) => t.includes("uses War Cry"));
    expect(at).toBeGreaterThan(0);
    expect(lines.slice(at).some((t) => t.includes("Frost Axe") || t.includes("Great Bow"))).toBe(true);
    expect(f.whats(f.walter)).toContain("bold");
  });
});
