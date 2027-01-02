// A Sprite's Heart Sight, a Nalfeshnee's Horror Nimbus, the demons a Vrock's screech spares (docs/rulebook.md R281) and a
// Commoner's Training (R282).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { srd } from "../../src/server/rulebook/library.ts";
import { rollCheckNow } from "../../src/server/rulebook/full.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { ACT_ID, actsOf } from "../../src/shared/rulebook-acts.ts";
import { coverOf } from "../../src/shared/rulebook-map.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { TRAIN_ASKS, trainedIn, traitOf } from "../../src/shared/rulebook-traits.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const beasts = book.ofKind("creature") as CreatureEntry[];
const entry = (name: string): CreatureEntry => beasts.find((e) => e.name === name)!;
const block = (name: string) => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!);
const beast = (name: string): Sheet => block(name).sheet as Sheet;
const act = (name: string, its: string) => actsOf(beast(name)).find((a) => a.name === its)!;
const quiet = { writing: false };

let f: SpellFight;
beforeEach(() => void (f = spellFight([])));
afterEach(() => f.done());
const uses = (name: string, target: number) => useFeature(f.t.world, f.storyId, { personId: f.sam, action: `${ACT_ID}${name}`, target }, quiet);

describe("Heart Sight", () => {
  it("is read whole, with the kinds that fail without a roll", () => {
    expect(act("Sprite", "Heart Sight")).toMatchObject({ ability: "cha", dc: 10, who: { is: "one", feet: 5, sees: true, fails: ["Celestial", "Fiend", "Undead"] }, learns: "emotions and alignment", damage: [], leaves: [], yours: "" });
  });

  it("tells what the sprite finds out on a failure, and nothing on a success", async () => {
    f.sheet("sam", beast("Sprite") as never);
    await f.begin();
    f.put(f.sam, 5, 5);
    f.put(f.walter, 6, 5);
    f.d20s(2);
    uses("Heart Sight", f.walter);
    expect(f.last().text).toContain("Sam Calloway knows Walter Brask's emotions and alignment, and the story says what they are.");
    f.next();
    f.until(f.sam);
    f.d20s(19);
    uses("Heart Sight", f.walter);
    expect(f.last().text).toContain("Walter Brask withstands it.");
    expect(f.last().text).not.toContain("knows");
  });

  it("asks a Fiend for no roll", async () => {
    f.sheet("sam", beast("Sprite") as never);
    f.sheet("walter", beast("Imp") as never);
    await f.begin();
    f.put(f.sam, 5, 5);
    f.put(f.walter, 6, 5);
    uses("Heart Sight", f.walter);
    expect(f.last().text).toContain("failed without a roll");
    expect(f.last().text).toContain("knows Walter Brask's emotions");
    expect(JSON.stringify(f.last().dice)).toContain("Heart Sight: a Fiend fails without a roll.");
  });
});

describe("Horror Nimbus", () => {
  const frightened = (id: number): boolean => f.whats(id).includes("frightened");
  const nimbus = async (ground: Parameters<SpellFight["begin"]>[0]): Promise<void> => {
    f.sheet("sam", beast("Nalfeshnee") as never);
    await f.begin(ground);
    f.put(f.sam, 5, 9);
    f.put(f.walter, 7, 9);
    f.put(f.sarah, 15, 9);
  };

  it("is read whole", () => {
    expect(act("Nalfeshnee", "Horror Nimbus")).toMatchObject({ bonus: true, ability: "wis", dc: 15, limit: { is: "recharge", from: 5 }, damage: [{ count: 8, sides: 6, kind: "Psychic" }], leaves: [{ what: "frightened", until: "minute", hurt: true, hides: true }], immune: true, yours: "" });
  });

  it("frightens whoever fails until they are hurt", async () => {
    await nimbus("open");
    f.d20s(2);
    uses("Horror Nimbus", f.walter);
    expect(frightened(f.walter)).toBe(true);
    f.next();
    f.until(f.walter);
    f.next();
    expect(frightened(f.walter)).toBe(true);
  });

  it("is over as they end a turn with the nalfeshnee out of sight, with no saving throw", async () => {
    await nimbus("cave");
    f.d20s(2);
    uses("Horror Nimbus", f.walter);
    f.until(f.walter);
    const { ground, stands } = boardNow(f.t.world, f.storyId)!;
    const me = stands.find((s) => s.personId === f.sam)!;
    const them = stands.find((s) => s.personId === f.walter)!;
    const at = ground.rows.flatMap((row, y) => [...row].map((_, x) => ({ x, y }))).find((p) => coverOf(ground, me, { ...them, ...p }) === "total" && ground.rows[p.y]![p.x] === ".")!;
    f.put(f.walter, at.x, at.y);
    f.next();
    expect(frightened(f.walter)).toBe(false);
    expect(f.lines().map((l) => l.text).join("\n")).toContain("Walter Brask's turn ends with Sam Calloway out of their sight: Horror Nimbus has them no longer.");
  });
});

describe("A demon", () => {
  it("is known from the stat block's heading", () => {
    expect([beast("Vrock").demon, beast("Dretch").demon, beast("Imp").demon, beast("Ghoul").demon]).toEqual([true, true, undefined, undefined]);
  });

  it("succeeds without a roll on a Vrock's Stunning Screech, and a devil rolls", async () => {
    f.sheet("sam", beast("Vrock") as never);
    f.sheet("walter", beast("Dretch") as never);
    f.sheet("sarah", beast("Bearded Devil") as never);
    await f.begin();
    f.put(f.sam, 5, 9);
    f.put(f.walter, 7, 9);
    f.put(f.sarah, 4, 9);
    f.d20s(2);
    useFeature(f.t.world, f.storyId, { personId: f.sam, action: `${ACT_ID}Stunning Screech`, targets: [f.walter, f.sarah] }, quiet);
    expect(f.last().text).toContain("Saving throw for Walter Brask, Constitution: succeeded without a roll.");
    expect([f.whats(f.walter), f.whats(f.sarah)]).toEqual([[], ["stunned"]]);
    expect(f.hp(f.walter)).toBe(beast("Dretch").vitals!.hpMax);
  });
});

describe("Training", () => {
  const commoner = (skills: Sheet["skills"]): Sheet => ({ ...beast("Commoner"), skills });

  it("is asked for where the sheet is filled in, and is the one skill ticked", () => {
    expect(block("Commoner").fightNotes).toContain(TRAIN_ASKS);
    expect(traitOf(beast("Commoner"), "trained")?.name).toBe("Training");
    expect([trainedIn(commoner([])), trainedIn(commoner(["survival"])), trainedIn({ skills: ["survival"] })]).toEqual([undefined, "survival", undefined]);
  });

  it("gives Advantage on every check with that skill and on no other", async () => {
    f.sheet("walter", commoner(["survival"]) as never);
    await f.story();
    const check = (skill: string) => rollCheckNow(f.t.world, f.storyId, { personId: f.walter, kind: "check", ability: "wis", skill, dc: 10 }, quiet).check!;
    expect(check("survival")).toMatchObject({ mode: "advantage" });
    expect(JSON.stringify(check("survival"))).toContain("Training: the skill they were trained in. Advantage.");
    expect(check("perception")).toMatchObject({ mode: "normal" });
  });
});
