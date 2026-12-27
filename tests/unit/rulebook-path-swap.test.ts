// What a world's own subclass has someone choose is held as the rule book holds a class's choices: the spells it
// teaches one at a time with a new level, its other choices as its file says, and the subclass itself for good. And a
// Wizard's subclass that writes spells into the spellbook for free is counted there. All on made-up subclasses.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpellEntry, WeaponEntry } from "../../src/shared/rulebook.ts";
import { makeCharacter, makerPlan, startChoices, type MakerBook } from "../../src/shared/rulebook-maker.ts";
import { readCharacter } from "../../src/shared/rulebook-levels.ts";
import { canUntickPath, pathWhen } from "../../src/shared/rulebook-path-swap.ts";
import { bookGrants, bookProblem, bookSize, bookWords, savantOf } from "../../src/shared/rulebook-spellbook.ts";
import { readSubclassFile, subclassFile, type OwnSubclass } from "../../src/shared/rulebook-subclass.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { keptSheet, setSetting, setSheet, worldView } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { importSubclasses, removeSubclass } from "../../src/server/rulebook/subclasses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { inkThief, reedCaptain, tideClerk } from "../helpers/subclass.ts";

const book = srd();
const options = ["heron", "otter", "pike"].map((id) => ({ id, name: `${id[0]!.toUpperCase()}${id.slice(1)}`, does: "Its gift." }));

/** The Reed Captain, whose knacks change as they learn more, with a totem for each kind of rest and an oath for good. */
const captain: OwnSubclass = {
  ...reedCaptain,
  features: [
    { ...reedCaptain.features[0]!, picks: [{ ...reedCaptain.features[0]!.picks![0]!, swaps: "grows" }] },
    {
      level: 3,
      name: "Totem",
      does: "Animals of the river.",
      picks: [
        { id: "totem", says: "Their animal.", count: 1, options, swaps: "long" },
        { id: "mood", says: "Its mood.", count: 1, options, swaps: "short" },
        { id: "song", says: "Its song.", count: 1, options, swaps: "level" },
        { id: "oath", says: "What they swore.", count: 1, options },
      ],
    },
    ...reedCaptain.features.slice(1),
  ],
};
/** A Wizard whose free spells are of another school than the Evoker's. */
const scribe: OwnSubclass = { ...tideClerk, features: [{ level: 3, name: "Tide Pages", does: "Pages for free.", gives: { scribes: "Illusion" } }, ...tideClerk.features] };
const asFile = (s: OwnSubclass) => ({ name: `${s.id}.json`, text: subclassFile(s) });

describe("a subclass's file", () => {
  const read = (s: unknown) => readSubclassFile(JSON.stringify({ kind: "cerberus-subclass", format: 1, subclass: s }));

  it("says when a choice may change, in one of four words or not at all", () => {
    expect(readSubclassFile(subclassFile(captain))).toEqual({ subclass: captain });
    expect(["knack", "totem", "mood", "song", "oath", "skills-0", "nothing"].map((id) => pathWhen(captain, id))).toEqual(["grows", "rest-any", "short-any", "level-one", "never", "never", "never"]);
    expect([pathWhen(inkThief, "cantrips"), pathWhen(inkThief, "spells"), pathWhen(captain, "spells")]).toEqual(["level-one", "level-one", "never"]);
    const wrong = structuredClone(captain) as unknown as { features: { picks: { swaps: string }[] }[] };
    wrong.features[1]!.picks[0]!.swaps = "daily";
    expect(read(wrong)).toHaveProperty("error");
  });

  it("writes free spells into a Wizard's spellbook, from one feature of level 3", () => {
    expect(readSubclassFile(subclassFile(scribe))).toEqual({ subclass: scribe });
    const pages = scribe.features[0]!;
    expect(read({ ...reedCaptain, features: [...reedCaptain.features, pages] })).toMatchObject({ error: expect.stringContaining("free spells for a spellbook are a Wizard's") });
    expect(read({ ...tideClerk, features: [...tideClerk.features, { ...pages, level: 6 }] })).toHaveProperty("error");
    expect(read({ ...scribe, features: [...scribe.features, { ...pages, name: "More" }] })).toHaveProperty("error");
    expect(read({ ...tideClerk, features: [{ ...pages, gives: { scribes: "Cookery" } }] })).toHaveProperty("error");
  });
});

describe("free spells of a school in the spellbook", () => {
  const spells = book.ofKind("spell") as SpellEntry[];
  const of = (...names: string[]) => names.map((n) => spells.find((s) => s.name === n)!);
  const FIRST = ["Detect Magic", "Feather Fall", "Mage Armor", "Magic Missile", "Sleep", "Thunderwave", "Shield", "Identify", "Misty Step", "Web"];
  const has = savantOf(false, scribe);

  it("counts as the Evoker's does, for its own school", () => {
    expect(has).toEqual({ school: "Illusion", name: "Tide Pages" });
    expect([savantOf(true, undefined), savantOf(false, undefined), savantOf(true, tideClerk)]).toEqual([true, false, false]);
    for (let level = 1; level <= 20; level++) {
      expect(bookGrants(level, has), `level ${level}`).toEqual(bookGrants(level, true).map((g) => (g.school ? { ...g, school: "Illusion" } : g)));
    }
    expect(bookSize(5, has)).toBe(17);
    expect(bookWords(3, has)).toContain("Tide Pages adds 2 Illusion spells for free.");
    expect(bookProblem(of(...FIRST, "Invisibility", "Mirror Image"), 3, has)).toBe("");
    // An Evocation spell is none of theirs.
    expect(bookProblem(of(...FIRST, "Shatter", "Mirror Image"), 3, has)).toContain("Tide Pages adds 2 Illusion spells for free");
    expect(bookProblem(of(...FIRST, "Invisibility", "Mirror Image"), 3, true)).not.toBe("");
  });

  it("is in the steps that make a Wizard", () => {
    const tables: MakerBook = { armor: book.ofKind("armor") as ArmorEntry[], weapons: book.ofKind("weapon") as WeaponEntry[], spells };
    const cls = (book.ofKind("class") as ClassEntry[]).find((c) => c.name === "Wizard")!;
    const sage = (book.ofKind("background") as BackgroundEntry[]).find((b) => b.name === "Sage")!;
    const choices = startChoices(makerPlan(cls, 3, sage, null, tables));
    choices.spellbook = [...FIRST];
    const open = (own?: OwnSubclass) => makeCharacter(cls, 3, sage, null, choices, tables, { full: true, ...(own ? { own } : {}) });
    expect(open(scribe).open.join(" ")).toContain("Spellbook: 2 more");
    expect(open(tideClerk).open.join(" ")).not.toContain("Spellbook:");
    choices.spellbook.push("Invisibility", "Mirror Image");
    expect(open(scribe).problems).toEqual([]);
    expect(open(tideClerk).problems.join(" ")).toContain("spellbook");
  });
});

describe("a saved sheet with a subclass of the world's own", () => {
  let t: TestApp;
  const sam = (): number => personId(t.world, "Sam Calloway");
  const SCORES = { str: 16, dex: 12, con: 14, int: 14, wis: 10, cha: 10 };
  const vitals = { hpMax: 60, ac: 15, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
  const save = (own: OwnSubclass | null, level: number, picks: Record<string, string[]>, more: Record<string, unknown> = {}) =>
    setSheet(t.world, sam(), { scores: SCORES, proficiency: 2 + Math.floor((level - 1) / 4), vitals, attacks: [], character: { cls: `class:${own?.cls ?? "fighter"}`, level, species: null, background: null, choices: null, ...(own ? { path: { id: own.id, picks } } : {}) }, ...more } as never);
  const picks = () => keptSheet(t.world, sam()).character!.path!.picks;
  const later = (): void => void vi.setSystemTime(Date.now() + 60_000);
  const rest = (storyId: number, kind: "short" | "long"): void => {
    later();
    takeRest(t.world, storyId, { kind, people: [{ personId: sam() }] }, { writing: false });
    later();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-21T08:00:00.000Z") });
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    importSubclasses(t.world, [asFile(captain), asFile(inkThief)]);
  });
  afterEach(() => {
    t.cleanup();
    vi.useRealTimers();
  });

  it("changes one spell and one cantrip with a new level, and none between levels", () => {
    const start = { cantrips: ["Fire Bolt", "Light"], spells: ["Shield", "Sleep"] };
    save(inkThief, 3, start);
    // The third spell was still open.
    const all = { ...start, spells: ["Shield", "Sleep", "Magic Missile"] };
    save(inkThief, 3, all);
    expect(() => save(inkThief, 3, { ...all, spells: ["Shield", "Sleep", "Thunderwave"] })).toThrow("Spells of their subclass: one is replaced when they gain a level, and not between levels. Magic Missile stays until then.");
    expect(() => save(inkThief, 3, { ...all, cantrips: ["Fire Bolt"] })).toThrow("Cantrips of their subclass: one is replaced");
    expect(() => save(inkThief, 4, { cantrips: ["Mending", "Message"], spells: all.spells })).toThrow("Cantrips of their subclass: a new level lets one be replaced, and not more. Fire Bolt and Light were taken off.");
    const next = { cantrips: ["Fire Bolt", "Mending"], spells: ["Shield", "Sleep", "Thunderwave", "Mage Armor"] };
    save(inkThief, 4, next);
    expect(picks()).toEqual(next);
  });

  it("changes one knack only with a level that brings another", () => {
    save(captain, 7, { knack: ["hook", "true"] });
    expect(() => save(captain, 8, { knack: ["hook", "wake"] })).toThrow("Ferry Craft: one is replaced when a new level lets them choose more of these. True Aim stays until then.");
    save(captain, 8, { knack: ["hook", "true"] });
    save(captain, 9, { knack: ["hook", "wake"] });
    expect(picks()).toEqual({ knack: ["hook", "wake"] });
  });

  it("chooses anew after the rest the file names, once for each rest", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    save(captain, 3, { totem: ["heron"], mood: ["heron"], oath: ["heron"] });
    expect(() => save(captain, 3, { totem: ["otter"], mood: ["heron"], oath: ["heron"] })).toThrow("Totem: this is chosen again when they finish a Long Rest, and they have finished none since it was last chosen. Heron stays until then.");
    rest(storyId, "short");
    expect(() => save(captain, 3, { totem: ["otter"], mood: ["heron"], oath: ["heron"] })).toThrow("a Long Rest");
    save(captain, 3, { totem: ["heron"], mood: ["pike"], oath: ["heron"] });
    expect(() => save(captain, 3, { totem: ["heron"], mood: ["otter"], oath: ["heron"] })).toThrow("a Short or a Long Rest");
    rest(storyId, "long");
    save(captain, 3, { totem: ["otter"], mood: ["pike"], oath: ["heron"] });
    expect(() => save(captain, 3, { totem: ["pike"], mood: ["pike"], oath: ["heron"] })).toThrow("Otter stays until then.");
    expect(() => save(captain, 3, { totem: ["otter"], mood: ["pike"], oath: ["pike"] })).toThrow("this is chosen once, and nothing in the subclass changes it. Heron stays.");
    expect(readCharacter(keptSheet(t.world, sam()).character).character?.pickedAt).toEqual({ "own-totem": expect.any(String), "own-mood": expect.any(String) });
  });

  it("keeps the subclass itself, unless they are made anew or the world no longer has it", () => {
    save(null, 3, {});
    save(captain, 3, { knack: ["hook", "true"] });
    expect(() => save(null, 3, {})).toThrow("A subclass is chosen once, and the rule book has no way to change it. They stay with Reed Captain.");
    save(captain, 3, { knack: ["wake", "true"] }, { remade: true });
    expect(picks()).toEqual({ knack: ["wake", "true"] });
    // Another class is another character.
    save(inkThief, 3, { cantrips: ["Light"] });
    removeSubclass(t.world, "ink-thief");
    const c = { cls: "class:rogue", level: 3, species: null, background: null, choices: null };
    expect(() => setSheet(t.world, sam(), { scores: SCORES, proficiency: 2, vitals, attacks: [], character: c } as never)).not.toThrow();
  });

  it("holds nobody in a world played the Light way", () => {
    save(captain, 3, { knack: ["hook", "true"] });
    setSetting(t.world, { mode: "light" });
    save(captain, 3, { knack: ["hook", "wake"] });
    expect(picks()).toEqual({ knack: ["hook", "wake"] });
    expect(worldView(t.world).pathsHeld).toBeUndefined();
  });

  it("tells the sheet and a new level what can be unticked", () => {
    save(captain, 8, { knack: ["hook", "true"], totem: ["heron"], song: ["pike"], oath: ["heron"] });
    const hold = worldView(t.world).pathsHeld![sam()]!;
    expect(hold.id).toBe("reed-captain");
    expect(Object.fromEntries(Object.entries(hold.picks).map(([id, p]) => [id, [p.now, p.rising]]))).toEqual({ knack: [0, 1], totem: [0, 0], song: [0, 1], oath: [0, 0] });
    expect(hold.picks.knack).toMatchObject({ says: "One that is saved can be replaced when a new level lets them choose more of these.", saysRising: "With more of these to choose, one that is saved can be replaced." });
    expect(hold.picks.oath!.says).toBe("Chosen once: it stays as saved.");
    expect(hold.picks.totem!.says).toBe("It stays as saved until they finish a Long Rest.");
    const knack = hold.picks.knack;
    expect([canUntickPath(knack, "now", ["hook", "true"], "hook"), canUntickPath(knack, "rising", ["hook", "true"], "hook"), canUntickPath(knack, "rising", ["true", "wake"], "true"), canUntickPath(knack, "now", ["hook", "wake"], "wake"), canUntickPath(undefined, "now", [], "x")]).toEqual([false, true, false, true, true]);
  });
});
