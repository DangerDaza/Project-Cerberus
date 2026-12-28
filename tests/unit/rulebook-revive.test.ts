// Revivify (docs/rulebook.md R140): the app brings back to life with 1 Hit Point whoever died within the last minute,
// and refuses the spell at anybody else before anything is spent. The last minute is ten rounds of a fight, or the
// scene that is on with no rest since. Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { BookEvent } from "../../src/shared/rulebook-full.ts";
import type { FightEvent } from "../../src/shared/rulebook-fight.ts";
import type { Square } from "../../src/shared/rulebook-map.ts";
import { REVIVE_KEEPS, REVIVIFY, ROUNDS_A_MINUTE, deathAge, isRevivify, reviveWhy, type DeathLine } from "../../src/shared/rulebook-revive.ts";
import { afterWords } from "../../src/shared/rulebook-short.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { castSpell, castingView, diedAgo } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { spellNamed, srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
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
  it("has the spell bring back with 1 Hit Point a creature that died within the last minute", () => {
    expect(words("spells/spell-descriptions/revivify")).toContain("You touch a creature that has died within the last minute. That creature revives with 1 Hit Point.");
    expect(spellNamed(REVIVIFY)).toMatchObject({ level: 3, range: "Touch", concentration: false });
  });

  it("makes a round about six seconds, so a minute is ten of them", () => {
    expect(words("playing-the-game/combat/the-order-of-combat")).toContain("A round represents about 6 seconds in the game world.");
    expect(ROUNDS_A_MINUTE).toBe(10);
  });
});

describe("how long ago somebody died, read from the story's lines", () => {
  const killed = (id: number): DeathLine => ({ book: { type: "dead", personId: id, who: "Walter Brask" } });
  const start = (ids: number[]): DeathLine => ({ fight: { type: "start", turn: ids[0]!, skipped: [], fighters: ids.map((personId) => ({ personId, name: `P${personId}`, side: "with", initiative: 10 - personId })) } as unknown as FightEvent });
  const turn = (id: number, round: number, skipped: number[] = []): DeathLine => ({ fight: { type: "turn", turn: id, who: `P${id}`, round, fresh: false, skipped: skipped.map((personId) => ({ personId, who: `P${personId}`, why: "down" })), note: "" } as unknown as FightEvent });
  const leave = (id: number, next: number, round: number): DeathLine => ({ fight: { type: "leave", personId: id, who: `P${id}`, over: false, round, turn: next, skipped: [], fresh: false } as unknown as FightEvent });
  const end: DeathLine = { fight: { type: "end" } as unknown as FightEvent };
  const rest: DeathLine = { rest: { results: [] } };
  /** Rounds 2 to `to` of a fight between 1 and 2, in which 3 lies dead and is passed over. */
  const rounds = (to: number): DeathLine[] => Array.from({ length: to - 1 }, (_, i) => [turn(1, i + 2, [3]), turn(2, i + 2)]).flat();

  it("is nothing for whoever is not dead", () => {
    expect(deathAge([], 3, 20)).toBeNull();
    expect(deathAge([{ book: { type: "damage", personId: 3, who: "W", amount: 5, kind: "", taken: 5, crit: false, knockOut: false, max: 20, fate: "dies", because: [] } as BookEvent }], 3, 20)).toBeNull();
    expect(deathAge([killed(4)], 3, 20)).toBeNull();
  });

  it("outside a fight it is within the minute in the scene they died in, before any rest", () => {
    expect(deathAge(["scene", killed(3)], 3, 20)).toEqual({ scene: false, rested: false, rounds: 0 });
    expect(deathAge(["scene", killed(3), "scene"], 3, 20)).toMatchObject({ scene: true });
    expect(deathAge(["scene", killed(3), rest], 3, 20)).toMatchObject({ scene: false, rested: true });
  });

  it("in a fight a round goes by each time the turn they died on begins again", () => {
    const fight = [start([1, 2, 3]), killed(3)];
    expect(deathAge(fight, 3, 20)).toMatchObject({ rounds: 0 });
    expect(deathAge([...fight, turn(2, 1)], 3, 20)).toMatchObject({ rounds: 0 });
    expect(deathAge([...fight, turn(2, 1), turn(1, 2, [3])], 3, 20)).toMatchObject({ rounds: 1 });
    expect(deathAge([...fight, turn(2, 1), ...rounds(10)], 3, 20)).toMatchObject({ rounds: 9 });
    // The turn they died on begins for the tenth time: a minute has gone by.
    expect(deathAge([...fight, turn(2, 1), ...rounds(10), turn(1, 11, [3])], 3, 20)).toMatchObject({ rounds: 10 });
  });

  it("a turn that is passed over counts as one that came", () => {
    // 3 died on their own turn, of a third failed Death Saving Throw, and is passed over from then on.
    const fight = [start([1, 2, 3]), turn(2, 1), turn(3, 1), killed(3), turn(1, 2)];
    expect(deathAge(fight, 3, 20)).toMatchObject({ rounds: 0 });
    expect(deathAge([...fight, turn(2, 2), turn(1, 3, [3])], 3, 20)).toMatchObject({ rounds: 1 });
  });

  it("when whoever had that turn is out of the fight, the round's number counts, less the one that may not be over", () => {
    const fight = [start([1, 2, 3]), killed(3), turn(2, 1), leave(1, 2, 1)];
    expect(deathAge(fight, 3, 20)).toMatchObject({ rounds: 0 });
    expect(deathAge([...fight, turn(2, 2)], 3, 20)).toMatchObject({ rounds: 0 });
    expect(deathAge([...fight, turn(2, 2), turn(2, 3)], 3, 20)).toMatchObject({ rounds: 1 });
    expect(deathAge([...fight, turn(2, 12)], 3, 20)).toMatchObject({ rounds: 10 });
  });

  it("a fight that begins after the death counts from its own first round, and one that ends keeps its count", () => {
    expect(deathAge([killed(3), start([1, 2])], 3, 20)).toMatchObject({ rounds: 0 });
    expect(deathAge([killed(3), start([1, 2]), turn(2, 1), turn(1, 2)], 3, 20)).toMatchObject({ rounds: 1 });
    const over = [start([1, 2, 3]), killed(3), turn(2, 1), turn(1, 2, [3]), turn(2, 2), turn(1, 3, [3]), end];
    expect(deathAge(over, 3, 20)).toMatchObject({ scene: false, rounds: 2 });
    expect(deathAge([...over, start([1, 2]), turn(2, 1), turn(1, 2)], 3, 20)).toMatchObject({ rounds: 3 });
  });

  it("whoever came back and died again died the second time", () => {
    const again: DeathLine[] = [start([1, 2, 3]), killed(3), turn(2, 1), turn(1, 2, [3]), { book: { type: "revive", personId: 3, who: "W", hp: 1, max: 20 } }];
    expect(deathAge(again, 3, 20)).toBeNull();
    expect(deathAge([...again, killed(3)], 3, 20)).toMatchObject({ rounds: 0 });
  });
});

describe("the words", () => {
  it("knows the spell by its name", () => {
    expect(isRevivify("Revivify")).toBe(true);
    expect(isRevivify(" revivify ")).toBe(true);
    expect(isRevivify("Raise Dead")).toBe(false);
  });

  it("says why it is not cast at somebody", () => {
    const fresh = { scene: false, rested: false, rounds: 0 };
    expect(reviveWhy("Sarah", fresh)).toBe("");
    expect(reviveWhy("Sarah", { ...fresh, rounds: 9 })).toBe("");
    expect(reviveWhy("Sarah", null)).toBe("Sarah is not dead, and Revivify is for a creature that has died within the last minute.");
    expect(reviveWhy("Sarah", { ...fresh, scene: true })).toBe("Sarah died before this scene began, and Revivify is for a creature that has died within the last minute.");
    expect(reviveWhy("Sarah", { ...fresh, rested: true })).toBe("Sarah died before the rest, and Revivify is for a creature that has died within the last minute.");
    expect(reviveWhy("Sarah", { ...fresh, rounds: 10 })).toBe("Sarah died 10 rounds ago, and Revivify is for a creature that has died within the last minute: ten rounds.");
  });

  it("says in short that they come back to life", () => {
    const at = (hp: number, state: string) => ({ hp, temp: 0, state, successes: 0, failures: 0 }) as never;
    expect(afterWords({ before: at(0, "dead"), after: at(1, "up"), max: 20 })).toBe("comes back to life, badly hurt");
    expect(afterWords({ before: at(0, "dying"), after: at(12, "up"), max: 20 })).toBe("gets up, hurt");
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

  /** Sam is the caster, Sarah makes Death Saving Throws, and Walter dies at 0 Hit Points as a monster does. */
  async function ready(): Promise<number> {
    setSheet(t.world, sam(), { vitals: vitals(9), attacks: [fists], casting: casting([REVIVIFY, "Cure Wounds"]) } as never);
    setSheet(t.world, sarah(), { vitals: vitals(5, true), attacks: [fists] } as never);
    setSheet(t.world, walter(), { vitals: vitals(1), attacks: [fists] } as never);
    return startStory(t, ["Sarah", WALTER]);
  }
  const hurt = (storyId: number, who: number, amount: number): void => {
    changeHitPoints(t.world, storyId, { personId: who, action: "damage", amount, kind: "Fire" }, quiet);
  };
  const stateOf = (storyId: number, who: number) => standingIn(t.world, storyId, who).standing;
  const revive = (storyId: number, targets: number[], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: sam(), spell: REVIVIFY, targets, ...more }, quiet);
  const lines = (storyId: number): number => t.world.listMessages(storyId).length;
  const last = (storyId: number): string => t.world.listMessages(storyId).at(-1)!.text;
  const mine = (storyId: number) => castingView(t.world, storyId).find((c) => c.personId === sam())!;
  const slotsLeft = (storyId: number): number[] => mine(storyId).slots.map((s) => s.left);

  it("cast on somebody who has just died, it brings them back with 1 Hit Point", async () => {
    const storyId = await ready();
    hurt(storyId, walter(), 20);
    expect(stateOf(storyId, walter()).state).toBe("dead");
    expect(diedAgo(t.world, storyId, walter())).toEqual({ scene: false, rested: false, rounds: 0 });
    const roll = revive(storyId, [walter()]);
    expect(stateOf(storyId, walter())).toMatchObject({ state: "up", hp: 1 });
    expect(roll.cast!.results[0]).toMatchObject({ targetId: walter(), book: { type: "revive", personId: walter(), hp: 1 }, stood: { before: { state: "dead" }, after: { state: "up", hp: 1 } } });
    expect(last(storyId)).toContain("Walter Brask is brought back to life.");
    expect(slotsLeft(storyId)).toEqual([4, 3, 1]);
    expect(diedAgo(t.world, storyId, walter())).toBeNull();
  });

  it("taken back, the spell slot is theirs again and the dead are dead", async () => {
    const storyId = await ready();
    hurt(storyId, walter(), 20);
    revive(storyId, [walter()]);
    t.play.undo(t.world, storyId);
    expect(stateOf(storyId, walter()).state).toBe("dead");
    expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
    expect(diedAgo(t.world, storyId, walter())).toEqual({ scene: false, rested: false, rounds: 0 });
  });

  it("is not cast at somebody who is not dead, and nothing is spent or written", async () => {
    const storyId = await ready();
    const before = lines(storyId);
    expect(() => revive(storyId, [walter()])).toThrow("Walter Brask is not dead, and Revivify is for a creature that has died within the last minute.");
    hurt(storyId, sarah(), 20);
    expect(stateOf(storyId, sarah()).state).toBe("dying");
    expect(() => revive(storyId, [sarah()])).toThrow("Sarah is not dead, and Revivify is for a creature that has died within the last minute.");
    expect(lines(storyId)).toBe(before + 1);
    expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
  });

  it("nor at somebody who died before this scene began", async () => {
    const storyId = await ready();
    hurt(storyId, walter(), 20);
    t.play.endScene(t.world, storyId, { scene: { place: "The yard behind the house", storyTime: "2026-03-03T23:00", weather: "" }, castIds: [sarah(), walter()] });
    expect(() => revive(storyId, [walter()])).toThrow("Walter Brask died before this scene began, and Revivify is for a creature that has died within the last minute.");
    expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
    expect(stateOf(storyId, walter()).state).toBe("dead");
  });

  it("nor at somebody who died before a rest", async () => {
    const storyId = await ready();
    hurt(storyId, walter(), 20);
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(() => revive(storyId, [walter()])).toThrow("Walter Brask died before the rest, and Revivify is for a creature that has died within the last minute.");
  });

  it("is for one creature, who has to be named", async () => {
    const storyId = await ready();
    hurt(storyId, walter(), 20);
    expect(() => revive(storyId, [])).toThrow("Say who Revivify is cast at.");
    expect(() => revive(storyId, [walter(), sarah()])).toThrow("Revivify is for one creature.");
    expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
  });

  it("cast with nothing rolled, the app leaves all of it to the player as before", async () => {
    const storyId = await ready();
    hurt(storyId, walter(), 20);
    revive(storyId, [walter()], { plain: true });
    expect(stateOf(storyId, walter()).state).toBe("dead");
    expect(slotsLeft(storyId)).toEqual([4, 3, 1]);
  });

  it("the form says what the app does with it, and that it is for the dead", async () => {
    const storyId = await ready();
    const spell = mine(storyId).spells.find((s) => s.name === REVIVIFY)!;
    expect(spell).toMatchObject({ ends: REVIVE_KEEPS, most: 1, named: true, dead: true, effect: null });
    expect(REVIVE_KEEPS).toContain("back to life with 1 Hit Point");
    expect(mine(storyId).spells.find((s) => s.name === "Cure Wounds")!.dead).toBeUndefined();
  });

  describe("in a fight", () => {
    /** Sam acts first, then Sarah, then Walter. */
    const begin = (storyId: number): void => {
      fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
      expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    };
    const next = (storyId: number): void => {
      fightDo(t.world, storyId, { do: "next" }, quiet);
    };
    /** So many whole rounds go by: Sam's turn begins again each time. */
    const pass = (storyId: number, rounds: number): void => {
      for (let n = 0; n < rounds; n++) {
        next(storyId);
        while (fightNow(t.world, storyId)!.turn !== sam()) next(storyId);
      }
    };

    it("nine rounds after the death it still brings them back", async () => {
      const storyId = await ready();
      begin(storyId);
      hurt(storyId, walter(), 20);
      pass(storyId, 9);
      expect(fightNow(t.world, storyId)).toMatchObject({ turn: sam(), round: 10 });
      expect(diedAgo(t.world, storyId, walter())).toMatchObject({ rounds: 9 });
      revive(storyId, [walter()]);
      expect(stateOf(storyId, walter())).toMatchObject({ state: "up", hp: 1 });
    });

    it("ten rounds after it the minute is over, and nothing is spent", async () => {
      const storyId = await ready();
      begin(storyId);
      hurt(storyId, walter(), 20);
      pass(storyId, 10);
      expect(fightNow(t.world, storyId)).toMatchObject({ turn: sam(), round: 11 });
      expect(() => revive(storyId, [walter()])).toThrow("Walter Brask died 10 rounds ago, and Revivify is for a creature that has died within the last minute: ten rounds.");
      expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
      expect(stateOf(storyId, walter()).state).toBe("dead");
    });

    it("whoever came back takes their turn again", async () => {
      const storyId = await ready();
      begin(storyId);
      hurt(storyId, walter(), 20);
      const roll = revive(storyId, [walter()]);
      // The action, and the one spell slot a turn may spend.
      expect(roll.spends).toMatchObject({ personId: sam(), costs: ["magic", "slot"] });
      next(storyId);
      expect(fightNow(t.world, storyId)!.turn).toBe(sarah());
      next(storyId);
      expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    });
  });

  describe("on a map", () => {
    /** A fight on the open ground, with Sam at 9,11 and Walter where the test puts him, dead. */
    function begin(storyId: number, at: Square): void {
      fightDo(t.world, storyId, { do: "start", ground: "open", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
      const stands = [
        { personId: sam(), size: "medium" as const, x: 9, y: 11 },
        { personId: walter(), size: "medium" as const, ...at },
        { personId: sarah(), size: "medium" as const, x: 2, y: 2 },
      ];
      const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, board: { stands } };
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "They stand elsewhere.", data });
      hurt(storyId, walter(), 20);
    }

    it("it is a spell of touch: the body has to be within 5 feet", async () => {
      const storyId = await ready();
      begin(storyId, { x: 9, y: 9 });
      expect(() => revive(storyId, [walter()])).toThrow("Walter Brask is 10 feet away, and this spell reaches 5 feet. Walk nearer first.");
      expect(slotsLeft(storyId)).toEqual([4, 3, 2]);
    });

    it("and beside the body it is cast", async () => {
      const storyId = await ready();
      begin(storyId, { x: 9, y: 10 });
      revive(storyId, [walter()]);
      expect(stateOf(storyId, walter())).toMatchObject({ state: "up", hp: 1 });
    });
  });
});
