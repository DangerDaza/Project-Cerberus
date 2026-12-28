// Entangle's plants (docs/rulebook.md R111): whoever it is cast around stands in Difficult Terrain while the spell is
// held, whatever their saving throw came to, with the way out and the way in that Difficult Terrain costs. Its
// saving throw is asked once, at the casting. Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { areaOf, heldIn, standsOnly, standsPlain } from "../../src/shared/rulebook-area.ts";
import { givenWords, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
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

describe("what the book says", () => {
  it("Entangle: plants that are Difficult Terrain for the duration, and a saving throw asked once, at the casting", () => {
    const text = spell("spell:entangle");
    expect(text).toContain("Grasping plants sprout from the ground in a 20-foot square within range. For the duration, these plants turn the ground in the area into Difficult Terrain. They disappear when the spell ends.");
    expect(text).toContain("Each creature (other than you) in the area when you cast the spell must succeed on a Strength saving throw or have the Restrained condition until the spell ends.");
    expect(text).toContain("On a success, it frees itself from the grasping plants and is no longer Restrained by them.");
    // The spell asks no saving throw of whoever enters the plants or stays in them.
    expect(text).not.toContain("enters");
    expect(text).not.toContain("its turn");
    expect(SPELL_LEAVES.Entangle).toEqual({ on: "fail", leaves: [{ what: "restrained", until: "minute", breaks: true }], stands: [{ what: "within", until: "minute", out: 20 }] });
  });

  it("Difficult Terrain: every foot costs 1 extra, so the 10 feet from the middle of a 20-foot square to its edge cost 20", () => {
    expect(words("rules-glossary/rules-definitions/difficult-terrain")).toContain("If a space is Difficult Terrain, every foot of movement in that space costs 1 extra foot.");
    const square = 20;
    expect(SPELL_LEAVES.Entangle!.stands![0]!.out).toBe((square / 2) * 2);
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const given = (): Given[] => givenFrom(SPELL_LEAVES.Entangle!.stands!, to, ann, "Entangle", undefined, { held: true, dc: 13, above: 0 });

  it("what Entangle leaves on whoever it was cast around: where they stand and the way out, and no saving throw again", () => {
    const [g] = given();
    expect(g).toMatchObject({ what: "within", personId: bo, by: ann, source: "Entangle", until: "minute", out: 20, spell: "Entangle" });
    expect(g!.enters).toBeUndefined();
    expect(givenWords(g!)).toBe("Bo stands in the plants while Entangle is held: 20 feet of movement to get out.");
    expect(givenShort(g!)).toBe("in the plants");
    expect(areaOf("Entangle")).toBe("the plants");
  });

  it("the form says it before the spell is cast", () => {
    expect(spellKeeps("Entangle", "Ann", true)).toContain("Whoever it is cast around stands in the plants while Entangle is held, where every foot of movement costs 1 extra. Getting out takes 20 feet of movement.");
    expect(standsOnly("Entangle", 20, true)).toBe("Whoever it is cast around stands in the plants while Entangle is held, where every foot of movement costs 1 extra. Getting out takes 20 feet of movement.");
  });

  it("it lasts a minute of the fight at most: ten rounds on, as its caster's turn comes round", () => {
    const start: LastingLine = { fight: { type: "start", round: 1, turn: ann, fighters: [{ personId: ann }, { personId: bo }] } } as never;
    const turn = (who: number, round: number): LastingLine => ({ fight: { type: "turn", round, turn: who, skipped: [] } }) as never;
    const lines: LastingLine[] = [start, { gives: given() }];
    for (let round = 1; round <= 10; round++) lines.push(turn(bo, round), turn(ann, round + 1));
    expect(lastingOf(lines.slice(0, -1)).map((g) => g.what)).toEqual(["within"]);
    expect(lastingOf(lines).map((g) => g.what)).toEqual([]);
  });

  it("its lines", () => {
    expect(standsPlain(["Bo", "Cy"], "Entangle")).toBe("Bo and Cy stand in the plants, where every foot of movement costs 1 extra.");
    expect(standsPlain(["Bo"], "Entangle")).toBe("Bo stands in the plants, where every foot of movement costs 1 extra.");
    expect(heldIn("Bo", "Entangle", "Restrained")).toBe("Restrained: Bo cannot move, and stays in the plants. An action and a Strength (Athletics) check break free.");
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
  /** Every saving throw and check somebody made, the lines that took somebody out of the plants or into them, and somebody's blows. */
  const checks = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.check?.personId === who ? [d.dice] : []));
  const outLines = (storyId: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.tell?.out ? [d.dice] : []));
  const wentIn = (storyId: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.tell?.into ? [d.dice] : []));
  const blows = (storyId: number, by: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.attack?.personId === by ? [d.dice] : []));

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const sling = { name: "Sling", reach: "ranged" as const, span: "range 30/120 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Entangle", "Web"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit. The spell save DC is 11
   * (8 + 3 + 0), and nobody adds anything to a Strength saving throw or a Strength (Athletics) check: a 10 fails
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
  /** The d20 comes up as these, one after the other, and then as the last of them. */
  const d20s = (...rolls: number[]): void => {
    const queue = [...rolls];
    bookDice.d20 = () => (queue.length > 1 ? queue.shift()! : queue[0]!);
  };
  /** Sam's Entangle around whoever is named, and it is still Sam's turn. The d20 is whatever the test set before. */
  const entangled = async (who: () => number[], his: Record<string, unknown> = {}, hers: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await begun(his, hers);
    cast(storyId, sam(), "Entangle", who());
    return storyId;
  };

  describe("the casting", () => {
    it("everybody it is cast around makes the Strength saving throw, and stands in the plants whatever it came to", async () => {
      const storyId = await begun();
      // Sarah's d20 is a 10, which fails against 11; Walter Brask's an 11, which succeeds.
      d20s(10, 11);
      const made = cast(storyId, sam(), "Entangle", [sarah(), walter()]);
      expect(made.cast!.results.map((r) => r.save?.success)).toEqual([false, true]);
      expect(made.cast!.results.every((r) => r.save?.ability === "str")).toBe(true);
      expect(whats(storyId, sarah())).toEqual(["restrained", "within"]);
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(held(storyId, walter())[0]).toMatchObject({ what: "within", by: sam(), source: "Entangle", spell: "Entangle", out: 20 });
      expect(held(storyId, walter())[0]!.enters).toBeUndefined();
      expect(made.cast!.own).toContain("Sarah and Walter Brask stand in the plants, where every foot of movement costs 1 extra.");
      // "Each creature (other than you)": its caster stands outside them.
      expect(held(storyId, sam())).toEqual([]);
      expect(holding(storyId, sam())).toBe("Entangle");
    });

    it("outside a fight the saving throw is made at the casting, and nothing is kept", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam(), "Entangle", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ ability: "str", success: false });
      expect(made.gives ?? []).toEqual([]);
      expect(lastingNow(t.world, storyId)).toEqual([]);
    });

    it("no saving throw is asked of whoever stays in them, as a turn begins or as it ends", async () => {
      bookDice.d20 = () => 11;
      const storyId = await entangled(() => [sarah(), walter()]);
      const before = dice(storyId).length;
      // A whole round, and round again to Sam.
      next(storyId);
      next(storyId);
      next(storyId);
      expect(turn(storyId)).toBe(sam());
      expect(dice(storyId).slice(before).some((d) => d.dice.check)).toBe(false);
      expect(checks(storyId, sarah())).toEqual([]);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(whats(storyId, walter())).toEqual(["within"]);
    });
  });

  describe("getting out, and from inside", () => {
    /** Sarah made the saving throw and stands in Sam's plants, free, and it is her turn. */
    const there = async (hers: Record<string, unknown> = {}): Promise<number> => {
      const storyId = await begun({}, hers);
      bookDice.d20 = () => 11;
      cast(storyId, sam(), "Entangle", [sarah()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(whats(storyId, sarah())).toEqual(["within"]);
      return storyId;
    };

    it("costs 20 feet of movement, and they stand in the plants no longer", async () => {
      const storyId = await there();
      const made = leave(storyId, sarah());
      expect(made.tell).toMatchObject({ says: "Sarah gets out of the plants: 20 feet of movement, since every foot there costs 1 extra.", out: { personId: sarah(), by: sam(), source: "Entangle" } });
      expect(made.spends).toEqual({ personId: sarah(), costs: [], feet: 20 });
      expect(held(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah())).toMatchObject({ feet: 20, actions: 1 });
      // Out of them, she walks up and strikes as anyone does.
      expect(hit(storyId, sarah(), walter()).attack!.hit).toBe(true);
    });

    it("whoever the plants hold goes nowhere, and is told the check that frees them", async () => {
      const storyId = await entangled(() => [sarah()]);
      next(storyId);
      expect(whats(storyId, sarah())).toEqual(["restrained", "within"]);
      expect(speed(storyId, sarah())).toBe(0);
      expect(() => leave(storyId, sarah())).toThrow("Restrained: Sarah cannot move, and stays in the plants. An action and a Strength (Athletics) check break free.");
    });

    it("free of their hold by the check, they stand in the plants still, and the feet of the same turn take them out", async () => {
      const storyId = await entangled(() => [sarah()]);
      next(storyId);
      bookDice.d20 = () => 11;
      const broke = strain(storyId, sarah());
      expect(broke.use!.saves![0]).toMatchObject({ ability: "str", skill: "athletics", dc: 11, success: true });
      expect(broke.lifts).toEqual([{ personId: sarah(), what: "restrained", by: sam(), source: "Entangle" }]);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(speed(storyId, sarah())).toBe(30);
      leave(storyId, sarah());
      expect(held(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah())).toMatchObject({ feet: 20, actions: 0 });
    });

    it("nobody walks up to strike from inside them", async () => {
      const storyId = await there();
      expect(() => hit(storyId, sarah(), walter())).toThrow('Sarah stands in the plants, and Walter Brask is not within their reach. Get out first ("Leave the plants", 20 feet of movement)');
    });

    it("a move told from inside them waits until they are out", async () => {
      const storyId = await begun({ casting: casting() });
      until(storyId, walter());
      bookDice.d20 = () => 11;
      cast(storyId, walter(), "Entangle", [sam()]);
      next(storyId);
      expect(turn(storyId)).toBe(sam());
      await expect(tellInFight(t.app, t.world, storyId, { text: "I get behind the cart" }, quiet)).rejects.toThrow('Sam Calloway stands in the plants, where every foot of movement costs 1 extra. Get out first: "Leave the plants" on the fight\'s screen takes 20 feet of movement.');
    });
  });

  describe("going in after somebody", () => {
    it("a blow by hand at somebody in the plants costs 10 feet of movement, and no saving throw is asked on the way in", async () => {
      bookDice.d20 = () => 11;
      const storyId = await entangled(() => [walter()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      const before = dice(storyId).length;
      const blow = hit(storyId, sarah(), walter());
      const made = dice(storyId).slice(before);
      expect(made).toHaveLength(2);
      expect(made[0]!.text).toBe("Sarah goes into the plants after Walter Brask: 10 feet of movement, since every foot there costs 1 extra.");
      expect(made[0]!.dice).toMatchObject({ tell: { into: { personId: sarah(), by: sam(), source: "Entangle" } }, spends: { personId: sarah(), costs: [], feet: 10 }, gives: [{ what: "within", personId: sarah(), by: sam(), source: "Entangle", out: 10 }] });
      expect(blow.attack).toMatchObject({ personId: sarah(), targetId: walter(), mode: "normal", hit: true });
      expect(checks(storyId, sarah())).toEqual([]);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(near(storyId, sarah())).toEqual([walter()]);
      // A step inside, the way out is 10 feet for her, and Walter Brask, whom she walks away from, strikes as she goes.
      const then = dice(storyId).length;
      leave(storyId, sarah());
      const went = dice(storyId).slice(then);
      expect(went[0]!.text).toBe("Sarah makes for the edge of the plants.");
      expect(went[0]!.dice.spends).toEqual({ personId: sarah(), costs: [], feet: 10 });
      expect(went.some((l) => l.dice.attack?.personId === walter() && l.dice.attack.targetId === sarah())).toBe(true);
      expect(went.at(-1)!.text).toBe("Sarah gets out of the plants: 10 feet of movement, since every foot there costs 1 extra.");
      expect(held(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah()).feet).toBe(20);
    });

    it("the way in and the blow are one thing they did: Take it back takes both", async () => {
      bookDice.d20 = () => 11;
      const storyId = await entangled(() => [walter()]);
      next(storyId);
      const before = dice(storyId).length;
      hit(storyId, sarah(), walter());
      expect(dice(storyId).length).toBe(before + 2);
      t.play.takeBackInFight(t.world, storyId);
      expect(dice(storyId).length).toBe(before);
      expect(wentIn(storyId)).toEqual([]);
      expect(held(storyId, sarah())).toEqual([]);
      expect(turn(storyId)).toBe(sarah());
    });

    it("a weapon that reaches 10 feet strikes from outside them", async () => {
      bookDice.d20 = () => 11;
      const whip = { name: "Whip", reach: "melee" as const, span: "reach 10 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Slashing" as const }], rider: "" };
      const storyId = await entangled(() => [walter()], {}, { attacks: [whip] });
      next(storyId);
      const blow = hit(storyId, sarah(), walter(), "Whip");
      expect(blow.attack).toMatchObject({ targetId: walter(), hit: true });
      expect(wentIn(storyId)).toEqual([]);
      expect(held(storyId, sarah())).toEqual([]);
    });
  });

  describe("when the spell ends", () => {
    it("nobody stands in the plants once their caster holds another spell", async () => {
      bookDice.d20 = () => 11;
      const storyId = await entangled(() => [sarah(), walter()]);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      // A round on, in Sam's next turn.
      next(storyId);
      next(storyId);
      next(storyId);
      expect(turn(storyId)).toBe(sam());
      cast(storyId, sam(), "Web", [walter()]);
      expect(holding(storyId, sam())).toBe("Web");
      expect(held(storyId, sarah())).toEqual([]);
      expect(held(storyId, walter()).map((g) => g.source)).toEqual(["Web"]);
    });
  });

  describe("an enemy the app plays", () => {
    it("free of their hold, they get out for 20 feet, walk up and strike", async () => {
      bookDice.d20 = () => 11;
      const storyId = await entangled(() => [walter()]);
      expect(whats(storyId, walter())).toEqual(["within"]);
      until(storyId, walter());
      play(storyId);
      expect(outLines(storyId)).toHaveLength(1);
      expect(outLines(storyId)[0]).toMatchObject({ tell: { says: "Walter Brask gets out of the plants: 20 feet of movement, since every foot there costs 1 extra." }, spends: { personId: walter(), costs: [], feet: 20 } });
      expect(blows(storyId, walter()).length).toBeGreaterThan(0);
      expect(held(storyId, walter())).toEqual([]);
    });

    it("held, they strain against the plants, and free again they get out with the feet of the same turn", async () => {
      const storyId = await entangled(() => [walter()]);
      expect(whats(storyId, walter())).toEqual(["restrained", "within"]);
      until(storyId, walter());
      bookDice.d20 = () => 11;
      play(storyId);
      const lines = dice(storyId);
      expect(lines.some((l) => l.dice.use?.action === "break-free" && l.dice.use.personId === walter())).toBe(true);
      expect(outLines(storyId)).toHaveLength(1);
      // Their action went to the check: no blow this turn.
      expect(blows(storyId, walter())).toHaveLength(0);
      expect(held(storyId, walter())).toEqual([]);
    });

    it("with somebody within their reach they strike from where they stand, and stay in the plants", async () => {
      bookDice.d20 = () => 11;
      const storyId = await entangled(() => [walter()]);
      next(storyId);
      // Sarah goes in after him and strikes: they stand within each other's reach.
      hit(storyId, sarah(), walter());
      next(storyId);
      play(storyId);
      expect(outLines(storyId)).toHaveLength(0);
      expect(blows(storyId, walter()).length).toBeGreaterThan(0);
      expect(blows(storyId, walter()).every((b) => b.attack!.targetId === sarah())).toBe(true);
      expect(whats(storyId, walter())).toEqual(["within"]);
    });
  });
});
