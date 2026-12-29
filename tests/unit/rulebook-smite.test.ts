// What a class feature of levels 1 to 5 still left to the player by hand (docs/rulebook.md R89): a Warlock's Eldritch
// Smite and Repelling Blast, and the marks on features a fight's turn already plays. Each rule is held against its own
// sentence in the rule book, then played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { AttackRoll } from "../../src/shared/rulebook-attack.ts";
import { CLASS_KEYS, CLASS_NOTES, WAY_WORDS, featuresAt, type ClassState } from "../../src/shared/rulebook-classes.ts";
import { ONCE_A_TURN, heldTicks } from "../../src/shared/rulebook-hits.ts";
import { INVOCATIONS } from "../../src/shared/rulebook-picks.ts";
import { riderLeft, riderOpen } from "../../src/shared/rulebook-mastery.ts";
import { casterScene } from "../../src/shared/rulebook-spell-weapons.ts";
import type { CastRoll } from "../../src/shared/rulebook-spells.ts";
import { SMITE, smiteDice, strikeOf, strikeTicks } from "../../src/shared/rulebook-strikes.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { REPELLING, castSpell, repelled } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { lastingNow, stanceNow } from "../../src/server/rulebook/stance.ts";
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
const invocation = (name: string): string => words(`classes/warlock/eldritch-invocation-options/${name}`);

const SCORES = { str: 10, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
const BLADE = "pact-of-the-blade";
const PICKS = { invocations: [BLADE, SMITE, "thirsting-blade", "repelling-blast", "agonizing-blast"], "pact-weapon": ["weapon:longsword"], "pact-damage": ["own"] };
const warlock = (level: number, picks: Record<string, string[]> = PICKS): ClassState => ({ cls: "class:warlock", level, sub: false, scores: SCORES, proficiency: 3, picks });
const ids = (s: ClassState, scene: Parameters<typeof strikeTicks>[3]): string[] => strikeTicks(s, [], "melee", scene).map((x) => x.id);

describe("the book's words", () => {
  it("make an Eldritch Smite cost a Pact Magic slot, once a turn, on a hit with the pact weapon", () => {
    const says = invocation("eldritch-smite");
    expect(says).toContain("Prerequisite: Level 5+ Warlock, Pact of the Blade Invocation");
    expect(says).toContain(
      "Once per turn when you hit a creature with your pact weapon, you can expend a Pact Magic spell slot to deal an extra 1d8 Force damage to the target, plus another 1d8 per level of the spell slot, and you can give the target the Prone condition if it is Huge or smaller.",
    );
    // "an extra 1d8 ... plus another 1d8 per level of the spell slot".
    expect([1, 2, 3, 4, 5].map(smiteDice)).toEqual([2, 3, 4, 5, 6]);
    expect(ONCE_A_TURN[SMITE]).toBe("Eldritch Smite");
    const kept = INVOCATIONS.find((i) => i.id === SMITE)!;
    expect(kept).toMatchObject({ from: 5, needs: BLADE });
    expect(kept.does).toMatch(/the app rolls it, spends the slot on a hit and holds it to once a turn/);
  });

  it("have a Repelling Blast push a Large or smaller creature its cantrip hits", () => {
    const says = invocation("repelling-blast");
    expect(says).toContain("Prerequisite: Level 2+ Warlock, a Warlock Cantrip That Deals Damage via an Attack Roll");
    expect(says).toContain("Choose one of your known Warlock cantrips that requires an attack roll. When you hit a Large or smaller creature with that cantrip, you can push the creature up to 10 feet straight away from you.");
    // The sheet keeps the invocation and not the cantrip: Eldritch Blast, or their first cantrip that attacks.
    expect(repelled({ spells: [{ name: "Chill Touch" }, { name: "Eldritch Blast" }] as never })).toBe("Eldritch Blast");
    // Vicious Mockery deals its damage on a failed saving throw: it is not one "that requires an attack roll".
    expect(repelled({ spells: [{ name: "Mage Hand" }, { name: "Vicious Mockery" }, { name: "Chill Touch" }] as never })).toBe("Chill Touch");
    expect(repelled({ spells: [{ name: "Mage Hand" }] as never })).toBe("");
    expect(INVOCATIONS.find((i) => i.id === "repelling-blast")!.does).toMatch(/The app does it for Eldritch Blast/);
  });

  it("give Action Surge one more action that is not the Magic action", () => {
    expect(words("classes/fighter/fighter-class-features/level-2-action-surge")).toContain("On your turn, you can take one additional action, except the Magic action.");
    expect(CLASS_NOTES.fighter.own.find((f) => f.name === "Action Surge")!.does).toMatch(/for anything but the Magic action/);
  });
});

describe("how a feature is marked on the sheet", () => {
  const marked = (key: (typeof CLASS_KEYS)[number], level: number) => featuresAt(key, level, true).filter((f) => f.ways.includes("yours"));

  it("says what a fight's turn plays is played there, and not that it is the player's to call", () => {
    expect(WAY_WORDS.turn).toBe("In a fight's turn");
    const waysOf = (key: (typeof CLASS_KEYS)[number], name: string) => [...CLASS_NOTES[key].own, ...CLASS_NOTES[key].sub.features].find((f) => f.name === name)!.ways;
    for (const key of ["barbarian", "fighter", "monk", "paladin", "ranger"] as const) expect(waysOf(key, "Extra Attack"), key).toEqual(["turn"]);
    expect(waysOf("fighter", "Two Extra Attacks")).toEqual(["turn"]);
    expect(waysOf("fighter", "Three Extra Attacks")).toEqual(["turn"]);
    expect(waysOf("fighter", "Action Surge")).toEqual(["counted", "turn"]);
    expect(waysOf("monk", "Martial Arts")).toEqual(["sheet", "turn"]);
    expect(waysOf("rogue", "Fast Hands")).toEqual(["turn"]);
  });

  it("leaves no feature of levels 1 to 5 marked as the player's, a Warlock's invocations among them", () => {
    const left = CLASS_KEYS.flatMap((key) => marked(key, 5).map((f) => `${key}: ${f.name}`));
    expect(left).toEqual([]);
    const note = CLASS_NOTES.warlock.own.find((f) => f.name === "Eldritch Invocations")!;
    expect(note.ways).toEqual(["choice", "roll", "counted"]);
    expect(note.does).toMatch(/Eldritch Smite is a tick beside an attack with the pact weapon, and Repelling Blast drives back whoever its cantrip hits\./);
    // The two that come at level 9 are played as well (docs/rulebook.md R93).
    expect(note.does).toMatch(/Lifedrinker is a tick beside an attack with the pact weapon, with a second tick that spends a Hit Point Die on its healing\./);
    expect(note.does).toMatch(/a blow that would bring whoever is on it to 0 Hit Points leaves them at 1, once before a Long Rest\.$/);
  });
});

describe("the tick beside an attack", () => {
  const scene = { attack: "Longsword", pactSlot: 3 };

  it("is offered for the pact weapon while a Pact Magic slot is left, with the fall beside it", () => {
    const ticks = strikeTicks(warlock(5), [], "melee", scene);
    expect(ticks.map((x) => x.id)).toEqual([SMITE, "eldritch-smite-prone"]);
    expect(ticks[0]).toMatchObject({ name: "Eldritch Smite", start: false });
    expect(ticks[0]!.says).toBe("Once a turn, on a hit with the pact weapon: a Pact Magic slot is spent for 4d8 Force damage more, 1d8 and another for each level of the slot. Nothing is spent on a miss.");
    expect(ticks[1]!.says).toBe("With the smite, a target that is Huge or smaller has the Prone condition.");
    // Thrown, the pact weapon is the pact weapon still.
    expect(strikeTicks(warlock(5), [], "ranged", scene).map((x) => x.id)).toContain(SMITE);
  });

  it("is not offered without a slot, with another weapon, below level 5, or without either invocation", () => {
    expect(ids(warlock(5), { attack: "Longsword" })).toEqual([]);
    expect(ids(warlock(5), { attack: "Longsword", pactSlot: 0 })).toEqual([]);
    expect(ids(warlock(5), { attack: "Dagger", pactSlot: 3 })).toEqual([]);
    expect(ids(warlock(5), { attack: "Longbow", pactSlot: 3 })).toEqual([]);
    expect(ids(warlock(5), { attack: "Unarmed Strike", pactSlot: 3 })).toEqual([]);
    expect(ids(warlock(4), scene)).toEqual([]);
    expect(ids(warlock(5, { ...PICKS, invocations: [BLADE, "thirsting-blade"] }), scene)).toEqual([]);
    expect(ids(warlock(5, { ...PICKS, invocations: [SMITE] }), scene)).toEqual([]);
    expect(ids({ ...warlock(5), cls: "class:fighter" }, scene)).toEqual([]);
    // A sheet that names no pact weapon, as one saved before the steps asked, has it be any Melee weapon.
    expect(ids(warlock(5, { invocations: [BLADE, SMITE] }), { attack: "Dagger", pactSlot: 3 })).toContain(SMITE);
  });

  it("comes to 1d8 and one more for each level of the slot, of Force damage", () => {
    const ctx = { how: "melee" as const, kind: "Slashing" as const, targetHurt: false, ...scene };
    const plain = strikeOf(warlock(5), [], [SMITE], ctx);
    expect(plain.damage).toEqual([{ count: 4, sides: 8, plus: 0, kind: "Force" }]);
    expect(plain.damageWhy).toEqual(["Eldritch Smite: 4d8 Force damage more, for a Pact Magic slot of level 3."]);
    expect(plain.smite).toEqual({ slot: 3, prone: false });
    expect(strikeOf(warlock(5), [], [SMITE, "eldritch-smite-prone"], ctx).smite).toEqual({ slot: 3, prone: true });
    // A slot of level 5, as a Warlock of level 9 has: 6d8.
    expect(strikeOf(warlock(9), [], [SMITE], { ...ctx, pactSlot: 5 }).damage[0]).toMatchObject({ count: 6, sides: 8 });
    // The fall alone is nothing, and neither is a smite nobody offered.
    expect(strikeOf(warlock(5), [], ["eldritch-smite-prone"], ctx)).toMatchObject({ damage: [], damageWhy: [] });
    expect(strikeOf(warlock(5), [], [SMITE], { ...ctx, pactSlot: undefined }).smite).toBeUndefined();
  });

  it("knows from the play screen's view whether a Pact Magic slot is left", () => {
    const view = { holding: "", level: 5, spells: [] };
    expect(casterScene({ ...view, slots: [{ level: 3, left: 1, of: 2, pact: true }] }).pactSlot).toBe(3);
    expect(casterScene({ ...view, slots: [{ level: 3, left: 0, of: 2, pact: true }] }).pactSlot).toBeUndefined();
    // A slot of another class is no Pact Magic slot.
    expect(casterScene({ ...view, slots: [{ level: 1, left: 4, of: 4, pact: false }] }).pactSlot).toBeUndefined();
    expect(casterScene(view).pactSlot).toBeUndefined();
  });

  it("leaves nothing of a pact weapon's own words for the player to see to, and keeps them on the sheet", () => {
    const rider = "Versatile. Pact weapon, made with their Charisma, dealing Radiant damage. Mastery, Sap: the target has Disadvantage on its next attack roll.";
    expect(riderOpen(rider)).toBe("Versatile.");
    expect(riderOpen("Pact weapon.")).toBe("");
    expect(riderOpen("Pact weapon, dealing Psychic damage.")).toBe("");
    expect(riderOpen("If the target is a Large or smaller creature, it has the Prone condition.")).toBe("If the target is a Large or smaller creature, it has the Prone condition.");
    // Choosing masteries writes the rider anew from this one, so the pact's words stay in it.
    expect(riderLeft(rider)).toBe("Versatile. Pact weapon, made with their Charisma, dealing Radiant damage.");
  });

  it("is once a turn, and the fall goes when the smite does", () => {
    const at = { fighting: true, mine: true, attacked: true, reckless: false, strength: true, raging: false, known: undefined };
    expect(heldTicks([SMITE, "eldritch-smite-prone"], { ...at, used: [] })).toEqual({ ticks: [SMITE, "eldritch-smite-prone"], why: [] });
    expect(heldTicks([SMITE, "eldritch-smite-prone"], { ...at, used: [SMITE] })).toEqual({ ticks: [], why: ["Eldritch Smite was left out: it is once a turn, and this turn has had it."] });
  });
});

describe("in a story", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;
  let die: (sides: number) => number;
  const quiet = { writing: false };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const lastLine = (storyId: number) => state(storyId).messages.at(-1)!;
  const last = (storyId: number): AttackRoll => lastLine(storyId).dice!.attack!;
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const spent = (storyId: number): number => castingNow(t.world, storyId, sam()).pactSpent;
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const longsword = { name: "Longsword", reach: "melee" as const, span: "reach 5 ft.", bonus: 6, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" as const }], rider: "Pact weapon, made with their Charisma." };
  const dagger = { name: "Dagger", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Piercing" as const }], rider: "" };
  /** Sam, a Warlock of level 5 with two Pact Magic slots of level 3; Sarah beside him, and Walter with Hit Points to spare. */
  const people = (picks: Record<string, string[]> = PICKS, more: { size?: string } = {}): void => {
    setSheet(t.world, sam(), {
      remade: true,
      scores: SCORES,
      proficiency: 3,
      vitals: vitals(40, 9),
      attacks: [longsword, dagger],
      casting: { ability: "cha", level: 5, slots: [], pact: { count: 2, level: 3 }, spells: [{ name: "Eldritch Blast" }, { name: "Chill Touch" }, { name: "Hex" }] },
      character: { cls: "class:warlock", level: 5, species: null, background: null, choices: { method: "own", scores: SCORES, subclass: false, picks, cantrips: ["Eldritch Blast", "Chill Touch"], spells: ["Hex"] } },
    } as never);
    setSheet(t.world, sarah(), { vitals: vitals(40, 5), attacks: [fists] });
    setSheet(t.world, walter(), { vitals: vitals(400, 1), attacks: [fists], ...more } as never);
  };
  const calm = (): Promise<number> => startStory(t, ["Sarah", "Walter Brask"]);
  /** Sam and Sarah against Walter, with Sam's turn first. */
  const brawl = async (): Promise<number> => {
    const storyId = await calm();
    await say(storyId, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    offMap(t.world, storyId);
    expect(fightNow(t.world, storyId)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return storyId;
  };
  const round = (storyId: number): void => [1, 2, 3].forEach(() => fightDo(t.world, storyId, { do: "next" }, quiet));
  const strike = (storyId: number, extras: string[] = [], name = "Longsword"): AttackRoll => {
    attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: name, extras }, quiet);
    return last(storyId);
  };
  const blast = (storyId: number, targets: number[] = [walter()]): CastRoll => castSpell(t.world, storyId, { personId: sam(), spell: "Eldritch Blast", targets }, quiet).cast!;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    void api;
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

  it("rolls the smite's dice on a hit and spends one Pact Magic slot for it", async () => {
    people();
    const storyId = await calm();
    const before = hp(storyId, walter());
    const made = strike(storyId, [SMITE]);
    expect(made.hit).toBe(true);
    // The Longsword's 1d8 + 3, and 4d8 of Force damage: every die shows a 4.
    expect(made.damage).toEqual([expect.objectContaining({ kind: "Slashing", total: 7 }), expect.objectContaining({ kind: "Force", sides: 8, dice: [4, 4, 4, 4], total: 16 })]);
    expect(made.because).toContain("Eldritch Smite: 4d8 Force damage more, for a Pact Magic slot of level 3.");
    expect(made.extras).toEqual([SMITE]);
    // The words that say it is the pact weapon are in its numbers already: nothing of them is left for the player to see to.
    expect(made.rider).toBe("");
    expect(hp(storyId, walter())).toBe(before - 23);
    expect(spent(storyId)).toBe(1);
  });

  it("spends nothing on a miss, and nothing when the tick is not asked for", async () => {
    people();
    const storyId = await calm();
    bookDice.d20 = () => 2;
    const missed = strike(storyId, [SMITE]);
    expect(missed.hit).toBe(false);
    expect(missed.extras).toBeUndefined();
    expect(spent(storyId)).toBe(0);
    bookDice.d20 = () => 10;
    const plain = strike(storyId);
    expect(plain.damage).toHaveLength(1);
    expect(spent(storyId)).toBe(0);
  });

  it("is left out with another weapon, and for a Warlock who has not the invocation", async () => {
    people();
    const storyId = await calm();
    expect(strike(storyId, [SMITE], "Dagger").damage).toHaveLength(1);
    expect(spent(storyId)).toBe(0);
    people({ ...PICKS, invocations: [BLADE, "thirsting-blade"] });
    expect(strike(storyId, [SMITE]).damage).toHaveLength(1);
    expect(spent(storyId)).toBe(0);
  });

  it("is once a turn in a fight, and is not offered once both slots are spent, until a Short Rest", async () => {
    people();
    const storyId = await brawl();
    expect(strike(storyId, [SMITE]).extras).toEqual([SMITE]);
    // Thirsting Blade's second attack of the same turn: the smite has been had.
    const second = strike(storyId, [SMITE, "eldritch-smite-prone"]);
    expect(second.damage).toHaveLength(1);
    expect(second.because).toContain("Eldritch Smite was left out: it is once a turn, and this turn has had it.");
    expect(second.extras).toBeUndefined();
    expect(lastLine(storyId).dice!.gives).toBeUndefined();
    expect(spent(storyId)).toBe(1);
    round(storyId);
    expect(strike(storyId, [SMITE]).extras).toEqual([SMITE]);
    expect(spent(storyId)).toBe(2);
    round(storyId);
    // No Pact Magic slot is left: the tick is no longer offered, and asking for it does nothing.
    const dry = strike(storyId, [SMITE]);
    expect(dry.damage).toHaveLength(1);
    expect(dry.extras).toBeUndefined();
    expect(spent(storyId)).toBe(2);
    fightDo(t.world, storyId, { do: "end" }, quiet);
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, quiet);
    expect(spent(storyId)).toBe(0);
    expect(strike(storyId, [SMITE]).extras).toEqual([SMITE]);
  });

  it("knocks down a target that is Huge or smaller when that is asked, and nobody bigger", async () => {
    people();
    const storyId = await brawl();
    strike(storyId, [SMITE, "eldritch-smite-prone"]);
    expect(lastLine(storyId).text).toContain("Walter Brask is knocked to the ground.");
    expect(lastLine(storyId).dice!.gives).toEqual([expect.objectContaining({ personId: walter(), what: "prone", by: sam() })]);
    expect(lastingNow(t.world, storyId).some((g) => g.personId === walter() && g.what === "prone")).toBe(true);

    people(PICKS, { size: "gargantuan" });
    const other = await brawl();
    const made = strike(other, [SMITE, "eldritch-smite-prone"]);
    expect(made.extras).toEqual([SMITE, "eldritch-smite-prone"]);
    expect(lastLine(other).text).not.toContain("knocked to the ground");
    expect(lastLine(other).dice!.gives).toBeUndefined();
    expect(spent(other)).toBe(1);
  });

  it("tells of the fall outside a fight too, and without the tick nobody falls", async () => {
    people();
    const storyId = await calm();
    strike(storyId, [SMITE]);
    expect(lastLine(storyId).text).not.toContain("knocked to the ground");
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, quiet);
    strike(storyId, [SMITE, "eldritch-smite-prone"]);
    expect(lastLine(storyId).text).toContain("Walter Brask is knocked to the ground.");
  });

  it("drives back whoever Eldritch Blast hits, once for a casting, and parts them from who stood beside them", async () => {
    people();
    const storyId = await brawl();
    // A blow by hand puts the two beside each other.
    strike(storyId);
    expect(stanceNow(t.world, storyId).near.get(sam())?.has(walter())).toBe(true);
    round(storyId);
    // A Warlock of level 5 has two beams, and both are meant for Walter.
    const cast = blast(storyId, [walter(), walter()]);
    expect(cast.results.map((r) => r.attack?.hit)).toEqual([true, true]);
    expect(cast.results.map((r) => r.more)).toEqual([`${REPELLING}: Walter Brask is driven 10 feet back.`, undefined]);
    expect(lastLine(storyId).text.match(/Walter Brask is driven 10 feet back\./g)).toHaveLength(1);
    expect(lastLine(storyId).dice!.away).toEqual([{ personId: walter(), feet: 10 }]);
    expect(stanceNow(t.world, storyId).near.get(sam())?.has(walter()) ?? false).toBe(false);
  });

  it("pushes nobody on a miss, nobody bigger than Large, and for no Warlock without the invocation", async () => {
    people();
    const storyId = await calm();
    bookDice.d20 = () => 2;
    expect(blast(storyId).results[0]!.more).toBeUndefined();
    expect(lastLine(storyId).dice!.away).toBeUndefined();
    bookDice.d20 = () => 10;
    expect(blast(storyId).results[0]!.more).toBe(`${REPELLING}: Walter Brask is driven 10 feet back.`);

    people(PICKS, { size: "huge" });
    expect(blast(storyId).results[0]!.more).toBeUndefined();
    expect(lastLine(storyId).dice!.away).toBeUndefined();

    people({ ...PICKS, invocations: [BLADE, SMITE, "agonizing-blast"] });
    expect(blast(storyId).results[0]).toMatchObject({ attack: { hit: true } });
    expect(blast(storyId).results[0]!.more).toBeUndefined();

    // Another cantrip of theirs is not the one the invocation was chosen for.
    people();
    const chill = castSpell(t.world, storyId, { personId: sam(), spell: "Chill Touch", targets: [walter()] }, quiet).cast!;
    expect(chill.results[0]).toMatchObject({ attack: { hit: true } });
    expect(chill.results[0]!.more).toBeUndefined();
  });
});
