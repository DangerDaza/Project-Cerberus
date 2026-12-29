// The spells someone chose for their class change only when the book lets them: after a Long Rest for a Cleric, a
// Druid, a Wizard, a Paladin and a Ranger, with a new level for a Bard, a Sorcerer and a Warlock. Each class's rule is
// held against the rule book's own sentence, then played on a sheet of a world.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { readCharacter } from "../../src/shared/rulebook-levels.ts";
import { CANTRIPS, PREPARED } from "../../src/shared/rulebook-maker.ts";
import { CANTRIP_WHEN, PREPARED_WHEN, canTakeOffSpell, chosenOn, settledAt, spellHold, spellSwapProblem, swapsLeft, type Chosen, type SwapAsk } from "../../src/shared/rulebook-spell-swap.ts";
import { slotsFor } from "../../src/shared/rulebook-spells.ts";
import { spellNamed, srd } from "../../src/server/rulebook/library.ts";
import { keptSheet, setSetting, setSheet, worldView } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { chosenOf, mostPrepared } from "../../src/server/rulebook/spellswap.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { hoursLater, makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string =>
  JSON.stringify(blocksOf(id))
    .replace(/\u2019/g, "'")
    .replace(/\u2013/g, "-")
    .replace(/\*/g, "");
const upper = (key: string): string => `${key[0]!.toUpperCase()}${key.slice(1)}`;
const casting = (key: string): string => words(`classes/${key}/${key}-class-features/${key === "warlock" ? "level-1-pact-magic" : "level-1-spellcasting"}`);

const MONDAY = "2026-01-05T08:00:00.000Z";
const TUESDAY = "2026-01-06T08:00:00.000Z";

describe("the book's words", () => {
  it("say when each class changes the spells it has prepared", () => {
    for (const [key, when] of Object.entries(PREPARED_WHEN)) {
      const text = casting(key);
      const name = upper(key);
      if (when === "rest-any") expect(text, key).toContain("Whenever you finish a Long Rest, you can change your list of prepared spells, replacing any of the spells");
      if (when === "rest-one") expect(text, key).toContain(`Whenever you finish a Long Rest, you can replace one spell on your list with another ${name} spell for which you have spell slots.`);
      if (when === "level-one") expect(text, key).toContain(`Whenever you gain a ${name} level, you can replace one spell on your list with another ${name} spell`);
    }
    // Every class that prepares spells has a rule here, and no other class.
    expect(Object.keys(PREPARED_WHEN).sort()).toEqual(Object.keys(PREPARED).sort());
    expect(casting("cleric")).toContain("replacing any of the spells there with other Cleric spells for which you have spell slots.");
    expect(casting("druid")).toContain("replacing any of the spells with other Druid spells for which you have spell slots.");
    expect(casting("wizard")).toContain("replacing any of the spells there with spells from your spellbook.");
    expect(casting("warlock")).toContain("you can replace one spell on your list with another Warlock spell of an eligible level.");
  });

  it("say when each class replaces a cantrip", () => {
    for (const key of ["bard", "cleric", "druid"]) {
      expect(casting(key), key).toContain(`Whenever you gain a ${upper(key)} level, you can replace one of your cantrips with another cantrip of your choice from the ${upper(key)} spell list.`);
      expect(CANTRIP_WHEN[key], key).toBe("level-one");
    }
    for (const key of ["sorcerer", "warlock"]) {
      expect(casting(key), key).toContain(`Whenever you gain a ${upper(key)} level, you can replace one of your cantrips from this feature with another ${upper(key)} cantrip of your choice.`);
      expect(CANTRIP_WHEN[key], key).toBe("level-one");
    }
    expect(casting("wizard")).toContain("Whenever you finish a Long Rest, you can replace one of your cantrips from this feature with another Wizard cantrip of your choice.");
    expect(CANTRIP_WHEN.wizard).toBe("rest-one");
    // A Paladin's and a Ranger's cantrips are their Fighting Style's.
    expect(words("classes/paladin/paladin-class-features/level-2-fighting-style")).toContain("Whenever you gain a Paladin level, you can replace one of these cantrips with another Cleric cantrip.");
    expect(words("classes/ranger/ranger-class-features/level-2-fighting-style")).toContain("Whenever you gain a Ranger level, you can replace one of these cantrips with another Druid cantrip.");
    expect([CANTRIP_WHEN.paladin, CANTRIP_WHEN.ranger]).toEqual(["level-one", "level-one"]);
    // Every class with a Cantrips column has a rule here.
    for (const key of Object.keys(CANTRIPS)) expect(CANTRIP_WHEN[key], key).toBeDefined();
  });
});

describe("what is theirs to choose", () => {
  const levelOf = (name: string): number | undefined => spellNamed(name)?.level;

  it("is every spell of the book cast with a spell slot that no feature gives them anyway", () => {
    const chosen = chosenOn(
      [
        { name: "Guidance", per: 0, asLevel: 0 },
        { name: "Bless", per: 0, asLevel: 0 },
        { name: "bless", per: 0, asLevel: 0 },
        { name: "Cure Wounds", per: 0, asLevel: 0 },
        // A magic item's spell, written as cast at will or by the day, is none of the class's.
        { name: "Bane", per: -1, asLevel: 0 },
        { name: "Command", per: 1, asLevel: 0 },
        // Neither is one a feature lets them cast for free, one their species gave, or one the book does not have.
        { name: "Sanctuary", per: 0, asLevel: 0, free: 1 },
        { name: "Light", per: 0, asLevel: 0, born: true },
        { name: "Skyfolk Lullaby", per: 0, asLevel: 0 },
      ],
      levelOf,
      ["Cure Wounds"],
    );
    expect(chosen).toEqual({ cantrips: ["Guidance"], spells: ["Bless"] });
    expect(chosenOn(undefined, levelOf, [])).toEqual({ cantrips: [], spells: [] });
  });
});

describe("changing them", () => {
  const ask = (cls: string, saved: Chosen, next: Chosen, more: Partial<SwapAsk> = {}): SwapAsk => ({ cls, from: 3, to: 3, saved, next, held: [...next.cantrips, ...next.spells], ...more });
  const only = (spells: string[], cantrips: string[] = []): Chosen => ({ cantrips, spells });

  it("counts what may be taken off", () => {
    expect(swapsLeft("rest-any", 4, 0, undefined, undefined)).toBe(0);
    expect(swapsLeft("rest-any", 4, 0, MONDAY, undefined)).toBe(4);
    expect(swapsLeft("rest-any", 4, 0, MONDAY, TUESDAY)).toBe(0);
    expect(swapsLeft("rest-any", 4, 0, TUESDAY, MONDAY)).toBe(4);
    expect(swapsLeft("rest-one", 4, 0, TUESDAY, MONDAY)).toBe(1);
    // A new level is no Long Rest, and a Long Rest no new level.
    expect(swapsLeft("rest-one", 4, 1, undefined, undefined)).toBe(0);
    expect(swapsLeft("level-one", 4, 0, TUESDAY, MONDAY)).toBe(0);
    expect(swapsLeft("level-one", 4, 1, undefined, undefined)).toBe(1);
    expect(swapsLeft("level-one", 4, -1, undefined, undefined)).toBe(0);
    expect(swapsLeft(undefined, 4, 0, undefined, undefined)).toBe(4);
  });

  it("is free for a place still open, and for a class that prepares nothing", () => {
    expect(spellSwapProblem(ask("cleric", only([]), only(["Bless", "Bane"])))).toBe("");
    expect(spellSwapProblem(ask("cleric", only(["Bless"]), only(["Bless", "Bane"])))).toBe("");
    expect(spellSwapProblem(ask("fighter", only(["Bless"]), only(["Bane"])))).toBe("");
    expect(spellSwapProblem(ask("class:nobody", only(["Bless"]), only(["Bane"])))).toBe("");
  });

  it("needs a Long Rest for a Cleric, a Druid and a Wizard, and then changes any number", () => {
    for (const cls of ["class:cleric", "Druid", "wizard"]) {
      const swap = ask(cls, only(["Bless", "Bane"]), only(["Command", "Sanctuary"]));
      expect(spellSwapProblem(swap), cls).toMatch(/changes the spells they have prepared when they finish a Long Rest\. Bless and Bane stay prepared until then\.$/);
      expect(spellSwapProblem({ ...swap, rested: MONDAY, spellsAt: TUESDAY }), cls).toMatch(/, and they have finished none since the list was last changed\. /);
      expect(spellSwapProblem({ ...swap, rested: TUESDAY, spellsAt: MONDAY }), cls).toBe("");
    }
    expect(spellSwapProblem(ask("cleric", only(["Bless"]), only(["Bane"])))).toBe("A Cleric changes the spells they have prepared when they finish a Long Rest. Bless stays prepared until then.");
    // A new level is no rest.
    expect(spellSwapProblem(ask("cleric", only(["Bless"]), only(["Bane", "Command"]), { to: 4 }))).not.toBe("");
    // Taking one off and leaving the place open is a change too.
    expect(spellSwapProblem(ask("druid", only(["Bless", "Bane"]), only(["Bane"])))).not.toBe("");
  });

  it("is one after a Long Rest for a Paladin and a Ranger", () => {
    for (const cls of ["paladin", "ranger"]) {
      const who = `A ${upper(cls)}`;
      expect(spellSwapProblem(ask(cls, only(["Bless", "Heroism"]), only(["Command", "Heroism"]))), cls).toBe(`${who} replaces one prepared spell when they finish a Long Rest. Bless stays prepared until then.`);
      expect(spellSwapProblem(ask(cls, only(["Bless", "Heroism"]), only(["Command", "Heroism"]), { rested: MONDAY })), cls).toBe("");
      expect(spellSwapProblem(ask(cls, only(["Bless", "Heroism"]), only(["Command", "Aid"]), { rested: MONDAY })), cls).toBe(
        `A Long Rest lets a ${upper(cls)} replace one prepared spell, and not more: Bless and Heroism were taken off.`,
      );
    }
  });

  it("is one with each new level for a Bard, a Sorcerer and a Warlock", () => {
    for (const cls of ["bard", "sorcerer", "warlock"]) {
      const who = `A ${upper(cls)}`;
      const one = ask(cls, only(["Sleep", "Heroism"]), only(["Command", "Heroism"]));
      expect(spellSwapProblem({ ...one, rested: TUESDAY, spellsAt: MONDAY }), cls).toBe(`${who} replaces one prepared spell when they gain a level, and not between levels. Sleep stays prepared until then.`);
      expect(spellSwapProblem({ ...one, to: 4 }), cls).toBe("");
      expect(spellSwapProblem(ask(cls, only(["Sleep", "Heroism"]), only(["Command", "Aid", "Bane"]), { to: 4 })), cls).toBe(
        `A new level lets a ${cls} replace one prepared spell, and not more: Sleep and Heroism were taken off.`.replace(` ${cls} `, ` ${upper(cls)} `),
      );
    }
  });

  it("holds cantrips to a new level, and a Wizard's to a Long Rest, one at a time", () => {
    const swap = (cls: string, more: Partial<SwapAsk> = {}): string => spellSwapProblem(ask(cls, only([], ["Light", "Guidance"]), only([], ["Light", "Mending"]), more));
    for (const cls of ["bard", "cleric", "druid", "sorcerer", "warlock", "paladin", "ranger"]) {
      expect(swap(cls, { rested: TUESDAY, cantripsAt: MONDAY }), cls).toMatch(/replaces one cantrip when they gain a level, and not between levels\. Guidance stays theirs until then\.$/);
      expect(swap(cls, { to: 4 }), cls).toBe("");
    }
    expect(spellSwapProblem(ask("cleric", only([], ["Light", "Guidance"]), only([], ["Mending", "Thaumaturgy"]), { to: 4 }))).toBe(
      "A new level lets a Cleric replace one cantrip, and not more: Light and Guidance were taken off.",
    );
    expect(swap("wizard", { to: 4 })).toBe("A Wizard replaces one cantrip when they finish a Long Rest. Guidance stays theirs until then.");
    expect(swap("wizard", { rested: MONDAY, cantripsAt: TUESDAY })).toMatch(/, and they have finished none since the last one was replaced\. /);
    expect(swap("wizard", { rested: TUESDAY, cantripsAt: MONDAY })).toBe("");
    expect(spellSwapProblem(ask("wizard", only([], ["Light", "Guidance"]), only([], ["Mending", "Thaumaturgy"]), { rested: MONDAY }))).toBe(
      "A Long Rest lets a Wizard replace one cantrip, and not more: Light and Guidance were taken off.",
    );
    // Each list has its own time: a prepared spell changed after the rest leaves the cantrip its turn.
    expect(swap("wizard", { rested: TUESDAY, spellsAt: "2026-01-07T08:00:00.000Z", cantripsAt: MONDAY })).toBe("");
  });

  it("does not take a spell for gone that a new level has them always prepare", () => {
    // Bless left the chosen and is still on the sheet: nothing was taken off.
    const grown = ask("cleric", only(["Bless", "Bane"]), only(["Bane", "Command", "Sanctuary"]), { to: 4, held: ["Bless", "Bane", "Command", "Sanctuary"] });
    expect(spellSwapProblem(grown)).toBe("");
    expect(spellSwapProblem({ ...grown, held: ["Bane", "Command", "Sanctuary"] })).not.toBe("");
  });

  it("counts the prepared spells when the list grows past what the level gives", () => {
    const five = only(["Bless", "Bane", "Command", "Sanctuary", "Aid"]);
    expect(spellSwapProblem(ask("cleric", only(["Bless", "Bane", "Command", "Sanctuary"]), five, { most: 4 }))).toBe(
      "A Cleric of level 3 has room for 4 prepared spells, and 5 are on the sheet. A spell that something else gives them, such as a magic item, is put on the sheet as cast at will or so many times a day.",
    );
    expect(spellSwapProblem(ask("cleric", only(["Bless", "Bane", "Command", "Sanctuary"]), five, { most: 5 }))).toBe("");
    // A sheet that keeps no choices of the steps is not counted, and one already past the number is not refused for staying so.
    expect(spellSwapProblem(ask("cleric", only(["Bless", "Bane", "Command", "Sanctuary"]), five))).toBe("");
    expect(spellSwapProblem(ask("cleric", five, five, { most: 4 }))).toBe("");
    // Cantrips are not counted.
    expect(spellSwapProblem(ask("cleric", only([], ["Light"]), only([], ["Light", "Guidance", "Mending", "Thaumaturgy", "Sacred Flame"]), { most: 4 }))).toBe("");
  });

  it("keeps when a list was last settled", () => {
    // The first choice settles it, and so does taking one off; adding to an open place does not.
    expect(settledAt(undefined, ["Bless"], ["Bless"], undefined, TUESDAY)).toBe(TUESDAY);
    expect(settledAt([], [], [], undefined, TUESDAY)).toBeUndefined();
    expect(settledAt(["Bless"], ["Bless", "Bane"], ["Bless", "Bane"], MONDAY, TUESDAY)).toBe(MONDAY);
    expect(settledAt(["Bless"], ["Bane"], ["Bane"], MONDAY, TUESDAY)).toBe(TUESDAY);
    expect(settledAt(["Bless"], ["Bane"], ["Bane", "bless"], MONDAY, TUESDAY)).toBe(MONDAY);
    expect(readCharacter({ cls: "class:cleric", level: 1, spellsAt: MONDAY, cantripsAt: "long ago" }).character).toMatchObject({ spellsAt: MONDAY });
    expect(readCharacter({ cls: "class:cleric", level: 1, spellsAt: MONDAY, cantripsAt: "long ago" }).character).not.toHaveProperty("cantripsAt");
  });

  it("tells a screen what can be taken off", () => {
    const saved = only(["Bless", "Bane"], ["Light", "Guidance"]);
    const mine = [...saved.cantrips, ...saved.spells];
    const cleric = spellHold("class:cleric", saved, undefined, MONDAY, MONDAY)!;
    expect(cleric.says).toBe("The spells they have prepared stay as saved until they finish a Long Rest. Their cantrips stay as saved until they gain a level, which lets one be replaced.");
    expect(cleric.saysRising).toBe("The spells they have prepared stay as saved until they finish a Long Rest. With the new level, one cantrip can be replaced.");
    expect([canTakeOffSpell(cleric, "now", mine, "Bless"), canTakeOffSpell(cleric, "now", mine, "Light"), canTakeOffSpell(cleric, "rising", mine, "Light")]).toEqual([false, false, true]);
    // One cantrip gone with the new level: the other stays. One not saved yet can always go.
    expect(canTakeOffSpell(cleric, "rising", ["Guidance", "Mending", "Bless", "Bane"], "Guidance")).toBe(false);
    expect(canTakeOffSpell(cleric, "rising", ["Guidance", "Mending", "Bless", "Bane"], "Mending")).toBe(true);
    expect(canTakeOffSpell(cleric, "now", [...mine, "Command"], "command")).toBe(true);

    const rested = spellHold("cleric", saved, TUESDAY, MONDAY, MONDAY)!;
    expect(rested.says).toMatch(/^They have finished a Long Rest: the spells they have prepared can be changed\. /);
    expect([canTakeOffSpell(rested, "now", mine, "Bless"), canTakeOffSpell(rested, "now", ["Light", "Guidance"], "Light")]).toEqual([true, false]);

    const paladin = spellHold("paladin", only(["Bless", "Heroism"]), TUESDAY, MONDAY, undefined)!;
    expect(paladin.says).toBe("They have finished a Long Rest: one prepared spell can be replaced.");
    expect([canTakeOffSpell(paladin, "now", ["Bless", "Heroism"], "Bless"), canTakeOffSpell(paladin, "now", ["Heroism"], "Heroism")]).toEqual([true, false]);

    const bard = spellHold("bard", only(["Sleep"], ["Light"]), TUESDAY, MONDAY, MONDAY)!;
    expect(bard.says).toBe("The spells they have prepared stay as saved until they gain a level, which lets one be replaced. Their cantrips stay as saved until they gain a level, which lets one be replaced.");
    expect(bard.saysRising).toBe("With the new level, one prepared spell can be replaced. With the new level, one cantrip can be replaced.");

    // Nothing chosen, or a class that chooses none: nothing is held.
    expect(spellHold("cleric", only([]), undefined, undefined, undefined)).toBeUndefined();
    expect(spellHold("fighter", saved, undefined, undefined, undefined)).toBeUndefined();
    expect(canTakeOffSpell(undefined, "now", mine, "Bless")).toBe(true);
  });
});

describe("a sheet that is saved", () => {
  let t: TestApp;
  const sam = (): number => personId(t.world, "Sam Calloway");
  const SCORES = { str: 10, dex: 12, con: 14, int: 14, wis: 16, cha: 14 };
  const vitals = { hpMax: 30, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true };
  type More = { choices?: Record<string, unknown> | null; background?: string; casting?: Record<string, unknown>; spells?: Record<string, unknown>[] };
  const sheet = (cls: string, level: number, names: string[], more: More = {}) => ({
    scores: SCORES,
    proficiency: 2 + Math.floor((level - 1) / 4),
    vitals,
    casting: { ...slotsFor(cls, level)!, spells: [...names.map((name) => ({ name })), ...(more.spells ?? [])], ...more.casting },
    character: { cls: `class:${cls}`, level, background: more.background ?? null, species: null, choices: more.choices === null ? null : { method: "own", scores: SCORES, ...more.choices } },
  });
  const save = (cls: string, level: number, names: string[], more: More & { remade?: boolean } = {}) => setSheet(t.world, sam(), { ...sheet(cls, level, names, more), ...(more.remade ? { remade: true } : {}) });
  const kept = () => keptSheet(t.world, sam());
  const mine = (): string[] => kept().casting!.spells.map((s) => s.name);
  const later = (): void => {
    vi.setSystemTime(Date.now() + 60_000);
  };
  const sleep = (storyId: number): void => {
    later();
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    later();
  };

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

  const CANTRIPS3 = ["Guidance", "Sacred Flame", "Light"];
  const FOUR = ["Bless", "Cure Wounds", "Guiding Bolt", "Healing Word"];

  it("lets a Cleric change the whole list after each Long Rest, and not before", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    save("cleric", 1, [...CANTRIPS3, ...FOUR]);
    expect(kept().character).toMatchObject({ spellsAt: MONDAY, cantripsAt: MONDAY });
    expect(() => save("cleric", 1, [...CANTRIPS3, "Bane", "Cure Wounds", "Guiding Bolt", "Healing Word"])).toThrow(
      "A Cleric changes the spells they have prepared when they finish a Long Rest, and they have finished none since the list was last changed. Bless stays prepared until then.",
    );
    expect(mine()).toEqual([...CANTRIPS3, ...FOUR]);
    // A save that changes nothing of them is never refused.
    save("cleric", 1, [...CANTRIPS3, ...FOUR], { casting: { dc: 14 } });
    expect(worldView(t.world).holds?.[sam()]).toMatchObject({ cantrips: CANTRIPS3, spells: FOUR, now: { cantrips: 0, spells: 0 }, rising: { cantrips: 1, spells: 0 } });

    sleep(storyId);
    expect(worldView(t.world).holds?.[sam()]).toMatchObject({ now: { cantrips: 0, spells: 4 } });
    const other = ["Bane", "Command", "Sanctuary", "Shield of Faith"];
    save("cleric", 1, [...CANTRIPS3, ...other]);
    expect(mine()).toEqual([...CANTRIPS3, ...other]);
    // That rest is used.
    expect(() => save("cleric", 1, [...CANTRIPS3, ...FOUR])).toThrow(/none since the list was last changed/);
    hoursLater(t, storyId);
    sleep(storyId);
    save("cleric", 1, [...CANTRIPS3, ...FOUR]);
    // The cantrips stayed through all of it: a Long Rest does not change a Cleric's.
    expect(() => save("cleric", 1, ["Guidance", "Sacred Flame", "Thaumaturgy", ...FOUR])).toThrow("A Cleric replaces one cantrip when they gain a level, and not between levels. Light stays theirs until then.");
  });

  it("does not count a rest that was taken back", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    save("cleric", 1, [...CANTRIPS3, ...FOUR]);
    sleep(storyId);
    t.play.undo(t.world, storyId);
    expect(() => save("cleric", 1, [...CANTRIPS3, "Bane", "Cure Wounds", "Guiding Bolt", "Healing Word"])).toThrow(/Long Rest/);
  });

  it("lets a Paladin replace one prepared spell after a Long Rest", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    const had = ["Bless", "Cure Wounds", "Heroism", "Shield of Faith"];
    save("paladin", 3, had);
    expect(() => save("paladin", 3, ["Command", "Cure Wounds", "Heroism", "Shield of Faith"])).toThrow(/replaces one prepared spell when they finish a Long Rest/);
    sleep(storyId);
    expect(() => save("paladin", 3, ["Command", "Divine Favor", "Heroism", "Shield of Faith"])).toThrow("A Long Rest lets a Paladin replace one prepared spell, and not more: Bless and Cure Wounds were taken off.");
    save("paladin", 3, ["Command", "Cure Wounds", "Heroism", "Shield of Faith"]);
    expect(() => save("paladin", 3, ["Command", "Divine Favor", "Heroism", "Shield of Faith"])).toThrow(/none since the list was last changed/);
  });

  it("lets a Bard replace one spell and one cantrip with a new level, and fill the new places", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    const cantrips = ["Vicious Mockery", "Light"];
    const had = ["Healing Word", "Charm Person", "Faerie Fire", "Sleep"];
    save("bard", 1, [...cantrips, ...had]);
    sleep(storyId);
    // A Long Rest changes nothing of a Bard's.
    expect(() => save("bard", 1, [...cantrips, "Heroism", "Charm Person", "Faerie Fire", "Sleep"])).toThrow("A Bard replaces one prepared spell when they gain a level, and not between levels. Healing Word stays prepared until then.");
    // Level 2: five prepared spells. Two replaced is one too many; one replaced and the new place filled is the book's.
    expect(() => save("bard", 2, [...cantrips, "Heroism", "Thunderwave", "Faerie Fire", "Sleep", "Dissonant Whispers"])).toThrow(
      "A new level lets a Bard replace one prepared spell, and not more: Healing Word and Charm Person were taken off.",
    );
    save("bard", 2, ["Vicious Mockery", "Mage Hand", "Heroism", "Charm Person", "Faerie Fire", "Sleep", "Dissonant Whispers"]);
    expect(kept().character?.level).toBe(2);
    // The level is saved: the next change waits for the next one.
    expect(() => save("bard", 2, ["Vicious Mockery", "Mage Hand", "Heroism", "Thunderwave", "Faerie Fire", "Sleep", "Dissonant Whispers"])).toThrow(/and not between levels/);
  });

  it("lets a Wizard replace one cantrip after a Long Rest", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    const spellbook = ["Magic Missile", "Mage Armor", "Shield", "Sleep", "Detect Magic", "Identify"];
    const prepared = ["Magic Missile", "Mage Armor", "Shield", "Sleep"];
    const wizard = (cantrips: string[], spells = prepared) => save("wizard", 1, [...cantrips, ...spells], { casting: { spellbook } });
    wizard(["Fire Bolt", "Light", "Mage Hand"]);
    expect(() => wizard(["Fire Bolt", "Light", "Ray of Frost"])).toThrow(/A Wizard replaces one cantrip when they finish a Long Rest, and they have finished none since the last one was replaced\. Mage Hand stays theirs until then\./);
    sleep(storyId);
    expect(() => wizard(["Fire Bolt", "Prestidigitation", "Ray of Frost"])).toThrow("A Long Rest lets a Wizard replace one cantrip, and not more: Light and Mage Hand were taken off.");
    // The same rest changes the prepared spells, from the book, and one cantrip.
    wizard(["Fire Bolt", "Light", "Ray of Frost"], ["Magic Missile", "Detect Magic", "Identify", "Sleep"]);
    expect(() => wizard(["Fire Bolt", "Light", "Mage Hand"], ["Magic Missile", "Detect Magic", "Identify", "Sleep"])).toThrow(/none since the last one was replaced/);
  });

  it("takes a spell a new level has them always prepare for kept, not for taken off", async () => {
    await startStory(t, ["Sarah"]);
    const five = ["Bless", "Cure Wounds", "Guiding Bolt", "Healing Word", "Bane"];
    save("cleric", 2, [...CANTRIPS3, ...five]);
    expect(chosenOf(kept()).spells).toEqual(five);
    // Level 3, a Life Domain Cleric: Bless and Cure Wounds are the domain's from now on, and two more are chosen in their place.
    const grown = [...five, "Command", "Sanctuary", "Shield of Faith"];
    save("cleric", 3, [...CANTRIPS3, ...grown], { choices: { subclass: true } });
    expect(chosenOf(kept()).spells).toEqual(["Guiding Bolt", "Healing Word", "Bane", "Command", "Sanctuary", "Shield of Faith"]);
    expect(worldView(t.world).holds?.[sam()]?.spells).not.toContain("Bless");
    // Nothing was taken off, so the time the list was settled stands.
    expect(kept().character?.spellsAt).toBe(MONDAY);
  });

  it("counts the prepared spells of a sheet that keeps the steps' choices, with room for nothing that a feat gives", async () => {
    await startStory(t, ["Sarah"]);
    save("cleric", 1, [...CANTRIPS3, ...FOUR]);
    expect(() => save("cleric", 1, [...CANTRIPS3, ...FOUR, "Bane"])).toThrow(/^A Cleric of level 1 has room for 4 prepared spells, and 5 are on the sheet\. /);
    // A magic item's spell is written as cast at will or by the day, and counted against nothing.
    save("cleric", 1, [...CANTRIPS3, ...FOUR], { spells: [{ name: "Bane", per: 1 }] });
    expect(chosenOf(kept()).spells).toEqual(FOUR);
    // An Acolyte's Magic Initiate is chosen as a feat and takes no room (R88); a sheet that keeps no choices is not counted at all.
    expect(mostPrepared(readCharacter(sheet("cleric", 1, [], { background: "background:acolyte" }).character).character!)).toBe(4);
    expect(mostPrepared(readCharacter(sheet("cleric", 1, [], { choices: null }).character).character!)).toBeUndefined();
    expect(mostPrepared(readCharacter(sheet("warlock", 3, [], { choices: { picks: { invocations: ["pact-of-the-tome", "lessons-of-the-first-ones"] } } }).character).character!)).toBe(PREPARED.warlock![2]! + 2);
    save("cleric", 1, [...CANTRIPS3, ...FOUR], { choices: null });
    save("cleric", 1, [...CANTRIPS3, ...FOUR, "Bane", "Command"], { choices: null });
    expect(mine()).toHaveLength(9);
    // One that held more than its number before it was counted keeps it, and grows by what a level adds and no more.
    save("cleric", 1, [...CANTRIPS3, ...FOUR, "Bane", "Command"]);
    expect(() => save("cleric", 2, [...CANTRIPS3, ...FOUR, "Bane", "Command", "Sanctuary", "Shield of Faith"])).toThrow(/has room for 5 prepared spells, and 8 are on the sheet/);
    save("cleric", 2, [...CANTRIPS3, ...FOUR, "Bane", "Command", "Sanctuary"]);
  });

  it("keeps the steps' choices in step with the sheet, for the questions of the next level", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    const choices = { cantrips: CANTRIPS3, spells: FOUR };
    save("cleric", 1, [...CANTRIPS3, ...FOUR], { choices });
    sleep(storyId);
    save("cleric", 1, [...CANTRIPS3, "Bane", "Cure Wounds", "Guiding Bolt", "Healing Word"], { choices, spells: [{ name: "Command", per: -1 }] });
    // Bless left the sheet and the choices; Bane took its place in both. What is cast at will is no choice of the class.
    expect(kept().character?.choices).toMatchObject({ cantrips: CANTRIPS3, spells: ["Cure Wounds", "Guiding Bolt", "Healing Word", "Bane"] });
  });

  it("leaves Memorize Spell to a Wizard, and the time of the list as it was", async () => {
    const storyId = await startStory(t, ["Sarah"]);
    const spellbook = ["Magic Missile", "Mage Armor", "Shield", "Misty Step", "Detect Magic", "Identify", "Sleep", "Fireball"];
    save("wizard", 5, ["Fire Bolt", "Magic Missile", "Mage Armor", "Shield", "Misty Step"], { casting: { spellbook } });
    later();
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, { writing: false });
    later();
    useFeature(t.world, storyId, { personId: sam(), action: "memorize-spell", choice: "Shield", other: "Sleep" }, { writing: false });
    expect(mine()).toContain("Sleep");
    expect(mine()).not.toContain("Shield");
    expect(kept().character?.spellsAt).toBe(MONDAY);
    // By hand it still takes a Long Rest.
    expect(() => save("wizard", 5, ["Fire Bolt", "Magic Missile", "Mage Armor", "Shield", "Misty Step"], { casting: { spellbook } })).toThrow(/Long Rest/);
  });

  it("is free again for someone made anew, for another class, and in a world not played the Full way", () => {
    save("cleric", 1, [...CANTRIPS3, ...FOUR]);
    save("cleric", 1, ["Guidance", "Sacred Flame", "Thaumaturgy", "Bane", "Command", "Sanctuary", "Shield of Faith"], { remade: true });
    expect(mine()).toContain("Thaumaturgy");
    save("druid", 1, ["Druidcraft", "Guidance", "Entangle", "Cure Wounds", "Faerie Fire", "Healing Word"]);
    expect(kept().character?.cls).toBe("class:druid");
    setSetting(t.world, { mode: "light" });
    save("druid", 1, ["Druidcraft", "Shillelagh", "Entangle", "Thunderwave", "Faerie Fire", "Goodberry"]);
    expect(mine()).toContain("Goodberry");
    expect(worldView(t.world)).not.toHaveProperty("holds");
  });
});
