// Spare the Dying (docs/rulebook.md R139): the app makes a dying creature Stable, refuses the cantrip at anybody who
// is not dying before anything is spent, and gives it the range its caster's level gives it. Every rule is held
// against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import { SPARE, SPARE_KEEPS, isSpare, spareWhy } from "../../src/shared/rulebook-spare.ts";
import { rangeAt } from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { castSpell, castingView, spellLines, toldOf } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { spellNamed, srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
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
const entryOf = (name: string) => spellNamed(name) ?? fail(`no spell ${name}`);

const SAM = "Sam Calloway";
const WALTER = "Walter Brask";

describe("what the book says", () => {
  it("has the cantrip make a creature at 0 Hit Points Stable, when it is not dead", () => {
    expect(words("spells/spell-descriptions/spare-the-dying")).toContain("Choose a creature within range that has 0 Hit Points and isn't dead. The creature becomes Stable.");
    expect(entryOf(SPARE)).toMatchObject({ level: 0, range: "15 feet", concentration: false });
  });

  it("doubles its range at levels 5, 11 and 17", () => {
    expect(words("spells/spell-descriptions/spare-the-dying")).toContain("Cantrip Upgrade. The range doubles when you reach levels 5 (30 feet), 11 (60 feet), and 17 (120 feet).");
  });

  it("says what Stable is: at 0 Hit Points, Unconscious, and making no Death Saving Throws until damage comes", () => {
    expect(words("rules-glossary/rules-definitions/stable")).toContain("A creature is Stable if it has 0 Hit Points but isn't required to make Death Saving Throws.");
    expect(words("playing-the-game/damage-and-healing/dropping-to-0-hit-points/stabilizing-a-character")).toContain(
      "A Stable creature doesn't make Death Saving Throws even though it has 0 Hit Points, but it still has the Unconscious condition. If the creature takes damage, it stops being Stable and starts making Death Saving Throws again.",
    );
  });
});

describe("the words", () => {
  it("knows the spell by its name", () => {
    expect(isSpare("Spare the Dying")).toBe(true);
    expect(isSpare(" spare the dying ")).toBe(true);
    expect(isSpare("Cure Wounds")).toBe(false);
  });

  it("says why it is not cast at somebody who is not dying", () => {
    expect(spareWhy("Sarah", "dying")).toBe("");
    expect(spareWhy("Sarah", "up")).toBe("Sarah is not at 0 Hit Points, and Spare the Dying is for somebody who is.");
    expect(spareWhy("Sarah", "out")).toBe("Sarah is not at 0 Hit Points, and Spare the Dying is for somebody who is.");
    expect(spareWhy("Sarah", "stable")).toBe("Sarah is Stable already.");
    expect(spareWhy("Sarah", "dead")).toBe("Sarah is dead, and Spare the Dying is for somebody at 0 Hit Points who is not.");
  });

  it("gives it the range its caster's level gives it, and every other spell its own", () => {
    const spare = entryOf(SPARE);
    expect([1, 4, 5, 10, 11, 16, 17, 20].map((level) => rangeAt(spare, level))).toEqual(["15 feet", "15 feet", "30 feet", "30 feet", "60 feet", "60 feet", "120 feet", "120 feet"]);
    // A cantrip whose upgrade is its damage, a cantrip of touch, and a spell with a level keep the range they have.
    expect(rangeAt(entryOf("Fire Bolt"), 17)).toBe("120 feet");
    expect(rangeAt(entryOf("Shocking Grasp"), 17)).toBe("Touch");
    expect(rangeAt(entryOf("Healing Word"), 17)).toBe("60 feet");
  });

  it("tells the narrator the range it had for its caster", () => {
    expect(toldOf(entryOf(SPARE))).toMatch(/^Range: 15 feet\. /);
    expect(toldOf(entryOf(SPARE), 0, 5)).toMatch(/^Range: 30 feet\. /);
    expect(toldOf(entryOf(SPARE), 0, 5)).not.toContain("Cantrip Upgrade");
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
  const vitals = (initiative: number, deathSaves = false) => ({ hpMax: 20, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves });
  const casting = (level: number, names: string[]) => ({ ability: "wis", level, slots: [4, 3], pact: null, dc: null, attack: null, spells: names.map((name) => ({ name, per: 0, asLevel: 0 })) });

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

  /** Sam is the caster, Sarah makes Death Saving Throws, and Walter dies at 0 Hit Points as a monster does. */
  async function ready(level = 1): Promise<number> {
    setSheet(t.world, sam(), { vitals: vitals(9), attacks: [fists], casting: casting(level, [SPARE, "Cure Wounds"]) } as never);
    setSheet(t.world, sarah(), { vitals: vitals(1, true), attacks: [fists] } as never);
    setSheet(t.world, walter(), { vitals: vitals(5), attacks: [fists] } as never);
    return startStory(t, ["Sarah", WALTER]);
  }
  const hurt = (storyId: number, who: number, amount: number, more: Record<string, unknown> = {}): void => {
    changeHitPoints(t.world, storyId, { personId: who, action: "damage", amount, kind: "Fire", ...more }, quiet);
  };
  const stateOf = (storyId: number, who: number) => standingIn(t.world, storyId, who).standing;
  const spare = (storyId: number, targets: number[], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: sam(), spell: SPARE, targets, ...more }, quiet);
  const lines = (storyId: number): number => t.world.listMessages(storyId).length;
  const last = (storyId: number): string => t.world.listMessages(storyId).at(-1)!.text;

  it("cast on somebody who is dying, it makes them Stable", async () => {
    const storyId = await ready();
    hurt(storyId, sarah(), 20);
    expect(stateOf(storyId, sarah())).toMatchObject({ state: "dying", hp: 0 });
    const roll = spare(storyId, [sarah()]);
    expect(stateOf(storyId, sarah())).toMatchObject({ state: "stable", hp: 0, failures: 0, successes: 0 });
    expect(roll.cast!.results[0]).toMatchObject({ targetId: sarah(), book: { type: "aid", personId: sarah(), by: SPARE }, stood: { before: { state: "dying" }, after: { state: "stable" } } });
    expect(last(storyId)).toContain("Spare the Dying takes hold of Sarah: no longer dying, still unconscious.");
    expect(last(storyId)).not.toContain("First aid");
  });

  it("the Death Saving Throws they had failed are behind them", async () => {
    const storyId = await ready();
    hurt(storyId, sarah(), 20);
    hurt(storyId, sarah(), 1);
    expect(stateOf(storyId, sarah())).toMatchObject({ state: "dying", failures: 1 });
    spare(storyId, [sarah()]);
    expect(stateOf(storyId, sarah())).toMatchObject({ state: "stable", failures: 0 });
  });

  it("and damage makes them dying again, as the book has it of anybody Stable", async () => {
    const storyId = await ready();
    hurt(storyId, sarah(), 20);
    spare(storyId, [sarah()]);
    hurt(storyId, sarah(), 1);
    expect(stateOf(storyId, sarah()).state).toBe("dying");
  });

  it("is not cast at somebody on their feet, and nothing is written", async () => {
    const storyId = await ready();
    const before = lines(storyId);
    expect(() => spare(storyId, [sarah()])).toThrow("Sarah is not at 0 Hit Points, and Spare the Dying is for somebody who is.");
    hurt(storyId, sarah(), 5);
    expect(() => spare(storyId, [sarah()])).toThrow("Sarah is not at 0 Hit Points");
    expect(lines(storyId)).toBe(before + 1);
  });

  it("nor at somebody knocked out, who has a Hit Point left", async () => {
    const storyId = await ready();
    hurt(storyId, sarah(), 20, { knockOut: true });
    expect(stateOf(storyId, sarah())).toMatchObject({ state: "out", hp: 1 });
    expect(() => spare(storyId, [sarah()])).toThrow("Sarah is not at 0 Hit Points, and Spare the Dying is for somebody who is.");
  });

  it("nor at somebody who is Stable already", async () => {
    const storyId = await ready();
    hurt(storyId, sarah(), 20);
    spare(storyId, [sarah()]);
    const before = lines(storyId);
    expect(() => spare(storyId, [sarah()])).toThrow("Sarah is Stable already.");
    expect(lines(storyId)).toBe(before);
  });

  it("nor at the dead", async () => {
    const storyId = await ready();
    hurt(storyId, walter(), 20);
    expect(stateOf(storyId, walter()).state).toBe("dead");
    expect(() => spare(storyId, [walter()])).toThrow("Walter Brask is dead, and Spare the Dying is for somebody at 0 Hit Points who is not.");
  });

  it("is for one creature, who has to be named", async () => {
    const storyId = await ready();
    hurt(storyId, sarah(), 20);
    expect(() => spare(storyId, [])).toThrow("Say who Spare the Dying is cast at.");
    expect(() => spare(storyId, [sarah(), walter()])).toThrow("Spare the Dying is for one creature.");
    expect(stateOf(storyId, sarah()).state).toBe("dying");
  });

  it("cast with nothing rolled, the app leaves all of it to the player as before", async () => {
    const storyId = await ready();
    spare(storyId, [sarah()], { plain: true });
    expect(stateOf(storyId, sarah()).state).toBe("up");
  });

  it("the form says what the app does with it, for one creature who has to be named", async () => {
    const storyId = await ready();
    const mine = castingView(t.world, storyId).find((c) => c.personId === sam())!.spells.find((s) => s.name === SPARE)!;
    expect(mine).toMatchObject({ ends: SPARE_KEEPS, most: 1, named: true, effect: null });
    expect(mine.meta).toBe("Necromancy cantrip. Action. 15 feet. Instantaneous.");
    expect(SPARE_KEEPS).toContain("Stable");
    // Another spell's form is as it was.
    expect(castingView(t.world, storyId).find((c) => c.personId === sam())!.spells.find((s) => s.name === "Cure Wounds")!.ends).toBeUndefined();
  });

  it("and the range a caster of level 5 has for it, which the narrator is told as well", async () => {
    const storyId = await ready(5);
    const mine = castingView(t.world, storyId).find((c) => c.personId === sam())!.spells.find((s) => s.name === SPARE)!;
    expect(mine.meta).toBe("Necromancy cantrip. Action. 30 feet. Instantaneous.");
    hurt(storyId, sarah(), 20);
    spare(storyId, [sarah()]);
    expect(spellLines(t.world, storyId)).toContain("What Spare the Dying does, in the rule book's words. Range: 30 feet.");
  });

  describe("in a fight", () => {
    const begin = (storyId: number): void => {
      fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }, { personId: sarah(), side: "with", surprised: false }] }, quiet);
      expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    };
    const next = (storyId: number): void => {
      fightDo(t.world, storyId, { do: "next" }, quiet);
    };

    it("somebody dying makes a Death Saving Throw as their turn begins", async () => {
      const storyId = await ready();
      begin(storyId);
      hurt(storyId, sarah(), 20);
      next(storyId);
      next(storyId);
      expect(fightNow(t.world, storyId)!.turn).toBe(sarah());
      expect(last(storyId)).toContain("Death Saving Throw for Sarah");
    });

    it("and makes none once Spare the Dying has made them Stable", async () => {
      const storyId = await ready();
      begin(storyId);
      hurt(storyId, sarah(), 20);
      const roll = spare(storyId, [sarah()]);
      expect(roll.spends).toMatchObject({ personId: sam(), costs: ["magic"] });
      next(storyId);
      next(storyId);
      // Their turn holds nothing: the fight goes on to whoever is next, and no Death Saving Throw was rolled.
      expect(fightNow(t.world, storyId)).toMatchObject({ turn: sam(), round: 2 });
      expect(t.world.listMessages(storyId).some((m) => m.text.includes("Death Saving Throw"))).toBe(false);
      expect(stateOf(storyId, sarah())).toMatchObject({ state: "stable", failures: 0, successes: 0 });
    });

    it("it takes the action of the turn, and a refusal takes nothing", async () => {
      const storyId = await ready();
      begin(storyId);
      expect(() => spare(storyId, [sarah()])).toThrow("Sarah is not at 0 Hit Points");
      hurt(storyId, sarah(), 20);
      spare(storyId, [sarah()]);
      hurt(storyId, sarah(), 1);
      expect(() => spare(storyId, [sarah()])).toThrow(/action/i);
    });
  });

  describe("on a map", () => {
    /** A fight on the open ground, with Sam at 9,11 and Sarah where the test puts her. */
    function begin(storyId: number, at: Square): void {
      fightDo(t.world, storyId, { do: "start", ground: "open", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }, { personId: sarah(), side: "with", surprised: false }] }, quiet);
      const stands = [
        { personId: sam(), size: "medium" as const, x: 9, y: 11 },
        { personId: sarah(), size: "medium" as const, ...at },
        { personId: walter(), size: "medium" as const, x: 2, y: 2 },
      ];
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands } };
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
      hurt(storyId, sarah(), 20);
    }

    it("reaches 15 feet for a caster below level 5", async () => {
      const storyId = await ready();
      begin(storyId, { x: 9, y: 7 });
      expect(() => spare(storyId, [sarah()])).toThrow("Sarah is 20 feet away, and this spell reaches 15 feet. Walk nearer first.");
      expect(stateOf(storyId, sarah()).state).toBe("dying");
    });

    it("and is cast within them", async () => {
      const storyId = await ready();
      begin(storyId, { x: 9, y: 8 });
      spare(storyId, [sarah()]);
      expect(stateOf(storyId, sarah()).state).toBe("stable");
    });

    it("reaches 30 feet for a caster of level 5, and no farther", async () => {
      const storyId = await ready(5);
      begin(storyId, { x: 9, y: 4 });
      expect(() => spare(storyId, [sarah()])).toThrow("Sarah is 35 feet away, and this spell reaches 30 feet. Walk nearer first.");
      const mine = castingView(t.world, storyId).find((c) => c.personId === sam())!.spells.find((s) => s.name === SPARE)!;
      expect(mine.far).toEqual({ range: "30 feet", area: 0 });
    });

    it("so at 30 feet a caster of level 5 makes them Stable", async () => {
      const storyId = await ready(5);
      begin(storyId, { x: 9, y: 5 });
      spare(storyId, [sarah()]);
      expect(stateOf(storyId, sarah()).state).toBe("stable");
    });
  });
});
