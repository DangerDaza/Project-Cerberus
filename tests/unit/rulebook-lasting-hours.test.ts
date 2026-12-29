// A spell that lasts ten minutes or longer is kept past the fight and outside one, and Mage Armor and Barkskin set
// Armor Class by themselves (docs/rulebook.md R100). Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { GIVEN_IDS, givenWords, lastingAmount, lastingBase, lastingLeast, lastingOf, minutesWords, type Given, type LastingLine, type SceneMark } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
/** A section's words as the book prints them, with a plain apostrophe and minus sign and no marks for italics. */
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
/** The same for a spell, and its Duration. */
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const duration = (id: string): string => ((book.entry(id) ?? fail(`no entry ${id}`)).entry as { duration: string }).duration;

describe("what the book says", () => {
  it("Mage Armor sets a base Armor Class for eight hours, for someone in no armor", () => {
    const text = spell("spell:mage-armor");
    expect(text).toContain("You touch a willing creature who isn't wearing armor.");
    expect(text).toContain("Until the spell ends, the target's base AC becomes 13 plus its Dexterity modifier.");
    expect(text).toContain("The spell ends early if the target dons armor.");
    expect(duration("spell:mage-armor")).toBe("8 hours");
    expect(SPELL_LEAVES["Mage Armor"]).toEqual({ on: "target", leaves: [{ what: "ac-base", until: "fight", minutes: 480, amount: 13 }], most: 1 });
  });

  it("Barkskin gives an Armor Class of 17 to whoever has less, for an hour, with no Concentration", () => {
    expect(spell("spell:barkskin")).toContain("Until the spell ends, the target's skin assumes a bark-like appearance, and the target has an Armor Class of 17 if its AC is lower than that.");
    expect(duration("spell:barkskin")).toBe("1 hour");
    expect(SPELL_LEAVES.Barkskin).toEqual({ on: "target", leaves: [{ what: "ac-least", until: "fight", minutes: 60, amount: 17 }], most: 1 });
  });

  it("Longstrider lasts an hour and Shield of Faith ten minutes of Concentration", () => {
    expect(spell("spell:longstrider")).toContain("The target's Speed increases by 10 feet until the spell ends.");
    expect(duration("spell:longstrider")).toBe("1 hour");
    expect(SPELL_LEAVES.Longstrider!.leaves).toEqual([{ what: "speed", until: "fight", minutes: 60, amount: 10 }]);
    expect(spell("spell:shield-of-faith")).toContain("granting it a +2 bonus to AC for the duration.");
    expect(duration("spell:shield-of-faith")).toBe("Concentration, up to 10 minutes");
    expect(SPELL_LEAVES["Shield of Faith"]!.leaves).toEqual([{ what: "ac", until: "fight", minutes: 10, amount: 2 }]);
  });

  it("only one way of working out a base Armor Class counts, and a Shield is no armor to wear", () => {
    expect(words("rules-glossary/rules-definitions/armor-class")).toContain("If a rule gives you another base AC calculation, you choose which calculation to use; you can't use more than one.");
  });

  it("a Short Rest is an hour and a Long Rest eight at the least", () => {
    expect(words("rules-glossary/rules-definitions/short-rest")).toContain("A Short Rest is a 1-hour period of downtime");
    expect(words("rules-glossary/rules-definitions/long-rest")).toContain("A Long Rest is a period of extended downtime—at least 8 hours—available to any creature.");
  });

  it("Extended Spell doubles a Duration, up to a day", () => {
    expect(words("classes/sorcerer/metamagic-options/extended-spell")).toContain("you can spend 1 Sorcery Point to double its duration to a maximum duration of 24 hours.");
  });
});

describe("what a line keeps by the minute", () => {
  const ann = 1;
  const bo = 2;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const given = (name: string, more: Partial<Given> = {}): Given => ({ ...givenFrom(SPELL_LEAVES[name]!.leaves, to, ann, name, undefined, { held: name === "Shield of Faith" })[0]!, since: "then", ...more });
  const gives = (...g: Given[]): LastingLine => ({ gives: g });
  const start: LastingLine = { fight: { type: "start", turn: ann } } as LastingLine;
  const end: LastingLine = { fight: { type: "end" } } as LastingLine;
  const rest = (kind: "short" | "long"): LastingLine => ({ rest: { kind } });
  const on = (lines: (LastingLine | SceneMark | null)[], hours?: (since: string, at?: string) => number | null): string[] => lastingOf(lines, hours).map((g) => g.source);

  it("both are things a line can keep, with words for the screen", () => {
    expect(GIVEN_IDS).toContain("ac-base");
    expect(GIVEN_IDS).toContain("ac-least");
    expect(given("Mage Armor")).toMatchObject({ what: "ac-base", amount: 13, minutes: 480, until: "fight", cast: true });
    expect(given("Mage Armor")).not.toHaveProperty("spell");
    // Shield of Faith is held with Concentration.
    expect(given("Shield of Faith")).toMatchObject({ what: "ac", amount: 2, minutes: 10, spell: "Shield of Faith" });
    expect(givenWords(given("Mage Armor"))).toBe("Bo, wearing no armor, has a base Armor Class of 13 plus their Dexterity modifier for 8 hours.");
    expect(givenWords(given("Barkskin"))).toBe("Bo has an Armor Class of at least 17 for an hour.");
    expect(givenWords(given("Longstrider"))).toBe("Bo has 10 feet more Speed for an hour.");
    expect(givenWords(given("Shield of Faith"))).toBe("Bo has 2 more Armor Class for 10 minutes, while Shield of Faith is held.");
    expect(givenShort(given("Mage Armor"))).toBe("base Armor Class 13 + Dexterity");
    // With the modifier of whoever has it, the whole number is said, and how it came about.
    expect(givenShort(given("Mage Armor", { dex: 3 }))).toBe("base Armor Class 16 (13 + 3 for Dexterity)");
    expect(givenShort(given("Mage Armor", { dex: -1 }))).toBe("base Armor Class 12 (13 - 1 for Dexterity)");
    expect(givenWords(given("Mage Armor", { dex: 3 }))).toBe("Bo, wearing no armor, has a base Armor Class of 16 (13 + 3 for Dexterity) for 8 hours.");
    expect(givenShort(given("Barkskin"))).toBe("Armor Class at least 17");
    expect([10, 60, 90, 480, 960].map(minutesWords)).toEqual(["for 10 minutes", "for an hour", "for 1.5 hours", "for 8 hours", "for 16 hours"]);
    expect(spellKeeps("Mage Armor", "Ann", false)).toBe("The target, wearing no armor, has a base Armor Class of 13 plus their Dexterity modifier for 8 hours.");
  });

  it("is kept outside a fight, where nothing else is", () => {
    const bless: Given = { what: "blessed", personId: bo, who: "Bo", by: ann, source: "Bless", until: "minute" };
    expect(on([gives(given("Mage Armor"), bless)])).toEqual(["Mage Armor"]);
    // In a fight both are.
    expect(on([start, gives(given("Mage Armor"), bless)])).toEqual(["Mage Armor", "Bless"]);
  });

  it("goes on when a fight begins and when it ends", () => {
    const bless: Given = { what: "blessed", personId: bo, who: "Bo", by: ann, source: "Bless", until: "minute" };
    expect(on([gives(given("Mage Armor")), start])).toEqual(["Mage Armor"]);
    expect(on([gives(given("Mage Armor")), start, gives(bless), end])).toEqual(["Mage Armor"]);
    // Given in the fight, it outlasts it; and the next fight too.
    expect(on([start, gives(given("Barkskin")), end, start])).toEqual(["Barkskin"]);
  });

  it("the highest base and the highest least count, and what adds to Armor Class adds as before", () => {
    const kept = lastingOf([gives(given("Mage Armor"), given("Mage Armor", { by: 3, amount: 11 }), given("Barkskin"), given("Shield of Faith"))]);
    expect(lastingBase(kept, bo)).toBe(13);
    expect(lastingLeast(kept, bo)).toBe(17);
    expect(lastingAmount(kept, bo, "ac")).toBe(2);
    expect(lastingBase(kept, ann)).toBe(0);
    expect(lastingLeast(kept, ann)).toBe(0);
  });

  it("cast again by the same caster, it takes the place of the first", () => {
    const kept = lastingOf([gives(given("Mage Armor", { since: "morning" })), gives(given("Mage Armor", { since: "evening" }))]);
    expect(kept.map((g) => g.since)).toEqual(["evening"]);
  });

  it("a rest takes its time off it: an hour for a Short Rest, eight for a Long one", () => {
    const both = gives(given("Mage Armor"), given("Barkskin"));
    expect(on([both, rest("short")])).toEqual(["Mage Armor"]);
    expect(on([both, ...Array.from({ length: 7 }, () => rest("short"))])).toEqual(["Mage Armor"]);
    expect(on([both, ...Array.from({ length: 8 }, () => rest("short"))])).toEqual([]);
    expect(on([both, rest("long")])).toEqual([]);
    // Doubled by Extended Spell, it outlasts one Long Rest and not a second.
    const long = gives(given("Mage Armor", { minutes: 960 }));
    expect(on([long, rest("long")])).toEqual(["Mage Armor"]);
    expect(on([long, rest("long"), rest("long")])).toEqual([]);
    // A rest before it was cast takes nothing off it.
    expect(on([rest("long"), both])).toEqual(["Mage Armor", "Barkskin"]);
  });

  it("is over by the story's clock, when the clock tells the hour", () => {
    const hours = (n: number | null) => (): number | null => n;
    const both = gives(given("Mage Armor"), given("Barkskin"));
    expect(on([both], hours(0.5))).toEqual(["Mage Armor", "Barkskin"]);
    expect(on([both], hours(1))).toEqual(["Mage Armor", "Barkskin"]);
    expect(on([both], hours(1.5))).toEqual(["Mage Armor"]);
    expect(on([both], hours(8))).toEqual(["Mage Armor"]);
    expect(on([both], hours(8.5))).toEqual([]);
    // A clock that cannot tell ends nothing by itself.
    expect(on([both], hours(null))).toEqual(["Mage Armor", "Barkskin"]);
    // Nor is anything ended by the clock that has no time to count from.
    expect(on([gives(given("Barkskin", { since: "" }))], hours(99))).toEqual(["Barkskin"]);
  });

  it("at a new scene: by that scene's time where it tells the hour, and otherwise only what lasts longer than an hour goes on", () => {
    const both = gives(given("Mage Armor"), given("Barkskin"));
    // No clock at all.
    expect(on([both, "scene"])).toEqual(["Mage Armor"]);
    expect(on([both, { newScene: "later that night" }], () => null)).toEqual(["Mage Armor"]);
    // The new scene begins half an hour on: both go on. Two hours on: Barkskin is over. Nine: both.
    const at = (began: number) => (_since: string, scene?: string): number | null => (scene === undefined ? began : Number(scene));
    expect(on([both, { newScene: "0.5" }], at(0.5))).toEqual(["Mage Armor", "Barkskin"]);
    expect(on([both, { newScene: "2" }], at(2))).toEqual(["Mage Armor"]);
    expect(on([both, { newScene: "9" }], at(9))).toEqual([]);
    // What a scene ended stays ended, though a later clock would have it still running.
    expect(on([both, { newScene: "2" }, { newScene: "0.5" }], at(0.5))).toEqual(["Mage Armor"]);
    expect(on([both, "scene", { newScene: "0.5" }], at(0.5))).toEqual(["Mage Armor"]);
  });

  it("a new scene ends what is held with Concentration, as it ends all Concentration", () => {
    expect(on([gives(given("Shield of Faith"))])).toEqual(["Shield of Faith"]);
    expect(on([gives(given("Shield of Faith")), "scene"])).toEqual([]);
    expect(on([gives(given("Shield of Faith")), { newScene: "0" }], () => 0)).toEqual([]);
  });

  it("a held spell ends when its caster lets go or begins another to hold, outside a fight as in one", () => {
    const another = { cast: { personId: ann, spell: "Bless", concentration: true, results: [] } } as unknown as LastingLine;
    const others = { cast: { personId: 3, spell: "Bless", concentration: true, results: [] } } as unknown as LastingLine;
    expect(on([gives(given("Shield of Faith"), given("Mage Armor")), another])).toEqual(["Mage Armor"]);
    expect(on([gives(given("Shield of Faith")), others])).toEqual(["Shield of Faith"]);
  });

  it("what lasts a fight and says no minutes ends with the fight, as before", () => {
    const old: Given = { what: "ac", personId: bo, who: "Bo", by: ann, source: "A feature", until: "fight", amount: 1 };
    expect(on([start, gives(old)])).toEqual(["A feature"]);
    expect(on([start, gives(old), end])).toEqual([]);
    expect(on([gives(old)])).toEqual([]);
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const ac = (storyId: number, who: number): number => vitalsNow(t.world, storyId, who).ac;
  const speed = (storyId: number, who: number): number => vitalsNow(t.world, storyId, who).speed;
  const kept = (storyId: number, who: number): string[] =>
    lastingNow(t.world, storyId)
      .filter((g) => g.personId === who)
      .map((g) => g.source);
  const cast = (storyId: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: sam(), spell: name, targets, ...more }, quiet);
  const refused = (does: () => unknown): string => {
    try {
      does();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const holding = (storyId: number): string => castingView(t.world, storyId).find((c) => c.personId === sam())!.holding;
  /** A new scene at this time of the story, with everyone in it. */
  const scene = (storyId: number, storyTime: string): void => {
    t.play.endScene(t.world, storyId, { scene: { place: "The yard behind the house", storyTime, weather: "" }, castIds: [sarah(), walter()] });
  };
  const fight = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
  };
  const rest = (storyId: number, kind: "short" | "long"): DiceRoll => takeRest(t.world, storyId, { kind, people: [{ personId: sam() }] }, quiet);

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 10, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const SPELLS = ["Mage Armor", "Barkskin", "Longstrider", "Shield of Faith", "Bless", "Haste", "Fire Bolt"];
  const casting = { ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) };
  /** Sam casts. Sarah has a Dexterity of 14 and an Armor Class of 12 with nothing on. Walter hits with +5. The story begins at 19:40. */
  const ready = async (hers: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: { ...plain, wis: 16 }, proficiency: 3, vitals: vitals(60), attacks: [fists], casting, ...mine } as never);
    setSheet(t.world, sarah(), { scores: { ...plain, dex: 14 }, proficiency: 3, vitals: vitals(40, { ac: 12 }), attacks: [fists], ...hers } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists] } as never);
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    expect(t.world.currentScene(storyId)!.storyTime).toBe("2026-03-03T19:40");
    return storyId;
  };

  describe("Mage Armor", () => {
    it("cast with no fight on, its line keeps it and Armor Class is 13 and the Dexterity modifier", async () => {
      const storyId = await ready();
      expect(ac(storyId, sarah())).toBe(12);
      const made = cast(storyId, "Mage Armor", [sarah()]);
      expect(made.gives).toEqual([{ what: "ac-base", personId: sarah(), who: "Sarah", by: sam(), source: "Mage Armor", until: "fight", amount: 13, dex: 2, minutes: 480, cast: true, since: "2026-03-03T19:40" }]);
      expect(ac(storyId, sarah())).toBe(15);
      expect(ac(storyId, sam())).toBe(10);
    });

    it("an attack rolls against it", async () => {
      const storyId = await ready();
      // 9 on the die and 5: 14, a hit against 12.
      bookDice.d20 = () => 9;
      expect(attackWith(t.world, storyId, { personId: walter(), targetId: sarah(), attack: "Fists" }, quiet).attack).toMatchObject({ ac: 12, hit: true });
      cast(storyId, "Mage Armor", [sarah()]);
      expect(attackWith(t.world, storyId, { personId: walter(), targetId: sarah(), attack: "Fists" }, quiet).attack).toMatchObject({ ac: 15, hit: false });
    });

    it("the screen is given the Dexterity modifier as it is now, whatever the line kept", async () => {
      const storyId = await ready();
      cast(storyId, "Mage Armor", [sarah()]);
      setSheet(t.world, sarah(), { scores: { ...plain, dex: 18 }, proficiency: 3, vitals: vitals(40, { ac: 14 }), attacks: [fists] } as never);
      expect(lastingNow(t.world, storyId)).toMatchObject([{ what: "ac-base", dex: 2 }]);
      expect(state(storyId).rulebook!.lasting).toMatchObject([{ what: "ac-base", amount: 13, dex: 4 }]);
      expect(state(storyId).rulebook!.acNow![sarah()]).toBe(17);
    });

    it("goes on through a fight and after it", async () => {
      const storyId = await ready();
      cast(storyId, "Mage Armor", [sarah()]);
      fight(storyId);
      expect(fightNow(t.world, storyId)).not.toBeNull();
      expect(ac(storyId, sarah())).toBe(15);
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(fightNow(t.world, storyId)).toBeNull();
      expect(ac(storyId, sarah())).toBe(15);
    });

    it("cast in a fight, it outlasts the fight; what lasts a minute does not", async () => {
      const storyId = await ready();
      fight(storyId);
      const next = (): void => {
        fightDo(t.world, storyId, { do: "next" }, quiet);
      };
      for (let i = 0; i < 3 && fightNow(t.world, storyId)!.turn !== sam(); i++) next();
      expect(fightNow(t.world, storyId)!.turn).toBe(sam());
      cast(storyId, "Mage Armor", [sarah()]);
      // Round the table to Sam's next turn.
      for (let i = 0; i < 3; i++) next();
      expect(fightNow(t.world, storyId)!.turn).toBe(sam());
      cast(storyId, "Bless", [sarah()]);
      expect(kept(storyId, sarah())).toEqual(["Mage Armor", "Bless"]);
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(kept(storyId, sarah())).toEqual(["Mage Armor"]);
      expect(ac(storyId, sarah())).toBe(15);
    });

    it("goes on into the next scenes for eight hours by the story's clock, and no longer", async () => {
      const storyId = await ready();
      cast(storyId, "Mage Armor", [sarah()]);
      scene(storyId, "2026-03-03T23:00");
      expect(ac(storyId, sarah())).toBe(15);
      scene(storyId, "2026-03-04T03:40");
      expect(ac(storyId, sarah())).toBe(15);
      scene(storyId, "2026-03-04T03:41");
      expect(ac(storyId, sarah())).toBe(12);
      expect(kept(storyId, sarah())).toEqual([]);
    });

    it("where the story's time is told in words it goes on, until a Long Rest ends it", async () => {
      const storyId = await ready();
      cast(storyId, "Mage Armor", [sarah()]);
      scene(storyId, "later that night");
      expect(ac(storyId, sarah())).toBe(15);
      rest(storyId, "short");
      expect(ac(storyId, sarah())).toBe(15);
      scene(storyId, "the small hours");
      rest(storyId, "long");
      expect(ac(storyId, sarah())).toBe(12);
      // And it stays over in the scenes after.
      scene(storyId, "morning");
      expect(ac(storyId, sarah())).toBe(12);
    });

    it("counts for nothing once the sheet says armor is worn, and is refused for someone who wears it", async () => {
      const storyId = await ready();
      cast(storyId, "Mage Armor", [sarah()]);
      expect(ac(storyId, sarah())).toBe(15);
      setSheet(t.world, sarah(), { scores: { ...plain, dex: 14 }, proficiency: 3, vitals: vitals(40, { ac: 13 }), attacks: [fists], worn: { armor: "Leather Armor", shield: false } } as never);
      expect(ac(storyId, sarah())).toBe(13);
      expect(refused(() => cast(storyId, "Mage Armor", [sarah()]))).toBe("Sarah wears Leather Armor, and Mage Armor is for someone who wears no armor.");
    });

    it("a Shield the sheet says is carried still adds its 2", async () => {
      // No armor, a Shield: 10 + 2 + 2 on the sheet.
      const storyId = await ready({ vitals: vitals(40, { ac: 14 }), worn: { armor: "", shield: true } });
      expect(ac(storyId, sarah())).toBe(14);
      cast(storyId, "Mage Armor", [sarah()]);
      expect(ac(storyId, sarah())).toBe(17);
    });

    it("leaves a higher Armor Class of their own alone: only one way of working out the base counts", async () => {
      // An Unarmored Defense of 16 on the sheet.
      const storyId = await ready({ vitals: vitals(40, { ac: 16 }) });
      cast(storyId, "Mage Armor", [sarah()]);
      expect(ac(storyId, sarah())).toBe(16);
    });

    it("Shield of Faith adds to it", async () => {
      const storyId = await ready();
      cast(storyId, "Mage Armor", [sarah()]);
      cast(storyId, "Shield of Faith", [sarah()]);
      expect(ac(storyId, sarah())).toBe(17);
    });

    it("doubled by Extended Spell, it outlasts a Long Rest", async () => {
      const scores = { ...plain, cha: 16 };
      const sorcerer = {
        scores,
        casting: { ...casting, ability: "cha", level: 5, slots: [4, 3, 2] },
        vitals: vitals(60, { hitDice: { count: 5, die: 6 } }),
        character: { cls: "class:sorcerer", level: 5, background: null, species: null, choices: { method: "own", scores, picks: { metamagic: ["extended-spell", "subtle-spell"] } } },
        remade: true,
      };
      const storyId = await ready({}, sorcerer);
      const made = cast(storyId, "Mage Armor", [sarah()], { meta: ["extended-spell"] });
      expect(made.gives![0]).toMatchObject({ what: "ac-base", minutes: 960 });
      scene(storyId, "later that night");
      rest(storyId, "long");
      expect(ac(storyId, sarah())).toBe(15);
      rest(storyId, "long");
      expect(ac(storyId, sarah())).toBe(12);
    });

    it("is found again past a long scene of other lines, with nothing else read from it", async () => {
      const storyId = await ready();
      cast(storyId, "Mage Armor", [sarah()]);
      for (let i = 0; i < 4; i++) attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, quiet);
      cast(storyId, "Bless", [sam()]);
      scene(storyId, "2026-03-03T20:00");
      attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, quiet);
      scene(storyId, "2026-03-03T21:00");
      expect(kept(storyId, sarah())).toEqual(["Mage Armor"]);
      expect(kept(storyId, sam())).toEqual([]);
    });
  });

  describe("Barkskin", () => {
    it("makes an Armor Class of 17 of a lower one, and leaves a higher one alone", async () => {
      const storyId = await ready();
      const made = cast(storyId, "Barkskin", [sarah()]);
      expect(made.gives).toEqual([{ what: "ac-least", personId: sarah(), who: "Sarah", by: sam(), source: "Barkskin", until: "fight", amount: 17, minutes: 60, cast: true, since: "2026-03-03T19:40" }]);
      expect(ac(storyId, sarah())).toBe(17);
      // Not held: Sam concentrates on nothing.
      expect(holding(storyId)).toBe("");
      // With Shield of Faith she has 14, which is lower still: 17.
      cast(storyId, "Shield of Faith", [sarah()]);
      expect(ac(storyId, sarah())).toBe(17);
    });

    it("is nothing to someone whose Armor Class is higher", async () => {
      const storyId = await ready({ vitals: vitals(40, { ac: 18 }) });
      cast(storyId, "Barkskin", [sarah()]);
      expect(ac(storyId, sarah())).toBe(18);
    });

    it("an attack rolls against the 17", async () => {
      const storyId = await ready();
      cast(storyId, "Barkskin", [sarah()]);
      // 11 on the die and 5: 16.
      bookDice.d20 = () => 11;
      expect(attackWith(t.world, storyId, { personId: walter(), targetId: sarah(), attack: "Fists" }, quiet).attack).toMatchObject({ ac: 17, hit: false });
    });

    it("lasts its hour by the clock: into a scene half an hour on, and not into one later than the hour", async () => {
      const storyId = await ready();
      cast(storyId, "Barkskin", [sarah()]);
      scene(storyId, "2026-03-03T20:10");
      expect(ac(storyId, sarah())).toBe(17);
      scene(storyId, "2026-03-03T20:41");
      expect(ac(storyId, sarah())).toBe(12);
    });

    it("ends with a Short Rest, which is an hour", async () => {
      const storyId = await ready();
      cast(storyId, "Barkskin", [sarah()]);
      rest(storyId, "short");
      expect(ac(storyId, sarah())).toBe(12);
    });

    it("where the new scene's time is told in words, it ends with its scene, and stays ended", async () => {
      const storyId = await ready();
      cast(storyId, "Barkskin", [sarah()]);
      scene(storyId, "later that night");
      expect(ac(storyId, sarah())).toBe(12);
      scene(storyId, "2026-03-03T19:50");
      expect(ac(storyId, sarah())).toBe(12);
    });
  });

  describe("Longstrider and Shield of Faith", () => {
    it("Longstrider's 10 feet are theirs outside a fight, in the fight that follows and after it", async () => {
      const storyId = await ready();
      expect(speed(storyId, sarah())).toBe(30);
      cast(storyId, "Longstrider", [sarah()]);
      expect(speed(storyId, sarah())).toBe(40);
      fight(storyId);
      expect(speed(storyId, sarah())).toBe(40);
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(speed(storyId, sarah())).toBe(40);
      scene(storyId, "2026-03-03T20:41");
      expect(speed(storyId, sarah())).toBe(30);
    });

    it("Shield of Faith's 2 are kept outside a fight, while it is held", async () => {
      const storyId = await ready();
      cast(storyId, "Shield of Faith", [sarah()]);
      expect(holding(storyId)).toBe("Shield of Faith");
      expect(ac(storyId, sarah())).toBe(14);
      // Let go of, it ends.
      castSpell(t.world, storyId, { personId: sam(), stop: true }, quiet);
      expect(ac(storyId, sarah())).toBe(12);
    });

    it("ends when its caster begins another spell to hold, and with the scene", async () => {
      const storyId = await ready();
      cast(storyId, "Shield of Faith", [sarah()]);
      cast(storyId, "Bless", [sam()]);
      expect(ac(storyId, sarah())).toBe(12);
      cast(storyId, "Shield of Faith", [sarah()]);
      expect(ac(storyId, sarah())).toBe(14);
      scene(storyId, "2026-03-03T19:45");
      expect(ac(storyId, sarah())).toBe(12);
      expect(holding(storyId)).toBe("");
    });

    it("a Short Rest is longer than its ten minutes", async () => {
      const storyId = await ready();
      cast(storyId, "Shield of Faith", [sarah()]);
      rest(storyId, "short");
      expect(ac(storyId, sarah())).toBe(12);
    });
  });

  describe("what else there is to see", () => {
    it("a spell that lasts a minute still leaves nothing outside a fight", async () => {
      const storyId = await ready();
      expect(cast(storyId, "Bless", [sarah()]).gives ?? []).toEqual([]);
      expect(kept(storyId, sarah())).toEqual([]);
    });

    it("the page is told what lasts by the minute and everyone's Armor Class now", async () => {
      const storyId = await ready();
      expect(state(storyId).rulebook!.lasting).toEqual([]);
      expect(state(storyId).rulebook!.acNow).toEqual({ [sam()]: 10, [sarah()]: 12, [walter()]: 10 });
      cast(storyId, "Mage Armor", [sarah()]);
      fight(storyId);
      const view = state(storyId).rulebook!;
      expect(view.lasting!.map((g) => [g.source, g.personId, g.minutes])).toEqual([["Mage Armor", sarah(), 480]]);
      expect(view.acNow).toEqual({ [sam()]: 10, [sarah()]: 15, [walter()]: 10 });
    });

    it("the casting form says it is kept outside a fight too", async () => {
      const storyId = await ready();
      const spells = castingView(t.world, storyId).find((c) => c.personId === sam())!.spells;
      const keeps = (name: string): string => spells.find((s) => s.name === name)!.keeps ?? "";
      expect(keeps("Mage Armor")).toBe(
        "The target, wearing no armor, has a base Armor Class of 13 plus their Dexterity modifier for 8 hours. It is kept outside a fight too, until a rest as long, the story's clock or the end of its scene is past its time.",
      );
      expect(keeps("Barkskin")).toContain("The target has an Armor Class of at least 17 for an hour. It is kept outside a fight too");
      expect(keeps("Bless")).not.toContain("outside a fight");
    });

    it("Undo takes it back with its line", async () => {
      const storyId = await ready();
      cast(storyId, "Mage Armor", [sarah()]);
      expect(ac(storyId, sarah())).toBe(15);
      t.play.undo(t.world, storyId);
      expect(ac(storyId, sarah())).toBe(12);
    });
  });
});
