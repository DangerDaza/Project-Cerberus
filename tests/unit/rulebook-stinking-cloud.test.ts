// Stinking Cloud (docs/rulebook.md R114): an area whose saving throw is only for whoever starts a turn in it. Nobody
// makes it at the casting or on the way in; a failed one leaves them Poisoned until that turn ends, and that turn
// holds no action and no Bonus Action for them, while their move and their Reaction stay theirs. Every rule is held
// against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { areaOf, beginsKeeps, beginsLabel, goesInWords, leavesWords, noAgain, standsWords, tooFar, turnCame, walkInFeet } from "../../src/shared/rulebook-area.ts";
import { givenWords, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { hidesKeeps } from "../../src/shared/rulebook-sight.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import { limitMissing, limitWhy, noneMissing, noneWhy, noneWords, type TurnLeft } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow } from "../../src/server/rulebook/full.ts";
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

const SC = "Stinking Cloud";
const FAILS = [
  { what: "poisoned", until: "turn" },
  { what: "no-action", until: "turn", with: "poisoned" },
];
const WITHIN = { what: "within", until: "minute", out: 20, flat: true, enters: { ability: "con", begins: true, leaves: FAILS } };
const WHY = "Stinking Cloud: they can take no action and no Bonus Action this turn. Their move is theirs still.";

describe("what the book says", () => {
  it("Stinking Cloud: a Sphere of gas, and a saving throw only for whoever starts a turn in it", () => {
    const text = spell("spell:stinking-cloud");
    expect(text).toContain("You create a 20-foot-radius Sphere of yellow, nauseating gas centered on a point within range.");
    expect(text).toContain("Each creature that starts its turn in the Sphere must succeed on a Constitution saving throw or have the Poisoned condition until the end of the current turn.");
    expect(text).toContain("While Poisoned in this way, the creature can't take an action or a Bonus Action.");
    // Nothing in it asks the saving throw as it is cast or of whoever comes in, where Web's own text does.
    expect(text).not.toContain("enters");
    expect(text).not.toContain("When you cast this spell");
    expect(spell("spell:web")).toContain("The first time a creature enters the webs on a turn or starts its turn there, it must succeed on a Dexterity saving throw");
    // The gas is no Difficult Terrain, and a higher spell slot adds nothing to it.
    expect(text).not.toContain("Difficult Terrain");
    expect(text).not.toContain("Using a Higher-Level Spell Slot");
    expect(SPELL_LEAVES[SC]).toEqual({ on: "target", area: true, leaves: [WITHIN] });
  });

  it("it takes less than Incapacitated does: the Reaction stays, and so does their move", () => {
    expect(words("rules-glossary/rules-definitions/incapacitated-condition")).toContain("Inactive. You can't take any action, Bonus Action, or Reaction.");
    expect(spell("spell:stinking-cloud")).not.toContain("Reaction");
    expect(spell("spell:stinking-cloud")).not.toContain("Speed");
    expect(words("rules-glossary/rules-definitions/poisoned-condition")).toContain("Ability Checks and Attacks Affected. You have Disadvantage on attack rolls and ability checks.");
  });

  it("it is 20 feet from the middle of the Sphere to its edge: a blow that reaches 5 feet walks 15 feet in, one that reaches 10 walks 10", () => {
    expect(words("rules-glossary/rules-definitions/sphere-area-of-effect")).toContain("The effect that creates a Sphere specifies the distance it extends as the radius of the Sphere.");
    const radius = 20;
    expect(SPELL_LEAVES[SC]!.leaves[0]!.out).toBe(radius);
    expect(walkInFeet(radius, 5, true)).toBe(15);
    expect(walkInFeet(radius, 10, true)).toBe(10);
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const given = (above = 0): Given[] => givenFrom(SPELL_LEAVES[SC]!.leaves, to, ann, SC, undefined, { held: true, dc: 13, above });

  it("what it leaves on whoever it was cast around: where they stand, the saving throw of a turn's beginning, what a failed one brings for that turn, and the way out", () => {
    const [g, ...more] = given();
    expect(more).toEqual([]);
    expect(g).toMatchObject({ what: "within", personId: bo, by: ann, source: SC, until: "minute", out: 20, flat: true, spell: SC });
    expect(g!.enters).toMatchObject({ ability: "con", dc: 13, begins: true });
    expect(g!.enters!.when).toBeUndefined();
    expect(g!.enters!.then).toMatchObject([
      { what: "poisoned", personId: bo, by: ann, source: SC, until: "turn", spell: SC },
      { what: "no-action", personId: bo, by: ann, source: SC, until: "turn", spell: SC },
    ]);
    // "The cloud is Heavily Obscured": what that does is docs/rulebook.md R116.
    expect(givenWords(g!)).toBe("Bo stands in the cloud while Stinking Cloud is held: a Constitution saving throw against 13 as each of their turns begins there, and 20 feet of movement to get out. Nobody sees them there, and they see nobody.");
    expect(givenShort(g!)).toBe("in the cloud");
    expect(areaOf(SC)).toBe("the cloud");
    const [, barred] = g!.enters!.then;
    expect(givenWords(barred!)).toBe("Bo can take no action and no Bonus Action until this turn ends, while Stinking Cloud is held.");
    expect(givenShort(barred!)).toBe("no action, no Bonus Action");
  });

  it("a higher spell slot changes nothing", () => {
    expect(given(3)).toEqual(given());
  });

  it("the form says it before the spell is cast", () => {
    const says =
      "In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in the cloud while Stinking Cloud is held, and makes a Constitution saving throw as each of their turns begins there. On a failed one they are Poisoned until that turn ends, and can take no action and no Bonus Action in it; their move is theirs still. Coming into the cloud asks no saving throw. Getting out takes 20 feet of movement.";
    expect(beginsKeeps(SC, "Constitution", 20, true, ["Poisoned"], true)).toBe(says);
    // "The cloud is Heavily Obscured": the form says what that does as well (docs/rulebook.md R116).
    expect(spellKeeps(SC, "Ann", true)).toBe(`${says} ${hidesKeeps(SC)}`);
  });

  it("its lines", () => {
    expect(standsWords(["Bo", "Cy"], SC, "Constitution")).toBe("Bo and Cy stand in the cloud: a Constitution saving throw as each of their turns begins there.");
    expect(beginsLabel(SC)).toBe("Stinking Cloud, as their turn begins in the cloud");
    expect(turnCame("Bo", SC, false, ["Poisoned"], true)).toBe("Bo is Poisoned until this turn ends, and can take no action and no Bonus Action in it. Their move is theirs still.");
    expect(turnCame("Bo", SC, true, ["Poisoned"], true)).toBe("The cloud does nothing to Bo this turn. They stand in it still.");
    expect(goesInWords("Ann", "Bo", SC, 15, true)).toBe("Ann goes into the cloud after Bo: 15 feet of movement.");
    expect(leavesWords("Bo", SC, 20, false, true)).toBe("Bo gets out of the cloud: 20 feet of movement.");
    expect(tooFar("Bo", SC, 20, 15, false, true)).toBe("Getting out of the cloud takes 20 feet of movement, and Bo has 15 left this turn.");
    expect(noAgain(SC)).toBe("The app rolls Stinking Cloud's saving throw itself, as the turn of whoever stands in the cloud begins.");
  });

  it("its minute is the spell's: whoever joins somebody in it has what that one had left, and so has whoever joins them", () => {
    const [cy, dee] = [3, 4];
    const start: LastingLine = { fight: { type: "start", turn: ann } };
    const at = (who: number, round: number): LastingLine => ({ fight: { type: "turn", turn: who, round } });
    const stands = (who: number, name: string, more: Partial<Given> = {}): Given => ({ what: "within", personId: who, who: name, by: ann, source: SC, until: "minute", out: 20, flat: true, ...more });
    const out = (who: number): LastingLine => ({ lifts: [{ personId: who, what: "within", by: ann, source: SC }] });
    // Cast around Bo in round 1. Cy comes in beside Bo in round 4. In round 6 Bo gets out, and Dee comes in beside Cy.
    const lines: LastingLine[] = [start, { gives: [stands(bo, "Bo")] }, at(ann, 4), { gives: [stands(cy, "Cy", { out: 15, joins: bo })] }, at(ann, 6), out(bo), { gives: [stands(dee, "Dee", { out: 15, joins: cy })] }];
    const inIt = (all: readonly LastingLine[]): number[] => lastingOf(all).map((g) => g.personId);
    expect(inIt([...lines, at(bo, 10)])).toEqual([cy, dee]);
    expect(inIt([...lines, at(ann, 11)])).toEqual([]);
    // Told nothing of whom they joined, each would have a minute of their own from the round they came in.
    const alone = lines.map((l) => (l.gives ? { gives: l.gives.map(({ joins: _joins, ...g }) => g) } : l));
    expect(inIt([...alone, at(ann, 11)])).toEqual([cy, dee]);
    // Taken off one and put on another by the same line, it keeps its time as well: an area that is moved.
    const moved: LastingLine[] = [start, { gives: [stands(bo, "Bo")] }, at(ann, 5), { ...out(bo), gives: [stands(cy, "Cy", { joins: bo })] }];
    expect(inIt([...moved, at(bo, 10)])).toEqual([cy]);
    expect(inIt([...moved, at(ann, 11)])).toEqual([]);
  });

  it("a turn that holds no action and no Bonus Action: what does not fit in it, and why", () => {
    const plain = { actions: 1, bonus: true } as TurnLeft;
    const none = { source: SC, plain };
    const left = { ...plain, actions: 0, bonus: false, none } as TurnLeft;
    expect(noneWhy(none)).toBe(WHY);
    expect(noneWords(none)).toBe("Stinking Cloud: no action and no Bonus Action this turn");
    for (const costs of [["action"], ["magic"], ["attack"], ["bonus"], ["strike"], ["action", "bonus"]] as const) expect(noneMissing(left, { costs: [...costs] })).toBe(WHY);
    // A move and a Reaction take neither.
    expect(noneMissing(left, { costs: [] })).toBe("");
    expect(noneMissing(left, { costs: ["reaction"] })).toBe("");
    expect(limitMissing(left, { costs: ["action"] })).toBe(WHY);
    // Where the turn would hold it but for the cloud, the cloud is the reason; where it would not anyway, it is not.
    expect(limitWhy(left, (l) => l.actions > 0)).toBe(WHY);
    expect(limitWhy(left, () => false)).toBe("");
    // A turn without it has no such reason.
    expect(noneMissing(plain, { costs: ["action"] })).toBe("");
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
  const speed = (storyId: number, who: number): number => vitalsNow(t.world, storyId, who).speed;
  const holding = (storyId: number, who: number): string => castingView(t.world, storyId).find((c) => c.personId === who)?.holding ?? "";
  /** The saving throws somebody's turns began with in the cloud. */
  const begins = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.began && d.dice.check?.personId === who ? [d.dice] : []));
  /** Every saving throw the story holds, whoever made it. */
  const saves = (storyId: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.check?.kind === "save" ? [d.dice] : []));

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const pike = { name: "Pike", reach: "melee" as const, span: "reach 10 ft.", bonus: 5, damage: [{ count: 1, sides: 10, plus: 0, kind: "Piercing" as const }], rider: "" };
  const sling = { name: "Sling", reach: "ranged" as const, span: "range 30/120 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [SC, "Web", "Shield of Faith", "Fire Bolt"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit, for 1d4 + 2 = 4. The spell
   * save DC is 11 (8 + 3 + 0), and nobody adds anything to a Constitution saving throw: a 10 fails, an 11 succeeds.
   * Every other die is a 2.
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
  /** Sam's cloud, cast around whoever is named, and it is still Sam's turn. */
  const clouded = async (who: () => number[], sheets: Parameters<typeof ready>[0] = {}, fighters?: Parameters<typeof begun>[1]): Promise<number> => {
    const storyId = await begun(sheets, fighters);
    cast(storyId, sam(), SC, who());
    return storyId;
  };
  /** The d20 comes up as these, one after the other, and then as the last of them. */
  const d20s = (...rolls: number[]): void => {
    const queue = [...rolls];
    bookDice.d20 = () => (queue.length > 1 ? queue.shift()! : queue[0]!);
  };

  describe("the casting", () => {
    it("in a fight nobody makes the saving throw at the casting: whoever is named stands in the cloud", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), SC, [walter(), callum()]);
      expect(made.cast!.results.map((r) => r.save)).toEqual([undefined, undefined]);
      expect(made.gives).toMatchObject([
        { what: "within", personId: walter(), by: sam(), source: SC, out: 20, flat: true, spell: SC, enters: { ability: "con", dc: 11, begins: true, then: [{ what: "poisoned", until: "turn" }, { what: "no-action", until: "turn" }] } },
        { what: "within", personId: callum(), by: sam(), source: SC, out: 20, flat: true, spell: SC, enters: { ability: "con", dc: 11, begins: true } },
      ]);
      expect(made.cast!.own).toContain("Walter Brask and Callum Reyes stand in the cloud: a Constitution saving throw as each of their turns begins there.");
      expect(holding(storyId, sam())).toBe(SC);
      // Nothing is on anybody yet but where they stand, and nobody is slower for it.
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(speed(storyId, walter())).toBe(30);
      expect(saves(storyId)).toEqual([]);
    });

    it("cast around nobody, nobody stands in it, and not its caster", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), SC);
      expect(made.gives ?? []).toEqual([]);
      expect(made.cast!.own).toContain("Nobody stands in the cloud.");
      expect(lastingNow(t.world, storyId)).toEqual([]);
      expect(holding(storyId, sam())).toBe(SC);
    });

    it("its saving throw is not asked for by hand in a fight", async () => {
      const storyId = await clouded(() => [walter()]);
      expect(() => cast(storyId, sam(), SC, [walter()], { again: true })).toThrow("The app rolls Stinking Cloud's saving throw itself, as the turn of whoever stands in the cloud begins.");
    });

    it("outside a fight the saving throw is made at the casting, and nothing is kept", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam(), SC, [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ ability: "con", dc: 11, success: false });
      expect(made.gives ?? []).toEqual([]);
      expect(lastingNow(t.world, storyId)).toEqual([]);
    });
  });

  describe("as a turn begins there", () => {
    it("they make a Constitution saving throw against the caster's spell save DC, and a failed one leaves them Poisoned for that turn, with no action and no Bonus Action in it", async () => {
      const storyId = await clouded(() => [walter()]);
      until(storyId, walter());
      const line = last(storyId);
      expect(line.dice.began).toBe(true);
      expect(line.dice.check).toMatchObject({ personId: walter(), kind: "save", ability: "con", dc: 11, dice: [10], success: false, against: ["poisoned"] });
      expect(line.text).toBe("Saving throw for Walter Brask, Constitution, against: Stinking Cloud, as their turn begins in the cloud. Difficulty: 11. d20 rolled 10, total 10. Failed.");
      expect(line.dice.gives).toMatchObject([
        { what: "poisoned", personId: walter(), by: sam(), source: SC, until: "turn", spell: SC },
        { what: "no-action", personId: walter(), by: sam(), source: SC, until: "turn", spell: SC },
      ]);
      expect(line.dice.check!.because).toContain("Walter Brask is Poisoned until this turn ends, and can take no action and no Bonus Action in it. Their move is theirs still.");
      expect(whats(storyId, walter())).toEqual(["within", "poisoned", "no-action"]);
      // The turn is theirs still: all of their move and their Reaction, and nothing else.
      expect(turn(storyId)).toBe(walter());
      expect(left(storyId, walter())).toMatchObject({ actions: 0, attacks: 0, bonus: false, reaction: true, feet: 0, none: { source: SC, plain: { actions: 1, bonus: true } } });
      expect(speed(storyId, walter())).toBe(30);
    });

    it("a successful one leaves nothing, and they stand there still with their whole turn", async () => {
      const storyId = await clouded(() => [walter()]);
      bookDice.d20 = () => 11;
      until(storyId, walter());
      expect(last(storyId).dice.check).toMatchObject({ personId: walter(), success: true });
      expect(last(storyId).dice.check!.because).toContain("The cloud does nothing to Walter Brask this turn. They stand in it still.");
      expect(last(storyId).dice.gives ?? []).toEqual([]);
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(left(storyId, walter())).toMatchObject({ actions: 1, bonus: true });
      expect(left(storyId, walter()).none).toBeUndefined();
    });

    it("it lasts until the end of that turn, and whoever stays makes the saving throw again as their next turn begins", async () => {
      const storyId = await clouded(() => [sarah()]);
      until(storyId, sarah());
      expect(whats(storyId, sarah())).toEqual(["within", "poisoned", "no-action"]);
      next(storyId);
      // The turn is over: she is Poisoned no more, and stands in the cloud still.
      expect(turn(storyId)).toBe(walter());
      expect(whats(storyId, sarah())).toEqual(["within"]);
      // Her next turn begins there: the same saving throw, and this time an 11.
      bookDice.d20 = () => 11;
      until(storyId, sarah());
      expect(begins(storyId, sarah()).map((b) => b.check!.success)).toEqual([false, true]);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(left(storyId, sarah())).toMatchObject({ actions: 1, bonus: true });
    });

    it("everybody named makes their own, as their own turn begins", async () => {
      const storyId = await clouded(() => [sarah(), walter(), callum()]);
      until(storyId, sarah());
      expect(saves(storyId).map((s) => s.check!.personId)).toEqual([sarah()]);
      until(storyId, callum());
      expect(saves(storyId).map((s) => s.check!.personId)).toEqual([sarah(), walter(), callum()]);
      // Sam stands outside it, and makes none.
      until(storyId, sam());
      expect(saves(storyId)).toHaveLength(3);
    });

    it("a Dwarf has Advantage on it, and Magic Resistance gives the same: it is a saving throw against a spell, to avoid the Poisoned condition", async () => {
      const storyId = await clouded(() => [walter(), callum()], { walter: { features: ["dwarven-resilience"] }, callum: { features: ["magic-resistance"] } });
      until(storyId, walter());
      expect(last(storyId).dice.check).toMatchObject({ personId: walter(), mode: "advantage", dice: [10, 10] });
      until(storyId, callum());
      expect(last(storyId).dice.check).toMatchObject({ personId: callum(), mode: "advantage", dice: [10, 10] });
      expect(last(storyId).dice.check!.because).toContain("Magic Resistance: Advantage against a spell.");
    });

    it("whoever cannot be Poisoned makes no saving throw: nothing of it takes hold of them", async () => {
      const druid = { character: { cls: "class:druid", level: 10, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: true } } };
      const storyId = await clouded(() => [sarah()], { sarah: druid });
      until(storyId, sarah());
      expect(saves(storyId)).toEqual([]);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(left(storyId, sarah()).none).toBeUndefined();
      expect(left(storyId, sarah())).toMatchObject({ actions: 1, bonus: true });
    });

    it("when the spell is let go of, nobody stands in the cloud and the turn is whole again", async () => {
      const storyId = await clouded(() => [sam(), walter()]);
      next(storyId);
      until(storyId, sam());
      // Sam stands in his own cloud, and failed as his second turn began.
      expect(whats(storyId, sam())).toEqual(["within", "poisoned", "no-action"]);
      expect(left(storyId, sam()).none).toMatchObject({ source: SC });
      // Stopping takes no action: "The creator can end Concentration at any time (no action required)."
      castSpell(t.world, storyId, { personId: sam(), stop: true }, quiet);
      expect(last(storyId).text).toBe("Sam Calloway stops concentrating on Stinking Cloud. It ends.");
      expect(holding(storyId, sam())).toBe("");
      expect(held(storyId, sam())).toEqual([]);
      expect(held(storyId, walter())).toEqual([]);
      expect(left(storyId, sam())).toMatchObject({ actions: 1, bonus: true });
      expect(left(storyId, sam()).none).toBeUndefined();
    });

    it("Take it back does not stop at it", async () => {
      const storyId = await clouded(() => [sarah()]);
      const before = dice(storyId).length;
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(dice(storyId).length).toBe(before + 2);
      expect(last(storyId).dice.began).toBe(true);
      // Sam ended his turn: that line and the saving throw after it go together.
      expect(linesToTakeBack(t.world, storyId)).toBe(2);
    });

    it("its die thrown again with Heroic Inspiration makes the same line again: a success gives the turn back", async () => {
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await clouded(() => [sarah()], { sarah: human });
      until(storyId, sarah());
      expect(whats(storyId, sarah())).toEqual(["within", "poisoned", "no-action"]);
      const [hers] = inspireView(t.world, storyId);
      expect(hers).toMatchObject({ personId: sarah(), dice: [{ sides: 20, n: 10 }] });
      bookDice.d20 = () => 11;
      throwAgain(t.world, storyId, { messageId: hers!.messageId, at: hers!.dice[0]!.at }, quiet);
      const again = last(storyId);
      expect(again.dice.began).toBe(true);
      expect(again.dice.check).toMatchObject({ personId: sarah(), kind: "save", ability: "con", dc: 11, success: true });
      expect(again.dice.gives ?? []).toEqual([]);
      expect(again.text).toContain("against: Stinking Cloud, as their turn begins in the cloud");
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(begins(storyId, sarah())).toHaveLength(1);
      expect(left(storyId, sarah())).toMatchObject({ actions: 1, bonus: true });
      expect(turn(storyId)).toBe(sarah());
    });
  });

  describe("the turn of whoever failed", () => {
    /** Sam stands in his own cloud with Walter, failed as his second turn began, and it is that turn. */
    const sick = async (sheets: Parameters<typeof ready>[0] = {}): Promise<number> => {
      const storyId = await clouded(() => [sam(), walter()], sheets);
      // Walter's turn begins there first, with an 11; Sam's with a 10.
      d20s(11, 10);
      next(storyId);
      until(storyId, sam());
      expect(left(storyId, sam()).none).toMatchObject({ source: SC });
      return storyId;
    };

    it("holds no attack", async () => {
      const storyId = await sick();
      expect(() => hit(storyId, sam(), walter())).toThrow(WHY);
      expect(() => hit(storyId, sam(), callum(), "Sling", { how: "ranged" })).toThrow(WHY);
    });

    it("holds no spell that takes an action, and none that takes a Bonus Action", async () => {
      const storyId = await sick();
      expect(() => cast(storyId, sam(), "Fire Bolt", [callum()])).toThrow(WHY);
      expect(() => cast(storyId, sam(), "Shield of Faith", [sam()])).toThrow(WHY);
      // Nothing was spent on either.
      expect(holding(storyId, sam())).toBe(SC);
    });

    it("holds no Dash: with too few feet they stay, and are told how far they get", async () => {
      const storyId = await sick({ sam: { vitals: vitals(200, { speed: 15 }) } });
      expect(() => leave(storyId, sam())).toThrow("Getting out of the cloud takes 20 feet of movement, and Sam Calloway has 15 left this turn.");
      // The Dash action would have done it, and the cloud is why it is not there.
      expect(() => leave(storyId, sam(), { dash: true })).toThrow(WHY);
      expect(whats(storyId, sam())).toContain("within");
    });

    it("their move is theirs: 20 feet take them out, Poisoned still and with no action until the turn ends", async () => {
      const storyId = await sick();
      const out = leave(storyId, sam());
      expect(out.tell!.says).toBe("Sam Calloway gets out of the cloud: 20 feet of movement.");
      expect(out.lifts).toEqual([{ personId: sam(), by: sam(), source: SC, what: "within" }]);
      expect(whats(storyId, sam())).toEqual(["poisoned", "no-action"]);
      expect(left(storyId, sam())).toMatchObject({ actions: 0, bonus: false, feet: 20 });
      expect(() => hit(storyId, sam(), callum(), "Sling", { how: "ranged" })).toThrow(WHY);
      // The turn ends, and with it the poisoning. Outside the cloud their next turn begins with no saving throw.
      const made = begins(storyId, sam()).length;
      next(storyId);
      expect(whats(storyId, sam())).toEqual([]);
      until(storyId, sam());
      expect(begins(storyId, sam())).toHaveLength(made);
      expect(left(storyId, sam())).toMatchObject({ actions: 1, bonus: true });
    });

    it("an ability check made in it has Disadvantage: they are Poisoned", async () => {
      const storyId = await sick();
      const made = rollCheckNow(t.world, storyId, { personId: sam(), kind: "check", ability: "str", dc: 10 }, quiet);
      expect(made.check).toMatchObject({ mode: "disadvantage" });
    });

    it("what rides on the poisoning goes with it: Poisoned no more, the turn is whole", async () => {
      const storyId = await sick();
      const scene = t.world.currentScene(storyId)!;
      t.world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: "The poison is drawn out.", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, lifts: [{ personId: sam(), what: "poisoned" }] } });
      expect(whats(storyId, sam())).toEqual(["within"]);
      expect(left(storyId, sam()).none).toBeUndefined();
      expect(left(storyId, sam())).toMatchObject({ actions: 1, bonus: true });
    });
  });

  describe("coming into it", () => {
    it("asks no saving throw: whoever walks in to strike stands in the cloud, and makes it as their next turn begins there", async () => {
      const storyId = await clouded(() => [walter()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      const blow = hit(storyId, sarah(), walter());
      expect(blow.attack).toMatchObject({ personId: sarah(), targetId: walter(), hit: true });
      const lines = dice(storyId).slice(-2);
      expect(lines[0]!.dice.tell!.says).toBe("Sarah goes into the cloud after Walter Brask: 15 feet of movement.");
      expect(lines[0]!.dice.gives).toMatchObject([{ what: "within", personId: sarah(), by: sam(), source: SC, out: 15, flat: true, enters: { ability: "con", dc: 11, begins: true } }]);
      expect(saves(storyId)).toEqual([]);
      expect(left(storyId, sarah())).toMatchObject({ feet: 15 });
      expect(near(storyId, sarah())).toEqual([walter()]);
      // The walk and the blow are one thing she did.
      expect(linesToTakeBack(t.world, storyId)).toBe(2);
      // Walter's turn begins in it, and then hers does.
      next(storyId);
      until(storyId, sarah());
      expect(saves(storyId).map((s) => s.check!.personId)).toEqual([walter(), sarah()]);
      expect(whats(storyId, sarah())).toEqual(["within", "poisoned", "no-action"]);
      // From 15 feet in, 15 feet take her out again.
      expect(leave(storyId, sarah()).tell).toBeDefined();
      expect(whats(storyId, sarah())).toEqual(["poisoned", "no-action"]);
    });

    it("a blow that reaches 10 feet walks 10 feet in, and a shot walks nowhere", async () => {
      const storyId = await clouded(() => [walter()], { sarah: { attacks: [pike, sling] } });
      next(storyId);
      hit(storyId, sarah(), walter(), "Pike");
      expect(left(storyId, sarah())).toMatchObject({ feet: 10 });
      expect(held(storyId, sarah())).toMatchObject([{ what: "within", out: 10 }]);
      const other = await clouded(() => [walter()], { sarah: { attacks: [pike, sling] } });
      next(other);
      hit(other, sarah(), walter(), "Sling", { how: "ranged" });
      expect(left(other, sarah())).toMatchObject({ feet: 0 });
      expect(held(other, sarah())).toEqual([]);
    });
  });

  describe("its minute", () => {
    const round = (storyId: number): number => fightNow(t.world, storyId)!.round;
    /** On to this round's turn of Sam's, who cast it. */
    const on = (storyId: number, to: number): void => {
      for (let n = 0; n < 60 && !(round(storyId) === to && turn(storyId) === sam()); n++) next(storyId);
      expect([round(storyId), turn(storyId)]).toEqual([to, sam()]);
    };

    it("ten rounds on, as its caster's turn comes round, the cloud is gone and asks nothing more", async () => {
      const storyId = await clouded(() => [walter(), callum()]);
      expect(round(storyId)).toBe(1);
      on(storyId, 10);
      // Sam's tenth turn, and the two who follow: they stand in it still.
      next(storyId);
      next(storyId);
      next(storyId);
      expect([round(storyId), turn(storyId)]).toEqual([10, callum()]);
      expect(whats(storyId, walter())).toContain("within");
      expect(whats(storyId, callum())).toContain("within");
      expect(begins(storyId, walter())).toHaveLength(10);
      on(storyId, 11);
      expect(held(storyId, walter())).toEqual([]);
      expect(held(storyId, callum())).toEqual([]);
      // Its minute is over for its caster too, and a round later nobody has made another saving throw (docs/rulebook.md R204).
      expect(holding(storyId, sam())).toBe("");
      on(storyId, 12);
      expect(begins(storyId, walter())).toHaveLength(10);
      expect(begins(storyId, callum())).toHaveLength(10);
    });

    it("whoever walked in later has only what was left of it: the cloud is gone for everybody at once", async () => {
      const storyId = await clouded(() => [walter()]);
      on(storyId, 4);
      next(storyId);
      expect([round(storyId), turn(storyId)]).toEqual([4, sarah()]);
      hit(storyId, sarah(), walter());
      expect(held(storyId, sarah())).toMatchObject([{ what: "within", until: "minute", out: 15, joins: walter() }]);
      on(storyId, 10);
      expect(whats(storyId, sarah())).toContain("within");
      expect(whats(storyId, walter())).toContain("within");
      on(storyId, 11);
      expect(held(storyId, sarah())).toEqual([]);
      expect(held(storyId, walter())).toEqual([]);
    });
  });

  describe("the app's own fighter", () => {
    it("who failed and has nobody within their reach gets out with their move, and does nothing more", async () => {
      const storyId = await clouded(() => [walter()]);
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines[0]!.text).toContain("Walter Brask gets out of the cloud: 20 feet of movement.");
      expect(lines[1]!.text).toContain(`Walter Brask does nothing more. ${WHY}`);
      expect(lines.some((l) => l.dice.attack)).toBe(false);
      expect(turn(storyId)).toBe(callum());
      expect(held(storyId, walter())).toEqual([]);
      // Out of the cloud, his next turn begins with no saving throw, and he strikes.
      until(storyId, walter());
      expect(begins(storyId, walter())).toHaveLength(1);
      play(storyId);
      expect(dice(storyId).some((l) => l.dice.attack?.personId === walter())).toBe(true);
    });

    it("who failed with somebody within their reach stays, and does nothing", async () => {
      const storyId = await clouded(() => [walter()]);
      next(storyId);
      hit(storyId, sarah(), walter());
      until(storyId, walter());
      expect(left(storyId, walter()).none).toMatchObject({ source: SC });
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.dice.attack || l.dice.tell?.out)).toBe(false);
      expect(lines[0]!.text).toContain(`Walter Brask does nothing more. ${WHY}`);
      expect(whats(storyId, walter())).toEqual(["within"]);
    });

    it("who succeeded with somebody within their reach strikes from where they stand", async () => {
      const storyId = await clouded(() => [walter()]);
      next(storyId);
      hit(storyId, sarah(), walter());
      d20s(11, 10);
      until(storyId, walter());
      expect(left(storyId, walter()).none).toBeUndefined();
      play(storyId);
      expect(dice(storyId).some((l) => l.dice.attack?.personId === walter() && l.dice.attack.targetId === sarah())).toBe(true);
      expect(whats(storyId, walter())).toEqual(["within"]);
    });

    it("too slow to walk out and with no action for the Dash, stays where they are", async () => {
      const storyId = await clouded(() => [walter()], { walter: { vitals: vitals(200, { speed: 15 }) } });
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.dice.tell?.out)).toBe(false);
      expect(lines[0]!.text).toContain(`Walter Brask does nothing more. ${WHY}`);
      expect(whats(storyId, walter())).toEqual(["within"]);
    });
  });
});
