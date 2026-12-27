// What someone chose of what their species offers stays once it is saved. Only a High Elf's cantrip changes, after a
// Long Rest, and one spell of Magic Initiate with each new level, as the book says of those two.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Born } from "../../src/shared/rulebook-born.ts";
import { bornKeeps, bornProblem } from "../../src/shared/rulebook-born-swap.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { clearSheet, keptSheet, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const words = (id: string): string => JSON.stringify(srd().section(id)?.section.blocks ?? "").replace(/[’]/g, "'");
const SPECIES = "character-origins/character-species/species-descriptions";
const who = (species: string, born?: Born, level = 1, bornAt?: string) => ({ species: `species:${species}`, level, ...(born ? { born } : {}), ...(bornAt ? { bornAt } : {}) });
const MONDAY = "2026-01-05T08:00:00.000Z";
const TUESDAY = "2026-01-06T08:00:00.000Z";
const INITIATE: Born = { feat: "magic-initiate", list: "druid", spells: ["Druidcraft", "Guidance"], spell: "Goodberry" };

describe("the book's words", () => {
  it("have each choice made with the species, and let two of them change", () => {
    expect(words("character-origins/character-species/parts-of-a-species/special-traits")).toContain("Some traits involve making a choice from a handful of options.");
    expect(words(`${SPECIES}/human`)).toContain("chosen when you select this species");
    expect(words(`${SPECIES}/elf`)).toContain("choose the ability when you select the lineage");
    expect(words(`${SPECIES}/elf`)).toContain("Whenever you finish a Long Rest, you can replace that cantrip with a different cantrip from the Wizard spell list.");
    const feat = words("feats/feat-descriptions/origin-feats/magic-initiate");
    expect(feat).toContain("choose when you select this feat");
    expect(feat).toContain("Whenever you gain a new level, you can replace one of the spells you chose for this feat with a different spell of the same level from the chosen spell list.");
  });
});

describe("what may change", () => {
  it("is nothing that was chosen for good, whatever they have slept or learned", () => {
    const cases: [string, Born, Born, RegExp][] = [
      ["goliath", { gift: "stone" }, { gift: "fire" }, /Giant Ancestry was chosen once/],
      ["dragonborn", { ancestry: "red" }, { ancestry: "blue" }, /Draconic Ancestry was/],
      ["elf", { lineage: "drow" }, { lineage: "wood" }, /lineage was/],
      ["gnome", { lineage: "rock", ability: "int" }, { lineage: "rock", ability: "wis" }, /spellcasting ability was/],
      ["tiefling", { lineage: "infernal", size: "medium" }, { lineage: "infernal", size: "small" }, /size was/],
      ["human", { feat: "alert" }, { feat: "skilled" }, /Origin feat was/],
      ["human", { feat: "skilled", trained: ["arcana", "stealth"] }, { feat: "skilled", trained: ["arcana", "insight"] }, /skills and tools were/],
      ["human", INITIATE, { feat: "magic-initiate", list: "cleric" }, /spell list was/],
    ];
    for (const [species, was, next, says] of cases) {
      expect(bornProblem(who(species, was), who(species, next, 2), TUESDAY)).toMatch(says);
      expect(bornProblem(who(species, was), who(species, undefined, 2), TUESDAY), `${species} with it taken off`).not.toBe("");
      expect(bornProblem(who(species, was), who(species, was, 2), undefined)).toBe("");
    }
  });

  it("is free for what was never chosen, and for another species", () => {
    expect(bornProblem(who("goliath"), who("goliath", { gift: "fire" }), undefined)).toBe("");
    expect(bornProblem(who("human", { feat: "skilled", trained: ["arcana"] }), who("human", { feat: "skilled", trained: ["arcana", "stealth"], size: "small" }), undefined)).toBe("");
    expect(bornProblem(who("goliath", { gift: "fire" }), who("dragonborn", { ancestry: "red" }), undefined)).toBe("");
  });

  it("is a High Elf's cantrip after a Long Rest that ended since it was settled", () => {
    const next = who("elf", { lineage: "high", cantrip: "Light" });
    expect(bornProblem(who("elf", { lineage: "high" }), next, undefined)).toMatch(/Prestidigitation stays theirs until then/);
    expect(bornProblem(who("elf", { lineage: "high" }, 1, TUESDAY), next, MONDAY)).toMatch(/none since it was last settled/);
    expect(bornProblem(who("elf", { lineage: "high" }, 1, MONDAY), next, TUESDAY)).toBe("");
    // The book's own cantrip said by name is no change.
    expect(bornProblem(who("elf", { lineage: "high" }), who("elf", { lineage: "high", cantrip: "Prestidigitation" }), undefined)).toBe("");
  });

  it("is one spell of Magic Initiate with each new level", () => {
    const one: Born = { ...INITIATE, spells: ["Druidcraft", "Mending"] };
    const two: Born = { ...one, spell: "Entangle" };
    expect(bornProblem(who("human", INITIATE), who("human", one), TUESDAY)).toMatch(/Guidance stays theirs until then/);
    expect(bornProblem(who("human", INITIATE), who("human", one, 2), undefined)).toBe("");
    expect(bornProblem(who("human", INITIATE), who("human", two, 2), undefined)).toMatch(/and not more: Guidance and Goodberry were taken off/);
    expect(bornProblem(who("human", INITIATE), who("human", two, 3), undefined)).toBe("");
  });

  it("is shown on the sheet the way the server holds it", () => {
    expect(bornKeeps(who("goliath", { gift: "stone" }), who("goliath", { gift: "stone" }), TUESDAY).gift?.keep).toEqual(["stone"]);
    expect(bornKeeps(who("goliath"), who("goliath"), undefined)).toEqual({});
    const elf = who("elf", { lineage: "high" }, 1, MONDAY);
    expect(bornKeeps(elf, elf, undefined).cantrip?.keep).toEqual(["Prestidigitation"]);
    expect(bornKeeps(elf, elf, TUESDAY).cantrip?.keep).toEqual([]);
    const human = who("human", INITIATE);
    expect(bornKeeps(human, human, TUESDAY).spells?.keep).toEqual(["Druidcraft", "Guidance"]);
    expect(bornKeeps(human, who("human", INITIATE, 2), undefined).spells?.keep).toEqual([]);
    // One is taken off with the new level: the others stay.
    const after = bornKeeps(human, who("human", { ...INITIATE, spells: ["Druidcraft"] }, 2), undefined);
    expect(after.spells?.keep).toEqual(["Druidcraft"]);
    expect(after.spell?.keep).toEqual(["Goodberry"]);
  });
});

describe("a sheet that is saved", () => {
  let t: TestApp;
  const sam = (): number => personId(t.world, "Sam Calloway");
  const later = (): void => {
    vi.setSystemTime(Date.now() + 60_000);
  };
  const save = (species: string, born: Born | undefined, more: { level?: number; remade?: boolean; bornAt?: string } = {}) =>
    setSheet(t.world, sam(), {
      scores: { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 10 },
      proficiency: 2,
      vitals: { hpMax: 30, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true },
      character: { cls: "class:fighter", level: more.level ?? 1, background: null, species: `species:${species}`, choices: null, ...(born ? { born } : {}), ...(more.bornAt ? { bornAt: more.bornAt } : {}) },
      ...(more.remade ? { remade: true } : {}),
    });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(MONDAY) });
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    t.cleanup();
    vi.useRealTimers();
  });

  it("keeps a gift, until someone is made anew or their sheet is taken away", () => {
    save("goliath", undefined);
    save("goliath", { gift: "stone" });
    expect(() => save("goliath", { gift: "fire" })).toThrow(/Giant Ancestry was chosen once/);
    expect(keptSheet(t.world, sam()).character?.born).toEqual({ gift: "stone" });
    save("goliath", { gift: "fire" }, { remade: true });
    clearSheet(t.world, sam());
    save("goliath", { gift: "hill" });
    expect(keptSheet(t.world, sam()).character?.born).toEqual({ gift: "hill" });
  });

  it("lets a High Elf replace the cantrip once after each Long Rest, whatever time the page sends", async () => {
    const storyId = await startStory(t);
    save("elf", { lineage: "high" });
    expect(() => save("elf", { lineage: "high", cantrip: "Light" })).toThrow(/finish a Long Rest/);
    later();
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    later();
    save("elf", { lineage: "high", cantrip: "Light" });
    later();
    expect(() => save("elf", { lineage: "high", cantrip: "Fire Bolt" }, { bornAt: "2020-01-01T00:00:00.000Z" })).toThrow(/none since it was last settled/);
  });

  it("is asked nothing in a world played Light", () => {
    setSetting(t.world, { mode: "light" });
    save("goliath", { gift: "stone" });
    save("goliath", { gift: "fire" });
    expect(keptSheet(t.world, sam()).character?.born).toEqual({ gift: "fire" });
  });
});
