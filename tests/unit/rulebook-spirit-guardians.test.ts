// Spirit Guardians (docs/rulebook.md R113): an area around its caster. Nobody makes the saving throw at the casting;
// whoever it is cast around stands in the spirits with their Speed halved and makes the Wisdom saving throw, with
// its damage in the same line, as each of their turns ends there; an enemy who comes at the caster with a blow by
// hand, and an enemy the caster walks up to, makes it at once, once a turn. Every rule is held against the rule
// book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { AROUND_STEP, areaOf, aroundKeeps, comesOverWords, endsLabel, entersLabel, goesInWords, hurtsWhy, leavesWords, noAgain, slowsWords, standsWords, tooFar, tooFarIn, walkFirst, walkInFeet } from "../../src/shared/rulebook-area.ts";
import { dealtBy, givenWords, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { reachInside, waysIn } from "../../src/server/rulebook/area.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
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

const HURTS = { count: 3, sides: 8, kind: "Radiant", half: true as const };
const ASKS = { ability: "wis", when: "end", leaves: [], hurts: { ...HURTS, more: 1 }, once: true };
const WITHIN = { what: "within", until: "fight", out: 15, flat: true, around: true, enters: ASKS };
const SLOWS = { what: "speed", until: "fight", amount: "half" };
const SG = "Spirit Guardians";

describe("what the book says", () => {
  it("Spirit Guardians: an Emanation around its caster, Speed halved in it, and the saving throw for whoever enters it or ends a turn there, once a turn", () => {
    const text = spell("spell:spirit-guardians");
    expect(text).toContain("Protective spirits flit around you in a 15-foot Emanation for the duration.");
    expect(text).toContain("When you cast this spell, you can designate creatures to be unaffected by it.");
    expect(text).toContain("Any other creature's Speed is halved in the Emanation, and whenever the Emanation enters a creature's space and whenever a creature enters the Emanation or ends its turn there, the creature must make a Wisdom saving throw.");
    expect(text).toContain("On a failed save, the creature takes 3d8 Radiant damage (if you are good or neutral) or 3d8 Necrotic damage (if you are evil). On a successful save, the creature takes half as much damage. A creature makes this save only once per turn.");
    expect(text).toContain("The damage increases by 1d8 for each spell slot level above 3.");
    // Nothing in it asks the saving throw as it is cast, where Moonbeam's own text does.
    expect(text).not.toContain("When you cast this spell, each creature");
    expect(spell("spell:moonbeam")).toContain("When the Cylinder appears, each creature in it makes a Constitution saving throw.");
    // And the spirits are no Difficult Terrain: a foot of movement in them costs a foot.
    expect(text).not.toContain("Difficult Terrain");
    expect(SPELL_LEAVES[SG]).toEqual({ on: "target", area: true, leaves: [WITHIN, SLOWS] });
  });

  it("an Emanation moves with whoever it is around, who is not in it", () => {
    const text = words("rules-glossary/rules-definitions/emanation-area-of-effect");
    expect(text).toContain("An Emanation is an area of effect that extends in straight lines from a creature or an object in all directions.");
    expect(text).toContain("An Emanation moves with the creature or object that is its origin unless it is an instantaneous or a stationary effect.");
    expect(text).toContain("An Emanation's origin (creature or object) isn't included in the area of effect unless its creator decides otherwise.");
  });

  it("it is 15 feet from its caster to its edge: a blow that reaches 5 feet walks 15 feet in to strike the caster, one that reaches 10 walks 10", () => {
    const radius = 15;
    expect(SPELL_LEAVES[SG]!.leaves[0]!.out).toBe(radius);
    // Whoever stands in the spirits is somewhere between their caster and the edge; the caster is a step further in.
    expect(AROUND_STEP).toBe(5);
    expect(walkInFeet(radius + AROUND_STEP, 5, true)).toBe(15);
    expect(walkInFeet(radius + AROUND_STEP, 10, true)).toBe(10);
    // For somebody who stands in them, not their caster, it is 5 feet less.
    expect(walkInFeet(radius, 5, true)).toBe(10);
  });

  it("half of a Speed and half of the damage are rounded down", () => {
    expect(words("rules-glossary/rules-definitions/round-down")).toContain("Whenever you divide or multiply a number in the game, round down if you end up with a fraction");
    expect(words("playing-the-game/damage-and-healing/saving-throws-and-damage/half-damage")).toContain("Many saving throw effects deal half damage (round down) to a target when the target succeeds on the saving throw.");
    const slow = (speed: number): number => givenFrom([SLOWS as never], { personId: 2, who: "Bo", speed }, 1, SG, undefined, { held: true })[0]!.amount!;
    expect(30 + slow(30)).toBe(15);
    // Half of 25 is 12, not 13.
    expect(25 + slow(25)).toBe(12);
    expect(35 + slow(35)).toBe(17);
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const given = (above = 0): Given[] => givenFrom(SPELL_LEAVES[SG]!.leaves, to, ann, SG, undefined, { held: true, dc: 13, above });

  it("what it leaves on whoever it was cast around: where they stand, the saving throw with its damage, the way out, and half their Speed", () => {
    const [g, s] = given();
    expect(g).toMatchObject({ what: "within", personId: bo, by: ann, source: SG, until: "fight", out: 15, flat: true, around: true, spell: SG });
    expect(g!.enters).toEqual({ ability: "wis", dc: 13, then: [], when: "end", hurts: HURTS, once: true });
    expect(givenWords(g!)).toBe("Bo stands in the spirits while Spirit Guardians is held: a Wisdom saving throw against 13 as each of their turns ends there, for 3d8 Radiant damage or half as much, and 15 feet of movement to get out.");
    expect(givenShort(g!)).toBe("in the spirits");
    expect(areaOf(SG)).toBe("the spirits");
    expect(s).toMatchObject({ what: "speed", personId: bo, by: ann, source: SG, amount: -15, spell: SG });
  });

  it("what its caster has: the spirits around them, with what they ask of whoever comes in", () => {
    const around = SPELL_LEAVES[SG]!.leaves[0]!;
    const [e] = givenFrom([{ ...around, what: "emanates", out: (around.out ?? 0) + AROUND_STEP }], { personId: ann, who: "Ann", speed: 0 }, ann, SG, undefined, { held: true, dc: 13 });
    expect(e).toMatchObject({ what: "emanates", personId: ann, by: ann, source: SG, out: 20, flat: true, around: true, spell: SG });
    expect(givenWords(e!)).toBe("Ann has the spirits around them while Spirit Guardians is held: a Wisdom saving throw against 13 for whoever comes into the spirits or ends a turn there, for 3d8 Radiant damage or half as much.");
    expect(givenShort(e!)).toBe("with the spirits around them");
    // It asks nothing of its caster, and is nowhere they stand.
    expect(lastingOf([{ gives: [e!] }] as LastingLine[]).filter((g) => g.what === "within")).toEqual([]);
  });

  it("a higher spell slot adds a d8 for each level above 3", () => {
    expect(given(1)[0]!.enters!.hurts).toEqual({ ...HURTS, count: 4 });
    expect(given(3)[0]!.enters!.hurts).toEqual({ ...HURTS, count: 6 });
  });

  it("the form says it before the spell is cast", () => {
    const said = spellKeeps(SG, "Ann", true);
    expect(said).toBe(aroundKeeps(SG, "Wisdom", 15, HURTS, true));
    expect(said).toBe(
      "In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in the spirits while Spirit Guardians is held, with their Speed halved, and makes a Wisdom saving throw as each of their turns ends there, for the spell's damage or half of it on a success. Whoever is not pressed is spared. The spirits move with their caster: an enemy who comes at the caster or at somebody in the spirits with a blow by hand, and an enemy the caster walks up to, makes the saving throw at once and stands in the spirits too, once in a turn at most. Getting out takes 15 feet of movement.",
    );
  });

  it("its lines", () => {
    expect(standsWords(["Bo"], SG, "Wisdom", "end")).toBe("Bo stands in the spirits: a Wisdom saving throw as each of their turns ends there.");
    expect(standsWords([], SG, "Wisdom", "end")).toBe("Nobody stands in the spirits.");
    expect(slowsWords(["Bo"])).toBe("Their Speed is halved there.");
    expect(slowsWords(["Bo", "Cy"])).toBe("Each one's Speed is halved there.");
    expect(slowsWords([])).toBe("");
    expect(endsLabel(SG)).toBe("Spirit Guardians, as their turn ends in the spirits");
    expect(entersLabel(SG, true)).toBe("Spirit Guardians, as they come into the spirits");
    // An area that stays where it was cast says what it said.
    expect(entersLabel("Web")).toBe("Web, as they enter the webs");
    expect(goesInWords("Bo", "Ann", SG, 15, true)).toBe("Bo goes into the spirits after Ann: 15 feet of movement.");
    expect(comesOverWords("Ann", "Cy", SG)).toBe("Ann closes with Cy, who is in the spirits now.");
    expect(leavesWords("Bo", SG, 15, false, true)).toBe("Bo gets out of the spirits: 15 feet of movement.");
    expect(tooFar("Bo", SG, 15, 12, true, true)).toBe("Getting out of the spirits takes 15 feet of movement, and Bo has 12 left this turn. The Dash action gives more.");
    expect(hurtsWhy(SG, [3, 8, 1], 8, "Radiant")).toBe("Spirit Guardians: 3d8 Radiant damage, 3 + 8 + 1 = 12.");
    expect(hurtsWhy(SG, [3, 8, 2], 8, "Radiant", 6)).toBe("Spirit Guardians: 3d8 Radiant damage, 3 + 8 + 2 = 13, and half of it after a saving throw that succeeded: 6.");
    expect(noAgain(SG, "end")).toBe("The app rolls Spirit Guardians' saving throw itself, as the turn of whoever stands in the spirits ends.");
    expect(noAgain("Web")).toBe("The app rolls Web's saving throw itself, as the turn of whoever stands in the webs begins.");
  });

  it("the damage of a saving throw made on the way in is the doing of whoever the spirits are around", () => {
    const line = { check: { personId: bo, dealer: ann }, book: { type: "damage", personId: bo, taken: 4 } } as LastingLine;
    expect(dealtBy(line)).toBe(ann);
    expect(dealtBy({ check: { personId: bo, dealer: ann } } as LastingLine)).toBeUndefined();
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
    // Enemies go by the plain rules for a turn here, which are what these tests are about (docs/rulebook.md R210).
    setSetting(t.world, { mode: "full", foesPlain: true });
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
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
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
  const speed = (storyId: number, who: number): number => vitalsNow(t.world, storyId, who).speed;
  const holding = (storyId: number, who: number): string => castingView(t.world, storyId).find((c) => c.personId === who)?.holding ?? "";
  /** The saving throws somebody's turns ended with in the spirits. */
  const ends = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.check?.due && d.dice.check.personId === who ? [d.dice] : []));
  /** And those they made as they came into the spirits, or the spirits over them. */
  const cameIn = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.label === entersLabel(SG, true) && d.dice.check?.personId === who ? [d.dice] : []));

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const pike = { name: "Pike", reach: "melee" as const, span: "reach 10 ft.", bonus: 5, damage: [{ count: 1, sides: 10, plus: 0, kind: "Piercing" as const }], rider: "" };
  const sling = { name: "Sling", reach: "ranged" as const, span: "range 30/120 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [SG, "Web", "Shield of Faith"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit, for 1d4 + 2 = 4. The spell
   * save DC is 11 (8 + 3 + 0), and nobody adds anything to a Wisdom saving throw: a 10 fails, an 11 succeeds. Every
   * other die is a 2, so the spirits' 3d8 come to 6, and half of that is 3. Walter Brask casts nothing unless a
   * test hands him spells.
   */
  const ready = async (sheets: { sam?: Record<string, unknown>; sarah?: Record<string, unknown>; walter?: Record<string, unknown>; callum?: Record<string, unknown> } = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists, sling], casting: casting(), ...sheets.sam } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.sarah } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.walter } as never);
    setSheet(t.world, callum(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...sheets.callum } as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  };
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  /** A fight with Sam and Sarah against Walter and Callum, on Sam's turn. They act in that order. */
  const begun = async (sheets: Parameters<typeof ready>[0] = {}, who: ("sam" | "sarah" | "walter" | "callum")[] = ["sam", "sarah", "walter", "callum"]): Promise<number> => {
    const storyId = await ready(sheets);
    const all = { sam: side(sam(), "with"), sarah: side(sarah(), "with"), walter: side(walter(), "against"), callum: side(callum(), "against") };
    fightDo(t.world, storyId, { do: "start", fighters: who.map((w) => all[w]) }, quiet);
    until(storyId, sam());
    return storyId;
  };
  /** Sam's spirits, cast around whoever is named, and it is still Sam's turn. */
  const guarded = async (who: () => number[], sheets: Parameters<typeof ready>[0] = {}, fighters?: Parameters<typeof begun>[1]): Promise<number> => {
    const storyId = await begun(sheets, fighters);
    cast(storyId, sam(), SG, who());
    return storyId;
  };
  /** Walter's spirits, cast around whoever is named in his first turn, and it is Sam's turn of the second round. */
  const haunted = async (who: () => number[], sheets: Parameters<typeof ready>[0] = {}): Promise<number> => {
    const storyId = await begun({ ...sheets, walter: { casting: casting(), ...sheets.walter } });
    until(storyId, walter());
    cast(storyId, walter(), SG, who());
    until(storyId, sam());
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

  describe("the casting", () => {
    it("in a fight nobody makes the saving throw as it is cast: whoever is named stands in the spirits with half their Speed, and the spirits are around their caster", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), SG, [walter()]);
      expect(made.cast!.results.every((r) => r.save === undefined)).toBe(true);
      expect(hp(storyId, walter())).toBe(200);
      expect(whats(storyId, walter())).toEqual(["within", "speed"]);
      expect(held(storyId, walter())[0]).toMatchObject({ what: "within", by: sam(), source: SG, spell: SG, until: "fight", out: 15, flat: true, around: true });
      expect(held(storyId, walter())[0]!.enters).toEqual({ ability: "wis", dc: 11, then: [], when: "end", hurts: HURTS, once: true });
      expect(speed(storyId, walter())).toBe(15);
      expect(made.cast!.own).toContain("Walter Brask stands in the spirits: a Wisdom saving throw as each of their turns ends there.");
      expect(made.cast!.own).toContain("Their Speed is halved there.");
      // Their caster is not in them, and keeps their Speed.
      expect(whats(storyId, sam())).toEqual(["emanates"]);
      expect(held(storyId, sam())[0]).toMatchObject({ what: "emanates", by: sam(), source: SG, spell: SG, out: 20, flat: true, around: true });
      expect(held(storyId, sam())[0]!.enters).toEqual({ ability: "wis", dc: 11, then: [], when: "end", hurts: HURTS, once: true });
      expect(speed(storyId, sam())).toBe(30);
      expect(holding(storyId, sam())).toBe(SG);
      // "you can designate creatures to be unaffected by it": whoever was not named.
      expect(held(storyId, sarah())).toEqual([]);
      expect(held(storyId, callum())).toEqual([]);
      expect(speed(storyId, callum())).toBe(30);
    });

    it("cast around nobody, the spirits are around their caster all the same", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), SG, []);
      expect(made.cast!.own).toContain("Nobody stands in the spirits.");
      expect(whats(storyId, sam())).toEqual(["emanates"]);
      expect(lastingNow(t.world, storyId).filter((g) => g.what === "within")).toEqual([]);
    });

    it("cast with a level 4 spell slot, the spirits deal 4d8 from then on, to whoever comes in later too", async () => {
      const storyId = await begun();
      cast(storyId, sam(), SG, [walter()], { slot: 4 });
      expect(held(storyId, walter())[0]!.enters!.hurts).toEqual({ ...HURTS, count: 4 });
      expect(held(storyId, sam())[0]!.enters!.hurts).toEqual({ ...HURTS, count: 4 });
      until(storyId, walter());
      next(storyId);
      expect(ends(storyId, walter())[0]!.book).toMatchObject({ type: "damage", amount: 8, kind: "Radiant" });
      expect(hp(storyId, walter())).toBe(192);
    });

    it("its saving throw is not rolled again by hand: the app rolls it as a turn ends", async () => {
      const storyId = await guarded(() => [walter()]);
      until(storyId, callum());
      until(storyId, sam());
      expect(() => cast(storyId, sam(), SG, [walter()], { again: true })).toThrow(noAgain(SG, "end"));
    });

    it("outside a fight the saving throw and its damage are rolled at the casting, and nothing is kept, as before", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam(), SG, [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ ability: "wis", success: false });
      expect(made.gives ?? []).toEqual([]);
      expect(lastingNow(t.world, storyId)).toEqual([]);
      expect(hp(storyId, walter())).toBe(194);
    });
  });

  describe("as a turn ends in the spirits", () => {
    it("they make the Wisdom saving throw before the turn passes, and a failed one deals the 3d8 in the same line", async () => {
      const storyId = await guarded(() => [walter()]);
      until(storyId, walter());
      expect(ends(storyId, walter())).toEqual([]);
      next(storyId);
      expect(turn(storyId)).toBe(callum());
      const [roll] = ends(storyId, walter());
      expect(roll!.label).toBe(endsLabel(SG));
      expect(roll!.check).toMatchObject({ kind: "save", ability: "wis", dc: 11, success: false, due: { by: sam(), source: SG } });
      expect(roll!.check!.because).toContain("Spirit Guardians: 3d8 Radiant damage, 2 + 2 + 2 = 6.");
      expect(roll!.book).toMatchObject({ type: "damage", personId: walter(), amount: 6, taken: 6, kind: "Radiant" });
      expect(hp(storyId, walter())).toBe(194);
      // It is its caster's doing.
      expect(dealtBy(roll as LastingLine)).toBe(sam());
    });

    it("a successful one deals half as much, rounded down", async () => {
      const storyId = await guarded(() => [walter()]);
      until(storyId, walter());
      bookDice.d20 = () => 11;
      dies(3, 8, 2);
      next(storyId);
      const [roll] = ends(storyId, walter());
      expect(roll!.check).toMatchObject({ success: true });
      expect(roll!.check!.because).toContain("Spirit Guardians: 3d8 Radiant damage, 3 + 8 + 2 = 13, and half of it after a saving throw that succeeded: 6.");
      expect(hp(storyId, walter())).toBe(194);
      // They stand in the spirits whatever it came to.
      expect(whats(storyId, walter())).toEqual(["within", "speed"]);
    });

    it("every turn that ends there asks it again; its caster and whoever was spared make none", async () => {
      const storyId = await guarded(() => [walter()]);
      for (let n = 0; n < 8; n++) next(storyId);
      expect(fightNow(t.world, storyId)!.round).toBe(3);
      expect(ends(storyId, walter())).toHaveLength(2);
      expect(hp(storyId, walter())).toBe(188);
      expect(ends(storyId, sam())).toEqual([]);
      expect(ends(storyId, sarah())).toEqual([]);
      expect(ends(storyId, callum())).toEqual([]);
      expect(dice(storyId).filter((d) => d.dice.check)).toHaveLength(2);
    });

    it("its die thrown again with Heroic Inspiration makes the same line again: the dice of the damage stand, and a success halves them", async () => {
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await begun({ sam: human, walter: { casting: casting() } });
      until(storyId, walter());
      cast(storyId, walter(), SG, [sam()]);
      until(storyId, sam());
      const before = hp(storyId, sam());
      dies(3, 6, 4);
      next(storyId);
      expect(hp(storyId, sam())).toBe(before - 13);
      const mine = inspireView(t.world, storyId).find((v) => v.personId === sam());
      expect(mine).toBeDefined();
      bookDice.d20 = () => 11;
      dies(1);
      throwAgain(t.world, storyId, { messageId: mine!.messageId, at: mine!.dice[0]!.at }, quiet);
      const again = ends(storyId, sam());
      expect(again).toHaveLength(1);
      expect(again[0]!.check).toMatchObject({ kind: "save", ability: "wis", dc: 11, success: true, due: { by: walter(), source: SG } });
      expect(again[0]!.check!.because).toContain("Spirit Guardians: 3d8 Radiant damage, 3 + 6 + 4 = 13, and half of it after a saving throw that succeeded: 6.");
      expect(hp(storyId, sam())).toBe(before - 6);
    });

    it("Take it back takes the turn's end back, and the saving throw is not rolled a second time when the turn passes again", async () => {
      const storyId = await haunted(() => [sam()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(hp(storyId, sam())).toBe(194);
      t.play.undo(t.world, storyId);
      expect(turn(storyId)).toBe(sam());
      expect(ends(storyId, sam())).toHaveLength(1);
      next(storyId);
      expect(ends(storyId, sam())).toHaveLength(1);
      expect(hp(storyId, sam())).toBe(194);
    });
  });

  describe("half their Speed, and getting out", () => {
    it("in the spirits a Speed of 30 is 15, and getting out takes all 15 feet of it, a foot for a foot", async () => {
      const storyId = await haunted(() => [sam()]);
      expect(speed(storyId, sam())).toBe(15);
      const out = leave(storyId, sam());
      expect(out.tell!.says).toBe(leavesWords("Sam Calloway", SG, 15, false, true));
      expect(left(storyId, sam()).feet).toBe(15);
      // Outside them they have their Speed again, and stand in them no longer.
      expect(held(storyId, sam())).toEqual([]);
      expect(speed(storyId, sam())).toBe(30);
      // The turn began in the spirits and half its feet are walked: 15 of 30 are left to go on with.
      expect(ends(storyId, sam())).toEqual([]);
      next(storyId);
      expect(ends(storyId, sam())).toEqual([]);
      // Walter Brask's spirits are his still.
      expect(whats(storyId, walter())).toEqual(["emanates"]);
    });

    it("half of a Speed of 25 is 12, which does not take them out: the Dash action does", async () => {
      const storyId = await haunted(() => [sam()], { sam: { vitals: vitals(200, { speed: 25 }) } });
      expect(speed(storyId, sam())).toBe(12);
      expect(() => leave(storyId, sam())).toThrow(tooFar("Sam Calloway", SG, 15, 12, true, true));
      const out = leave(storyId, sam(), { dash: true });
      expect(out.tell!.says).toBe(leavesWords("Sam Calloway", SG, 15, true, true));
      expect(left(storyId, sam()).actions).toBe(0);
      expect(speed(storyId, sam())).toBe(25);
    });

    it("whoever they walk away from may strike as they go", async () => {
      const storyId = await haunted(() => [sam()]);
      hit(storyId, sam(), walter());
      expect(near(storyId, sam())).toEqual([walter()]);
      const before = hp(storyId, sam());
      leave(storyId, sam());
      expect(dice(storyId).some((d) => d.text.startsWith("An Opportunity Attack, as Sam Calloway leaves their reach."))).toBe(true);
      expect(hp(storyId, sam())).toBe(before - 4);
      expect(held(storyId, sam())).toEqual([]);
    });
  });

  describe("from inside the spirits", () => {
    it("their caster and whoever else stands in them are a few steps away: a blow by hand reaches them without getting out", async () => {
      const storyId = await haunted(() => [sam(), sarah()]);
      expect([...reachInside(t.world, storyId, sam())].sort()).toEqual([sarah(), walter()].sort());
      const roll = hit(storyId, sam(), walter());
      expect(roll.attack).toMatchObject({ hit: true });
      expect(near(storyId, sam())).toEqual([walter()]);
      // They are in the spirits still.
      expect(whats(storyId, sam())).toEqual(["within", "speed"]);
    });

    it("somebody outside them is not: get out first, or strike from farther off", async () => {
      const storyId = await haunted(() => [sam()]);
      expect(() => hit(storyId, sam(), callum())).toThrow(walkFirst("Sam Calloway", "Callum Reyes", SG, 15));
      expect(hit(storyId, sam(), callum(), "Sling", { how: "ranged" }).attack).toMatchObject({ hit: true });
    });

    it("whoever cannot move walks up to nobody in them", async () => {
      const storyId = await haunted(() => [sam()]);
      until(storyId, walter());
      // Web, cast by Callum Reyes's side: Sam Calloway is held in the webs too.
      setSheet(t.world, callum(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting() } as never);
      next(storyId);
      cast(storyId, callum(), "Web", [sam()]);
      until(storyId, sam());
      expect(reachInside(t.world, storyId, sam()).size).toBe(0);
    });
  });

  describe("coming into the spirits", () => {
    it("an enemy who walks up to strike their caster goes in for 15 feet, stands in them with half their Speed, and makes the saving throw at once", async () => {
      const storyId = await haunted(() => []);
      expect(waysIn(t.world, storyId, sam(), walter(), 5).map((g) => g.what)).toEqual(["emanates"]);
      const from = dice(storyId).length;
      const roll = hit(storyId, sam(), walter());
      const [went, saved, blow] = dice(storyId).slice(from);
      expect(went!.dice.tell!.says).toBe(goesInWords("Sam Calloway", "Walter Brask", SG, 15, true));
      expect(saved!.dice.label).toBe(entersLabel(SG, true));
      expect(saved!.dice.check).toMatchObject({ personId: sam(), kind: "save", ability: "wis", dc: 11, success: false, dealer: walter() });
      expect(saved!.dice.check!.because).toContain("Spirit Guardians: 3d8 Radiant damage, 2 + 2 + 2 = 6.");
      expect(dealtBy(saved!.dice as LastingLine)).toBe(walter());
      // The damage stops nobody: the blow they went in for is struck.
      expect(blow!.dice.attack).toMatchObject({ hit: true });
      expect(roll.attack).toMatchObject({ hit: true });
      expect(hp(storyId, sam())).toBe(194);
      expect(hp(storyId, walter())).toBe(196);
      expect(whats(storyId, sam())).toEqual(["within", "speed"]);
      expect(held(storyId, sam())[0]).toMatchObject({ what: "within", by: walter(), source: SG, out: 15, flat: true, around: true, spell: SG });
      // 15 feet walked of 30, and what is left is halved with their Speed: none.
      expect(left(storyId, sam()).feet).toBe(15);
      expect(speed(storyId, sam())).toBe(15);
      expect(near(storyId, sam())).toEqual([walter()]);
      // The three lines are one thing done.
      expect(linesToTakeBack(t.world, storyId)).toBe(3);
    });

    it("only once per turn: whoever made it on the way in makes none as that turn ends, and makes it as the next one does", async () => {
      const storyId = await haunted(() => []);
      hit(storyId, sam(), walter());
      expect(cameIn(storyId, sam())).toHaveLength(1);
      next(storyId);
      expect(ends(storyId, sam())).toEqual([]);
      until(storyId, callum());
      until(storyId, sam());
      next(storyId);
      expect(ends(storyId, sam())).toHaveLength(1);
      expect(cameIn(storyId, sam())).toHaveLength(1);
      expect(hp(storyId, sam())).toBe(188);
    });

    it("a successful saving throw on the way in halves the damage", async () => {
      const storyId = await haunted(() => []);
      d20s(11, 10);
      hit(storyId, sam(), walter());
      expect(cameIn(storyId, sam())[0]!.check).toMatchObject({ success: true });
      expect(cameIn(storyId, sam())[0]!.book).toMatchObject({ type: "damage", amount: 3, kind: "Radiant" });
      expect(hp(storyId, sam())).toBe(197);
    });

    it("a weapon that reaches 10 feet takes them 10 feet in", async () => {
      const storyId = await haunted(() => [], { sam: { attacks: [pike] } });
      const from = dice(storyId).length;
      hit(storyId, sam(), walter(), "Pike");
      expect(dice(storyId)[from]!.dice.tell!.says).toBe(goesInWords("Sam Calloway", "Walter Brask", SG, 10, true));
      expect(held(storyId, sam())[0]).toMatchObject({ what: "within", out: 10 });
      expect(left(storyId, sam()).feet).toBe(10);
    });

    it("a shot or a spell from outside takes nobody in", async () => {
      const storyId = await haunted(() => []);
      hit(storyId, sam(), walter(), "Sling", { how: "ranged" });
      expect(held(storyId, sam())).toEqual([]);
      expect(cameIn(storyId, sam())).toEqual([]);
    });

    it("with too few feet left they do not go in, and nothing is rolled", async () => {
      const storyId = await haunted(() => [], { sam: { vitals: vitals(200, { speed: 10 }) } });
      const from = dice(storyId).length;
      expect(() => hit(storyId, sam(), walter())).toThrow(tooFarIn("Sam Calloway", "Walter Brask", SG, 15, 10, true));
      expect(dice(storyId)).toHaveLength(from);
    });

    it("an enemy who comes at somebody else who stands in the spirits goes in too, for 10 feet", async () => {
      // Walter Brask named Callum Reyes, who is of his own side.
      const storyId = await haunted(() => [callum()]);
      const from = dice(storyId).length;
      hit(storyId, sam(), callum());
      expect(dice(storyId)[from]!.dice.tell!.says).toBe(goesInWords("Sam Calloway", "Callum Reyes", SG, 10, true));
      expect(cameIn(storyId, sam())).toHaveLength(1);
      expect(held(storyId, sam())[0]).toMatchObject({ what: "within", by: walter(), out: 10 });
    });

    it("its caster's own side is spared: they walk up to whoever stands in the spirits, and to their caster, for nothing", async () => {
      const storyId = await guarded(() => [walter()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(waysIn(t.world, storyId, sarah(), walter(), 5)).toEqual([]);
      expect(waysIn(t.world, storyId, sarah(), sam(), 5)).toEqual([]);
      const from = dice(storyId).length;
      hit(storyId, sarah(), walter());
      expect(dice(storyId)).toHaveLength(from + 1);
      expect(held(storyId, sarah())).toEqual([]);
      expect(speed(storyId, sarah())).toBe(30);
      next(storyId);
      expect(ends(storyId, sarah())).toEqual([]);
    });

    it("the damage of the way in brings down whoever it takes the last Hit Points of, and the blow is not struck", async () => {
      const storyId = await haunted(() => [], { sam: { vitals: vitals(5, { deathSaves: true }) } });
      const from = dice(storyId).length;
      const roll = hit(storyId, sam(), walter());
      expect(roll.check).toMatchObject({ personId: sam(), success: false });
      expect(dice(storyId)).toHaveLength(from + 2);
      expect(standingIn(t.world, storyId, sam()).standing.state).not.toBe("up");
      expect(hp(storyId, walter())).toBe(200);
    });
  });

  describe("the spirits come over somebody", () => {
    it("their caster walks up to strike an enemy outside them: that one stands in the spirits with half their Speed and makes the saving throw at once, before the blow", async () => {
      const storyId = await guarded(() => [walter()]);
      until(storyId, callum());
      until(storyId, sam());
      const from = dice(storyId).length;
      const roll = hit(storyId, sam(), callum());
      const [over, saved, blow] = dice(storyId).slice(from);
      expect(over!.dice.tell!.says).toBe(comesOverWords("Sam Calloway", "Callum Reyes", SG));
      expect(saved!.dice.label).toBe(entersLabel(SG, true));
      expect(saved!.dice.check).toMatchObject({ personId: callum(), kind: "save", ability: "wis", dc: 11, success: false, dealer: sam() });
      expect(saved!.dice.book).toMatchObject({ type: "damage", personId: callum(), amount: 6, kind: "Radiant" });
      expect(blow!.dice.attack).toMatchObject({ hit: true });
      expect(roll.attack).toMatchObject({ hit: true });
      expect(hp(storyId, callum())).toBe(190);
      expect(whats(storyId, callum())).toEqual(["within", "speed"]);
      expect(held(storyId, callum())[0]).toMatchObject({ what: "within", by: sam(), source: SG, out: 15, flat: true, around: true, spell: SG });
      expect(speed(storyId, callum())).toBe(15);
      // It cost its caster no feet: they walked up as to anybody.
      expect(left(storyId, sam()).feet).toBe(0);
      expect(linesToTakeBack(t.world, storyId)).toBe(3);
      t.play.takeBackInFight(t.world, storyId);
      expect(dice(storyId)).toHaveLength(from);
      expect(held(storyId, callum())).toEqual([]);
      expect(hp(storyId, callum())).toBe(200);
      expect(left(storyId, sam()).actions).toBe(1);
    });

    it("that was in their caster's turn: as their own turn ends in the spirits they make it again", async () => {
      const storyId = await guarded(() => []);
      until(storyId, callum());
      until(storyId, sam());
      hit(storyId, sam(), callum());
      expect(cameIn(storyId, callum())).toHaveLength(1);
      until(storyId, callum());
      next(storyId);
      expect(ends(storyId, callum())).toHaveLength(1);
      expect(hp(storyId, callum())).toBe(200 - 6 - 4 - 6);
    });

    it("whoever stands in them already makes none for a second blow, and whoever is of their caster's side none at all", async () => {
      const storyId = await guarded(() => [walter()]);
      until(storyId, callum());
      until(storyId, sam());
      const from = dice(storyId).length;
      hit(storyId, sam(), walter());
      expect(dice(storyId)).toHaveLength(from + 1);
      expect(cameIn(storyId, walter())).toEqual([]);
    });

    it("an enemy who stands beside their caster already, and was not named, is left as the caster left them", async () => {
      const storyId = await begun();
      until(storyId, callum());
      hit(storyId, callum(), sam());
      until(storyId, sam());
      cast(storyId, sam(), SG, [walter()]);
      until(storyId, callum());
      until(storyId, sam());
      const from = dice(storyId).length;
      hit(storyId, sam(), callum());
      expect(dice(storyId)).toHaveLength(from + 1);
      expect(held(storyId, callum())).toEqual([]);
    });

    it("its damage brings down whoever it takes the last Hit Points of, and the blow is theirs to keep", async () => {
      const storyId = await guarded(() => [], { callum: { vitals: vitals(5) } });
      until(storyId, callum());
      until(storyId, sam());
      const from = dice(storyId).length;
      const roll = hit(storyId, sam(), callum());
      expect(roll.check).toMatchObject({ personId: callum(), success: false });
      expect(roll.stood).toMatchObject({ after: { hp: 0, state: "dead" } });
      expect(dice(storyId)).toHaveLength(from + 2);
      expect(left(storyId, sam()).actions).toBe(1);
      expect(linesToTakeBack(t.world, storyId)).toBe(2);
    });
  });

  describe("when it ends", () => {
    it("its caster holds another spell: the spirits are gone from everybody, with what they did to Speed", async () => {
      const storyId = await guarded(() => [walter()]);
      until(storyId, callum());
      until(storyId, sam());
      hit(storyId, sam(), callum());
      expect(whats(storyId, callum())).toEqual(["within", "speed"]);
      until(storyId, callum());
      until(storyId, sam());
      const before = ends(storyId, walter()).length;
      cast(storyId, sam(), "Web", []);
      expect(holding(storyId, sam())).toBe("Web");
      expect(lastingNow(t.world, storyId).filter((g) => g.source === SG)).toEqual([]);
      expect(speed(storyId, walter())).toBe(30);
      expect(speed(storyId, callum())).toBe(30);
      until(storyId, callum());
      expect(ends(storyId, walter())).toHaveLength(before);
    });

    it("hurt, their caster makes the saving throw for their Concentration, and a failed one ends them", async () => {
      const storyId = await guarded(() => [walter()]);
      until(storyId, walter());
      // Walter Brask's blow hits; Sam Calloway's Constitution saving throw is a 9 against 10.
      d20s(10, 9);
      hit(storyId, walter(), sam());
      expect(holding(storyId, sam())).toBe("");
      expect(lastingNow(t.world, storyId).filter((g) => g.source === SG)).toEqual([]);
      expect(speed(storyId, walter())).toBe(30);
      next(storyId);
      expect(ends(storyId, walter())).toEqual([]);
    });
  });

  describe("an enemy the app plays", () => {
    it("outside the spirits, they leave their caster alone while somebody else can be reached without going in", async () => {
      const storyId = await guarded(() => []);
      until(storyId, walter());
      play(storyId);
      expect(held(storyId, walter())).toEqual([]);
      expect(near(storyId, walter())).toEqual([sarah()]);
      expect(cameIn(storyId, walter())).toEqual([]);
    });

    it("with nobody else to go for, they go in after the caster and make the saving throw on the way", async () => {
      const storyId = await guarded(() => [], {}, ["sam", "walter"]);
      until(storyId, walter());
      play(storyId);
      expect(cameIn(storyId, walter())).toHaveLength(1);
      expect(whats(storyId, walter())).toEqual(["within", "speed"]);
      expect(near(storyId, walter())).toEqual([sam()]);
      expect(hp(storyId, sam())).toBe(196);
      // Once per turn: none again as that turn ended.
      expect(ends(storyId, walter())).toEqual([]);
    });

    it("who has the spell casts it around whoever they go for, and nothing is rolled at the casting", async () => {
      const storyId = await begun({ walter: { casting: casting() } }, ["sam", "walter"]);
      until(storyId, walter());
      play(storyId);
      expect(holding(storyId, walter())).toBe(SG);
      expect(whats(storyId, walter())).toEqual(["emanates"]);
      expect(whats(storyId, sam())).toEqual(["within", "speed"]);
      expect(hp(storyId, sam())).toBe(200);
      expect(dice(storyId).filter((d) => d.dice.check)).toEqual([]);
      // As Sam Calloway's turn ends there the spirits deal their damage.
      next(storyId);
      expect(ends(storyId, sam())).toHaveLength(1);
      expect(hp(storyId, sam())).toBe(194);
    });

    it("who holds the spirits and walks up to somebody outside them brings the spirits over that one", async () => {
      const storyId = await begun({ walter: { casting: casting() }, sarah: { attacks: [fists, sling] } }, ["sam", "sarah", "walter"]);
      until(storyId, walter());
      play(storyId);
      expect(whats(storyId, sam())).toEqual(["within", "speed"]);
      // Sarah's shot makes her the one he goes for next.
      until(storyId, sarah());
      hit(storyId, sarah(), walter(), "Sling", { how: "ranged" });
      expect(held(storyId, sarah())).toEqual([]);
      until(storyId, walter());
      play(storyId);
      expect(cameIn(storyId, sarah())).toHaveLength(1);
      expect(cameIn(storyId, sarah())[0]!.check).toMatchObject({ dealer: walter() });
      expect(whats(storyId, sarah())).toEqual(["within", "speed"]);
      expect(near(storyId, walter())).toEqual([sarah()]);
    });

    it("inside the spirits, they strike the caster from where they stand rather than getting out", async () => {
      const storyId = await guarded(() => [walter()]);
      until(storyId, walter());
      play(storyId);
      expect(whats(storyId, walter())).toEqual(["within", "speed"]);
      expect(near(storyId, walter())).toEqual([sam()]);
      expect(hp(storyId, sam())).toBe(196);
      expect(ends(storyId, walter())).toHaveLength(1);
    });
  });
});
