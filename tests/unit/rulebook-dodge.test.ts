// The Dodge action (docs/rulebook.md R138): whoever guards themselves has Disadvantage on attack rolls against them
// only from an attacker they can see, makes Dexterity saving throws with Advantage, and has nothing of it while
// Incapacitated or at a Speed of 0. Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { DODGE_WORDS, guardWhy } from "../../src/shared/rulebook-tell.ts";
import type { ConditionInput, DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { dodgeLost, dodgesNow } from "../../src/server/rulebook/dodge.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { rollLean } from "../../src/server/rulebook/lean.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { stanceNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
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
    .replace(/\*/g, "");
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);

const SAM = "Sam Calloway";
const WALTER = "Walter Brask";

describe("what the book says", () => {
  it("gives the Dodge action two benefits until their next turn starts, the first only against an attacker they can see", () => {
    expect(words("rules-glossary/rules-definitions/dodge-action")).toContain(
      "If you take the Dodge action, you gain the following benefits: until the start of your next turn, any attack roll made against you has Disadvantage if you can see the attacker, and you make Dexterity saving throws with Advantage.",
    );
  });

  it("takes both away from whoever is Incapacitated or has a Speed of 0", () => {
    expect(words("rules-glossary/rules-definitions/dodge-action")).toContain("You lose these benefits if you have the Incapacitated condition or if your Speed is 0.");
    expect(words("rules-glossary/rules-definitions/grappled-condition")).toContain("Speed 0. Your Speed is 0 and can't increase.");
    expect(words("rules-glossary/rules-definitions/stunned-condition")).toContain("Incapacitated. You have the Incapacitated condition.");
  });
});

describe("the words", () => {
  it("says under a roll what guarding gave it, and why it gave nothing", () => {
    expect(guardWhy(SAM)).toBe("Sam Calloway guards themselves: Disadvantage.");
    expect(DODGE_WORDS.save(SAM)).toBe("Sam Calloway guards themselves: Advantage on a Dexterity saving throw.");
    expect(DODGE_WORDS.idle(SAM, "Walter Brask is Invisible")).toBe("Sam Calloway's guard does not count here: Walter Brask is Invisible.");
    expect(DODGE_WORDS.idle(SAM, DODGE_WORDS.helpless(SAM))).toBe("Sam Calloway's guard does not count here: Sam Calloway is Incapacitated.");
    expect(DODGE_WORDS.idle(SAM, DODGE_WORDS.still(SAM))).toBe("Sam Calloway's guard does not count here: Sam Calloway has a Speed of 0.");
  });
});

describe("in a story", () => {
  let t: TestApp;
  const kept = { ...bookDice };
  const quiet = { writing: false };
  const sam = (): number => personId(t.world, SAM);
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, WALTER);
  const fists = { name: "Fists", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" }], rider: "" };
  const vitals = (initiative: number) => ({ hpMax: 60, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const casting = (names: string[]) => ({ ability: "wis", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: names.map((name) => ({ name, per: 0, asLevel: 0 })) });

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 10;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    Object.assign(bookDice, kept);
    t.cleanup();
  });

  /** A fight with Sam first, then Walter, then Sarah. With `guards`, Sam tells the narrator he guards himself. */
  async function ready(guards = true): Promise<number> {
    setSheet(t.world, sam(), { vitals: vitals(9), attacks: [fists] } as never);
    setSheet(t.world, sarah(), { vitals: vitals(1), attacks: [fists] } as never);
    setSheet(t.world, walter(), { vitals: vitals(5), attacks: [fists], casting: casting(["Sacred Flame", "Fire Bolt", "Vicious Mockery"]) } as never);
    const storyId = await startStory(t, ["Sarah", WALTER]);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }, { personId: sarah(), side: "with", surprised: false }] }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    if (guards) {
      await tellInFight(t.app, t.world, storyId, { text: "I guard myself" }, quiet);
      expect(stanceNow(t.world, storyId).guard.has(sam())).toBe(true);
      next(storyId);
      expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    }
    return storyId;
  }
  const cast = (storyId: number, by: number, name: string, targets: number[]): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets }, quiet);
  const hit = (storyId: number, by: number, at: number): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: "Fists" }, quiet);
  const next = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "next" }, quiet);
  };
  const give = (who: number, name: string) => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };
  const me = () => ({ id: sam(), name: SAM });
  const dexSave = (storyId: number, who: number): string[] => rollLean(t.world, storyId, who, { kind: "save", ability: "dex" }).better;

  it("an attack roll against whoever guards themselves has Disadvantage", async () => {
    const storyId = await ready();
    const blow = hit(storyId, walter(), sam());
    expect(blow.attack!.mode).toBe("disadvantage");
    expect(blow.attack!.because).toContain(guardWhy(SAM));
    expect(dodgesNow(t.world, storyId, me())).toBe(true);
  });

  it("a spell's attack roll as well", async () => {
    const storyId = await ready();
    const bolt = cast(storyId, walter(), "Fire Bolt", [sam()]);
    expect(JSON.stringify(bolt.cast)).toContain(guardWhy(SAM));
  });

  it("their Dexterity saving throws have Advantage, and no other", async () => {
    const storyId = await ready();
    expect(dexSave(storyId, sam())).toEqual([DODGE_WORDS.save(SAM)]);
    expect(rollLean(t.world, storyId, sam(), { kind: "save", ability: "wis" }).better).toEqual([]);
    expect(rollLean(t.world, storyId, sam(), { kind: "check", ability: "dex" }).better).toEqual([]);
    const flame = cast(storyId, walter(), "Sacred Flame", [sam()]);
    expect(JSON.stringify(flame.cast)).toContain(DODGE_WORDS.save(SAM));
    expect(flame.cast!.results[0]!.save).toMatchObject({ mode: "advantage" });
  });

  it("whoever does not guard themselves is struck and saves as before", async () => {
    const storyId = await ready();
    expect(dexSave(storyId, sarah())).toEqual([]);
    const blow = hit(storyId, walter(), sarah());
    expect(blow.attack!.mode).toBe("normal");
    expect(JSON.stringify(blow)).not.toContain("guard");
  });

  it("against an attacker they cannot see there is no Disadvantage, and the roll says why", async () => {
    const storyId = await ready();
    give(walter(), "Invisible");
    const blow = hit(storyId, walter(), sam());
    expect(blow.attack!.because).not.toContain(guardWhy(SAM));
    expect(blow.attack!.because).toContain("Sam Calloway's guard does not count here: Walter Brask is Invisible.");
    // Whoever is Invisible attacks with Advantage, and nothing of the guard stands against it.
    expect(blow.attack!.mode).toBe("advantage");
    // Their Dexterity saving throws are not a matter of seeing anybody.
    expect(dexSave(storyId, sam())).toEqual([DODGE_WORDS.save(SAM)]);
  });

  it("nor when they are Blinded themselves", async () => {
    const storyId = await ready();
    give(sam(), "Blinded");
    const blow = hit(storyId, walter(), sam());
    expect(blow.attack!.because).not.toContain(guardWhy(SAM));
    expect(blow.attack!.because).toContain("Sam Calloway's guard does not count here: Sam Calloway is Blinded.");
  });

  it("whoever is Incapacitated has nothing of it", async () => {
    const storyId = await ready();
    give(sam(), "Stunned");
    expect(dodgeLost(t.world, storyId, me())).toBe("Sam Calloway is Incapacitated");
    expect(dodgesNow(t.world, storyId, me())).toBe(false);
    expect(dexSave(storyId, sam())).toEqual([]);
    const blow = hit(storyId, walter(), sam());
    expect(blow.attack!.because).not.toContain(guardWhy(SAM));
    expect(blow.attack!.because).toContain("Sam Calloway's guard does not count here: Sam Calloway is Incapacitated.");
    expect(blow.attack!.mode).toBe("advantage");
  });

  it("nor whoever has a Speed of 0", async () => {
    const storyId = await ready();
    give(sam(), "Grappled");
    expect(dodgeLost(t.world, storyId, me())).toBe("Sam Calloway has a Speed of 0");
    expect(dexSave(storyId, sam())).toEqual([]);
    const blow = hit(storyId, walter(), sam());
    expect(blow.attack!.mode).toBe("normal");
    expect(blow.attack!.because).toContain("Sam Calloway's guard does not count here: Sam Calloway has a Speed of 0.");
  });

  it("nor whoever is brought to 0 Hit Points while they guard", async () => {
    const storyId = await ready();
    changeHitPoints(t.world, storyId, { personId: sam(), action: "damage", amount: 60, kind: "Fire" }, quiet);
    expect(dodgeLost(t.world, storyId, me())).toBe("Sam Calloway is Incapacitated");
    expect(dexSave(storyId, sam())).toEqual([]);
  });

  it("it ends as their next turn begins", async () => {
    const storyId = await ready();
    next(storyId);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(stanceNow(t.world, storyId).guard.has(sam())).toBe(false);
    expect(dexSave(storyId, sam())).toEqual([]);
    next(storyId);
    const blow = hit(storyId, walter(), sam());
    expect(blow.attack!.mode).toBe("normal");
  });

  it("nobody guards who did not take the action, in a fight or outside one", async () => {
    const storyId = await ready(false);
    expect(dodgesNow(t.world, storyId, me())).toBe(false);
    expect(dexSave(storyId, sam())).toEqual([]);
    fightDo(t.world, storyId, { do: "end" }, quiet);
    expect(dexSave(storyId, sam())).toEqual([]);
  });
});
