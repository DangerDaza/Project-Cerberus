// A Warlock's familiar that attacks (docs/rulebook.md R92): Pact of the Chain gives up one of the Warlock's attacks for
// one of the familiar's, and Investment of the Chain Master gives it more. Each rule is held against its own sentence
// in the rule book, then played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { ANSWER_IDS } from "../../src/shared/rulebook-answers.ts";
import { CLASS_NOTES } from "../../src/shared/rulebook-classes.ts";
import { CHAIN_DAMAGE, CHAIN_KINDS, CHAIN_RESISTANCE, FIND_FAMILIAR, QUICK_ATTACK, castAgain, chainCost, chainKind, chainTicks, chainTurns, chainWhy, hasInvestment, isChainTick, isInvested, readFamiliar } from "../../src/shared/rulebook-familiar.ts";
import { INVOCATIONS } from "../../src/shared/rulebook-picks.ts";
import { turnsLeft } from "../../src/shared/rulebook-turn.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { answerHit } from "../../src/server/rulebook/answer.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { familiarOf } from "../../src/server/rulebook/familiar.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string =>
  blocksOf(id)
    .map((b) => ("text" in b ? b.text : ""))
    .join(" ")
    .replace(/\u2019/g, "'")
    .replace(/\u2013/g, "-")
    .replace(/\*/g, "");

const CHAIN = "classes/warlock/eldritch-invocation-options/pact-of-the-chain";
const INVESTMENT = "classes/warlock/eldritch-invocation-options/investment-of-the-chain-master";
const chained = { cls: "class:warlock", picks: { invocations: ["pact-of-the-chain"] } };
const master = { cls: "class:warlock", picks: { invocations: ["pact-of-the-chain", "investment-of-the-chain-master"] } };
/** A turn with everything in it, and one with the action begun and one attack of it left. */
const fresh = { actions: 1, attacks: 0, bonus: true, reaction: true };
const begun = { actions: 0, attacks: 1, bonus: true, reaction: true };
const spent = { actions: 0, attacks: 0, bonus: true, reaction: true };
const who = { personId: 7, name: "The imp", holder: "Sam", invested: false, quick: false, attacks: 1 };

describe("the book's words", () => {
  it("give a Warlock's familiar one attack in place of one of theirs, with its Reaction", () => {
    expect(words(CHAIN)).toContain("Additionally, when you take the Attack action, you can forgo one of your own attacks to allow your familiar to make one attack of its own with its Reaction.");
    // The Attack action begins with it when nothing of it is begun: one attack of theirs is gone, and its Reaction.
    expect(chainCost({ left: fresh, mine: true }, fresh, { ...who, attacks: 2 })).toEqual({ costs: ["attack"], attacks: 2, to: { personId: 7, reaction: true } });
    expect(chainCost({ left: begun, mine: true }, fresh, who)).toEqual({ costs: ["attack"], to: { personId: 7, reaction: true } });
    // "when you take the Attack action": in their own turn, with an attack left, and with a Reaction of its own.
    expect(chainCost({ left: fresh, mine: false }, fresh, who)).toEqual({ problem: "The imp attacks only in Sam's own turn, in place of one of their attacks." });
    expect(chainCost({ left: spent, mine: true }, fresh, who)).toEqual({ problem: "There is no attack left in Sam's turn to give up for it." });
    expect(chainCost({ left: fresh, mine: true }, { ...fresh, reaction: false }, who)).toEqual({ problem: "The imp's Reaction is used until its next turn begins." });
    // A familiar that is in no fight has no turn to count.
    expect(chainCost({ left: fresh, mine: true }, null, who)).toMatchObject({ costs: ["attack"] });
  });

  it("count that attack in the Warlock's turn, and the Reaction in the familiar's", () => {
    const start = { fight: { type: "start" as const, fighters: [] } } as never;
    const line = { spends: { personId: 1, costs: ["attack" as const], attacks: 2, to: { personId: 7, reaction: true as const } }, attack: { personId: 7, targetId: 3, name: "Sting" } };
    const left = turnsLeft([start, line]);
    expect(left(1)).toMatchObject({ actions: 0, attacks: 1, bonus: true, reaction: true });
    expect(left(7)).toMatchObject({ actions: 1, bonus: true, reaction: false });
    // It was no attack of the Warlock's own: what they attacked last, and with what, is as it was.
    expect(left(1).last).toBeNull();
    expect(left(1).shot).toEqual([]);
  });

  it("give more to a familiar called with Investment of the Chain Master", () => {
    const says = words(INVESTMENT);
    expect(says).toContain("Prerequisite: Level 5+ Warlock, Pact of the Chain Invocation");
    expect(says).toContain("When you cast Find Familiar, you infuse the summoned familiar with a measure of your eldritch power, granting the creature the following benefits.");
    expect(INVOCATIONS.find((i) => i.id === "investment-of-the-chain-master")).toMatchObject({ from: 5, needs: "pact-of-the-chain" });
    expect(hasInvestment(master)).toBe(true);
    expect(hasInvestment(chained)).toBe(false);
    expect(hasInvestment({ cls: "class:warlock", picks: { invocations: ["investment-of-the-chain-master"] } })).toBe(false);
    // "When you cast Find Familiar": the familiar has it from a casting made with the invocation, which its sheet says.
    expect(isInvested(master, { invested: true })).toBe(true);
    expect(isInvested(master, {})).toBe(false);
    expect(isInvested(chained, { invested: true })).toBe(false);
    expect(readFamiliar({ of: 3, form: "creature:imp", invested: true })).toEqual({ of: 3, form: "creature:imp", invested: true });
    expect(readFamiliar({ of: 3, form: "creature:imp", invested: "yes" })).toEqual({ of: 3, form: "creature:imp" });
    expect(castAgain("Sam", "The imp")).toBe("The imp was called before Sam had Investment of the Chain Master. It has what the invocation gives once Find Familiar is cast again.");
  });

  it("make a Quick Attack cost the Warlock's Bonus Action and none of their attacks", () => {
    expect(words(INVESTMENT)).toContain("Quick Attack. As a Bonus Action, you can command the familiar to take the Attack action.");
    const quick = { ...who, invested: true, quick: true };
    expect(chainCost({ left: spent, mine: true }, { ...fresh, reaction: false }, quick)).toEqual({ costs: ["bonus"] });
    expect(chainCost({ left: { ...fresh, bonus: false }, mine: true }, fresh, quick)).toEqual({ problem: "Sam's Bonus Action is used this turn." });
    expect(chainCost({ left: fresh, mine: true }, fresh, { ...quick, invested: false })).toEqual({ problem: "Sam has no Investment of the Chain Master to command it with." });
    expect(chainCost({ left: fresh, mine: false }, fresh, quick)).toMatchObject({ problem: expect.stringContaining("only in Sam's own turn") });
    // The tick is there in a fight while the Bonus Action is, and is ticked from the start when no attack is left to give up.
    const scene = { fighting: true, bonus: true, attack: true, kinds: ["Poison"] };
    expect(chainTicks(master, { invested: true }, scene)).toEqual([{ id: QUICK_ATTACK, name: "Quick Attack", says: expect.stringContaining("Bonus Action"), start: false }]);
    expect(chainTicks(master, { invested: true }, { ...scene, attack: false })[0]).toMatchObject({ id: QUICK_ATTACK, start: true });
    expect(chainTicks(master, { invested: true }, { ...scene, bonus: false })).toEqual([]);
    expect(chainTicks(master, { invested: true }, { ...scene, fighting: false })).toEqual([]);
    expect(chainTicks(master, {}, scene)).toEqual([]);
    expect(chainTicks(chained, { invested: true }, scene)).toEqual([]);
    // Why the fight's screen cannot offer the attack: only when neither way is open.
    const o = { name: "The imp", holder: "Sam", attacks: 1 };
    expect(chainWhy(spent, fresh, { ...o, invested: false })).toBe("There is no attack left in Sam's turn to give up for it.");
    expect(chainWhy(spent, fresh, { ...o, invested: true })).toBe("");
    expect(chainWhy({ ...spent, bonus: false }, fresh, { ...o, invested: true })).toBe("There is no attack left in Sam's turn to give up for it.");
    expect(chainWhy(fresh, fresh, { ...o, invested: false })).toBe("");
  });

  it("let the familiar's Bludgeoning, Piercing or Slashing damage be Necrotic or Radiant", () => {
    expect(words(INVESTMENT)).toContain("Necrotic or Radiant Damage. Whenever the familiar deals Bludgeoning, Piercing, or Slashing damage, you can make it deal Necrotic or Radiant damage instead.");
    expect(CHAIN_KINDS).toEqual(["Necrotic", "Radiant"]);
    expect(["Bludgeoning", "Piercing", "Slashing"].every(chainTurns)).toBe(true);
    expect(["Poison", "Fire", "Radiant", ""].some(chainTurns)).toBe(false);
    const tick = chainTicks(master, { invested: true }, { fighting: false, bonus: true, attack: true, kinds: ["Piercing", "Poison"] });
    expect(tick).toEqual([{ id: CHAIN_DAMAGE, name: "Necrotic or Radiant", says: expect.any(String), start: false, kinds: CHAIN_KINDS }]);
    expect(chainTicks(master, { invested: true }, { fighting: false, bonus: true, attack: true, kinds: ["Poison"] })).toEqual([]);
    expect(chainKind(["chain-damage:Radiant"])).toBe("Radiant");
    expect(chainKind(["chain-damage:Necrotic", "quick-attack"])).toBe("Necrotic");
    expect(chainKind(["chain-damage"])).toBe("Necrotic");
    expect(chainKind(["chain-damage:Fire"])).toBe("Necrotic");
    expect(chainKind(["quick-attack"])).toBeUndefined();
    expect(["quick-attack", "chain-damage", "chain-damage:Radiant"].every(isChainTick)).toBe(true);
    expect(["sneak-attack", "chain", "quick"].some(isChainTick)).toBe(false);
  });

  it("give the familiar Resistance for the Warlock's Reaction, and change no number for its save DC or its flying", () => {
    const says = words(INVESTMENT);
    expect(says).toContain("Resistance. When the familiar takes damage, you can take a Reaction to grant it Resistance against that damage.");
    expect(ANSWER_IDS).toContain(CHAIN_RESISTANCE);
    // The two the app has no number for: no attack of any form asks for a saving throw, and a sheet has one Speed.
    expect(says).toContain("Your Save DC. If the familiar forces a creature to make a saving throw, it uses your spell save DC.");
    expect(says).toContain("Aerial or Aquatic. The familiar gains either a Fly Speed or a Swim Speed (your choice) of 40 feet.");
  });

  it("say on the sheet that the app plays all of it", () => {
    const note = CLASS_NOTES.warlock.own.find((f) => f.name === "Eldritch Invocations")!;
    expect(note.does).toContain("its attack is offered in their turn in a fight, in place of one of theirs; Investment of the Chain Master's Quick Attack and its Necrotic or Radiant damage are ticks beside that attack, and its Resistance is offered when the familiar is hit.");
    // Nothing of a Warlock's invocations is left to the player (docs/rulebook.md R93).
    expect(note.ways).not.toContain("yours");
    expect(INVOCATIONS.find((i) => i.id === "pact-of-the-chain")!.does).toBe("Find Familiar as a Magic action without a spell slot, with special forms to choose from at its casting. In their turn the familiar makes one attack in place of one of theirs, with its Reaction.");
    expect(INVOCATIONS.find((i) => i.id === "investment-of-the-chain-master")!.does).toBe("A familiar called with it attacks for their Bonus Action, deals Necrotic or Radiant damage in place of Bludgeoning, Piercing or Slashing when they say so, and has Resistance against a hit for their Reaction.");
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: typeof bookDice.d20;
  let die: typeof bookDice.die;
  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): DiceRoll[] => state(storyId).messages.flatMap((m) => (m.dice ? [m.dice] : []));
  const hp = (storyId: number, id: number): number => state(storyId).rulebook!.standing!.find((x) => x.personId === id)!.standing.hp;
  const offer = (storyId: number) => state(storyId).rulebook!.answer;
  const SCORES = { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 16 };
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  /** Sam, a Warlock with Pact of the Chain, and at level 5 with Investment of the Chain Master as well. */
  const warlock = (level: 3 | 5, more: string[] = []): void => {
    const picks = { invocations: ["pact-of-the-chain", "agonizing-blast", ...(level === 5 ? ["investment-of-the-chain-master"] : []), ...more] };
    setSheet(t.world, sam(), {
      remade: true,
      scores: SCORES,
      proficiency: level === 5 ? 3 : 2,
      vitals: vitals(30, 9),
      attacks: [fists],
      casting: { ability: "cha", level, slots: [], pact: { count: 2, level: level === 5 ? 3 : 2 }, spells: [{ name: "Eldritch Blast" }, { name: "Hex" }, { name: FIND_FAMILIAR, per: -1 }] },
      character: { cls: "class:warlock", level, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks, cantrips: ["Eldritch Blast"], spells: ["Hex"] } },
    } as never);
    setSheet(t.world, sarah(), { vitals: vitals(40, 5), attacks: [fists] });
    setSheet(t.world, walter(), { vitals: vitals(400, 1), attacks: [fists] });
  };
  const calm = (): Promise<number> => startStory(t, ["Sarah", "Walter Brask"]);
  const call = (storyId: number, form: string) => castSpell(t.world, storyId, { personId: sam(), spell: FIND_FAMILIAR, choice: form }, quiet);
  const mine = () => familiarOf(t.world, sam()) ?? fail("Sam has no familiar.");
  const brawl = async (storyId: number): Promise<void> => {
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    offMap(t.world, storyId);
  };
  const turnTo = (storyId: number, id: number): void => {
    for (let n = 0; n < 8 && fightNow(t.world, storyId)!.turn !== id; n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(fightNow(t.world, storyId)!.turn).toBe(id);
  };
  const sting = (storyId: number, extras: string[] = []): DiceRoll => attackWith(t.world, storyId, { personId: mine().personId, targetId: walter(), attack: "Sting", extras }, quiet);
  const left = (storyId: number, id: number) => turnLeftNow(t.world, storyId, id)!.left;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 10;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  it("lets a Chain Warlock's familiar attack outside a fight, with nothing counted", async () => {
    warlock(3);
    const storyId = await calm();
    call(storyId, "Imp");
    const blow = sting(storyId);
    expect(blow.attack).toMatchObject({ personId: mine().personId, targetId: walter(), name: "Sting", hit: true });
    expect(blow.attack!.because).toContain("Pact of the Chain: Sam Calloway's familiar attacks in place of one of Sam Calloway's attacks.");
    expect(blow.spends).toBeUndefined();
    // A Quick Attack is a Bonus Action, and there are turns only in a fight.
    expect(() => sting(storyId, ["quick-attack"])).toThrow("A Quick Attack takes a Bonus Action, and there are turns only in a fight.");
  });

  it("charges the attack to the Warlock's turn and the familiar's Reaction, once", async () => {
    warlock(3);
    const storyId = await calm();
    call(storyId, "Imp");
    const imp = mine().personId;
    await brawl(storyId);
    turnTo(storyId, sam());
    const blow = sting(storyId);
    expect(blow.spends).toEqual({ personId: sam(), costs: ["attack"], attacks: 1, to: { personId: imp, reaction: true } });
    expect(blow.attack!.because).toContain("Pact of the Chain: Sam Calloway's familiar attacks in place of one of Sam Calloway's attacks, with its Reaction.");
    // The Imp's Sting: 1d6 + 3 Piercing and 2d6 Poison, as its stat block has it.
    expect(blow.attack!.damage.map((d) => [d.kind, d.total])).toEqual([["Piercing", 7], ["Poison", 8]]);
    expect(left(storyId, sam())).toMatchObject({ actions: 0, attacks: 0, bonus: true, reaction: true });
    expect(left(storyId, imp)).toMatchObject({ actions: 1, reaction: false });
    // Sam's one attack is given up: neither of them attacks again this turn.
    expect(() => sting(storyId)).toThrow("There is no attack left in Sam Calloway's turn to give up for it.");
    expect(() => attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Fists" }, quiet)).toThrow();
    // Without the invocation there is no Quick Attack to make instead.
    expect(() => sting(storyId, ["quick-attack"])).toThrow("Sam Calloway has no Investment of the Chain Master to command it with.");
    // In its own turn, and in anyone else's, it makes no attack: the attack is one of the Warlock's.
    turnTo(storyId, imp);
    expect(() => sting(storyId)).toThrow("Sam Calloway's familiar attacks only in Sam Calloway's own turn, in place of one of their attacks.");
    expect(left(storyId, imp).reaction).toBe(true);
    // Nor a blow outside a turn.
    expect(() => attackWith(t.world, storyId, { personId: imp, targetId: walter(), attack: "Sting", back: true }, quiet)).toThrow("makes no attack: a familiar can't attack");
  });

  it("refuses the attack when the Warlock is down or not there", async () => {
    warlock(3);
    const storyId = await calm();
    call(storyId, "Imp");
    const imp = mine().personId;
    attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, quiet);
    expect(hp(storyId, sam())).toBe(24);
    setSheet(t.world, walter(), { vitals: vitals(400, 1), attacks: [{ ...fists, damage: [{ count: 1, sides: 4, plus: 40, kind: "Bludgeoning" as const }] }] });
    attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Fists" }, quiet);
    expect(hp(storyId, sam())).toBe(0);
    expect(() => attackWith(t.world, storyId, { personId: imp, targetId: walter(), attack: "Sting" }, quiet)).toThrow("Sam Calloway is down, and gives no attack up for a familiar.");
  });

  it("makes a Quick Attack for the Bonus Action, and both ways in one turn", async () => {
    warlock(5);
    const storyId = await calm();
    call(storyId, "Imp");
    const imp = mine().personId;
    expect(sheetOf(t.world, imp).familiar).toEqual({ of: sam(), form: "creature:imp", invested: true });
    await brawl(storyId);
    turnTo(storyId, sam());
    const quick = sting(storyId, ["quick-attack"]);
    expect(quick.spends).toEqual({ personId: sam(), costs: ["bonus"] });
    expect(quick.attack!.because).toContain("Quick Attack: Sam Calloway's familiar attacks on Sam Calloway's word, for their Bonus Action.");
    expect(left(storyId, sam())).toMatchObject({ actions: 1, attacks: 0, bonus: false });
    expect(left(storyId, imp).reaction).toBe(true);
    // The attack given up is still there to give.
    const given = sting(storyId);
    expect(given.spends).toMatchObject({ personId: sam(), costs: ["attack"], to: { personId: imp, reaction: true } });
    expect(() => sting(storyId, ["quick-attack"])).toThrow("Sam Calloway's Bonus Action is used this turn.");
    expect(() => sting(storyId)).toThrow("There is no attack left in Sam Calloway's turn to give up for it.");
  });

  it("deals the familiar's Piercing damage as Radiant when ticked, and leaves its Poison", async () => {
    warlock(5);
    const storyId = await calm();
    call(storyId, "Imp");
    const blow = sting(storyId, ["chain-damage:Radiant"]);
    expect(blow.attack!.damage.map((d) => [d.kind, d.total])).toEqual([["Radiant", 7], ["Poison", 8]]);
    expect(blow.attack!.because).toContain("Investment of the Chain Master: its damage is dealt as Radiant.");
    const dark = sting(storyId, ["chain-damage"]);
    expect(dark.attack!.damage.map((d) => d.kind)).toEqual(["Necrotic", "Poison"]);
    // Unticked it is what the stat block says.
    expect(sting(storyId).attack!.damage.map((d) => d.kind)).toEqual(["Piercing", "Poison"]);
  });

  it("holds the invocation's benefits to a familiar called with it", async () => {
    warlock(3);
    const storyId = await calm();
    call(storyId, "Imp");
    const imp = mine().personId;
    expect(sheetOf(t.world, imp).familiar).toEqual({ of: sam(), form: "creature:imp" });
    // The invocation comes with level 5: the familiar that is here was called before it.
    warlock(5);
    const again = "Sam Calloway's familiar was called before Sam Calloway had Investment of the Chain Master. It has what the invocation gives once Find Familiar is cast again.";
    expect(() => sting(storyId, ["chain-damage:Radiant"])).toThrow(again);
    expect(usesView(t.world, storyId).find((u) => u.personId === sam())!.actions.find((a) => a.id === CHAIN_RESISTANCE)).toMatchObject({ name: "Investment of the Chain Master", why: again });
    // Its plain attack is Pact of the Chain's, and is there all the same.
    expect(sting(storyId).attack!.hit).toBe(true);
    call(storyId, "Imp");
    expect(sheetOf(t.world, imp).familiar).toEqual({ of: sam(), form: "creature:imp", invested: true });
    expect(sting(storyId, ["chain-damage:Radiant"]).attack!.damage[0]!.kind).toBe("Radiant");
    expect(usesView(t.world, storyId).find((u) => u.personId === sam())!.actions.find((a) => a.id === CHAIN_RESISTANCE)?.why).toBe("");
  });

  it("offers the Warlock's Reaction when their familiar is hit, and the same blow does half", async () => {
    warlock(5);
    const storyId = await calm();
    call(storyId, "Imp");
    const imp = mine().personId;
    const full = hp(storyId, imp);
    await brawl(storyId);
    turnTo(storyId, walter());
    attackWith(t.world, storyId, { personId: walter(), targetId: imp, attack: "Fists" }, quiet);
    // Walter's 15 hits the Imp's Armor Class 13 for 6 Bludgeoning.
    expect(hp(storyId, imp)).toBe(full - 6);
    expect(offer(storyId)).toMatchObject({
      attacker: "Walter Brask",
      target: "Sam Calloway's familiar",
      answers: [{ id: CHAIN_RESISTANCE, personId: sam(), who: "Sam Calloway", name: "Investment of the Chain Master", would: "Sam Calloway's familiar would have Resistance against its 6 damage, which halves it." }],
    });
    bookDice.d20 = () => 19;
    bookDice.die = () => 1;
    const again = answerHit(t.world, storyId, { answer: CHAIN_RESISTANCE, personId: sam() }, quiet);
    // The same dice, and half of what they came to.
    expect(again.attack).toMatchObject({ hit: true, dice: [10] });
    expect(again.answered).toBe("Investment of the Chain Master");
    expect(again.book).toMatchObject({ type: "damage", amount: 6, taken: 3 });
    expect(again.attack!.because).toContain("Investment of the Chain Master: Sam Calloway's familiar has Resistance against this damage.");
    expect(hp(storyId, imp)).toBe(full - 3);
    // The Reaction's own line comes before the blow, and it is spent.
    const [lent, blow] = dice(storyId).slice(-2);
    expect(lent!.use).toMatchObject({ action: CHAIN_RESISTANCE, who: "Sam Calloway" });
    expect(lent!.spends).toMatchObject({ personId: sam(), costs: ["reaction"] });
    expect(blow!.attack!.personId).toBe(walter());
    expect(left(storyId, sam()).reaction).toBe(false);
    expect(offer(storyId)).toBeUndefined();
  });

  it("gives half of a hit back by hand, outside a fight", async () => {
    warlock(5);
    const storyId = await calm();
    call(storyId, "Imp");
    const imp = mine().personId;
    const full = hp(storyId, imp);
    attackWith(t.world, storyId, { personId: walter(), targetId: imp, attack: "Fists" }, quiet);
    expect(hp(storyId, imp)).toBe(full - 6);
    const done = useFeature(t.world, storyId, { personId: sam(), action: CHAIN_RESISTANCE, amount: 6 }, quiet);
    expect(done.use).toMatchObject({ action: CHAIN_RESISTANCE, notes: ["Half of the 6 damage, rounded down, stands: 3 is given back."] });
    expect(hp(storyId, imp)).toBe(full - 3);
    // A Warlock without the invocation has no such Reaction.
    warlock(3);
    expect(usesView(t.world, storyId).find((u) => u.personId === sam())?.actions.some((a) => a.id === CHAIN_RESISTANCE) ?? false).toBe(false);
  });
});
