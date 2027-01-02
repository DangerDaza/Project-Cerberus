// Dispel Evil and Good (docs/rulebook.md R283), by the words of spells/spell-descriptions/dispel-evil-and-good.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { ACT_ID } from "../../src/shared/rulebook-acts.ts";
import { BREAK, BREAK_TEXT, DISMISS, DISMISS_TEXT, DISPEL_EVIL, DISPEL_KINDS } from "../../src/shared/rulebook-dismiss.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import { spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const entry = (name: string): CreatureEntry => (book.ofKind("creature") as CreatureEntry[]).find((e) => e.name === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => void (f = spellFight([DISPEL_EVIL])));
afterEach(() => f.done());
const use = (name: string, target: number, by = f.sam) => useFeature(f.t.world, f.storyId, { personId: by, action: `${ACT_ID}${name}`, target }, quiet);
const buttons = (by = f.sam) => (usesView(f.t.world, f.storyId).find((u) => u.personId === by)?.actions ?? []).filter((a) => a.feature === DISPEL_EVIL);
const fights = (id: number): boolean => fightNow(f.t.world, f.storyId)!.fighters.some((x) => x.personId === id);

/** Sam holds the spell with Walter right beside them, and it is Sam's turn again. */
async function held(walter: Record<string, unknown> | Sheet): Promise<void> {
  f.sheet("walter", walter as never);
  await f.begin("open");
  f.put(f.sam, 5, 5);
  f.put(f.sarah, 5, 6);
  f.put(f.walter, 6, 5);
  f.cast(DISPEL_EVIL);
  f.next();
  f.until(f.sam);
}

describe("Dispel Evil and Good", () => {
  it("is what the book says", () => {
    const text = JSON.stringify(book.section("spells/spell-descriptions/dispel-evil-and-good")!.section.blocks).replace(/\u2019/g, "'").replace(/\*/g, "");
    expect(text).toContain("For the duration, Celestials, Elementals, Fey, Fiends, and Undead have Disadvantage on attack rolls against you.");
    expect(text).toContain("You can end the spell early by using either of the following special functions.");
    for (const words of [BREAK_TEXT, DISMISS_TEXT]) expect(text).toContain(words.replace(/\u2019/g, "'"));
    for (const kind of DISPEL_KINDS) expect(text).toContain(kind);
  });

  it("has such creatures strike at its caster with Disadvantage, and nobody else", async () => {
    await held({ kind: "Fiend" });
    f.next();
    f.until(f.walter);
    const blow = f.hit(f.walter, f.sam, "Fists").attack!;
    expect(blow).toMatchObject({ mode: "disadvantage" });
    expect(JSON.stringify(blow)).toContain(`${DISPEL_EVIL}: Disadvantage against Sam Calloway for a Fiend.`);
  });

  it("is no ward against any other kind, nor for whoever stands by", async () => {
    await held({ kind: "Aberration" });
    f.next();
    f.until(f.walter);
    expect(f.hit(f.walter, f.sam, "Fists").attack).toMatchObject({ mode: "normal" });
    f.done();
    f = spellFight([DISPEL_EVIL]);
    await held({ kind: "Fiend" });
    f.next();
    f.until(f.walter);
    expect(f.hit(f.walter, f.sarah, "Fists").attack).toMatchObject({ mode: "normal" });
  });

  it("offers its two functions only while it is held, each for those it can be for", async () => {
    await f.begin("open");
    expect(buttons()).toEqual([]);
    f.done();
    f = spellFight([DISPEL_EVIL]);
    await held({ kind: "Undead" });
    expect(buttons().map((b) => [b.name, b.costs, b.why, b.asks[0]])).toEqual([
      [BREAK, "a Magic action", "", { kind: "target", label: "Whom it frees", self: true, others: true, only: [] }],
      [DISMISS, "a Magic action", "", { kind: "target", label: "Whom it sends home", self: false, others: true, only: [f.walter] }],
    ]);
    expect(() => use(DISMISS, f.sarah)).toThrow("Sarah is no Celestial, Elemental, Fey, Fiend or Undead.");
    expect(() => use(BREAK, f.sarah)).toThrow("Sarah is neither possessed");
  });
});

describe("Dismissal", () => {
  it("sends one that fails home, out of the fight, and ends the spell", async () => {
    await held({ kind: "Fey" });
    use(DISMISS, f.walter);
    expect(f.lines().map((l) => l.text).join("\n")).toContain("Walter Brask is sent to the Feywild. Dispel Evil and Good ends.");
    expect(fights(f.walter)).toBe(false);
    expect(f.holding()).toBe("");
    expect(f.whats(f.sam)).toEqual([]);
  });

  it("ends the spell on a success as well, and takes the action", async () => {
    await held({ kind: "Undead" });
    f.d20s(19);
    use(DISMISS, f.walter);
    expect(f.last().text).toContain("Walter Brask holds on, and stays.");
    expect(fights(f.walter)).toBe(true);
    expect(f.holding()).toBe("");
    expect(buttons()).toEqual([]);
    expect(() => f.cast(DISPEL_EVIL)).toThrow();
  });

  it("is a spell to Magic Resistance", async () => {
    await held(beast("Imp"));
    f.d20s(3, 19);
    expect(use(DISMISS, f.walter).use!.saves![0]).toMatchObject({ ability: "cha", dc: 11, mode: "advantage", success: true });
  });

  it("gets at nobody more than 5 feet off", async () => {
    await held({ kind: "Undead" });
    f.put(f.walter, 9, 5);
    expect(buttons().find((b) => b.name === DISMISS)!.asks[0]).toMatchObject({ only: [] });
    expect(() => use(DISMISS, f.walter)).toThrow();
  });
});

describe("Break Enchantment", () => {
  it("drives a ghost out of whoever it has", async () => {
    await held(beast("Ghost"));
    f.next();
    f.until(f.walter);
    f.d20s(1);
    use("Possession", f.sarah, f.walter);
    expect(f.whats(f.sarah)).toContain("possessed");
    f.next();
    f.until(f.sam);
    use(BREAK, f.sarah);
    expect(f.last().text).toContain("is driven out of Sarah, who has their own body again. Dispel Evil and Good ends.");
    expect(f.whats(f.sarah)).not.toContain("possessed");
    expect(f.whats(f.sarah)).not.toContain("incapacitated");
    expect(f.holding()).toBe("");
  });

  it("ends the fear such a creature has somebody in", async () => {
    await held(beast("Ghost"));
    f.next();
    f.until(f.walter);
    f.d20s(1);
    useFeature(f.t.world, f.storyId, { personId: f.walter, action: `${ACT_ID}Horrific Visage`, targets: [f.sarah] }, quiet);
    expect(f.whats(f.sarah)).toContain("frightened");
    f.next();
    f.until(f.sam);
    use(BREAK, f.sarah);
    expect(f.last().text).toContain("Sarah is free of what Walter Brask had over them.");
    expect(f.whats(f.sarah)).not.toContain("frightened");
  });
});

describe("whoever the app plays", () => {
  it("sends one home whose own blows would hurt most", async () => {
    f.sheet("sarah", { casting: { ability: "wis", level: 9, slots: [4, 3, 3, 3, 1, 0, 0, 0, 0], pact: null, dc: 18, attack: null, spells: [{ name: DISPEL_EVIL, per: 0, asLevel: 0 }] } });
    f.sheet("walter", { kind: "Fiend", attacks: [{ name: "Maul", reach: "melee", span: "reach 5 ft.", bonus: 9, damage: [{ count: 6, sides: 10, plus: 5, kind: "Bludgeoning" }], rider: "" }] });
    await f.begin("open");
    f.put(f.sarah, 5, 6);
    f.put(f.walter, 6, 6);
    f.next();
    f.until(f.sarah);
    f.cast(DISPEL_EVIL, [], {}, f.sarah);
    f.next();
    f.until(f.sarah);
    f.play();
    expect(f.lines().map((l) => l.text).join("\n")).toContain("Sarah uses Dismissal on Walter Brask.");
  });
});
