// What a spell does for as long as it lasts, kept by the app: the spells of the first levels that the app once left as
// a line by hand. Each rule is held against the spell's sentence in the rule book, then played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { Attack } from "../../src/shared/rulebook-attack.ts";
import { classStateOf } from "../../src/shared/rulebook-classes.ts";
import { BOOK_CONDITIONS, SKILLS } from "../../src/shared/rulebook-play.ts";
import { HELD_RULES, MARKS, RESISTANCE_TYPES, droppedThisTurn, easedThisTurn, heldMost, markStrike } from "../../src/shared/rulebook-held.ts";
import { spellLeaves } from "../../src/shared/rulebook-spell-leaves.ts";
import { DIVINE_FAVOR, SHILLELAGH_WEAPONS, casterScene, isCudgel, shillelaghDie, swungWith, trueStrikeDice } from "../../src/shared/rulebook-spell-weapons.ts";
import { heldSpells, type SpellEvent } from "../../src/shared/rulebook-spells.ts";
import { strikeTicks } from "../../src/shared/rulebook-strikes.ts";
import type { ConditionInput, DiceRoll } from "../../src/shared/types.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { heldNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, countedConditions, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const fail = (why: string): never => {
  throw new Error(why);
};
const blocksOf = (id: string): RuleBlock[] => book.section(id)?.section.blocks ?? fail(`The rule book has no section ${id}.`);
const words = (id: string): string =>
  JSON.stringify(blocksOf(id))
    .replace(/\u2019/g, "'")
    .replace(/\u2013/g, "-")
    .replace(/\*/g, "");
const spell = (name: string): string => words(`spells/spell-descriptions/${name}`);

describe("spells the app keeps, by the book", () => {
  it("Guidance: a skill is chosen, and 1d4 goes on checks with it", () => {
    expect(spell("guidance")).toContain("You touch a willing creature and choose a skill. Until the spell ends, the creature adds 1d4 to any ability check using the chosen skill.");
    expect(HELD_RULES.Guidance).toMatchObject({ most: 1, self: true, choice: { what: "skill", options: SKILLS.map((s) => s.name) } });
    expect(HELD_RULES.Guidance!.other).toBeUndefined();
  });

  it("Resistance: one of eleven damage types is chosen, and 1d4 comes off it once a turn", () => {
    const text = spell("resistance");
    expect(text).toContain("You touch a willing creature and choose a damage type: Acid, Bludgeoning, Cold, Fire, Lightning, Necrotic, Piercing, Poison, Radiant, Slashing, or Thunder.");
    expect(text).toContain("When the creature takes damage of the chosen type before the spell ends, the creature reduces the total damage taken by 1d4. A creature can benefit from this spell only once per turn.");
    expect(RESISTANCE_TYPES).toEqual(["Acid", "Bludgeoning", "Cold", "Fire", "Lightning", "Necrotic", "Piercing", "Poison", "Radiant", "Slashing", "Thunder"]);
    expect(HELD_RULES.Resistance).toMatchObject({ most: 1, self: true, choice: { what: "damage type", options: RESISTANCE_TYPES } });
  });

  it("Heroism: immune to Frightened and Temporary Hit Points as each turn begins, one creature more for each slot level above 1", () => {
    const text = spell("heroism");
    expect(text).toContain("A willing creature you touch is imbued with bravery. Until the spell ends, the creature is immune to the Frightened condition and gains Temporary Hit Points equal to your spellcasting ability modifier at the start of each of its turns.");
    expect(text).toContain("You can target one additional creature for each spell slot level above 1.");
    expect(HELD_RULES.Heroism).toMatchObject({ most: 1, more: true, self: true });
    expect([1, 2, 4].map((slot) => heldMost(HELD_RULES.Heroism!, 1, slot))).toEqual([1, 2, 4]);
  });

  it("Hex and Hunter's Mark: 1d6 more on every hit against the creature marked, and both move when it drops", () => {
    const hex = spell("hex");
    expect(hex).toContain("You place a curse on a creature that you can see within range. Until the spell ends, you deal an extra 1d6 Necrotic damage to the target whenever you hit it with an attack roll. Also, choose one ability when you cast the spell. The target has Disadvantage on ability checks made with the chosen ability.");
    expect(hex).toContain("If the target drops to 0 Hit Points before this spell ends, you can take a Bonus Action on a later turn to curse a new creature.");
    const mark = spell("hunters-mark");
    expect(mark).toContain("You magically mark one creature you can see within range as your quarry. Until the spell ends, you deal an extra 1d6 Force damage to the target whenever you hit it with an attack roll.");
    expect(mark).toContain("If the target drops to 0 Hit Points before this spell ends, you can take a Bonus Action to move the mark to a new creature you can see within range.");
    expect(MARKS).toEqual({ Hex: { sides: 6, kind: "Necrotic" }, "Hunter's Mark": { sides: 6, kind: "Force" } });
    expect(HELD_RULES.Hex).toMatchObject({ most: 1, other: true, choice: { what: "ability", options: ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"] } });
    expect(HELD_RULES["Hunter's Mark"]).toMatchObject({ most: 1, other: true });
    // A Ranger's mark grows at level 20, and brings Advantage from level 17.
    expect(words("classes/ranger/ranger-class-features/level-20-foe-slayer")).toContain("The damage die of your Hunter's Mark is a d10 rather than a d6.");
    expect(words("classes/ranger/ranger-class-features/level-17-precise-hunter")).toContain("You have Advantage on attack rolls against the creature currently marked by your Hunter's Mark.");
    const held = [{ by: 1, spell: "Hunter's Mark", on: [2], choice: "", slot: 1 }];
    const ranger = (level: number) => ({ cls: "class:ranger", level }) as Parameters<typeof markStrike>[3];
    expect(markStrike(held, 1, 2, ranger(3))).toEqual({ damage: { count: 1, sides: 6, plus: 0, kind: "Force" }, why: "Hunter's Mark: 1d6 Force damage more." });
    expect(markStrike(held, 1, 2, ranger(17))!.advantage).toBe("Precise Hunter: Advantage against the creature they marked.");
    expect(markStrike(held, 1, 2, ranger(20))!.damage.sides).toBe(10);
    expect(markStrike(held, 1, 3, ranger(3))).toBeNull();
    expect(markStrike(held, 4, 2, ranger(3))).toBeNull();
  });

  it("Divine Favor: 1d4 Radiant more on hits with weapons, for a minute, on its caster", () => {
    const text = spell("divine-favor");
    expect(text).toContain("Until the spell ends, your attacks with weapons deal an extra 1d4 Radiant damage on a hit.");
    expect(DIVINE_FAVOR).toEqual({ count: 1, sides: 4, plus: 0, kind: "Radiant" });
    expect(spellLeaves("Divine Favor")).toMatchObject({ on: "self", leaves: [{ what: "favored" }] });
  });

  it("Shillelagh: a Club or Quarterstaff, the spellcasting ability, and a d8 that grows", () => {
    const text = spell("shillelagh");
    expect(text).toContain("A Club or Quarterstaff you are holding is imbued with nature's power. For the duration, you can use your spellcasting ability instead of Strength for the attack and damage rolls of melee attacks using that weapon, and the weapon's damage die becomes a d8. If the attack deals damage, it can be Force damage or the weapon's normal damage type (your choice).");
    expect(text).toContain("The damage die changes when you reach levels 5 (d10), 11 (d12), and 17 (2d6).");
    expect(SHILLELAGH_WEAPONS).toEqual(["Club", "Quarterstaff"]);
    expect(isCudgel({ name: "Quarterstaff" })).toBe(true);
    expect(isCudgel({ name: "Greatclub" })).toBe(false);
    expect(isCudgel({ name: "Longsword" })).toBe(false);
    expect([1, 4, 5, 10, 11, 16, 17].map(shillelaghDie)).toEqual([
      { count: 1, sides: 8 },
      { count: 1, sides: 8 },
      { count: 1, sides: 10 },
      { count: 1, sides: 10 },
      { count: 1, sides: 12 },
      { count: 1, sides: 12 },
      { count: 2, sides: 6 },
    ]);
    expect(spellLeaves("Shillelagh")).toMatchObject({ on: "self", leaves: [{ what: "cudgel" }] });
    // Made with a modifier of 3 in place of 0, with the bigger die.
    expect(swungWith({ bonus: 2, damage: [{ count: 1, sides: 6, plus: 0, kind: "Bludgeoning" }] }, 0, 3, { count: 1, sides: 8 })).toEqual({ bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Bludgeoning" }] });
  });

  it("True Strike: one attack with a weapon made with the spellcasting ability, and Radiant dice from level 5", () => {
    const text = spell("true-strike");
    expect(text).toContain("Guided by a flash of magical insight, you make one attack with the weapon used in the spell's casting. The attack uses your spellcasting ability for the attack and damage rolls instead of using Strength or Dexterity. If the attack deals damage, it can be Radiant damage or the weapon's normal damage type (your choice).");
    expect(text).toContain("the attack deals extra Radiant damage when you reach levels 5 (1d6), 11 (2d6), and 17 (3d6)");
    expect([1, 4, 5, 10, 11, 16, 17, 20].map(trueStrikeDice)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it("False Life and a Warlock's Fiendish Vigor", () => {
    const text = spell("false-life");
    expect(text).toContain("You gain 2d4 + 4 Temporary Hit Points.");
    expect(text).toContain("You gain 5 additional Temporary Hit Points for each spell slot level above 1.");
    expect(words("classes/warlock/eldritch-invocation-options/fiendish-vigor")).toContain("You can cast False Life on yourself without expending a spell slot. When you cast the spell with this feature, you don't roll the die for the Temporary Hit Points; you automatically get the highest number on the die.");
    expect(words("playing-the-game/damage-and-healing/temporary-hit-points/they-dont-stack")).toContain("Temporary Hit Points can't be added together.");
  });

  it("reads back what is held, on whom, and what was chosen with it", () => {
    const castOn = (personId: number, name: string, on: number[], choice = "", how: "slot" | "again" = "slot"): SpellEvent => ({ type: "cast", personId, spell: name, how, slot: 1, concentration: true, on, ...(choice ? { choice } : {}) });
    const isMark = (name: string): boolean => MARKS[name] !== undefined;
    const hex = castOn(1, "Hex", [2], "Strength");
    expect(heldSpells([hex], isMark)).toEqual([{ by: 1, spell: "Hex", on: [2], choice: "Strength", slot: 1 }]);
    // Moved on: the same spell, on a new creature, with what was chosen kept.
    expect(heldSpells([hex, castOn(1, "Hex", [3], "", "again")], isMark)).toEqual([{ by: 1, spell: "Hex", on: [3], choice: "Strength", slot: 1 }]);
    // A spell that does not move is not moved by being rolled again.
    expect(heldSpells([castOn(1, "Guidance", [1], "Stealth"), castOn(1, "Guidance", [3], "", "again")], isMark)[0]!.on).toEqual([1]);
    // Another spell that needs Concentration takes its place; a new scene ends it.
    expect(heldSpells([hex, castOn(1, "Guidance", [1], "Stealth")], isMark).map((h) => h.spell)).toEqual(["Guidance"]);
    expect(heldSpells([hex, { type: "scene" } as SpellEvent], isMark)).toEqual([]);
    // Two casters each hold their own.
    expect(heldSpells([hex, castOn(4, "Hunter's Mark", [2])], isMark).map((h) => h.by)).toEqual([1, 4]);
  });

  it("knows the turn someone dropped in, and the turn a Resistance has eased a blow in", () => {
    const start = { fight: { type: "start" } };
    const turn = { fight: { type: "turn" } };
    const drop = { book: { personId: 2 }, stood: { before: { hp: 5 }, after: { hp: 0 } } };
    const eased = { book: { personId: 2, eased: 3 }, stood: { before: { hp: 9 }, after: { hp: 6 } } };
    expect(droppedThisTurn([start, drop], 2)).toBe(true);
    expect(droppedThisTurn([start, drop, turn], 2)).toBe(false);
    expect(droppedThisTurn([start, drop], 3)).toBe(false);
    // Outside a fight there are no turns.
    expect(droppedThisTurn([drop], 2)).toBe(false);
    expect(easedThisTurn([start, eased], 2)).toBe(true);
    expect(easedThisTurn([start, eased, turn], 2)).toBe(false);
    expect(easedThisTurn([eased], 2)).toBe(false);
    // A blow inside a casting counts.
    expect(easedThisTurn([start, { cast: { results: [eased] } }], 2)).toBe(true);
  });
});

describe("spells the app keeps, in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 15;
    bookDice.die = () => 3;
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
  const SCORES = { str: 10, dex: 14, con: 14, int: 12, wis: 12, cha: 16 };
  const PLAIN = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  /** Numbers as a sheet with Strength 10 and a Proficiency Bonus of 2 has them. */
  const sword: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 2, damage: [{ count: 1, sides: 8, plus: 0, kind: "Slashing" }], rider: "" };
  const staff: Attack = { name: "Quarterstaff", reach: "melee", span: "reach 5 ft.", bonus: 2, damage: [{ count: 1, sides: 6, plus: 0, kind: "Bludgeoning" }], rider: "" };
  const hard: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  interface Made {
    cls: string;
    level?: number;
    ability?: string;
    names: (string | { name: string; per: number })[];
    picks?: Record<string, string[]>;
    attacks?: Attack[];
    scores?: typeof SCORES;
  }
  const ready = async (m: Made): Promise<number> => {
    const level = m.level ?? 3;
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), {
      scores: m.scores ?? SCORES,
      proficiency: 2 + Math.floor((level - 1) / 4),
      vitals: vitals(40, { hitDice: { count: level, die: 8 } }),
      attacks: m.attacks ?? [sword],
      casting: { ability: m.ability ?? "cha", level, slots: [4, 3, 2], spells: m.names.map((n) => (typeof n === "string" ? { name: n } : n)) },
      character: { cls: `class:${m.cls}`, level, background: null, species: null, choices: { method: "own", scores: m.scores ?? SCORES, picks: m.picks ?? {} } },
    });
    setSheet(t.world, sarah(), { scores: PLAIN, proficiency: 2, vitals: vitals(200), attacks: [hard] });
    setSheet(t.world, walter(), { scores: PLAIN, proficiency: 2, vitals: vitals(200), attacks: [hard] });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const cast = (storyId: number, body: Record<string, unknown>, by = sam()): DiceRoll => castSpell(t.world, storyId, { personId: by, ...body }, quiet);
  const strike = (storyId: number, at: number, more: Record<string, unknown> = {}, by = sam()): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack: by === sam() ? ((sheetOf(t.world, sam()).attacks ?? [])[0]?.name ?? "Longsword") : "Longsword", how: "melee", ...more }, quiet);
  const check = (storyId: number, who: number, ability: string, skill?: string): DiceRoll => rollCheckNow(t.world, storyId, { personId: who, kind: "check", ability, ...(skill ? { skill } : {}), dc: 10 }, quiet);
  const hurt = (storyId: number, who: number, amount: number, kind = ""): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount, ...(kind ? { kind } : {}) }, quiet);
  const stand = (storyId: number, who: number) => standingIn(t.world, storyId, who).standing;
  const text = (storyId: number): string => t.world.listMessages(storyId).at(-1)!.text;
  const dealt = (roll: DiceRoll): [string, number][] => (roll.attack?.damage ?? []).map((d) => [d.kind, d.total]);
  const fight = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
  };
  const next = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "next" }, quiet);
  };
  const until = (storyId: number, who: number): void => {
    for (let i = 0; i < 6 && fightNow(t.world, storyId)!.turn !== who; i++) next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(who);
  };
  const viewOf = (storyId: number) => castingView(t.world, storyId).find((c) => c.personId === sam())!;
  /** The spell's name as the book writes it. */
  const MARK = "Hunter\u2019s Mark";

  it("Hex adds its damage to every hit against the creature it is on, a spell attack's too, and hinders its checks", async () => {
    const storyId = await ready({ cls: "warlock", names: ["Hex", "Eldritch Blast"], attacks: [hard] });
    expect(() => cast(storyId, { spell: "Hex", targets: [], choice: "Strength" })).toThrow("Say which creature Hex is cast on: another than Sam Calloway.");
    expect(() => cast(storyId, { spell: "Hex", targets: [sam()], choice: "Strength" })).toThrow("Say which creature Hex is cast on: another than Sam Calloway.");
    expect(() => cast(storyId, { spell: "Hex", targets: [sarah()] })).toThrow("Say which ability Hex is for.");
    expect(() => cast(storyId, { spell: "Hex", targets: [sarah(), walter()], choice: "Strength" })).toThrow("Hex is for one creature.");
    const hex = cast(storyId, { spell: "Hex", targets: [sarah()], choice: "strength" });
    expect(text(storyId)).toMatch(/^Spell\. Sam Calloway casts Hex at Sarah, for Strength\./);
    expect(hex.cast!.choice).toBe("Strength");
    expect(heldNow(t.world, storyId)).toEqual([{ by: sam(), spell: "Hex", on: [sarah()], choice: "Strength", slot: 1 }]);
    // A hit with a weapon: 1d8 + 3 and the Hex's d6, a 3 on each die.
    const blow = strike(storyId, sarah());
    expect(dealt(blow)).toEqual([
      ["Slashing", 6],
      ["Necrotic", 3],
    ]);
    expect(blow.attack!.because).toContain("Hex: 1d6 Necrotic damage more.");
    // Against anyone else there is none of it.
    expect(dealt(strike(storyId, walter()))).toEqual([["Slashing", 6]]);
    // A miss deals nothing.
    bookDice.d20 = () => 2;
    const miss = strike(storyId, sarah());
    expect(miss.attack!.hit).toBe(false);
    expect(miss.attack!.because).not.toContain("Hex: 1d6 Necrotic damage more.");
    bookDice.d20 = () => 15;
    // "Whenever you hit it with an attack roll": Eldritch Blast is one.
    const blast = cast(storyId, { spell: "Eldritch Blast", targets: [sarah()] });
    expect(blast.cast!.results[0]!.damage.map((d) => [d.kind, d.total])).toEqual([
      ["Force", 3],
      ["Necrotic", 3],
    ]);
    expect(blast.cast!.results[0]!.attack!.because).toContain("Hex: 1d6 Necrotic damage more.");
    // Disadvantage on checks with the chosen ability, and no other.
    const pull = check(storyId, sarah(), "str");
    expect(pull.check!.mode).toBe("disadvantage");
    expect(pull.check!.because).toContain("Hex: Disadvantage on Strength checks.");
    expect(check(storyId, sarah(), "dex").check!.mode).toBe("normal");
    expect(check(storyId, walter(), "str").check!.mode).toBe("normal");
    // It ends with the Concentration.
    cast(storyId, { stop: true });
    expect(heldNow(t.world, storyId)).toEqual([]);
    expect(dealt(strike(storyId, sarah()))).toEqual([["Slashing", 6]]);
    expect(check(storyId, sarah(), "str").check!.mode).toBe("normal");
  });

  it("Hunter's Mark is added by the app, and the tick it once took is gone", async () => {
    const storyId = await ready({ cls: "ranger", ability: "wis", names: ["Hunter's Mark"], attacks: [hard] });
    cast(storyId, { spell: "Hunter's Mark", targets: [sarah()] });
    const view = viewOf(storyId);
    expect(view.on).toEqual([sarah()]);
    expect(view.spells.find((s) => s.name === MARK)).toMatchObject({ held: true, moves: true, named: true, most: 1 });
    const cls = classStateOf(sheetOf(t.world, sam()));
    expect(strikeTicks(cls, [], "melee", { attack: "Longsword", ...casterScene(view) }).map((x) => x.id)).not.toContain("hunters-mark");
    // A story from before the app kept whom it is on still has the tick.
    expect(strikeTicks(cls, [], "melee", { attack: "Longsword", holding: "Hunter's Mark" }).map((x) => x.id)).toContain("hunters-mark");
    const blow = strike(storyId, sarah());
    expect(dealt(blow)).toEqual([
      ["Slashing", 6],
      ["Force", 3],
    ]);
    expect(blow.attack!.because).toContain("Hunter's Mark: 1d6 Force damage more.");
    // The old tick sent anyway adds nothing a second time.
    expect(dealt(strike(storyId, sarah(), { extras: ["hunters-mark"] })).filter(([kind]) => kind === "Force")).toHaveLength(1);
    expect(dealt(strike(storyId, walter()))).toEqual([["Slashing", 6]]);
  });

  it("a mark moves to a new creature only when the one it is on has dropped, and costs nothing but the Bonus Action", async () => {
    const storyId = await ready({ cls: "ranger", ability: "wis", names: ["Hunter's Mark"], attacks: [hard] });
    cast(storyId, { spell: "Hunter's Mark", targets: [sarah()] });
    const slots = viewOf(storyId).slots;
    expect(() => cast(storyId, { spell: "Hunter's Mark", again: true, targets: [walter()] })).toThrow(`${MARK} moves on only when the creature it is on has dropped to 0 Hit Points, and Sarah has not.`);
    expect(() => cast(storyId, { spell: "Hunter's Mark", again: true, targets: [] })).toThrow(`Say which one creature ${MARK} moves to.`);
    hurt(storyId, sarah(), 200);
    expect(stand(storyId, sarah()).hp).toBe(0);
    const moved = cast(storyId, { spell: "Hunter's Mark", again: true, targets: [walter()] });
    expect(text(storyId).startsWith(`Spell. Sam Calloway's ${MARK}, cast before, is now on Walter Brask.`)).toBe(true);
    expect(moved.cast!.moves).toBe(true);
    expect(heldNow(t.world, storyId)).toMatchObject([{ by: sam(), spell: MARK, on: [walter()] }]);
    expect(viewOf(storyId).slots).toEqual(slots);
    expect(dealt(strike(storyId, walter()))).toEqual([
      ["Slashing", 6],
      ["Force", 3],
    ]);
    expect(() => cast(storyId, { spell: "Hunter's Mark", again: true, targets: [walter()] })).toThrow(`${MARK} is on Walter Brask already.`);
    // Let go of, it has ended and cannot be moved.
    cast(storyId, { stop: true });
    expect(() => cast(storyId, { spell: "Hunter's Mark", again: true, targets: [sarah()] })).toThrow(`Sam Calloway is no longer concentrating on ${MARK}, so it has ended. It has to be cast again.`);
  });

  it("a Hex moves on a later turn than the one its creature dropped in", async () => {
    const storyId = await ready({ cls: "warlock", names: ["Hex"], attacks: [hard] });
    fight(storyId);
    until(storyId, sam());
    cast(storyId, { spell: "Hex", targets: [sarah()], choice: "Wisdom" });
    next(storyId);
    until(storyId, sam());
    // Sarah drops in this turn of Sam's: the curse waits for a later one.
    hurt(storyId, sarah(), 200);
    expect(() => cast(storyId, { spell: "Hex", again: true, targets: [walter()] })).toThrow('Sarah dropped this turn, and Hex moves on "on a later turn". Wait for Sam Calloway\'s next turn.');
    next(storyId);
    until(storyId, sam());
    const moved = cast(storyId, { spell: "Hex", again: true, targets: [walter()] });
    expect(moved.spends?.costs).toEqual(["bonus"]);
    // What was chosen with the casting goes with it.
    expect(heldNow(t.world, storyId)).toEqual([{ by: sam(), spell: "Hex", on: [walter()], choice: "Wisdom", slot: 1 }]);
    expect(check(storyId, walter(), "wis").check!.mode).toBe("disadvantage");
  });

  it("Guidance adds 1d4 to checks with the skill chosen, on its caster when nobody is named", async () => {
    const storyId = await ready({ cls: "druid", ability: "wis", names: ["Guidance", "Resistance"] });
    expect(() => cast(storyId, { spell: "Guidance", targets: [] })).toThrow("Say which skill Guidance is for.");
    expect(() => cast(storyId, { spell: "Guidance", targets: [], choice: "Juggling" })).toThrow("Say which skill Guidance is for.");
    expect(() => cast(storyId, { spell: "Guidance", targets: [sam(), sarah()], choice: "Stealth" })).toThrow("Guidance is for one creature.");
    const plainly = check(storyId, sam(), "dex", "stealth");
    cast(storyId, { spell: "Guidance", targets: [], choice: "Stealth" });
    expect(heldNow(t.world, storyId)).toEqual([{ by: sam(), spell: "Guidance", on: [sam()], choice: "Stealth", slot: 0 }]);
    const guided = check(storyId, sam(), "dex", "stealth");
    expect(guided.check!.because).toContain("Guidance: 1d4 more on the roll, a 3.");
    expect(guided.total).toBe(plainly.total + 3);
    // Another skill with the same ability gets nothing, and neither does a check with no skill.
    expect(check(storyId, sam(), "dex", "acrobatics").total).toBe(plainly.total);
    expect(check(storyId, sam(), "dex").check!.because).not.toContain("Guidance: 1d4 more on the roll, a 3.");
    // Cast on somebody else it leaves its caster: one spell is held at a time.
    cast(storyId, { spell: "Guidance", targets: [sarah()], choice: "Athletics" });
    expect(check(storyId, sam(), "dex", "stealth").total).toBe(plainly.total);
    expect(check(storyId, sarah(), "str", "athletics").check!.because).toContain("Guidance: 1d4 more on the roll, a 3.");
    // The form is told what to ask for.
    expect(viewOf(storyId).spells.find((s) => s.name === "Guidance")).toMatchObject({ held: true, most: 1, choice: { what: "skill" } });
    expect(viewOf(storyId).spells.find((s) => s.name === "Guidance")!.named).toBeUndefined();
  });

  it("Resistance takes 1d4 off damage of the type chosen: every time outside a fight, once a turn in one", async () => {
    const storyId = await ready({ cls: "druid", ability: "wis", names: ["Guidance", "Resistance"] });
    expect(() => cast(storyId, { spell: "Resistance", targets: [], choice: "Force" })).toThrow("Say which damage type Resistance is for.");
    cast(storyId, { spell: "Resistance", targets: [], choice: "Slashing" });
    // Sarah's Longsword: 1d8 + 3, a 3 on the die, and the d4 takes 3 of the 6 off.
    const blow = strike(storyId, sam(), {}, sarah());
    expect(blow.book).toMatchObject({ type: "damage", personId: sam(), taken: 3, eased: 3 });
    expect(JSON.stringify(blow)).toContain("Resistance: 1d4 off damage that is Slashing, a 3.");
    expect(stand(storyId, sam()).hp).toBe(37);
    // Outside a fight nothing is a turn: the next blow is eased too, and so is damage dealt by hand.
    strike(storyId, sam(), {}, sarah());
    expect(stand(storyId, sam()).hp).toBe(34);
    expect(hurt(storyId, sam(), 10, "Slashing").book).toMatchObject({ taken: 7, eased: 3 });
    // Another type is not eased, and damage with no type said is not either.
    expect(hurt(storyId, sam(), 5, "Fire").book).toMatchObject({ taken: 5 });
    expect(hurt(storyId, sam(), 5).book).toMatchObject({ taken: 5 });
    expect(stand(storyId, sam()).hp).toBe(17);
    // In a fight: "only once per turn".
    fight(storyId);
    until(storyId, sarah());
    expect(strike(storyId, sam(), {}, sarah()).book).toMatchObject({ taken: 3, eased: 3 });
    const second = hurt(storyId, sam(), 4, "Slashing").book as { taken: number; eased?: number };
    expect(second.taken).toBe(4);
    expect(second.eased).toBeUndefined();
    next(storyId);
    expect(hurt(storyId, sam(), 4, "Slashing").book).toMatchObject({ taken: 1, eased: 3 });
  });

  it("Heroism outside a fight gives its Temporary Hit Points at once, and keeps Frightened from counting", async () => {
    const storyId = await ready({ cls: "bard", names: ["Heroism", "Hex"] });
    const card = BOOK_CONDITIONS.find((c) => c.name === "Frightened")!;
    const frightened: ConditionInput = { ...card, cause: "", target: "", how: "", strength: 2, seen: "open" };
    giveCondition(t.world, frightened, { personId: sarah(), origin: "player", since: "" });
    const counted = (): string[] => countedConditions(t.world, storyId, sarah()).map((c) => c.name);
    expect(counted()).toContain("Frightened");
    expect(() => cast(storyId, { spell: "Heroism", targets: [sam(), sarah()] })).toThrow("Heroism is for one creature with a level 1 spell slot.");
    // With nobody named it is on its caster, who has the Temporary Hit Points at once: their Charisma modifier, 3.
    cast(storyId, { spell: "Heroism", targets: [] });
    expect(stand(storyId, sam()).temp).toBe(3);
    expect(counted()).toContain("Frightened");
    // A level 2 spell slot takes two.
    expect(() => cast(storyId, { spell: "Heroism", slot: 2, targets: [sam(), sarah(), walter()] })).toThrow("Heroism is for at most 2 creatures with a level 2 spell slot.");
    cast(storyId, { spell: "Heroism", slot: 2, targets: [sam(), sarah()] });
    expect(stand(storyId, sarah()).temp).toBe(3);
    expect(counted()).not.toContain("Frightened");
    // Let go of, the fear counts again.
    cast(storyId, { stop: true });
    expect(counted()).toContain("Frightened");
  });

  it("Heroism in a fight gives its Temporary Hit Points as each of their turns begins", async () => {
    const storyId = await ready({ cls: "bard", names: ["Heroism"] });
    fight(storyId);
    until(storyId, sam());
    cast(storyId, { spell: "Heroism", targets: [] });
    // Their turn had begun already: nothing yet.
    expect(stand(storyId, sam()).temp).toBe(0);
    next(storyId);
    until(storyId, sam());
    expect(stand(storyId, sam()).temp).toBe(3);
    const line = JSON.parse(t.world.listMessages(storyId).at(-1)!.data!) as DiceRoll;
    expect(line.fight).toMatchObject({ type: "turn", turn: sam() });
    expect(line.book).toMatchObject({ type: "temp", personId: sam(), amount: 3 });
    // Some of them lost, they are 3 again a turn later; with 3 already, the line gives nothing.
    hurt(storyId, sam(), 2);
    expect(stand(storyId, sam()).temp).toBe(1);
    next(storyId);
    until(storyId, sam());
    expect(stand(storyId, sam()).temp).toBe(3);
    next(storyId);
    until(storyId, sam());
    expect((JSON.parse(t.world.listMessages(storyId).at(-1)!.data!) as DiceRoll).book).toBeUndefined();
  });

  it("False Life gives its caster 2d4 + 4 Temporary Hit Points, 5 more for each slot level above 1, and the higher number stays", async () => {
    const storyId = await ready({ cls: "wizard", ability: "int", names: ["False Life"] });
    expect(() => cast(storyId, { spell: "False Life", targets: [sarah()] })).toThrow("False Life is its caster's own: its range is Self.");
    const first = cast(storyId, { spell: "False Life", targets: [] });
    expect(stand(storyId, sam()).temp).toBe(10);
    expect(first.cast!.own).toContain("False Life: 2d4 + 4 Temporary Hit Points, a 3 and a 3: 10.");
    cast(storyId, { spell: "False Life", slot: 2, targets: [] });
    expect(stand(storyId, sam()).temp).toBe(15);
    const lower = cast(storyId, { spell: "False Life", slot: 1, targets: [] });
    expect(stand(storyId, sam()).temp).toBe(15);
    expect(lower.cast!.own).toContain("False Life: 2d4 + 4 Temporary Hit Points, a 3 and a 3: 10. They keep the 15 they have: Temporary Hit Points are never added together.");
  });

  it("a Warlock's Fiendish Vigor casts False Life for the highest number, with no roll and no spell slot", async () => {
    const storyId = await ready({ cls: "warlock", names: [{ name: "False Life", per: -1 }], picks: { invocations: ["fiendish-vigor"] } });
    const slots = viewOf(storyId).slots;
    const vigor = cast(storyId, { spell: "False Life", targets: [] });
    expect(stand(storyId, sam()).temp).toBe(12);
    expect(vigor.cast!.own).toContain("Fiendish Vigor: no roll, each d4 counts as a 4. 12 Temporary Hit Points.");
    expect(viewOf(storyId).slots).toEqual(slots);
  });

  it("Divine Favor adds 1d4 Radiant to hits with a weapon for as long as a fight keeps it", async () => {
    const storyId = await ready({ cls: "paladin", names: ["Divine Favor"], attacks: [hard, { name: "Unarmed Strike", reach: "melee", span: "reach 5 ft.", bonus: 2, damage: [{ count: 0, sides: 0, plus: 1, kind: "Bludgeoning" }], rider: "" }] });
    fight(storyId);
    until(storyId, sam());
    expect(() => cast(storyId, { spell: "Divine Favor", targets: [sarah()] })).toThrow("Divine Favor is its caster's own: its range is Self.");
    const favor = cast(storyId, { spell: "Divine Favor", targets: [] });
    expect(favor.spends?.costs).toEqual(["bonus", "slot"]);
    const blow = strike(storyId, sarah());
    expect(dealt(blow)).toEqual([
      ["Slashing", 6],
      ["Radiant", 3],
    ]);
    expect(blow.attack!.because).toContain("Divine Favor: 1d4 Radiant damage more.");
    // "Your attacks with weapons": an Unarmed Strike is none.
    next(storyId);
    until(storyId, sam());
    expect(dealt(strike(storyId, sarah(), { attack: "Unarmed Strike" }))).toEqual([["Bludgeoning", 1]]);
  });

  it("Shillelagh has a Club or Quarterstaff strike with the spellcasting ability, for a d8, and its damage can be Force", async () => {
    const druid = { ...SCORES, wis: 16 };
    const storyId = await ready({ cls: "druid", ability: "wis", names: ["Shillelagh"], attacks: [staff, sword], scores: druid });
    fight(storyId);
    until(storyId, sam());
    // Without it: Strength, a d6.
    const before = strike(storyId, sarah());
    expect(before.attack!.bonus).toBe(2);
    expect(dealt(before)).toEqual([["Bludgeoning", 3]]);
    next(storyId);
    until(storyId, sam());
    expect(cast(storyId, { spell: "Shillelagh", targets: [] }).spends?.costs).toEqual(["bonus"]);
    const view = viewOf(storyId);
    expect(view.cudgel).toBe(true);
    const cls = classStateOf(sheetOf(t.world, sam()));
    expect(strikeTicks(cls, [], "melee", { attack: "Quarterstaff", ...casterScene(view) }).map((x) => x.id)).toContain("shillelagh-force");
    expect(strikeTicks(cls, [], "melee", { attack: "Longsword", ...casterScene(view) }).map((x) => x.id)).not.toContain("shillelagh-force");
    // With it: Wisdom, +3 in place of +0, and 1d8.
    const blow = strike(storyId, sarah());
    expect(blow.attack!.bonus).toBe(5);
    expect(dealt(blow)).toEqual([["Bludgeoning", 6]]);
    expect(blow.attack!.damage[0]!.sides).toBe(8);
    expect(blow.attack!.because).toEqual(expect.arrayContaining(["Shillelagh: made with their Wisdom, 3 in place of 0.", "Shillelagh: the weapon's damage die is 1d8."]));
    // Its damage as Force, by the tick.
    next(storyId);
    until(storyId, sam());
    expect(dealt(strike(storyId, sarah(), { extras: ["shillelagh-force"] }))).toEqual([["Force", 6]]);
    // Another weapon is as it was.
    next(storyId);
    until(storyId, sam());
    const other = strike(storyId, sarah(), { attack: "Longsword" });
    expect(other.attack!.bonus).toBe(2);
    expect(dealt(other)).toEqual([["Slashing", 3]]);
  });

  it("Shillelagh's die is a d10 from level 5", async () => {
    const storyId = await ready({ cls: "druid", level: 5, ability: "wis", names: ["Shillelagh"], attacks: [{ ...staff, bonus: 3 }], scores: { ...SCORES, wis: 16 } });
    fight(storyId);
    until(storyId, sam());
    cast(storyId, { spell: "Shillelagh", targets: [] });
    const blow = strike(storyId, sarah());
    expect(blow.attack!.damage[0]!.sides).toBe(10);
    expect(blow.attack!.bonus).toBe(6);
  });

  it("True Strike makes one attack with a weapon with the spellcasting ability, for the Magic action", async () => {
    const storyId = await ready({ cls: "sorcerer", level: 5, names: ["True Strike"], attacks: [{ ...sword, bonus: 3 }] });
    const view = viewOf(storyId);
    const cls = classStateOf(sheetOf(t.world, sam()));
    expect(strikeTicks(cls, [], "melee", { attack: "Longsword", ...casterScene(view) }).map((x) => x.id)).toEqual(expect.arrayContaining(["true-strike", "true-strike-radiant"]));
    // Charisma, +3 in place of Strength's +0, and at level 5 a d6 of Radiant damage besides.
    const blow = strike(storyId, sarah(), { extras: ["true-strike"] });
    expect(blow.attack!.bonus).toBe(6);
    expect(dealt(blow)).toEqual([
      ["Slashing", 6],
      ["Radiant", 3],
    ]);
    expect(blow.attack!.because).toEqual(expect.arrayContaining(["True Strike: made with their Charisma, 3 in place of 0.", "True Strike: 1d6 Radiant damage more."]));
    expect(blow.attack!.extras).toContain("true-strike");
    // All of it Radiant, by the second tick.
    expect(dealt(strike(storyId, sarah(), { extras: ["true-strike", "true-strike-radiant"] }))).toEqual([
      ["Radiant", 6],
      ["Radiant", 3],
    ]);
    // Without the tick it is an attack like any other.
    const plainly = strike(storyId, sarah());
    expect(plainly.attack!.bonus).toBe(3);
    expect(dealt(plainly)).toEqual([["Slashing", 3]]);
    // In a fight it takes the Magic action: nothing is left for an attack after it, or for it after an attack.
    fight(storyId);
    until(storyId, sam());
    const cantrip = strike(storyId, sarah(), { extras: ["true-strike"] });
    expect(cantrip.spends?.costs).toEqual(["magic"]);
    expect(() => strike(storyId, sarah())).toThrow();
    expect(() => strike(storyId, sarah(), { extras: ["true-strike"] })).toThrow();
  });

  it("True Strike is for someone who has the cantrip", async () => {
    const storyId = await ready({ cls: "sorcerer", level: 5, names: ["Fire Bolt"], attacks: [{ ...sword, bonus: 3 }] });
    expect(casterScene(viewOf(storyId)).trueStrike).toBe(false);
    const blow = strike(storyId, sarah(), { extras: ["true-strike"] });
    expect(blow.attack!.bonus).toBe(3);
    expect(dealt(blow)).toEqual([["Slashing", 3]]);
  });
});
