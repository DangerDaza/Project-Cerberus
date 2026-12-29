// The shared base of the Reactions (docs/rulebook.md R148): one table, each row held to what sets it off. Hellish
// Rebuke, Shield and Counterspell are nobody's to cast on a turn of their own.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ANSWER_IDS } from "../../src/shared/rulebook-answers.ts";
import { REACTIONS, reactionSpell } from "../../src/shared/rulebook-reactions.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { answerHit } from "../../src/server/rulebook/answer.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView, spellLines } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const said = (section: string): string =>
  JSON.stringify(book.section(section)?.section.blocks ?? "")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");
const spell = (name: string) => book.ofKind("spell").find((s) => s.name === name)! as { section: string; castingTime: string };

describe("the table", () => {
  it("has a row for every answer there is, and one for each Reaction spell the app can see set off", () => {
    expect(REACTIONS.map((r) => r.id).sort()).toEqual([...ANSWER_IDS].sort());
    const reactions = (book.ofKind("spell") as unknown as { name: string; castingTime: string }[]).filter((s) => /^reaction/i.test(s.castingTime)).map((s) => s.name);
    expect(reactions.sort()).toEqual(["Counterspell", "Feather Fall", "Hellish Rebuke", "Shield"]);
    // Nobody falls in a way the app knows of.
    expect(reactions.filter((n) => !reactionSpell(n))).toEqual(["Feather Fall"]);
  });

  it("says of each spell what the book says", () => {
    expect(spell("Hellish Rebuke").castingTime).toBe("Reaction, which you take in response to taking damage from a creature that you can see within 60 feet of yourself");
    expect(said(spell("Hellish Rebuke").section)).toContain("The creature that damaged you is momentarily surrounded by");
    expect(spell("Counterspell").castingTime).toBe("Reaction, which you take when you see a creature within 60 feet of yourself casting a spell with Verbal, Somatic, or Material components");
    expect(said(spell("Counterspell").section)).toContain("On a failed save, the spell dissipates with no effect, and the action, Bonus Action, or Reaction used to cast it is wasted. If that spell was cast with a spell slot, the slot isn't expended.");
    for (const id of ["hellish-rebuke", "counterspell", "cutting-words", "storms-thunder"]) expect(REACTIONS.find((r) => r.id === id)!.feet).toBe(60);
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
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): DiceRoll[] => state(storyId).messages.flatMap((m) => (m.kind === "dice" && m.dice ? [m.dice] : []));
  const texts = (storyId: number): string[] => state(storyId).messages.flatMap((m) => (m.kind === "dice" ? [m.text] : []));
  const hp = (storyId: number, who: number): number => state(storyId).rulebook!.standing!.find((x) => x.personId === who)!.standing.hp;
  const offer = (storyId: number) => state(storyId).rulebook!.answer;
  const view = (storyId: number, name: string, who = sam()) => castingView(t.world, storyId).find((c) => c.personId === who)!.spells.find((s) => s.name === name)!;
  const slots = (storyId: number, who = sam()): number[] => castingView(t.world, storyId).find((c) => c.personId === who)!.slots.map((s) => s.left);
  const quiet = { writing: false };
  const plain = { str: 10, dex: 10, con: 10, int: 16, wis: 10, cha: 10 };
  const vitals = (hpMax: number, ac: number, initiative: number) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  // +5 to hit, 1d4 + 2: a 10 on the d20 and a 2 on the die are 15 to hit and 4 damage.
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const casting = (spells: string[], slots = [4, 3, 2], more = {}) => ({ ability: "int", level: 5, slots, pact: null, dc: null, attack: null, spells: spells.map((name) => ({ name, per: 0, asLevel: 0, ...more })) });
  /** Sam with these spells against Walter with those, or with his fists. Sam's turn is first. */
  const brawl = async (mine: object, his: object | null = null, beside: string[] = []): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], casting: mine } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(40, 12, 1), attacks: [fists], ...(his ? { casting: his } : {}) } as never);
    const storyId = await startStory(t, [...beside, "Walter Brask"]);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, ...beside.map((n) => ({ personId: personId(t.world, n), side: "with", surprised: false })), { personId: walter(), side: "against", surprised: false }] }, quiet);
    while (fightNow(t.world, storyId)!.turn !== sam()) next(storyId);
    return storyId;
  };
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play", personId: fightNow(t.world, storyId)!.turn }, quiet);
  /** Walter's turn comes, and the app plays it. */
  const walters = (storyId: number): void => {
    while (fightNow(t.world, storyId)!.turn !== walter()) next(storyId);
    play(storyId);
  };
  const cast = (storyId: number, name: string, targets: number[] = [], more = {}): DiceRoll => castSpell(t.world, storyId, { personId: sam(), spell: name, targets, ...more }, quiet);
  const answer = (storyId: number, id: string, amount?: number, who = sam()): DiceRoll => answerHit(t.world, storyId, { answer: id, personId: who, ...(amount === undefined ? {} : { amount }) }, quiet);
  const refusal = (work: () => unknown): string => {
    try {
      work();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };

  it("Hellish Rebuke is not cast on their own turn, before the action or after it, with a slot, or with nothing rolled", async () => {
    const storyId = await brawl(casting(["Hellish Rebuke", "Fire Bolt"]));
    const why = "Hellish Rebuke is a Reaction: it is cast the moment a creature damages its caster, at that creature, and nothing has just hurt them.";
    expect(refusal(() => cast(storyId, "Hellish Rebuke", [walter()]))).toBe(why);
    cast(storyId, "Fire Bolt", [walter()]);
    const lines = dice(storyId).length;
    expect(refusal(() => cast(storyId, "Hellish Rebuke", [walter()]))).toBe(why);
    expect(refusal(() => cast(storyId, "Hellish Rebuke", [walter()], { plain: true }))).toBe(why);
    expect(refusal(() => cast(storyId, "Hellish Rebuke", [walter()], { again: true }))).toContain("over as soon as it has answered");
    expect(dice(storyId)).toHaveLength(lines);
    expect(slots(storyId)).toEqual([4, 3, 2]);
    expect(view(storyId, "Hellish Rebuke")).toMatchObject({ barred: why, reacts: true });
  });

  it("is offered the moment a hit hurts them, once for each spell slot, and goes at whoever dealt it", async () => {
    const storyId = await brawl(casting(["Hellish Rebuke"]));
    walters(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    // Intelligence 16 and a Proficiency Bonus of 3: 14. 2d10, and a d10 for each level above 1.
    expect(offer(storyId)!.answers).toEqual([1, 2, 3].map((slot) => ({
      id: "hellish-rebuke",
      personId: sam(),
      who: "Sam Calloway",
      name: "Hellish Rebuke",
      would: `The hit stands, and Walter Brask takes ${slot + 1}d10 Fire damage, half with a Dexterity saving throw of 14.`,
      amount: slot,
      paid: `a level ${slot} slot`,
    })));
    const made = answer(storyId, "hellish-rebuke", 2);
    // A 10 fails against 14: three d10, a 2 on each.
    expect(made.cast).toMatchObject({ spell: "Hellish Rebuke", slot: 2, results: [{ targetId: walter(), save: { ability: "dex", success: false } }] });
    expect(made.spends).toMatchObject({ personId: sam(), costs: ["reaction", "slot"] });
    expect(hp(storyId, walter())).toBe(34);
    // The hit stands, and the Reaction is gone: nothing more is offered, and it is not cast again.
    expect(hp(storyId, sam())).toBe(26);
    expect(slots(storyId)).toEqual([4, 2, 2]);
    expect(offer(storyId)).toBeUndefined();
    expect(refusal(() => cast(storyId, "Hellish Rebuke", [walter()]))).toContain("nothing has just hurt them");
    play(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(refusal(() => cast(storyId, "Hellish Rebuke", [walter()]))).toContain("nothing has just hurt them");
  });

  it("is cast free by whoever has it free, and a hit that is taken is past answering", async () => {
    const storyId = await brawl(casting(["Hellish Rebuke"], [0, 0, 0], { free: 1 }));
    walters(storyId);
    expect(offer(storyId)!.answers).toMatchObject([{ id: "hellish-rebuke", amount: 0 }]);
    expect(offer(storyId)!.answers[0]!.paid).toBeUndefined();
    // Taken: the enemy's turn goes on and passes, and it is not theirs on the turn that follows.
    play(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(refusal(() => cast(storyId, "Hellish Rebuke", [walter()], { free: true }))).toContain("nothing has just hurt them");
    walters(storyId);
    expect(answer(storyId, "hellish-rebuke", 0).cast).toMatchObject({ how: "day", spell: "Hellish Rebuke" });
  });

  it("is not for somebody the hit brought down, nor for damage from somebody they cannot see", async () => {
    const storyId = await brawl(casting(["Hellish Rebuke"]));
    changeHitPoints(t.world, storyId, { personId: sam(), action: "damage", amount: 27 }, quiet);
    walters(storyId);
    expect(hp(storyId, sam())).toBe(0);
    expect(offer(storyId)).toBeUndefined();
  });

  it("answers any damage, not only an attack's: an enemy's spell stops the turn as well", async () => {
    const storyId = await brawl(casting(["Hellish Rebuke"]), casting(["Burning Hands"], [2]));
    walters(storyId);
    expect(dice(storyId).at(-1)!.cast).toMatchObject({ spell: "Burning Hands", personId: walter() });
    expect(offer(storyId)).toMatchObject({ spell: "Burning Hands", words: "Walter Brask casts Burning Hands at Sam Calloway: 6 damage to Sam Calloway." });
    expect(offer(storyId)!.answers[0]!.would).toContain("The damage stands, and Walter Brask takes 2d10 Fire damage");
    answer(storyId, "hellish-rebuke", 1);
    expect(hp(storyId, sam())).toBe(24);
    expect(hp(storyId, walter())).toBe(36);
    play(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(dice(storyId).filter((d) => d.cast?.personId === walter())).toHaveLength(1);
  });

  it("damage typed in by hand lets the player say who dealt it, and nobody but whoever hurt them is its target", async () => {
    const storyId = await brawl(casting(["Hellish Rebuke"]), null, ["Sarah"]);
    changeHitPoints(t.world, storyId, { personId: sam(), action: "damage", amount: 3 }, quiet);
    expect(view(storyId, "Hellish Rebuke").way).toMatchObject({ answers: true, at: [walter()], costs: ["reaction", "slot"] });
    expect(refusal(() => cast(storyId, "Hellish Rebuke", [sarah()]))).toBe("Hellish Rebuke is for the creature that damaged Sam Calloway: Walter Brask, and for nobody else.");
    expect(cast(storyId, "Hellish Rebuke").cast!.results.map((r) => r.targetId)).toEqual([walter()]);
    // Their Reaction is used, whatever hurts them next.
    changeHitPoints(t.world, storyId, { personId: sam(), action: "damage", amount: 3 }, quiet);
    expect(refusal(() => cast(storyId, "Hellish Rebuke", [walter()]))).toBe("Sam Calloway has used their Reaction, and Hellish Rebuke takes one.");
  });

  it("outside a fight it waits for damage all the same", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], casting: casting(["Hellish Rebuke"]) } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await startStory(t, ["Walter Brask"]);
    expect(refusal(() => cast(storyId, "Hellish Rebuke", [walter()]))).toContain("nothing has just hurt them");
    attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, quiet);
    expect(cast(storyId, "Hellish Rebuke", [walter()]).cast!.results).toHaveLength(1);
  });

  it("Shield is not cast on their own turn, and answers Magic Missile and a spell's attack roll", async () => {
    const storyId = await brawl(casting(["Shield"]), casting(["Magic Missile"], [1]));
    expect(refusal(() => cast(storyId, "Shield"))).toContain("Shield is a Reaction: it is cast the moment an attack roll hits its caster");
    walters(storyId);
    expect(offer(storyId)).toMatchObject({ spell: "Magic Missile", answers: [{ id: "shield", would: "No dart would do any damage." }] });
    expect(hp(storyId, sam())).toBe(21);
    const again = answer(storyId, "shield");
    expect(again).toMatchObject({ answered: "Shield", cast: { results: [{ sure: { stopped: "their Shield" } }] } });
    expect(hp(storyId, sam())).toBe(30);
    // The missiles were cast once, with one spell slot.
    expect(slots(storyId, walter())).toEqual([0]);
    expect(dice(storyId).filter((d) => d.cast?.personId === walter())).toHaveLength(1);
    expect(offer(storyId)).toBeUndefined();
  });

  it("a spell of several rays is made again on the dice it had, against the higher Armor Class", async () => {
    const storyId = await brawl(casting(["Shield"]), casting(["Scorching Ray"], [0, 1]));
    const falls = [12, 8, 4];
    bookDice.d20 = () => falls.shift() ?? 20;
    walters(storyId);
    // +6: 18, 14 and 10 against 12.
    expect(offer(storyId)!.answers).toMatchObject([{ id: "shield", would: "1 of the 2 that hit would miss." }]);
    const again = answer(storyId, "shield");
    expect(again.cast!.results.map((r) => [r.attack!.dice[0], r.attack!.hit])).toEqual([[12, true], [8, false], [4, false]]);
    expect(hp(storyId, sam())).toBe(26);
  });

  it("Uncanny Dodge halves a spell's attack that hits, as it does any other", async () => {
    const storyId = await brawl(casting([]), casting(["Fire Bolt"], [0]));
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], character: { cls: "class:rogue", level: 5, species: null, background: null, choices: { method: "own", scores: plain, subclass: false } } } as never);
    bookDice.die = () => 5;
    walters(storyId);
    expect(offer(storyId)).toMatchObject({ spell: "Fire Bolt", answers: [{ id: "uncanny-dodge", would: "Its 10 damage would be halved, to 5." }] });
    answer(storyId, "uncanny-dodge");
    expect(hp(storyId, sam())).toBe(25);
  });

  it("Counterspell unmakes an enemy's spell on a failed saving throw: the action is spent and the slot is not", async () => {
    const storyId = await brawl(casting(["Counterspell"]), casting(["Burning Hands"], [2]));
    expect(refusal(() => cast(storyId, "Counterspell", [walter()]))).toContain("Counterspell is a Reaction: it is cast the moment an enemy casts a spell.");
    walters(storyId);
    expect(offer(storyId)!.answers).toEqual([{ id: "counterspell", personId: sam(), who: "Sam Calloway", name: "Counterspell", would: "Walter Brask makes a Constitution saving throw of 14. Failed, Burning Hands comes to nothing." }]);
    answer(storyId, "counterspell");
    expect(hp(storyId, sam())).toBe(30);
    expect(slots(storyId)).toEqual([4, 3, 1]);
    expect(slots(storyId, walter())).toEqual([2]);
    expect(texts(storyId).at(-1)).toBe("Spell. Walter Brask begins to cast Burning Hands, and Sam Calloway's Counterspell unmakes it. Nothing comes of it.");
    expect(dice(storyId).at(-1)!.spends!.costs).toEqual(["magic"]);
    expect(spellLines(t.world, storyId)).not.toContain("What Burning Hands does");
    // The action was wasted: the turn passes with nothing more.
    play(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(hp(storyId, sam())).toBe(30);
  });

  it("a saving throw that succeeds leaves the spell as it was, on the same dice", async () => {
    const storyId = await brawl(casting(["Counterspell"]), casting(["Burning Hands"], [2]));
    walters(storyId);
    bookDice.d20 = () => 19;
    bookDice.die = () => 6;
    const again = answer(storyId, "counterspell");
    expect(again).toMatchObject({ answered: "Counterspell", cast: { spell: "Burning Hands", results: [{ save: { dice: [10] } }] } });
    expect(hp(storyId, sam())).toBe(24);
    expect(slots(storyId, walter())).toEqual([1]);
    expect(offer(storyId)).toBeUndefined();
  });
});
