// What goes with a hit by itself (docs/rulebook.md R216): a Rogue's Sneak Attack only with Advantage or an ally beside
// the target, and what is once a turn without anybody having to ask for it. Every rule is held against the book's sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { standOf } from "../../src/shared/rulebook-board.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { sneakWhy } from "../../src/shared/rulebook-sneak.ts";
import { freeTicks } from "../../src/shared/rulebook-strikes.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { boardNow } from "../../src/server/rulebook/board.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints } from "../../src/server/rulebook/full.ts";
import { grab } from "../../src/server/rulebook/grapple.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet, sheetOf } from "../../src/server/rulebook/light.ts";
import { tellInFight } from "../../src/server/rulebook/tell.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { offMap } from "../helpers/offmap.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const book = srd();
const words = (id: string): string =>
  book
    .section(id)!
    .section.blocks.map((b: RuleBlock) => ("text" in b ? b.text : ""))
    .join("\n")
    .replace(/\u2019/g, "'")
    .replace(/\*/g, "");

const SAM = "Sam Calloway";
const WALTER = "Walter Brask";

describe("what the book says", () => {
  it("a Sneak Attack is for Advantage, or for an ally who can act beside the target and no Disadvantage", () => {
    const sneak = words("classes/rogue/rogue-class-features/level-1-sneak-attack");
    expect(sneak).toContain("Once per turn, you can deal an extra 1d6 damage to one creature you hit with an attack roll if you have Advantage on the roll and the attack uses a Finesse or a Ranged weapon.");
    expect(sneak).toContain("You don't need Advantage on the attack roll if at least one of your allies is within 5 feet of the target, the ally doesn't have the Incapacitated condition, and you don't have Disadvantage on the attack roll.");
    expect(sneakWhy("advantage", false, WALTER)).toBe("");
    expect(sneakWhy("normal", true, WALTER)).toBe("");
    expect(sneakWhy("normal", false, WALTER)).toBe("Sneak Attack was left out: the attack has no Advantage, and no ally who can act is within 5 feet of Walter Brask.");
    expect(sneakWhy("disadvantage", true, WALTER)).toBe("Sneak Attack was left out: the attack is rolled with Disadvantage.");
    // Outside a fight nobody keeps who stands where: the player says.
    expect(sneakWhy("normal", undefined, WALTER)).toBe("");
    expect(sneakWhy("disadvantage", undefined, WALTER)).not.toBe("");
  });

  it("what is for their own turn, and what is for any", () => {
    expect(words("classes/cleric/cleric-class-features/level-7-blessed-strikes")).toContain("Once on each of your turns when you hit a creature with an attack roll using a weapon, you can cause the target to take an extra 1d8 Necrotic or Radiant damage");
    expect(words("classes/druid/druid-class-features/level-7-elemental-fury")).toContain("Once on each of your turns when you hit a creature with an attack roll using a weapon or a Beast form's attack in Wild Shape,");
    expect(words("classes/barbarian/barbarian-subclass-path-of-the-berserker/level-3-frenzy")).toContain("If you use Reckless Attack while your Rage is active, you deal extra damage to the first target you hit on your turn with a Strength-based attack.");
    expect(words("classes/ranger/ranger-subclass-hunter/level-3-hunters-prey")).toContain("You can deal this extra damage only once per turn.");
  });

  it("what goes by itself is what starts ticked, with the first kind of damage it offers", () => {
    const tick = (id: string, start: boolean, kinds?: readonly string[]) => ({ id, name: id, says: "", start, ...(kinds ? { kinds } : {}) });
    expect(freeTicks([tick("a", true), tick("b", false), tick("c", true, ["Cold", "Fire"])] as never)).toEqual(["a", "c:Cold"]);
  });
});

type AttackRoll = NonNullable<DiceRoll["attack"]>;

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
  const scores = { str: 14, dex: 16, con: 10, int: 10, wis: 16, cha: 10 };
  const vitals = (initiative: number, hpMax = 200) => ({ hpMax, ac: 12, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: false });
  const blade = { name: "Shortsword", reach: "melee" as const, span: "reach 5 ft.", bonus: 6, damage: [{ count: 1, sides: 6, plus: 3, kind: "Piercing" as const }], rider: "" };
  const bow = { name: "Shortbow", reach: "ranged" as const, span: "range 80/320 ft.", bonus: 6, damage: [{ count: 1, sides: 6, plus: 3, kind: "Piercing" as const }], rider: "" };
  const of = (cls: string, level: number, more: Record<string, unknown> = {}) => ({ character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores, subclass: level >= 3, ...more } } });

  const now = (storyId: number) => fightNow(t.world, storyId)!;
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 8 && now(storyId).turn !== who; n++) next(storyId);
    expect(now(storyId).turn).toBe(who);
  };
  /** Sam and Sarah against Walter, in that order, with Sam's turn first. */
  const begun = async (sheet: Record<string, unknown> = of("rogue", 1), more: { ground?: string; sarah?: Record<string, unknown> } = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores, proficiency: 3, vitals: vitals(9), attacks: [blade, bow], ...sheet } as never);
    setSheet(t.world, sarah(), { scores, proficiency: 3, vitals: vitals(5), attacks: [blade, bow], ...more.sarah } as never);
    setSheet(t.world, walter(), { scores, proficiency: 3, vitals: vitals(1), attacks: [blade] } as never);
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
  /** A blow as the app strikes it when nobody was asked what goes with it. */
  const blow = (storyId: number, more: Record<string, unknown> = {}, by = sam()): AttackRoll => attackWith(t.world, storyId, { personId: by, targetId: walter(), attack: "Shortsword", ...more }, quiet).attack!;
  const lines = (storyId: number) => t.play.getState(t.world, storyId).messages.flatMap((m) => (m.dice ? [{ text: m.text, dice: m.dice }] : []));
  /** Sarah steps up to Walter and strikes in her own turn, and it is Sam's again. */
  const withSarah = (storyId: number): void => {
    until(storyId, sarah());
    blow(storyId, {}, sarah());
    until(storyId, sam());
  };
  const condition = (who: number, name: string): void => {
    const input: ConditionInput = { ...BOOK_CONDITIONS.find((c) => c.name === name)!, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };
  const ALONE = "Sneak Attack was left out: the attack has no Advantage, and no ally who can act is within 5 feet of Walter Brask.";

  it("alone against somebody there is no Sneak Attack, whoever ticks it, and it is not used up", async () => {
    const storyId = await begun();
    const made = blow(storyId, { extras: ["sneak-attack"] });
    expect(made).toMatchObject({ hit: true, mode: "normal" });
    expect(made.extras).toBeUndefined();
    expect(made.damage).toHaveLength(1);
    expect(made.because).toContain(ALONE);
    // In Sarah's turn, with Advantage on a blow at somebody who turns to run, it is still there.
    withSarah(storyId);
    expect(blow(storyId).extras).toEqual(["sneak-attack"]);
  });

  it("with an ally beside the target it goes with the hit by itself, and once in the turn", async () => {
    const storyId = await begun();
    withSarah(storyId);
    const made = blow(storyId);
    expect(made.extras).toEqual(["sneak-attack"]);
    expect(made.damage).toHaveLength(2);
    expect(made.because.join(" ")).not.toContain("left out");
    // Anybody's next turn is another one: "Once per turn".
    next(storyId);
    const back = attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Shortsword" }, { writing: false, chance: "An Opportunity Attack, as Walter Brask leaves their reach." }).attack!;
    expect(back.extras).toEqual(["sneak-attack"]);
  });

  it("a shot from afar has it too, and unticked it stays out", async () => {
    const storyId = await begun();
    withSarah(storyId);
    const plain = blow(storyId, { attack: "Shortbow", how: "ranged", extras: [] });
    expect([plain.extras, plain.damage.length]).toEqual([undefined, 1]);
    withSarah(storyId);
    expect(blow(storyId, { attack: "Shortbow", how: "ranged" }).extras).toEqual(["sneak-attack"]);
  });

  it("with Advantage nobody need stand there, and with Disadvantage it does not help that somebody does", async () => {
    const storyId = await begun();
    withSarah(storyId);
    const hard = blow(storyId, { disadvantage: true });
    expect(hard.extras).toBeUndefined();
    expect(hard.because).toContain("Sneak Attack was left out: the attack is rolled with Disadvantage.");
    // One of each is neither: "you don't have Disadvantage on the attack roll".
    until(storyId, sarah());
    until(storyId, sam());
    expect(blow(storyId, { advantage: true, disadvantage: true })).toMatchObject({ mode: "normal", extras: ["sneak-attack"] });
    const alone = await begun();
    expect(blow(alone, { advantage: true }).extras).toEqual(["sneak-attack"]);
  });

  it("an ally who cannot act, or is down, is no help", async () => {
    for (const fate of ["Stunned", "down"]) {
      const storyId = await begun();
      withSarah(storyId);
      if (fate === "down") changeHitPoints(t.world, storyId, { action: "damage", personId: sarah(), amount: 200 }, quiet);
      else condition(sarah(), fate);
      const made = blow(storyId);
      expect(made.extras, fate).toBeUndefined();
      expect(made.because, fate).toContain(ALONE);
      t.cleanup();
      t = makeTestApp();
      t.connect({});
      setSetting(t.world, { mode: "full" });
    }
  });

  it("a Cunning Strike has nothing to be paid with then, and goes with it", async () => {
    const storyId = await begun(of("rogue", 5));
    const made = blow(storyId, { extras: ["sneak-attack", "cunning-strike"] });
    expect(made.extras).toBeUndefined();
    withSarah(storyId);
    expect(blow(storyId, { extras: ["sneak-attack", "cunning-strike"] })).toMatchObject({ extras: ["sneak-attack", "cunning-strike"] });
  });

  it("told in words, got ready, or struck by a Rogue who plays their own turn, it is there without a tick", async () => {
    const storyId = await begun();
    withSarah(storyId);
    await tellInFight(t.app, t.world, storyId, { text: "I strike Walter Brask" }, quiet);
    expect(lines(storyId).findLast((l) => l.dice.attack)!.dice.attack).toMatchObject({ personId: sam(), extras: ["sneak-attack"] });

    withSarah(storyId);
    grab(t.world, storyId, { personId: sam(), targetId: sam(), does: "ready", on: "attacks", attack: "Shortsword" } as never, quiet);
    until(storyId, walter());
    attackWith(t.world, storyId, { personId: walter(), targetId: sam(), attack: "Shortsword" }, quiet);
    next(storyId);
    expect(lines(storyId).findLast((l) => l.dice.fires !== undefined)!.dice.attack).toMatchObject({ personId: sam(), extras: ["sneak-attack"] });
  });

  it("a party member who is a Rogue has theirs when the app plays them", async () => {
    const storyId = await begun({}, { sarah: of("rogue", 1) });
    blow(storyId);
    next(storyId);
    fightDo(t.world, storyId, { do: "play" }, quiet);
    const hers = lines(storyId).findLast((l) => l.dice.attack?.personId === sarah())!.dice.attack!;
    expect(hers).toMatchObject({ hit: true, extras: ["sneak-attack"] });
  });

  it("a Cleric's Divine Strike goes with the first hit of their turn by itself, and with none in another's", async () => {
    const storyId = await begun(of("cleric", 7, { picks: { "blessed-strikes": ["divine-strike"] } }));
    const first = blow(storyId);
    expect(first.extras).toEqual(["divine-strike"]);
    expect(first.damage.at(-1)).toMatchObject({ kind: "Radiant" });
    next(storyId);
    const back = attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Shortsword" }, { writing: false, chance: "An Opportunity Attack, as Walter Brask leaves their reach." }).attack!;
    expect([back.extras, back.damage.length]).toEqual([undefined, 1]);
  });

  describe("Pack Tactics", () => {
    const packed = { features: ["pack-tactics"] };
    const WHY = "Pack Tactics: Advantage, with an ally who can act within 5 feet of Walter Brask.";

    it("gives Advantage when one of theirs who can act stands beside the target, and not before", async () => {
      const storyId = await begun(packed);
      const alone = blow(storyId);
      expect([alone.mode, alone.because.includes(WHY)]).toEqual(["normal", false]);
      // The Shortsword is no weapon they have mastered, so nothing else makes the next one easier.
      withSarah(storyId);
      const both = blow(storyId);
      expect(both.mode).toBe("advantage");
      expect(both.because).toContain(WHY);
      expect(both.because).not.toContain("Advantage, as asked.");
      // Sarah has no such trait: that Sam stands there is nothing to her.
      until(storyId, sarah());
      expect(blow(storyId, {}, sarah()).mode).toBe("normal");
      until(storyId, sam());
      condition(sarah(), "Stunned");
      expect(blow(storyId).mode).toBe("normal");
    });

    it("is for a shot as well, in anybody's turn, and for nobody outside a fight", async () => {
      const storyId = await begun(packed);
      withSarah(storyId);
      next(storyId);
      const back = attackWith(t.world, storyId, { personId: sam(), targetId: walter(), attack: "Shortsword" }, { writing: false, chance: "An Opportunity Attack, as Walter Brask leaves their reach." }).attack!;
      expect(back.because).toContain(WHY);
      until(storyId, sam());
      expect(blow(storyId, { attack: "Shortbow", how: "ranged" }).because).toContain(WHY);
      fightDo(t.world, storyId, { do: "end" }, quiet);
      expect(blow(storyId)).toMatchObject({ mode: "normal" });
    });

    it("a pair of wolves from the book: the first strikes plainly, the second with Advantage", async () => {
      const storyId = await startStory(t, [WALTER, "Sarah"]);
      setSheet(t.world, sam(), { scores, proficiency: 3, vitals: vitals(9), attacks: [blade] } as never);
      setSheet(t.world, sarah(), { scores, proficiency: 3, vitals: vitals(8), attacks: [blade] } as never);
      t.play.send(t.world, storyId, { text: "This comes to blows: against Wolf x2; for a fight at the gate.", note: "" });
      await t.play.settled(t.world, storyId);
      offMap(t.world, storyId);
      const wolves = now(storyId).fighters.filter((f) => f.side === "against");
      expect(wolves).toHaveLength(2);
      for (const w of wolves) expect(sheetOf(t.world, w.personId).features).toEqual(["pack-tactics"]);
      const bites: AttackRoll[] = [];
      for (const w of wolves) {
        until(storyId, w.personId);
        bites.push(attackWith(t.world, storyId, { personId: w.personId, targetId: sam(), attack: "Bite" }, quiet).attack!);
      }
      expect(bites.map((b) => b.mode)).toEqual(["normal", "advantage"]);
      expect(bites[1]!.because).toContain("Pack Tactics: Advantage, with an ally who can act within 5 feet of Sam Calloway.");
    });
  });

  describe("on a map", () => {
    const at = (storyId: number, who: number) => standOf(boardNow(t.world, storyId)!, who)!;
    /** Somebody stands so many squares from Walter now. */
    const puts = (storyId: number, who: number, off: number): void => {
      const w = at(storyId, walter());
      const moved = { personId: who, left: [], near: [], path: [{ x: w.x, y: w.y - off }] };
      t.world.addMessage({ storyId, sceneId: t.world.currentScene(storyId)!.id, turnId: null, role: "event", kind: "dice", text: "x", data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell: { who: "x", you: "", says: "", moved } } });
    };

    it("beside them is the next square, and two squares off is not", async () => {
      const storyId = await begun(of("rogue", 1), { ground: "open" });
      const shot = { attack: "Shortbow", how: "ranged" };
      puts(storyId, sarah(), 2);
      expect(blow(storyId, shot).because).toContain(ALONE);
      until(storyId, sarah());
      until(storyId, walter());
      until(storyId, sam());
      puts(storyId, sarah(), 1);
      expect(blow(storyId, shot).extras).toEqual(["sneak-attack"]);
    });
  });
});
