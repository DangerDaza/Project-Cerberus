// Enhance Ability (docs/rulebook.md R146): the one touched has Advantage on ability checks with the ability chosen
// with the casting, for an hour at most, while the spell is held. Checks only: no saving throw and no attack roll.
// Initiative is a Dexterity check, so it is one of them. Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { GIVEN_IDS, givenWords, lastingEnhanced, lastingOf, lastingSaves, type Given } from "../../src/shared/rulebook-lasting.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { ENHANCES, ENHANCE_KEEPS, SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { rollCheckNow } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { lastingNow } from "../../src/server/rulebook/stance.ts";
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
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const section = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const props = (id: string): { label: string; value: string }[] => (book.entry(id)!.at.section.blocks as RuleBlock[]).flatMap((b) => ("items" in b ? (b.items as unknown as { label: string; value: string }[]) : []));
const prop = (id: string, label: string): string | undefined => props(id).find((p) => p.label === label)?.value;

const EA = "Enhance Ability";
const WHY = (ability: string): string => `Enhance Ability: Advantage on ${ability} checks.`;

describe("what the book says", () => {
  it("Enhance Ability: a touch, one of five abilities, and Advantage on ability checks with it while it is held", () => {
    const text = spell("spell:enhance-ability");
    expect(text).toContain("You touch a creature and choose Strength, Dexterity, Intelligence, Wisdom, or Charisma.");
    expect(text).toContain("For the duration, the target has Advantage on ability checks using the chosen ability.");
    expect(text).toContain("You can target one additional creature for each spell slot level above 2.");
    expect(text).toContain("You can choose a different ability for each target.");
    expect(prop("spell:enhance-ability", "Casting Time")).toBe("Action");
    expect(prop("spell:enhance-ability", "Range")).toBe("Touch");
    expect(prop("spell:enhance-ability", "Duration")).toBe("Concentration, up to 1 hour");
    expect((book.entry("spell:enhance-ability")!.entry as unknown as { level: number; concentration: boolean }).level).toBe(2);
    expect((book.entry("spell:enhance-ability")!.entry as unknown as { level: number; concentration: boolean }).concentration).toBe(true);
  });

  it("Initiative is a Dexterity check, and Advantage with Disadvantage is neither", () => {
    expect(section("playing-the-game/combat/the-order-of-combat/initiative")).toContain("When combat starts, every participant rolls Initiative; they make a Dexterity check that determines their place in the Initiative order.");
    expect(section("playing-the-game/d20-tests/advantage-disadvantage/they-dont-stack")).toContain("If circumstances cause a roll to have both Advantage and Disadvantage, the roll has neither of them, and you roll one d20.");
  });
});

describe("what the casting leaves", () => {
  const to = { personId: 2, who: "Sarah", speed: 30 };
  const made = (ability: string, by = 1): Given[] => givenFrom(SPELL_LEAVES[EA]!.choice!.leaves(ability), to, by, EA, undefined, { held: true });

  it("is for one creature, one more for each spell slot level above 2, with one of the book's five abilities", () => {
    const rule = SPELL_LEAVES[EA]!;
    expect(rule).toMatchObject({ on: "target", most: 1, more: true });
    expect(rule.choice!.what).toBe("ability");
    // Constitution is none of them.
    expect(rule.choice!.options).toEqual(["Strength", "Dexterity", "Intelligence", "Wisdom", "Charisma"]);
    expect(ENHANCES).toEqual(rule.choice!.options);
    expect(ENHANCES.map((a) => rule.choice!.leaves(a))).toEqual(["str", "dex", "int", "wis", "cha"].map((ability) => [{ what: "enhanced", until: "fight", minutes: 60, ability }]));
  });

  it("is a thing that lasts an hour of the story, held with the spell, and says so in words", () => {
    expect(GIVEN_IDS).toContain("enhanced");
    const [g] = made("Wisdom");
    expect(g).toEqual({ what: "enhanced", personId: 2, who: "Sarah", by: 1, source: EA, until: "fight", minutes: 60, ability: "wis", cast: true, spell: EA });
    expect(givenWords(g!)).toContain("Sarah has Advantage on Wisdom checks");
    expect(givenShort(g!)).toBe("better Wisdom checks");
    expect(spellKeeps(EA, "Ann", true)).toBe(ENHANCE_KEEPS);
    expect(ENHANCE_KEEPS).toContain("Saving throws and attack rolls are no ability checks");
  });

  it("gives Advantage on checks with that ability, to that one, and on nothing else", () => {
    const on = made("Wisdom");
    expect(lastingEnhanced(on, 2, "wis")).toEqual([WHY("Wisdom")]);
    expect(lastingEnhanced(on, 2, "str")).toEqual([]);
    expect(lastingEnhanced(on, 2, "con")).toEqual([]);
    expect(lastingEnhanced(on, 1, "wis")).toEqual([]);
    // No saving throw of theirs is the better for it.
    expect(lastingSaves(on, 2, undefined, "wis")).toEqual({ better: [], worse: [] });
  });

  it("from two casters it is said once: Advantage does not add up", () => {
    const on = [...made("Dexterity", 1), ...made("Dexterity", 3)];
    expect(lastingEnhanced(on, 2, "dex")).toEqual([WHY("Dexterity")]);
  });

  it("is read back from the line that cast it", () => {
    const on = lastingOf([{ gives: made("Charisma") }]);
    expect(on.map((g) => [g.what, g.personId, g.ability, g.minutes])).toEqual([["enhanced", 2, "cha", 60]]);
    // A rest of an hour is its end: "Concentration, up to 1 hour".
    expect(lastingOf([{ gives: made("Charisma") }, { rest: { kind: "short" } }])).toEqual([]);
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
  const check = (storyId: number, who: number, ability: string, more: Record<string, unknown> = {}): DiceRoll => rollCheckNow(t.world, storyId, { personId: who, kind: "check", ability, dc: 10, ...more }, quiet);
  const save = (storyId: number, who: number, ability: string): DiceRoll => rollCheckNow(t.world, storyId, { personId: who, kind: "save", ability, dc: 10 }, quiet);
  const hit = (storyId: number, by: number, at: number): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, quiet);
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && turn(storyId) !== who; n++) next(storyId);
    expect(turn(storyId)).toBe(who);
  };
  const held = (storyId: number, who: number): Given[] => lastingNow(t.world, storyId).filter((g) => g.personId === who);
  const whats = (storyId: number, who: number): string[] => held(storyId, who).map((g) => g.what);
  const view = (storyId: number, who: number) => castingView(t.world, storyId).find((c) => c.personId === who)!;
  const holding = (storyId: number, who: number): string => view(storyId, who).holding;
  const slots = (storyId: number, who: number, level: number): number => view(storyId, who).slots.find((s) => s.level === level)!.left;
  /** The narrator put somebody behind something: the line a telling writes. */
  const behind = (storyId: number, who: number, name: string): void => {
    const tell = { who: name, you: "", says: "", places: [{ personId: who, who: name, place: "behind the cart", cover: "three-quarters" }] };
    t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "x", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell } });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = () => ({ ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: [EA, "Hex", "Hold Person"].map((name) => ({ name, per: 0, asLevel: 0 })) });
  /** Everyone's scores are 10 and nobody is proficient in anything: a check is the d20 alone. Everyone casts. */
  const ready = async (): Promise<number> => {
    for (const who of [sam(), sarah(), walter(), callum()]) setSheet(t.world, who, { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting() } as never);
    return startStory(t, ["Sarah", "Walter Brask", "Callum Reyes"]);
  };
  const side = (who: number, s: "with" | "against") => ({ personId: who, side: s, surprised: false });
  const start = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [side(sam(), "with"), side(sarah(), "with"), side(walter(), "against"), side(callum(), "against")] }, quiet);
  };
  /** A fight with Sam and Sarah against Walter and Callum, on Sam's turn. */
  const begun = async (): Promise<number> => {
    const storyId = await ready();
    start(storyId);
    until(storyId, sam());
    return storyId;
  };

  describe("as it is cast", () => {
    it("asks its ability, and is refused for one that is none of the five", async () => {
      const storyId = await ready();
      const ASK = "Say which ability Enhance Ability gives: Strength, Dexterity, Intelligence, Wisdom, Charisma.";
      expect(() => cast(storyId, sam(), EA, [sarah()])).toThrow(ASK);
      expect(() => cast(storyId, sam(), EA, [sarah()], { choice: "Constitution" })).toThrow(ASK);
      expect(() => cast(storyId, sam(), EA, [sarah()], { choice: "Luck" })).toThrow(ASK);
      expect(slots(storyId, sam(), 2)).toBe(4);
      expect(whats(storyId, sarah())).toEqual([]);
    });

    it("takes a level 2 spell slot and its caster's Concentration, and is on the one touched for an hour", async () => {
      const storyId = await ready();
      const made = cast(storyId, sam(), EA, [sarah()], { choice: "wisdom" });
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Enhance Ability at Sarah, for Wisdom. Sam Calloway is concentrating on Enhance Ability now.");
      expect(made.gives).toMatchObject([{ what: "enhanced", personId: sarah(), by: sam(), source: EA, ability: "wis", minutes: 60, spell: EA, cast: true }]);
      expect(holding(storyId, sam())).toBe(EA);
      expect(slots(storyId, sam(), 2)).toBe(3);
      expect(whats(storyId, sarah())).toEqual(["enhanced"]);
      expect(whats(storyId, sam())).toEqual([]);
    });

    it("cast on nobody, it is its caster's own", async () => {
      const storyId = await ready();
      const own = cast(storyId, sam(), EA, [], { choice: "Strength" });
      expect(last(storyId).text).toBe("Spell. Sam Calloway casts Enhance Ability, for Strength. Sam Calloway is concentrating on Enhance Ability now.");
      expect(own.gives).toMatchObject([{ what: "enhanced", personId: sam(), ability: "str" }]);
      expect(check(storyId, sam(), "str").check!.mode).toBe("advantage");
    });

    it("is for one creature with a level 2 spell slot, and for one more with each level above", async () => {
      const storyId = await ready();
      expect(() => cast(storyId, sam(), EA, [sarah(), walter()], { choice: "Wisdom" })).toThrow("Enhance Ability is for one creature");
      expect(slots(storyId, sam(), 2)).toBe(4);
      const made = cast(storyId, sam(), EA, [sarah(), walter()], { choice: "Wisdom", slot: 3 });
      expect(made.gives!.map((g) => [g.what, g.personId, g.ability])).toEqual([
        ["enhanced", sarah(), "wis"],
        ["enhanced", walter(), "wis"],
      ]);
      expect(slots(storyId, sam(), 3)).toBe(3);
      expect(() => cast(storyId, sam(), EA, [sarah(), walter(), callum()], { choice: "Wisdom", slot: 3 })).toThrow("Enhance Ability");
      expect(slots(storyId, sam(), 3)).toBe(3);
      cast(storyId, sam(), EA, [sarah(), walter(), callum()], { choice: "Charisma", slot: 4 });
      expect([sarah(), walter(), callum()].map((who) => held(storyId, who).map((g) => g.ability))).toEqual([["cha"], ["cha"], ["cha"]]);
    });
  });

  describe("on a check", () => {
    it("a check with the chosen ability is rolled with Advantage, and says why", async () => {
      const storyId = await ready();
      cast(storyId, sam(), EA, [sarah()], { choice: "Wisdom" });
      // Two d20s, a 4 and then a 17: the higher one counts.
      const throws = [4, 17];
      bookDice.d20 = () => throws.shift() ?? 10;
      const made = check(storyId, sarah(), "wis", { skill: "perception" });
      expect(made.check!.mode).toBe("advantage");
      expect(made.check!.because).toContain(WHY("Wisdom"));
      expect(made.check!.dice).toEqual([4, 17]);
      expect(made.rolled).toBe(17);
      expect(made.check!.success).toBe(true);
      expect(last(storyId).text).toBe("Check for Sarah, Wisdom (Perception). Difficulty: easy (10). d20 rolled 17 (the higher of 4 and 17), total 17. Succeeded.");
    });

    it("a check with another ability, and a check of somebody else's, are rolled as ever", async () => {
      const storyId = await ready();
      cast(storyId, sam(), EA, [sarah()], { choice: "Wisdom" });
      for (const ability of ["str", "dex", "con", "int", "cha"]) {
        const made = check(storyId, sarah(), ability);
        expect([ability, made.check!.mode]).toEqual([ability, "normal"]);
        expect(made.check!.because).not.toContain(WHY("Wisdom"));
      }
      expect(check(storyId, sam(), "wis").check!.mode).toBe("normal");
      expect(check(storyId, walter(), "wis").check!.mode).toBe("normal");
    });

    it("a saving throw and an attack roll are no ability checks: neither is the better for it", async () => {
      const storyId = await ready();
      cast(storyId, sam(), EA, [sarah()], { choice: "Wisdom" });
      const made = save(storyId, sarah(), "wis");
      expect(made.check!.mode).toBe("normal");
      expect(made.check!.because).not.toContain(WHY("Wisdom"));
      cast(storyId, sam(), EA, [sarah()], { choice: "Strength" });
      const blow = hit(storyId, sarah(), walter());
      expect(blow.attack!.mode).toBe("normal");
      expect(blow.attack!.because.join(" ")).not.toContain(EA);
    });

    it("with Disadvantage on the same check it is neither: one d20", async () => {
      const storyId = await ready();
      cast(storyId, sam(), EA, [sarah()], { choice: "Strength" });
      cast(storyId, walter(), "Hex", [sarah()], { choice: "Strength" });
      const throws = [4, 17];
      bookDice.d20 = () => throws.shift() ?? 10;
      const made = check(storyId, sarah(), "str");
      expect(made.check!.mode).toBe("normal");
      expect(made.check!.dice).toEqual([4]);
      expect(made.check!.because).toEqual(expect.arrayContaining([WHY("Strength"), "Hex: Disadvantage on Strength checks."]));
    });

    it("a Dexterity (Stealth) check to hide is one of them", async () => {
      const storyId = await begun();
      cast(storyId, sam(), EA, [sarah()], { choice: "Dexterity" });
      until(storyId, sarah());
      behind(storyId, sarah(), "Sarah");
      const throws = [4, 17];
      bookDice.d20 = () => throws.shift() ?? 10;
      const made = grab(t.world, storyId, { personId: sarah(), targetId: sarah(), does: "hide" }, quiet);
      // A 4 alone would not hide anybody: 15 is to be met.
      expect(made.use!.saves).toMatchObject([{ ability: "dex", skill: "stealth", dc: 15, dice: [4, 17], mode: "advantage", success: true }]);
      expect(made.use!.saves![0]!.because).toContain(WHY("Dexterity"));
    });
  });

  describe("on getting out of a grip", () => {
    it("the check takes the way the spell makes the better one, with Advantage", async () => {
      const storyId = await begun();
      cast(storyId, sam(), EA, [sarah()], { choice: "Dexterity" });
      until(storyId, walter());
      // Walter Brask takes hold of her: her saving throw of 10 does not meet his 11.
      grab(t.world, storyId, { personId: walter(), targetId: sarah(), does: "grapple" }, quiet);
      expect(whats(storyId, sarah())).toContain("grappled");
      until(storyId, sarah());
      const throws = [4, 17];
      bookDice.d20 = () => throws.shift() ?? 10;
      const made = grab(t.world, storyId, { personId: sarah(), targetId: walter(), does: "escape" }, quiet);
      // Strength (Athletics) or Dexterity (Acrobatics), as she chooses: with two d20s the second is the better chance.
      expect(made.use!.saves).toMatchObject([{ ability: "dex", skill: "acrobatics", dice: [4, 17], mode: "advantage", success: true }]);
      expect(made.use!.saves![0]!.because).toContain(WHY("Dexterity"));
      expect(whats(storyId, sarah())).not.toContain("grappled");
    });
  });

  describe("on Initiative", () => {
    it("with Dexterity chosen, Initiative is rolled with Advantage; with another ability it is not", async () => {
      const storyId = await ready();
      cast(storyId, sam(), EA, [sarah(), walter()], { choice: "Dexterity", slot: 3 });
      start(storyId);
      const fighters = fightNow(t.world, storyId)!.fighters;
      const of = (who: number) => fighters.find((f) => f.personId === who)!;
      expect(of(sarah()).mode).toBe("advantage");
      expect(of(sarah()).because).toContain(WHY("Dexterity"));
      expect(of(walter()).mode).toBe("advantage");
      expect(of(sam()).mode).toBe("normal");
      expect(of(callum()).mode).toBe("normal");
    });

    it("Strength chosen leaves Initiative as it was", async () => {
      const storyId = await ready();
      cast(storyId, sam(), EA, [sarah()], { choice: "Strength" });
      start(storyId);
      const sarahs = fightNow(t.world, storyId)!.fighters.find((f) => f.personId === sarah())!;
      expect(sarahs.mode).toBe("normal");
      expect(sarahs.because.join(" ")).not.toContain(EA);
    });
  });

  describe("how long it lasts", () => {
    it("ends with its caster's Concentration: another spell that is held takes its place", async () => {
      const storyId = await begun();
      cast(storyId, sam(), EA, [sarah()], { choice: "Wisdom" });
      expect(check(storyId, sarah(), "wis").check!.mode).toBe("advantage");
      // A round on, it is on her still.
      next(storyId);
      until(storyId, sam());
      expect(whats(storyId, sarah())).toEqual(["enhanced"]);
      cast(storyId, sam(), "Hold Person", [walter()]);
      expect(holding(storyId, sam())).toBe("Hold Person");
      expect(whats(storyId, sarah())).toEqual([]);
      expect(check(storyId, sarah(), "wis").check!.mode).toBe("normal");
    });

    it("cast again, it is on the new one alone, with the new ability", async () => {
      const storyId = await ready();
      cast(storyId, sam(), EA, [sarah()], { choice: "Wisdom" });
      cast(storyId, sam(), EA, [walter()], { choice: "Charisma" });
      expect(whats(storyId, sarah())).toEqual([]);
      expect(held(storyId, walter()).map((g) => [g.what, g.ability])).toEqual([["enhanced", "cha"]]);
      expect(check(storyId, sarah(), "wis").check!.mode).toBe("normal");
      expect(check(storyId, walter(), "cha").check!.mode).toBe("advantage");
      expect(check(storyId, walter(), "wis").check!.mode).toBe("normal");
    });

    it("outlasts a fight, and an hour's rest is the end of it", async () => {
      const storyId = await begun();
      cast(storyId, sam(), EA, [sarah()], { choice: "Wisdom" });
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(whats(storyId, sarah())).toEqual(["enhanced"]);
      expect(check(storyId, sarah(), "wis").check!.mode).toBe("advantage");
      takeRest(t.world, storyId, { kind: "short", people: [{ personId: sarah() }] }, quiet);
      expect(whats(storyId, sarah())).toEqual([]);
      expect(check(storyId, sarah(), "wis").check!.mode).toBe("normal");
    });
  });
});
