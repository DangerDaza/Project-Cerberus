// A move a Command has somebody make goes through the areas on its way (docs/rulebook.md R123): a flight leaves the
// ones they stand in, an approach goes into the ones whoever commanded them stands in, and each asks on the way
// what it asks of anybody who travels there. Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { fellOnWay, fellOut, goesInWords, notOut, stopsShort, takenOut } from "../../src/shared/rulebook-area.ts";
import { COMMAND_KEEPS, arrivesWords, fallsShortWords, obeyWords } from "../../src/shared/rulebook-command.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { ConditionInput, DiceRoll, PlayState } from "../../src/shared/types.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { obeyedNow } from "../../src/server/rulebook/command.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, stanceNow } from "../../src/server/rulebook/stance.ts";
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

const SG = "Spike Growth";
const SPIRITS = "Spirit Guardians";

describe("what the book says", () => {
  it("Command: the two words that have somebody move", () => {
    const text = spell("spell:command");
    expect(text).toContain("The target must succeed on a Wisdom saving throw or follow the command on its next turn.");
    expect(text).toContain("Flee. The target spends its turn moving away from you by the fastest available means.");
    expect(text).toContain("Approach. The target moves toward you by the shortest and most direct route, ending its turn if it moves within 5 feet of you.");
    // Nothing in it spares whoever would be hurt by doing as they are told.
    expect(text).not.toContain("harmful");
  });

  it("what an area asks of whoever travels in it or comes into it", () => {
    expect(words("rules-glossary/rules-definitions/difficult-terrain")).toContain("If a space is Difficult Terrain, every foot of movement in that space costs 1 extra foot.");
    expect(spell("spell:spike-growth")).toContain("When a creature moves into or within the area, it takes 2d4 Piercing damage for every 5 feet it travels.");
    expect(spell("spell:web")).toContain("The first time a creature enters the webs on a turn or starts its turn there, it must succeed on a Dexterity saving throw or have the Restrained condition while in the webs or until it breaks free.");
    const spirits = spell("spell:spirit-guardians");
    expect(spirits).toContain("whenever a creature enters the Emanation or ends its turn there, the creature must make a Wisdom saving throw.");
    expect(spirits).toContain("On a failed save, the creature takes 3d8 Radiant damage (if you are good or neutral) or 3d8 Necrotic damage (if you are evil). On a successful save, the creature takes half as much damage. A creature makes this save only once per turn.");
    expect(spirits).toContain("Any other creature's Speed is halved in the Emanation");
  });

  it("a blow at whoever leaves comes before they go", () => {
    const text = words("rules-glossary/rules-definitions/opportunity-attacks");
    expect(text).toContain("You can make an Opportunity Attack when a creature that you can see leaves your reach using its action, its Bonus Action, its Reaction, or one of its speeds.");
    expect(text).toContain("The attack occurs right before the creature leaves your reach.");
  });
});

describe("in words", () => {
  it("the lines of a way", () => {
    expect(takenOut("Bo", "Web", 20)).toBe("That takes Bo out of the webs: 20 feet of the way, since every foot there costs 1 extra.");
    expect(takenOut("Bo", "Fog Cloud", 20, true)).toBe("That takes Bo out of the fog: 20 feet of the way.");
    expect(notOut("Bo", SG, 40, 10)).toBe("Bo does not get out of the spikes: that takes 40 feet of movement (every foot there costs 1 extra), and the way has 10 left.");
    expect(notOut("Bo", "Darkness", 15, 10, true)).toBe("Bo does not get out of the darkness: that takes 15 feet of movement, and the way has 10 left.");
    expect(stopsShort("Bo", "Ann", SG, 30, 10)).toBe("Bo stops at the edge of the spikes: going in after Ann takes 30 feet of movement (every foot there costs 1 extra), and the way has 10 left.");
    expect(fellOnWay("Bo", "Ann", SG)).toBe("Bo goes down in the spikes before they reach Ann.");
  });

  it("an approach through an area says only that they set out, and the lines after it say how it ended", () => {
    expect(obeyWords("Approach", "Bo", "Ann", { feet: 30, way: true })).toBe("Bo follows Ann's command to approach: they move toward Ann by the shortest way.");
    expect(obeyWords("Approach", "Bo", "Ann", { feet: 30 })).toBe("Bo follows Ann's command to approach: they move up to Ann by the shortest way, and the turn ends.");
    expect(arrivesWords("Bo", "Ann")).toBe("Bo is within 5 feet of Ann, and the turn ends.");
    expect(fallsShortWords("Bo", "Ann")).toBe("Bo does not reach Ann this turn, and the turn ends.");
    // A flight's own line is the same with an area on its way or without.
    expect(obeyWords("Flee", "Bo", "Ann", { feet: 60, way: true })).toBe(obeyWords("Flee", "Bo", "Ann", { feet: 60 }));
  });

  it("the form says it before the spell is cast", () => {
    expect(spellKeeps("Command", "Ann", false)).toBe(COMMAND_KEEPS);
    expect(COMMAND_KEEPS).toContain("The move goes through what is on its way: out of a spell's area they stand in, and into one whoever commanded them stands in, with the saving throw and the damage that asks.");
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
  const count = (storyId: number): number => dice(storyId).length;
  const texts = (storyId: number, from: number): string[] =>
    dice(storyId)
      .slice(from)
      .map((l) => l.text);
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const command = (storyId: number, by: number, at: number, word: string): DiceRoll => cast(storyId, by, "Command", [at], { choice: word });
  const hit = (storyId: number, by: number, at: number, more: Record<string, unknown> = {}): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists", ...more }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const near = (storyId: number, who: number): number[] => [...(stanceNow(t.world, storyId).near.get(who) ?? [])];
  const on = (storyId: number, who: number): string[] =>
    lastingNow(t.world, storyId)
      .filter((g) => g.personId === who)
      .map((g) => `${g.what}/${g.source}`);
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  /** The lines of damage an area dealt somebody on a way. */
  const hurt = (lines: readonly { dice: DiceRoll }[], who: number, source: string): number => lines.filter((l) => l.dice.book?.type === "damage" && l.dice.book.personId === who && l.dice.book.from === source).length;
  const give = (who: number, name: string): unknown => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Command", SG, "Web", "Grease", SPIRITS].map((name) => ({ name, per: 0, asLevel: 0 })) });
  type Sheets = { sam?: Record<string, unknown>; sarah?: Record<string, unknown>; walter?: Record<string, unknown>; callum?: Record<string, unknown> };
  /**
   * Everyone casts with a spell save DC of 11 (8 + 3 + 0) and adds nothing to a saving throw: a 10 on the d20 fails
   * one, a 15 succeeds. Everyone has an Armor Class of 12 and hits with +5 for 1d4 + 2. Every other die is a 2: the
   * spikes' 2d4 are 4 each time, and the spirits' 3d8 are 6, or 3 after a saving throw that succeeded.
   */
  const ready = async (sheets: Sheets = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting(), ...sheets.sam } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting(), ...sheets.sarah } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting(), ...sheets.walter } as never);
    setSheet(t.world, callum(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting(), ...sheets.callum } as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  };
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  /** A fight on Sam's turn. They act in the order Sam, Sarah, Callum, Walter; `three`: Callum fights on the player's side. */
  const begun = async (sheets: Sheets = {}, three = false): Promise<number> => {
    const storyId = await ready(sheets);
    fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(callum(), three ? "with" : "against"), side(walter(), "against")] }, quiet);
    until(storyId, sam());
    return storyId;
  };
  /** Sam's spell around Walter, Sarah's word on him, and his turn is on. */
  const told = async (area: string, word: string, sheets: Sheets = {}): Promise<number> => {
    const storyId = await begun(sheets, true);
    cast(storyId, sam(), area, [walter()]);
    until(storyId, sarah());
    command(storyId, sarah(), walter(), word);
    until(storyId, walter());
    return storyId;
  };

  describe("a flight", () => {
    it("takes them out of the spikes they stand in, and every 5 feet of the way hurt", async () => {
      const storyId = await told(SG, "Flee");
      expect(on(storyId, walter())).toEqual([`within/${SG}`, "commanded/Command"]);
      const was = count(storyId);
      play(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[0]!.text).toBe("Walter Brask follows Sarah's command to flee: they spend the turn moving away from Sarah as fast as they can, 60 feet with the Dash action.");
      expect(lines[0]!.dice.spends).toEqual({ personId: walter(), costs: ["action"], feet: 60, dash: true });
      expect(lines[0]!.dice.tell).toMatchObject({ obeys: { personId: walter(), word: "Flee" }, out: { personId: walter(), by: sam(), source: SG } });
      // 40 feet of movement are 20 feet travelled: the damage four times, each a line of its own.
      expect(hurt(lines, walter(), SG)).toBe(4);
      expect(lines[1]!.text).toContain("Spike Growth: 2d4 Piercing damage for 5 feet travelled in the spikes (1 of 4), 2 + 2 = 4.");
      expect(lines[5]!.text).toBe(takenOut("Walter Brask", SG, 40));
      expect(lines[5]!.dice.lifts).toEqual([{ personId: walter(), by: sam(), source: SG }]);
      expect(hp(storyId, walter())).toBe(184);
      expect(on(storyId, walter())).toEqual([]);
      // The turn has passed: nothing else was theirs to do.
      expect(turn(storyId)).not.toBe(walter());
      expect(lines).toHaveLength(7);
    });

    it("is no choice: the app's own fighter runs through spikes that bring them down, and lies in them", async () => {
      const storyId = await told(SG, "Flee", { walter: { vitals: vitals(10) } });
      const was = count(storyId);
      play(storyId);
      const lines = dice(storyId).slice(was);
      // 4, 4 and 4: the third stretch is the last.
      expect(hurt(lines, walter(), SG)).toBe(3);
      expect(lines[4]!.text).toBe(fellOut("Walter Brask", SG));
      expect(lines[4]!.dice.lifts).toBeUndefined();
      expect(standingIn(t.world, storyId, walter()).standing.state).not.toBe("up");
      expect(on(storyId, walter())).toContain(`within/${SG}`);
      expect(turn(storyId)).not.toBe(walter());
    });

    it("out of the grease, with somebody beside them: the way is walked, and the turn waits for the blow at their back", async () => {
      const storyId = await begun({}, true);
      // He keeps his feet as the grease appears.
      bookDice.d20 = () => 15;
      cast(storyId, sam(), "Grease", [walter()]);
      bookDice.d20 = () => 10;
      until(storyId, sarah());
      // A blow that reaches 5 feet is struck from the edge of a 10-foot square.
      hit(storyId, sarah(), walter());
      expect(on(storyId, sarah())).toEqual([]);
      until(storyId, callum());
      command(storyId, callum(), walter(), "Flee");
      until(storyId, walter());
      expect(near(storyId, walter())).toEqual([sarah()]);
      const was = count(storyId);
      play(storyId);
      expect(texts(storyId, was)).toEqual([
        "Walter Brask follows Callum Reyes's command to flee: they spend the turn moving away from Callum Reyes as fast as they can, 60 feet with the Dash action.",
        "That takes Walter Brask out of the grease: 10 feet of the way, since every foot there costs 1 extra.",
      ]);
      expect(dice(storyId)[was]!.dice.tell).toMatchObject({ moved: { personId: walter(), left: [sarah()], near: [], ran: true } });
      expect(on(storyId, walter())).toEqual(["commanded/Command"]);
      // The turn is still his: Sarah has her Reaction to spend or keep.
      expect(turn(storyId)).toBe(walter());
      const blow = hit(storyId, sarah(), walter(), { back: true });
      expect(blow.spends).toEqual({ personId: sarah(), costs: ["reaction"] });
      play(storyId);
      expect(turn(storyId)).not.toBe(walter());
      // Out of it, his turn's end asks no saving throw of him.
      expect(dice(storyId).slice(was).some((l) => l.dice.check)).toBe(false);
    });

    it("without the Dash action their feet do not take them out of the spikes: they are hurt for the feet they travel, and stay", async () => {
      const storyId = await told(SG, "Flee");
      // "You can't take any action, Bonus Action, or Reaction."
      give(walter(), "Stunned");
      const was = count(storyId);
      play(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[0]!.text).toBe("Walter Brask follows Sarah's command to flee: they spend the turn moving away from Sarah as fast as they can, 30 feet.");
      // 30 feet of movement are 15 feet travelled.
      expect(hurt(lines, walter(), SG)).toBe(3);
      expect(lines[1]!.text).toContain("(1 of 3)");
      expect(lines[4]!.text).toBe(notOut("Walter Brask", SG, 40, 30));
      expect(lines[4]!.dice.lifts).toBeUndefined();
      expect(hp(storyId, walter())).toBe(188);
      expect(on(storyId, walter())).toContain(`within/${SG}`);
    });

    it("through two areas the nearest edge comes first, and each costs its own way", async () => {
      const storyId = await begun({}, true);
      cast(storyId, sam(), SG, [walter()]);
      until(storyId, sarah());
      command(storyId, sarah(), walter(), "Flee");
      until(storyId, callum());
      cast(storyId, callum(), "Web", [walter()]);
      // Nothing holds him as his turn begins in the webs.
      bookDice.d20 = () => 15;
      until(storyId, walter());
      bookDice.d20 = () => 10;
      const was = count(storyId);
      play(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[1]!.text).toBe(takenOut("Walter Brask", "Web", 20));
      expect(hurt(lines, walter(), SG)).toBe(4);
      expect(lines.at(-2)!.text).toBe(takenOut("Walter Brask", SG, 40));
      expect(on(storyId, walter())).toEqual([]);
    });

    it("with feet for the first and not for the second, they are out of the one and stay in the other", async () => {
      const storyId = await begun({}, true);
      cast(storyId, sam(), SG, [walter()]);
      until(storyId, sarah());
      command(storyId, sarah(), walter(), "Flee");
      until(storyId, callum());
      cast(storyId, callum(), "Web", [walter()]);
      bookDice.d20 = () => 15;
      until(storyId, walter());
      bookDice.d20 = () => 10;
      give(walter(), "Stunned");
      const was = count(storyId);
      play(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[1]!.text).toBe(takenOut("Walter Brask", "Web", 20));
      // 10 feet of movement are left: 5 feet travelled in the spikes.
      expect(hurt(lines, walter(), SG)).toBe(1);
      expect(lines[3]!.text).toBe(notOut("Walter Brask", SG, 40, 10));
      expect(on(storyId, walter())).toContain(`within/${SG}`);
      expect(on(storyId, walter())).not.toContain("within/Web");
    });

    describe("of somebody on the player's side", () => {
      /** Walter's spikes around Sam, Callum beside Sam, Walter's word on him, and Sam's turn is on. */
      const fleeing = async (sheets: Sheets = {}): Promise<number> => {
        const storyId = await begun(sheets);
        until(storyId, callum());
        hit(storyId, callum(), sam());
        until(storyId, walter());
        cast(storyId, walter(), SG, [sam()]);
        until(storyId, sam());
        until(storyId, walter());
        command(storyId, walter(), sam(), "Flee");
        until(storyId, sam());
        return storyId;
      };

      it("the blow at their back comes first, and then the way", async () => {
        const storyId = await fleeing();
        expect(hp(storyId, sam())).toBe(196);
        const was = count(storyId);
        next(storyId);
        const lines = dice(storyId).slice(was);
        expect(lines[0]!.text).toBe("Sam Calloway follows Walter Brask's command to flee: they spend the turn moving away from Walter Brask as fast as they can, 60 feet with the Dash action.");
        expect(lines[1]!.dice.attack).toMatchObject({ personId: callum(), targetId: sam(), hit: true, chance: "An Opportunity Attack, as Sam Calloway leaves their reach." });
        expect(lines.slice(2, 6).every((l) => l.dice.book?.type === "damage" && l.dice.book.from === SG)).toBe(true);
        expect(lines[6]!.text).toBe(takenOut("Sam Calloway", SG, 40));
        expect(hp(storyId, sam())).toBe(176);
        expect(on(storyId, sam())).toEqual([]);
        expect(turn(storyId)).not.toBe(sam());
      });

      it("brought down by that blow, they walk nowhere: no spike touches them, and they lie where they stood", async () => {
        const storyId = await fleeing({ sam: { vitals: vitals(8, { deathSaves: true }) } });
        expect(hp(storyId, sam())).toBe(4);
        const was = count(storyId);
        next(storyId);
        const lines = dice(storyId).slice(was);
        expect(lines[1]!.dice.attack).toMatchObject({ personId: callum(), hit: true });
        expect(standingIn(t.world, storyId, sam()).standing.state).not.toBe("up");
        expect(hurt(lines, sam(), SG)).toBe(0);
        expect(lines.some((l) => l.dice.tell?.out && l.dice.lifts)).toBe(false);
        expect(on(storyId, sam())).toContain(`within/${SG}`);
      });

      it("taking it back takes the whole flight back, the blow and the spikes with it", async () => {
        const storyId = await fleeing();
        const was = count(storyId);
        next(storyId);
        // The newest doing is passing the turn, and before it the flight as one.
        expect(linesToTakeBack(t.world, storyId)).toBe(1);
        t.play.takeBackInFight(t.world, storyId);
        expect(turn(storyId)).toBe(sam());
        expect(linesToTakeBack(t.world, storyId)).toBe(7);
        t.play.takeBackInFight(t.world, storyId);
        expect(count(storyId)).toBe(was);
        expect(hp(storyId, sam())).toBe(196);
        expect(on(storyId, sam())).toEqual([`within/${SG}`, "commanded/Command"]);
        expect(obeyedNow(t.world, storyId, sam())).toBe(false);
      });
    });
  });

  describe("an approach", () => {
    /** Sam's spirits about him, his word on Walter a round later, and Walter's turn is on. */
    const called = async (): Promise<number> => {
      const storyId = await begun({}, true);
      cast(storyId, sam(), SPIRITS, []);
      next(storyId);
      until(storyId, sam());
      command(storyId, sam(), walter(), "Approach");
      until(storyId, walter());
      return storyId;
    };

    it("into the spirits about whoever commanded them: the saving throw of whoever enters, once, and they stand in them", async () => {
      const storyId = await called();
      expect(on(storyId, walter())).toEqual(["commanded/Command"]);
      const was = count(storyId);
      play(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[0]!.text).toBe("Walter Brask follows Sam Calloway's command to approach: they move toward Sam Calloway by the shortest way.");
      expect(lines[0]!.dice.spends).toEqual({ personId: walter(), costs: [], feet: 30 });
      expect(lines[0]!.dice.tell).toMatchObject({ obeys: { personId: walter(), word: "Approach" }, into: { personId: walter(), by: sam(), source: SPIRITS } });
      expect(lines[1]!.text).toBe(goesInWords("Walter Brask", "Sam Calloway", SPIRITS, 15, true));
      expect(lines[1]!.dice.gives!.map((g) => g.what)).toEqual(["within", "speed"]);
      expect(lines[2]!.dice.check).toMatchObject({ personId: walter(), ability: "wis", dc: 11, success: false });
      expect(lines[3]!.text).toBe(arrivesWords("Walter Brask", "Sam Calloway"));
      // 3d8 with every die a 2.
      expect(hp(storyId, walter())).toBe(194);
      expect(on(storyId, walter())).toEqual([`within/${SPIRITS}`, `speed/${SPIRITS}`]);
      expect(near(storyId, walter())).toEqual([sam()]);
      // "A creature makes this save only once per turn": the end of the turn in them asks nothing more.
      expect(turn(storyId)).not.toBe(walter());
      expect(lines.filter((l) => l.dice.check)).toHaveLength(1);
    });

    it("a saving throw that succeeds halves it", async () => {
      const storyId = await called();
      bookDice.d20 = () => 15;
      play(storyId);
      expect(hp(storyId, walter())).toBe(197);
      expect(on(storyId, walter())).toContain(`within/${SPIRITS}`);
    });

    it("into the spikes after whoever commanded them: 30 feet of movement, and the damage three times", async () => {
      const storyId = await begun({}, true);
      cast(storyId, sam(), SG, [sarah()]);
      until(storyId, sarah());
      command(storyId, sarah(), walter(), "Approach");
      until(storyId, walter());
      const was = count(storyId);
      play(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[1]!.text).toBe(goesInWords("Walter Brask", "Sarah", SG, 30));
      expect(hurt(lines, walter(), SG)).toBe(3);
      expect(lines[5]!.text).toBe(arrivesWords("Walter Brask", "Sarah"));
      expect(hp(storyId, walter())).toBe(188);
      expect(on(storyId, walter())).toEqual([`within/${SG}`]);
      expect(near(storyId, walter())).toEqual([sarah()]);
    });

    it("into the webs: the saving throw of whoever enters them, and a failure holds them there", async () => {
      const storyId = await begun({}, true);
      cast(storyId, sam(), "Web", [sarah()]);
      // Nothing holds Sarah as her turn begins in the webs.
      bookDice.d20 = () => 15;
      until(storyId, sarah());
      bookDice.d20 = () => 10;
      command(storyId, sarah(), walter(), "Approach");
      until(storyId, walter());
      const was = count(storyId);
      play(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[1]!.text).toBe(goesInWords("Walter Brask", "Sarah", "Web", 10));
      expect(lines[2]!.dice.check).toMatchObject({ personId: walter(), ability: "dex", success: false });
      expect(on(storyId, walter())).toEqual(["within/Web", "restrained/Web"]);
      expect(near(storyId, walter())).toEqual([sarah()]);
    });

    it("out of the spikes they stand in, toward somebody outside them: 30 feet do not take them out, and they do not arrive", async () => {
      const storyId = await told(SG, "Approach");
      const was = count(storyId);
      play(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[0]!.dice.tell).toMatchObject({ out: { personId: walter(), by: sam(), source: SG } });
      expect(hurt(lines, walter(), SG)).toBe(3);
      expect(lines[4]!.text).toBe(notOut("Walter Brask", SG, 40, 30));
      expect(lines[5]!.text).toBe(fallsShortWords("Walter Brask", "Sarah"));
      expect(near(storyId, walter())).toEqual([]);
      expect(on(storyId, walter())).toContain(`within/${SG}`);
      expect(turn(storyId)).not.toBe(walter());
    });

    it("out of the webs they stand in: 20 feet take them out, and they arrive", async () => {
      const storyId = await begun({}, true);
      cast(storyId, sam(), "Web", [walter()]);
      until(storyId, sarah());
      command(storyId, sarah(), walter(), "Approach");
      bookDice.d20 = () => 15;
      until(storyId, walter());
      bookDice.d20 = () => 10;
      const was = count(storyId);
      play(storyId);
      expect(texts(storyId, was).slice(0, 3)).toEqual([
        "Walter Brask follows Sarah's command to approach: they move toward Sarah by the shortest way.",
        takenOut("Walter Brask", "Web", 20),
        arrivesWords("Walter Brask", "Sarah"),
      ]);
      expect(on(storyId, walter())).toEqual([]);
      expect(near(storyId, walter())).toEqual([sarah()]);
    });

    it("with too few feet for the way in they stop at its edge", async () => {
      const storyId = await begun({ walter: { vitals: vitals(200, { speed: 10 }) } }, true);
      cast(storyId, sam(), SG, [sarah()]);
      until(storyId, sarah());
      command(storyId, sarah(), walter(), "Approach");
      until(storyId, walter());
      const was = count(storyId);
      play(storyId);
      expect(texts(storyId, was).slice(0, 3)).toEqual([
        "Walter Brask follows Sarah's command to approach: they move toward Sarah by the shortest way.",
        stopsShort("Walter Brask", "Sarah", SG, 30, 10),
        fallsShortWords("Walter Brask", "Sarah"),
      ]);
      expect(hp(storyId, walter())).toBe(200);
      expect(on(storyId, walter())).toEqual([]);
      expect(near(storyId, walter())).toEqual([]);
    });

    it("with both of them in the same area nothing lies between them: one line, as without an area", async () => {
      const storyId = await begun({}, true);
      cast(storyId, sam(), SG, [walter(), sarah()]);
      until(storyId, sarah());
      command(storyId, sarah(), walter(), "Approach");
      until(storyId, walter());
      const was = count(storyId);
      play(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[0]!.text).toBe("Walter Brask follows Sarah's command to approach: they move up to Sarah by the shortest way, and the turn ends.");
      expect(hurt(lines, walter(), SG)).toBe(0);
      expect(on(storyId, walter())).toEqual([`within/${SG}`]);
      expect(near(storyId, walter())).toEqual([sarah()]);
    });

    it("the player's own character goes into an enemy's spirits as the turn is ended", async () => {
      const storyId = await begun();
      until(storyId, walter());
      cast(storyId, walter(), SPIRITS, []);
      until(storyId, sam());
      until(storyId, walter());
      command(storyId, walter(), sam(), "Approach");
      until(storyId, sam());
      const was = count(storyId);
      next(storyId);
      const lines = dice(storyId).slice(was);
      expect(lines[1]!.text).toBe(goesInWords("Sam Calloway", "Walter Brask", SPIRITS, 15, true));
      expect(lines[2]!.dice.check).toMatchObject({ personId: sam(), ability: "wis", success: false });
      expect(lines[3]!.text).toBe(arrivesWords("Sam Calloway", "Walter Brask"));
      expect(hp(storyId, sam())).toBe(194);
      expect(near(storyId, sam())).toEqual([walter()]);
    });
  });

  describe("with no area on the way", () => {
    it("both moves are one line, as they were", async () => {
      const storyId = await begun({}, true);
      command(storyId, sam(), walter(), "Flee");
      until(storyId, walter());
      const was = count(storyId);
      play(storyId);
      expect(texts(storyId, was)[0]).toBe("Walter Brask follows Sam Calloway's command to flee: they spend the turn moving away from Sam Calloway as fast as they can, 60 feet with the Dash action.");
      expect(dice(storyId)[was]!.dice.tell).not.toHaveProperty("out");
      expect(texts(storyId, was)).toHaveLength(2);
    });
  });
});
