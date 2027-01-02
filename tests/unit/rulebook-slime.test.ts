// An Aboleth's Mucus Cloud: whoever ends up beside it under water, and the curse it leaves on their skin (docs/rulebook.md R287).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import { DRY } from "../../src/shared/rulebook-curses.ts";
import { breathesBy } from "../../src/shared/rulebook-gills.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { traitsOf } from "../../src/shared/rulebook-traits.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { sheetIn } from "../../src/server/rulebook/shape.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const quiet = { writing: false };
const entry = (book.ofKind("creature") as CreatureEntry[]).find((x) => x.name === "Aboleth")!;
const block = book.entry(entry.id)!.statBlock!;
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "").replace(/\s+/g, " ");
const aboleth = () => sheetFromStatBlock(entry, block).sheet as unknown as { vitals: object; acts: { legend?: true; name: string }[] };
const NAME = "Mucus Cloud";

let f: SpellFight;
beforeEach(() => void (f = spellFight(["Remove Curse", "Cure Wounds"])));
afterEach(() => f.done());

/** Walter as an Aboleth in the water, with Sam beside it and Sarah far off. Its turn is on. */
async function beside(ground: "under" | "open" = "under"): Promise<void> {
  const own = aboleth();
  f.sheet("walter", { ...own, attacks: [], multiattack: "", acts: own.acts.filter((a) => a.name.startsWith(NAME)), vitals: { ...own.vitals, hpMax: 200, initiative: 0 } });
  await f.begin(ground);
  f.put(f.walter, 8, 10, "large");
  f.put(f.sam, 7, 10);
  f.put(f.sarah, 1, 3);
  f.until(f.walter);
}
const slimed = (id: number) => lastingNow(f.t.world, f.storyId).find((g) => g.what === "accursed" && g.personId === id);
const since = (n: number): string => f.lines().slice(n).map((l) => l.text).join("\n");
const hp = (id: number): number => standingNow(f.t.world, f.storyId, id).hp;
const heals = (id: number): void => void changeHitPoints(f.t.world, f.storyId, { personId: id, action: "heal", amount: 5 }, quiet);

describe("an Aboleth's mucus", () => {
  it("is read as the book has it", () => {
    const text = plain(block.sections.flatMap((s) => s.entries).find((e) => e.name.includes(NAME))!.text);
    expect(text).toContain("While underwater, the aboleth is surrounded by mucus. Constitution Saving Throw: DC 14, each creature in a 5-foot Emanation originating from the aboleth at the end of the aboleth's turn.");
    expect(text).toContain("Until the curse ends, the target's skin becomes slimy, the target can breathe air and water, and it can't regain Hit Points unless it is underwater.");
    expect(text).toContain("While the cursed creature is outside a body of water, the creature takes 6 (1d12) Acid damage at the end of every 10 minutes unless moisture is applied to its skin before those minutes have passed.");
    expect(traitsOf(aboleth() as never).find((t) => t.name === NAME)?.does).toMatchObject({ is: "glows", feet: 5, wet: true });
  });

  it("curses whoever is beside it as its turn ends, and nobody twice", async () => {
    await beside();
    const was = f.lines().length;
    f.d20s(3);
    f.next();
    expect(since(was)).toContain(`${NAME}`);
    expect(since(was)).toContain("Sam Calloway is cursed: their skin turns slimy and burns where it dries, they breathe water as well as air and nothing heals them out of the water, until the curse is lifted.");
    expect(slimed(f.sam)).toMatchObject({ source: NAME, lasts: true, curse: { dries: { count: 1, sides: 12 } } });
    expect(slimed(f.sarah)).toBeUndefined();
    expect(breathesBy(sheetIn(f.t.world, f.storyId, f.sam), lastingNow(f.t.world, f.storyId), f.sam)).toBe(true);
    f.until(f.walter);
    const then = f.lines().length;
    f.next();
    expect(since(then)).not.toContain(NAME);
  });

  it("does nothing to whoever makes the saving throw, and is about it under water alone", async () => {
    await beside();
    f.d20s(19);
    f.next();
    expect(slimed(f.sam)).toBeUndefined();
    await beside("open");
    const was = f.lines().length;
    f.next();
    expect(since(was)).not.toContain(NAME);
  });

  it("lets nothing heal them but under water, rests among it, until the curse is lifted", async () => {
    await beside();
    f.d20s(3);
    f.next();
    changeHitPoints(f.t.world, f.storyId, { personId: f.sam, action: "damage", amount: 30, kind: "Force" }, quiet);
    const low = hp(f.sam);
    heals(f.sam);
    expect(hp(f.sam)).toBe(low + 5);
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    heals(f.sam);
    expect(hp(f.sam)).toBe(low + 5);
    expect(f.last().text).toContain(NAME);
    takeRest(f.t.world, f.storyId, { kind: "long", people: [{ personId: f.sam }] }, quiet);
    expect(hp(f.sam)).toBe(low + 5);
    expect(slimed(f.sam)).toBeDefined();
    f.cast("Remove Curse", [f.sam]);
    expect(slimed(f.sam)).toBeUndefined();
    heals(f.sam);
    expect(hp(f.sam)).toBe(low + 10);
  });

  it("burns them for ten minutes with a dry skin, by a press, and never in a fight", async () => {
    await beside();
    f.d20s(3);
    f.next();
    const view = () => usesView(f.t.world, f.storyId).find((p) => p.personId === f.sam)?.actions.find((a) => a.name === DRY);
    const press = () => useFeature(f.t.world, f.storyId, { personId: f.sam, action: `${ACT_ID}${DRY}` }, quiet);
    expect(view()?.why).toBe("A fight is over long before ten minutes are.");
    expect(press).toThrow("A fight is over long before ten minutes are.");
    fightDo(f.t.world, f.storyId, { do: "end" }, quiet);
    expect(view()).toMatchObject({ why: "", feature: NAME });
    const was = hp(f.sam);
    f.dies(7);
    press();
    expect(hp(f.sam)).toBe(was - 7);
    expect(JSON.stringify(f.last().dice.book)).toContain(`${NAME}, ten minutes with a dry skin: 1d12, 7.`);
    f.takeBack();
    expect(hp(f.sam)).toBe(was);
    expect(usesView(f.t.world, f.storyId).find((p) => p.personId === f.sarah)?.actions.find((a) => a.name === DRY)).toBeUndefined();
  });
});
