// Held in place by a spell (docs/rulebook.md R106): the Strength (Athletics) check that breaks Entangle's and
// Ensnaring Strike's hold, what Ensnaring Strike does as each turn begins, and what a Speed of 0 leaves of a blow by
// hand. Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { BREAK_RULES, breakable, breakCame, breakRule, breakTries, cannotWalkUp, freeable, notTheirSide, startsWhy } from "../../src/shared/rulebook-breakfree.ts";
import { givenWords, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { didWords, givenShort } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { LARGE_WHY, castSpell, castingView } from "../../src/server/rulebook/cast.ts";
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

describe("what the book says", () => {
  it("Entangle: an action and a Strength (Athletics) check against the spell save DC frees whoever makes it", () => {
    const text = spell("spell:entangle");
    expect(text).toContain("must succeed on a Strength saving throw or have the Restrained condition until the spell ends.");
    expect(text).toContain("A Restrained creature can take an action to make a Strength (Athletics) check against your spell save DC. On a success, it frees itself from the grasping plants and is no longer Restrained by them.");
    // Whoever it is cast around also stands in its plants from then on (docs/rulebook.md R111).
    expect(SPELL_LEAVES.Entangle).toEqual({ on: "fail", leaves: [{ what: "restrained", until: "minute", breaks: true }], stands: [{ what: "within", until: "minute", out: 20 }] });
    expect(BREAK_RULES.Entangle).toEqual({});
  });

  it("Ensnaring Strike: the damage as each turn begins, who may make the check, and what a success ends", () => {
    const text = spell("spell:ensnaring-strike");
    expect(text).toContain("A Large or larger creature has Advantage on this save.");
    expect(text).toContain("On a failed save, the target has the Restrained condition until the spell ends. On a successful save, the vines shrivel away, and the spell ends.");
    expect(text).toContain("While Restrained, the target takes 1d6 Piercing damage at the start of each of its turns.");
    expect(text).toContain("The target or a creature within reach of it can take an action to make a Strength (Athletics) check against your spell save DC. On a success, the spell ends.");
    expect(text).toContain("The damage increases by 1d6 for each spell slot level above 1.");
    expect(SPELL_LEAVES["Ensnaring Strike"]).toEqual({ on: "fail", leaves: [{ what: "restrained", until: "minute", breaks: true, starts: { count: 1, sides: 6, kind: "Piercing", more: 1 } }], most: 1, endsSaved: true });
    expect(BREAK_RULES["Ensnaring Strike"]).toEqual({ others: true, ends: true });
  });

  it("Restrained: a Speed of 0 that cannot increase", () => {
    expect(words("rules-glossary/rules-definitions/restrained-condition")).toContain("Your Speed is 0 and can't increase.");
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const cy = 3;
  const to = { personId: bo, who: "Bo", speed: 30 };
  const vines = (above = 0): Given[] => givenFrom(SPELL_LEAVES["Ensnaring Strike"]!.leaves, to, ann, "Ensnaring Strike", { ability: "str", dc: 13 }, { held: true, dc: 13, above });
  const plants = (): Given[] => givenFrom(SPELL_LEAVES.Entangle!.leaves, to, ann, "Entangle", { ability: "str", dc: 13 }, { held: true, dc: 13, above: 0 });

  it("what Entangle leaves: Restrained, with the check's number", () => {
    expect(plants()).toEqual([{ what: "restrained", personId: bo, who: "Bo", by: ann, source: "Entangle", until: "minute", breaks: 13, cast: true, spell: "Entangle" }]);
    expect(givenWords(plants()[0]!)).toBe("Bo is Restrained for a minute, while Entangle is held, with an action and a Strength (Athletics) check against 13 to break free.");
    expect(givenShort(plants()[0]!)).toBe("restrained");
  });

  it("what Ensnaring Strike leaves: Restrained, the check's number, and a d6 as each turn begins, one more for each spell slot level above 1", () => {
    expect(vines()).toEqual([{ what: "restrained", personId: bo, who: "Bo", by: ann, source: "Ensnaring Strike", until: "minute", breaks: 13, starts: { count: 1, sides: 6, kind: "Piercing" }, cast: true, spell: "Ensnaring Strike" }]);
    expect(vines(2)[0]!.starts).toEqual({ count: 3, sides: 6, kind: "Piercing" });
    expect(givenWords(vines()[0]!)).toBe("Bo is Restrained for a minute, while Ensnaring Strike is held, with an action and a Strength (Athletics) check against 13 to break free, taking 1d6 Piercing damage as each of their turns begins.");
  });

  it("the forms say both before the spell is cast", () => {
    expect(spellKeeps("Entangle", "Ann", true)).toBe(
      "On a failed saving throw: The target is Restrained for a minute, while Entangle is held, with an action and a Strength (Athletics) check against the caster's spell save DC to break free. Whoever it is cast around stands in the plants while Entangle is held, where every foot of movement costs 1 extra. Getting out takes 20 feet of movement.",
    );
    expect(spellKeeps("Ensnaring Strike", "Ann", true)).toBe(
      "On a failed saving throw: The target is Restrained for a minute, while Ensnaring Strike is held, with an action and a Strength (Athletics) check against the caster's spell save DC to break free, taking 1d6 Piercing damage as each of their turns begins. On a successful one Ensnaring Strike ends.",
    );
  });

  it("who can break free of what, and whom somebody can free", () => {
    const on = [...plants(), ...vines().map((g) => ({ ...g, personId: cy, who: "Cy" }))];
    expect(breakable(on, bo).map((g) => g.source)).toEqual(["Entangle"]);
    expect(breakable(on, cy).map((g) => g.source)).toEqual(["Ensnaring Strike"]);
    expect(breakable(on, ann)).toEqual([]);
    // Only a spell whose words let another make the check.
    expect(freeable(on, [bo, cy]).map((g) => g.personId)).toEqual([cy]);
    expect(freeable(on, [bo])).toEqual([]);
    expect(breakRule("Entangle")).toEqual({});
    expect(breakRule("Something else")).toEqual({});
  });

  it("a success lifts it, and so does the spell let go", () => {
    const start: LastingLine = { fight: { type: "start", turn: ann, fighters: [ann, bo].map((personId) => ({ personId, side: personId === ann ? "with" : "against" })) } } as LastingLine;
    expect(lastingOf([start, { gives: plants() }]).map((g) => g.what)).toEqual(["restrained"]);
    expect(lastingOf([start, { gives: plants() }, { lifts: [{ personId: bo, what: "restrained", by: ann, source: "Entangle" }] }])).toEqual([]);
    expect(lastingOf([start, { gives: vines() }, { held: { personId: ann, kept: false, dice: [] } } as LastingLine])).toEqual([]);
  });

  it("its lines", () => {
    expect(breakTries("Bo", "Bo", "Entangle")).toBe("Bo strains to break free of Entangle.");
    expect(breakTries("Cy", "Bo", "Ensnaring Strike")).toBe("Cy pulls at what Ensnaring Strike holds Bo with.");
    expect(breakCame("Bo", "Entangle", true, false)).toBe("Bo is free.");
    expect(breakCame("Bo", "Ensnaring Strike", true, true)).toBe("Bo is free. Ensnaring Strike ends.");
    expect(breakCame("Bo", "Entangle", false, false)).toBe("Entangle holds.");
    expect(notTheirSide("Cy", "Bo")).toBe("Cy fights against Bo, and frees them of nothing.");
    expect(startsWhy("Ensnaring Strike", [4], 6)).toBe("Ensnaring Strike: 1d6 as their turn begins, 4.");
    expect(startsWhy("Ensnaring Strike", [4, 2, 5], 6)).toBe("Ensnaring Strike: 3d6 as their turn begins, 4 + 2 + 5 = 11.");
    expect(cannotWalkUp("Bo", "Ann", [])).toBe('Bo\'s Speed is 0, and Ann is not within their reach. Nobody is within their reach. A shot or a spell still reaches, and so does a weapon that strikes from farther off: untick "Within 5 feet of the target", which the fight\'s screen has under "Cover, range and the rest".');
    expect(cannotWalkUp("Bo", "Ann", ["Cy"])).toContain("Within reach: Cy.");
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
  const strain = (storyId: number, by: number, held = by, more: Record<string, unknown> = {}): DiceRoll => grab(t.world, storyId, { personId: by, targetId: held, does: "break", ...more }, quiet);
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
  const speed = (storyId: number, who: number): number => vitalsNow(t.world, storyId, who).speed;
  const holding = (storyId: number, who: number): string => castingView(t.world, storyId).find((c) => c.personId === who)?.holding ?? "";

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const sling = { name: "Sling", reach: "ranged" as const, span: "range 30/120 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Entangle", "Ensnaring Strike", "Fire Bolt", "Ray of Enfeeblement"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /**
   * Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit. The spell save DC is 11
   * (8 + 3 + 0), and nobody adds anything to a Strength saving throw or a Strength (Athletics) check: a 10 fails
   * either, an 11 succeeds. Every other die is a 2.
   */
  const ready = async (his: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting(), ...mine } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists] } as never);
    // Walter casts nothing unless a test hands him spells: an enemy the app plays would cast what reaches.
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], ...his } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const fight = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
  };
  /** A fight with Sam and Sarah against Walter, on Sam's turn. */
  const begun = async (his: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await ready(his, mine);
    fight(storyId);
    until(storyId, sam());
    return storyId;
  };
  /** Sam's Entangle holds Walter, and it is still Sam's turn. */
  const entangled = async (his: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await begun(his);
    expect(cast(storyId, sam(), "Entangle", [walter()]).cast!.results[0]!.save).toMatchObject({ ability: "str", success: false });
    return storyId;
  };
  /** Sam's Ensnaring Strike holds Walter, and it is still Sam's turn. */
  const ensnared = async (his: Record<string, unknown> = {}, more: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await begun(his);
    expect(hit(storyId, sam(), walter()).attack!.hit).toBe(true);
    expect(cast(storyId, sam(), "Ensnaring Strike", [walter()], more).cast!.results[0]!.save).toMatchObject({ ability: "str", success: false });
    return storyId;
  };

  describe("breaking free", () => {
    it("Entangle leaves Restrained with the caster's spell save DC to break it against, and their Speed is 0", async () => {
      const storyId = await entangled();
      expect(held(storyId, walter())).toMatchObject([
        { what: "restrained", by: sam(), source: "Entangle", breaks: 11, spell: "Entangle" },
        { what: "within", by: sam(), source: "Entangle", out: 20, spell: "Entangle" },
      ]);
      expect(speed(storyId, walter())).toBe(0);
      expect(givenWords(held(storyId, walter())[0]!)).toBe("Walter Brask is Restrained for a minute, while Entangle is held, with an action and a Strength (Athletics) check against 11 to break free.");
    });

    it("the check takes their action, and a failure leaves them held", async () => {
      const storyId = await entangled();
      until(storyId, walter());
      const made = strain(storyId, walter());
      expect(made.use).toMatchObject({ personId: walter(), action: "break-free", name: "Break free" });
      expect(made.use!.saves![0]).toMatchObject({ ability: "str", skill: "athletics", dc: 11, success: false });
      expect(made.spends).toMatchObject({ personId: walter(), costs: ["action"] });
      expect(last(storyId).text).toBe("Walter Brask strains to break free of Entangle. Check for Walter Brask, Strength (Athletics): d20 rolled 10, total 10 against 11. Failed. Entangle holds.");
      expect(held(storyId, walter()).map((g) => g.what)).toEqual(["restrained", "within"]);
      expect(left(storyId, walter()).actions).toBe(0);
      // The action is gone: a second try waits for the next turn.
      expect(() => strain(storyId, walter())).toThrow(/action/);
    });

    it("a success frees them, and Entangle goes on for whoever holds it", async () => {
      const storyId = await entangled();
      until(storyId, walter());
      bookDice.d20 = () => 11;
      const made = strain(storyId, walter());
      expect(made.use!.saves![0]).toMatchObject({ success: true });
      expect(made.lifts).toEqual([{ personId: walter(), what: "restrained", by: sam(), source: "Entangle" }]);
      expect(last(storyId).text).toContain("Succeeded. Walter Brask is free.");
      expect(last(storyId).text).not.toContain("ends");
      // Free of the plants' hold, they stand in the plants still.
      expect(held(storyId, walter()).map((g) => g.what)).toEqual(["within"]);
      expect(speed(storyId, walter())).toBe(30);
      expect(holding(storyId, sam())).toBe("Entangle");
    });

    it("only in their own turn, only who is held, and nobody for them where the spell names nobody else", async () => {
      const storyId = await entangled();
      expect(() => strain(storyId, walter())).toThrow(/turn/);
      expect(() => strain(storyId, sam())).toThrow("Nothing holds Sam Calloway that an action of theirs ends.");
      expect(() => strain(storyId, sam(), walter())).toThrow("Entangle is broken free of by whoever it holds, and by nobody for them.");
    });

    it("outside a fight there is no action to take for it", async () => {
      const storyId = await ready();
      expect(() => strain(storyId, walter())).toThrow("Walter Brask is not in a fight. Outside one, tell it in the story, and a check settles it.");
    });
  });

  describe("Ensnaring Strike", () => {
    it("leaves Restrained, the check's number and the d6", async () => {
      const storyId = await ensnared();
      expect(held(storyId, walter())).toMatchObject([{ what: "restrained", by: sam(), source: "Ensnaring Strike", breaks: 11, starts: { count: 1, sides: 6, kind: "Piercing" } }]);
    });

    it("a saving throw that succeeds ends the spell at once, and what its caster held before is gone all the same", async () => {
      const storyId = await entangled();
      expect(holding(storyId, sam())).toBe("Entangle");
      next(storyId);
      until(storyId, sam());
      // An 11 hits, and an 11 makes the saving throw against 11.
      bookDice.d20 = () => 11;
      hit(storyId, sam(), walter());
      const made = cast(storyId, sam(), "Ensnaring Strike", [walter()]);
      expect(made.cast!.results[0]!.save).toMatchObject({ ability: "str", success: true });
      expect(made.cast).toMatchObject({ concentration: true, over: true, dropped: "Entangle" });
      expect(made.gives ?? []).toEqual([]);
      expect(last(storyId).text).toContain("Sam Calloway is no longer concentrating on Entangle. It ends. Ensnaring Strike takes no hold, and ends.");
      expect(last(storyId).text).not.toContain("is concentrating on Ensnaring Strike now");
      expect(holding(storyId, sam())).toBe("");
      expect(held(storyId, walter())).toEqual([]);
      // The Bonus Action and the spell slot are spent all the same.
      expect(left(storyId, sam()).bonus).toBe(false);
    });

    it("one that fails leaves the caster concentrating on it", async () => {
      const storyId = await ensnared();
      expect(dice(storyId).findLast((l) => l.dice.cast)!.dice.cast!.over).toBeUndefined();
      expect(holding(storyId, sam())).toBe("Ensnaring Strike");
    });

    it("a Large or larger creature makes its saving throw with Advantage", async () => {
      const storyId = await begun({ size: "large" });
      hit(storyId, sam(), walter());
      const save = cast(storyId, sam(), "Ensnaring Strike", [walter()]).cast!.results[0]!.save!;
      expect(save.mode).toBe("advantage");
      expect(save.because).toContain(LARGE_WHY);
      expect(LARGE_WHY).toBe("Ensnaring Strike: Advantage for a Large or larger creature.");
    });

    it("someone of Medium size has none", async () => {
      const storyId = await ensnared();
      const save = dice(storyId).findLast((l) => l.dice.cast)!.dice.cast!.results[0]!.save!;
      expect(save.mode).toBe("normal");
      expect(save.because).not.toContain(LARGE_WHY);
    });

    it("they take 1d6 Piercing damage as each of their turns begins, in a line of the app's own", async () => {
      const storyId = await ensnared();
      const before = hp(storyId, walter());
      until(storyId, walter());
      const line = last(storyId);
      expect(line.dice.began).toBe(true);
      expect(line.dice.book).toMatchObject({ type: "damage", personId: walter(), amount: 2, kind: "Piercing", taken: 2, from: "Ensnaring Strike" });
      // The short line on the fight's screen says what did it.
      expect(didWords(line.dice.book!)).toBe("2 Piercing damage from Ensnaring Strike");
      expect(line.text).toContain("Walter Brask takes Piercing damage");
      expect(line.text).toContain("Ensnaring Strike: 1d6 as their turn begins, 2.");
      expect(hp(storyId, walter())).toBe(before - 2);
      // And again as the next one begins.
      next(storyId);
      until(storyId, walter());
      expect(hp(storyId, walter())).toBe(before - 4);
    });

    it("a higher spell slot adds a d6 for each level above 1", async () => {
      const storyId = await ensnared({}, { slot: 3 });
      const before = hp(storyId, walter());
      until(storyId, walter());
      expect(last(storyId).text).toContain("Ensnaring Strike: 3d6 as their turn begins, 2 + 2 + 2 = 6.");
      expect(hp(storyId, walter())).toBe(before - 6);
    });

    it("what a caster's own enfeeblement takes off a damage roll comes off this one too, down to nothing", async () => {
      const storyId = await ensnared({ casting: casting() });
      // Walter's ray takes hold of Sam: a d8 off every damage roll of Sam's, and the vines are Sam's.
      until(storyId, walter());
      const before = hp(storyId, walter());
      cast(storyId, walter(), "Ray of Enfeeblement", [sam()]);
      next(storyId);
      until(storyId, walter());
      const line = last(storyId);
      expect(line.dice.began).toBe(true);
      expect(line.text).toBe("Ensnaring Strike: 1d6 as their turn begins, 2. Ray of Enfeeblement: 1d8 off the damage roll, a 2. It does Walter Brask no harm.");
      expect(hp(storyId, walter())).toBe(before);
    });

    it("a die of that line thrown again with Heroic Inspiration makes it again as the same line", async () => {
      // Walter holds Entangle and has Heroic Inspiration; Sam's vines hurt him as his turn begins, and he keeps his
      // Concentration with a 10 against 10.
      const human = { character: { cls: "class:fighter", level: 1, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await begun({ ...human, casting: casting() });
      until(storyId, walter());
      cast(storyId, walter(), "Entangle", [sarah()]);
      next(storyId);
      until(storyId, sam());
      hit(storyId, sam(), walter());
      cast(storyId, sam(), "Ensnaring Strike", [walter()]);
      until(storyId, walter());
      const first = last(storyId).dice;
      expect(first.began).toBe(true);
      expect(first.held).toMatchObject({ personId: walter(), spell: "Entangle", kept: true });
      const [his] = inspireView(t.world, storyId);
      expect(his).toMatchObject({ personId: walter(), dice: [{ sides: 20, n: 10 }] });
      // Thrown again it is a 3: the same damage from the same vines, and Entangle is lost.
      bookDice.d20 = () => 3;
      throwAgain(t.world, storyId, { messageId: his!.messageId, at: his!.dice[0]!.at }, quiet);
      const again = last(storyId);
      expect(again.dice.began).toBe(true);
      expect(again.dice.book).toMatchObject({ type: "damage", personId: walter(), amount: 2, kind: "Piercing", from: "Ensnaring Strike" });
      expect(again.text).toContain("Ensnaring Strike: 1d6 as their turn begins, 2.");
      expect(again.dice.held).toMatchObject({ personId: walter(), spell: "Entangle", kept: false });
      expect(again.dice.inspired).toMatchObject({ personId: walter(), was: 10, now: 3 });
      expect(turn(storyId)).toBe(walter());
      // Take it back still goes to Sarah's ended turn, the line before it.
      expect(linesToTakeBack(t.world, storyId)).toBe(2);
    });

    it("a success ends the whole spell", async () => {
      const storyId = await ensnared();
      until(storyId, walter());
      bookDice.d20 = () => 11;
      const made = strain(storyId, walter());
      expect(made.held).toMatchObject({ personId: sam(), spell: "Ensnaring Strike", why: "stopped", kept: false });
      expect(last(storyId).text).toContain("Walter Brask is free. Ensnaring Strike ends.");
      expect(held(storyId, walter())).toEqual([]);
      expect(holding(storyId, sam())).toBe("");
      // Nothing is left to hurt them as their next turn begins.
      const before = hp(storyId, walter());
      next(storyId);
      until(storyId, walter());
      expect(hp(storyId, walter())).toBe(before);
    });

    it("someone of their own side can make the check for them, and nobody of the other side", async () => {
      // Walter's vines hold Sam; Sarah pulls at them in her turn.
      const storyId = await begun({ casting: casting() });
      until(storyId, walter());
      hit(storyId, walter(), sam());
      expect(cast(storyId, walter(), "Ensnaring Strike", [sam()]).cast!.results[0]!.save).toMatchObject({ success: false });
      expect(() => strain(storyId, walter(), sam())).toThrow("Walter Brask fights against Sam Calloway, and frees them of nothing.");
      until(storyId, sarah());
      bookDice.d20 = () => 11;
      const made = strain(storyId, sarah(), sam());
      expect(made.use).toMatchObject({ personId: sarah(), action: "break-free" });
      expect(made.use!.saves![0]).toMatchObject({ target: "Sarah", ability: "str", skill: "athletics", success: true });
      expect(made.spends).toMatchObject({ personId: sarah(), costs: ["action"] });
      expect(last(storyId).text).toContain("Sarah pulls at what Ensnaring Strike holds Sam Calloway with.");
      expect(last(storyId).text).toContain("Sam Calloway is free. Ensnaring Strike ends.");
      expect(held(storyId, sam())).toEqual([]);
      expect(holding(storyId, walter())).toBe("");
    });

    it("Take it back does not stop at what a turn's beginning did", async () => {
      // Walter's vines hold Sarah. Sam ends his turn, hers begins, and the vines hurt her: both lines go together.
      const storyId = await begun({ casting: casting() });
      until(storyId, walter());
      hit(storyId, walter(), sarah());
      cast(storyId, walter(), "Ensnaring Strike", [sarah()]);
      until(storyId, sam());
      const before = dice(storyId).length;
      next(storyId);
      expect(turn(storyId)).toBe(sarah());
      expect(dice(storyId).length).toBe(before + 2);
      expect(last(storyId).dice.began).toBe(true);
      expect(linesToTakeBack(t.world, storyId)).toBe(2);
    });
  });

  describe("a Speed of 0", () => {
    it("nobody walks up to strike: a blow by hand is for whoever is within reach already", async () => {
      const storyId = await entangled();
      until(storyId, walter());
      expect(near(storyId, walter())).toEqual([]);
      expect(() => hit(storyId, walter(), sam())).toThrow('Walter Brask\'s Speed is 0, and Sam Calloway is not within their reach. Nobody is within their reach. A shot or a spell still reaches, and so does a weapon that strikes from farther off: untick "Within 5 feet of the target", which the fight\'s screen has under "Cover, range and the rest".');
      // Nothing of the turn was spent on it.
      expect(left(storyId, walter())).toMatchObject({ actions: 1, attacked: false });
    });

    it("whoever struck them by hand stands within reach, and is struck back with Disadvantage", async () => {
      const storyId = await entangled();
      next(storyId);
      until(storyId, sarah());
      hit(storyId, sarah(), walter());
      until(storyId, walter());
      expect(near(storyId, walter())).toEqual([sarah()]);
      expect(() => hit(storyId, walter(), sam())).toThrow("Within reach: Sarah.");
      const made = hit(storyId, walter(), sarah());
      expect(made.attack!.mode).toBe("disadvantage");
    });

    it("a shot still reaches, and so does a blow said to strike from farther off", async () => {
      const storyId = await entangled({ attacks: [fists, sling] });
      until(storyId, walter());
      expect(hit(storyId, walter(), sam(), "Sling", { how: "ranged" }).attack).toMatchObject({ how: "ranged" });
      next(storyId);
      until(storyId, walter());
      expect(hit(storyId, walter(), sam(), "Fists", { close: false }).attack).toMatchObject({ how: "melee" });
    });

    it("someone who can move walks up as before", async () => {
      const storyId = await begun();
      until(storyId, walter());
      expect(hit(storyId, walter(), sam()).attack).toMatchObject({ how: "melee" });
      expect(near(storyId, walter())).toEqual([sam()]);
    });

    it("outside a fight nobody's place is kept, and nothing is refused", async () => {
      const storyId = await ready();
      cast(storyId, sam(), "Entangle", [walter()]);
      expect(hit(storyId, walter(), sam()).attack).toMatchObject({ how: "melee" });
    });
  });

  describe("an enemy the app plays", () => {
    it("held with nobody in reach and nothing that reaches, they strain to break free", async () => {
      const storyId = await entangled();
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines[0]!.dice.use).toMatchObject({ personId: walter(), action: "break-free" });
      expect(lines[0]!.text).toContain("Walter Brask strains to break free of Entangle.");
      expect(lines.some((l) => l.dice.attack)).toBe(false);
      // Their turn is over, and they are still held: a 10 fails against 11.
      expect(turn(storyId)).not.toBe(walter());
      expect(held(storyId, walter()).map((g) => g.what)).toEqual(["restrained", "within"]);
    });

    it("free again, they go back to striking", async () => {
      const storyId = await entangled();
      until(storyId, walter());
      bookDice.d20 = () => 11;
      play(storyId);
      expect(held(storyId, walter())).toEqual([]);
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      expect(dice(storyId).slice(before).some((l) => l.dice.attack?.personId === walter())).toBe(true);
    });

    it("with somebody in reach they strike that one, whoever else they were after", async () => {
      const storyId = await entangled();
      // Sam struck at him last, from afar with a spell; Sarah stands beside him.
      next(storyId);
      until(storyId, sarah());
      hit(storyId, sarah(), walter());
      next(storyId);
      until(storyId, sam());
      cast(storyId, sam(), "Fire Bolt", [walter()]);
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const blows = dice(storyId).slice(before).filter((l) => l.dice.attack);
      expect(blows.length).toBeGreaterThan(0);
      expect(blows.every((l) => l.dice.attack!.targetId === sarah() && l.dice.attack!.mode === "disadvantage")).toBe(true);
    });

    it("with nobody in reach and something to shoot with, they shoot", async () => {
      const storyId = await entangled({ attacks: [fists, sling] });
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const blows = dice(storyId).slice(before).filter((l) => l.dice.attack);
      expect(blows.length).toBeGreaterThan(0);
      expect(blows.every((l) => l.dice.attack!.name === "Sling" && l.dice.attack!.how === "ranged")).toBe(true);
      expect(dice(storyId).slice(before).some((l) => l.dice.use?.action === "break-free")).toBe(false);
    });

    it("with nobody in reach and a spell that reaches, they cast it", async () => {
      const storyId = await entangled({ casting: casting() });
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines[0]!.dice.cast).toMatchObject({ personId: walter(), spell: "Fire Bolt" });
      expect(lines.some((l) => l.dice.use?.action === "break-free")).toBe(false);
    });

    it("held by a grip and nothing else, with nobody in reach, they say so and do nothing", async () => {
      // A card given by hand has no check to break it with.
      const storyId = await begun({ vitals: vitals(200, { speed: 0 }) });
      until(storyId, walter());
      const before = dice(storyId).length;
      play(storyId);
      const lines = dice(storyId).slice(before);
      expect(lines.some((l) => l.dice.attack || l.dice.use)).toBe(false);
      expect(lines.at(-1)!.text).toContain("Walter Brask cannot move, and nobody is within their reach.");
    });
  });
});
