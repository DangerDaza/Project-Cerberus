// What the sea's monsters let out into the water (docs/rulebook.md R287): an octopus's ink, a Kraken's and an Aboleth's
// slime.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { ACT_ID, legendsOf } from "../../src/shared/rulebook-acts.ts";
import { feetApart } from "../../src/shared/rulebook-map.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { retortsOf } from "../../src/shared/rulebook-retorts.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { answerHit, answersNow } from "../../src/server/rulebook/answer.ts";
import { boardNow, walkTo } from "../../src/server/rulebook/board.ts";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { spellFight, vitals, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const plain = (s: string): string => s.replace(/\u2019/g, "'").replace(/\*/g, "");
const entryOf = (name: string): CreatureEntry => (book.ofKind("creature") as CreatureEntry[]).find((x) => x.name === name)!;
const beast = (name: string): Record<string, unknown> => ((entry) => sheetFromStatBlock(entry, book.entry(entry.id)!.statBlock!).sheet as unknown as Record<string, unknown>)(entryOf(name));
const saysOf = (name: string): string => plain(JSON.stringify(book.entry(entryOf(name).id)!));
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => {
  f = spellFight(["Fireball"]);
});
afterEach(() => f.done());

const since = (n: number): string => f.lines().slice(n).map((l) => l.text).join("\n");
const ink = () => lastingNow(f.t.world, f.storyId).filter((g) => g.source === "Ink Cloud");
const apart = (a: number, b: number): number => ((board) => feetApart(standOf(board, a)!, standOf(board, b)!))(boardNow(f.t.world, f.storyId)!);

/** Under water, with Walter's octopus beside Sam. */
async function under(name: string, size: "small" | "large", ground: "under" | "shore" = "under"): Promise<void> {
  f.sheet("walter", { ...beast(name), vitals: { ...(beast(name).vitals as object), hpMax: 200 } });
  await f.begin(ground);
  const x = ground === "under" ? 8 : 2;
  f.put(f.walter, x, 10, size);
  f.put(f.sam, x - 1, 10);
  f.put(f.sarah, 1, 3);
}

describe("the book on ink", () => {
  it("says what the app reads", () => {
    expect(saysOf("Giant Octopus")).toContain("The octopus takes damage while underwater.");
    expect(saysOf("Octopus")).toContain("A creature ends its turn within 5 feet of the octopus while underwater.");
    expect(saysOf("Giant Octopus")).toContain("The octopus releases ink that fills a 10-foot Cube centered on itself, and the octopus moves up to its Swim Speed. The Cube is Heavily Obscured for 1 minute or until a strong current or similar effect disperses the ink.");
    expect(retortsOf(beast("Giant Octopus")).map((r) => [r.name, r.does, r.limit])).toEqual([["Ink Cloud", { is: "inks", cube: 10 }, expect.objectContaining({ times: 1 })]]);
    expect(retortsOf(beast("Octopus")).map((r) => [r.name, r.does])).toEqual([["Ink Cloud", { is: "inks", cube: 5, near: 5 }]]);
  });
});

describe("an Octopus", () => {
  it("lets it out as somebody it fights ends a turn beside it, and not for a friend", async () => {
    await under("Octopus", "small");
    f.until(f.sam);
    const was = f.lines().length;
    f.next();
    expect(since(was)).toContain("Reaction. Walter Brask uses Ink Cloud.");
    expect(since(was)).toMatch(/Walter Brask swims \d+ feet, out of the ink\./);
    expect(apart(f.sam, f.walter)).toBeGreaterThanOrEqual(25);
    expect(ink()).toHaveLength(1);
  });

  it("does nothing of it for being hurt, or for somebody farther off", async () => {
    await under("Octopus", "small");
    f.put(f.sam, 5, 10);
    f.until(f.sam);
    f.next();
    expect(ink()).toEqual([]);
  });

  it("is the player's to press right after that turn, and to say where it goes", async () => {
    await under("Octopus", "small");
    f.sheet("sam", beast("Octopus"));
    f.sheet("walter", {});
    await f.begin("under");
    f.put(f.sam, 8, 10, "small");
    f.put(f.walter, 7, 10);
    f.put(f.sarah, 1, 3);
    const view = () => usesView(f.t.world, f.storyId).find((p) => p.personId === f.sam)?.actions.find((a) => a.name === "Ink Cloud");
    const press = (choice: string) => useFeature(f.t.world, f.storyId, { personId: f.sam, action: `${ACT_ID}Ink Cloud`, choice }, quiet);
    f.until(f.sam);
    expect(view()).toMatchObject({ costs: "a Reaction", why: "It is for right after somebody ends their turn within 5 feet of them." });
    expect(() => press("And stay")).toThrow("right after somebody ends their turn");
    f.until(f.walter);
    f.next();
    expect(view()).toMatchObject({ why: "", asks: [{ kind: "choice", options: [{ id: "And swim away" }, { id: "And stay" }] }] });
    press("And stay");
    expect(apart(f.sam, f.walter)).toBe(5);
    expect(ink().map((g) => [g.what, g.personId])).toEqual([["lays", f.sam], ["within", f.sam]]);
    expect(view()?.why).not.toBe("");
    f.takeBack();
    press("And swim away");
    expect(apart(f.sam, f.walter)).toBeGreaterThanOrEqual(25);
  });
});

describe("a Giant Octopus", () => {
  it("lets its ink out as it is hurt under water, and is off behind it with no opening", async () => {
    await under("Giant Octopus", "large");
    f.until(f.sam);
    const was = f.lines().length;
    f.d20s(19);
    f.hit(f.sam, f.walter, "Unarmed Strike");
    expect(since(was)).toContain("Reaction. Walter Brask uses Ink Cloud. A cloud of ink spreads through the water about Walter Brask, and it is off behind it.");
    expect(since(was)).toMatch(/Walter Brask swims \d+ feet, out of the ink\./);
    expect(since(was)).not.toContain("Opportunity");
    expect(apart(f.sam, f.walter)).toBeGreaterThanOrEqual(30);
    expect(ink().map((g) => [g.what, g.until])).toEqual([["lays", "minute"]]);
    expect(f.left(f.walter).reaction).toBe(false);
    f.takeBack();
    expect(ink()).toEqual([]);
    expect([apart(f.sam, f.walter), f.hp(f.walter)]).toEqual([5, 200]);
  });

  it("has it once a day", async () => {
    await under("Giant Octopus", "large");
    f.until(f.sam);
    f.d20s(19);
    f.hit(f.sam, f.walter, "Unarmed Strike");
    f.until(f.walter);
    f.until(f.sam);
    f.put(f.walter, 8, 10, "large");
    const was = f.lines().length;
    f.d20s(19);
    f.hit(f.sam, f.walter, "Unarmed Strike");
    expect(since(was)).not.toContain("Ink Cloud");
  });

  it("has nothing of it out of the water", async () => {
    await under("Giant Octopus", "large");
    await f.begin("yard");
    f.put(f.walter, 8, 8, "large");
    f.put(f.sam, 7, 8);
    f.until(f.sam);
    f.d20s(19);
    f.hit(f.sam, f.walter, "Unarmed Strike");
    expect(ink()).toEqual([]);
  });

  const inside = () => ink().filter((g) => g.what === "within").map((g) => g.personId);

  it("hides whoever swims into the ink", async () => {
    await under("Giant Octopus", "large");
    f.put(f.sarah, 10, 10);
    f.until(f.sam);
    f.d20s(19);
    f.hit(f.sam, f.walter, "Unarmed Strike");
    // As big as the octopus itself: whoever is beside it is not in it.
    expect(inside()).toEqual([]);
    f.until(f.sarah);
    walkTo(f.t.world, f.storyId, { personId: f.sarah, to: { x: 9, y: 10 } }, quiet);
    expect(inside()).toEqual([f.sarah]);
    f.until(f.walter);
    f.put(f.walter, 10, 10, "large");
    f.d20s(3, 3);
    expect(JSON.stringify(f.hit(f.walter, f.sarah, "Tentacles").attack)).toContain("in the ink");
  });

  it("does not hide whoever flies over the water it is in", async () => {
    f.sheet("sarah", { vitals: vitals(60, { fly: { feet: 40 } }) });
    await under("Giant Octopus", "large", "shore");
    f.put(f.sarah, 4, 10);
    f.until(f.sam);
    f.d20s(19);
    f.hit(f.sam, f.walter, "Unarmed Strike");
    expect(ink().map((g) => g.what)).toEqual(["lays"]);
    f.until(f.sarah);
    walkTo(f.t.world, f.storyId, { personId: f.sarah, to: { x: 3, y: 10 } }, quiet);
    expect(inside()).toEqual([]);
  });

  it("offers the player's own the choice, as any Reaction to a blow", async () => {
    await under("Giant Octopus", "large");
    f.sheet("sam", { ...beast("Giant Octopus") });
    f.sheet("walter", {});
    await f.begin("under");
    f.put(f.sam, 8, 10, "large");
    f.put(f.walter, 7, 10);
    f.put(f.sarah, 1, 3);
    f.until(f.walter);
    f.d20s(19);
    f.hit(f.walter, f.sam, "Unarmed Strike");
    const offer = answersNow(f.t.world, f.storyId)!;
    expect(offer.answers.map((c) => [c.name, c.paid, c.would])).toEqual([
      ["Ink Cloud", "and swim away", "The harm is done. A cloud of ink hides Sam Calloway's place for a minute, and Sam Calloway swims as far from everybody they fight as their Swim Speed goes."],
      ["Ink Cloud", "and stay", "The harm is done. A cloud of ink hides Sam Calloway's place for a minute, and Sam Calloway stays in it."],
    ]);
    answerHit(f.t.world, f.storyId, { answer: "ink-cloud", personId: f.sam, amount: 0 }, quiet);
    expect(ink().map((g) => g.what)).toEqual(["lays", "within"]);
    expect(apart(f.sam, f.walter)).toBe(5);
  });
});

describe("a Kraken", () => {
  const kraken = async (ground: "under" | "open" = "under"): Promise<void> => {
    const sheet = beast("Kraken") as { acts: { name: string; legend?: true }[]; vitals: object };
    f.sheet("walter", { ...sheet, acts: sheet.acts.filter((a) => !a.legend || /^(Legendary|Toxic)/.test(a.name)), vitals: { ...sheet.vitals, hpMax: 400, initiative: 0 } });
    await f.begin(ground);
    f.put(f.walter, 10, 7, "gargantuan");
    f.put(f.sam, 9, 8);
    f.put(f.sarah, 1, 13);
  };
  /** What came between the end of this turn and the next one's beginning. */
  const after = (): string => {
    const was = f.lines().length;
    f.next();
    while (fightNow(f.t.world, f.storyId)?.legend) f.play();
    return since(was);
  };

  it("is read as the book has it", () => {
    expect(saysOf("Kraken")).toContain("each creature in a 15-foot Emanation originating from the kraken while it is underwater. Failure: The target has the Blinded and Poisoned conditions until the end of the kraken's next turn. The kraken then moves up to its Speed.");
    expect(legendsOf(beast("Kraken"))!.all.find((l) => l.name === "Toxic Ink")).toMatchObject({
      once: true, wet: true, flees: true, act: { ability: "con", dc: 23, who: { is: "area", area: { shape: "emanation", feet: 15, self: true } }, leaves: [{ what: "blinded" }, { what: "poisoned" }] },
    });
  });

  it("blinds and poisons whoever is about it, and then is off through the water", async () => {
    await kraken();
    f.until(f.sam);
    f.d20s(2);
    const said = after();
    expect(said).toContain("Legendary Action. Walter Brask uses Toxic Ink.");
    expect(f.whats(f.sam)).toEqual(expect.arrayContaining(["blinded", "poisoned"]));
    expect(f.whats(f.sarah)).toEqual([]);
    expect(said).toMatch(/Walter Brask swims \d+ feet/);
    expect(said).not.toContain("Opportunity");
    expect(apart(f.sam, f.walter)).toBeGreaterThanOrEqual(15);
    // Once until its next turn begins.
    expect(after()).not.toContain("Toxic Ink");
  });

  it("stays where it is once nobody failed, and has none out of the water", async () => {
    f.sheet("sam", { scores: { str: 10, dex: 10, con: 18, int: 10, wis: 10, cha: 10 } });
    await kraken();
    f.until(f.sam);
    f.d20s(20);
    const said = after();
    expect(said).toContain("uses Toxic Ink");
    expect(said).not.toContain("swims");
    expect(apart(f.sam, f.walter)).toBe(5);
    await kraken("open");
    f.until(f.sam);
    expect(after()).not.toContain("Toxic Ink");
  });
});
