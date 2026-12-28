// The pages a character is made on. The app's own words are held to cover
// all the book offers, the places they point to in the book are looked up,
// and what a change on one page does to the others is tried.

import { describe, expect, it } from "vitest";
import type { ArmorEntry, BackgroundEntry, ClassEntry, RuleBlock, SpeciesEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { ORIGIN_FEATS } from "../../src/shared/rulebook-born.ts";
import { changeDraft, madeOf, neededFirst, newDraft, pageOfLine, pagesOf, planOf, type Draft } from "../../src/shared/rulebook-creation.ts";
import { makerPlan, type MakerBook } from "../../src/shared/rulebook-maker.ts";
import { ABILITY_PITCH, BACKGROUND_PITCH, CLASS_PITCH, SKILL_PITCH, SPECIES_PITCH, SUBCLASS_PITCH, optionWords } from "../../src/shared/rulebook-pitches.ts";
import { ABILITIES, SKILLS, TOOLS } from "../../src/shared/rulebook-play.ts";
import { GEAR_AT, TOOLS_AT, featAt, optionAt, speciesAt, thingWords, toolWords } from "../../src/shared/rulebook-things.ts";
import { srd } from "../../src/server/rulebook/library.ts";

const srdBook = srd();
const classes = srdBook.ofKind("class") as ClassEntry[];
const backgrounds = srdBook.ofKind("background") as BackgroundEntry[];
const species = srdBook.ofKind("species") as SpeciesEntry[];
const book: MakerBook = { armor: srdBook.ofKind("armor") as ArmorEntry[], weapons: srdBook.ofKind("weapon") as WeaponEntry[], spells: srdBook.ofKind("spell") as SpellEntry[] };
const cls = (name: string) => classes.find((c) => c.name === name)!;
const kin = (name: string) => species.find((s) => s.name === name)!;
const ground = (name: string) => backgrounds.find((b) => b.name === name)!;
const full = { full: true };
const draft = (...patches: Partial<Draft>[]): Draft => patches.reduce<Draft>((d, p) => changeDraft(d, p, book, full), newDraft());
const picked = (d: Draft, patch: Partial<NonNullable<Draft["choices"]>>): Draft => changeDraft(d, { choices: { ...d.choices!, ...patch } }, book, full);

describe("the app's own words", () => {
  it("cover every race, class, subclass, background, ability and skill, and nothing else", () => {
    const ids = (of: readonly { id: string }[]) => of.map((x) => x.id).sort();
    expect(Object.keys(SPECIES_PITCH).sort()).toEqual(ids(species));
    expect(Object.keys(CLASS_PITCH).sort()).toEqual(ids(classes));
    expect(Object.keys(SUBCLASS_PITCH).sort()).toEqual(ids(classes));
    expect(Object.keys(BACKGROUND_PITCH).sort()).toEqual(ids(backgrounds));
    expect(Object.keys(ABILITY_PITCH).sort()).toEqual([...ABILITIES].sort());
    expect(Object.keys(SKILL_PITCH).sort()).toEqual(ids(SKILLS));
  });

  it("give a class the difficulty the book's own table does", () => {
    const blocks = srdBook.section("character-creation/create-your-character/step-1-choose-class")!.section.blocks;
    const table = blocks.find((b): b is Extract<RuleBlock, { type: "table" }> => b.type === "table" && JSON.stringify(b).includes("Complexity"))!;
    const text = JSON.stringify(table);
    for (const c of classes) expect(text, c.name).toMatch(new RegExp(`"${c.name}"[^\\]]*"${CLASS_PITCH[c.id]!.complexity}"`));
  });

  it("say something of every option a class asks about that the rules' tables only name", () => {
    for (const c of classes) {
      const made = madeOf(draft({ species: kin("Human") }, { cls: c }, { level: 20 }, { background: ground("Sage") }), book, full)!;
      for (const ask of made.picks) {
        if (/^(?:masteries|forms|mastery-|signature|arcanum)/.test(ask.id)) continue;
        for (const o of ask.options) expect(o.does || optionWords(ask.id, o.id) || o.id.includes(":"), `${c.name}: ${ask.id}, ${o.name}`).toBeTruthy();
      }
    }
  });
});

describe("where the book prints it", () => {
  const under = (id: string) => {
    const found = srdBook.section(id)!;
    return [found.section, ...found.below];
  };

  it("has words for every tool and for everything in every starting equipment that is no weapon and no armour", () => {
    const tools = under(TOOLS_AT);
    const gear = under(GEAR_AT);
    for (const t of TOOLS) expect(toolWords(t.id, tools), t.name).not.toBe("");
    for (const c of classes)
      for (const b of backgrounds)
        for (const e of makerPlan(c, 1, b, null, book).equipment)
          for (const o of e.options) for (const item of o.gear.other) if (!/\bGP\b/.test(item)) expect(thingWords(item, gear, tools), item).not.toBe("");
  });

  it("points only to sections there are", () => {
    for (const s of species) expect(srdBook.section(speciesAt(s.id.replace("species:", ""))), s.name).toBeDefined();
    for (const f of ORIGIN_FEATS) expect(srdBook.section(featAt(f.name)!), f.name).toBeDefined();
    for (const b of backgrounds) expect(srdBook.section(featAt(b.feat)!), b.name).toBeDefined();
    for (const c of classes) {
      const made = madeOf(draft({ species: kin("Human") }, { cls: c }, { level: 20 }, { background: ground("Sage") }), book, full)!;
      for (const ask of made.picks)
        for (const o of ask.options) {
          const at = optionAt(ask.id, o.id, c.id.replace("class:", ""), "human");
          if (at) expect(srdBook.section(at), `${c.name}: ${ask.id}, ${o.name}, ${at}`).toBeDefined();
        }
    }
  });
});

describe("the pages", () => {
  const asks = { born: 0, options: 1, feats: 0, full: true };

  it("come in order, and one with nothing to ask is not there", () => {
    const fighter = draft({ species: kin("Dwarf") }, { cls: cls("Fighter") }, { background: ground("Soldier") });
    expect(pagesOf(fighter, planOf(fighter, book), asks)).toEqual(["race", "class", "background", "scores", "skills", "options", "gear", "check"]);
    const warlock = draft({ species: kin("Tiefling") }, { cls: cls("Warlock") }, { level: 3 }, { background: ground("Sage") });
    expect(pagesOf(warlock, planOf(warlock, book), { ...asks, born: 2, feats: 1 })).toEqual(["race", "born", "class", "background", "scores", "skills", "subclass", "options", "feats", "spells", "gear", "check"]);
    expect(pagesOf(warlock, planOf(warlock, book), { ...asks, options: 0, full: false })).toEqual(["race", "class", "background", "scores", "skills", "subclass", "check"]);
  });

  it("wait for race, class and background, and for nothing else", () => {
    expect(["race", "class", "background", "spells"].map((p) => neededFirst(newDraft(), p as "race"))).toEqual(["", "a race", "a race", "a race"]);
    const some = draft({ species: kin("Orc") }, { cls: cls("Rogue") });
    expect([neededFirst(some, "background"), neededFirst(some, "scores"), neededFirst(changeDraft(some, { background: ground("Criminal") }, book, full), "check")]).toEqual(["", "a background", ""]);
  });

  it("each open choice names the page it is made on", () => {
    expect(["Scores: x", "Skills: x", "Expertise: x", "Tools: x", "Subclass: x", "Spellbook: x", "Spells: x", "Equipment: x", "Fighting Style: 1 more to choose."].map(pageOfLine)).toEqual([
      "scores", "skills", "skills", "skills", "subclass", "spells", "spells", "gear", "options",
    ]);
  });
});

describe("a change on an earlier page", () => {
  const start = picked(draft({ species: kin("Human") }, { cls: cls("Wizard") }, { background: ground("Sage") }), {
    classSkills: ["insight", "medicine"], speciesSkill: "stealth", raise: { pattern: "2-1", two: "int", one: "con" }, cantrips: ["Light"], spellbook: ["Shield", "Sleep"], spells: ["Shield"],
  });

  it("keeps what still fits", () => {
    const higher = changeDraft(start, { level: 5 }, book, full).choices!;
    expect(higher).toMatchObject({ classSkills: ["insight", "medicine"], speciesSkill: "stealth", raise: { two: "int", one: "con" }, cantrips: ["Light"], spellbook: ["Shield", "Sleep"], spells: ["Shield"] });
  });

  it("takes out what belonged to the class, and leaves the background's", () => {
    const other = changeDraft(start, { cls: cls("Fighter") }, book, full).choices!;
    expect(other).toMatchObject({ classSkills: [], cantrips: [], spells: [], raise: { two: "int", one: "con" }, speciesSkill: "stealth" });
    expect(other.spellbook).toBeUndefined();
    expect(other.scores).toEqual(planOf(changeDraft(start, { cls: cls("Fighter") }, book, full), book)!.suggested);
  });

  it("takes out a skill the new background gives, and what the old one raised", () => {
    const pious = changeDraft(start, { background: ground("Acolyte") }, book, full).choices!;
    expect(pious.classSkills).toEqual(["medicine"]);
    expect(pious.raise).toBeNull();
  });

  it("takes a spell that left the spellbook out of the prepared ones", () => {
    expect(picked(start, { spellbook: ["Sleep"] }).choices!.spells).toEqual([]);
  });

  it("forgets what the old race chose, and the race's own skill where the new one has none", () => {
    const born = changeDraft(start, { born: { size: "small" } as never }, book, full);
    const orc = changeDraft(born, { species: kin("Orc") }, book, full);
    expect(orc.born).toBeUndefined();
    expect(orc.choices!.speciesSkill).toBeNull();
  });

  it("leaves nothing the book refuses, whichever class follows whichever", () => {
    for (const a of classes)
      for (const b of classes) {
        const d = draft({ species: kin("Elf") }, { cls: a }, { level: 5 }, { background: ground("Criminal") }, { cls: b });
        expect(madeOf(d, book, full)!.problems, `${a.name} then ${b.name}`).toEqual([]);
      }
  });
});
