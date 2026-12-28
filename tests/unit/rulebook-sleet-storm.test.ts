// Sleet Storm (docs/rulebook.md R118): an area that hides whoever stands in it, is Difficult Terrain, and asks a
// Dexterity saving throw of whoever starts a turn in it or comes into it. A failed one throws them to the ground and
// ends the spell they are concentrating on. Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { areaOf, beginsCame, beginsLabel, dropsCame, entersLabel, fallsKeeps, goesInWords, leavesWords, noAgain, standsWords, tooFar, walkInFeet } from "../../src/shared/rulebook-area.ts";
import { givenWords, type Given } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { hidesKeeps, hidesWords, isObscured } from "../../src/shared/rulebook-sight.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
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
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);

const SS = "Sleet Storm";
const SF = "Shield of Faith";

describe("what the book says", () => {
  it("Sleet Storm: a Cylinder of sleet that hides, hinders, throws down and breaks Concentration", () => {
    const text = spell("spell:sleet-storm");
    expect(text).toContain("Until the spell ends, sleet falls in a 40-foot-tall, 20-foot-radius Cylinder centered on a point you choose within range. The area is Heavily Obscured, and exposed flames in the area are doused.");
    expect(text).toContain("Ground in the Cylinder is Difficult Terrain. When a creature enters the Cylinder for the first time on a turn or starts its turn there, it must succeed on a Dexterity saving throw or have the Prone condition and lose Concentration.");
    // A higher spell slot adds nothing to it.
    expect(text).not.toContain("Using a Higher-Level Spell Slot");
    const props = (book.entry("spell:sleet-storm")!.at.section.blocks as RuleBlock[]).flatMap((b) => ("items" in b ? (b.items as unknown as { label: string; value: string }[]) : []));
    expect(props.find((p) => p.label === "Duration")?.value).toBe("Concentration, up to 1 minute");
  });

  it("Difficult Terrain doubles the way out, and getting up from the ground takes half their Speed", () => {
    expect(words("rules-glossary/rules-definitions/difficult-terrain")).toContain("If a space is Difficult Terrain, every foot of movement in that space costs 1 extra foot.");
    expect(words("rules-glossary/rules-definitions/prone-condition")).toContain("Your only movement options are to crawl or to spend an amount of movement equal to half your Speed (round down) to right yourself and thereby end the condition.");
    expect(words("rules-glossary/rules-definitions/concentration")).toContain("If the effect's creator loses Concentration, the effect ends.");
  });

  it("it is 20 feet from its middle to its edge, and every foot costs 2: 40 feet out, and a blow that reaches 5 feet walks 30 feet in", () => {
    const within = SPELL_LEAVES[SS]!.leaves[0]!;
    expect(within).toMatchObject({ what: "within", until: "minute", out: 40 });
    expect(within.flat).toBeUndefined();
    expect(walkInFeet(40, 5)).toBe(30);
    expect(walkInFeet(40, 10)).toBe(20);
  });
});

describe("in words and numbers", () => {
  const to = { personId: 2, who: "Bo", speed: 30 };
  const given = (above = 0): Given[] => givenFrom(SPELL_LEAVES[SS]!.leaves, to, 1, SS, undefined, { dc: 14, held: true, above });

  it("what it leaves on whoever it was cast around: where they stand, the saving throw, what a failed one brings, and the way out", () => {
    expect(SPELL_LEAVES[SS]).toEqual({
      on: "target",
      area: true,
      leaves: [{ what: "within", until: "minute", out: 40, enters: { ability: "dex", drops: true, leaves: [{ what: "prone", until: "their-start", loose: true }] } }],
    });
    const [within] = given();
    expect(within).toMatchObject({ what: "within", personId: 2, by: 1, source: SS, until: "minute", out: 40, cast: true, spell: SS, enters: { ability: "dex", dc: 14, drops: true } });
    expect(within!.flat).toBeUndefined();
    expect(within!.enters!.begins).toBeUndefined();
    expect(within!.enters!.when).toBeUndefined();
    // The fall is theirs until they get up, whatever becomes of the storm: it is not the spell's to end.
    expect(within!.enters!.then).toMatchObject([{ what: "prone", personId: 2, by: 1, source: SS, until: "their-start", cast: true }]);
    expect(within!.enters!.then[0]).not.toHaveProperty("spell");
    expect(givenWords(within!)).toBe("Bo stands in the sleet while Sleet Storm is held: a Dexterity saving throw against 14 as each of their turns begins there (a failed one ends their Concentration), and 40 feet of movement to get out. Nobody sees them there, and they see nobody.");
  });

  it("a higher spell slot changes nothing", () => {
    expect(given(3)).toEqual(given());
  });

  it("the form says it before the spell is cast", () => {
    expect(spellKeeps(SS, "Ann", true)).toBe(
      "In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in the sleet while Sleet Storm is held, and makes a Dexterity saving throw as each of their turns begins there, as does whoever goes in after them. On a failed one they are Prone until their next turn begins, and a spell they are concentrating on ends. Getting out takes 40 feet of movement, since every foot there costs 1 extra. Nobody sees who stands in the sleet, and whoever stands in it sees nobody: an attack roll has Disadvantage against a target its maker cannot see and Advantage against one who cannot see its maker, and nobody makes an Opportunity Attack at somebody they cannot see. Blindsight sees there all the same.",
    );
    expect(spellKeeps(SS, "Ann", true)).toBe(`${fallsKeeps(SS, "Dexterity", 40, true, true)} ${hidesKeeps(SS)}`);
  });

  it("its lines", () => {
    expect(areaOf(SS)).toBe("the sleet");
    expect(isObscured(SS)).toBe(true);
    expect(hidesWords(SS)).toBe("The sleet is Heavily Obscured: nobody sees who stands in it, and whoever stands in it sees nobody.");
    expect(standsWords(["Bo"], SS, "Dexterity")).toBe("Bo stands in the sleet: a Dexterity saving throw as each of their turns begins there.");
    expect(beginsLabel(SS)).toBe("Sleet Storm, as their turn begins in the sleet");
    expect(entersLabel(SS)).toBe("Sleet Storm, as they enter the sleet");
    expect(beginsCame("Bo", SS, false, ["Prone"], false)).toBe("Bo is Prone in the sleet.");
    expect(beginsCame("Bo", SS, true, ["Prone"], false)).toBe("Bo keeps their feet in the sleet.");
    expect(dropsCame("Bo", SF, SS)).toBe("Bo was concentrating on Shield of Faith: a failed saving throw in the sleet ends it.");
    expect(leavesWords("Bo", SS, 40, true)).toBe("Bo gets out of the sleet with the Dash action: 40 feet of movement, since every foot there costs 1 extra.");
    expect(tooFar("Bo", SS, 40, 30, true)).toBe("Getting out of the sleet takes 40 feet of movement (every foot there costs 1 extra), and Bo has 30 left this turn. The Dash action gives more.");
    expect(goesInWords("Bo", "Cy", SS, 30)).toBe("Bo goes into the sleet after Cy: 30 feet of movement, since every foot there costs 1 extra.");
    expect(noAgain(SS)).toBe("The app rolls Sleet Storm's saving throw itself, as the turn of whoever stands in the sleet begins.");
  });
});

describe("in a story", () => {
  let t: TestApp;
  const d20 = bookDice.d20;
  const die = bookDice.die;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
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
  const callum = (): number => personId(t.world, "Callum Reyes");
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const last = (storyId: number): { text: string; dice: DiceRoll } => dice(storyId).at(-1)!;
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number, attack = "Fists", more: Record<string, unknown> = {}): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, ...more }, quiet);
  const leave = (storyId: number, who: number, more: Record<string, unknown> = {}): DiceRoll => grab(t.world, storyId, { personId: who, targetId: who, does: "leave", ...more }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const near = (storyId: number, who: number): number[] => [...(stanceNow(t.world, storyId).near.get(who) ?? [])];
  const held = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who);
  const whats = (storyId: number, who: number): string[] => held(storyId, who).map((g) => g.what);
  const holding = (storyId: number, who: number): string => castingView(t.world, storyId).find((c) => c.personId === who)?.holding ?? "";
  /** The saving throws somebody's turns began with in the sleet. */
  const begins = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.began && d.dice.check?.personId === who ? [d.dice] : []));
  /** Every saving throw the story holds, whoever made it. */
  const saves = (storyId: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.check?.kind === "save" ? [d.dice] : []));

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const sling = { name: "Sling", reach: "ranged" as const, span: "range 30/120 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = (names: string[] = [SS, SF, "Hold Person", "Fire Bolt"]) => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: names.map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit, for 1d4 + 2 = 4. The spell
   * save DC is 11 (8 + 3 + 0), and nobody adds anything to a Dexterity saving throw: a 10 fails, an 11 succeeds.
   * Every other die is a 2.
   */
  const ready = async (sheets: { sam?: Record<string, unknown>; sarah?: Record<string, unknown>; walter?: Record<string, unknown>; callum?: Record<string, unknown> } = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists, sling], casting: casting(), ...sheets.sam } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists, sling], ...sheets.sarah } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.walter } as never);
    setSheet(t.world, callum(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.callum } as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  };
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  /** A fight with Sam and Sarah against Walter and Callum, on Sam's turn. They act in that order. */
  const begun = async (sheets: Parameters<typeof ready>[0] = {}): Promise<number> => {
    const storyId = await ready(sheets);
    fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against"), side(callum(), "against")] }, quiet);
    until(storyId, sam());
    return storyId;
  };
  /** Sam's storm, cast around whoever is named, and it is still Sam's turn. */
  const stormed = async (who: () => number[], sheets: Parameters<typeof ready>[0] = {}): Promise<number> => {
    const storyId = await begun(sheets);
    cast(storyId, sam(), SS, who());
    return storyId;
  };
  /** Walter Brask holds Shield of Faith, cast on himself a round before Sam's storm goes up around him; it is Sam's turn still. */
  const warded = async (sheets: Parameters<typeof ready>[0] = {}): Promise<number> => {
    const storyId = await begun({ ...sheets, walter: { casting: casting([SF]), ...sheets.walter } });
    until(storyId, walter());
    cast(storyId, walter(), SF, [walter()]);
    expect(holding(storyId, walter())).toBe(SF);
    until(storyId, sam());
    cast(storyId, sam(), SS, [walter()]);
    return storyId;
  };

  describe("the casting", () => {
    it("in a fight nobody makes the saving throw at the casting: whoever is named stands in the sleet, hidden", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), SS, [walter(), callum()]);
      expect(made.cast!.results.map((r) => r.save)).toEqual([undefined, undefined]);
      expect(made.gives).toMatchObject([
        { what: "within", personId: walter(), by: sam(), source: SS, until: "minute", out: 40, spell: SS, enters: { ability: "dex", dc: 11, drops: true, then: [{ what: "prone", until: "their-start" }] } },
        { what: "within", personId: callum(), by: sam(), source: SS, until: "minute", out: 40, spell: SS, enters: { ability: "dex", dc: 11, drops: true } },
      ]);
      expect(made.cast!.own).toContain("Walter Brask and Callum Reyes stand in the sleet: a Dexterity saving throw as each of their turns begins there.");
      expect(made.cast!.own).toContain("The sleet is Heavily Obscured: nobody sees who stands in it, and whoever stands in it sees nobody.");
      expect(holding(storyId, sam())).toBe(SS);
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(saves(storyId)).toEqual([]);
    });

    it("cast around nobody, nobody stands in it, and not its caster", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), SS);
      expect(made.gives ?? []).toEqual([]);
      expect(made.cast!.own).toContain("Nobody stands in the sleet.");
      expect(lastingNow(t.world, storyId)).toEqual([]);
    });

    it("its saving throw is not asked for by hand in a fight", async () => {
      const storyId = await stormed(() => [walter()]);
      expect(() => cast(storyId, sam(), SS, [walter()], { again: true })).toThrow("The app rolls Sleet Storm's saving throw itself, as the turn of whoever stands in the sleet begins.");
    });
  });

  describe("as a turn begins there", () => {
    it("they make a Dexterity saving throw against the caster's spell save DC, and a failed one throws them to the ground", async () => {
      const storyId = await stormed(() => [walter()]);
      until(storyId, walter());
      const line = last(storyId);
      expect(line.dice.began).toBe(true);
      expect(line.dice.check).toMatchObject({ personId: walter(), kind: "save", ability: "dex", dc: 11, dice: [10], success: false, against: ["prone"] });
      expect(line.text).toBe("Saving throw for Walter Brask, Dexterity, against: Sleet Storm, as their turn begins in the sleet. Difficulty: 11. d20 rolled 10, total 10. Failed.");
      expect(line.dice.gives).toMatchObject([{ what: "prone", personId: walter(), by: sam(), source: SS, until: "their-start" }]);
      // The fall is not the storm's to end.
      expect(line.dice.gives![0]).not.toHaveProperty("spell");
      expect(line.dice.check!.because).toContain("Walter Brask is Prone in the sleet.");
      expect(whats(storyId, walter())).toEqual(["within", "prone"]);
      // Concentrating on nothing, they lose nothing.
      expect(line.dice.held).toBeUndefined();
      expect(turn(storyId)).toBe(walter());
    });

    it("a successful one leaves them on their feet, in the sleet still", async () => {
      const storyId = await stormed(() => [walter()]);
      bookDice.d20 = () => 11;
      until(storyId, walter());
      expect(last(storyId).dice.check).toMatchObject({ personId: walter(), success: true });
      expect(last(storyId).dice.check!.because).toContain("Walter Brask keeps their feet in the sleet.");
      expect(last(storyId).dice.gives ?? []).toEqual([]);
      expect(whats(storyId, walter())).toEqual(["within"]);
    });

    it("they get up as their next turn begins, for half their Speed, and make the saving throw again", async () => {
      const storyId = await stormed(() => [walter()]);
      until(storyId, walter());
      expect(left(storyId, walter()).gotUp).toBe(false);
      next(storyId);
      until(storyId, walter());
      expect(begins(storyId, walter())).toHaveLength(2);
      // Up, and down again at once: the saving throw failed a second time.
      expect(left(storyId, walter()).gotUp).toBe(true);
      expect(whats(storyId, walter())).toEqual(["within", "prone"]);
      // A success the turn after leaves them standing, for the half of their Speed that getting up took.
      bookDice.d20 = () => 11;
      next(storyId);
      until(storyId, walter());
      expect(begins(storyId, walter())).toHaveLength(3);
      expect(left(storyId, walter()).gotUp).toBe(true);
      expect(whats(storyId, walter())).toEqual(["within"]);
    });

    it("everybody named makes their own, as their own turn begins", async () => {
      const storyId = await stormed(() => [sarah(), walter()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(begins(storyId, sarah())).toHaveLength(1);
      expect(begins(storyId, walter())).toHaveLength(0);
      next(storyId);
      expect(begins(storyId, walter())).toHaveLength(1);
      next(storyId);
      expect(turn(storyId)).toBe(callum());
      expect(saves(storyId)).toHaveLength(2);
    });

    it("its die thrown again with Heroic Inspiration makes the same line again: a success leaves them standing", async () => {
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await stormed(() => [sarah()], { sarah: human });
      until(storyId, sarah());
      expect(whats(storyId, sarah())).toEqual(["within", "prone"]);
      const [hers] = inspireView(t.world, storyId);
      expect(hers).toMatchObject({ personId: sarah(), dice: [{ sides: 20, n: 10 }] });
      bookDice.d20 = () => 11;
      throwAgain(t.world, storyId, { messageId: hers!.messageId, at: hers!.dice[0]!.at }, quiet);
      expect(last(storyId).dice.check).toMatchObject({ personId: sarah(), kind: "save", ability: "dex", dc: 11, success: true });
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(begins(storyId, sarah())).toHaveLength(1);
    });
  });

  describe("their Concentration", () => {
    it("a failed saving throw ends the spell they are concentrating on, with no saving throw of its own", async () => {
      const storyId = await warded();
      expect(whats(storyId, walter())).toEqual(["ac", "within"]);
      until(storyId, walter());
      const line = last(storyId);
      expect(line.dice.check).toMatchObject({ personId: walter(), ability: "dex", success: false });
      expect(line.dice.held).toEqual({ personId: walter(), who: "Walter Brask", spell: SF, why: "fell", mode: "normal", dice: [], bonus: 0, penalty: 0, dc: 0, kept: false, because: [] });
      expect(line.text).toBe("Saving throw for Walter Brask, Dexterity, against: Sleet Storm, as their turn begins in the sleet. Difficulty: 11. d20 rolled 10, total 10. Failed. Walter Brask is no longer concentrating on Shield of Faith. It ends.");
      expect(line.dice.check!.because).toEqual(expect.arrayContaining(["Walter Brask is Prone in the sleet.", "Walter Brask was concentrating on Shield of Faith: a failed saving throw in the sleet ends it."]));
      expect(holding(storyId, walter())).toBe("");
      // What the spell gave is gone with it.
      expect(whats(storyId, walter())).toEqual(["within", "prone"]);
      // Only the one saving throw was made: none for Concentration.
      expect(saves(storyId)).toHaveLength(1);
    });

    it("a successful one keeps it", async () => {
      const storyId = await warded();
      bookDice.d20 = () => 11;
      until(storyId, walter());
      expect(last(storyId).dice.check).toMatchObject({ personId: walter(), success: true });
      expect(last(storyId).dice.held).toBeUndefined();
      expect(holding(storyId, walter())).toBe(SF);
      expect(whats(storyId, walter())).toEqual(["ac", "within"]);
    });

    it("the storm's own caster, standing in it, loses the storm: nobody stands in the sleet any more, and they lie on the ground still", async () => {
      const storyId = await stormed(() => [sam(), walter()]);
      until(storyId, walter());
      expect(whats(storyId, walter())).toEqual(["within", "prone"]);
      until(storyId, sam());
      const line = last(storyId);
      expect(line.dice.check).toMatchObject({ personId: sam(), ability: "dex", success: false });
      expect(line.dice.held).toMatchObject({ personId: sam(), spell: SS, why: "fell", kept: false });
      expect(line.text.endsWith("Sam Calloway is no longer concentrating on Sleet Storm. It ends.")).toBe(true);
      expect(holding(storyId, sam())).toBe("");
      // The sleet is gone for both. The fall is their own, and lasts until they get up.
      expect(whats(storyId, sam())).toEqual(["prone"]);
      expect(whats(storyId, walter())).toEqual(["prone"]);
      // Walter Brask gets up as his turn begins, and makes no saving throw: there is no storm to ask one.
      const before = saves(storyId).length;
      until(storyId, walter());
      expect(saves(storyId)).toHaveLength(before);
      expect(whats(storyId, walter())).toEqual([]);
      expect(left(storyId, walter()).gotUp).toBe(true);
    });

    it("thrown again with Heroic Inspiration and made, the spell is theirs again", async () => {
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await warded({ walter: human });
      until(storyId, walter());
      expect(holding(storyId, walter())).toBe("");
      const [his] = inspireView(t.world, storyId);
      expect(his).toMatchObject({ personId: walter(), dice: [{ sides: 20, n: 10 }] });
      bookDice.d20 = () => 11;
      throwAgain(t.world, storyId, { messageId: his!.messageId, at: his!.dice[0]!.at }, quiet);
      expect(last(storyId).dice.check).toMatchObject({ personId: walter(), success: true });
      expect(last(storyId).dice.held).toBeUndefined();
      expect(holding(storyId, walter())).toBe(SF);
      expect(whats(storyId, walter())).toEqual(["ac", "within"]);
    });

    it("whoever cannot be knocked Prone and holds a spell makes the saving throw for the spell alone; holding none, they make none", async () => {
      const proof = { vitals: vitals(200, { proof: ["prone"] }) };
      const storyId = await warded({ walter: proof });
      until(storyId, walter());
      const line = last(storyId);
      expect(line.dice.check).toMatchObject({ personId: walter(), ability: "dex", success: false });
      expect(line.dice.check!.against ?? []).toEqual([]);
      expect(line.dice.gives ?? []).toEqual([]);
      expect(line.dice.held).toMatchObject({ spell: SF, kept: false });
      expect(line.dice.check!.because).toContain("Walter Brask was concentrating on Shield of Faith: a failed saving throw in the sleet ends it.");
      expect(line.dice.check!.because.some((b) => b.includes("Prone"))).toBe(false);
      expect(whats(storyId, walter())).toEqual(["within"]);
      // Holding nothing now, the next turn asks nothing of them.
      next(storyId);
      until(storyId, walter());
      expect(saves(storyId)).toHaveLength(1);
    });
  });

  describe("it hides", () => {
    it("an attack roll into the sleet is one die: its maker cannot see the target, and the target cannot see its maker", async () => {
      const storyId = await stormed(() => [walter()]);
      next(storyId);
      const shot = hit(storyId, sarah(), walter(), "Sling", { how: "ranged" });
      expect(shot.attack!.because).toEqual(expect.arrayContaining(["Sarah cannot see Walter Brask in the sleet: Disadvantage.", "Walter Brask cannot see Sarah from inside the sleet: Advantage.", "Advantage and Disadvantage cancel: one die."]));
      expect(shot.attack!.mode).toBe("normal");
    });

    it("a spell for a creature its caster can see is not cast into it", async () => {
      const storyId = await stormed(() => [walter()]);
      next(storyId);
      until(storyId, sam());
      expect(() => cast(storyId, sam(), "Hold Person", [walter()])).toThrow("Hold Person is for somebody its caster can see, and Sam Calloway cannot see Walter Brask in the sleet.");
    });
  });

  describe("coming into it", () => {
    it("a blow by hand walks 30 feet in, and the saving throw is made on the way: a failed one throws them down and ends their spell, and the blow is theirs still", async () => {
      const storyId = await begun({ sarah: { casting: casting([SF]) } });
      next(storyId);
      cast(storyId, sarah(), SF, [sarah()]);
      until(storyId, sam());
      cast(storyId, sam(), SS, [walter()]);
      next(storyId);
      const before = dice(storyId).length;
      const blow = hit(storyId, sarah(), walter());
      const lines = dice(storyId).slice(before);
      expect(lines[0]!.text).toBe("Sarah goes into the sleet after Walter Brask: 30 feet of movement, since every foot there costs 1 extra.");
      expect(lines[1]!.dice.check).toMatchObject({ personId: sarah(), kind: "save", ability: "dex", dc: 11, success: false });
      expect(lines[1]!.text).toContain("against: Sleet Storm, as they enter the sleet");
      expect(lines[1]!.dice.held).toMatchObject({ personId: sarah(), spell: SF, why: "fell", kept: false });
      expect(lines[1]!.dice.check!.because).toEqual(expect.arrayContaining(["Sarah is Prone in the sleet.", "Sarah has not struck yet.", "Sarah was concentrating on Shield of Faith: a failed saving throw in the sleet ends it."]));
      // The asking stopped at the fall: no blow was struck by it.
      expect(lines).toHaveLength(2);
      expect(blow.attack).toBeUndefined();
      expect(whats(storyId, sarah())).toEqual(["within", "prone"]);
      expect(holding(storyId, sarah())).toBe("");
      expect(near(storyId, sarah())).toEqual([walter()]);
      expect(left(storyId, sarah()).feet).toBe(30);
      // Asked again, she strikes from the ground, and neither sees the other: one die.
      const struck = hit(storyId, sarah(), walter());
      expect(struck.attack).toMatchObject({ personId: sarah(), targetId: walter(), mode: "normal" });
      // As her next turn begins there she gets up and makes the saving throw again; the first one was this turn's.
      expect(begins(storyId, sarah())).toHaveLength(0);
    });

    it("made, they keep their feet and strike", async () => {
      const storyId = await stormed(() => [walter()]);
      next(storyId);
      bookDice.d20 = () => 11;
      const before = dice(storyId).length;
      const blow = hit(storyId, sarah(), walter());
      const lines = dice(storyId).slice(before);
      expect(lines[1]!.dice.check).toMatchObject({ personId: sarah(), success: true });
      expect(blow.attack).toMatchObject({ personId: sarah(), targetId: walter() });
      expect(whats(storyId, sarah())).toEqual(["within"]);
    });

    it("a shot walks nowhere, and asks nothing", async () => {
      const storyId = await stormed(() => [walter()]);
      next(storyId);
      hit(storyId, sarah(), walter(), "Sling", { how: "ranged" });
      expect(whats(storyId, sarah())).toEqual([]);
      expect(saves(storyId)).toEqual([]);
    });
  });

  describe("getting out", () => {
    it("takes 40 feet of movement: more than a Speed of 30, so it takes the Dash action", async () => {
      const storyId = await stormed(() => [sarah()]);
      bookDice.d20 = () => 11;
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(() => leave(storyId, sarah())).toThrow("Getting out of the sleet takes 40 feet of movement (every foot there costs 1 extra), and Sarah has 30 left this turn. The Dash action gives more.");
      const out = leave(storyId, sarah(), { dash: true });
      expect(last(storyId).text).toContain("Sarah gets out of the sleet with the Dash action: 40 feet of movement, since every foot there costs 1 extra.");
      expect(out.lifts).toMatchObject([{ personId: sarah(), by: sam(), source: SS }]);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah())).toMatchObject({ actions: 0 });
    });

    it("the turn after a fall, getting up has taken half their Speed: 15 feet are left, and with the Dash action 45, which is enough", async () => {
      const storyId = await stormed(() => [sarah()]);
      next(storyId);
      // Sarah fell as her turn began. A round on she gets up for 15 feet, and this time keeps her feet.
      until(storyId, sam());
      bookDice.d20 = () => 11;
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(left(storyId, sarah()).gotUp).toBe(true);
      expect(() => leave(storyId, sarah())).toThrow("Getting out of the sleet takes 40 feet of movement (every foot there costs 1 extra), and Sarah has 15 left this turn. The Dash action gives more.");
      const out = leave(storyId, sarah(), { dash: true });
      expect(out.lifts).toMatchObject([{ personId: sarah(), by: sam(), source: SS }]);
      expect(whats(storyId, sarah())).toEqual([]);
    });
  });

  describe("its minute, and the app's own fighter", () => {
    it("ten rounds on, as its caster's turn comes round, the sleet is gone and asks nothing more", async () => {
      const storyId = await stormed(() => [walter()]);
      bookDice.d20 = () => 11;
      for (let round = 0; round < 9; round++) {
        next(storyId);
        until(storyId, sam());
      }
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(begins(storyId, walter())).toHaveLength(9);
      next(storyId);
      until(storyId, sam());
      expect(begins(storyId, walter())).toHaveLength(10);
      expect(whats(storyId, walter())).toEqual([]);
      next(storyId);
      until(storyId, walter());
      expect(begins(storyId, walter())).toHaveLength(10);
    });

    it("the app's own fighter who kept their feet, with nobody within reach, gets out with the Dash action and does nothing more", async () => {
      const storyId = await stormed(() => [walter()]);
      bookDice.d20 = () => 11;
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.text.includes("Walter Brask gets out of the sleet with the Dash action: 40 feet of movement, since every foot there costs 1 extra."))).toBe(true);
      expect(lines.some((l) => l.dice.attack)).toBe(false);
      expect(whats(storyId, walter())).toEqual([]);
    });
  });
});
