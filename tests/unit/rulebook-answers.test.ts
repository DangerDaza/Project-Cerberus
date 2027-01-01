// A Reaction that answers a hit (docs/rulebook.md R70): Shield, Uncanny Dodge,
// Deflect Attacks and Cutting Words, offered the moment an enemy's attack
// lands, with the same attack made again and the answer in it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { askedOf, deflects, lessWhy, lessened, shieldWould } from "../../src/shared/rulebook-answers.ts";
import type { DamageRolled } from "../../src/shared/rulebook-attack.ts";
import type { FightEvent } from "../../src/shared/rulebook-fight.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { missing, turnsLeft } from "../../src/shared/rulebook-turn.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { answerHit, answersNow } from "../../src/server/rulebook/answer.ts";
import { inspired } from "../../src/server/rulebook/dice.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow, linesToTakeBack } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, withDice } from "../../src/server/rulebook/light.ts";
import { vitalsNow } from "../../src/server/rulebook/used.ts";
import { useFeature } from "../../src/server/rulebook/uses.ts";
import { giveCondition, removeCondition } from "../../src/server/rules/conditions.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const said = (section: string): string =>
  JSON.stringify(book.section(section)?.section.blocks ?? "")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");

describe("what the book says", () => {
  it("a Reaction answers at once, and what changes damage comes before Resistance", () => {
    expect(said("playing-the-game/actions/reactions")).toContain("A Reaction is an instant response to a trigger of some kind, which can occur on your turn or on someone else's.");
    expect(said("playing-the-game/actions/reactions")).toContain("When you take a Reaction, you can't take another one until the start of your next turn.");
    expect(said("playing-the-game/damage-and-healing/resistance-and-vulnerability/order-of-application")).toContain(
      "Modifiers to damage are applied in the following order: adjustments such as bonuses, penalties, or multipliers are applied first; Resistance is applied second; and Vulnerability is applied third.",
    );
  });

  it("each answer is a Reaction to the hit itself", () => {
    const shield = book.ofKind("spell").find((s) => s.name === "Shield")!;
    expect((shield as { castingTime: string }).castingTime).toBe("Reaction, which you take when you are hit by an attack roll or targeted by the Magic Missile spell");
    expect(said(shield.section)).toContain("Until the start of your next turn, you have a +5 bonus to AC, including against the triggering attack");
    expect(said("classes/rogue/rogue-class-features/level-5-uncanny-dodge")).toContain("When an attacker that you can see hits you with an attack roll, you can take a Reaction to halve the attack's damage against you (round down).");
    expect(said("classes/monk/monk-class-features/level-3-deflect-attacks")).toContain(
      "When an attack roll hits you and its damage includes Bludgeoning, Piercing, or Slashing damage, you can take a Reaction to reduce the attack's total damage against you. The reduction equals 1d10 plus your Dexterity modifier and Monk level.",
    );
    expect(said("classes/bard/bard-subclass-college-of-lore/level-3-cutting-words")).toContain(
      "When a creature that you can see within 60 feet of yourself makes a damage roll or succeeds on an ability check or attack roll, you can take a Reaction to expend one use of your Bardic Inspiration; roll your Bardic Inspiration die, and subtract the number rolled from the creature's roll",
    );
  });
});

describe("what an answer does to a hit", () => {
  const part = (kind: string, total: number): DamageRolled => ({ kind: kind as DamageRolled["kind"], dice: [total], sides: 8, plus: 0, total });

  it("halves the attack's damage, rounded down, before any Resistance", () => {
    const out = lessened([part("Slashing", 6), part("Poison", 3)], { halve: true });
    expect([out.before, out.after]).toEqual([9, 4]);
    expect(out.parts.map((p) => p.total)).toEqual([1, 3]);
    expect(lessWhy({ name: "Uncanny Dodge", halve: true }, out.before, out.after)).toBe("Uncanny Dodge: the attack's 9 damage is halved, to 4.");
  });

  it("takes a number off it, and never below nothing", () => {
    const some = lessened([part("Slashing", 6), part("Poison", 3)], { less: 7 });
    expect(some.parts.map((p) => p.total)).toEqual([0, 2]);
    expect(lessWhy({ name: "Deflect Attacks", less: 7 }, some.before, some.after)).toBe("Deflect Attacks: 7 comes off the attack's 9 damage, which leaves 2.");
    const all = lessened([part("Slashing", 6)], { less: 15 });
    expect([all.after, all.parts[0]!.total]).toEqual([0, 0]);
    expect(lessWhy({ name: "Deflect Attacks", less: 15 }, all.before, all.after)).toBe("Deflect Attacks: 6 comes off the attack's 6 damage, all of it.");
  });

  it("says before it is cast whether Shield would turn the hit", () => {
    expect(shieldWould({ total: 17, ac: 15, rolled20: false })).toEqual({ misses: true, words: "It would miss: 17 against Armor Class 20." });
    expect(shieldWould({ total: 20, ac: 15, rolled20: false })).toEqual({ misses: false, words: "It would still hit: 20 against Armor Class 20." });
    expect(shieldWould({ total: 25, ac: 30, rolled20: true }).misses).toBe(false);
  });

  it("a Monk deflects what has Bludgeoning, Piercing or Slashing in it, and anything from level 13", () => {
    expect(deflects(["Fire", "Slashing"], 3)).toBe(true);
    expect(deflects(["Fire"], 12)).toBe(false);
    expect(deflects(["Fire"], 13)).toBe(true);
  });

  it("keeps of a request only what an attack reads", () => {
    expect(askedOf({ personId: 1, targetId: 2, attack: "Fists", how: "melee", extras: ["sneak-attack", 3], advantage: true, drawn: [[20, 20]], nonsense: { a: 1 } })).toEqual({ personId: 1, targetId: 2, attack: "Fists", how: "melee", extras: ["sneak-attack"], advantage: true });
  });
});

describe("the dice of a piece of work", () => {
  let d20: () => number;
  let die: (sides: number) => number;
  beforeEach(() => {
    d20 = bookDice.d20;
    die = bookDice.die;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
  });

  it("are kept in order, and fall the same way again for as long as the same dice are asked for", () => {
    let n = 0;
    bookDice.d20 = () => ++n;
    bookDice.die = (sides) => sides;
    const work = (): number[] => [bookDice.d20(), bookDice.die(8), bookDice.d20()];
    const first = withDice(work);
    expect(first.out).toEqual([1, 8, 2]);
    expect(first.drawn).toEqual([[20, 1], [8, 8], [20, 2]]);
    // The same work again: the same dice, and nothing fresh is thrown.
    expect(withDice(work, first.drawn).out).toEqual([1, 8, 2]);
    expect(n).toBe(2);
    // Work that asks for another die at some point gets fresh ones from there on.
    const other = withDice(() => [bookDice.d20(), bookDice.die(6), bookDice.d20()], first.drawn);
    expect(other.out).toEqual([1, 6, 3]);
    // And the app's dice are its own again afterwards.
    expect(bookDice.d20()).toBe(4);
  });
});

describe("one spell slot a turn", () => {
  it("is counted turn by turn, so a Reaction in another's turn may spend one", () => {
    expect(said("spells/casting-spells/casting-time/one-spell-with-a-spell-slot-per-turn")).toContain("On a turn, you can expend only one spell slot to cast a spell.");
    const start: FightEvent = { type: "start", fighters: [], round: 1, turn: 1 } as never;
    const turn = (to: number): { fight: FightEvent } => ({ fight: { type: "turn", turn: to, round: 1, skipped: [] } as never });
    const lines = [{ fight: start }, { spends: { personId: 1, costs: ["magic", "slot"] as never } }];
    expect(turnsLeft(lines)(1).slot).toBe(true);
    expect(missing(turnsLeft(lines)(1), false, ["reaction", "slot"])).toContain("one is the most a turn holds");
    expect(turnsLeft([...lines, turn(2)])(1).slot).toBe(false);
    expect(missing(turnsLeft([...lines, turn(2)])(1), false, ["reaction", "slot"])).toBe("");
  });
});

describe("a Goliath's gifts, by the book", () => {
  it("answer damage at once, for the Reaction", () => {
    const text = said("character-origins/character-species/species-descriptions/goliath");
    expect(text).toContain("When you take damage, you can take a Reaction to roll 1d12. Add your Constitution modifier to the number rolled and reduce the damage by that total.");
    expect(text).toContain("When you take damage from a creature within 60 feet of you, you can take a Reaction to deal 1d8 Thunder damage to that creature.");
  });
});

describe("in a fight", () => {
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
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): DiceRoll[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => m.dice!);
  const last = (storyId: number): DiceRoll => dice(storyId).at(-1)!;
  const hp = (storyId: number, who: number): number => state(storyId).rulebook!.standing!.find((x) => x.personId === who)!.standing.hp;
  const offer = (storyId: number) => state(storyId).rulebook!.answer;
  const plain = { str: 10, dex: 10, con: 12, int: 16, wis: 10, cha: 10 };
  const vitals = (hpMax: number, ac: number, initiative: number) => ({ hpMax, ac, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  // +5 to hit, 1d4 + 2: with a 10 on the d20 and a 2 on the die, 15 to hit and 4 damage.
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const torch = { ...fists, name: "Torch", damage: [{ count: 1, sides: 4, plus: 2, kind: "Fire" as const }] };
  const cls = (name: string, level: number, subclass = false) => ({ cls: `class:${name}`, level, species: null, background: null, choices: { method: "own", scores: plain, subclass } });
  const wizard = { ability: "int", level: 5, slots: [4, 3, 2], pact: null, dc: null, attack: null, spells: ["Shield", "Bless", "Magic Missile"].map((name) => ({ name, per: 0, asLevel: 0 })) };
  /** Sam alone against Walter: Sam's turn first, then Walter's. */
  const brawl = async (others: string[] = []): Promise<number> => {
    const storyId = await startStory(t, [...others, "Walter Brask"]);
    await say(storyId, `This comes to blows: against Walter Brask;${others.length > 0 ? ` beside ${others.join(", ")};` : ""} for a brawl in the kitchen.`);
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", ...others, "Walter Brask"]);
    return storyId;
  };
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, { writing: false });
  const play = (storyId: number): void => fightDo(t.world, storyId, { do: "play", personId: fightNow(t.world, storyId)!.turn }, { writing: false });
  const answer = (storyId: number, id: string, who: number): DiceRoll => answerHit(t.world, storyId, { answer: id, personId: who }, { writing: false });
  const refusal = (work: () => unknown): string => {
    try {
      work();
    } catch (err) {
      return (err as Error).message;
    }
    return "";
  };
  const blows = (storyId: number): DiceRoll[] => dice(storyId).filter((d) => d.attack?.personId === walter());
  const give = (who: number, name: string) => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };

  it("Shield: the app stops at the hit, the spell is cast, and the same attack roll misses the higher Armor Class", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], casting: wizard } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    next(storyId);
    play(storyId);
    // Walter's 15 hits Armor Class 12 for 4, and the turn has not passed: Sam is asked.
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    expect(hp(storyId, sam())).toBe(26);
    expect(offer(storyId)).toMatchObject({
      attacker: "Walter Brask",
      target: "Sam Calloway",
      words: "Walter Brask hits Sam Calloway with Fists: 15 against Armor Class 12, for 4 damage.",
      answers: [{ id: "shield", personId: sam(), who: "Sam Calloway", name: "Shield", would: "It would miss: 15 against Armor Class 17." }],
    });

    // Fresh dice would fall otherwise: the attack roll that was seen is the one that stands.
    bookDice.d20 = () => 19;
    const again = answer(storyId, "shield", sam());
    expect(again.attack).toMatchObject({ hit: false, dice: [10], ac: 17 });
    expect(again.answered).toBe("Shield");
    expect(again.book).toBeUndefined();
    expect(hp(storyId, sam())).toBe(30);
    // The casting's own line comes before the attack: a level 1 spell slot and their Reaction.
    const [shield, blow] = dice(storyId).slice(-2);
    expect(shield!.cast).toMatchObject({ spell: "Shield", who: "Sam Calloway", slot: 1 });
    expect(shield!.spends).toMatchObject({ personId: sam(), costs: ["reaction", "slot"] });
    expect(blow!.attack!.personId).toBe(walter());
    expect(castingView(t.world, storyId).find((c) => c.personId === sam())!.slots[0]).toMatchObject({ level: 1, left: 3 });
    // The hit as it first landed is gone from the story, and nothing waits any more.
    expect(blows(storyId)).toHaveLength(1);
    expect(offer(storyId)).toBeUndefined();
    expect(vitalsNow(t.world, storyId, sam()).ac).toBe(17);

    // Asked to play on, Walter has no attack left, and the turn passes. Shield lasts until Sam's turn begins.
    play(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(blows(storyId)).toHaveLength(1);
    expect(vitalsNow(t.world, storyId, sam()).ac).toBe(12);
  });

  /** Sam as a Goliath with one gift, struck at by Walter: 15 to hit and 4 damage. */
  const goliath = async (gift: string, hpMax: number, resist: string[] = []): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: { ...vitals(hpMax, 12, 9), resist, deathSaves: true }, attacks: [fists], character: { ...cls("fighter", 1), species: "species:goliath", born: { gift } } } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    while (fightNow(t.world, storyId)!.turn !== walter()) next(storyId);
    play(storyId);
    return storyId;
  };
  const gifts = (storyId: number): number => state(storyId).rulebook!.uses!.find((u) => u.personId === sam())!.counted.find((c) => c.id === "giant-ancestry")!.left;

  it("Stone's Endurance: 1d12 and the Constitution modifier come off the same hit, before Resistance, even one that brings them down", async () => {
    const storyId = await goliath("stone", 4);
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    expect(hp(storyId, sam())).toBe(0);
    expect(offer(storyId)!.answers).toEqual([{ id: "stones-endurance", personId: sam(), who: "Sam Calloway", name: "Stone's Endurance", would: "1d12 +1 would come off its 4 damage." }]);
    bookDice.d20 = () => 19;
    const again = answer(storyId, "stones-endurance", sam());
    // 2 on the die and 1 for Constitution 12.
    expect(again).toMatchObject({ answered: "Stone's Endurance", attack: { hit: true, dice: [10] } });
    expect(hp(storyId, sam())).toBe(3);
    expect(dice(storyId).at(-2)).toMatchObject({ use: { action: "stones-endurance", answer: { less: 3 } }, spends: { personId: sam(), costs: ["reaction"] } });
    expect(gifts(storyId)).toBe(2);
    expect(offer(storyId)).toBeUndefined();
    play(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    // One Reaction, one blow: nothing is left to press on their own turn.
    expect(state(storyId).rulebook!.uses!.find((u) => u.personId === sam())!.actions.find((a) => a.id === "stones-endurance")!.why).not.toBe("");
  });

  it("Stone's Endurance comes off before Resistance halves the rest", async () => {
    const storyId = await goliath("stone", 20, ["Bludgeoning"]);
    expect(hp(storyId, sam())).toBe(18);
    bookDice.die = () => 1;
    answer(storyId, "stones-endurance", sam());
    // 4, less 1 and 1: 2, and half of it is 1.
    expect(hp(storyId, sam())).toBe(19);
  });

  it("a hit that is taken is past answering: the gift is not there on the turn that follows", async () => {
    const storyId = await goliath("stone", 20);
    play(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(hp(storyId, sam())).toBe(16);
    expect(refusal(() => useFeature(t.world, storyId, { personId: sam(), action: "stones-endurance" }, { writing: false }))).toBe("It answers damage at once, and nothing has just hurt them.");
    expect(gifts(storyId)).toBe(3);
  });

  it("Storm's Thunder: the hit stands, and whoever dealt it takes 1d8 Thunder damage", async () => {
    const storyId = await goliath("storm", 20);
    expect(offer(storyId)!.answers).toEqual([{ id: "storms-thunder", personId: sam(), who: "Sam Calloway", name: "Storm's Thunder", would: "The hit stands, and Walter Brask takes 1d8 Thunder damage." }]);
    const boom = answer(storyId, "storms-thunder", sam());
    expect(boom.use).toMatchObject({ action: "storms-thunder", results: [{ book: { type: "damage", personId: walter(), kind: "Thunder", taken: 2 } }] });
    expect(boom.spends).toMatchObject({ personId: sam(), costs: ["reaction"] });
    expect([hp(storyId, sam()), hp(storyId, walter())]).toEqual([16, 38]);
    expect(blows(storyId)).toHaveLength(1);
    expect(offer(storyId)).toBeUndefined();
    play(storyId);
    expect(blows(storyId)).toHaveLength(1);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
  });

  it("Storm's Thunder is not offered to someone the hit brought down", async () => {
    const storyId = await goliath("storm", 4);
    expect(hp(storyId, sam())).toBe(0);
    expect(offer(storyId)).toBeUndefined();
    expect(gifts(storyId)).toBe(3);
  });

  it("Shield that would not turn the hit says so, and cast all the same the hit stands with the dice it had", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 10, 9), attacks: [fists], casting: wizard } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    next(storyId);
    play(storyId);
    expect(offer(storyId)!.answers[0]!.would).toBe("It would still hit: 15 against Armor Class 15.");
    bookDice.die = () => 4;
    const again = answer(storyId, "shield", sam());
    expect(again.attack).toMatchObject({ hit: true, ac: 15 });
    expect(again.attack!.damage[0]!.dice).toEqual([2]);
    expect(hp(storyId, sam())).toBe(26);
  });

  it("the blow that would have dropped them is answered as they stood before it", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: { ...vitals(4, 12, 9), deathSaves: true }, attacks: [fists], casting: wizard } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    next(storyId);
    play(storyId);
    const standing = () => state(storyId).rulebook!.standing!.find((x) => x.personId === sam())!.standing;
    expect(standing()).toMatchObject({ hp: 0 });
    expect(standing().state).not.toBe("up");
    expect(offer(storyId)!.answers.map((x) => x.id)).toEqual(["shield"]);
    expect(answer(storyId, "shield", sam()).attack!.hit).toBe(false);
    expect(standing()).toMatchObject({ hp: 4, state: "up" });
  });

  it("with no answer given the fight goes on: asked to play again, the app makes the attacks the turn has left", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], casting: wizard } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(40, 12, 1), attacks: [fists], character: cls("fighter", 5) } as never);
    const storyId = await brawl();
    next(storyId);
    play(storyId);
    const first = offer(storyId)!.messageId;
    expect(blows(storyId)).toHaveLength(1);
    // The hit is taken. The second attack of the Attack action lands too, and waits in its turn.
    play(storyId);
    expect(blows(storyId)).toHaveLength(2);
    expect(offer(storyId)!.messageId).not.toBe(first);
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    play(storyId);
    expect(blows(storyId)).toHaveLength(2);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(hp(storyId, sam())).toBe(22);
  });

  it("a Multiattack stopped at a hit goes on with what it still holds, and never begins a second one", async () => {
    const claw = { ...fists, name: "Claw" };
    const bite = { ...fists, name: "Bite", damage: [{ count: 1, sides: 8, plus: 2, kind: "Piercing" as const }] };
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(60, 12, 9), attacks: [fists], casting: wizard } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [claw, bite, { ...claw, name: "Kick" }], multiattack: "The beast makes one Bite attack and two Claw attacks." } as never);
    const storyId = await brawl();
    next(storyId);
    const made = (): string[] => blows(storyId).map((d) => d.attack!.name);
    // Each hit waits, and each time the app is asked to go on it makes the next of the same Multiattack.
    play(storyId);
    expect(made()).toEqual(["Bite"]);
    play(storyId);
    expect(made()).toEqual(["Bite", "Claw"]);
    play(storyId);
    expect(made()).toEqual(["Bite", "Claw", "Claw"]);
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    play(storyId);
    expect(made()).toEqual(["Bite", "Claw", "Claw"]);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());

    // Round two: Shield answers the Bite, which is still the Multiattack's one Bite, and the two Claws miss the higher Armor Class without a stop.
    next(storyId);
    play(storyId);
    expect(answer(storyId, "shield", sam()).attack).toMatchObject({ name: "Bite", hit: false });
    play(storyId);
    expect(made().slice(3)).toEqual(["Bite", "Claw", "Claw"]);
    expect(blows(storyId).slice(3).map((d) => d.attack!.hit)).toEqual([false, false, false]);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
  });

  it("an Opportunity Attack is not answered: it lands in the middle of a move that was told", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], casting: wizard } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    next(storyId);
    expect(attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, { writing: false, chance: "An Opportunity Attack, as Sam Calloway leaves their reach." }).attack!.hit).toBe(true);
    expect(answersNow(t.world, storyId)).toBeNull();
    expect(offer(storyId)).toBeUndefined();
  });

  it("a spell slot spent on their own turn leaves Shield free in the next one's, and Concentration lost to the hit is kept when it misses after all", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], casting: wizard } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    castSpell(t.world, storyId, { personId: sam(), spell: "Bless", targets: [sam()] }, { writing: false });
    next(storyId);
    // The attack roll is a 10, and the saving throw to keep Bless a 2.
    const falls = [10, 2];
    bookDice.d20 = () => falls.shift() ?? 10;
    play(storyId);
    expect(last(storyId).held).toMatchObject({ spell: "Bless", kept: false });
    expect(castingView(t.world, storyId).find((c) => c.personId === sam())!.holding).toBe("");
    expect(offer(storyId)!.answers.map((x) => x.id)).toEqual(["shield"]);
    const again = answer(storyId, "shield", sam());
    expect(again.attack!.hit).toBe(false);
    expect(again.held).toBeUndefined();
    expect(castingView(t.world, storyId).find((c) => c.personId === sam())!.holding).toBe("Bless");
  });

  it("Uncanny Dodge halves the hit's damage, and with their Reaction spent the next hit is not theirs to answer", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], character: cls("rogue", 5) } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(40, 12, 1), attacks: [fists], character: cls("fighter", 5) } as never);
    const storyId = await brawl();
    next(storyId);
    play(storyId);
    expect(offer(storyId)!.answers).toEqual([{ id: "uncanny-dodge", personId: sam(), who: "Sam Calloway", name: "Uncanny Dodge", would: "Its 4 damage would be halved, to 2." }]);
    const again = answer(storyId, "uncanny-dodge", sam());
    expect(again.attack!.hit).toBe(true);
    expect(again.book).toMatchObject({ type: "damage", amount: 2, taken: 2 });
    expect(again.attack!.because).toContain("Uncanny Dodge: the attack's 4 damage is halved, to 2.");
    expect(again.answered).toBe("Uncanny Dodge");
    expect(hp(storyId, sam())).toBe(28);
    const used = dice(storyId).at(-2)!;
    expect(used.use).toMatchObject({ action: "uncanny-dodge", answer: { halve: true } });
    expect(used.use!.results ?? []).toEqual([]);
    expect(used.spends).toMatchObject({ personId: sam(), costs: ["reaction"] });
    // The second attack hits as well; nobody has an answer left, so the app does not stop for it.
    play(storyId);
    expect(blows(storyId)).toHaveLength(2);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(hp(storyId, sam())).toBe(24);
  });

  it("Uncanny Dodge is for an attacker they can see: not when they are Blinded, and not against someone Invisible", async () => {
    expect(said("rules-glossary/rules-definitions/blinded-condition")).toContain("You can't see");
    expect(said("rules-glossary/rules-definitions/invisible-condition")).toContain("You aren't affected by any effect that requires its target to be seen");
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], character: cls("rogue", 5) } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    const blinded = give(sam(), "Blinded");
    next(storyId);
    play(storyId);
    expect(blows(storyId).at(-1)!.attack!.hit).toBe(true);
    expect(offer(storyId)).toBeUndefined();
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    // Sam sees again, and Walter cannot be seen.
    expect(removeCondition(t.world.rules.open, blinded!.id)).toBe(true);
    give(walter(), "Invisible");
    next(storyId);
    play(storyId);
    expect(blows(storyId).at(-1)!.attack!.hit).toBe(true);
    expect(offer(storyId)).toBeUndefined();
  });

  it("Deflect Attacks takes 1d10 and more off a blow, and is not offered against fire before level 13", async () => {
    const quick = { ...plain, dex: 16 };
    setSheet(t.world, sam(), { scores: quick, proficiency: 2, vitals: vitals(30, 12, 9), attacks: [fists], character: { ...cls("monk", 3), choices: { method: "own", scores: quick, subclass: false } } } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    next(storyId);
    play(storyId);
    expect(offer(storyId)!.answers).toEqual([{ id: "deflect-attacks", personId: sam(), who: "Sam Calloway", name: "Deflect Attacks", would: "1d10 +6 would come off its 4 damage." }]);
    // 1d10 comes up 2, with 3 for Dexterity and 3 for their level: 8 off a blow of 4.
    const again = answer(storyId, "deflect-attacks", sam());
    expect(again.attack!.because).toContain("Deflect Attacks: 4 comes off the attack's 4 damage, all of it.");
    expect(hp(storyId, sam())).toBe(30);
    expect(dice(storyId).at(-2)!.use).toMatchObject({ action: "deflect-attacks", dice: [2], total: 8, answer: { less: 8 } });

    // Fire is not theirs to deflect yet. Walter's turn passes, then Sam's.
    next(storyId);
    next(storyId);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [torch] } as never);
    play(storyId);
    expect(last(storyId).fight?.type).toBe("turn");
    expect(blows(storyId).at(-1)!.attack).toMatchObject({ name: "Torch", hit: true });
    expect(offer(storyId)).toBeUndefined();
  });

  it("a Bard beside them takes a die off the attack roll with Cutting Words, and it misses after all", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 2, vitals: vitals(30, 12, 9), attacks: [fists] } as never);
    setSheet(t.world, sarah(), { scores: { ...plain, cha: 16 }, proficiency: 2, vitals: vitals(30, 18, 5), attacks: [fists], character: cls("bard", 3, true) } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl(["Sarah"]);
    // Sam strikes Walter, so it is Sam he goes for.
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false });
    next(storyId);
    next(storyId);
    play(storyId);
    expect(blows(storyId).at(-1)!.attack).toMatchObject({ hit: true, targetId: sam() });
    expect(offer(storyId)!.answers).toEqual([{ id: "cutting-words", personId: sarah(), who: "Sarah", name: "Cutting Words", would: "A d6 would come off the attack roll of 15, which needs 12." }]);
    bookDice.die = () => 4;
    const again = answer(storyId, "cutting-words", sarah());
    expect(again.attack).toMatchObject({ hit: false, dice: [10] });
    expect(again.total).toBe(11);
    expect(again.attack!.because).toContain("Cutting Words: 4 comes off the attack roll.");
    const used = dice(storyId).at(-2)!;
    expect(used.use).toMatchObject({ action: "cutting-words", who: "Sarah", dice: [4], answer: { off: 4 }, spent: [{ id: "bardic-inspiration", by: 1 }] });
    expect(used.spends).toMatchObject({ personId: sarah(), costs: ["reaction"] });
    expect(hp(storyId, sam())).toBe(30);
  });

  it("nothing waits for a miss, for the player's own blow, outside a fight, or once anything else has happened", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 18, 9), attacks: [fists], casting: wizard } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists], casting: { ...wizard, spells: [{ name: "Shield", per: 0, asLevel: 0 }] } } as never);
    const storyId = await brawl();
    // Sam's own hit on Walter, who has Shield too: the app casts it for him there and then (R230), and nobody is asked.
    expect(attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, { writing: false }).attack!).toMatchObject({ hit: false, ac: 17 });
    expect(answersNow(t.world, storyId)).toBeNull();
    next(storyId);
    // Walter's 15 misses Armor Class 18: the turn passes in one go.
    play(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
    expect(offer(storyId)).toBeUndefined();
    expect(refusal(() => answer(storyId, "shield", sam()))).toBe("There is no hit to answer. A Reaction to a hit is taken at once, before anything else happens.");
  });

  it("a die thrown again with Heroic Inspiration stays thrown again, and spent, when the hit is then answered", async () => {
    const human = { ...cls("wizard", 5), species: "species:human" };
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], casting: wizard, character: human } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    // Sam holds Bless, so a hit asks them for a saving throw of their own, in the attack's line.
    castSpell(t.world, storyId, { personId: sam(), spell: "Bless", targets: [sam()] }, { writing: false });
    next(storyId);
    play(storyId);
    expect(offer(storyId)!.answers.map((x) => x.id)).toEqual(["shield"]);
    expect(last(storyId).held).toMatchObject({ kept: true });
    expect(inspired(t.world, storyId, sam())).toBe(true);
    const [mine] = inspireView(t.world, storyId);
    const d20 = mine!.dice.find((d) => d.sides === 20)!;
    expect(d20.n).toBe(10);

    // Thrown again, their saving throw fails. The attack roll is the one that was seen, and the hit still waits.
    bookDice.d20 = () => 3;
    throwAgain(t.world, storyId, { messageId: mine!.messageId, at: d20.at }, { writing: false });
    expect(last(storyId)).toMatchObject({ total: 15, attack: { hit: true }, held: { kept: false }, inspired: { personId: sam(), was: 10, now: 3 } });
    // The line made again keeps every die it was made of, the attacker's first, though none of them was thrown now but one.
    expect(last(storyId).again!.drawn[0]).toEqual([20, 10]);
    expect(last(storyId).again!.drawn).toContainEqual([20, 3]);
    expect(inspired(t.world, storyId, sam())).toBe(false);
    expect(offer(storyId)!.answers.map((x) => x.id)).toEqual(["shield"]);

    // Shield: the same attack roll against the higher Armor Class. A fresh die would be a 20 and hit regardless.
    bookDice.d20 = () => 20;
    const again = answer(storyId, "shield", sam());
    expect(again).toMatchObject({ total: 15, answered: "Shield", attack: { hit: false }, inspired: { personId: sam(), was: 10, now: 3 } });
    expect(hp(storyId, sam())).toBe(30);
    // The Heroic Inspiration is still spent and still said, and nothing of an answered attack is thrown again.
    expect(inspired(t.world, storyId, sam())).toBe(false);
    expect(state(storyId).messages.filter((m) => m.kind === "dice").at(-1)!.text).toContain("Heroic Inspiration: Sam Calloway threw one die again, a 10 on the d20 that became a 3.");
    expect(again.tape).toBeUndefined();
    expect(inspireView(t.world, storyId)).toEqual([]);
  });

  it("an answer nobody has is refused, and one the book refuses after all leaves the hit as it was", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], casting: wizard, character: cls("barbarian", 5) } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    next(storyId);
    play(storyId);
    const waiting = offer(storyId)!;
    expect(waiting.answers.map((x) => x.id)).toEqual(["shield"]);
    expect(refusal(() => answer(storyId, "uncanny-dodge", sam()))).toBe("That is not an answer anybody has to this hit.");
    expect(offer(storyId)!.messageId).toBe(waiting.messageId);
    expect(last(storyId).attack).toMatchObject({ hit: true, personId: walter() });
  });

  it("no spell is cast in a Rage, so none is offered in one", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], casting: wizard, character: cls("barbarian", 5) } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    useFeature(t.world, storyId, { personId: sam(), action: "rage" }, { writing: false });
    next(storyId);
    play(storyId);
    expect(blows(storyId).at(-1)!.attack!.hit).toBe(true);
    expect(offer(storyId)).toBeUndefined();
    expect(fightNow(t.world, storyId)!.turn).toBe(sam());
  });

  it("taking it back takes the answer and the attack off together, and the enemy's turn is played anew", async () => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(30, 12, 9), attacks: [fists], casting: wizard } as never);
    setSheet(t.world, walter(), { scores: plain, vitals: vitals(40, 12, 1), attacks: [fists] } as never);
    const storyId = await brawl();
    next(storyId);
    play(storyId);
    answer(storyId, "shield", sam());
    expect(linesToTakeBack(t.world, storyId)).toBe(2);
    t.play.takeBackInFight(t.world, storyId);
    expect(blows(storyId)).toHaveLength(0);
    expect(castingView(t.world, storyId).find((c) => c.personId === sam())!.slots[0]).toMatchObject({ level: 1, left: 4 });
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    play(storyId);
    expect(offer(storyId)!.answers[0]!.id).toBe("shield");
  });
});
