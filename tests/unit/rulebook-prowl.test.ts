// A Weretiger's Prowl (docs/rulebook.md R257): its whole Speed for a Bonus Action with no opening for anyone, and the
// Hide action at the end of it for nothing more. And how far such a step keeps others from striking.

import { afterEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { rushesOf } from "../../src/shared/rulebook-rushes.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { boardNow, walkOf, walkTo } from "../../src/server/rulebook/board.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { hideView } from "../../src/server/rulebook/hide.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { stanceNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { blow, spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "").replace(/\s+/g, " ");
const entry = book.ofKind("creature").find((x) => x.name === "Weretiger") as CreatureEntry;
const block = book.entry(entry.id)!.statBlock!;
const tiger = (initiative: number): Sheet => ((s) => ({ ...s, vitals: { ...s.vitals!, initiative } }))(sheetFromStatBlock(entry, block).sheet as Sheet);
const PROWL = "Prowl";
const quiet = { writing: false };

let f: SpellFight;
afterEach(() => f?.done());

const at = (who: number) => ((s) => s && [s.x, s.y])(standOf(boardNow(f.t.world, f.storyId)!, who));
const feet = (who: number) => walkOf(f.t.world, f.storyId, who)!.feet;
const walks = (who: number, x: number, y: number) => walkTo(f.t.world, f.storyId, { personId: who, to: { x, y } }, quiet);
const prowl = () => useFeature(f.t.world, f.storyId, { personId: f.sam, action: `${ACT_ID}${PROWL}` }, quiet);
const hide = () => grab(f.t.world, f.storyId, { personId: f.sam, targetId: f.sam, does: "hide" }, quiet);
const view = () => usesView(f.t.world, f.storyId).find((u) => u.personId === f.sam)!.actions.find((a) => a.name === PROWL)!;
const struck = (by: number) => f.lines().some((l) => l.dice.attack?.personId === by);

describe("a Weretiger's Prowl", () => {
  const ours = async (ground = "yard") => {
    f = spellFight([]);
    f.sheet("sam", { ...tiger(20), casting: undefined });
    f.sheet("sarah", {});
    f.sheet("walter", { vitals: vitals(200, { initiative: 0 }) });
    await f.begin(ground);
    f.put(f.sarah, 1, 13);
    // As a person there is no prowling (docs/rulebook.md R274): that took the Bonus Action of the turn before.
    f.until(f.sam);
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: `${ACT_ID}Shape-Shift`, choice: "hybrid" }, quiet);
    f.next();
    f.until(f.sam);
  };

  it("is the book's, and read from its words", () => {
    const text = plain(block.sections!.flatMap((s) => s.entries).find((e) => e.name.startsWith("Prowl"))!.text);
    expect(text).toBe("The weretiger moves up to its Speed without provoking Opportunity Attacks. At the end of this movement, the weretiger can take the Hide action.");
    expect(rushesOf(tiger(0))).toMatchObject([{ does: { is: "prowls" } }]);
  });

  it("gives its whole Speed once more, past whoever stands there, and hides at the end for nothing", async () => {
    await ours();
    f.put(f.walter, 9, 4);
    f.put(f.sam, 9, 5);
    const before = feet(f.sam);
    expect(view()).toMatchObject({ takes: "bonus", why: "" });
    prowl();
    expect(f.last().text).toBe(`Special action. Sam Calloway uses ${PROWL}. Sam Calloway prowls: up to their whole Speed at once, with no opening for anyone, and out of sight at the end of it where there is somewhere to hide.`);
    expect(feet(f.sam)).toBe(before * 2);
    // Where they stand there is nothing to hide behind.
    expect(() => hide()).toThrow("Sam Calloway has nowhere to hide");
    walks(f.sam, 13, 9);
    expect(struck(f.walter)).toBe(false);
    // Round the wall is thirty-five feet: thirty of the prowl's, and five of their own.
    expect(feet(f.sam)).toBe(before - 5);
    expect(hideView(f.t.world, f.storyId)).toEqual({ personId: f.sam });
    f.d20s(15);
    hide();
    expect(stanceNow(f.t.world, f.storyId).hidden.has(f.sam)).toBe(true);
    expect(f.left(f.sam)).toMatchObject({ bonus: false, actions: 1 });
  });

  it("lets them try to hide once, and not after anything but the walk", async () => {
    await ours();
    f.put(f.walter, 9, 4);
    f.put(f.sam, 13, 9);
    prowl();
    f.d20s(1);
    hide();
    expect(stanceNow(f.t.world, f.storyId).hidden.has(f.sam)).toBe(false);
    expect(f.left(f.sam)).toMatchObject({ actions: 1 });
    // Once more takes their action.
    hide();
    expect(f.left(f.sam)).toMatchObject({ actions: 0 });
    expect(() => hide()).toThrow("Sam Calloway");
  });

  it("is walked with the reach they leave struck at, once its feet are gone", async () => {
    await ours("open");
    f.put(f.walter, 9, 5);
    f.put(f.sam, 1, 5);
    prowl();
    // Thirty feet bring them beside Walter; the ten after that go past him.
    walks(f.sam, 8, 5);
    expect(struck(f.walter)).toBe(false);
    walks(f.sam, 7, 5);
    expect(struck(f.walter)).toBe(true);
  });

  it("is the app's own way out of sight, once its blows are struck", async () => {
    f = spellFight([]);
    f.sheet("sam", {});
    f.sheet("sarah", {});
    f.sheet("walter", { ...tiger(0) });
    await f.begin("yard");
    f.until(f.walter);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Shape-Shift`, choice: "hybrid" }, quiet);
    f.next();
    f.until(f.walter);
    f.put(f.sam, 11, 5);
    f.put(f.sarah, 9, 4);
    f.put(f.walter, 11, 6);
    const from = f.lines().length;
    f.d20s(15);
    f.play();
    const did = f.lines().slice(from).map((l) => l.dice);
    const names = did.flatMap((d) => (d.attack ? ["strikes"] : d.use ? [d.use.name] : []));
    expect(names.slice(0, 3)).toEqual(["strikes", "strikes", PROWL]);
    expect(names.at(-1)).toBe("Hide");
    expect(did.some((d) => d.attack && d.attack.personId !== f.walter)).toBe(false);
    expect(stanceNow(f.t.world, f.storyId).hidden.has(f.walter)).toBe(true);
    expect(at(f.walter)).not.toEqual([11, 6]);
  });
});

describe("a Champion's step after a Critical Hit", () => {
  it("keeps whoever they leave from striking for half their Speed, and no farther", async () => {
    f = spellFight([]);
    f.sheet("sam", { features: ["remarkable-athlete"], attacks: [blow("Longsword", 6)] });
    f.sheet("sarah", {});
    f.sheet("walter", { vitals: vitals(200, { initiative: 0 }) });
    await f.begin("open");
    f.put(f.sarah, 17, 15);
    f.put(f.walter, 9, 5);
    f.put(f.sam, 8, 5);
    f.d20s(20, 10);
    f.hit(f.sam, f.walter, "Longsword");
    expect(walkOf(f.t.world, f.storyId, f.sam)!.slip).toBe(15);
    walks(f.sam, 5, 5);
    expect(struck(f.walter)).toBe(false);
  });
});
