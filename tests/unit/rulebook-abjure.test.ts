// Abjure Foes: someone it frightened can do only one of three things on their turn, and the app holds them to it
// (docs/rulebook.md R98). Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { CLASS_NOTES } from "../../src/shared/rulebook-classes.ts";
import { GIVEN_IDS, givenWords } from "../../src/shared/rulebook-lasting.ts";
import { givenShort } from "../../src/shared/rulebook-short.ts";
import { feetLeft, oneMissing, oneWhy, oneWords, thingsHad, thingsOf, turnsLeft, type TurnLeft } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
/** A section's words as the book prints them, with a plain apostrophe and no marks for italics. */
const words = (id: string): string =>
  (book.section(id) ?? fail(`no section ${id}`)).section.blocks
    .map((b: RuleBlock) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");

const LIMIT = "Abjure Foes: on their turn they can only move, take an action or take a Bonus Action, one of the three";

describe("what the book says", () => {
  it("someone Abjure Foes frightened can do only one of three things on its turns", () => {
    expect(words("classes/paladin/paladin-class-features/level-9-abjure-foes")).toContain("While Frightened in this way, a target can do only one of the following on its turns: move, take an action, or take a Bonus Action.");
  });

  it("a turn holds a move and an action, and getting up from the ground is moving", () => {
    expect(words("playing-the-game/combat/the-order-of-combat/your-turn")).toContain("On your turn, you can move a distance up to your Speed and take one action.");
    expect(words("rules-glossary/rules-definitions/prone-condition")).toContain("Your only movement options are to crawl or to spend an amount of movement equal to half your Speed (round down) to right yourself and thereby end the condition.");
  });
});

describe("one of the three, by itself", () => {
  const fresh = turnsLeft([])(1);
  const held = (plain: Partial<TurnLeft>): TurnLeft => ({ ...fresh, ...plain, one: { source: "Abjure Foes", had: thingsHad({ ...fresh, ...plain }), plain: { ...fresh, ...plain } } });

  it("a line takes a move, an action or a Bonus Action, and what follows from one of them takes none", () => {
    expect(thingsOf({ costs: [], feet: 15 })).toEqual(["move"]);
    for (const cost of ["action", "magic", "attack", "haste"] as const) expect(thingsOf({ costs: [cost] })).toEqual(["action"]);
    expect(thingsOf({ costs: ["bonus"] })).toEqual(["bonus"]);
    expect(thingsOf({ costs: ["bonus", "nick"] })).toEqual(["bonus"]);
    // A Reaction is none of the three, and neither is a spell slot, nor an attack that is part of what the turn has had.
    for (const cost of ["reaction", "slot", "strike", "nick", "cleave", "horde"] as const) expect(thingsOf({ costs: [cost] })).toEqual([]);
    expect(thingsOf({ costs: ["action"], feet: 30 })).toEqual(["move", "action"]);
  });

  it("a fresh turn has had none of them, and each is known once it is had", () => {
    expect(fresh.acted).toBe(false);
    expect(thingsHad(fresh)).toEqual([]);
    expect(thingsHad({ ...fresh, feet: 5 })).toEqual(["move"]);
    expect(thingsHad({ ...fresh, gotUp: true })).toEqual(["move"]);
    expect(thingsHad({ ...fresh, acted: true })).toEqual(["action"]);
    expect(thingsHad({ ...fresh, bonus: false })).toEqual(["bonus"]);
  });

  it("says why a second of them is refused, and refuses two in one breath", () => {
    expect(oneMissing(fresh, { costs: ["action"], feet: 30 })).toBe("");
    const none = held({});
    expect(oneMissing(none, { costs: ["action"] })).toBe("");
    expect(oneMissing(none, { costs: [], feet: 30 })).toBe("");
    expect(oneMissing(none, { costs: ["action"], feet: 30 })).toBe(`${LIMIT}, and this is two of them.`);
    const moved = held({ feet: 10 });
    expect(oneMissing(moved, { costs: [], feet: 10 })).toBe("");
    expect(oneMissing(moved, { costs: ["bonus"] })).toBe(`${LIMIT}, and they have moved.`);
    expect(oneMissing(held({ gotUp: true }), { costs: ["attack"] })).toBe(`${LIMIT}, and getting up from the ground was their move.`);
    const acted = held({ acted: true });
    expect(oneMissing(acted, { costs: ["attack"] })).toBe("");
    expect(oneMissing(acted, { costs: ["reaction"] })).toBe("");
    expect(oneMissing(acted, { costs: [], feet: 5 })).toBe(`${LIMIT}, and they have taken an action.`);
    expect(oneMissing(held({ bonus: false }), { costs: ["magic"] })).toBe(`${LIMIT}, and they have taken a Bonus Action.`);
    expect(oneWhy(none.one!)).toBe(`${LIMIT}.`);
    expect(oneWords(none.one!)).toBe("Abjure Foes: only one of the action, the Bonus Action and the move");
  });

  it("is a thing the line keeps, with words for the screen, and the note says the app holds them to it", () => {
    expect(GIVEN_IDS).toContain("one-thing");
    const given = { what: "one-thing" as const, personId: 2, who: "Walter Brask", by: 1, source: "Abjure Foes", until: "minute" as const, hurt: true as const };
    expect(givenWords(given)).toBe("Walter Brask can do only one thing on their turn (move, take an action or take a Bonus Action) for a minute, until they take damage.");
    expect(givenShort(given)).toBe("one thing a turn");
    const note = CLASS_NOTES.paladin!.own.find((f) => f.name === "Abjure Foes")!;
    expect(note.ways).toEqual(["counted", "roll", "turn"]);
    expect(note.does).toContain("once one is had, the app refuses the other two");
    expect(note.does).not.toMatch(/hold them to that/);
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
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
  /** The d20s to come, in order; the last one goes on for ever. */
  const d20s = (...ns: number[]): void => {
    let i = 0;
    bookDice.d20 = () => ns[Math.min(i++, ns.length - 1)]!;
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const has = (storyId: number, who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name);
  const left = (storyId: number, who: number): TurnLeft => turnLeftNow(t.world, storyId, who)!.left;
  const kept = (storyId: number, who: number): string[] =>
    lastingNow(t.world, storyId)
      .filter((g) => g.personId === who)
      .map((g) => g.what);
  /** The attacks someone made, by the attack's name. */
  const blows = (storyId: number, who: number): string[] => dice(storyId).flatMap((d) => (d.dice.attack?.personId === who ? [d.dice.attack.name] : []));
  const hit = (storyId: number, by: number, at: number, attack: string): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack }, quiet);
  const refused = (does: () => unknown): string => {
    try {
      does();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  // Two Light weapons: after an attack with the one, the other is one more attack for a Bonus Action.
  const dagger = { ...fists, name: "Dagger", damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" as const }] };
  const shortsword = { ...fists, name: "Shortsword", damage: [{ count: 1, sides: 6, plus: 2, kind: "Piercing" as const }] };
  const cls = (name: string, level: number, subclass = false) => ({ cls: `class:${name}`, level, species: null, background: null, choices: { method: "own", scores: plain, subclass } });
  // Charisma 16 and a Proficiency Bonus of 4: a saving throw DC of 15.
  const paladin = { scores: { ...plain, cha: 16 }, proficiency: 4, character: cls("paladin", 9) };
  /** Sam the Paladin of level 9, Sarah beside them, and Walter with two Light weapons. */
  const people = (theirs: Record<string, unknown> = {}, mine: Record<string, unknown> = paladin): void => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 2, vitals: vitals(60, 9), attacks: [fists], ...mine } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(40, 5), attacks: [fists] } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200, 1), attacks: [dagger, shortsword], ...theirs } as never);
  };
  /** Sam and Sarah against Walter: Sam's turn, then Sarah's, then Walter's. */
  const brawl = async (): Promise<number> => {
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    t.play.send(t.world, storyId, { text: "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.", note: "" });
    await t.play.settled(t.world, storyId);
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const next = (storyId: number, times = 1): void => {
    for (let n = 0; n < times; n++) fightDo(t.world, storyId, { do: "next" }, quiet);
  };
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  /** Sam abjures Walter, who fails with a 3 against 15. Every d20 after it is a 15. */
  const abjure = (storyId: number): DiceRoll => {
    d20s(3, 15);
    return useFeature(t.world, storyId, { personId: sam(), action: "abjure-foes", targets: [walter()] }, quiet);
  };
  /** The same, and on to Walter's turn. */
  const abjured = async (): Promise<number> => {
    const storyId = await brawl();
    abjure(storyId);
    next(storyId, 2);
    expect(turn(storyId)).toBe(walter());
    return storyId;
  };

  it("leaves the limit with the fright, and the turn knows it", async () => {
    people();
    const storyId = await brawl();
    const used = abjure(storyId);
    expect(used.use!.saves![0]).toMatchObject({ targetId: walter(), dc: 15, success: false });
    const by = { personId: walter(), who: "Walter Brask", by: sam(), source: "Abjure Foes", until: "minute", hurt: true };
    expect(used.gives).toEqual([
      { what: "frightened", ...by },
      { what: "one-thing", ...by },
    ]);
    expect(used.use!.notes.join(" ")).not.toMatch(/hold them to that/);
    expect(has(storyId, walter())).toEqual(["Frightened"]);
    // Nobody else's turn is touched by it.
    expect(left(storyId, sam()).one).toBeUndefined();
    next(storyId, 2);
    expect(left(storyId, walter()).one).toMatchObject({ source: "Abjure Foes", had: [] });
    expect(left(storyId, walter())).toMatchObject({ actions: 1, bonus: true, still: false });
  });

  it("an action is the one thing: its own attacks go on, and a Bonus Action and a move do not", async () => {
    people({ character: cls("fighter", 5) });
    const storyId = await abjured();
    hit(storyId, walter(), sam(), "Dagger");
    expect(left(storyId, walter()).one!.had).toEqual(["action"]);
    // The second attack of the Attack action is part of it.
    hit(storyId, walter(), sam(), "Dagger");
    expect(blows(storyId, walter())).toEqual(["Dagger", "Dagger"]);
    // The other Light weapon would be a Bonus Action, and running is a move.
    expect(left(storyId, walter())).toMatchObject({ bonus: false, still: true, actions: 0 });
    expect(feetLeft(left(storyId, walter()), 30)).toBe(0);
    expect(refused(() => hit(storyId, walter(), sam(), "Shortsword"))).toBe(`Walter Brask: ${LIMIT}, and they have taken an action.`);
    // What the turn would not hold anyway is refused in its own words.
    expect(refused(() => hit(storyId, walter(), sam(), "Dagger"))).toContain("Their Attack action holds 2 attacks");
    // A Reaction is none of the three.
    expect(left(storyId, walter()).reaction).toBe(true);
    expect(blows(storyId, walter())).toEqual(["Dagger", "Dagger"]);
  });

  it("without the limit the same turn holds the Bonus Action's attack too", async () => {
    people({ character: cls("fighter", 5) });
    const storyId = await brawl();
    next(storyId, 2);
    hit(storyId, walter(), sam(), "Dagger");
    hit(storyId, walter(), sam(), "Dagger");
    hit(storyId, walter(), sam(), "Shortsword");
    expect(blows(storyId, walter())).toEqual(["Dagger", "Dagger", "Shortsword"]);
  });

  it("Action Surge gives no second action", async () => {
    people({ character: cls("fighter", 5) });
    const storyId = await abjured();
    hit(storyId, walter(), sam(), "Dagger");
    hit(storyId, walter(), sam(), "Dagger");
    useFeature(t.world, storyId, { personId: walter(), action: "action-surge" }, quiet);
    expect(left(storyId, walter()).one!.plain.actions).toBe(1);
    expect(left(storyId, walter()).actions).toBe(0);
    expect(refused(() => hit(storyId, walter(), sam(), "Dagger"))).toBe(`Walter Brask: ${LIMIT}, and they have taken an action.`);
  });

  it("a Bonus Action is the one thing, and no action follows it", async () => {
    people({ character: cls("fighter", 5) });
    const storyId = await abjured();
    useFeature(t.world, storyId, { personId: walter(), action: "second-wind" }, quiet);
    expect(left(storyId, walter()).one!.had).toEqual(["bonus"]);
    expect(left(storyId, walter())).toMatchObject({ actions: 0, still: true });
    expect(refused(() => hit(storyId, walter(), sam(), "Dagger"))).toBe(`Walter Brask: ${LIMIT}, and they have taken a Bonus Action.`);
    expect(blows(storyId, walter())).toEqual([]);
  });

  it("the app plays such a turn with the action alone", async () => {
    people();
    const storyId = await brawl();
    d20s(15);
    // Unhindered, Walter attacks with the one weapon and then, for the Bonus Action, with the other.
    next(storyId, 2);
    fightDo(t.world, storyId, { do: "play" }, quiet);
    expect(blows(storyId, walter())).toEqual(["Dagger", "Shortsword"]);
    expect(turn(storyId)).toBe(sam());
    // Held to one of the three, the action is all there is.
    abjure(storyId);
    next(storyId, 2);
    fightDo(t.world, storyId, { do: "play" }, quiet);
    expect(blows(storyId, walter())).toEqual(["Dagger", "Shortsword", "Dagger"]);
    expect(turn(storyId)).toBe(sam());
    expect(kept(storyId, walter())).toEqual(["frightened", "one-thing"]);
  });

  it("getting up from the ground is the move, and nothing follows it", async () => {
    people();
    const storyId = await brawl();
    abjure(storyId);
    next(storyId);
    // Sarah shoves Walter down: no damage, so the fright stays.
    d20s(3);
    grab(t.world, storyId, { personId: sarah(), targetId: walter(), does: "prone" }, quiet);
    expect(has(storyId, walter()).sort()).toEqual(["Frightened", "Prone"]);
    next(storyId);
    expect(turn(storyId)).toBe(walter());
    expect(has(storyId, walter())).toEqual(["Frightened"]);
    expect(left(storyId, walter()).one!.had).toEqual(["move"]);
    expect(left(storyId, walter())).toMatchObject({ gotUp: true, actions: 0, bonus: false });
    // The rest of the move is theirs.
    expect(feetLeft(left(storyId, walter()), 30)).toBe(15);
    expect(refused(() => hit(storyId, walter(), sam(), "Dagger"))).toBe(`Walter Brask: ${LIMIT}, and getting up from the ground was their move.`);
    fightDo(t.world, storyId, { do: "play" }, quiet);
    expect(blows(storyId, walter())).toEqual([]);
    expect(dice(storyId).at(-1)!.text).toContain(`Walter Brask does nothing more. ${LIMIT}, and getting up from the ground was their move.`);
    expect(turn(storyId)).toBe(sam());
  });

  it("damage ends the fright, and the limit goes with it", async () => {
    people();
    const storyId = await brawl();
    abjure(storyId);
    expect(kept(storyId, walter())).toEqual(["frightened", "one-thing"]);
    next(storyId);
    expect(hit(storyId, sarah(), walter(), "Fists").attack!.hit).toBe(true);
    expect(kept(storyId, walter())).toEqual([]);
    next(storyId);
    expect(left(storyId, walter()).one).toBeUndefined();
    hit(storyId, walter(), sam(), "Dagger");
    hit(storyId, walter(), sam(), "Shortsword");
    expect(blows(storyId, walter())).toEqual(["Dagger", "Shortsword"]);
  });

  it("a fright ended another way takes the limit along: a Berserker who enters their Rage", async () => {
    people({ character: cls("barbarian", 6, true) });
    const storyId = await abjured();
    expect(kept(storyId, walter())).toEqual(["frightened", "one-thing"]);
    // Entering the Rage is a Bonus Action, and it ends the fright: they are no longer frightened in this way.
    useFeature(t.world, storyId, { personId: walter(), action: "rage" }, quiet);
    expect(kept(storyId, walter()).filter((what) => what === "frightened" || what === "one-thing")).toEqual([]);
    expect(left(storyId, walter()).one).toBeUndefined();
    hit(storyId, walter(), sam(), "Dagger");
    expect(blows(storyId, walter())).toEqual(["Dagger"]);
  });

  it("someone the fright does not take hold of is not held to one thing either", async () => {
    people({ character: cls("barbarian", 6, true) });
    const storyId = await brawl();
    next(storyId, 2);
    useFeature(t.world, storyId, { personId: walter(), action: "rage" }, quiet);
    next(storyId);
    expect(turn(storyId)).toBe(sam());
    const used = abjure(storyId);
    expect(used.use!.saves![0]).toMatchObject({ success: false });
    expect(used.gives ?? []).toEqual([]);
    expect(kept(storyId, walter()).filter((what) => what === "frightened" || what === "one-thing")).toEqual([]);
    next(storyId, 2);
    expect(left(storyId, walter()).one).toBeUndefined();
  });

  it("outside a fight nothing is kept, and the line says so", async () => {
    people();
    const storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    d20s(3);
    const used = useFeature(t.world, storyId, { personId: sam(), action: "abjure-foes", targets: [walter()] }, quiet);
    expect(used.gives ?? []).toEqual([]);
    expect(used.use!.notes.join(" ")).toContain("No fight is on, so no turns count how long it lasts: give the card by hand if it should.");
    expect(lastingNow(t.world, storyId)).toEqual([]);
  });

  it("the player's own character is held to it: two things told in one breath are refused, and one is done", async () => {
    // Walter is the Paladin, and abjures Sam.
    people(paladin, {});
    const storyId = await brawl();
    next(storyId, 2);
    d20s(3, 15);
    useFeature(t.world, storyId, { personId: walter(), action: "abjure-foes", targets: [sam()] }, quiet);
    next(storyId);
    expect(turn(storyId)).toBe(sam());
    expect(left(storyId, sam()).one).toMatchObject({ source: "Abjure Foes", had: [] });
    // A move and an action in one telling.
    await expect(tellInFight(t.app, t.world, storyId, { text: "I get behind the cart and help Sarah" }, quiet)).rejects.toThrow(`Sam Calloway: ${LIMIT}, and this is two of them. Tell the narrator something that takes less, or end the turn.`);
    // The narrator was told what the turn holds.
    expect(standinHeard.at(-1)!.all).toContain("This turn they can do only one of those three: move, take their action, or take their Bonus Action.");
    expect(left(storyId, sam()).feet).toBe(0);
    // The move alone is done, and then it is all the turn holds.
    await tellInFight(t.app, t.world, storyId, { text: "I get behind the cart" }, quiet);
    expect(left(storyId, sam()).feet).toBe(15);
    expect(left(storyId, sam()).one!.had).toEqual(["move"]);
    expect(refused(() => hit(storyId, sam(), walter(), "Fists"))).toBe(`Sam Calloway: ${LIMIT}, and they have moved.`);
    await expect(tellInFight(t.app, t.world, storyId, { text: "I help Sarah" }, quiet)).rejects.toThrow(`${LIMIT}, and they have moved.`);
    // More of the same move is still theirs.
    await tellInFight(t.app, t.world, storyId, { text: "I get behind the stove" }, quiet);
    expect(left(storyId, sam()).feet).toBe(30);
  });
});
