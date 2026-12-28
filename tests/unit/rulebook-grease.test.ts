// Grease (docs/rulebook.md R108): the Dexterity saving throw at the casting, whoever it was cast around standing in
// the grease for its minute, the saving throw again as each of their turns ends there, and getting out through
// Difficult Terrain. Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { areaOf, endsLabel, heldIn, noAgain, standsKeeps, standsWords } from "../../src/shared/rulebook-area.ts";
import { givenWords, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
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

const WITHIN = { what: "within", until: "minute", out: 10, enters: { ability: "dex", when: "end", leaves: [{ what: "prone", until: "their-start" }] } };

describe("what the book says", () => {
  it("Grease: the saving throw when it appears, and again for whoever ends a turn there", () => {
    const text = spell("spell:grease");
    expect(text).toContain("Nonflammable grease covers the ground in a 10-foot square centered on a point within range and turns it into Difficult Terrain for the duration.");
    expect(text).toContain("When the grease appears, each creature standing in its area must succeed on a Dexterity saving throw or have the Prone condition. A creature that enters the area or ends its turn there must also succeed on that save or fall Prone.");
    expect(SPELL_LEAVES.Grease).toEqual({ on: "fail", leaves: [{ what: "prone", until: "their-start" }], stands: [WITHIN] });
  });

  it("Difficult Terrain: every foot costs 1 extra, so the 5 feet from the middle of a 10-foot square to its edge cost 10", () => {
    expect(words("rules-glossary/rules-definitions/difficult-terrain")).toContain("If a space is Difficult Terrain, every foot of movement in that space costs 1 extra foot. For example, moving 5 feet through Difficult Terrain costs 10 feet of movement.");
    const square = 10;
    expect(SPELL_LEAVES.Grease!.stands![0]!.out).toBe((square / 2) * 2);
  });

  it("Prone: getting up takes half their Speed", () => {
    expect(words("rules-glossary/rules-definitions/prone-condition")).toContain("Your only movement options are to crawl or to spend an amount of movement equal to half your Speed (round down) to right yourself and thereby end the condition.");
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const given = (): Given[] => givenFrom(SPELL_LEAVES.Grease!.stands!, to, ann, "Grease", undefined, { held: false, dc: 13 });

  it("what Grease leaves on whoever it was cast around: where they stand, the saving throw it asks and when, and the way out", () => {
    const [g] = given();
    expect(g).toMatchObject({ what: "within", personId: bo, by: ann, source: "Grease", until: "minute", out: 10, enters: { ability: "dex", dc: 13, when: "end", then: [{ what: "prone", personId: bo, by: ann, source: "Grease", until: "their-start" }] } });
    // Nobody concentrates on Grease: it is held by nothing, and lasts its minute.
    expect(g!.spell).toBeUndefined();
    expect(givenWords(g!)).toBe("Bo stands in the grease for a minute: a Dexterity saving throw against 13 as each of their turns ends there, and 10 feet of movement to get out.");
    expect(givenShort(g!)).toBe("in the grease");
    expect(areaOf("Grease")).toBe("the grease");
  });

  it("the form says it before the spell is cast", () => {
    expect(spellKeeps("Grease", "Ann", false)).toBe(
      "On a failed saving throw: The target is Prone until their next turn begins. Whoever it is cast around stands in the grease for a minute, and makes the Dexterity saving throw again as each of their turns ends there. Getting out takes 10 feet of movement.",
    );
    expect(standsKeeps("Grease", "Dexterity", 10, false)).toContain("for a minute");
  });

  it("it lasts a minute of the fight: ten rounds on, as its caster's turn comes round", () => {
    const start: LastingLine = { fight: { type: "start", round: 1, turn: ann, fighters: [{ personId: ann }, { personId: bo }] } } as never;
    const turn = (who: number, round: number): LastingLine => ({ fight: { type: "turn", round, turn: who, skipped: [] } }) as never;
    const lines: LastingLine[] = [start, { gives: given() }];
    for (let round = 1; round <= 10; round++) lines.push(turn(bo, round), turn(ann, round + 1));
    // Round 11, the caster's turn: the minute is not over until it has come round.
    expect(lastingOf(lines.slice(0, -1)).map((g) => g.what)).toEqual(["within"]);
    expect(lastingOf(lines).map((g) => g.what)).toEqual([]);
  });

  it("its lines", () => {
    expect(endsLabel("Grease")).toBe("Grease, as their turn ends in the grease");
    expect(standsWords(["Bo", "Cy"], "Grease", "Dexterity", "end")).toBe("Bo and Cy stand in the grease: a Dexterity saving throw as each of their turns ends there.");
    expect(standsWords([], "Grease", "Dexterity", "end")).toBe("Nobody stands in the grease.");
    expect(noAgain("Grease", "end")).toBe("The app rolls Grease's saving throw itself, as the turn of whoever stands in the grease ends.");
    // Grease holds nobody, so somebody who cannot move there is told of no check unless something they can break holds them.
    expect(heldIn("Bo", "Grease", "Grappled", false)).toBe("Grappled: Bo cannot move, and stays in the grease.");
    expect(heldIn("Bo", "Grease", "Restrained")).toBe("Restrained: Bo cannot move, and stays in the grease. An action and a Strength (Athletics) check break free.");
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
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const last = (storyId: number): { text: string; dice: DiceRoll } => dice(storyId).at(-1)!;
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number, attack = "Fists", more: Record<string, unknown> = {}): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack, ...more }, quiet);
  const strain = (storyId: number, by: number): DiceRoll => grab(t.world, storyId, { personId: by, targetId: by, does: "break" }, quiet);
  const leave = (storyId: number, who: number, more: Record<string, unknown> = {}): DiceRoll => grab(t.world, storyId, { personId: who, targetId: who, does: "leave", ...more }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 6 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const left = (storyId: number, who: number) => turnLeftNow(t.world, storyId, who)!.left;
  const near = (storyId: number, who: number): number[] => [...(stanceNow(t.world, storyId).near.get(who) ?? [])];
  const held = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who);
  const whats = (storyId: number, who: number): string[] => held(storyId, who).map((g) => g.what);
  const speed = (storyId: number, who: number): number => vitalsNow(t.world, storyId, who).speed;
  const holding = (storyId: number, who: number): string => castingView(t.world, storyId).find((c) => c.personId === who)?.holding ?? "";
  /** The saving throws somebody's turns ended with in the grease. */
  const ends = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.check?.due && d.dice.check.personId === who ? [d.dice] : []));

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const sling = { name: "Sling", reach: "ranged" as const, span: "range 30/120 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Grease", "Web"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit. The spell save DC is 11
   * (8 + 3 + 0), and nobody adds anything to a Dexterity saving throw or a Strength (Athletics) check: a 10 fails
   * either, an 11 succeeds. Every other die is a 2.
   */
  const ready = async (his: Record<string, unknown> = {}, hers: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting(), ...mine } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], ...hers } as never);
    // Walter casts nothing unless a test hands him spells.
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...his } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const fight = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
  };
  /** A fight with Sam and Sarah against Walter, on Sam's turn. They act in that order. */
  const begun = async (his: Record<string, unknown> = {}, hers: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await ready(his, hers, mine);
    fight(storyId);
    until(storyId, sam());
    return storyId;
  };
  /** Sam's grease under whoever is named, and it is still Sam's turn. Everybody rolls a 10 at the casting and fails. */
  const greased = async (who: () => number[], his: Record<string, unknown> = {}, hers: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await begun(his, hers);
    cast(storyId, sam(), "Grease", who());
    return storyId;
  };
  /** The d20 comes up as these, one after the other, and then as the last of them. */
  const d20s = (...rolls: number[]): void => {
    const queue = [...rolls];
    bookDice.d20 = () => (queue.length > 1 ? queue.shift()! : queue[0]!);
  };

  describe("the casting", () => {
    it("everybody it is cast around makes the saving throw as the grease appears, and stands in it whatever it came to", async () => {
      const storyId = await begun();
      d20s(10, 11);
      const made = cast(storyId, sam(), "Grease", [walter(), sarah()]);
      expect(made.cast!.results.map((r) => r.save)).toMatchObject([
        { ability: "dex", dc: 11, success: false },
        { ability: "dex", dc: 11, success: true },
      ]);
      expect(made.gives).toMatchObject([
        { what: "prone", personId: walter(), by: sam(), source: "Grease", until: "their-start" },
        { what: "within", personId: walter(), by: sam(), source: "Grease", until: "minute", out: 10, enters: { ability: "dex", dc: 11, when: "end" } },
        { what: "within", personId: sarah(), by: sam(), source: "Grease", until: "minute", out: 10 },
      ]);
      expect(made.cast!.own).toContain("Walter Brask and Sarah stand in the grease: a Dexterity saving throw as each of their turns ends there.");
      expect(whats(storyId, walter())).toEqual(["prone", "within"]);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      // Nobody concentrates on it.
      expect(holding(storyId, sam())).toBe("");
    });

    it("it is cast under somebody: with no map, grease nobody stands in would wait for nobody", async () => {
      const storyId = await begun();
      expect(() => cast(storyId, sam(), "Grease")).toThrow("Say who Grease is cast at.");
      expect(lastingNow(t.world, storyId)).toEqual([]);
    });

    it("its saving throw is not asked for again by hand in a fight", async () => {
      const storyId = await greased(() => [walter()]);
      expect(() => cast(storyId, sam(), "Grease", [walter()], { again: true })).toThrow("The app rolls Grease's saving throw itself, as the turn of whoever stands in the grease ends.");
    });

    it("outside a fight the saving throw is made at the casting, and nothing is kept", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam(), "Grease", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ ability: "dex", dc: 11, success: false });
      expect(made.gives ?? []).toEqual([]);
      expect(lastingNow(t.world, storyId)).toEqual([]);
    });
  });

  describe("as a turn ends there", () => {
    it("they make the Dexterity saving throw again before the turn passes, and a failed one leaves them Prone", async () => {
      const storyId = await greased(() => [sarah()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      // Prone from the casting, she got up as her turn began.
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(left(storyId, sarah())).toMatchObject({ gotUp: true });
      next(storyId);
      expect(turn(storyId)).toBe(walter());
      const [line] = dice(storyId).slice(-2);
      expect(line!.dice.check).toMatchObject({ personId: sarah(), kind: "save", ability: "dex", dc: 11, dice: [10], success: false, due: { by: sam(), source: "Grease" } });
      expect(line!.text).toBe("Saving throw for Sarah, Dexterity, against: Grease, as their turn ends in the grease. Difficulty: 11. d20 rolled 10, total 10. Failed.");
      expect(line!.dice.gives).toMatchObject([{ what: "prone", personId: sarah(), by: sam(), source: "Grease", until: "their-start" }]);
      expect(line!.dice.check!.because).toContain("Sarah is Prone in the grease.");
      expect(line!.dice.began).toBeUndefined();
      expect(whats(storyId, sarah())).toEqual(["within", "prone"]);
    });

    it("getting up as their next turn begins takes half their Speed, and the rest still gets them out", async () => {
      const storyId = await greased(() => [sarah()]);
      next(storyId);
      next(storyId);
      until(storyId, sarah());
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(left(storyId, sarah())).toMatchObject({ gotUp: true });
      const made = leave(storyId, sarah());
      expect(made.spends).toEqual({ personId: sarah(), costs: [], feet: 10 });
      expect(last(storyId).text).toBe("Sarah gets out of the grease: 10 feet of movement, since every foot there costs 1 extra.");
      // Half of 30 to get up, 10 to get out: 5 feet are left, too few for a move of 15.
      await expect(tellInFight(t.app, t.world, storyId, { text: "I get behind the cart" }, quiet)).rejects.toThrow("can move 5 more feet this turn");
    });

    it("a successful one leaves nothing, and they stand there still", async () => {
      const storyId = await greased(() => [sarah()]);
      next(storyId);
      bookDice.d20 = () => 11;
      next(storyId);
      const [line] = dice(storyId).slice(-2);
      expect(line!.dice.check).toMatchObject({ personId: sarah(), success: true });
      expect(line!.dice.gives ?? []).toEqual([]);
      expect(line!.dice.check!.because).toContain("Sarah keeps their feet in the grease.");
      expect(whats(storyId, sarah())).toEqual(["within"]);
    });

    it("every turn that ends there asks it again, and nobody makes one as a turn begins", async () => {
      const storyId = await greased(() => [sarah()]);
      next(storyId);
      next(storyId);
      until(storyId, sarah());
      next(storyId);
      expect(ends(storyId, sarah())).toHaveLength(2);
      expect(dice(storyId).some((d) => d.dice.began)).toBe(false);
    });

    it("whoever got out makes none", async () => {
      const storyId = await greased(() => [sarah()]);
      next(storyId);
      leave(storyId, sarah());
      next(storyId);
      expect(ends(storyId, sarah())).toHaveLength(0);
      expect(held(storyId, sarah())).toEqual([]);
    });

    it("its caster, who stands outside it, makes none", async () => {
      const storyId = await greased(() => [sarah()]);
      next(storyId);
      expect(ends(storyId, sam())).toHaveLength(0);
    });

    it("whoever lies dying there fails it without a roll, as any Dexterity saving throw", async () => {
      const storyId = await begun({}, { vitals: vitals(3, { deathSaves: true }) });
      bookDice.d20 = () => 11;
      cast(storyId, sam(), "Grease", [sarah()]);
      until(storyId, walter());
      hit(storyId, walter(), sarah());
      expect(standingIn(t.world, storyId, sarah()).standing.state).toBe("dying");
      until(storyId, sarah());
      next(storyId);
      // Her first turn ended there on her feet, with an 11. This is the second.
      const rolls = ends(storyId, sarah());
      expect(rolls.map((r) => r.check!.success)).toEqual([true, false]);
      const roll = rolls.at(-1);
      expect(roll!.check!.because).toEqual(["Unconscious: this saving throw fails without a roll.", "Sarah is Prone in the grease."]);
    });

    it("Take it back takes the turn's end back first, and the saving throw is not rolled a second time when the turn passes again", async () => {
      const storyId = await greased(() => [sarah()]);
      next(storyId);
      next(storyId);
      expect(turn(storyId)).toBe(walter());
      expect(linesToTakeBack(t.world, storyId)).toBe(1);
      t.play.undo(t.world, storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(ends(storyId, sarah())).toHaveLength(1);
      next(storyId);
      expect(turn(storyId)).toBe(walter());
      expect(ends(storyId, sarah())).toHaveLength(1);
    });

    it("its die thrown again with Heroic Inspiration makes the same line again, with what it leaves", async () => {
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await begun({}, human);
      cast(storyId, sam(), "Grease", [sarah()]);
      next(storyId);
      next(storyId);
      // The failed saving throw can still be mended, so the turn waits for her.
      const hers = inspireView(t.world, storyId).find((v) => v.personId === sarah());
      expect(hers).toBeDefined();
      bookDice.d20 = () => 11;
      throwAgain(t.world, storyId, { messageId: hers!.messageId, at: hers!.dice[0]!.at }, quiet);
      const again = ends(storyId, sarah());
      expect(again).toHaveLength(1);
      expect(again[0]!.check).toMatchObject({ kind: "save", ability: "dex", dc: 11, success: true, due: { by: sam(), source: "Grease" } });
      expect(again[0]!.gives ?? []).toEqual([]);
      expect(again[0]!.inspired).toMatchObject({ personId: sarah(), was: 10, now: 11 });
      expect(whats(storyId, sarah())).toEqual(["within"]);
    });

    it("a minute on, the grease is gone and asks nothing", async () => {
      const storyId = await greased(() => [sarah()]);
      bookDice.d20 = () => 11;
      // Ten rounds: Sam's turn of round 11 ends it.
      for (let n = 0; n < 30; n++) next(storyId);
      expect(fightNow(t.world, storyId)!.round).toBe(11);
      expect(turn(storyId)).toBe(sam());
      expect(held(storyId, sarah())).toEqual([]);
      const before = ends(storyId, sarah()).length;
      next(storyId);
      next(storyId);
      expect(ends(storyId, sarah())).toHaveLength(before);
    });
  });

  describe("getting out, and from inside", () => {
    /** Sarah stands in Sam's grease on her feet, and it is her turn. */
    const there = async (hers: Record<string, unknown> = {}): Promise<number> => {
      const storyId = await begun({}, hers);
      bookDice.d20 = () => 11;
      cast(storyId, sam(), "Grease", [sarah()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(whats(storyId, sarah())).toEqual(["within"]);
      return storyId;
    };

    it("costs 10 feet of movement, and they stand in the grease no longer", async () => {
      const storyId = await there();
      const made = leave(storyId, sarah());
      expect(made.tell).toMatchObject({ says: "Sarah gets out of the grease: 10 feet of movement, since every foot there costs 1 extra.", out: { personId: sarah(), by: sam(), source: "Grease" } });
      expect(made.spends).toEqual({ personId: sarah(), costs: [], feet: 10 });
      expect(made.lifts).toEqual([{ personId: sarah(), by: sam(), source: "Grease" }]);
      expect(held(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah())).toMatchObject({ feet: 10, actions: 1 });
    });

    it("whoever a grip holds goes nowhere, and is told of no check that would not free them", async () => {
      const storyId = await there();
      // Walter Brask takes hold of her in his turn: Grappled, her Speed is 0, and no check against a spell ends that.
      until(storyId, walter());
      bookDice.d20 = () => 2;
      grab(t.world, storyId, { personId: walter(), targetId: sarah(), does: "grapple" }, quiet);
      bookDice.d20 = () => 11;
      until(storyId, sarah());
      expect(whats(storyId, sarah())).toContain("within");
      expect(() => leave(storyId, sarah())).toThrow("Grappled: Sarah cannot move, and stays in the grease.");
      expect(() => leave(storyId, sarah())).not.toThrow("break free");
    });

    it("whoever a spell's hold keeps goes nowhere, and is told the check that ends it", async () => {
      const storyId = await there();
      // Sam's Web as well: she fails its saving throw as her next turn begins, and is Restrained in both.
      until(storyId, sam());
      cast(storyId, sam(), "Web", [sarah()]);
      bookDice.d20 = () => 10;
      next(storyId);
      expect(whats(storyId, sarah())).toContain("restrained");
      expect(() => leave(storyId, sarah(), { source: "Grease" })).toThrow("Restrained: Sarah cannot move, and stays in the grease. An action and a Strength (Athletics) check break free.");
    });

    it("nobody walks up to strike from inside it, and a move told to the narrator waits", async () => {
      const storyId = await there();
      expect(() => hit(storyId, sarah(), walter())).toThrow('Sarah stands in the grease, and Walter Brask is not within their reach. Get out first ("Leave the grease", 10 feet of movement)');
      leave(storyId, sarah());
      expect(hit(storyId, sarah(), walter()).attack!.hit).toBe(true);
    });

    it("a move told from inside it waits until they are out", async () => {
      const storyId = await begun({ casting: casting() });
      until(storyId, walter());
      bookDice.d20 = () => 11;
      cast(storyId, walter(), "Grease", [sam()]);
      next(storyId);
      expect(turn(storyId)).toBe(sam());
      await expect(tellInFight(t.app, t.world, storyId, { text: "I get behind the cart" }, quiet)).rejects.toThrow('Sam Calloway stands in the grease, where every foot of movement costs 1 extra. Get out first: "Leave the grease" on the fight\'s screen takes 10 feet of movement.');
    });
  });

  describe("an enemy the app plays", () => {
    const outLines = (storyId: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.tell?.out ? [d.dice] : []));
    const blows = (storyId: number, by: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.attack?.personId === by ? [d.dice] : []));

    it("Prone from the casting, they get up, get out and walk up to strike, and make no saving throw as that turn ends", async () => {
      const storyId = await greased(() => [walter()]);
      expect(whats(storyId, walter())).toEqual(["prone", "within"]);
      until(storyId, walter());
      play(storyId);
      expect(outLines(storyId)).toHaveLength(1);
      expect(outLines(storyId)[0]).toMatchObject({ tell: { says: "Walter Brask gets out of the grease: 10 feet of movement, since every foot there costs 1 extra." }, spends: { personId: walter(), costs: [], feet: 10 } });
      expect(blows(storyId, walter()).length).toBeGreaterThan(0);
      expect(ends(storyId, walter())).toHaveLength(0);
      expect(held(storyId, walter())).toEqual([]);
      expect(turn(storyId)).toBe(sam());
    });

    it("with somebody within their reach they strike from where they stand, and make the saving throw as the turn ends", async () => {
      const storyId = await greased(() => [walter()]);
      next(storyId);
      hit(storyId, sarah(), walter());
      next(storyId);
      play(storyId);
      expect(outLines(storyId)).toHaveLength(0);
      expect(blows(storyId, walter()).every((b) => b.attack!.targetId === sarah())).toBe(true);
      expect(ends(storyId, walter())).toHaveLength(1);
      expect(ends(storyId, walter())[0]!.check).toMatchObject({ success: false });
      expect(whats(storyId, walter())).toEqual(["within", "prone"]);
    });
  });
});
