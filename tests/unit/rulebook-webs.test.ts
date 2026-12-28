// Web (docs/rulebook.md R107): who stands in the webs, the Dexterity saving throw as each of their turns begins there,
// the check that breaks free, and getting out through Difficult Terrain. Every rule is held against the rule book's
// own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { areaOf, beginsLabel, caught, heldIn, leavesWords, moveFirst, noAgain, notIn, standsIn, standsWords, tooFar, walkFirst } from "../../src/shared/rulebook-area.ts";
import { BREAK_RULES, breakable } from "../../src/shared/rulebook-breakfree.ts";
import { givenWords, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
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
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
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
  it("Web: the saving throw is for whoever starts a turn in the webs, and the check breaks free", () => {
    const text = spell("spell:web");
    expect(text).toContain("The webs fill a 20-foot Cube there for the duration. The webs are Difficult Terrain, and the area within them is Lightly Obscured.");
    expect(text).toContain("The first time a creature enters the webs on a turn or starts its turn there, it must succeed on a Dexterity saving throw or have the Restrained condition while in the webs or until it breaks free.");
    expect(text).toContain("A creature Restrained by the webs can take an action to make a Strength (Athletics) check against your spell save DC. If it succeeds, it is no longer Restrained.");
    expect(SPELL_LEAVES.Web).toEqual({ on: "target", area: true, leaves: [{ what: "within", until: "fight", out: 20, enters: { ability: "dex", leaves: [{ what: "restrained", until: "fight", breaks: true }] } }] });
    expect(BREAK_RULES.Web).toEqual({});
  });

  it("Difficult Terrain: every foot costs 1 extra, so the 10 feet from the middle of a 20-foot Cube to its edge cost 20", () => {
    expect(words("rules-glossary/rules-definitions/difficult-terrain")).toContain("If a space is Difficult Terrain, every foot of movement in that space costs 1 extra foot. For example, moving 5 feet through Difficult Terrain costs 10 feet of movement.");
    const cube = 20;
    expect(SPELL_LEAVES.Web!.leaves[0]!.out).toBe((cube / 2) * 2);
  });

  it("Restrained and Opportunity Attacks: what holds them in the webs, and what follows somebody out", () => {
    expect(words("rules-glossary/rules-definitions/restrained-condition")).toContain("Your Speed is 0 and can't increase.");
    expect(words("rules-glossary/rules-definitions/opportunity-attacks")).toContain("You can make an Opportunity Attack when a creature that you can see leaves your reach");
    expect(words("rules-glossary/rules-definitions/opportunity-attacks")).toContain("The attack occurs right before the creature leaves your reach.");
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const webs = (): Given[] => givenFrom(SPELL_LEAVES.Web!.leaves, to, ann, "Web", undefined, { held: true, dc: 13, above: 0 });
  const hold = (): Given => webs()[0]!.enters!.then[0]!;

  it("what Web leaves: where they stand, the saving throw it asks and its number, what a failure brings, and the way out", () => {
    expect(webs()).toEqual([
      {
        what: "within",
        personId: bo,
        who: "Bo",
        by: ann,
        source: "Web",
        until: "fight",
        enters: { ability: "dex", dc: 13, then: [{ what: "restrained", personId: bo, who: "Bo", by: ann, source: "Web", until: "fight", breaks: 13, cast: true, spell: "Web" }] },
        out: 20,
        cast: true,
        spell: "Web",
      },
    ]);
    expect(givenWords(webs()[0]!)).toBe("Bo stands in the webs while Web is held: a Dexterity saving throw against 13 as each of their turns begins there, and 20 feet of movement to get out.");
    expect(givenShort(webs()[0]!)).toBe("in the webs");
    expect(givenWords(hold())).toBe("Bo is Restrained while the fight lasts, while Web is held, with an action and a Strength (Athletics) check against 13 to break free.");
  });

  it("the form says it before the spell is cast", () => {
    expect(spellKeeps("Web", "Ann", true)).toBe(
      "In a fight nobody makes the saving throw at the casting. Whoever it is cast around stands in the webs while Web is held, and makes a Dexterity saving throw as each of their turns begins there. On a failed one they are Restrained while they are there, until an action and a Strength (Athletics) check against the caster's spell save DC breaks them free. Getting out takes 20 feet of movement.",
    );
  });

  it("who stands where, and whom the webs hold already", () => {
    const on = [...webs(), hold()];
    expect(standsIn(on, bo).map((g) => g.source)).toEqual(["Web"]);
    expect(standsIn(on, ann)).toEqual([]);
    expect(caught(on, webs()[0]!)).toBe(true);
    expect(caught(webs(), webs()[0]!)).toBe(false);
    // The check that breaks free is against what holds them, not against where they stand.
    expect(breakable(on, bo).map((g) => g.what)).toEqual(["restrained"]);
    expect(areaOf("Web")).toBe("the webs");
    expect(areaOf("Something else")).toBe("the area of Something else");
  });

  it("it lasts until they get out, and no longer than the spell is held", () => {
    const start: LastingLine = { fight: { type: "start", turn: ann, fighters: [ann, bo].map((personId) => ({ personId, side: personId === ann ? "with" : "against" })) } } as LastingLine;
    const turn = (to: number): LastingLine => ({ fight: { type: "turn", turn: to } }) as LastingLine;
    expect(lastingOf([start, { gives: webs() }, turn(bo), { gives: [hold()] }, turn(ann), turn(bo)]).map((g) => g.what)).toEqual(["within", "restrained"]);
    // Free of the hold, they stand there still.
    expect(lastingOf([start, { gives: webs() }, { gives: [hold()] }, { lifts: [{ personId: bo, what: "restrained", by: ann, source: "Web" }] }]).map((g) => g.what)).toEqual(["within"]);
    expect(lastingOf([start, { gives: webs() }, { lifts: [{ personId: bo, by: ann, source: "Web" }] }])).toEqual([]);
    expect(lastingOf([start, { gives: webs() }, { gives: [hold()] }, { held: { personId: ann, kept: false, dice: [] } } as LastingLine])).toEqual([]);
  });

  it("its lines", () => {
    expect(beginsLabel("Web")).toBe("Web, as their turn begins in the webs");
    expect(standsWords(["Bo"], "Web", "Dexterity")).toBe("Bo stands in the webs: a Dexterity saving throw as each of their turns begins there.");
    expect(standsWords(["Bo", "Cy", "Di"], "Web", "Dexterity")).toBe("Bo, Cy and Di stand in the webs: a Dexterity saving throw as each of their turns begins there.");
    expect(standsWords([], "Web", "Dexterity")).toBe("Nobody stands in the webs.");
    expect(leavesWords("Bo", "Web", 20, false)).toBe("Bo gets out of the webs: 20 feet of movement, since every foot there costs 1 extra.");
    expect(leavesWords("Bo", "Web", 20, true)).toBe("Bo gets out of the webs with the Dash action: 20 feet of movement, since every foot there costs 1 extra.");
    expect(heldIn("Bo", "Web", "Restrained")).toBe("Restrained: Bo cannot move, and stays in the webs. An action and a Strength (Athletics) check break free.");
    expect(tooFar("Bo", "Web", 20, 15, true)).toBe("Getting out of the webs takes 20 feet of movement (every foot there costs 1 extra), and Bo has 15 left this turn. The Dash action gives more.");
    expect(tooFar("Bo", "Web", 20, 5, false)).toBe("Getting out of the webs takes 20 feet of movement (every foot there costs 1 extra), and Bo has 5 left this turn.");
    expect(notIn("Bo")).toBe("Bo stands in no spell's area that the app keeps.");
    expect(moveFirst("Bo", "Web", 20)).toBe('Bo stands in the webs, where every foot of movement costs 1 extra. Get out first: "Leave the webs" on the fight\'s screen takes 20 feet of movement.');
    expect(walkFirst("Bo", "Ann", "Web", 20)).toBe(
      'Bo stands in the webs, and Ann is not within their reach. Get out first ("Leave the webs", 20 feet of movement), or use a shot, a spell or a weapon that strikes from farther off: untick "Within 5 feet of the target", which the fight\'s screen has under "Cover, range and the rest".',
    );
    expect(noAgain("Web")).toBe("The app rolls Web's saving throw itself, as the turn of whoever stands in the webs begins.");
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
  /** The saving throws a turn began with for somebody. */
  const begins = (storyId: number, who: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.began && d.dice.check?.personId === who ? [d.dice] : []));

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const sling = { name: "Sling", reach: "ranged" as const, span: "range 30/120 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Web", "Entangle"].map((name) => ({ name, per: 0, asLevel: 0 })) });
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
  /** Sam's webs around whoever is named, and it is still Sam's turn. */
  const webbed = async (who: () => number[], his: Record<string, unknown> = {}, hers: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await begun(his, hers);
    cast(storyId, sam(), "Web", who());
    return storyId;
  };
  /** The d20 comes up as these, one after the other, and then as the last of them. */
  const d20s = (...rolls: number[]): void => {
    const queue = [...rolls];
    bookDice.d20 = () => (queue.length > 1 ? queue.shift()! : queue[0]!);
  };

  describe("the casting", () => {
    it("in a fight nobody makes the saving throw at the casting: whoever is named stands in the webs", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), "Web", [walter(), sarah()]);
      expect(made.cast!.results.map((r) => r.save)).toEqual([undefined, undefined]);
      expect(made.gives).toMatchObject([
        { what: "within", personId: walter(), by: sam(), source: "Web", out: 20, spell: "Web", enters: { ability: "dex", dc: 11, then: [{ what: "restrained", personId: walter(), breaks: 11, spell: "Web" }] } },
        { what: "within", personId: sarah(), by: sam(), source: "Web", out: 20, spell: "Web", enters: { ability: "dex", dc: 11 } },
      ]);
      expect(made.cast!.own).toContain("Walter Brask and Sarah stand in the webs: a Dexterity saving throw as each of their turns begins there.");
      expect(holding(storyId, sam())).toBe("Web");
      // Nothing holds anybody yet.
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(speed(storyId, walter())).toBe(30);
      expect(givenWords(held(storyId, walter())[0]!)).toBe("Walter Brask stands in the webs while Web is held: a Dexterity saving throw against 11 as each of their turns begins there, and 20 feet of movement to get out.");
    });

    it("cast around nobody, nobody stands in them, and not their caster", async () => {
      const storyId = await begun();
      const made = cast(storyId, sam(), "Web");
      expect(made.gives ?? []).toEqual([]);
      expect(made.cast!.own).toContain("Nobody stands in the webs.");
      expect(lastingNow(t.world, storyId)).toEqual([]);
      expect(holding(storyId, sam())).toBe("Web");
    });

    it("its saving throw is not asked for by hand in a fight", async () => {
      const storyId = await webbed(() => [walter()]);
      expect(() => cast(storyId, sam(), "Web", [walter()], { again: true })).toThrow("The app rolls Web's saving throw itself, as the turn of whoever stands in the webs begins.");
    });

    it("outside a fight the saving throw is made at the casting, and nothing is kept", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam(), "Web", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ ability: "dex", dc: 11, success: false });
      expect(made.gives ?? []).toEqual([]);
      expect(lastingNow(t.world, storyId)).toEqual([]);
    });
  });

  describe("as a turn begins there", () => {
    it("they make a Dexterity saving throw against the caster's spell save DC, in a line of the app's own, and a failed one leaves them Restrained", async () => {
      const storyId = await webbed(() => [walter()]);
      until(storyId, walter());
      const line = last(storyId);
      expect(line.dice.began).toBe(true);
      expect(line.dice.check).toMatchObject({ personId: walter(), kind: "save", ability: "dex", dc: 11, dice: [10], success: false });
      expect(line.text).toBe("Saving throw for Walter Brask, Dexterity, against: Web, as their turn begins in the webs. Difficulty: 11. d20 rolled 10, total 10. Failed.");
      expect(line.dice.gives).toMatchObject([{ what: "restrained", personId: walter(), by: sam(), source: "Web", breaks: 11, spell: "Web" }]);
      // Under the line, what came of it: the saved words keep to the roll.
      expect(line.dice.check!.because).toContain("Walter Brask is Restrained in the webs, until an action and a Strength (Athletics) check breaks them free.");
      expect(whats(storyId, walter())).toEqual(["within", "restrained"]);
      expect(speed(storyId, walter())).toBe(0);
      // The turn is theirs still, with everything in it.
      expect(turn(storyId)).toBe(walter());
      expect(left(storyId, walter())).toMatchObject({ actions: 1, feet: 0 });
    });

    it("a successful one leaves nothing, and they stand there still", async () => {
      const storyId = await webbed(() => [walter()]);
      bookDice.d20 = () => 11;
      until(storyId, walter());
      expect(last(storyId).dice.check).toMatchObject({ personId: walter(), success: true });
      expect(last(storyId).dice.check!.because).toContain("Nothing holds Walter Brask, who stands in the webs still.");
      expect(last(storyId).dice.gives ?? []).toEqual([]);
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(speed(storyId, walter())).toBe(30);
    });

    it("whoever succeeded makes it again as their next turn begins there", async () => {
      const storyId = await webbed(() => [walter()]);
      bookDice.d20 = () => 11;
      until(storyId, walter());
      next(storyId);
      bookDice.d20 = () => 10;
      until(storyId, walter());
      expect(begins(storyId, walter()).map((r) => r.check!.success)).toEqual([true, false]);
      expect(whats(storyId, walter())).toEqual(["within", "restrained"]);
    });

    it("whoever the webs hold already makes none: only breaking free ends that", async () => {
      const storyId = await webbed(() => [walter()]);
      until(storyId, walter());
      next(storyId);
      until(storyId, walter());
      expect(begins(storyId, walter())).toHaveLength(1);
      expect(whats(storyId, walter())).toEqual(["within", "restrained"]);
    });

    it("everybody named makes their own, as their own turn begins", async () => {
      const storyId = await webbed(() => [walter(), sarah()]);
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(begins(storyId, sarah())).toHaveLength(1);
      expect(begins(storyId, walter())).toHaveLength(0);
      next(storyId);
      expect(begins(storyId, walter())).toHaveLength(1);
    });

    it("Magic Resistance gives Advantage on it: it is a saving throw against a spell", async () => {
      const storyId = await webbed(() => [walter()], { features: ["magic-resistance"] });
      until(storyId, walter());
      expect(last(storyId).dice.check).toMatchObject({ mode: "advantage", dice: [10, 10] });
      expect(last(storyId).dice.check!.because).toContain("Magic Resistance: Advantage against a spell.");
    });

    it("when the spell is let go of, nobody stands in the webs and nobody is held by them", async () => {
      const storyId = await webbed(() => [walter()]);
      until(storyId, walter());
      expect(whats(storyId, walter())).toEqual(["within", "restrained"]);
      next(storyId);
      until(storyId, sam());
      // Another spell that takes Concentration ends Web.
      cast(storyId, sam(), "Entangle", [sarah()]);
      expect(holding(storyId, sam())).toBe("Entangle");
      expect(held(storyId, walter())).toEqual([]);
      expect(speed(storyId, walter())).toBe(30);
    });

    it("Take it back does not stop at it", async () => {
      const storyId = await webbed(() => [sarah()]);
      const before = dice(storyId).length;
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(dice(storyId).length).toBe(before + 2);
      expect(last(storyId).dice.began).toBe(true);
      // Sam ended his turn: that line and the saving throw after it go together.
      expect(linesToTakeBack(t.world, storyId)).toBe(2);
    });

    it("its die thrown again with Heroic Inspiration makes the same line again, with what it leaves", async () => {
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await webbed(() => [walter()], human);
      until(storyId, walter());
      expect(whats(storyId, walter())).toEqual(["within", "restrained"]);
      const [his] = inspireView(t.world, storyId);
      expect(his).toMatchObject({ personId: walter(), dice: [{ sides: 20, n: 10 }] });
      // Thrown again it is an 11, and the webs do not hold him.
      bookDice.d20 = () => 11;
      throwAgain(t.world, storyId, { messageId: his!.messageId, at: his!.dice[0]!.at }, quiet);
      const again = last(storyId);
      expect(again.dice.began).toBe(true);
      expect(again.dice.check).toMatchObject({ personId: walter(), kind: "save", ability: "dex", dc: 11, success: true });
      expect(again.dice.gives ?? []).toEqual([]);
      expect(again.dice.inspired).toMatchObject({ personId: walter(), was: 10, now: 11 });
      expect(again.text).toContain("against: Web, as their turn begins in the webs");
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(begins(storyId, walter())).toHaveLength(1);
      expect(turn(storyId)).toBe(walter());
    });

    it("and the other way round: a success thrown again that fails leaves them Restrained", async () => {
      // Sarah has the Lucky feat's kin in Heroic Inspiration here: a Human, on the player's side.
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await begun({}, human);
      cast(storyId, sam(), "Web", [sarah()]);
      bookDice.d20 = () => 11;
      next(storyId);
      expect(whats(storyId, sarah())).toEqual(["within"]);
      const [hers] = inspireView(t.world, storyId);
      expect(hers).toMatchObject({ personId: sarah() });
      bookDice.d20 = () => 10;
      throwAgain(t.world, storyId, { messageId: hers!.messageId, at: hers!.dice[0]!.at }, quiet);
      expect(last(storyId).dice.began).toBe(true);
      expect(last(storyId).dice.gives).toMatchObject([{ what: "restrained", personId: sarah(), breaks: 11 }]);
      expect(whats(storyId, sarah())).toEqual(["within", "restrained"]);
    });
  });

  describe("breaking free", () => {
    it("takes their action and a Strength (Athletics) check against the caster's spell save DC; free of the hold, they stand in the webs still", async () => {
      const storyId = await webbed(() => [walter()]);
      until(storyId, walter());
      bookDice.d20 = () => 11;
      const made = strain(storyId, walter());
      expect(made.use!.saves![0]).toMatchObject({ ability: "str", skill: "athletics", dc: 11, success: true });
      expect(made.lifts).toEqual([{ personId: walter(), what: "restrained", by: sam(), source: "Web" }]);
      expect(last(storyId).text).toContain("Walter Brask strains to break free of Web.");
      expect(last(storyId).text).toContain("Walter Brask is free.");
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(speed(storyId, walter())).toBe(30);
      expect(left(storyId, walter()).actions).toBe(0);
      // Web goes on for its caster.
      expect(holding(storyId, sam())).toBe("Web");
    });

    it("whoever stays there after it makes the saving throw again as their next turn begins", async () => {
      const storyId = await webbed(() => [walter()]);
      until(storyId, walter());
      bookDice.d20 = () => 11;
      strain(storyId, walter());
      next(storyId);
      bookDice.d20 = () => 10;
      until(storyId, walter());
      expect(begins(storyId, walter())).toHaveLength(2);
      expect(whats(storyId, walter())).toEqual(["within", "restrained"]);
    });

    it("a failure leaves them held", async () => {
      const storyId = await webbed(() => [walter()]);
      until(storyId, walter());
      const made = strain(storyId, walter());
      expect(made.use!.saves![0]).toMatchObject({ success: false });
      expect(last(storyId).text).toContain("Web holds.");
      expect(whats(storyId, walter())).toEqual(["within", "restrained"]);
    });
  });

  describe("getting out", () => {
    /** Sarah stands in Sam's webs, made her saving throw, and it is her turn. */
    const free = async (hers: Record<string, unknown> = {}, his: Record<string, unknown> = {}): Promise<number> => {
      const storyId = await webbed(() => [sarah()], his, hers);
      bookDice.d20 = () => 11;
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(whats(storyId, sarah())).toEqual(["within"]);
      return storyId;
    };

    it("costs 20 feet of movement, and they stand in the webs no longer", async () => {
      const storyId = await free();
      const made = leave(storyId, sarah());
      expect(last(storyId).text).toBe("Sarah gets out of the webs: 20 feet of movement, since every foot there costs 1 extra.");
      expect(made.tell).toMatchObject({ moved: { personId: sarah(), left: [], near: [] }, out: { personId: sarah(), by: sam(), source: "Web" } });
      expect(made.spends).toEqual({ personId: sarah(), costs: [], feet: 20 });
      expect(made.lifts).toEqual([{ personId: sarah(), by: sam(), source: "Web" }]);
      expect(held(storyId, sarah())).toEqual([]);
      // Ten feet are left of her 30, and her action.
      expect(left(storyId, sarah())).toMatchObject({ feet: 20, actions: 1 });
      // Out of them, no saving throw as her next turn begins.
      next(storyId);
      until(storyId, sarah());
      expect(begins(storyId, sarah())).toHaveLength(1);
    });

    it("it is one thing the player did, and Take it back takes it off", async () => {
      const storyId = await free();
      leave(storyId, sarah());
      expect(linesToTakeBack(t.world, storyId)).toBe(1);
    });

    it("whoever the webs hold goes nowhere", async () => {
      const storyId = await webbed(() => [sarah()]);
      next(storyId);
      expect(whats(storyId, sarah())).toEqual(["within", "restrained"]);
      expect(() => leave(storyId, sarah())).toThrow("Restrained: Sarah cannot move, and stays in the webs. An action and a Strength (Athletics) check break free.");
      // Free of the hold, she walks out with the same turn's feet.
      bookDice.d20 = () => 11;
      strain(storyId, sarah());
      leave(storyId, sarah());
      expect(held(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah())).toMatchObject({ feet: 20, actions: 0 });
    });

    it("with too few feet left it waits, or takes the Dash action", async () => {
      const storyId = await free({ vitals: vitals(60, { speed: 15 }) });
      expect(() => leave(storyId, sarah())).toThrow("Sarah: Getting out of the webs takes 20 feet of movement (every foot there costs 1 extra), and Sarah has 15 left this turn. The Dash action gives more.");
      expect(left(storyId, sarah())).toMatchObject({ feet: 0, actions: 1 });
      const made = leave(storyId, sarah(), { dash: true });
      expect(made.spends).toEqual({ personId: sarah(), costs: ["action"], feet: 20, dash: true });
      expect(last(storyId).text).toBe("Sarah gets out of the webs with the Dash action: 20 feet of movement, since every foot there costs 1 extra.");
      expect(held(storyId, sarah())).toEqual([]);
      expect(left(storyId, sarah())).toMatchObject({ actions: 0 });
    });

    it("where the Dash action is not enough either, it says only how far they get", async () => {
      const storyId = await free({ vitals: vitals(60, { speed: 5 }) });
      expect(() => leave(storyId, sarah(), { dash: true })).toThrow("Sarah: Getting out of the webs takes 20 feet of movement (every foot there costs 1 extra), and Sarah has 5 left this turn.");
      expect(() => leave(storyId, sarah(), { dash: true })).not.toThrow("The Dash action gives more.");
      expect(whats(storyId, sarah())).toEqual(["within"]);
    });

    it("with feet enough, the Dash action is not taken though it was allowed", async () => {
      const storyId = await free();
      expect(leave(storyId, sarah(), { dash: true }).spends).toEqual({ personId: sarah(), costs: [], feet: 20 });
    });

    it("only in their own turn, only who stands there, and never for the other side", async () => {
      const storyId = await webbed(() => [sarah(), walter()]);
      expect(() => leave(storyId, sarah())).toThrow("Sarah: It is not their turn yet.");
      expect(() => leave(storyId, sam())).toThrow("Sam Calloway stands in no spell's area that the app keeps.");
      expect(() => leave(storyId, walter())).toThrow("Walter Brask is not on the player's side: the app plays their turn.");
    });

    /** Sarah walked up to Walter and struck him before Sam's webs went up around her; she made her saving throw, and it is her turn. */
    const beside = async (hers: Record<string, unknown> = {}): Promise<number> => {
      const storyId = await begun({}, hers);
      next(storyId);
      hit(storyId, sarah(), walter());
      until(storyId, sam());
      cast(storyId, sam(), "Web", [sarah()]);
      bookDice.d20 = () => 11;
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(whats(storyId, sarah())).toEqual(["within"]);
      return storyId;
    };

    it("whoever they walk away from strikes as they go, and then they are out", async () => {
      const storyId = await beside();
      expect(near(storyId, sarah())).toEqual([walter()]);
      const before = dice(storyId).length;
      const hpBefore = hp(storyId, sarah());
      leave(storyId, sarah());
      const lines = dice(storyId).slice(before);
      expect(lines.map((l) => l.text.split(".")[0])).toEqual(["Sarah makes for the edge of the webs", "An Opportunity Attack, as Sarah leaves their reach", "Sarah gets out of the webs: 20 feet of movement, since every foot there costs 1 extra"]);
      // The feet are spent as she sets out, and the blow comes before she is out of reach.
      expect(lines[0]!.dice.spends).toEqual({ personId: sarah(), costs: [], feet: 20 });
      expect(lines[1]!.dice.attack).toMatchObject({ personId: walter(), targetId: sarah(), hit: true });
      expect(lines[1]!.text).toContain("An Opportunity Attack, as Sarah leaves their reach.");
      expect(lines[2]!.dice.tell).toMatchObject({ moved: { personId: sarah(), left: [walter()], near: [] } });
      expect(hp(storyId, sarah())).toBe(hpBefore - 4);
      expect(left(storyId, walter()).reaction).toBe(false);
      expect(near(storyId, sarah())).toEqual([]);
      expect(held(storyId, sarah())).toEqual([]);
      // All three are the one thing she did.
      expect(linesToTakeBack(t.world, storyId)).toBe(3);
    });

    it("brought down by that blow, they do not get out", async () => {
      const storyId = await beside({ vitals: vitals(3) });
      leave(storyId, sarah());
      expect(last(storyId).text).toBe("Sarah is brought down before they get out.");
      expect(last(storyId).dice.lifts ?? []).toEqual([]);
      expect(standingIn(t.world, storyId, sarah()).standing.state).not.toBe("up");
    });
  });

  describe("from inside the webs", () => {
    it("nobody walks up to strike for nothing: a blow by hand is for whoever is within reach already", async () => {
      const storyId = await webbed(() => [sarah()]);
      bookDice.d20 = () => 11;
      next(storyId);
      expect(() => hit(storyId, sarah(), walter())).toThrow(
        'Sarah stands in the webs, and Walter Brask is not within their reach. Get out first ("Leave the webs", 20 feet of movement), or use a shot, a spell or a weapon that strikes from farther off: untick "Within 5 feet of the target", which the fight\'s screen has under "Cover, range and the rest".',
      );
      // Nothing of the turn was spent on it.
      expect(left(storyId, sarah())).toMatchObject({ actions: 1, attacked: false });
      // Out of them, she walks up as before.
      leave(storyId, sarah());
      expect(hit(storyId, sarah(), walter()).attack!.hit).toBe(true);
    });

    it("a shot still reaches, and so does a blow said to strike from farther off", async () => {
      const storyId = await webbed(() => [sarah()], {}, { attacks: [fists, sling] });
      bookDice.d20 = () => 11;
      next(storyId);
      expect(hit(storyId, sarah(), walter(), "Sling", { how: "ranged" }).attack!.hit).toBe(true);
      next(storyId);
      until(storyId, sarah());
      expect(hit(storyId, sarah(), walter(), "Fists", { close: false }).attack!.hit).toBe(true);
    });

    it("whoever stands within their reach is struck from where they stand", async () => {
      const storyId = await webbed(() => [walter()]);
      // Sarah walks up to Walter and strikes him: the two stand within reach of each other.
      next(storyId);
      hit(storyId, sarah(), walter());
      bookDice.d20 = () => 11;
      next(storyId);
      expect(whats(storyId, walter())).toEqual(["within"]);
      expect(() => hit(storyId, walter(), sam())).toThrow("Walter Brask stands in the webs, and Sam Calloway is not within their reach.");
      expect(hit(storyId, walter(), sarah()).attack!.hit).toBe(true);
    });

    it("a move told to the narrator waits until they are out", async () => {
      // Walter's webs around Sam, the player's own character.
      const storyId = await begun({ casting: casting() });
      until(storyId, walter());
      cast(storyId, walter(), "Web", [sam()]);
      bookDice.d20 = () => 11;
      next(storyId);
      expect(turn(storyId)).toBe(sam());
      expect(whats(storyId, sam())).toEqual(["within"]);
      await expect(tellInFight(t.app, t.world, storyId, { text: "I get behind the cart" }, quiet)).rejects.toThrow('Sam Calloway stands in the webs, where every foot of movement costs 1 extra. Get out first: "Leave the webs" on the fight\'s screen takes 20 feet of movement.');
      expect(left(storyId, sam()).feet).toBe(0);
      // Out of them, a move is counted by the feet the turn has left, as any other.
      leave(storyId, sam());
      await expect(tellInFight(t.app, t.world, storyId, { text: "I get behind the cart" }, quiet)).rejects.toThrow("Sam Calloway can move 10 more feet this turn, and that is 15.");
      next(storyId);
      until(storyId, sam());
      expect(begins(storyId, sam())).toHaveLength(1);
      await tellInFight(t.app, t.world, storyId, { text: "I get behind the cart" }, quiet);
      expect(left(storyId, sam()).feet).toBe(15);
    });
  });

  describe("a companion", () => {
    const hound = (): number => personId(t.world, "Sam Calloway's Mastiff");
    /**
     * Sam is a Ranger of a made-up subclass with a Mastiff, which acts in his turn. Sam acts first, then Sarah, then
     * Walter, whose webs go up around the Mastiff. Sam's next turn begins with the d20 as given.
     */
    const kennel = async (d20: number): Promise<number> => {
      importSubclasses(t.world, [{ name: kennelKeeper.name, text: subclassFile(kennelKeeper) }]);
      const character = { cls: "class:ranger", level: 5, species: null, background: null, choices: null, path: { id: kennelKeeper.id, picks: {} } };
      setSheet(t.world, sam(), { scores: { ...plain, wis: 16 }, proficiency: 3, vitals: vitals(60, { initiative: 9 }), attacks: [fists], character } as never);
      setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60, { initiative: 5 }), attacks: [fists] } as never);
      setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200, { initiative: 1 }), attacks: [fists], casting: casting() } as never);
      const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
      useFeature(t.world, storyId, { personId: sam(), action: "own-call", choice: "mastiff" }, quiet);
      fight(storyId);
      until(storyId, walter());
      cast(storyId, walter(), "Web", [hound()]);
      bookDice.d20 = () => d20;
      next(storyId);
      expect(turn(storyId)).toBe(sam());
      return storyId;
    };

    it("makes the saving throw as the turn it acts in begins, and walks out with its own feet", async () => {
      const storyId = await kennel(19);
      expect(begins(storyId, hound())).toHaveLength(1);
      expect(begins(storyId, hound())[0]!.check).toMatchObject({ kind: "save", ability: "dex", dc: 11, success: true });
      expect(begins(storyId, sam())).toHaveLength(0);
      expect(whats(storyId, hound())).toEqual(["within"]);
      const made = leave(storyId, hound());
      expect(last(storyId).text).toBe("Sam Calloway's Mastiff gets out of the webs: 20 feet of movement, since every foot there costs 1 extra.");
      expect(made.spends).toEqual({ personId: hound(), costs: [], feet: 20 });
      expect(held(storyId, hound())).toEqual([]);
      // Its holder's feet are his own still.
      expect(left(storyId, sam())).toMatchObject({ feet: 0, actions: 1 });
    });

    it("held by the webs, it goes nowhere", async () => {
      const storyId = await kennel(2);
      expect(begins(storyId, hound())[0]!.check).toMatchObject({ success: false });
      expect(whats(storyId, hound())).toEqual(["within", "restrained"]);
      expect(() => leave(storyId, hound())).toThrow("Restrained: Sam Calloway's Mastiff cannot move, and stays in the webs. An action and a Strength (Athletics) check break free.");
    });
  });

  describe("an enemy the app plays", () => {
    const outLines = (storyId: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.tell?.out ? [d.dice] : []));
    const blows = (storyId: number, by: number): DiceRoll[] => dice(storyId).flatMap((d) => (d.dice.attack?.personId === by ? [d.dice] : []));

    it("free to move, with nobody within their reach, they get out first and then walk up to strike", async () => {
      const storyId = await webbed(() => [walter()]);
      bookDice.d20 = () => 11;
      until(storyId, walter());
      play(storyId);
      expect(outLines(storyId)).toHaveLength(1);
      expect(outLines(storyId)[0]).toMatchObject({ tell: { says: "Walter Brask gets out of the webs: 20 feet of movement, since every foot there costs 1 extra.", out: { personId: walter(), by: sam(), source: "Web" } }, spends: { personId: walter(), costs: [], feet: 20 } });
      expect(blows(storyId, walter()).length).toBeGreaterThan(0);
      expect(held(storyId, walter())).toEqual([]);
      expect(turn(storyId)).toBe(sam());
    });

    it("that way out is the app's doing: Take it back goes to what the player did before it", async () => {
      const storyId = await webbed(() => [walter()]);
      bookDice.d20 = () => 11;
      until(storyId, walter());
      play(storyId);
      const all = dice(storyId);
      // Sarah's turn was ended by the player: that line, and everything the app did after it.
      const ended = all.findLastIndex((d) => d.dice.fight?.type === "turn" && d.dice.fight.turn === walter());
      expect(linesToTakeBack(t.world, storyId)).toBe(all.length - ended);
    });

    it("held by the webs with nobody in reach, they strain at them, and free again they get out with their feet", async () => {
      const storyId = await webbed(() => [walter()]);
      until(storyId, walter());
      expect(whats(storyId, walter())).toEqual(["within", "restrained"]);
      // The check that breaks free is an 11.
      bookDice.d20 = () => 11;
      play(storyId);
      const done = dice(storyId).map((d) => d.dice);
      expect(done.some((d) => d.use?.action === "break-free" && d.use.saves?.[0]?.success === true)).toBe(true);
      expect(outLines(storyId)).toHaveLength(1);
      expect(blows(storyId, walter())).toHaveLength(0);
      expect(held(storyId, walter())).toEqual([]);
      expect(turn(storyId)).toBe(sam());
    });

    it("held and failing the check, they stay held", async () => {
      const storyId = await webbed(() => [walter()]);
      until(storyId, walter());
      play(storyId);
      expect(outLines(storyId)).toHaveLength(0);
      expect(whats(storyId, walter())).toEqual(["within", "restrained"]);
      expect(turn(storyId)).toBe(sam());
    });

    it("with somebody within their reach they strike from where they stand, and stay in the webs", async () => {
      const storyId = await webbed(() => [walter()]);
      next(storyId);
      hit(storyId, sarah(), walter());
      bookDice.d20 = () => 11;
      next(storyId);
      play(storyId);
      expect(outLines(storyId)).toHaveLength(0);
      expect(blows(storyId, walter()).every((b) => b.attack!.targetId === sarah())).toBe(true);
      expect(blows(storyId, walter()).length).toBeGreaterThan(0);
      expect(whats(storyId, walter())).toEqual(["within"]);
    });

    it("too slow to walk out and with nothing that reaches, they run out with the Dash action", async () => {
      const storyId = await webbed(() => [walter()], { vitals: vitals(200, { speed: 15 }) });
      bookDice.d20 = () => 11;
      until(storyId, walter());
      play(storyId);
      expect(outLines(storyId)).toHaveLength(1);
      expect(outLines(storyId)[0]).toMatchObject({ tell: { says: "Walter Brask gets out of the webs with the Dash action: 20 feet of movement, since every foot there costs 1 extra." }, spends: { personId: walter(), costs: ["action"], feet: 20, dash: true } });
      expect(blows(storyId, walter())).toHaveLength(0);
      expect(held(storyId, walter())).toEqual([]);
      expect(turn(storyId)).toBe(sam());
    });

    it("with something to shoot with and no way out this turn, they shoot from inside", async () => {
      const storyId = await webbed(() => [walter()], { vitals: vitals(200, { speed: 5 }), attacks: [fists, sling] });
      bookDice.d20 = () => 11;
      until(storyId, walter());
      play(storyId);
      expect(outLines(storyId)).toHaveLength(0);
      expect(blows(storyId, walter()).every((b) => b.attack!.name === "Sling")).toBe(true);
      expect(blows(storyId, walter()).length).toBeGreaterThan(0);
      expect(whats(storyId, walter())).toEqual(["within"]);
    });
  });
});
