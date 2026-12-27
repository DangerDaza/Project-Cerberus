// The Origin feats someone has beside a Human's own: an Acolyte's and a Sage's Magic Initiate, and what a Warlock
// gains from Lessons of the First Ones. Each is asked, played and held the way a Human's is.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Born, BornBook } from "../../src/shared/rulebook-born.ts";
import { featKeeps } from "../../src/shared/rulebook-born-swap.ts";
import { askedOf, featFrom, readFeats, takenBeside, type Feats } from "../../src/shared/rulebook-feats.ts";
import { featsOf } from "../../src/shared/rulebook-hits.ts";
import { readCharacter, type Character } from "../../src/shared/rulebook-levels.ts";
import { spellOfSpecies } from "../../src/shared/rulebook-played.ts";
import type { BackgroundEntry, SpellEntry } from "../../src/shared/rulebook.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { keptSheet, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, type TestApp } from "../helpers/app.ts";

const SCORES = { str: 10, dex: 14, con: 12, int: 16, wis: 14, cha: 8 };
interface Who {
  cls?: string;
  level?: number;
  background?: string | null;
  species?: string | null;
  born?: Born;
  feats?: Feats;
  invocations?: string[];
}
const raw = (w: Who) => ({
  cls: `class:${w.cls ?? "fighter"}`,
  level: w.level ?? 2,
  background: w.background ? `background:${w.background}` : null,
  species: w.species ? `species:${w.species}` : null,
  choices: { method: "own", scores: SCORES, picks: w.invocations ? { invocations: w.invocations } : {} },
  ...(w.born ? { born: w.born } : {}),
  ...(w.feats ? { feats: w.feats } : {}),
});
const who = (w: Who): Character => readCharacter(raw(w)).character!;
const LESSONS = ["lessons-of-the-first-ones"];
const book: Omit<BornBook, "background" | "taken"> = { spells: srd().ofKind("spell") as SpellEntry[], trades: [{ id: "arcana", name: "Arcana" }, { id: "stealth", name: "Stealth" }], has: ["stealth"] };
const SAGE: Born = { spells: ["Light", "Mage Hand"], spell: "Shield" };

describe("what is asked", () => {
  it("is what the book gives", () => {
    const words = JSON.stringify(srd().section("classes/warlock/eldritch-invocation-options/lessons-of-the-first-ones")?.section.blocks);
    expect(words).toContain("allowing you to gain one Origin feat of your choice");
    expect(words).toContain("Each time you do so, choose a different Origin feat.");
    expect(JSON.stringify(srd().section("feats/feat-descriptions/origin-feats/magic-initiate")?.section.blocks)).toContain("you must choose a different spell list each time");
    // Every background with Magic Initiate is asked for its spells, from the list the background names, and no other is.
    for (const b of srd().ofKind("background") as BackgroundEntry[]) {
      const list = /Magic Initiate \((\w+)\)/.exec(b.feat.replace(/\*/g, ""))?.[1]?.toLowerCase();
      expect(featFrom(who({ background: b.id.replace("background:", "") }), "background")?.list, b.name).toBe(list);
    }
  });

  it("is the spells of a background's own list, and first of all which feat an invocation gives", () => {
    const sage = who({ background: "sage" });
    expect(askedOf(sage, undefined, "background", book).map((a) => a.id)).toEqual(["spells", "spell", "ability"]);
    const cantrips = askedOf(sage, undefined, "background", book)[0]!.options.map((o) => o.name);
    expect(cantrips).toContain("Mage Hand");
    expect(cantrips).not.toContain("Druidcraft");
    expect(askedOf(who({ cls: "warlock" }), undefined, "lessons", book)).toEqual([]);
    expect(askedOf(who({ cls: "warlock", invocations: LESSONS }), undefined, "lessons", book).map((a) => a.id)).toEqual(["feat"]);
    const skilled = askedOf(who({ cls: "warlock", invocations: LESSONS, feats: { lessons: { feat: "skilled" } } }), undefined, "lessons", book);
    expect(skilled.find((a) => a.id === "trained")!.options.map((o) => o.id)).toEqual(["arcana"]);
  });

  it("offers no feat twice, and no spell list twice", () => {
    const c = who({ cls: "warlock", background: "sage", species: "human", born: { feat: "alert" }, invocations: LESSONS, feats: { lessons: { feat: "magic-initiate" } } });
    const asks = askedOf(c, "human", "lessons", book);
    expect(asks.find((a) => a.id === "feat")!.options.map((o) => o.id)).toEqual(["magic-initiate", "savage-attacker", "skilled"]);
    expect(asks.find((a) => a.id === "list")!.options.map((o) => o.id)).toEqual(["cleric", "druid"]);
    expect(takenBeside(who({ background: "soldier" }), undefined, "lessons").feats).toEqual(["savage-attacker"]);
  });

  it("reads what a sheet says and drops the rest", () => {
    expect(readFeats({ background: { spell: "Shield", more: 1 }, other: { feat: "alert" }, lessons: { feat: "lucky" } })).toEqual({ background: { spell: "Shield" } });
    expect(readFeats([])).toBeUndefined();
  });
});

describe("a sheet with them", () => {
  let t: TestApp;
  const sam = (): number => personId(t.world, "Sam Calloway");
  const save = (w: Who, spells?: string[]) =>
    setSheet(t.world, sam(), {
      scores: SCORES,
      proficiency: 2,
      skills: ["stealth"],
      vitals: { hpMax: 20, ac: 12, speed: 30, initiative: 2, resist: [], immune: [], vulnerable: [], deathSaves: true },
      ...(spells ? { casting: { ability: "cha", level: 2, slots: [0, 0, 0, 0, 0, 0, 0, 0, 0], pact: { slots: 2, level: 1 }, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0 })) } } : {}),
      character: raw(w),
    });

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => t.cleanup());

  it("has a Sage's spells with their own ability, whatever the class and the species, and writes none of them down", () => {
    save({ background: "sage", feats: { background: SAGE } });
    expect(sheetOf(t.world, sam()).casting?.spells).toEqual([
      { name: "Light", per: 0, asLevel: 0, ability: "int", born: true },
      { name: "Mage Hand", per: 0, asLevel: 0, ability: "int", born: true },
      { name: "Shield", per: 0, asLevel: 0, free: 1, ability: "int", born: true },
    ]);
    expect(keptSheet(t.world, sam()).casting).toBeUndefined();
  });

  it("plays each feat of Lessons of the First Ones, for as long as they have the invocation", () => {
    save({ cls: "warlock", invocations: LESSONS, feats: { lessons: { feat: "alert" } } });
    expect(sheetOf(t.world, sam()).vitals?.initiative).toBe(4);
    expect(featsOf(who({ cls: "warlock", invocations: LESSONS, feats: { lessons: { feat: "savage-attacker" } } }) && { character: who({ cls: "warlock", invocations: LESSONS, feats: { lessons: { feat: "savage-attacker" } } }) })).toEqual(["savage-attacker"]);
    expect(featsOf({ character: who({ cls: "warlock", feats: { lessons: { feat: "savage-attacker" } } }) })).toEqual([]);
  });

  it("adds Skilled's skills, and one spell given twice is one spell with both ways to cast it", () => {
    save({ cls: "warlock", invocations: LESSONS, feats: { lessons: { feat: "skilled", trained: ["arcana", "history"] } } });
    expect(sheetOf(t.world, sam()).skills).toEqual(["arcana", "history", "stealth"]);
    setSheet(t.world, sam(), { ...keptSheet(t.world, sam()), remade: true, character: raw({ cls: "warlock", invocations: LESSONS, background: "acolyte", feats: { background: { spells: ["Light", "Guidance"], spell: "Bane" }, lessons: { feat: "magic-initiate", list: "wizard", spells: ["Light", "Mage Hand"], spell: "Shield" } } }) });
    const spells = sheetOf(t.world, sam()).casting!.spells;
    expect(spells.map((s) => s.name)).toEqual(["Light", "Guidance", "Bane", "Mage Hand", "Shield"]);
    // The better of the two abilities is kept, Intelligence or Wisdom by what they chose or have.
    expect(spells[0]!.ability).toBe("int");
  });

  it("keeps a feat's spells apart from a species' for a Beast's form", () => {
    save({ cls: "druid", species: "elf", born: { lineage: "high" }, background: "sage", feats: { background: SAGE } });
    const sheet = sheetOf(t.world, sam());
    const of = (name: string) => spellOfSpecies(sheet, sheet.casting!.spells.find((s) => s.name === name)!).only;
    expect([of("Prestidigitation"), of("Mage Hand"), of("Shield")]).toEqual([true, false, false]);
  });

  it("holds them to the book: chosen once, and one spell with each new level", () => {
    save({ background: "sage", feats: { background: SAGE } });
    const swapped: Feats = { background: { ...SAGE, spell: "Sleep" } };
    expect(() => save({ background: "sage", feats: swapped })).toThrow(/Shield stays theirs until then/);
    expect(featKeeps(who({ background: "sage", feats: { background: SAGE } }), who({ background: "sage", feats: { background: SAGE } }), "background").spell?.keep).toEqual(["Shield"]);
    save({ background: "sage", level: 3, feats: swapped });
    // Another background is another person's feat.
    save({ background: "acolyte", level: 3, feats: { background: { spell: "Bless" } } });

    save({ cls: "warlock", invocations: LESSONS, feats: { lessons: { feat: "alert" } } });
    expect(() => save({ cls: "warlock", level: 3, invocations: LESSONS, feats: { lessons: { feat: "skilled" } } })).toThrow(/Origin feat was chosen once, with the feat/);
    // The invocation is replaced with a new level, and its feat goes with it. Taken again, it is chosen afresh.
    save({ cls: "warlock", level: 3, invocations: ["agonizing-blast"], feats: { lessons: { feat: "alert" } } });
    save({ cls: "warlock", level: 4, invocations: LESSONS, feats: { lessons: { feat: "skilled" } } });
  });
});
