// Mirror Image played by the app: the duplicates its casting leaves, the d6 thrown for each when an attack roll hits
// whoever has them, the duplicate that is hit instead, and who the spell does nothing against
// (docs/rulebook.md R103). Every rule is held against the rule book's own sentence.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CreatureEntry, RuleBlock } from "../../src/shared/rulebook.ts";
import { attackLine, type AttackRoll } from "../../src/shared/rulebook-attack.ts";
import { CLASS_NOTES } from "../../src/shared/rulebook-classes.ts";
import { featureOf, featuresFromStatBlock } from "../../src/shared/rulebook-features.ts";
import { DUPLICATES, IMAGE_AT, IMAGE_SIDES, imageSays, imageStruck, imageWhy, unfooledWhy } from "../../src/shared/rulebook-image.ts";
import { givenWords, lastingOf, type Given, type LastingLine } from "../../src/shared/rulebook-lasting.ts";
import { givenFrom } from "../../src/shared/rulebook-leaves.ts";
import { INVOCATIONS } from "../../src/shared/rulebook-picks.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import { castResultWords, givenShort, strikeWords } from "../../src/shared/rulebook-short.ts";
import { SPELL_LEAVES, spellKeeps } from "../../src/shared/rulebook-spell-leaves.ts";
import { castRollLine, type CastResult } from "../../src/shared/rulebook-spells.ts";
import { turnsLeft } from "../../src/shared/rulebook-turn.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { answerHit, answersNow } from "../../src/server/rulebook/answer.ts";
import { attackWith } from "../../src/server/rulebook/attack.ts";
import { castSpell, castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { imageKept, imageOn, unfooled } from "../../src/server/rulebook/image.ts";
import { inspireView, throwAgain } from "../../src/server/rulebook/inspire.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { lastingNow, turnLeftNow } from "../../src/server/rulebook/stance.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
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
    .replace(/\u2212/g, "-")
    .replace(/\*/g, "");
/** A section's words as the book prints them, with a plain apostrophe and minus sign and no marks for italics. */
const words = (id: string): string => plainWords((book.section(id) ?? fail(`no section ${id}`)).section.blocks);
const spell = (id: string): string => plainWords((book.entry(id) ?? fail(`no entry ${id}`)).at.section.blocks);
const entry = (id: string): { duration: string; castingTime: string; level: number; concentration: boolean; range: string } => (book.entry(id) ?? fail(`no entry ${id}`)).entry as never;
const creatures = book.ofKind("creature") as CreatureEntry[];

describe("what the book says", () => {
  it("Mirror Image: three duplicates, a d6 for each when an attack roll hits, a 3 or higher and one is hit instead", () => {
    const text = spell("spell:mirror-image");
    expect(text).toContain("Three illusory duplicates of yourself appear in your space.");
    expect(text).toContain("Each time a creature hits you with an attack roll during the spell's duration, roll a d6 for each of your remaining duplicates.");
    expect(text).toContain("If any of the d6s rolls a 3 or higher, one of the duplicates is hit instead of you, and the duplicate is destroyed.");
    expect(text).toContain("The duplicates otherwise ignore all other damage and effects.");
    expect(text).toContain("The spell ends when all three duplicates are destroyed.");
    expect(entry("spell:mirror-image")).toMatchObject({ level: 2, castingTime: "Action", range: "Self", duration: "1 minute", concentration: false });
    expect([DUPLICATES, IMAGE_AT, IMAGE_SIDES]).toEqual([3, 3, 6]);
    expect(SPELL_LEAVES["Mirror Image"]).toEqual({ on: "self", leaves: [{ what: "duplicates", until: "minute", amount: 3 }] });
  });

  it("it does nothing against a creature that is Blinded or has Blindsight or Truesight", () => {
    expect(spell("spell:mirror-image")).toContain("A creature is unaffected by this spell if it has the Blinded condition, Blindsight, or Truesight.");
    expect(words("rules-glossary/rules-definitions/blindsight")).toContain("If you have Blindsight, you can see within a specific range without relying on physical sight.");
    expect(words("rules-glossary/rules-definitions/truesight")).toContain("Visual illusions appear transparent to you");
    // A Ranger's Blindsight and a Warlock's Truesight.
    expect(words("classes/ranger/ranger-class-features/level-18-feral-senses")).toContain("grants you Blindsight with a range of 30 feet");
    expect(words("classes/warlock/eldritch-invocation-options/witch-sight")).toContain("You have Truesight with a range of 30 feet.");
    expect(CLASS_NOTES.ranger.own.find((n) => n.name === "Feral Senses")).toMatchObject({ level: 18, ways: ["roll", "story"] });
    expect(INVOCATIONS.find((i) => i.id === "witch-sight")).toMatchObject({ from: 15 });
  });

  it("a stat block's Senses line names the sense, and its sheet then has it ticked", () => {
    const sensing = creatures.filter((c) => /\b(?:Blindsight|Truesight)\b/.test(c.fields.Senses ?? ""));
    expect(sensing).toHaveLength(99);
    expect(creatures).toHaveLength(336);
    for (const c of sensing) expect(sheetFromStatBlock(c, book.entry(c.id)?.statBlock ?? undefined).sheet.features, c.name).toContain("true-senses");
    const having = creatures.filter((c) => (sheetFromStatBlock(c, book.entry(c.id)?.statBlock ?? undefined).sheet.features ?? []).includes("true-senses"));
    expect(having).toHaveLength(99);
    // A wyrmling's reaches 10 feet and a Balor's 120: how far is not kept, since the app keeps no distances.
    const named = (name: string): string => creatures.find((c) => c.name === name)?.fields.Senses ?? fail(`no ${name}`);
    expect(named("Black Dragon Wyrmling")).toContain("Blindsight 10 ft.");
    expect(named("Balor")).toContain("Truesight 120 ft.");
    expect(named("Commoner")).not.toMatch(/Blindsight|Truesight/);
    // How far Blindsight reaches is kept since R116, for fog: beside the sense itself, which is all the duplicates ask.
    expect(featuresFromStatBlock(null, "Blindsight 60 ft.; Passive Perception 6")).toEqual(["true-senses", "blindsight"]);
    expect(featuresFromStatBlock(null, "Truesight 120 ft.; Passive Perception 16")).toEqual(["true-senses"]);
    expect(featuresFromStatBlock(null, "Darkvision 60 ft.; Passive Perception 12")).toEqual([]);
    expect(featuresFromStatBlock(null)).toEqual([]);
    expect(featureOf("true-senses")).toMatchObject({ name: "Blindsight or Truesight", section: "spells/spell-descriptions/mirror-image", full: true });
  });
});

describe("in words and numbers", () => {
  const ann = 1;
  const bo = 2;
  const cy = 3;
  const image = (amount = 3, more: Partial<Given> = {}): Given => ({ ...givenFrom(SPELL_LEAVES["Mirror Image"]!.leaves, { personId: ann, who: "Ann", speed: 30 }, ann, "Mirror Image", undefined, { held: false })[0]!, amount, ...more });
  const start: LastingLine = { fight: { type: "start", turn: ann, fighters: [ann, bo, cy].map((personId) => ({ personId, side: personId === ann ? "with" : "against" })) } } as LastingLine;
  const turn = (personId: number, round: number): LastingLine => ({ fight: { type: "turn", turn: personId, round } }) as LastingLine;
  const left = (lines: (LastingLine | null)[]): number[] => lastingOf(lines).filter((g) => g.what === "duplicates").map((g) => g.amount ?? 0);

  it("a 3 or higher on any of the d6s strikes a duplicate", () => {
    expect([[1, 2, 2], [2], [], [1, 2, 3], [6], [2, 5]].map(imageStruck)).toEqual([false, false, false, true, true, true]);
  });

  it("says how the d6s fell and what came of them", () => {
    expect(imageWhy("Mirror Image", "Ann", [4, 1, 2], 2)).toBe("Mirror Image: a d6 for each of the 3 duplicates of Ann came up 4, 1 and 2. A duplicate is hit instead of Ann and is destroyed. 2 are left.");
    expect(imageWhy("Mirror Image", "Ann", [1, 5], 1)).toBe("Mirror Image: a d6 for each of the 2 duplicates of Ann came up 1 and 5. A duplicate is hit instead of Ann and is destroyed. 1 is left.");
    expect(imageWhy("Mirror Image", "Ann", [3], 0)).toBe("Mirror Image: a d6 for the 1 duplicate of Ann came up 3. A duplicate is hit instead of Ann and is destroyed. It was the last: Mirror Image ends.");
    expect(imageWhy("Mirror Image", "Ann", [2, 1, 2], 3)).toBe("Mirror Image: a d6 for each of the 3 duplicates of Ann came up 2, 1 and 2. None is 3 or higher: the hit is Ann's own.");
    expect(imageWhy("Mirror Image", "Ann", [2], 1)).toBe("Mirror Image: a d6 for the 1 duplicate of Ann came up 2. It is not 3 or higher: the hit is Ann's own.");
    expect(unfooledWhy("Mirror Image", "Bo", "is Blinded")).toBe("Mirror Image does nothing against Bo, who is Blinded.");
    expect(imageSays("Ann", 2)).toBe("It strikes a duplicate of Ann, which is destroyed: nothing is done to Ann.");
    expect(imageSays("Ann", 0)).toBe("It strikes a duplicate of Ann, which is destroyed: nothing is done to Ann. That was the last of the duplicates.");
  });

  it("the duplicates are a thing a line can keep, with words for the screen", () => {
    expect(image()).toEqual({ what: "duplicates", personId: ann, who: "Ann", by: ann, source: "Mirror Image", until: "minute", cast: true, amount: 3 });
    expect(givenWords(image())).toBe("Ann has 3 illusory duplicates (an attack roll that hits them throws a d6 for each, and on a 3 or higher a duplicate is hit instead and is destroyed) for a minute.");
    expect(givenWords(image(1))).toContain("Ann has 1 illusory duplicate (");
    expect([givenShort(image()), givenShort(image(1))]).toEqual(["3 duplicates", "1 duplicate"]);
    expect(spellKeeps("Mirror Image", "Ann", false)).toContain("Ann has 3 illusory duplicates");
  });

  it("they are kept in a fight for a minute, counted from the casting however many are destroyed on the way", () => {
    const cast: LastingLine = { gives: [image()] };
    expect(left([cast])).toEqual([]);
    expect(left([start, cast])).toEqual([3]);
    // A line that destroys one gives the rest again in the first one's place.
    const two = imageKept(image(), 2);
    expect(two).toEqual({ gives: [{ ...image(2), passed: true }], lifts: [] });
    expect(left([start, cast, { attack: { personId: bo, targetId: ann, how: "melee", hit: false }, ...two }])).toEqual([2]);
    // Ten rounds on, as the caster's turn comes round, they are gone: the same whether one was destroyed in round 9 or none.
    const rounds = (upTo: number): LastingLine[] => Array.from({ length: upTo - 1 }, (_, i) => turn(ann, i + 2));
    expect(left([start, cast, ...rounds(10)])).toEqual([3]);
    expect(left([start, cast, ...rounds(11)])).toEqual([]);
    expect(left([start, cast, ...rounds(9), two, turn(ann, 10)])).toEqual([2]);
    expect(left([start, cast, ...rounds(9), two, turn(ann, 10), turn(ann, 11)])).toEqual([]);
    // Cast again while two stand, there are three: the new casting takes the first one's place.
    expect(left([start, cast, two, turn(ann, 2), cast])).toEqual([3]);
    // The last one ends the spell, and the fight's end ends it.
    const none = imageKept(image(1), 0);
    expect(none).toEqual({ gives: [], lifts: [{ personId: ann, what: "duplicates", by: ann, source: "Mirror Image" }] });
    expect(left([start, cast, none])).toEqual([]);
    expect(left([start, cast, { fight: { type: "end" } } as LastingLine])).toEqual([]);
  });

  const roll = (more: Partial<AttackRoll> = {}): AttackRoll => ({ personId: bo, who: "Bo", targetId: ann, target: "Ann", name: "Claw", how: "melee", mode: "normal", dice: [12], bonus: 4, penalty: 0, ac: 12, hit: false, crit: false, because: [], damage: [], rider: "", ...more });
  const struck = { dice: [4, 1, 2], left: 2, source: "Mirror Image" };

  it("the story's line says the roll and that a duplicate took it", () => {
    expect(attackLine(roll({ image: struck }))).toBe("Attack roll for Bo against Ann, with Claw: d20 rolled 12, plus 4, total 16 against Armor Class 12. It strikes a duplicate of Ann, which is destroyed: nothing is done to Ann.");
    expect(attackLine(roll())).toContain("It misses.");
    expect([strikeWords(roll({ image: struck })), strikeWords(roll()), strikeWords(roll({ hit: true }))]).toEqual(["hits a duplicate of", "misses", "hits"]);
    const result: CastResult = { targetId: ann, target: "Ann", damage: [], attack: { how: "ranged", mode: "normal", dice: [12], bonus: 4, penalty: 0, ac: 12, hit: false, crit: false, because: [], image: struck } };
    expect(castRollLine({ who: "Bo", spell: "Fire Bolt" }, result)).toBe("Attack roll for Bo against Ann, with Fire Bolt: d20 rolled 12, plus 4, total 16 against Armor Class 12. It strikes a duplicate of Ann, which is destroyed: nothing is done to Ann.");
    expect(castResultWords(result)).toBe("hit a duplicate");
  });

  it("an attack roll that struck a duplicate did not miss them: nothing that answers a miss is set off", () => {
    const fight = { fight: { type: "turn" as const, turn: bo, who: "", round: 1, fresh: false, skipped: [], note: "" } };
    const missedBy = (attack: Partial<AttackRoll>): number[] => turnsLeft([fight, { attack, spends: { personId: bo, costs: ["attack"] } }])(ann).missedBy;
    expect(missedBy(roll())).toEqual([bo]);
    expect(missedBy(roll({ image: struck }))).toEqual([]);
  });
});

describe("in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;
  /** The d6s still to fall, in turn; then 1s. Every other die is a 2. */
  let d6s: number[] = [];
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    d6s = [];
    bookDice.d20 = () => 10;
    bookDice.die = (sides) => (sides === 6 ? (d6s.shift() ?? 1) : 2);
    setSetting(t.world, { mode: "full" });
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
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const dice = (storyId: number): { text: string; dice: DiceRoll }[] =>
    state(storyId)
      .messages.filter((m) => m.kind === "dice" && m.dice)
      .map((m) => ({ text: m.text, dice: m.dice! }));
  const said = (storyId: number): string => dice(storyId).at(-1)!.text;
  const d20s = (...ns: number[]): void => {
    let i = 0;
    bookDice.d20 = () => ns[Math.min(i++, ns.length - 1)]!;
  };
  const duplicates = (storyId: number, who: number): number => imageOn(t.world, storyId, who)?.amount ?? 0;
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const cast = (storyId: number, by: number, name: string, targets: number[] = [], more: Record<string, unknown> = {}): DiceRoll => castSpell(t.world, storyId, { personId: by, spell: name, targets, ...more }, quiet);
  const hit = (storyId: number, by: number, at: number, attack = "Fists"): DiceRoll => attackWith(t.world, storyId, { personId: by, targetId: at, attack }, quiet);
  const slots = (storyId: number, who: number, level: number): number => castingView(t.world, storyId).find((c) => c.personId === who)!.slots[level - 1]!.left;
  const turn = (storyId: number): number => fightNow(t.world, storyId)!.turn;
  const until = (storyId: number, who: number): void => {
    for (let n = 0; n < 6 && turn(storyId) !== who; n++) fightDo(t.world, storyId, { do: "next" }, quiet);
    expect(turn(storyId)).toBe(who);
  };
  const give = (who: number, name: string): unknown => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name)!;
    const input: ConditionInput = { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open" };
    return giveCondition(t.world, input, { personId: who, origin: "player", since: "" });
  };

  const plain = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: false, ...more });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const SPELLS = ["Mirror Image", "Shield", "Fire Bolt", "Scorching Ray", "Acid Arrow", "Sacred Flame", "Burning Hands", "Magic Missile", "Ray of Frost"];
  const casting = () => ({ ability: "int", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: SPELLS.map((name) => ({ name, per: 0, asLevel: 0 })) });
  /** Everyone has an Armor Class of 12 and hits with +5: a 10 on the d20 is 15, a hit; a 4 is 9, a miss. */
  const ready = async (his: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    setSheet(t.world, sam(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting(), ...mine } as never);
    setSheet(t.world, sarah(), { scores: plain, proficiency: 3, vitals: vitals(60), attacks: [fists], casting: casting() } as never);
    setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], casting: casting(), ...his } as never);
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const fight = (storyId: number): void => {
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, quiet);
  };
  /** A fight with Sam and Sarah against Walter, Sam's Mirror Image cast, and Walter's turn. */
  const mirrored = async (his: Record<string, unknown> = {}, mine: Record<string, unknown> = {}): Promise<number> => {
    const storyId = await ready(his, mine);
    fight(storyId);
    until(storyId, sam());
    cast(storyId, sam(), "Mirror Image");
    until(storyId, walter());
    return storyId;
  };

  describe("the casting", () => {
    it("cast in a fight, its line leaves three duplicates around the caster for a minute", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      const made = cast(storyId, sam(), "Mirror Image");
      expect(made.gives).toEqual([{ what: "duplicates", personId: sam(), who: "Sam Calloway", by: sam(), source: "Mirror Image", until: "minute", cast: true, amount: 3 }]);
      // "Casting Time: Action", a level 2 spell slot, and no Concentration.
      expect(made.spends).toEqual({ personId: sam(), costs: ["magic", "slot"] });
      expect(made.cast).toMatchObject({ how: "slot", slot: 2, concentration: false });
      expect(slots(storyId, sam(), 2)).toBe(3);
      expect(said(storyId)).toBe("Spell. Sam Calloway casts Mirror Image.");
      expect(duplicates(storyId, sam())).toBe(3);
      expect(duplicates(storyId, sarah())).toBe(0);
    });

    it("it is for its caster alone: Range, Self", async () => {
      const storyId = await ready();
      fight(storyId);
      until(storyId, sam());
      cast(storyId, sam(), "Mirror Image", [sarah()]);
      expect(duplicates(storyId, sam())).toBe(3);
      expect(duplicates(storyId, sarah())).toBe(0);
    });

    it("outside a fight nothing is kept: its minute is counted in rounds", async () => {
      const storyId = await ready();
      expect(cast(storyId, sam(), "Mirror Image")).not.toHaveProperty("gives");
      d6s = [6, 6, 6];
      expect(hit(storyId, walter(), sam()).attack).toMatchObject({ hit: true });
      expect(d6s).toEqual([6, 6, 6]);
    });
  });

  describe("an attack roll that hits", () => {
    it("throws a d6 for each duplicate, and on a 3 or higher a duplicate is hit instead: no damage, and one fewer", async () => {
      const storyId = await mirrored();
      d6s = [1, 4, 2];
      const made = hit(storyId, walter(), sam());
      // The roll itself hit: 15 against Armor Class 12.
      expect(made).toMatchObject({ rolled: 10, total: 15 });
      expect(made.attack).toMatchObject({ hit: false, crit: false, damage: [], image: { dice: [1, 4, 2], left: 2, source: "Mirror Image" } });
      expect(made.attack!.because).toContain("Mirror Image: a d6 for each of the 3 duplicates of Sam Calloway came up 1, 4 and 2. A duplicate is hit instead of Sam Calloway and is destroyed. 2 are left.");
      expect(made).not.toHaveProperty("book");
      expect(said(storyId)).toBe("Attack roll for Walter Brask against Sam Calloway, with Fists: d20 rolled 10, plus 5, total 15 against Armor Class 12. It strikes a duplicate of Sam Calloway, which is destroyed: nothing is done to Sam Calloway.");
      expect(hp(storyId, sam())).toBe(60);
      expect(made.gives).toEqual([{ what: "duplicates", personId: sam(), who: "Sam Calloway", by: sam(), source: "Mirror Image", until: "minute", cast: true, amount: 2, passed: true }]);
      expect(duplicates(storyId, sam())).toBe(2);
      // The attack was made and is spent, like any.
      expect(turnLeftNow(t.world, storyId, walter())!.left).toMatchObject({ acted: true });
    });

    it("with every d6 under 3 the hit is their own, and the duplicates stand", async () => {
      const storyId = await mirrored();
      d6s = [2, 1, 2];
      const made = hit(storyId, walter(), sam());
      expect(made.attack).toMatchObject({ hit: true });
      expect(made.attack).not.toHaveProperty("image");
      expect(made.attack!.because).toContain("Mirror Image: a d6 for each of the 3 duplicates of Sam Calloway came up 2, 1 and 2. None is 3 or higher: the hit is Sam Calloway's own.");
      // 1d4 + 2 with every die a 2.
      expect(hp(storyId, sam())).toBe(56);
      expect(made).not.toHaveProperty("gives");
      expect(duplicates(storyId, sam())).toBe(3);
    });

    it("a d6 for each that is left, and the third one destroyed ends the spell", async () => {
      const storyId = await mirrored({ multiattack: "He makes four Fists attacks." });
      d6s = [3, 1, 1];
      expect(hit(storyId, walter(), sam()).attack!.image).toMatchObject({ dice: [3, 1, 1], left: 2 });
      d6s = [1, 5];
      expect(hit(storyId, walter(), sam()).attack!.image).toMatchObject({ dice: [1, 5], left: 1 });
      d6s = [6];
      const last = hit(storyId, walter(), sam());
      expect(last.attack!.image).toMatchObject({ dice: [6], left: 0 });
      expect(last.lifts).toEqual([{ personId: sam(), what: "duplicates", by: sam(), source: "Mirror Image" }]);
      expect(last).not.toHaveProperty("gives");
      expect(said(storyId)).toContain("It strikes a duplicate of Sam Calloway, which is destroyed: nothing is done to Sam Calloway. That was the last of the duplicates.");
      expect(duplicates(storyId, sam())).toBe(0);
      expect(lastingNow(t.world, storyId).filter((g) => g.personId === sam())).toEqual([]);
      // With none left no d6 is thrown, and the next hit is his.
      d6s = [6, 6, 6];
      expect(hit(storyId, walter(), sam()).attack).toMatchObject({ hit: true });
      expect(d6s).toEqual([6, 6, 6]);
      expect(hp(storyId, sam())).toBe(56);
    });

    it("a roll that misses throws no d6: only a hit is met by the duplicates", async () => {
      const storyId = await mirrored();
      d6s = [6, 6, 6];
      d20s(4);
      const made = hit(storyId, walter(), sam());
      expect(made.attack).toMatchObject({ hit: false });
      expect(made.attack).not.toHaveProperty("image");
      expect(d6s).toEqual([6, 6, 6]);
      expect(duplicates(storyId, sam())).toBe(3);
    });

    it("a Critical Hit that strikes a duplicate is no Critical Hit on anyone", async () => {
      const storyId = await mirrored();
      d6s = [5];
      d20s(20);
      const made = hit(storyId, walter(), sam());
      expect(made.attack).toMatchObject({ hit: false, crit: false, damage: [] });
      expect(hp(storyId, sam())).toBe(60);
    });

    it("a weapon's Graze is for a miss, and this was none: the duplicate takes all of it", async () => {
      const graze = { name: "Graze", reach: "melee" as const, span: "", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" as const }], rider: "Mastery, Graze: as the book has it." };
      const storyId = await mirrored({ scores: { ...plain, str: 16 }, attacks: [fists, graze], multiattack: "He makes two Graze attacks." });
      // A plain miss grazes: the Strength modifier, 3.
      d20s(4);
      expect(hit(storyId, walter(), sam(), "Graze").attack).toMatchObject({ hit: false, mastery: { name: "Graze" } });
      expect(hp(storyId, sam())).toBe(57);
      // The roll that hits a duplicate does not.
      d20s(10);
      d6s = [3];
      const made = hit(storyId, walter(), sam(), "Graze");
      expect(made.attack).toMatchObject({ hit: false, image: { left: 2 } });
      expect(made.attack).not.toHaveProperty("mastery");
      expect(hp(storyId, sam())).toBe(57);
    });

    it("the duplicates are theirs alone: an attack on somebody else throws nothing", async () => {
      const storyId = await mirrored();
      d6s = [6, 6, 6];
      expect(hit(storyId, walter(), sarah()).attack).toMatchObject({ hit: true });
      expect(d6s).toEqual([6, 6, 6]);
    });

    it("Undo takes the line back, and the duplicate with it", async () => {
      const storyId = await mirrored();
      d6s = [6];
      hit(storyId, walter(), sam());
      expect(duplicates(storyId, sam())).toBe(2);
      t.play.undo(t.world, storyId);
      expect(duplicates(storyId, sam())).toBe(3);
    });

    it("the app's own turn strikes at them like anyone, and its hit meets the duplicates", async () => {
      // Walter with fists alone, so that the app has him strike: at Sam, the first of the other side.
      const storyId = await mirrored({ casting: undefined });
      d6s = [4];
      fightDo(t.world, storyId, { do: "play" }, quiet);
      const his = dice(storyId).filter((d) => d.dice.attack?.personId === walter());
      expect(his).toHaveLength(1);
      expect(his[0]!.dice.attack).toMatchObject({ targetId: sam(), hit: false, image: { left: 2 } });
      expect(duplicates(storyId, sam())).toBe(2);
    });
  });

  describe("who it does nothing against", () => {
    it("an attacker who is Blinded: no d6 is thrown, and the line says why", async () => {
      const storyId = await mirrored();
      give(walter(), "Blinded");
      expect(unfooled(t.world, storyId, walter())).toBe("is Blinded");
      d6s = [6, 6, 6];
      // Blinded, the attack roll has Disadvantage; both dice are a 10.
      const made = hit(storyId, walter(), sam());
      expect(made.attack).toMatchObject({ hit: true });
      expect(made.attack!.because).toContain("Mirror Image does nothing against Walter Brask, who is Blinded.");
      expect(d6s).toEqual([6, 6, 6]);
      expect(duplicates(storyId, sam())).toBe(3);
      expect(hp(storyId, sam())).toBe(56);
    });

    it("an attacker whose sheet has Blindsight or Truesight ticked", async () => {
      const storyId = await mirrored({ features: ["true-senses"] });
      expect(unfooled(t.world, storyId, walter())).toBe("has Blindsight or Truesight");
      d6s = [6, 6, 6];
      const made = hit(storyId, walter(), sam());
      expect(made.attack).toMatchObject({ hit: true });
      expect(made.attack!.because).toContain("Mirror Image does nothing against Walter Brask, who has Blindsight or Truesight.");
      expect(d6s).toEqual([6, 6, 6]);
    });

    it("a Ranger of level 18, and a Warlock with Witch Sight", async () => {
      const ranger = (level: number) => ({ character: { cls: "class:ranger", level, species: null, background: null, choices: { method: "own", scores: plain, subclass: false } } });
      const warlock = (invocations: string[]) => ({ character: { cls: "class:warlock", level: 15, species: null, background: null, choices: { method: "own", scores: plain, subclass: false, picks: { invocations } } } });
      const storyId = await ready();
      const how = (sheet: Record<string, unknown>): string => {
        setSheet(t.world, walter(), { scores: plain, proficiency: 3, vitals: vitals(200), attacks: [fists], remade: true, ...sheet } as never);
        return unfooled(t.world, storyId, walter());
      };
      expect(how(ranger(17))).toBe("");
      expect(how(ranger(18))).toBe("has Blindsight (Feral Senses)");
      expect(how(warlock(["witch-sight"]))).toBe("has Truesight (Witch Sight)");
      expect(how(warlock(["agonizing-blast"]))).toBe("");
      expect(how({})).toBe("");
    });
  });

  describe("a spell", () => {
    it("a spell attack that hits meets the duplicates like any attack roll", async () => {
      const storyId = await mirrored();
      d6s = [1, 1, 3];
      const made = cast(storyId, walter(), "Fire Bolt", [sam()]);
      const [result] = made.cast!.results;
      expect(result!.attack).toMatchObject({ hit: false, crit: false, image: { dice: [1, 1, 3], left: 2, source: "Mirror Image" } });
      expect(result!.damage).toEqual([]);
      expect(result).not.toHaveProperty("book");
      expect(said(storyId)).toContain("It strikes a duplicate of Sam Calloway, which is destroyed: nothing is done to Sam Calloway.");
      expect(made.gives).toEqual([{ what: "duplicates", personId: sam(), who: "Sam Calloway", by: sam(), source: "Mirror Image", until: "minute", cast: true, amount: 2, passed: true }]);
      expect(duplicates(storyId, sam())).toBe(2);
      expect(hp(storyId, sam())).toBe(60);
    });

    it("three rays at them: each that hits throws for the duplicates that are left, and the casting can end the spell", async () => {
      const storyId = await mirrored();
      d6s = [3, 1, 1, 3, 1, 3];
      const made = cast(storyId, walter(), "Scorching Ray", [sam()]);
      expect(made.cast!.results.map((r) => r.attack!.image)).toEqual([
        { dice: [3, 1, 1], left: 2, source: "Mirror Image" },
        { dice: [3, 1], left: 1, source: "Mirror Image" },
        { dice: [3], left: 0, source: "Mirror Image" },
      ]);
      expect(made.lifts).toEqual([{ personId: sam(), what: "duplicates", by: sam(), source: "Mirror Image" }]);
      expect(made).not.toHaveProperty("gives");
      expect(duplicates(storyId, sam())).toBe(0);
      expect(hp(storyId, sam())).toBe(60);
    });

    it("three rays: one strikes a duplicate, and the two whose d6s fail burn their target", async () => {
      const storyId = await mirrored();
      // The first ray: 1, 1, 1, and its own 2d6 of Fire damage. The second: 4, and one is gone. The third, for the two
      // that are left: 2, 2.
      d6s = [1, 1, 1, 5, 5, 4, 1, 1, 2, 2];
      const made = cast(storyId, walter(), "Scorching Ray", [sam()]);
      expect(made.cast!.results.map((r) => [r.attack!.hit, r.attack!.image?.left])).toEqual([[true, undefined], [false, 2], [true, undefined]]);
      expect(made.gives).toMatchObject([{ what: "duplicates", amount: 2, passed: true }]);
      expect(duplicates(storyId, sam())).toBe(2);
      expect(hp(storyId, sam())).toBeLessThan(60);
    });

    it("a spell that leaves something on a hit leaves nothing when a duplicate took it", async () => {
      const storyId = await mirrored();
      d6s = [5];
      const made = cast(storyId, walter(), "Ray of Frost", [sam()]);
      expect(made.cast!.results[0]!.attack).toMatchObject({ hit: false, image: { left: 2 } });
      expect(lastingNow(t.world, storyId).filter((g) => g.personId === sam()).map((g) => g.what)).toEqual(["duplicates"]);
    });

    it("half the damage on a miss is for a miss: an Acid Arrow that strikes a duplicate does nothing", async () => {
      const storyId = await mirrored();
      d20s(4);
      const missed = cast(storyId, walter(), "Acid Arrow", [sam()]);
      expect(missed.cast!.results[0]!.attack).toMatchObject({ hit: false });
      expect(missed.cast!.results[0]!.damage.length).toBeGreaterThan(0);
      const after = hp(storyId, sam());
      expect(after).toBeLessThan(60);
      until(storyId, sam());
      until(storyId, walter());
      d20s(10);
      d6s = [4];
      const struck = cast(storyId, walter(), "Acid Arrow", [sam()]);
      expect(struck.cast!.results[0]!.attack).toMatchObject({ hit: false, image: { left: 2 } });
      expect(struck.cast!.results[0]!.damage).toEqual([]);
      expect(hp(storyId, sam())).toBe(after);
    });

    it("the duplicates ignore all other damage and effects: a saving throw, an area and a dart that cannot miss go past them", async () => {
      const storyId = await mirrored();
      const before = dice(storyId).length;
      d20s(1);
      cast(storyId, walter(), "Sacred Flame", [sam()]);
      const afterFlame = hp(storyId, sam());
      expect(afterFlame).toBeLessThan(60);
      until(storyId, sam());
      until(storyId, walter());
      cast(storyId, walter(), "Burning Hands", [sam()]);
      const afterHands = hp(storyId, sam());
      expect(afterHands).toBeLessThan(afterFlame);
      until(storyId, sam());
      until(storyId, walter());
      cast(storyId, walter(), "Magic Missile", [sam()]);
      expect(hp(storyId, sam())).toBeLessThan(afterHands);
      // Nothing was thrown for the duplicates in any of the three, and all three stand.
      const three = dice(storyId).slice(before).filter((d) => d.dice.cast);
      expect(three.map((d) => d.dice.cast!.spell)).toEqual(["Sacred Flame", "Burning Hands", "Magic Missile"]);
      for (const line of three) {
        expect(JSON.stringify(line.dice.cast)).not.toContain("Mirror Image");
        expect(line.dice).not.toHaveProperty("gives");
        expect(line.dice).not.toHaveProperty("lifts");
      }
      expect(duplicates(storyId, sam())).toBe(3);
    });
  });

  describe("beside what else answers a hit", () => {
    it("a duplicate that took the hit leaves nothing to answer: no Reaction is offered", async () => {
      const storyId = await mirrored();
      d6s = [6];
      hit(storyId, walter(), sam());
      expect(answersNow(t.world, storyId)).toBeNull();
    });

    it("a hit that is their own is answered as ever, and made again for Shield the d6s fall as they fell", async () => {
      const storyId = await mirrored();
      d6s = [2, 2, 1];
      const first = hit(storyId, walter(), sam());
      expect(first.attack).toMatchObject({ hit: true });
      const offer = answersNow(t.world, storyId);
      expect(offer?.answers.map((a) => a.id)).toContain("shield");
      // Fresh d6s would be 6s now: the ones that fell are not thrown again.
      d6s = [6, 6, 6];
      const again = answerHit(t.world, storyId, { answer: "shield", personId: sam() }, quiet);
      // 15 against Armor Class 17: the same roll misses, so no duplicate is asked.
      expect(again.attack).toMatchObject({ hit: false, ac: 17 });
      expect(again.attack).not.toHaveProperty("image");
      expect(duplicates(storyId, sam())).toBe(3);
      expect(hp(storyId, sam())).toBe(60);
    });

    it("a d6 is a die of whoever has the duplicates: thrown again with Heroic Inspiration, the attack is made again from the start", async () => {
      const human = { character: { cls: "class:wizard", level: 9, species: "species:human", background: null, choices: { method: "own", scores: plain, subclass: false } } };
      const storyId = await mirrored({}, human);
      d6s = [2, 1, 2];
      expect(hit(storyId, walter(), sam()).attack).toMatchObject({ hit: true });
      expect(hp(storyId, sam())).toBe(56);
      const mine = inspireView(t.world, storyId).find((v) => v.personId === sam());
      // Of their dice on the line the one with the most to gain is offered: the 1.
      expect(mine?.dice.map((d) => [d.sides, d.n])).toEqual([[6, 1]]);
      // Thrown again it is a 5: a duplicate takes the hit after all, and the damage is undone.
      d6s = [5];
      throwAgain(t.world, storyId, { messageId: mine!.messageId, at: mine!.dice[0]!.at }, quiet);
      const again = dice(storyId).at(-1)!.dice;
      expect(again.attack).toMatchObject({ hit: false, image: { dice: [2, 5, 2], left: 2 } });
      expect(again.inspired).toMatchObject({ personId: sam(), was: 1, now: 5 });
      expect(hp(storyId, sam())).toBe(60);
      expect(duplicates(storyId, sam())).toBe(2);
    });
  });
});
