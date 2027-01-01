// Walking into a spell's area that stays (docs/rulebook.md R109): a blow by hand at somebody who stands in the webs
// takes whoever strikes it in, for the feet the webs cost, with the saving throw of whoever enters them at once. A
// blow that reaches them from the edge takes nobody in: any blow at somebody in the grease, and a long weapon at
// somebody in the webs. Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { entersLabel, goesInWords, notStruck, reachFeet, tooFarIn, walkInFeet } from "../../src/shared/rulebook-area.ts";
import type { Given } from "../../src/shared/rulebook-lasting.ts";
import { SPELL_LEAVES } from "../../src/shared/rulebook-spell-leaves.ts";
import { subclassFile } from "../../src/shared/rulebook-subclass.ts";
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
import { importSubclasses } from "../../src/server/rulebook/subclasses.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";
import { kennelKeeper } from "../helpers/subclass.ts";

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
  it("Web: whoever enters the webs makes the saving throw, the first time on a turn", () => {
    expect(spell("spell:web")).toContain("The first time a creature enters the webs on a turn or starts its turn there, it must succeed on a Dexterity saving throw or have the Restrained condition while in the webs or until it breaks free.");
  });

  it("Grease: whoever enters the area makes the saving throw", () => {
    expect(spell("spell:grease")).toContain("A creature that enters the area or ends its turn there must also succeed on that save or fall Prone.");
  });

  it("Difficult Terrain: every foot costs 1 extra", () => {
    expect(words("rules-glossary/rules-definitions/difficult-terrain")).toContain("If a space is Difficult Terrain, every foot of movement in that space costs 1 extra foot.");
  });

  it("Restrained: their own attack rolls have Disadvantage, and their Speed is 0", () => {
    const text = words("rules-glossary/rules-definitions/restrained-condition");
    expect(text).toContain("Attack rolls against you have Advantage, and your attack rolls have Disadvantage.");
    expect(text).toContain("Your Speed is 0 and can't increase.");
  });
});

describe("in words and numbers", () => {
  it("how far a blow reaches is read from its sheet, and is 5 feet where the sheet says nothing", () => {
    expect(reachFeet("reach 5 ft.")).toBe(5);
    expect(reachFeet("reach 10 ft.")).toBe(10);
    expect(reachFeet("Reach 15 ft. or range 20/60 ft.")).toBe(15);
    expect(reachFeet("")).toBe(5);
  });

  it("the way in is what the way out costs, less twice the reach: Difficult Terrain doubles every foot", () => {
    const webs = SPELL_LEAVES.Web!.leaves[0]!.out!;
    const grease = SPELL_LEAVES.Grease!.stands![0]!.out!;
    // A 20-foot Cube: 10 feet from its middle to its edge. A reach of 5 feet strikes from 5 feet inside it.
    expect(walkInFeet(webs, 5)).toBe(10);
    // A reach of 10 feet strikes from its edge.
    expect(walkInFeet(webs, 10)).toBe(0);
    // A 10-foot square: 5 feet from its middle to its edge, which any blow by hand reaches.
    expect(walkInFeet(grease, 5)).toBe(0);
    expect(walkInFeet(grease, 10)).toBe(0);
  });

  it("its lines", () => {
    expect(entersLabel("Web")).toBe("Web, as they enter the webs");
    expect(goesInWords("Bo", "Cy", "Web", 10)).toBe("Bo goes into the webs after Cy: 10 feet of movement, since every foot there costs 1 extra.");
    expect(tooFarIn("Bo", "Cy", "Web", 10, 5)).toBe("Cy stands in the webs, and going in after them takes 10 feet of movement (every foot there costs 1 extra). Bo has 5 left this turn. A shot, a spell or a weapon that strikes from farther off still reaches.");
    expect(notStruck("Bo")).toBe("Bo has not struck yet.");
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
  /** The saving throws somebody made on their way into the webs, and the ones their turns began with there. */
  const entered = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.check?.personId === who && d.dice.label === "Web, as they enter the webs" ? [d.dice] : []));
  const began = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.began && d.dice.check?.personId === who ? [d.dice] : []));
  const wentIn = (storyId: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.tell?.into ? [d.dice] : []));
  const blows = (storyId: number, by: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.attack?.personId === by ? [d.dice] : []));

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
  /** Sam's Web around whoever is named, and then it is Sarah's turn. Nobody makes a saving throw at the casting. */
  const webbed = async (who: () => number[], his: Record<string, unknown> = {}, hers: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await begun(his, hers);
    cast(storyId, sam(), "Web", who());
    next(storyId);
    expect(turn(storyId)).toBe(sarah());
    return storyId;
  };
  /** The d20 comes up as these, one after the other, and then as the last of them. */
  const d20s = (...rolls: number[]): void => {
    const queue = [...rolls];
    bookDice.d20 = () => (queue.length > 1 ? queue.shift()! : queue[0]!);
  };

  describe("a blow by hand at somebody in the webs", () => {
    it("takes them in for 10 feet of movement, and they stand in the webs: the saving throw is rolled at once, and after a success the blow is struck", async () => {
      const storyId = await webbed(() => [walter()]);
      expect(whats(storyId, walter())).toEqual(["within"]);
      const before = dice(storyId).length;
      bookDice.d20 = () => 11;
      const blow = hit(storyId, sarah(), walter());
      const made = dice(storyId).slice(before);
      expect(made).toHaveLength(3);
      expect(made[0]!.text).toBe("Sarah goes into the webs after Walter Brask: 10 feet of movement, since every foot there costs 1 extra.");
      expect(made[0]!.dice).toMatchObject({
        tell: { into: { personId: sarah(), by: sam(), source: "Web" }, moved: { personId: sarah(), left: [], near: [walter()] } },
        spends: { personId: sarah(), costs: [], feet: 10 },
        gives: [{ what: "within", personId: sarah(), who: "Sarah", by: sam(), source: "Web", spell: "Web", out: 10, enters: { ability: "dex", dc: 11, then: [{ what: "restrained", personId: sarah(), who: "Sarah" }] } }],
      });
      expect(made[1]!.text).toContain("Saving throw for Sarah, Dexterity, against: Web, as they enter the webs.");
      expect(made[1]!.dice.check).toMatchObject({ kind: "save", ability: "dex", dc: 11, success: true });
      expect(made[1]!.dice.check!.because).toContain("Nothing holds Sarah, who stands in the webs now.");
      expect(made[1]!.dice.began).toBeUndefined();
      expect(made[2]!.dice.attack).toMatchObject({ personId: sarah(), targetId: walter(), mode: "normal", hit: true });
      expect(blow.attack).toBeDefined();
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(near(storyId, sarah())).toEqual([walter()]);
      // The 10 feet that took her in are spent.
      expect(left(storyId, sarah()).feet).toBe(10);
    });

    it("a failed saving throw holds them there, and the blow is not struck by that asking", async () => {
      const storyId = await webbed(() => [walter()]);
      const before = dice(storyId).length;
      const came = hit(storyId, sarah(), walter());
      const made = dice(storyId).slice(before);
      expect(made).toHaveLength(2);
      expect(came.attack).toBeUndefined();
      expect(came.check).toMatchObject({ kind: "save", ability: "dex", dc: 11, success: false, against: ["restrained"] });
      expect(came.check!.because.slice(-2)).toEqual(["Sarah is Restrained in the webs, until an action and a Strength (Athletics) check breaks them free.", "Sarah has not struck yet."]);
      expect(whats(storyId, sarah())).toEqual(["within", "restrained"]);
      expect(speed(storyId, sarah())).toBe(0);
      // Nothing of the turn went but the feet: the attack is still hers.
      expect(left(storyId, sarah())).toMatchObject({ actions: 1, attacked: false });
      expect(blows(storyId, sarah())).toHaveLength(0);
    });

    it("held at the edge they still reach whoever they came for, and strike with Disadvantage", async () => {
      const storyId = await webbed(() => [walter()]);
      hit(storyId, sarah(), walter());
      const before = dice(storyId).length;
      const blow = hit(storyId, sarah(), walter());
      expect(dice(storyId).slice(before)).toHaveLength(1);
      expect(blow.attack).toMatchObject({ personId: sarah(), targetId: walter(), mode: "disadvantage", dice: [10, 10] });
      expect(wentIn(storyId)).toHaveLength(1);
      expect(entered(storyId, sarah())).toHaveLength(1);
    });

    it("or break free first, with their action", async () => {
      const storyId = await webbed(() => [walter()]);
      hit(storyId, sarah(), walter());
      bookDice.d20 = () => 11;
      expect(strain(storyId, sarah()).use!.saves![0]).toMatchObject({ ability: "str", skill: "athletics", dc: 11, success: true });
      expect(whats(storyId, sarah())).toEqual(["within"]);
      // Free of the hold, the 20 feet she has left take her out: 10 from where she stands.
      const out = leave(storyId, sarah());
      expect(out.tell!.says).toBe("Sarah gets out of the webs: 10 feet of movement, since every foot there costs 1 extra.");
      expect(whats(storyId, sarah())).toEqual([]);
      // 10 feet in and 10 feet out are spent.
      expect(left(storyId, sarah()).feet).toBe(20);
    });

    it("the way in, its saving throw and the blow are one thing they did: Take it back takes all three", async () => {
      const storyId = await webbed(() => [walter()]);
      bookDice.d20 = () => 11;
      const before = dice(storyId).length;
      hit(storyId, sarah(), walter());
      expect(dice(storyId).length).toBe(before + 3);
      expect(linesToTakeBack(t.world, storyId)).toBe(3);
      t.play.takeBackInFight(t.world, storyId);
      expect(dice(storyId).length).toBe(before);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(near(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah()).feet).toBe(0);
    });

    it("stopped by the saving throw, Take it back takes the way in with it", async () => {
      const storyId = await webbed(() => [walter()]);
      const before = dice(storyId).length;
      hit(storyId, sarah(), walter());
      expect(linesToTakeBack(t.world, storyId)).toBe(2);
      t.play.takeBackInFight(t.world, storyId);
      expect(dice(storyId).length).toBe(before);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah()).feet).toBe(0);
    });

    it("the failed saving throw's die thrown again with Heroic Inspiration makes the same line again, and the blow is still theirs", async () => {
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await webbed(() => [walter()], {}, human);
      hit(storyId, sarah(), walter());
      const hers = inspireView(t.world, storyId).find((v) => v.personId === sarah());
      expect(hers).toBeDefined();
      bookDice.d20 = () => 11;
      throwAgain(t.world, storyId, { messageId: hers!.messageId, at: hers!.dice[0]!.at }, quiet);
      const again = entered(storyId, sarah());
      expect(again).toHaveLength(1);
      expect(again[0]!.check).toMatchObject({ kind: "save", ability: "dex", dc: 11, success: true });
      expect(again[0]!.check!.because).toContain("Nothing holds Sarah, who stands in the webs now.");
      expect(again[0]!.inspired).toMatchObject({ personId: sarah(), was: 10, now: 11 });
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(linesToTakeBack(t.world, storyId)).toBe(2);
      expect(hit(storyId, sarah(), walter()).attack).toMatchObject({ mode: "normal" });
    });

    it("as their next turn begins there they make the saving throw of whoever starts a turn in the webs", async () => {
      const storyId = await webbed(() => [walter()]);
      bookDice.d20 = () => 11;
      hit(storyId, sarah(), walter());
      until(storyId, sam());
      until(storyId, sarah());
      expect(began(storyId, sarah())).toHaveLength(1);
      expect(began(storyId, sarah())[0]!.label).toBe("Web, as their turn begins in the webs");
    });

    it("when the spell ends nobody stands in the webs, whoever walked in among them", async () => {
      const storyId = await webbed(() => [walter()]);
      hit(storyId, sarah(), walter());
      expect(whats(storyId, sarah())).toEqual(["within", "restrained"]);
      until(storyId, sam());
      expect(holding(storyId, sam())).toBe("Web");
      // Another spell that asks Concentration takes Web's place.
      cast(storyId, sam(), "Web", []);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(whats(storyId, walter())).toEqual([]);
    });
  });

  describe("the first time on a turn", () => {
    it("whoever began the turn in the webs, got out and goes in again makes no second saving throw", async () => {
      const storyId = await begun();
      cast(storyId, sam(), "Web", [walter(), sarah()]);
      bookDice.d20 = () => 11;
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(began(storyId, sarah())).toHaveLength(1);
      leave(storyId, sarah());
      // 20 of her 30 feet took her out, and the other 10 take her in again.
      expect(left(storyId, sarah()).feet).toBe(20);
      const before = dice(storyId).length;
      const blow = hit(storyId, sarah(), walter());
      expect(dice(storyId).slice(before)).toHaveLength(2);
      expect(blow.attack).toMatchObject({ targetId: walter(), mode: "normal" });
      expect(entered(storyId, sarah())).toHaveLength(0);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      expect(held(storyId, sarah())[0]).toMatchObject({ out: 10 });
      expect(left(storyId, sarah()).feet).toBe(30);
    });

    it("whoever went in, got out and goes in again in the same turn makes none either", async () => {
      const storyId = await webbed(() => [walter()], {}, { vitals: vitals(60, { speed: 40 }), character: { cls: "class:fighter", level: 5, species: null, background: null, choices: null } });
      bookDice.d20 = () => 11;
      hit(storyId, sarah(), walter());
      expect(entered(storyId, sarah())).toHaveLength(1);
      leave(storyId, sarah());
      const blow = hit(storyId, sarah(), walter());
      expect(blow.attack).toBeDefined();
      expect(wentIn(storyId)).toHaveLength(2);
      expect(entered(storyId, sarah())).toHaveLength(1);
    });
  });

  describe("a blow that reaches from the edge takes nobody in", () => {
    it("a weapon that reaches 10 feet strikes somebody in the webs from outside them", async () => {
      const whip = { name: "Whip", reach: "melee" as const, span: "reach 10 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Slashing" as const }], rider: "" };
      const storyId = await webbed(() => [walter()], {}, { attacks: [whip] });
      const before = dice(storyId).length;
      const blow = hit(storyId, sarah(), walter(), "Whip");
      expect(dice(storyId).slice(before)).toHaveLength(1);
      expect(blow.attack).toMatchObject({ name: "Whip", mode: "normal" });
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("a shot does, and so does a blow said to strike from farther off", async () => {
      const storyId = await webbed(() => [walter()], {}, { attacks: [fists, sling] });
      const before = dice(storyId).length;
      expect(hit(storyId, sarah(), walter(), "Sling", { how: "ranged" }).attack).toBeDefined();
      expect(dice(storyId).slice(before)).toHaveLength(1);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(wentIn(storyId)).toHaveLength(0);
    });

    it("any blow by hand at somebody in the grease: its edge is 5 feet from its middle", async () => {
      const storyId = await begun();
      bookDice.d20 = () => 11;
      cast(storyId, sam(), "Grease", [walter()]);
      next(storyId);
      const before = dice(storyId).length;
      const blow = hit(storyId, sarah(), walter());
      expect(dice(storyId).slice(before)).toHaveLength(1);
      expect(blow.attack).toBeDefined();
      expect(whats(storyId, sarah())).toEqual([]);
      expect(wentIn(storyId)).toHaveLength(0);
    });

    it("whoever stands beside them already strikes where they stand", async () => {
      const storyId = await begun();
      // Sam and Walter have traded blows: the app knows them to be within each other's reach.
      hit(storyId, sam(), walter());
      until(storyId, sarah());
      until(storyId, sam());
      cast(storyId, sam(), "Web", [walter()]);
      until(storyId, sarah());
      until(storyId, sam());
      const before = dice(storyId).length;
      expect(hit(storyId, sam(), walter()).attack).toBeDefined();
      expect(dice(storyId).slice(before)).toHaveLength(1);
      expect(whats(storyId, sam())).toEqual([]);
    });
  });

  describe("what keeps them out", () => {
    it("too few feet left for the way in, and nothing is written", async () => {
      const storyId = await webbed(() => [walter()], {}, { vitals: vitals(60, { speed: 5 }) });
      const before = dice(storyId).length;
      expect(() => hit(storyId, sarah(), walter())).toThrow("Walter Brask stands in the webs, and going in after them takes 10 feet of movement (every foot there costs 1 extra). Sarah has 5 left this turn. A shot, a spell or a weapon that strikes from farther off still reaches.");
      expect(dice(storyId).length).toBe(before);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("a grip on somebody: they let go first", async () => {
      const storyId = await begun();
      until(storyId, sarah());
      // Sarah takes hold of Sam, who stands beside her: the d20 of his saving throw is a 2.
      bookDice.d20 = () => 2;
      grab(t.world, storyId, { personId: sarah(), targetId: sam(), does: "grapple" }, quiet);
      until(storyId, sam());
      cast(storyId, sam(), "Web", [walter()]);
      until(storyId, sarah());
      expect(() => hit(storyId, sarah(), walter())).toThrow("Sarah holds Sam Calloway. Let go first: dragging somebody through the webs costs more than the app counts.");
      expect(whats(storyId, sarah())).not.toContain("within");
    });

    it("a blow the turn no longer holds: nobody goes in for an attack the app would refuse", async () => {
      const storyId = await webbed(() => [walter()]);
      bookDice.d20 = () => 11;
      hit(storyId, sarah(), sam());
      const before = dice(storyId).length;
      expect(() => hit(storyId, sarah(), walter())).toThrow();
      expect(dice(storyId).length).toBe(before);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("an attack that is not on their sheet takes nobody in", async () => {
      const storyId = await webbed(() => [walter()]);
      bookDice.d20 = () => 11;
      const before = dice(storyId).length;
      expect(() => hit(storyId, sarah(), walter(), "Halberd")).toThrow("has no attack by that name");
      expect(dice(storyId).length).toBe(before);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("an attack that is refused after the way in takes the way in and its saving throw with it", async () => {
      // A Greatsword is used with two hands, and Sarah has a Shield on: the turn holds the blow, the webs let her
      // through with an 11, and the weapon's own rule then refuses it.
      const greatsword = { name: "Greatsword", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 2, sides: 6, plus: 0, kind: "Slashing" as const }], rider: "" };
      const storyId = await webbed(() => [walter()], {}, { attacks: [greatsword], worn: { armor: "", shield: true } });
      bookDice.d20 = () => 11;
      const before = dice(storyId).length;
      expect(() => hit(storyId, sarah(), walter(), "Greatsword")).toThrow("Sarah has a Shield on, and a Greatsword is used with two hands.");
      expect(dice(storyId).length).toBe(before);
      expect(wentIn(storyId)).toEqual([]);
      expect(entered(storyId, sarah())).toEqual([]);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah()).feet ?? 0).toBe(0);
    });
  });

  describe("a companion", () => {
    const hound = (): number => personId(t.world, "Sam Calloway's Mastiff");

    it("goes in with its own feet in its holder's turn, and makes its own saving throw", async () => {
      // Sam is a Ranger of a made-up subclass with a Mastiff, which acts in his turn. Sarah's webs go up around Walter.
      importSubclasses(t.world, [{ name: kennelKeeper.name, text: subclassFile(kennelKeeper) }]);
      const character = { cls: "class:ranger", level: 5, species: null, background: null, choices: null, path: { id: kennelKeeper.id, picks: {} } };
      setSheet(t.world, sam(), { scores: { ...plain, wis: 16 }, proficiency: 3, vitals: vitals(60, { initiative: 9 }), attacks: [fists], character } as never);
      setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60, { initiative: 5 }), attacks: [fists], casting: casting() } as never);
      setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200, { initiative: 1 }), attacks: [fists] } as never);
      const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
      useFeature(t.world, storyId, { personId: sam(), action: "own-call", choice: "mastiff" }, quiet);
      fight(storyId);
      until(storyId, sarah());
      cast(storyId, sarah(), "Web", [walter()]);
      bookDice.d20 = () => 19;
      until(storyId, sam());
      const bite = state(storyId).rulebook!.sheets[hound()]!.attacks![0]!.name;
      const blow = hit(storyId, hound(), walter(), bite);
      expect(wentIn(storyId)).toHaveLength(1);
      expect(wentIn(storyId)[0]).toMatchObject({ tell: { says: "Sam Calloway's Mastiff goes into the webs after Walter Brask: 10 feet of movement, since every foot there costs 1 extra.", into: { personId: hound(), by: sarah(), source: "Web" } }, spends: { personId: hound(), costs: [], feet: 10 } });
      expect(entered(storyId, hound())).toHaveLength(1);
      expect(entered(storyId, hound())[0]!.check).toMatchObject({ kind: "save", ability: "dex", dc: 11, success: true });
      expect(blow.attack).toMatchObject({ personId: hound(), targetId: walter() });
      expect(whats(storyId, hound())).toEqual(["within"]);
      // Its holder's feet are his own still, and he stands outside the webs.
      expect(left(storyId, sam()).feet).toBe(0);
      expect(whats(storyId, sam())).toEqual([]);
    });
  });

  describe("an enemy the app plays", () => {
    /** Walter Brask's Web around whoever is named, cast in his own turn, and then round 2 comes to him again. */
    const his = async (who: () => number[]): Promise<number> => {
      const storyId = await begun({ casting: casting() });
      until(storyId, walter());
      cast(storyId, walter(), "Web", who());
      bookDice.d20 = () => 11;
      until(storyId, sam());
      until(storyId, sarah());
      until(storyId, walter());
      return storyId;
    };

    it("leaves somebody in the webs alone while somebody else can be reached without going in", async () => {
      const storyId = await his(() => [sam()]);
      expect(whats(storyId, sam())).toContain("within");
      play(storyId);
      expect(blows(storyId, walter()).length).toBeGreaterThan(0);
      expect(blows(storyId, walter()).every((b) => b.attack!.targetId === sarah())).toBe(true);
      expect(wentIn(storyId)).toHaveLength(0);
      expect(whats(storyId, walter())).toEqual([]);
    });

    it("with everybody they fight in the webs, goes in after one of them and makes the saving throw", async () => {
      const storyId = await his(() => [sam(), sarah()]);
      play(storyId);
      expect(wentIn(storyId)).toHaveLength(1);
      expect(wentIn(storyId)[0]!.tell!.into).toMatchObject({ personId: walter(), by: walter(), source: "Web" });
      expect(entered(storyId, walter())).toHaveLength(1);
      expect(entered(storyId, walter())[0]!.check).toMatchObject({ dc: 11, success: true });
      expect(blows(storyId, walter()).length).toBeGreaterThan(0);
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(turn(storyId)).toBe(sam());
    });

    it("held by a failed saving throw on the way in, strikes all the same, with Disadvantage", async () => {
      const storyId = await his(() => [sam(), sarah()]);
      bookDice.d20 = () => 10;
      play(storyId);
      expect(entered(storyId, walter())[0]!.check).toMatchObject({ success: false });
      const struck = blows(storyId, walter());
      expect(struck.length).toBeGreaterThan(0);
      expect(struck[0]!.attack).toMatchObject({ mode: "disadvantage" });
      expect(whats(storyId, walter())).toEqual(["within", "restrained"]);
    });

    it("its way in is the app's doing: Take it back goes to what the player did before it", async () => {
      const storyId = await his(() => [sam(), sarah()]);
      const before = dice(storyId).length;
      play(storyId);
      expect(dice(storyId).length).toBeGreaterThan(before);
      // The player's last doing was passing Sarah's turn, which handed the turn to Walter Brask.
      expect(linesToTakeBack(t.world, storyId)).toBeGreaterThan(dice(storyId).length - before);
    });
  });
});
