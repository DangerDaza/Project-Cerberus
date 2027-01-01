// The Ready action in a fight (docs/rulebook.md R215): an action that says what to wait for and what to do then, done for
// the Reaction the first time it happens. Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { deedNow, readiedOf, readyFires, readyHeld, readyLost, readyLostWith, readyNote, readyOn, readySays, readyWhen, type Readied, type ReadyLine } from "../../src/shared/rulebook-ready.ts";
import { castCost, castHead } from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { castSpell, playViewSpells } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingNow } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { cannotReady, readiedNow, readyView } from "../../src/server/rulebook/ready.ts";
import { lastingNow, stanceNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { TELL_RULES, readTell } from "../../src/server/rulebook/tellwords.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const words = (id: string): string =>
  (book.section(id) ?? fail(`no section ${id}`)).section.blocks
    .map((b: RuleBlock) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");

const SAM = "Sam Calloway";
const WALTER = "Walter Brask";

describe("what the book says", () => {
  const ready = words("rules-glossary/rules-definitions/ready-action");

  it("it is an action now and a Reaction later, before one's next turn", () => {
    expect(ready).toContain("You take the Ready action to wait for a particular circumstance before you act. To do so, you take this action on your turn, which lets you act by taking a Reaction before the start of your next turn.");
    expect(ready).toContain("First, you decide what perceivable circumstance will trigger your Reaction. Then, you choose the action you will take in response to that trigger,");
    expect(ready).toContain("When the trigger occurs, you can either take your Reaction right after the trigger finishes or ignore the trigger.");
  });

  it("a readied spell is cast at once and held with Concentration", () => {
    expect(ready).toContain("When you Ready a spell, you cast it as normal (expending any resources used to cast it) but hold its energy, which you release with your Reaction when the trigger occurs.");
    expect(ready).toContain("To be readied, a spell must have a casting time of an action, and holding on to the spell's magic requires Concentration, which you can maintain up to the start of your next turn. If your Concentration is broken, the spell dissipates without taking effect.");
  });

  it("one attack, since a second is for the Attack action on one's own turn", () => {
    expect(words("classes/fighter/fighter-class-features/level-5-extra-attack")).toContain("You can attack twice instead of once whenever you take the Attack action on your turn.");
  });
});

const ann: Readied = { personId: 1, who: "Ann", on: "near", with: { kind: "attack", name: "Longsword", how: "melee" } };
const annBolt: Readied = { ...ann, on: "attacks", of: { personId: 2, who: "Bo" }, with: { kind: "spell", name: "Fire Bolt", slot: 0 } };

describe("the words", () => {
  it("what is waited for, and what is done then", () => {
    expect(readySays(ann)).toBe("Ann gets ready: Longsword, for when an enemy comes within reach.");
    expect(readySays({ ...ann, on: "moves", of: { personId: 2, who: "Bo" } })).toBe("Ann gets ready: Longsword, for when Bo moves.");
    expect(readyNote(annBolt)).toBe("Ready: Fire Bolt, for when Bo attacks");
    expect(readyHeld(annBolt)).toBe("held back for when Bo attacks");
    expect(readyFires(ann, "Bo")).toBe("Ready for it, as Bo comes within reach.");
    expect(readyWhen("Bo", "near", annBolt.with)).toBe("Bo comes within range");
    expect(readyWhen("Bo", "casts", ann.with)).toBe("Bo casts a spell");
    expect(readyLost(annBolt)).toBe("Fire Bolt, held back by Ann, goes unused and is gone.");
    expect(readyOn("near")).toBe("near");
    expect(readyOn("sneezes")).toBeUndefined();
  });

  it("the line of a spell says that it is held back, and that it is let go of", () => {
    const cast = { who: "Ann", spell: "Fire Bolt", results: [], how: "cantrip" as const };
    expect(castHead({ ...cast, readied: readyHeld(annBolt) })).toBe("Spell. Ann casts Fire Bolt, held back for when Bo attacks.");
    expect(castHead({ ...cast, released: "Bo attacks", results: [{ target: "Bo" }] as never })).toBe("Spell. Ann was ready for it, as Bo attacks, and lets go of Fire Bolt at Bo.");
    expect(castCost({ how: "will", slot: 2, level: 2, released: "Bo attacks" })).toBe("Cast before, when it was readied: nothing more is spent but the Reaction.");
  });
});

describe("told to the narrator", () => {
  const people = [
    { personId: 1, name: SAM },
    { personId: 2, name: WALTER },
  ];
  const read = (more: Record<string, unknown>, uses = "none") => readTell(JSON.stringify({ says: "He waits.", uses, feet: 0, dash: false, near: [], slips: false, does: [{ do: "ready", who: SAM, with: "Longsword", when: "near", ...more }], where: [], next: [], guard: [], roll: null }), people);

  it("is a deed of its own, whose action is never counted twice", () => {
    expect(TELL_RULES).toContain('- {"do": "ready", "who": "", "with": "one of their attacks or spells", "when": "near", "target": "the one enemy they wait for, or empty for any"}: someone holds back to strike or cast later, the moment an enemy does something.');
    expect(TELL_RULES).toContain('"ready", "hide", "search" or "help" under "does" is counted by itself, so "uses" is "none" for it.');
    expect(read({})).toMatchObject({ uses: "none", does: [{ do: "ready", who: 1, with: "Longsword", on: "near" }] });
    expect(read({}, "action")!.uses).toBe("none");
    expect(read({ target: WALTER })!.does[0]).toMatchObject({ target: 2 });
    expect(read({ target: "" })!.does[0]).not.toHaveProperty("target");
  });

  it("what is waited for is read however it was written, and something else makes it unreadable", () => {
    const on = (when: unknown) => (read({ when })?.does[0] as { on?: string } | undefined)?.on;
    expect(["near", "comes within reach", "attacks", "Strikes at somebody", "casts a spell", "moves"].map(on)).toEqual(["near", "near", "attacks", "attacks", "casts", "moves"]);
    expect(on("the bell rings")).toBeUndefined();
    expect(on(undefined)).toBeUndefined();
  });
});

describe("read back from a fight's lines", () => {
  const start = { fight: { type: "start", turn: 1, fighters: [{ personId: 1 }, { personId: 2 }] } } as ReadyLine;
  const turn = (who: number): ReadyLine => ({ fight: { type: "turn", turn: who } }) as ReadyLine;
  const has = (...lines: ReadyLine[]): number[] => [...readiedOf([start, ...lines]).keys()];
  const broke = { book: { type: "damage", personId: 1, taken: 3 }, held: { personId: 1, kept: false } } as ReadyLine;

  it("until their next turn begins, they do it, or the fight is over for them", () => {
    expect(has({ readied: ann })).toEqual([1]);
    expect(has({ readied: ann }, turn(2))).toEqual([1]);
    expect(has({ readied: ann }, turn(2), turn(1))).toEqual([]);
    expect(has({ readied: ann }, turn(2), { fires: 1 })).toEqual([]);
    expect(has({ readied: ann }, { fight: { type: "leave", personId: 1 } } as ReadyLine)).toEqual([]);
    expect(has({ readied: ann }, { fight: { type: "end" } } as ReadyLine)).toEqual([]);
  });

  it("a spell for as long as it is held, and a blow whatever becomes of a spell", () => {
    expect(has({ readied: annBolt }, broke)).toEqual([]);
    expect(has({ readied: ann }, broke)).toEqual([1]);
    expect(has({ readied: annBolt }, { stops: [1] })).toEqual([]);
    expect(readyLostWith([start, { readied: annBolt }, turn(2)], turn(1))).toEqual([annBolt]);
    expect(readyLostWith([start, { readied: annBolt }], { fight: { type: "end" } } as ReadyLine)).toEqual([annBolt]);
    expect(readyLostWith([start, { readied: annBolt }], turn(2))).toEqual([]);
    expect(readyLostWith([start, { readied: ann }, turn(2)], turn(1))).toEqual([]);
  });

  it("the last thing somebody did is what it is held against", () => {
    const attack = { attack: { personId: 2, targetId: 1 } } as ReadyLine;
    const moved = (path: unknown[], near: number[]): ReadyLine => ({ tell: { moved: { personId: 2, near, path } } });
    const cast = (how: string, results: unknown[] = []): ReadyLine => ({ cast: { personId: 2, how, results } }) as ReadyLine;
    expect(deedNow([start, attack])).toEqual({ by: 2, does: ["attacks"], near: [] });
    expect(deedNow([start, attack, { fires: 1, attack: { personId: 1 } } as ReadyLine])).toEqual({ by: 2, does: ["attacks"], near: [] });
    expect(deedNow([start, attack, turn(1)])).toBeNull();
    expect(deedNow([start, attack, { readied: ann }])).toBeNull();
    expect(deedNow([start, moved([{}], [1])])).toEqual({ by: 2, does: ["moves", "near"], near: [1] });
    // "gets no farther" is no move of its own.
    expect(deedNow([start, attack, moved([], [])])).toEqual({ by: 2, does: ["attacks"], near: [] });
    expect(deedNow([start, cast("slot")])).toEqual({ by: 2, does: ["casts"], near: [] });
    expect(deedNow([start, cast("slot", [{ attack: {} }])])).toEqual({ by: 2, does: ["casts", "attacks"], near: [] });
    expect(deedNow([start, cast("again")])).toBeNull();
    expect(deedNow([])).toBeNull();
  });
});

describe("in a fight", () => {
  let t: TestApp;
  const { d20, die } = bookDice;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    bookDice.d20 = () => 15;
    bookDice.die = () => 2;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const quiet = { writing: false };
  const sam = (): number => personId(t.world, SAM);
  const walter = (): number => personId(t.world, WALTER);
  const sarah = (): number => personId(t.world, "Sarah");
  const plain = { str: 14, dex: 14, con: 10, int: 16, wis: 10, cha: 10 };
  const vitals = (initiative: number, hpMax = 200) => ({ hpMax, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const sword = { name: "Longsword", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Slashing" as const }], rider: "" };
  const bow = { name: "Longbow", reach: "ranged" as const, span: "range 150/600 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 2, kind: "Piercing" as const }], rider: "" };
  const axe = { name: "Handaxe", reach: "either" as const, span: "reach 5 ft. or range 20/60 ft.", bonus: 5, damage: [{ count: 1, sides: 6, plus: 2, kind: "Slashing" as const }], rider: "" };
  const known = ["Fire Bolt", "Hold Person", "Bless", "Magic Missile", "Fireball", "Command", "Misty Step", "Guiding Bolt"];
  const casting = { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: known.map((name) => ({ name, per: 0, asLevel: 0 })) };

  const now = (storyId: number) => fightNow(t.world, storyId)!;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && now(storyId).turn !== who; n++) next(storyId);
    expect(now(storyId).turn).toBe(who);
  };
  /** Sam and Sarah against Walter, in that order, and it is Sam's turn. */
  const begun = async (more: { sam?: Record<string, unknown>; walter?: Record<string, unknown>; sarah?: Record<string, unknown>; ground?: string } = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(9), attacks: [sword, bow, axe], casting, ...more.sam } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(5), attacks: [sword, bow], ...more.sarah } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(1), attacks: [sword], ...more.walter } as never);
    const storyId = await startStory(t, [WALTER, "Sarah"]);
    fightDo(
      t.world,
      storyId,
      { do: "start", ...(more.ground ? { ground: more.ground } : {}), fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] },
      quiet,
    );
    expect(now(storyId).turn).toBe(sam());
    return storyId;
  };
  const ready = (storyId: number, more: Record<string, unknown>, who = sam()): DiceRoll => grab(t.world, storyId, { personId: who, targetId: who, does: "ready", ...more } as never, quiet);
  const lines = (storyId: number) => t.play.getState(t.world, storyId).messages.flatMap((m) => (m.dice ? [{ text: m.text, dice: m.dice }] : []));
  const left = (storyId: number, who = sam()) => turnLeftNow(t.world, storyId, who)!.left;
  const fired = (storyId: number) => lines(storyId).filter((l) => l.dice.fires !== undefined);
  const holding = (storyId: number): string => castingNow(t.world, storyId, sam()).holding;
  const spent = (storyId: number): readonly number[] => castingNow(t.world, storyId, sam()).spent;
  const behind = (storyId: number, who: number, name: string): void => {
    const tell = { who: name, you: "", says: "", places: [{ personId: who, who: name, place: "behind the cart", cover: "three-quarters" as const }] };
    t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "x", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell } });
  };
  const condition = (who: number, name: string): void => {
    const input: ConditionInput = { ...BOOK_CONDITIONS.find((c) => c.name === name)!, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };

  describe("getting ready", () => {
    it("takes the action, leaves the Reaction, and says what is waited for", async () => {
      const storyId = await begun();
      const roll = ready(storyId, { on: "near", attack: "longsword" });
      expect(roll.readied).toEqual({ personId: sam(), who: SAM, on: "near", with: { kind: "attack", name: "Longsword", how: "melee" } });
      expect(roll.spends).toMatchObject({ personId: sam(), costs: ["action"] });
      expect(lines(storyId).at(-1)!.text).toBe("Sam Calloway gets ready: Longsword, for when an enemy comes within reach.");
      expect(left(storyId)).toMatchObject({ actions: 0, reaction: true });
      expect(() => ready(storyId, { on: "near", attack: "Longsword" })).toThrow("Their action is used this turn.");
      const view = playViewSpells(t.world, storyId)!;
      expect(view.readied).toEqual([roll.readied]);
      expect(linesToTakeBack(t.world, storyId)).toBe(1);
    });

    it("says what they could ready: attacks they can make, and spells of an action that are aimed at a creature", async () => {
      const storyId = await begun();
      const view = readyView(t.world, storyId, sam())!;
      expect(view.attacks).toEqual(expect.arrayContaining([{ name: "Longsword", how: "melee" }, { name: "Longbow", how: "ranged" }, { name: "Handaxe", how: "melee" }, { name: "Handaxe", how: "ranged" }]));
      // Bless harms nobody, Fireball fills an area, Command waits for a word, and Misty Step is no action.
      expect(view.spells).toEqual([
        { name: "Fire Bolt", level: 0, slots: [] },
        { name: "Guiding Bolt", level: 1, slots: [1, 2, 3] },
        { name: "Magic Missile", level: 1, slots: [1, 2, 3] },
        { name: "Hold Person", level: 2, slots: [2, 3] },
      ]);
      expect(playViewSpells(t.world, storyId)!.ready).toMatchObject({ personId: sam(), holding: "" });
      until(storyId, walter());
      // What an enemy could ready is nothing for the player's screen.
      expect(playViewSpells(t.world, storyId)!.ready).toBeUndefined();
    });

    it("refuses what cannot be readied, and spends nothing for it", async () => {
      const storyId = await begun();
      const before = lines(storyId).length;
      expect(() => ready(storyId, { attack: "Longsword" })).toThrow("Say what they wait for: that somebody comes within reach, moves, attacks or casts a spell.");
      expect(() => ready(storyId, { on: "near", attack: "Trident" })).toThrow("Say which attack Sam Calloway gets ready, of those they can make now.");
      expect(() => ready(storyId, { on: "near", attack: "Longsword", of: sarah() })).toThrow("Say which enemy in the fight they wait for, or leave it at any of them.");
      for (const spell of ["Fireball", "Bless", "Misty Step", "Command", "Wish"]) expect(() => ready(storyId, { on: "near", spell })).toThrow("Sam Calloway cannot ready that spell.");
      expect(() => ready(storyId, { on: "near", attack: "Longsword" }, sarah())).toThrow("It is not their turn yet.");
      expect(lines(storyId)).toHaveLength(before);
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(() => ready(storyId, { on: "near", attack: "Longsword" })).toThrow("Sam Calloway is not in a fight. Outside one there are no turns to wait through: tell it in the story.");
    });

    it("is not for somebody who is down, cannot act, or has used their Reaction", async () => {
      const storyId = await begun();
      const person = { id: sam(), name: SAM };
      expect(cannotReady(t.world, storyId, person)).toBe("");
      condition(sam(), "Stunned");
      expect(cannotReady(t.world, storyId, person)).toBe("Sam Calloway can take no action, Bonus Action or Reaction now.");
      expect(readyView(t.world, storyId, sam())).toBeUndefined();
      changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 200 }, quiet);
      expect(cannotReady(t.world, storyId, person)).toBe("Sam Calloway is down, and can do nothing until they are on their feet again.");
    });
  });

  describe("an attack, when what it waits for happens", () => {
    it("whoever comes within reach is struck before the blow they came for, once, for the Reaction", async () => {
      const storyId = await begun();
      ready(storyId, { on: "near", attack: "Longsword" });
      until(storyId, walter());
      const before = lines(storyId).length;
      attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Longsword" }, quiet);
      const [first, second] = lines(storyId).slice(before);
      expect(first!.dice).toMatchObject({ fires: sam(), attack: { personId: sam(), targetId: walter(), hit: true }, spends: { personId: sam(), costs: ["reaction"] } });
      expect(first!.text).toMatch(/^Ready for it, as Walter Brask comes within reach\. /);
      expect(second!.dice.attack).toMatchObject({ personId: walter(), targetId: sam() });
      expect(left(storyId).reaction).toBe(false);
      expect(readiedNow(t.world, storyId).size).toBe(0);
      next(storyId);
      expect(fired(storyId)).toHaveLength(1);
    });

    it("whoever it brings down strikes nobody, and the app's own turn ends there", async () => {
      const storyId = await begun({ walter: { vitals: vitals(1, 4) } });
      ready(storyId, { on: "near", attack: "Longsword" });
      until(storyId, walter());
      const before = lines(storyId).length;
      play(storyId);
      const after = lines(storyId).slice(before);
      expect(after.filter((l) => l.dice.attack).map((l) => l.dice.attack!.personId)).toEqual([sam()]);
      expect(standingNow(t.world, storyId, walter()).state).not.toBe("up");
      expect(now(storyId).turn).toBe(sam());
    });

    it("somebody already beside them does not come within reach", async () => {
      const storyId = await begun();
      attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Longsword" }, quiet);
      until(storyId, walter());
      until(storyId, sam());
      expect(stanceNow(t.world, storyId).near.get(sam())?.has(walter())).toBe(true);
      ready(storyId, { on: "near", attack: "Longsword" });
      until(storyId, walter());
      attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Longsword" }, quiet);
      next(storyId);
      expect(fired(storyId)).toEqual([]);
    });

    it("an enemy's attack is answered right after it: with a shot from anywhere, by hand only at somebody in reach", async () => {
      const storyId = await begun({ walter: { attacks: [bow] } });
      ready(storyId, { on: "attacks", attack: "Longbow", how: "ranged" });
      next(storyId);
      ready(storyId, { on: "attacks", attack: "Longsword" }, sarah());
      until(storyId, walter());
      const before = lines(storyId).length;
      attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Longbow", how: "ranged" }, quiet);
      expect(fired(storyId)).toEqual([]);
      next(storyId);
      const after = lines(storyId).slice(before);
      expect(after.map((l) => [l.dice.attack?.personId, l.dice.fires])).toEqual([[walter(), undefined], [sam(), sam()], [undefined, undefined]]);
      expect(after[1]!.dice.attack).toMatchObject({ name: "Longbow", how: "ranged" });
      // Sarah's blade reaches nobody that far off, and she is ready for the next one still, until her own turn.
      expect([...readiedNow(t.world, storyId).keys()]).toEqual([sarah()]);
      until(storyId, sarah());
      expect(readiedNow(t.world, storyId).size).toBe(0);
    });

    it("waits for the one it is for, and is over as their own turn begins", async () => {
      const storyId = await begun({ sarah: { vitals: vitals(5) } });
      fightDo(t.world, storyId, { do: "side", personId: sarah(), side: "against" }, quiet);
      ready(storyId, { on: "attacks", attack: "Longbow", how: "ranged", of: walter() });
      expect(lines(storyId).at(-1)!.text).toBe("Sam Calloway gets ready: Longbow, for when Walter Brask attacks.");
      until(storyId, sarah());
      attackWith(t.world, storyId, { personId: sarah(), targetId: sam(), attack: "Longsword" }, quiet);
      until(storyId, walter());
      expect(fired(storyId)).toEqual([]);
      until(storyId, sam());
      expect(readiedNow(t.world, storyId).size).toBe(0);
      expect(left(storyId)).toMatchObject({ actions: 1, reaction: true });
    });

    it("nobody is ready for what somebody hidden does", async () => {
      const storyId = await begun();
      until(storyId, walter());
      behind(storyId, walter(), WALTER);
      grab(t.world, storyId, { personId: walter(), targetId: walter(), does: "hide" }, quiet);
      until(storyId, sam());
      expect(stanceNow(t.world, storyId).hidden.has(walter())).toBe(true);
      ready(storyId, { on: "near", attack: "Longsword" });
      until(storyId, sarah());
      ready(storyId, { on: "attacks", attack: "Longbow", how: "ranged" }, sarah());
      until(storyId, walter());
      const before = lines(storyId).length;
      attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Longsword" }, quiet);
      next(storyId);
      // He is beside Sam before anybody knows it. The blow gives him away, and that is what Sarah answers.
      expect(lines(storyId).slice(before).map((l) => l.dice.attack?.personId)).toEqual([walter(), sarah(), undefined]);
    });

    it("whoever cannot act by then does nothing", async () => {
      const storyId = await begun({ walter: { attacks: [bow], casting } });
      ready(storyId, { on: "casts", attack: "Longbow", how: "ranged" });
      until(storyId, walter());
      condition(sam(), "Stunned");
      castSpell(t.world, storyId, { personId: walter(), spell: "Fire Bolt", targets: [sam()] }, quiet);
      next(storyId);
      expect(fired(storyId)).toEqual([]);
    });

    it("a spell somebody casts is answered too", async () => {
      const storyId = await begun({ walter: { attacks: [bow], casting } });
      ready(storyId, { on: "casts", attack: "Handaxe", how: "ranged" });
      until(storyId, walter());
      castSpell(t.world, storyId, { personId: walter(), spell: "Hold Person", targets: [sarah()] }, quiet);
      next(storyId);
      expect(fired(storyId).map((l) => l.dice.attack)).toMatchObject([{ personId: sam(), targetId: walter(), name: "Handaxe", how: "ranged" }]);
      expect(fired(storyId)[0]!.text).toMatch(/^Ready for it, as Walter Brask casts a spell\. /);
    });

    it("it goes with what set it off when that is taken back: it is no doing of the player's own", async () => {
      const storyId = await begun({ walter: { attacks: [bow] } });
      ready(storyId, { on: "attacks", attack: "Longbow", how: "ranged" });
      const mine = lines(storyId).length;
      until(storyId, walter());
      play(storyId);
      expect(fired(storyId)).toHaveLength(1);
      // The player's last doing is still the turn they passed on, not the shot that went off by itself.
      expect(lines(storyId).length - linesToTakeBack(t.world, storyId)).toBeLessThan(lines(storyId).findIndex((l) => l.dice.fires !== undefined));
      expect(lines(storyId).length - linesToTakeBack(t.world, storyId)).toBeGreaterThanOrEqual(mine - 1);
    });
  });

  describe("a spell", () => {
    it("is cast at once and held back: it takes its spell slot and what they held before is over", async () => {
      const storyId = await begun();
      castSpell(t.world, storyId, { personId: sam(), spell: "Bless", targets: [sam()] }, quiet);
      until(storyId, walter());
      until(storyId, sam());
      expect(readyView(t.world, storyId, sam())!.holding).toBe("Bless");
      const roll = ready(storyId, { on: "attacks", spell: "guiding bolt" });
      expect(roll).toMatchObject({ readied: { on: "attacks", with: { kind: "spell", name: "Guiding Bolt", slot: 1 } }, cast: { spell: "Guiding Bolt", how: "slot", slot: 1, concentration: true, dropped: "Bless", results: [] }, spends: { costs: ["magic", "slot"] } });
      expect(lines(storyId).at(-1)!.text).toBe("Spell. Sam Calloway casts Guiding Bolt, held back for when an enemy attacks. Sam Calloway is no longer concentrating on Bless. It ends. Sam Calloway is concentrating on Guiding Bolt now.");
      expect(holding(storyId)).toBe("Guiding Bolt");
      expect(spent(storyId)[0]).toBe(2);
      expect(lastingNow(t.world, storyId).filter((g) => g.source === "Bless")).toEqual([]);
    });

    it("is let go of when it happens, for the Reaction and no second slot, and is held no longer", async () => {
      const storyId = await begun({ walter: { attacks: [bow] } });
      ready(storyId, { on: "attacks", spell: "Guiding Bolt", slot: 2 });
      until(storyId, walter());
      play(storyId);
      const [line] = fired(storyId);
      expect(line!.dice).toMatchObject({ fires: sam(), stops: [sam()], cast: { spell: "Guiding Bolt", how: "will", slot: 2, released: "Walter Brask attacks", dropped: "" }, spends: { personId: sam(), costs: ["reaction"] } });
      expect(line!.text).toMatch(/^Spell\. Sam Calloway was ready for it, as Walter Brask attacks, and lets go of Guiding Bolt at Walter Brask\./);
      // 4d6, and one more for the slot above its own.
      expect(line!.dice.cast!.results[0]!.damage).toMatchObject([{ dice: [2, 2, 2, 2, 2] }]);
      expect(holding(storyId)).toBe("");
      expect(spent(storyId).slice(0, 2)).toEqual([0, 1]);
      expect(readiedNow(t.world, storyId).size).toBe(0);
    });

    it("one that asks for Concentration of its own is held on from there, and its minute begins then", async () => {
      bookDice.d20 = () => 2;
      const storyId = await begun({ walter: { attacks: [bow] } });
      ready(storyId, { on: "attacks", spell: "Hold Person", of: walter() });
      until(storyId, walter());
      play(storyId);
      const [line] = fired(storyId);
      expect(line!.dice).toMatchObject({ cast: { spell: "Hold Person", concentration: true, dropped: "" } });
      expect(line!.dice.stops).toBeUndefined();
      expect(holding(storyId)).toBe("Hold Person");
      expect(lastingNow(t.world, storyId).filter((g) => g.personId === walter() && g.source === "Hold Person")).not.toEqual([]);
    });

    it("that nothing set off is gone as their next turn begins, and with the fight", async () => {
      const storyId = await begun();
      ready(storyId, { on: "casts", spell: "Fire Bolt" });
      until(storyId, walter());
      expect(holding(storyId)).toBe("Fire Bolt");
      until(storyId, sam());
      expect(lines(storyId).at(-1)!.text).toContain("Fire Bolt, held back by Sam Calloway, goes unused and is gone.");
      expect(holding(storyId)).toBe("");
      ready(storyId, { on: "casts", spell: "Fire Bolt" });
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(lines(storyId).at(-1)!.text).toContain("Fire Bolt, held back by Sam Calloway, goes unused and is gone.");
      expect(holding(storyId)).toBe("");
    });

    it("comes to nothing when their Concentration breaks", async () => {
      const storyId = await begun({ walter: { attacks: [bow] } });
      ready(storyId, { on: "attacks", spell: "Fire Bolt" });
      until(storyId, walter());
      bookDice.d20 = () => 2;
      changeHitPoints(t.world, storyId, { action: "damage", personId: sam(), amount: 30 }, quiet);
      expect(holding(storyId)).toBe("");
      expect(readiedNow(t.world, storyId).size).toBe(0);
      play(storyId);
      expect(fired(storyId)).toEqual([]);
    });
  });

  describe("told in words", () => {
    const say = (storyId: number, text: string) => tellInFight(t.app, t.world, storyId, { text }, quiet);

    it("the app gets them ready with what was named, and the narrator is told that they wait", async () => {
      const storyId = await begun();
      await say(storyId, "I ready my Longbow for when Walter Brask attacks");
      expect(lines(storyId).at(-1)!.dice.readied).toMatchObject({ personId: sam(), on: "attacks", of: { personId: walter() }, with: { kind: "attack", name: "Longbow", how: "ranged" } });
      expect(left(storyId).actions).toBe(0);
      await say(storyId, "I wait");
      expect(standinHeard.at(-1)!.all).toMatch(/Sam Calloway \(the player's character\): [^\n]*\nHolds back with: Longbow, for when Walter Brask attacks\./);
      expect(standinHeard.at(-1)!.all.match(/Holds back with/g)).toHaveLength(1);
    });

    it("a weapon that can be thrown is thrown at whoever does something, and swung at whoever comes near", async () => {
      const storyId = await begun();
      await say(storyId, "I ready my Handaxe for when one of them casts something");
      expect(lines(storyId).at(-1)!.dice.readied).toMatchObject({ on: "casts", with: { name: "Handaxe", how: "ranged" } });
      until(storyId, walter());
      until(storyId, sam());
      await say(storyId, "I ready my Handaxe");
      expect(lines(storyId).at(-1)!.dice.readied).toMatchObject({ on: "near", with: { name: "Handaxe", how: "melee" } });
    });

    it("a spell is cast and held back", async () => {
      const storyId = await begun();
      await say(storyId, "I ready Guiding Bolt for when Walter Brask moves");
      expect(lines(storyId).at(-1)!.dice).toMatchObject({ readied: { on: "moves", with: { kind: "spell", name: "Guiding Bolt", slot: 1 } }, cast: { spell: "Guiding Bolt" } });
      expect(holding(storyId)).toBe("Guiding Bolt");
    });

    it("what cannot be readied is said, and nothing is spent on it", async () => {
      const storyId = await begun();
      await say(storyId, "I ready Fireball for when Walter Brask moves");
      expect(lines(storyId).at(-1)!.dice.tell!.missed).toEqual(['Sam Calloway cannot get "Fireball" ready. They can get ready with Longsword, Longbow, Handaxe, Unarmed Strike, Fire Bolt, Guiding Bolt, Magic Missile, Hold Person.']);
      expect(left(storyId).actions).toBe(1);
      expect(spent(storyId).every((n) => n === 0)).toBe(true);
    });
  });

  describe("on a map", () => {
    const at = (storyId: number, who: number) => standOf(boardNow(t.world, storyId)!, who)!;

    it("whoever walks up is struck on the square where they come within reach, and stays there when it brings them down", async () => {
      const storyId = await begun({ ground: "open", walter: { vitals: vitals(1, 4) } });
      ready(storyId, { on: "near", attack: "Longsword" });
      next(storyId);
      const far = (): number => Math.max(Math.abs(at(storyId, sam()).x - at(storyId, walter()).x), Math.abs(at(storyId, sam()).y - at(storyId, walter()).y));
      expect(far()).toBe(7);
      until(storyId, walter());
      const before = lines(storyId).length;
      play(storyId);
      const [walk, shot] = lines(storyId).slice(before);
      expect(walk!.dice.tell?.moved).toMatchObject({ personId: walter(), near: expect.arrayContaining([sam()]) });
      expect(shot!.dice).toMatchObject({ fires: sam(), attack: { personId: sam(), targetId: walter(), name: "Longsword" } });
      expect(far()).toBe(1);
      expect(standingNow(t.world, storyId, walter()).state).not.toBe("up");
      expect(lines(storyId).filter((l) => l.dice.attack?.personId === walter())).toEqual([]);
    });

    it("a move is answered when it is done, with a shot", async () => {
      const storyId = await begun({ ground: "open" });
      ready(storyId, { on: "moves", attack: "Longbow", how: "ranged" });
      until(storyId, walter());
      const before = lines(storyId).length;
      play(storyId);
      const after = lines(storyId).slice(before);
      const walk = after.findIndex((l) => l.dice.tell?.moved);
      expect(walk).toBeGreaterThanOrEqual(0);
      expect(after.findIndex((l) => l.dice.fires === sam())).toBe(walk + 1);
      expect(fired(storyId)[0]!.text).toMatch(/^Ready for it, as Walter Brask moves\. /);
    });
  });
});
