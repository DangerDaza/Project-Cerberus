// Moonbeam (docs/rulebook.md R112): the Constitution saving throw and the damage at the casting, whoever it was cast
// around standing in the beam while it is held, the saving throw and the damage again in one line as each of their
// turns ends there, getting out of it, and moving it with a Magic action on a later turn. Every rule is held against
// the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { areaOf, beginsLabel, endsLabel, hurtsWhy, leavesWords, moveFirst, standsKeeps, steerLater, steerNowhere, steersKeeps, steersWords, tooFar, walkInFeet } from "../../src/shared/rulebook-area.ts";
import { dealtBy, givenWords, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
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

const HURTS = { count: 2, sides: 10, kind: "Radiant", half: true as const };
const WITHIN = { what: "within", until: "minute", out: 5, flat: true, enters: { ability: "con", when: "end", leaves: [], hurts: { ...HURTS, more: 1 }, once: true } };

describe("what the book says", () => {
  it("Moonbeam: the saving throw and the damage when it appears, again for whoever ends a turn there, once a turn, and the move", () => {
    const text = spell("spell:moonbeam");
    expect(text).toContain("A silvery beam of pale light shines down in a 5-foot-radius, 40-foot-high Cylinder centered on a point within range.");
    expect(text).toContain("you can take a Magic action on later turns to move the Cylinder up to 60 feet.");
    expect(text).toContain("When the Cylinder appears, each creature in it makes a Constitution saving throw. On a failed save, a creature takes 2d10 Radiant damage");
    expect(text).toContain("On a successful save, a creature takes half as much damage only.");
    expect(text).toContain("A creature also makes this save when the spell's area moves into its space and when it enters the spell's area or ends its turn there. A creature makes this save only once per turn.");
    expect(text).toContain("The damage increases by 1d10 for each spell slot level above 2.");
    // The beam is no Difficult Terrain: a foot of movement in it costs a foot.
    expect(text).not.toContain("Difficult Terrain");
    expect(SPELL_LEAVES.Moonbeam).toEqual({ on: "fail", leaves: [], stands: [WITHIN], steers: true });
  });

  it("it is 5 feet from the middle of a 5-foot-radius Cylinder to its edge, and 5 feet of movement take somebody out", () => {
    const radius = 5;
    expect(SPELL_LEAVES.Moonbeam!.stands![0]!.out).toBe(radius);
    // A blow by hand reaches 5 feet: whoever stands in the beam is struck from its edge, and nobody goes in to strike.
    expect(walkInFeet(5, 5, true)).toBe(0);
    // In Difficult Terrain the same way would cost twice the feet.
    expect(walkInFeet(20, 5, true)).toBe(15);
    expect(walkInFeet(20, 5)).toBe(10);
  });

  it("half damage is rounded down", () => {
    expect(words("playing-the-game/damage-and-healing/saving-throws-and-damage/half-damage")).toContain("Many saving throw effects deal half damage (round down) to a target when the target succeeds on the saving throw.");
    expect(words("rules-glossary/rules-definitions/round-down")).toContain("Whenever you divide or multiply a number in the game, round down if you end up with a fraction");
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const given = (above = 0): Given[] => givenFrom(SPELL_LEAVES.Moonbeam!.stands!, to, ann, "Moonbeam", undefined, { held: true, dc: 13, above });

  it("what Moonbeam leaves on whoever it was cast around: where they stand, the saving throw, its damage and the way out", () => {
    const [g] = given();
    expect(g).toMatchObject({ what: "within", personId: bo, by: ann, source: "Moonbeam", until: "minute", out: 5, flat: true, spell: "Moonbeam" });
    expect(g!.enters).toEqual({ ability: "con", dc: 13, then: [], when: "end", hurts: HURTS, once: true });
    expect(givenWords(g!)).toBe("Bo stands in the beam while Moonbeam is held: a Constitution saving throw against 13 as each of their turns ends there, for 2d10 Radiant damage or half as much, and 5 feet of movement to get out.");
    expect(givenShort(g!)).toBe("in the beam");
    expect(areaOf("Moonbeam")).toBe("the beam");
  });

  it("a higher spell slot adds a d10 for each level above 2", () => {
    expect(given(1)[0]!.enters!.hurts).toEqual({ ...HURTS, count: 3 });
    expect(given(3)[0]!.enters!.hurts).toEqual({ ...HURTS, count: 5 });
  });

  it("the form says it before the spell is cast", () => {
    const said = spellKeeps("Moonbeam", "Ann", true);
    expect(said).toBe(`${standsKeeps("Moonbeam", "Constitution", 5, true, HURTS)} ${steersKeeps("Moonbeam")}`);
    expect(said).toContain("Whoever it is cast around stands in the beam while Moonbeam is held, and makes the Constitution saving throw again as each of their turns ends there, for the spell's damage again or half of it on a success. Getting out takes 5 feet of movement.");
    expect(said).toContain("On a later turn, casting Moonbeam again from the fight's screen moves the beam for a Magic action: it is on whoever is pressed then, and whoever it moves onto makes the saving throw.");
    // Grease, which deals no damage, says what it said.
    expect(standsKeeps("Grease", "Dexterity", 10, false)).toBe("Whoever it is cast around stands in the grease for a minute, and makes the Dexterity saving throw again as each of their turns ends there. Getting out takes 10 feet of movement.");
  });

  it("it lasts a minute of the fight at most: ten rounds on, as its caster's turn comes round", () => {
    const start: LastingLine = { fight: { type: "start", round: 1, turn: ann, fighters: [{ personId: ann }, { personId: bo }] } } as never;
    const turn = (who: number, round: number): LastingLine => ({ fight: { type: "turn", round, turn: who, skipped: [] } }) as never;
    const lines: LastingLine[] = [start, { gives: given() }];
    for (let round = 1; round <= 10; round++) lines.push(turn(bo, round), turn(ann, round + 1));
    expect(lastingOf(lines.slice(0, -1)).map((g) => g.what)).toEqual(["within"]);
    expect(lastingOf(lines).map((g) => g.what)).toEqual([]);
  });

  it("its lines: a way out that costs a foot for a foot, the damage, and the move", () => {
    expect(leavesWords("Bo", "Moonbeam", 5, false, true)).toBe("Bo gets out of the beam: 5 feet of movement.");
    expect(leavesWords("Bo", "Grease", 10, false)).toBe("Bo gets out of the grease: 10 feet of movement, since every foot there costs 1 extra.");
    expect(tooFar("Bo", "Moonbeam", 5, 0, true, true)).toBe("Getting out of the beam takes 5 feet of movement, and Bo has 0 left this turn. The Dash action gives more.");
    expect(moveFirst("Bo", "Moonbeam", 5, true)).toBe('Bo stands in the beam. Get out first: "Leave the beam" on the fight\'s screen takes 5 feet of movement.');
    expect(hurtsWhy("Moonbeam", [3, 8], 10, "Radiant")).toBe("Moonbeam: 2d10 Radiant damage, 3 + 8 = 11.");
    expect(hurtsWhy("Moonbeam", [3, 8], 10, "Radiant", 5)).toBe("Moonbeam: 2d10 Radiant damage, 3 + 8 = 11, and half of it after a saving throw that succeeded: 5.");
    expect(steersWords("Moonbeam", ["Cy"], [], ["Bo"])).toBe("The beam moves onto Cy. Bo stands in it no more.");
    expect(steersWords("Moonbeam", ["Cy", "Di"], ["Bo"], [])).toBe("The beam moves onto Cy and Di. Bo stands in it still, and makes no saving throw for the move.");
    expect(steerLater("Ann", "Moonbeam")).toBe('Ann cast Moonbeam this turn, and the beam moves "on later turns". Wait for their next turn.');
    expect(steerNowhere("Moonbeam", ["Bo"])).toBe("The beam is on Bo already. Say who it moves onto.");
    expect(steerNowhere("Moonbeam", [])).toBe("Say who the beam moves onto.");
  });

  it("the damage an area deals as a turn ends there is its caster's: a charm that ends when they damage whoever it holds ends", () => {
    const line = { check: { personId: bo, due: { by: ann } }, book: { type: "damage", personId: bo, taken: 4 } } as LastingLine;
    expect(dealtBy(line)).toBe(ann);
    // A saving throw of a turn's end that deals no damage has no dealer.
    expect(dealtBy({ check: { personId: bo, due: { by: ann } } } as LastingLine)).toBeUndefined();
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
  /** The saving throws somebody's turns ended with in the beam. */
  const ends = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.check?.due && d.dice.check.personId === who ? [d.dice] : []));

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const sling = { name: "Sling", reach: "ranged" as const, span: "range 30/120 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Moonbeam", "Entangle", "Grease"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit. The spell save DC is 11
   * (8 + 3 + 0), and nobody adds anything to a Constitution saving throw: a 10 fails, an 11 succeeds. Every other die is a 2, so
   * Moonbeam's 2d10 come to 4, and half of that is 2.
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
  /** Sam's Moonbeam on whoever is named, and it is still Sam's turn. Everybody rolls a 10 at the casting and fails: 4 Radiant damage. */
  const moonlit = async (who: () => number[], his: Record<string, unknown> = {}, hers: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await begun(his, hers);
    cast(storyId, sam(), "Moonbeam", who());
    return storyId;
  };
  /** The d20 comes up as these, one after the other, and then as the last of them. */
  const d20s = (...rolls: number[]): void => {
    const queue = [...rolls];
    bookDice.d20 = () => (queue.length > 1 ? queue.shift()! : queue[0]!);
  };
  /** And every other die. */
  const dies = (...rolls: number[]): void => {
    const queue = [...rolls];
    bookDice.die = () => (queue.length > 1 ? queue.shift()! : queue[0]!);
  };
  const begins = (storyId: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.label === beginsLabel("Moonbeam") ? [d.dice] : []));

  describe("the casting", () => {
    it("everybody in the beam as it appears makes the Constitution saving throw for its damage, and stands in it whatever that came to", async () => {
      const storyId = await begun();
      // Sarah's d20 is a 10, which fails against 11; Walter Brask's an 11, which succeeds.
      d20s(10, 11);
      const made = cast(storyId, sam(), "Moonbeam", [sarah(), walter()]);
      expect(made.cast!.results.map((r) => r.save?.success)).toEqual([false, true]);
      expect(made.cast!.results.every((r) => r.save?.ability === "con")).toBe(true);
      // 2d10 come to 4: all of it on a failed saving throw, half on a successful one.
      expect(hp(storyId, sarah())).toBe(56);
      expect(hp(storyId, walter())).toBe(198);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(held(storyId, walter())[0]).toMatchObject({ what: "within", by: sam(), source: "Moonbeam", spell: "Moonbeam", until: "minute", out: 5, flat: true });
      expect(held(storyId, walter())[0]!.enters).toEqual({ ability: "con", dc: 11, then: [], when: "end", hurts: HURTS, once: true });
      expect(made.cast!.own).toContain("Sarah and Walter Brask stand in the beam: a Constitution saving throw as each of their turns ends there.");
      // Its caster, who was not named, stands outside it.
      expect(held(storyId, sam())).toEqual([]);
      expect(holding(storyId, sam())).toBe("Moonbeam");
    });

    it("cast with a level 3 spell slot, the beam deals 3d10 at the casting and from then on", async () => {
      const storyId = await begun();
      cast(storyId, sam(), "Moonbeam", [walter()], { slot: 3 });
      expect(hp(storyId, walter())).toBe(194);
      expect(held(storyId, walter())[0]!.enters!.hurts).toEqual({ ...HURTS, count: 3 });
      until(storyId, walter());
      next(storyId);
      expect(ends(storyId, walter())[0]!.book).toMatchObject({ type: "damage", amount: 6, kind: "Radiant" });
      expect(hp(storyId, walter())).toBe(188);
    });

    it("outside a fight the saving throw is made at the casting, nothing is kept, and it is rolled again by hand as before", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam(), "Moonbeam", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ ability: "con", success: false });
      expect(made.gives ?? []).toEqual([]);
      expect(lastingNow(t.world, storyId)).toEqual([]);
      const again = cast(storyId, sam(), "Moonbeam", [walter()], { again: true });
      expect(again.cast).toMatchObject({ how: "again" });
      expect(again.cast!.results[0]!.save).toMatchObject({ ability: "con", success: false });
      expect(again.gives ?? []).toEqual([]);
      expect(hp(storyId, walter())).toBe(192);
    });
  });

  describe("as a turn ends there", () => {
    it("they make the saving throw again before the turn passes, and a failed one deals the 2d10 in the same line", async () => {
      const storyId = await moonlit(() => [sarah()]);
      expect(hp(storyId, sarah())).toBe(56);
      next(storyId);
      expect(ends(storyId, sarah())).toHaveLength(0);
      next(storyId);
      expect(turn(storyId)).toBe(walter());
      const rolls = ends(storyId, sarah());
      expect(rolls).toHaveLength(1);
      const roll = rolls[0]!;
      expect(roll.label).toBe(endsLabel("Moonbeam"));
      expect(roll.label).toBe("Moonbeam, as their turn ends in the beam");
      expect(roll.check).toMatchObject({ kind: "save", ability: "con", dc: 11, success: false, due: { by: sam(), source: "Moonbeam" } });
      expect(roll.book).toMatchObject({ type: "damage", personId: sarah(), amount: 4, kind: "Radiant", taken: 4, from: "Moonbeam" });
      expect(roll.stood).toMatchObject({ before: { hp: 56 }, after: { hp: 52 } });
      expect(roll.check!.because).toEqual(["Moonbeam: 2d10 Radiant damage, 2 + 2 = 4.", "Sarah takes 4 Radiant damage from Moonbeam and is hurt."]);
      expect(hp(storyId, sarah())).toBe(52);
      // It holds nobody: she stands in the beam still, with nothing else on her.
      expect(roll.gives ?? []).toEqual([]);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      // One line, the narrator's too, written before the turn passed.
      const lines = dice(storyId);
      expect(lines.at(-2)!.dice).toEqual(roll);
      expect(lines.at(-2)!.text).toBe("Saving throw for Sarah, Constitution, against: Moonbeam, as their turn ends in the beam. Difficulty: 11. d20 rolled 10, total 10. Failed. Sarah takes Radiant damage: a light hurt. Sarah is now hurt.");
      expect(lines.at(-1)!.dice.fight).toMatchObject({ type: "turn", turn: walter() });
    });

    it("a successful one deals half as much, rounded down", async () => {
      const storyId = await moonlit(() => [sarah()]);
      bookDice.d20 = () => 11;
      // A 2 and a 3 come to 5, and half of that is 2.
      dies(2, 3, 2);
      next(storyId);
      next(storyId);
      const roll = ends(storyId, sarah())[0]!;
      expect(roll.check).toMatchObject({ success: true });
      expect(roll.book).toMatchObject({ type: "damage", amount: 2, taken: 2, kind: "Radiant" });
      expect(roll.check!.because).toEqual(["Moonbeam: 2d10 Radiant damage, 2 + 3 = 5, and half of it after a saving throw that succeeded: 2.", "Sarah takes 2 Radiant damage from Moonbeam and is hurt."]);
      expect(hp(storyId, sarah())).toBe(54);
      expect(whats(storyId, sarah())).toEqual(["within"]);
    });

    it("every turn that ends there asks it again, and nobody makes one as a turn begins", async () => {
      const storyId = await moonlit(() => [sarah(), walter()]);
      for (let n = 0; n < 6; n++) next(storyId);
      expect(turn(storyId)).toBe(sam());
      expect(ends(storyId, sarah())).toHaveLength(2);
      expect(ends(storyId, walter())).toHaveLength(2);
      expect(begins(storyId)).toHaveLength(0);
      // The casting's 4, and 4 more as each of two turns ended.
      expect(hp(storyId, sarah())).toBe(48);
      expect(hp(storyId, walter())).toBe(188);
    });

    it("whoever got out makes none", async () => {
      const storyId = await moonlit(() => [sarah()]);
      next(storyId);
      leave(storyId, sarah());
      next(storyId);
      expect(ends(storyId, sarah())).toHaveLength(0);
      expect(hp(storyId, sarah())).toBe(56);
    });

    it("its caster, who stands outside it, makes none", async () => {
      const storyId = await moonlit(() => [walter()]);
      next(storyId);
      expect(ends(storyId, sam())).toHaveLength(0);
      expect(hp(storyId, sam())).toBe(60);
    });

    it("only once per turn: whoever made it at the casting in their own turn makes none as that turn ends", async () => {
      const storyId = await begun();
      // Sam brings the beam down on himself and Walter Brask: his saving throw of this turn is the casting's.
      cast(storyId, sam(), "Moonbeam", [sam(), walter()]);
      expect(hp(storyId, sam())).toBe(56);
      expect(holding(storyId, sam())).toBe("Moonbeam");
      next(storyId);
      expect(ends(storyId, sam())).toHaveLength(0);
      expect(hp(storyId, sam())).toBe(56);
      // His next turn ends there too, and that is another turn.
      until(storyId, sam());
      next(storyId);
      expect(ends(storyId, sam())).toHaveLength(1);
      expect(hp(storyId, sam())).toBe(52);
    });

    it("Resistance to its damage halves what gets through", async () => {
      const storyId = await moonlit(() => [walter()], { vitals: vitals(200, { resist: ["Radiant"] }) });
      expect(hp(storyId, walter())).toBe(198);
      until(storyId, walter());
      next(storyId);
      const roll = ends(storyId, walter())[0]!;
      expect(roll.book).toMatchObject({ type: "damage", amount: 4, taken: 2, kind: "Radiant" });
      expect(roll.check!.because).toEqual(["Moonbeam: 2d10 Radiant damage, 2 + 2 = 4.", "Walter Brask takes 2 Radiant damage from Moonbeam and is hurt.", "Resists Radiant damage: halved."]);
      expect(hp(storyId, walter())).toBe(196);
    });

    it("hurt while they hold a spell, they make the saving throw for their Concentration in the same line", async () => {
      const faith = { casting: { ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [{ name: "Shield of Faith", per: 0, asLevel: 0 }] } };
      const storyId = await moonlit(() => [sarah()], {}, faith);
      next(storyId);
      cast(storyId, sarah(), "Shield of Faith", [sarah()]);
      expect(holding(storyId, sarah())).toBe("Shield of Faith");
      // Her saving throw against the beam is a 10, which fails; the one for her Concentration a 9 against 10, which fails too.
      d20s(10, 9);
      next(storyId);
      const line = dice(storyId).at(-2)!;
      expect(line.dice.check).toMatchObject({ personId: sarah(), success: false });
      expect(line.dice.held).toMatchObject({ personId: sarah(), spell: "Shield of Faith", kept: false, dc: 10 });
      expect(line.dice.check!.because.at(-1)).toBe("Sarah loses concentration on Shield of Faith. It ends.");
      expect(line.text).toContain("Sarah is now hurt. Sarah loses concentration on Shield of Faith. It ends.");
      expect(holding(storyId, sarah())).toBe("");
    });

    it("it brings down whoever it takes the last Hit Points of, and the dead make no saving throw", async () => {
      const storyId = await moonlit(() => [walter()], { vitals: vitals(5) });
      expect(hp(storyId, walter())).toBe(1);
      until(storyId, walter());
      next(storyId);
      const roll = ends(storyId, walter())[0]!;
      expect(roll.stood).toMatchObject({ before: { hp: 1, state: "up" }, after: { hp: 0, state: "dead" } });
      expect(roll.check!.because.at(-1)).toBe("Walter Brask takes 4 Radiant damage from Moonbeam and dies.");
      expect(standingIn(t.world, storyId, walter()).standing.state).toBe("dead");
      if (fightNow(t.world, storyId)) for (let n = 0; n < 3; n++) next(storyId);
      expect(ends(storyId, walter())).toHaveLength(1);
    });

    it("Take it back takes the turn's end back first, and the saving throw is not rolled a second time when the turn passes again", async () => {
      const storyId = await moonlit(() => [sarah()]);
      next(storyId);
      next(storyId);
      expect(turn(storyId)).toBe(walter());
      expect(hp(storyId, sarah())).toBe(52);
      expect(linesToTakeBack(t.world, storyId)).toBe(1);
      t.play.undo(t.world, storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(ends(storyId, sarah())).toHaveLength(1);
      next(storyId);
      expect(turn(storyId)).toBe(walter());
      expect(ends(storyId, sarah())).toHaveLength(1);
      expect(hp(storyId, sarah())).toBe(52);
    });

    it("its die thrown again with Heroic Inspiration makes the same line again: the dice of the damage stand, and a success halves them", async () => {
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await begun({}, human);
      cast(storyId, sam(), "Moonbeam", [sarah()]);
      const before = hp(storyId, sarah());
      // The beam's dice as her turn ends: a 3 and a 6.
      dies(3, 6);
      next(storyId);
      next(storyId);
      expect(hp(storyId, sarah())).toBe(before - 9);
      // The failed saving throw can still be mended, so the turn waits for her.
      const hers = inspireView(t.world, storyId).find((v) => v.personId === sarah());
      expect(hers).toBeDefined();
      bookDice.d20 = () => 11;
      dies(1);
      throwAgain(t.world, storyId, { messageId: hers!.messageId, at: hers!.dice[0]!.at }, quiet);
      const again = ends(storyId, sarah());
      expect(again).toHaveLength(1);
      expect(again[0]!.check).toMatchObject({ kind: "save", ability: "con", dc: 11, success: true, due: { by: sam(), source: "Moonbeam" } });
      expect(again[0]!.inspired).toMatchObject({ personId: sarah(), was: 10, now: 11 });
      // The same 3 and 6, and half of 9 is 4.
      expect(again[0]!.check!.because).toContain("Moonbeam: 2d10 Radiant damage, 3 + 6 = 9, and half of it after a saving throw that succeeded: 4.");
      expect(again[0]!.book).toMatchObject({ type: "damage", amount: 4, taken: 4 });
      expect(hp(storyId, sarah())).toBe(before - 4);
    });

    it("when its caster holds another spell the beam is gone, and asks nothing", async () => {
      const storyId = await moonlit(() => [sarah()]);
      for (let n = 0; n < 3; n++) next(storyId);
      expect(turn(storyId)).toBe(sam());
      expect(ends(storyId, sarah())).toHaveLength(1);
      cast(storyId, sam(), "Entangle", [walter()]);
      expect(holding(storyId, sam())).toBe("Entangle");
      expect(held(storyId, sarah())).toEqual([]);
      next(storyId);
      next(storyId);
      expect(ends(storyId, sarah())).toHaveLength(1);
    });

    it("a minute on, the beam is gone and asks nothing", async () => {
      const storyId = await moonlit(() => [sarah()]);
      bookDice.d20 = () => 11;
      // Ten rounds: Sam's turn of round 11 ends it.
      for (let n = 0; n < 30; n++) next(storyId);
      expect(fightNow(t.world, storyId)!.round).toBe(11);
      expect(turn(storyId)).toBe(sam());
      expect(held(storyId, sarah())).toEqual([]);
      const before = ends(storyId, sarah()).length;
      expect(before).toBe(10);
      next(storyId);
      next(storyId);
      expect(ends(storyId, sarah())).toHaveLength(before);
    });
  });

  describe("getting out, and from inside", () => {
    /** Sarah stands in Sam's beam, and it is her turn. */
    const there = async (hers: Record<string, unknown> = {}): Promise<number> => {
      const storyId = await begun({}, hers);
      cast(storyId, sam(), "Moonbeam", [sarah()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(whats(storyId, sarah())).toEqual(["within"]);
      return storyId;
    };

    it("costs 5 feet of movement, a foot for a foot, and they stand in the beam no longer", async () => {
      const storyId = await there();
      const made = leave(storyId, sarah());
      expect(made.tell).toMatchObject({ says: "Sarah gets out of the beam: 5 feet of movement.", out: { personId: sarah(), by: sam(), source: "Moonbeam" } });
      expect(made.spends).toEqual({ personId: sarah(), costs: [], feet: 5 });
      expect(made.lifts).toEqual([{ personId: sarah(), by: sam(), source: "Moonbeam" }]);
      expect(held(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah())).toMatchObject({ feet: 5, actions: 1 });
    });

    it("whoever cannot move stays in it", async () => {
      const storyId = await there();
      // Walter Brask takes hold of her in his turn: Grappled, her Speed is 0.
      until(storyId, walter());
      bookDice.d20 = () => 2;
      grab(t.world, storyId, { personId: walter(), targetId: sarah(), does: "grapple" }, quiet);
      bookDice.d20 = () => 11;
      until(storyId, sarah());
      expect(whats(storyId, sarah())).toContain("within");
      expect(() => leave(storyId, sarah())).toThrow("Grappled: Sarah cannot move, and stays in the beam.");
    });

    it("nobody walks up to strike from inside it, and a move told to the narrator waits", async () => {
      const storyId = await there();
      expect(() => hit(storyId, sarah(), walter())).toThrow('Sarah stands in the beam, and Walter Brask is not within their reach. Get out first ("Leave the beam", 5 feet of movement)');
      await expect(tellInFight(t.app, t.world, storyId, { text: "Sarah gets behind the cart" }, quiet)).rejects.toThrow("Get out first");
      leave(storyId, sarah());
      expect(hit(storyId, sarah(), walter()).attack!.hit).toBe(true);
    });

    it("a move the player's own character tells from inside it waits until they are out, in words without Difficult Terrain", async () => {
      const storyId = await begun({ casting: casting() });
      until(storyId, walter());
      cast(storyId, walter(), "Moonbeam", [sam()]);
      next(storyId);
      expect(turn(storyId)).toBe(sam());
      await expect(tellInFight(t.app, t.world, storyId, { text: "I get behind the cart" }, quiet)).rejects.toThrow('Sam Calloway stands in the beam. Get out first: "Leave the beam" on the fight\'s screen takes 5 feet of movement.');
    });

    it("nobody goes into the beam to strike somebody in it: a blow by hand reaches them from its edge", async () => {
      const storyId = await moonlit(() => [walter()]);
      next(storyId);
      const blow = hit(storyId, sarah(), walter());
      expect(blow.attack).toMatchObject({ personId: sarah(), targetId: walter(), hit: true });
      expect(dice(storyId).some((d) => d.dice.tell?.into)).toBe(false);
      expect(held(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah()).feet).toBe(0);
      // And her turn ends outside it.
      next(storyId);
      expect(ends(storyId, sarah())).toHaveLength(0);
    });
  });

  describe("moving the beam", () => {
    it("it does not move in the turn it was cast in", async () => {
      const storyId = await moonlit(() => [sarah()]);
      expect(() => cast(storyId, sam(), "Moonbeam", [walter()], { again: true })).toThrow('Sam Calloway cast Moonbeam this turn, and the beam moves "on later turns". Wait for their next turn.');
    });

    /** Sam's beam is on Sarah, a round has gone by, and it is Sam's turn again. */
    const later = async (more: Record<string, unknown> = {}): Promise<number> => {
      const storyId = await begun();
      cast(storyId, sam(), "Moonbeam", [sarah()], more);
      // Everybody saves meanwhile.
      bookDice.d20 = () => 11;
      for (let n = 0; n < 3; n++) next(storyId);
      bookDice.d20 = () => 10;
      expect(turn(storyId)).toBe(sam());
      expect(whats(storyId, sarah())).toEqual(["within"]);
      return storyId;
    };

    it("on a later turn it takes the Magic action: whoever it moves onto makes the saving throw and stands in it, and whoever it left stands in it no more", async () => {
      const storyId = await later();
      const made = cast(storyId, sam(), "Moonbeam", [walter()], { again: true });
      expect(made.cast).toMatchObject({ how: "again", spell: "Moonbeam" });
      expect(made.spends).toEqual({ personId: sam(), costs: ["magic"] });
      expect(left(storyId, sam())).toMatchObject({ actions: 0, magic: true });
      expect(made.cast!.results).toHaveLength(1);
      expect(made.cast!.results[0]).toMatchObject({ targetId: walter(), save: { ability: "con", success: false } });
      expect(hp(storyId, walter())).toBe(196);
      expect(made.lifts).toEqual([{ personId: sarah(), what: "within", by: sam(), source: "Moonbeam" }]);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(held(storyId, walter())[0]!.enters).toEqual({ ability: "con", dc: 11, then: [], when: "end", hurts: HURTS, once: true });
      expect(made.cast!.steered).toBe("The beam moves onto Walter Brask. Sarah stands in it no more.");
      // The narrator's line says it too.
      expect(last(storyId).text).toContain("Spell. Sam Calloway moves Moonbeam, cast before. The beam moves onto Walter Brask. Sarah stands in it no more. Saving throw for Walter Brask, Constitution, against Moonbeam:");
      // No spell slot is spent on it, and Sam holds it still.
      expect(made.cast!.slot).toBe(2);
      expect(holding(storyId, sam())).toBe("Moonbeam");
      // Sarah's turn ends outside it; Walter Brask's in it.
      next(storyId);
      next(storyId);
      next(storyId);
      expect(ends(storyId, sarah())).toHaveLength(1);
      expect(ends(storyId, walter())).toHaveLength(1);
    });

    it("moved, it is the same spell still: its minute goes on from the casting, and ten rounds after that the beam is gone", async () => {
      const storyId = await later();
      const made = cast(storyId, sam(), "Moonbeam", [walter()], { again: true });
      expect(made.gives).toMatchObject([{ what: "within", personId: walter(), until: "minute", joins: sarah() }]);
      bookDice.d20 = () => 11;
      const at = (): [number, number] => [fightNow(t.world, storyId)!.round, turn(storyId)];
      for (let n = 0; n < 40 && !(at()[0] === 10 && at()[1] === walter()); n++) next(storyId);
      expect(at()).toEqual([10, walter()]);
      expect(whats(storyId, walter())).toEqual(["within"]);
      next(storyId);
      expect(at()).toEqual([11, sam()]);
      expect(held(storyId, walter())).toEqual([]);
    });

    it("whoever it stood on and is named again stays in it, with no saving throw for the move", async () => {
      const storyId = await later();
      const before = hp(storyId, sarah());
      const made = cast(storyId, sam(), "Moonbeam", [sarah(), walter()], { again: true });
      expect(made.cast!.results.map((r) => r.targetId)).toEqual([walter()]);
      expect(made.lifts ?? []).toEqual([]);
      expect(made.cast!.steered).toBe("The beam moves onto Walter Brask. Sarah stands in it still, and makes no saving throw for the move.");
      expect(hp(storyId, sarah())).toBe(before);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(whats(storyId, walter())).toEqual(["within"]);
    });

    it("a move that names nobody new is none, and costs nothing", async () => {
      const storyId = await later();
      expect(() => cast(storyId, sam(), "Moonbeam", [sarah()], { again: true })).toThrow("The beam is on Sarah already. Say who it moves onto.");
      expect(() => cast(storyId, sam(), "Moonbeam", [], { again: true })).toThrow("Say who the beam moves onto.");
      expect(left(storyId, sam())).toMatchObject({ actions: 1 });
    });

    it("it deals the dice of the spell slot it was cast with", async () => {
      const storyId = await later({ slot: 3 });
      cast(storyId, sam(), "Moonbeam", [walter()], { again: true });
      // 3d10 come to 6.
      expect(hp(storyId, walter())).toBe(194);
      expect(held(storyId, walter())[0]!.enters!.hurts).toEqual({ ...HURTS, count: 3 });
    });

    it("with no action left the beam stays where it is", async () => {
      const storyId = await later();
      hit(storyId, sam(), walter());
      expect(() => cast(storyId, sam(), "Moonbeam", [walter()], { again: true })).toThrow();
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(whats(storyId, walter())).toEqual([]);
    });

    it("once its caster holds it no longer there is nothing to move", async () => {
      const storyId = await later();
      cast(storyId, sam(), "Entangle", [walter()]);
      until(storyId, sam());
      expect(() => cast(storyId, sam(), "Moonbeam", [walter()], { again: true })).toThrow("Sam Calloway is no longer concentrating on Moonbeam, so it has ended. It has to be cast again.");
    });

    it("whoever it moves onto in its caster's turn makes the saving throw again as their own turn ends there", async () => {
      const storyId = await later();
      cast(storyId, sam(), "Moonbeam", [walter()], { again: true });
      until(storyId, walter());
      next(storyId);
      expect(ends(storyId, walter())).toHaveLength(1);
      // 4 for the move, 4 as his turn ended.
      expect(hp(storyId, walter())).toBe(192);
    });
  });

  describe("an enemy the app plays", () => {
    const outLines = (storyId: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.tell?.out ? [d.dice] : []));
    const blows = (storyId: number, by: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.attack?.personId === by ? [d.dice] : []));

    it("with nobody within their reach they get out for 5 feet, walk up and strike, and make no saving throw as that turn ends", async () => {
      const storyId = await moonlit(() => [walter()]);
      until(storyId, walter());
      play(storyId);
      expect(outLines(storyId)).toHaveLength(1);
      expect(outLines(storyId)[0]).toMatchObject({ tell: { says: "Walter Brask gets out of the beam: 5 feet of movement." }, spends: { personId: walter(), costs: [], feet: 5 } });
      expect(blows(storyId, walter()).length).toBeGreaterThan(0);
      expect(ends(storyId, walter())).toHaveLength(0);
      expect(held(storyId, walter())).toEqual([]);
      expect(turn(storyId)).toBe(sam());
    });

    it("with somebody within their reach they strike from where they stand, and make the saving throw as the turn ends", async () => {
      const storyId = await moonlit(() => [walter()]);
      next(storyId);
      hit(storyId, sarah(), walter());
      next(storyId);
      play(storyId);
      expect(outLines(storyId)).toHaveLength(0);
      expect(blows(storyId, walter()).every((b) => b.attack!.targetId === sarah())).toBe(true);
      expect(ends(storyId, walter())).toHaveLength(1);
      expect(ends(storyId, walter())[0]!.book).toMatchObject({ type: "damage", personId: walter(), amount: 4 });
      expect(whats(storyId, walter())).toEqual(["within"]);
    });
  });
});
