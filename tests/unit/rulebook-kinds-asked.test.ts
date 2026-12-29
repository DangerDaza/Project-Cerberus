// The rules that ask what kind of creature somebody is go by their sheet (docs/rulebook.md R129): Turn Undead turns
// the Undead and nobody else, Divine Sense says who is one, Hurl Through Hell spares a Fiend, a Construct makes
// Shatter's saving throw with Disadvantage and a Plant fails Blight's. Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import { KIND_SAVES, NONE_TURNED, SENSED, TURNED, kindSave } from "../../src/shared/rulebook-kind.ts";
import type { Sheet } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const plainWords = (blocks: readonly RuleBlock[]): string =>
  blocks
    .map((b) => ("text" in b ? b.text : "items" in b ? (b.items as string[]).join("\n") : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spell = (name: string): string => words(`spells/spell-descriptions/${name.toLowerCase().replace(/ /g, "-")}`);
const creatures = book.ofKind("creature") as CreatureEntry[];
/** The sheet of one of the book's stat blocks. */
const block = (name: string): Sheet => {
  const view = book.entry((creatures.find((c) => c.name === name) ?? fail(`no stat block ${name}`)).id)!;
  return sheetFromStatBlock(view.entry as CreatureEntry, view.statBlock).sheet;
};
/** A sheet as one was taken from a stat block before sheets said a kind. */
const old = (name: string): Sheet => {
  const { kind: _kind, ...rest } = block(name);
  return rest;
};

const MEND = ' Their sheet does not say what they are, and anyone it does not say of is taken as a Humanoid: "Kind of creature" on their sheet changes it.';

describe("what the book says", () => {
  it("Turn Undead is for each Undead they choose, and Sear Undead for the same ones", () => {
    expect(words("classes/cleric/cleric-class-features/level-2-channel-divinity")).toContain("Each Undead of your choice within 30 feet of you must make a Wisdom saving throw.");
    expect(words("classes/cleric/cleric-class-features/level-5-sear-undead")).toContain("Whenever you use Turn Undead, you can roll a number of d8s equal to your Wisdom modifier (minimum of 1d8) and add the rolls together. Each Undead that fails its saving throw against that use of Turn Undead takes Radiant damage equal to the roll's total.");
    expect(TURNED).toEqual({ only: ["Undead"] });
  });

  it("Divine Sense tells of Celestials, Fiends and Undead, and what each is", () => {
    const text = words("classes/paladin/paladin-class-features/level-3-channel-divinity");
    expect(text).toContain("you can open your awareness to detect Celestials, Fiends, and Undead.");
    expect(text).toContain("you know the location of any creature of those types within 60 feet of yourself, and you know its creature type.");
    expect(SENSED).toEqual(["Celestial", "Fiend", "Undead"]);
  });

  it("Hurl Through Hell hurts whoever is no Fiend", () => {
    expect(words("classes/warlock/warlock-subclass-fiend-patron/level-14-hurl-through-hell")).toContain("The target takes 8d10 Psychic damage if it isn't a Fiend");
  });

  it("a Construct is worse off against Shatter, and a Plant fails against Blight, and a Construct never fails against Flesh to Stone", () => {
    expect(spell("Shatter")).toContain("A Construct has Disadvantage on the save.");
    expect(spell("Blight")).toContain("A Plant creature automatically fails the save.");
    expect(spell("Flesh to Stone")).toContain("Constructs automatically succeed on the save.");
    expect(Object.keys(KIND_SAVES)).toEqual(["Shatter", "Blight", "Flesh to Stone"]);
  });
});

describe("in words", () => {
  it("a saving throw goes by the kind of whoever makes it, and by nothing where that is not known", () => {
    expect(kindSave("Shatter", "Construct")).toMatchObject({ how: "worse", why: "Shatter: Disadvantage for a Construct." });
    expect(kindSave("Shatter", "Humanoid")).toBeUndefined();
    expect(kindSave("Shatter", undefined)).toBeUndefined();
    expect(kindSave("Blight", "Plant")).toMatchObject({ how: "fails", why: "Blight: a Plant fails without a roll." });
    expect(kindSave("Blight", "Construct")).toBeUndefined();
    expect(kindSave("Fireball", "Construct")).toBeUndefined();
    expect(NONE_TURNED).toBe('Nobody here is an Undead by their sheet: "Kind of creature" on a sheet says what somebody is.');
  });
});

describe("in a story", () => {
  let t: TestApp;
  const d20 = bookDice.d20;
  const die = bookDice.die;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    // Every save fails.
    bookDice.d20 = () => 1;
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
  const callum = (): number => personId(t.world, "Callum Reyes");
  const dawn = (): number => personId(t.world, "Dawn Reyes");
  const SCORES = { str: 10, dex: 12, con: 12, int: 16, wis: 16, cha: 16 };
  const vitals = (hpMax: number) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = { ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Shatter", "Blight"].map((name) => ({ name, per: 0, asLevel: 0 })) };
  /** Sam is of this class; Sarah is a person whose sheet says no kind; the others are what each test makes them. */
  const ready = async (cls: string, level: number, others: Partial<Record<"walter" | "callum" | "dawn", Sheet>>): Promise<number> => {
    setSheet(t.world, sam(), { scores: SCORES, proficiency: 3, vitals: vitals(60), attacks: [fists], casting, character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: level >= 3 } } } as never);
    setSheet(t.world, sarah(), { scores: SCORES, proficiency: 3, vitals: vitals(60), attacks: [fists] } as never);
    if (others.walter) setSheet(t.world, walter(), others.walter as never);
    if (others.callum) setSheet(t.world, callum(), others.callum as never);
    if (others.dawn) setSheet(t.world, dawn(), others.dawn as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes", "Dawn Reyes"]);
  };
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: sam(), action, ...more }, quiet);
  const refusal = (run: () => unknown): string => {
    try {
      run();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  /** The words of the newest line of a feature, as the story keeps them and the narrator reads them. */
  const said = (storyId: number, action: string): string =>
    t.play
      .getState(t.world, storyId)
      .messages.filter((m) => m.dice?.use?.action === action)
      .at(-1)!.text;
  const lines = (storyId: number): number => t.play.getState(t.world, storyId).messages.flatMap((m) => m.dice ?? []).length;
  const left = (storyId: number, id: string): number | undefined => usesView(t.world, storyId).find((u) => u.personId === sam())?.counted.find((r) => r.id === id)?.left;
  const action = (storyId: number, id: string) => usesView(t.world, storyId).find((u) => u.personId === sam())!.actions.find((a) => a.id === id)!;
  const cast = (storyId: number, name: string, targets: number[]): DiceRoll => castSpell(t.world, storyId, { personId: sam(), spell: name, targets }, quiet);

  describe("Turn Undead", () => {
    /** Walter is a Skeleton, Callum a Wolf, and Dawn a Zombie whose sheet was taken before sheets said a kind. */
    const graveyard = (): Promise<number> => ready("cleric", 5, { walter: block("Skeleton"), callum: block("Wolf"), dawn: old("Zombie") });

    it("the form offers who is an Undead by their sheet, and whoever has a sheet that says no kind", async () => {
      const storyId = await graveyard();
      expect(sheetOf(t.world, walter()).kind).toBe("Undead");
      expect(sheetOf(t.world, dawn()).kind).toBeUndefined();
      expect(action(storyId, "turn-undead").asks).toEqual([{ kind: "targets", label: "The Undead turned", only: [walter(), dawn()], none: NONE_TURNED }]);
    });

    it("a person is not turned, and nothing is spent on the try", async () => {
      const storyId = await graveyard();
      const before = { lines: lines(storyId), uses: left(storyId, "channel-divinity") };
      expect(before.uses).toBe(2);
      expect(refusal(() => use(storyId, "turn-undead", { targets: [sarah()] }))).toBe(`Turn Undead is for an Undead, and Sarah is a Humanoid.${MEND}`);
      expect({ lines: lines(storyId), uses: left(storyId, "channel-divinity") }).toEqual(before);
    });

    it("a Wolf is not turned, and the refusal says what its sheet says", async () => {
      const storyId = await graveyard();
      expect(refusal(() => use(storyId, "turn-undead", { targets: [callum()] }))).toBe("Turn Undead is for an Undead, and Callum Reyes is a Beast.");
    });

    it("one wrong among those chosen stops it for all of them", async () => {
      const storyId = await graveyard();
      const before = lines(storyId);
      expect(refusal(() => use(storyId, "turn-undead", { targets: [walter(), callum()] }))).toBe("Turn Undead is for an Undead, and Callum Reyes is a Beast.");
      expect(lines(storyId)).toBe(before);
      expect(left(storyId, "channel-divinity")).toBe(2);
    });

    it("a Skeleton is turned and seared, and the line leaves nothing to the player's word", async () => {
      const storyId = await graveyard();
      const made = use(storyId, "turn-undead", { targets: [walter()] });
      expect(made.use!.saves).toMatchObject([{ targetId: walter(), ability: "wis", success: false }]);
      expect(made.use!.results).toMatchObject([{ book: { type: "damage", personId: walter(), kind: "Radiant", amount: 6 } }]);
      expect(left(storyId, "channel-divinity")).toBe(1);
      expect(made.use!.notes!.join(" ")).not.toContain("word");
      expect(made.use!.notes!.join(" ")).not.toContain("theirs to say");
    });

    it("in a fight the turned Skeleton is Frightened and Incapacitated", async () => {
      const storyId = await graveyard();
      fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
      for (let n = 0; n < 4 && fightNow(t.world, storyId)!.turn !== sam(); n++) fightDo(t.world, storyId, { do: "next" }, quiet);
      const made = use(storyId, "turn-undead", { targets: [walter()] });
      expect(made.gives!.map((g) => g.what).sort()).toEqual(["frightened", "incapacitated"]);
      expect(
        lastingNow(t.world, storyId)
          .filter((g) => g.personId === walter())
          .map((g) => g.what)
          .sort(),
      ).toEqual(["frightened", "incapacitated"]);
    });

    it("one whose sheet says no kind is turned on the player's word, and the line says so", async () => {
      const storyId = await graveyard();
      const made = use(storyId, "turn-undead", { targets: [walter(), dawn()] });
      expect(made.use!.saves!.map((s) => s.targetId)).toEqual([walter(), dawn()]);
      expect(made.use!.notes).toContain("Dawn Reyes: no kind of creature is on that sheet, so that it is Undead is taken on their word.");
    });

    it("with no Undead in the scene the form has nobody to tick and says why", async () => {
      const storyId = await ready("cleric", 2, { walter: block("Wolf") });
      expect(action(storyId, "turn-undead").asks).toEqual([{ kind: "targets", label: "The Undead turned", only: [], none: NONE_TURNED }]);
      expect(refusal(() => use(storyId, "turn-undead", {}))).toBe("Say which Undead are turned: each of them in the scene they choose.");
    });

    it("a sheet that says Undead by hand makes a person one to be turned", async () => {
      const storyId = await ready("cleric", 2, {});
      setSheet(t.world, sarah(), { ...sheetOf(t.world, sarah()), kind: "Undead" });
      expect(action(storyId, "turn-undead").asks[0]).toMatchObject({ only: [sarah()] });
      const made = use(storyId, "turn-undead", { targets: [sarah()] });
      expect(made.use!.saves).toMatchObject([{ targetId: sarah(), success: false }]);
      // A Cleric of level 2 sears nobody.
      expect(made.use!.results ?? []).toEqual([]);
    });
  });

  describe("Divine Sense", () => {
    it("says who in the scene is a Celestial, a Fiend or an Undead by their sheet", async () => {
      const storyId = await ready("paladin", 3, { walter: block("Skeleton"), callum: block("Imp"), dawn: block("Wolf") });
      use(storyId, "divine-sense");
      // In the line itself, which the narrator reads.
      expect(said(storyId, "divine-sense")).toBe(
        "Class feature. Sam Calloway opens their awareness (Divine Sense): for the next 10 minutes they know where any Celestial, Fiend or Undead within 60 feet is and what kind of creature it is, and sense any place or object there that is consecrated or desecrated. By their sheets, Walter Brask is an Undead and Callum Reyes is a Fiend. Tell them what they sense.",
      );
    });

    it("says so when nobody is, and names a sheet that says no kind as the narrator's to tell", async () => {
      const storyId = await ready("paladin", 3, { walter: block("Wolf"), dawn: old("Zombie") });
      use(storyId, "divine-sense");
      expect(said(storyId, "divine-sense")).toContain(
        "By their sheets, nobody else in the scene is a Celestial, a Fiend or an Undead. No kind of creature is on the sheet of Dawn Reyes: what it is is the narrator's to tell. Tell them what they sense.",
      );
    });
  });

  describe("Hurl Through Hell", () => {
    const hell = (): Promise<number> => ready("warlock", 14, { walter: block("Imp"), dawn: old("Zombie") });

    it("a Fiend by its sheet takes no damage, whatever the form said", async () => {
      const storyId = await hell();
      const made = use(storyId, "hurl-through-hell", { target: walter(), choice: "other" });
      expect(made.use!.saves).toMatchObject([{ targetId: walter(), success: false }]);
      expect(made.use!.results ?? []).toEqual([]);
      expect(made.use!.notes![0]).toBe("By their sheet Walter Brask is a Fiend: no damage.");
    });

    it("who is no Fiend by their sheet takes it, whatever the form said", async () => {
      const storyId = await hell();
      const made = use(storyId, "hurl-through-hell", { target: sarah(), choice: "fiend" });
      expect(made.use!.results).toMatchObject([{ book: { type: "damage", personId: sarah(), kind: "Psychic", amount: 16 } }]);
      expect(made.use!.notes![0]).toBe("By their sheet Sarah is a Humanoid, and no Fiend.");
    });

    it("the form's choice counts where the sheet says no kind", async () => {
      const storyId = await hell();
      const made = use(storyId, "hurl-through-hell", { target: dawn(), choice: "fiend" });
      expect(made.use!.results ?? []).toEqual([]);
      expect(made.use!.notes!.join(" ")).not.toContain("By their sheet");
      expect(action(storyId, "hurl-through-hell-again")).toBeDefined();
    });
  });

  describe("a spell's saving throw", () => {
    it("a Construct makes Shatter's with Disadvantage, and a person beside it does not", async () => {
      const storyId = await ready("wizard", 9, { callum: block("Animated Armor") });
      const made = cast(storyId, "Shatter", [callum(), sarah()]);
      const [armor, person] = made.cast!.results;
      expect(armor!.save).toMatchObject({ mode: "disadvantage", because: ["Shatter: Disadvantage for a Construct."] });
      expect(armor!.save!.dice).toHaveLength(2);
      expect(person!.save).toMatchObject({ mode: "normal", because: [] });
    });

    it("a Construct whose sheet says no kind makes it as anyone would", async () => {
      const storyId = await ready("wizard", 9, { callum: old("Animated Armor") });
      expect(cast(storyId, "Shatter", [callum()]).cast!.results[0]!.save).toMatchObject({ mode: "normal", because: [] });
    });

    it("a Plant fails Blight's without a roll, however the die would fall", async () => {
      bookDice.d20 = () => 20;
      const storyId = await ready("wizard", 9, { callum: block("Awakened Tree") });
      const tree = cast(storyId, "Blight", [callum()]).cast!.results[0]!;
      expect(tree.save).toMatchObject({ success: false, dice: [] });
      expect(tree.save!.because).toContain("Blight: a Plant fails without a roll.");
      // The whole of it: eight d8, each a 2.
      expect(tree.book).toMatchObject({ type: "damage", personId: callum(), amount: 16 });
      // A person rolls, and with a 20 takes half.
      const person = cast(storyId, "Blight", [sarah()]).cast!.results[0]!;
      expect(person.save).toMatchObject({ success: true, dice: [20] });
      expect(person.book).toMatchObject({ type: "damage", amount: 8 });
    });
  });
});
