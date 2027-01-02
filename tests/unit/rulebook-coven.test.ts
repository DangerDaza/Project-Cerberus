// A hag's Coven Magic (docs/rulebook.md R277).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { COVEN } from "../../src/shared/rulebook-coven.ts";
import type { CreatureEntry } from "../../src/shared/rulebook.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { readCasting } from "../../src/shared/rulebook-spells.ts";
import { personId, startStory } from "../helpers/app.ts";
import { spellFight, type SpellFight } from "../helpers/spellfight.ts";

const book = srd();
const entry = (name: string): CreatureEntry => (book.ofKind("creature") as CreatureEntry[]).find((e) => e.name === name)!;
const beast = (name: string): Sheet => sheetFromStatBlock(entry(name), book.entry(entry(name).id)!.statBlock!).sheet as Sheet;
const HAGS = ["Green Hag", "Night Hag", "Sea Hag"] as const;
const SIX = ["Augury", "Find Familiar", "Identify", "Locate Object", "Scrying", "Unseen Servant"];
const quiet = { writing: false };

describe("Coven Magic on a sheet", () => {
  it("is in the book for three hags, in the same words", () => {
    const with_ = book.ofKind("creature").filter((e) => book.entry(e.id)!.statBlock!.sections.some((s) => s.entries.some((x) => x.name === COVEN)));
    expect(with_.map((e) => e.name).sort()).toEqual([...HAGS]);
    for (const name of HAGS) {
      const text = book.entry(entry(name).id)!.statBlock!.sections.flatMap((s) => s.entries).find((x) => x.name === COVEN)!.text.replace(/\u2019/g, "'");
      expect(text).toContain("While within 30 feet of at least two hag allies, the hag can cast one of the following spells, requiring no Material components");
      expect(text).toContain("The hag must finish a Long Rest before using this trait to cast that spell again.");
    }
  });

  it("gives each her six spells, once a day, cast with Intelligence", () => {
    for (const name of HAGS) {
      const mine = beast(name).casting!.spells.filter((s) => s.coven);
      expect(mine.map((s) => s.name)).toEqual(SIX);
      expect(mine.every((s) => s.coven === "int" && s.per === 1)).toBe(true);
    }
  });

  it("is kept with a sheet, and nothing but an ability is", () => {
    const read = (casting: unknown) => (readCasting(casting) as { casting: Sheet["casting"] }).casting!.spells;
    expect(read(beast("Sea Hag").casting)).toEqual(beast("Sea Hag").casting!.spells);
    expect(read({ ability: "int", spells: [{ name: "Augury", per: 1, coven: "luck" }, { name: "Scrying", per: 0, coven: "int" }] }).some((s) => s.coven)).toBe(false);
  });
});

describe("Coven Magic as it is cast", () => {
  let f: SpellFight;
  let dawn: number;
  const hags = (...who: ("sam" | "sarah" | "walter")[]): void => who.forEach((w, i) => f.sheet(w, beast(HAGS[i]!) as never));
  const spell = (name: string, by: number) => castingView(f.t.world, f.storyId).find((c) => c.personId === by)!.spells.find((s) => s.name === name)!;
  const fight = async (sides: [number, string][], ground = "open"): Promise<void> => {
    f.storyId = await startStory(f.t, ["Sarah", "Walter Brask", "Dawn Reyes"]);
    fightDo(f.t.world, f.storyId, { do: "start", ground, fighters: sides.map(([personId, side]) => ({ personId, side, surprised: false })) }, quiet);
    f.until(f.sam);
  };
  beforeEach(() => {
    f = spellFight([]);
    dawn = personId(f.t.world, "Dawn Reyes");
    setSheet(f.t.world, dawn, { vitals: { hpMax: 30, ac: 12, speed: 30, initiative: 0 } });
  });
  afterEach(() => f.done());

  it("three hags together cast them, without the things, once a day each", async () => {
    hags("sam", "sarah", "walter");
    await f.story();
    expect(spell("Locate Object", f.sam)).toMatchObject({ coven: true, how: "day", left: 1, own: { ability: "int", dc: 11 } });
    expect(spell("Locate Object", f.sam).barred).toBeUndefined();
    f.cast("Locate Object");
    expect(spell("Locate Object", f.sam).left).toBe(0);
    expect(() => f.cast("Locate Object")).toThrow("Sam Calloway has cast Locate Object once today already. It comes back with a Long Rest.");
    // Each of the three has her own.
    f.cast("Locate Object", [], {}, f.sarah);
    takeRest(f.t.world, f.storyId, { kind: "long", people: [{ personId: f.sam }, { personId: f.sarah }] }, quiet);
    expect(spell("Locate Object", f.sam).left).toBe(1);
  });

  it("each of them has the save DC the book prints", async () => {
    hags("sam", "sarah", "walter");
    await f.story();
    expect([f.sam, f.sarah, f.walter].map((id) => spell("Scrying", id).own!.dc)).toEqual([11, 14, 11]);
  });

  it("two are not enough, and neither is a dead one", async () => {
    hags("sam", "sarah");
    await f.story();
    const why = "Coven Magic takes two other hags with Sam Calloway, and there is only one.";
    expect(spell("Augury", f.sam).barred).toBe(why);
    expect(() => f.cast("Augury")).toThrow(why);
    hags("sam", "sarah", "walter");
    expect(spell("Augury", f.sam).barred).toBeUndefined();
    changeHitPoints(f.t.world, f.storyId, { personId: f.walter, action: "damage", amount: 400, kind: "Force" }, quiet);
    expect(spell("Augury", f.sam).barred).toBe(why);
  });

  it("nothing else of hers waits for the others", async () => {
    hags("sam");
    await f.story();
    expect(spell("Augury", f.sam).barred).toBe("Coven Magic takes two other hags with Sam Calloway, and there is none.");
    expect(spell("Minor Illusion", f.sam).barred).toBeUndefined();
  });

  it("in a fight the others are on her side", async () => {
    hags("sam", "sarah", "walter");
    await fight([[f.sam, "with"], [f.sarah, "with"], [f.walter, "against"], [dawn, "against"]]);
    expect(spell("Locate Object", f.sam).barred).toBe("Coven Magic takes two other hags on Sam Calloway's side within 30 feet, and there is only one.");
  });

  it("and within 30 feet of her on the map", async () => {
    hags("sam", "sarah", "walter");
    await fight([[f.sam, "with"], [f.sarah, "with"], [f.walter, "with"], [dawn, "against"]]);
    f.put(f.sam, 2, 2);
    f.put(f.sarah, 8, 2);
    f.put(f.walter, 2, 8);
    expect(spell("Locate Object", f.sam).barred).toBeUndefined();
    f.put(f.walter, 2, 9);
    expect(() => f.cast("Locate Object")).toThrow("there is only one.");
    f.put(f.walter, 2, 8);
    castSpell(f.t.world, f.storyId, { personId: f.sam, spell: "Locate Object", targets: [] }, quiet);
    expect(f.holding()).toBe("Locate Object");
  });
});
