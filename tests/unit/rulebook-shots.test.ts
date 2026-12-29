// Darts, rays and beams: the three spells up to level 3 that throw several of something, each at a creature of the
// caster's choice. Each rule is held against the spell's sentence in the rule book, then played in a story.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import type { Attack } from "../../src/shared/rulebook-attack.ts";
import { SPELL_SHOTS, shareShots, shotCount, shotsWords, spellShots } from "../../src/shared/rulebook-shots.ts";
import { effectWords } from "../../src/shared/rulebook-spells.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { agonized, castSpell, castingView, effectOf } from "../../src/server/rulebook/cast.ts";
import { standingIn } from "../../src/server/rulebook/full.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { spellNamed, srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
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

const SCORES = { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 16 };
const PLAIN = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

describe("darts, rays and beams by the book", () => {
  it("Magic Missile: three darts, one more for each slot level above 1, each for 1d4 + 1 Force with no roll", () => {
    const text = words("spells/spell-descriptions/magic-missile");
    expect(text).toContain("You create three glowing darts of magical force. Each dart strikes a creature of your choice that you can see within range. A dart deals 1d4 + 1 Force damage to its target.");
    expect(text).toContain("you can direct them to hit one creature or several");
    expect(text).toContain("The spell creates one more dart for each spell slot level above 1.");
    const s = spellShots("Magic Missile")!;
    expect(s).toEqual({ one: "dart", first: 3, perSlot: true, sure: { count: 1, sides: 4, plus: 1, kind: "Force" } });
    expect([1, 2, 3, 5].map((slot) => shotCount(s, { level: 1, slot, casterLevel: 9 }))).toEqual([3, 4, 5, 7]);
    // No attack roll and no saving throw: the app's reading of the spell says so.
    const effect = effectOf(spellNamed("Magic Missile")!)!;
    expect(effect).toMatchObject({ attack: null, save: null, sure: true, damage: [{ count: 1, sides: 4, plus: 1, kind: "Force" }] });
    expect(effectWords(effect, { damage: [{ count: 1, sides: 4, plus: 1, kind: "Force" }], heal: null }, { dc: 13, bonus: 5 })).toBe("No roll: each one strikes for 1d4 + 1 Force damage.");
  });

  it("Scorching Ray: three rays, one more for each slot level above 2, an attack roll each", () => {
    const text = words("spells/spell-descriptions/scorching-ray");
    expect(text).toContain("You hurl three fiery rays. You can hurl them at one target within range or at several. Make a ranged spell attack for each ray. On a hit, the target takes 2d6 Fire damage.");
    expect(text).toContain("You create one additional ray for each spell slot level above 2.");
    const s = spellShots("Scorching Ray")!;
    expect(s).toEqual({ one: "ray", first: 3, perSlot: true });
    expect([2, 3, 4].map((slot) => shotCount(s, { level: 2, slot, casterLevel: 5 }))).toEqual([3, 4, 5]);
  });

  it("Eldritch Blast: one beam, two at level 5, three at 11, four at 17, an attack roll each", () => {
    const text = words("spells/spell-descriptions/eldritch-blast");
    expect(text).toContain("The spell creates two beams at level 5, three beams at level 11, and four beams at level 17. You can direct the beams at the same target or at different ones. Make a separate attack roll for each beam.");
    const s = spellShots("Eldritch Blast")!;
    expect(s).toEqual({ one: "beam", first: 1, byLevel: true });
    expect([1, 4, 5, 10, 11, 16, 17, 20].map((casterLevel) => shotCount(s, { level: 0, slot: 0, casterLevel }))).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it("no other spell of the book up to level 3 makes an attack roll for each of several, or strikes with darts", () => {
    const several = book
      .ofKind("spell")
      .filter((e) => /spell attack for each|separate attack roll for each|Each dart strikes/.test(JSON.stringify(book.section(e.section)?.section.blocks ?? [])))
      .map((e) => e.name)
      .sort();
    expect(several).toEqual(Object.keys(SPELL_SHOTS).sort());
  });

  it("shares them out: one for each time someone is named, and what is left over goes round in the order named", () => {
    expect(shareShots(3, [7])).toEqual({ to: [{ id: 7, count: 3 }] });
    expect(shareShots(3, [7, 8])).toEqual({ to: [{ id: 7, count: 2 }, { id: 8, count: 1 }] });
    expect(shareShots(3, [8, 7])).toEqual({ to: [{ id: 8, count: 2 }, { id: 7, count: 1 }] });
    expect(shareShots(3, [7, 8, 8])).toEqual({ to: [{ id: 7, count: 1 }, { id: 8, count: 2 }] });
    expect(shareShots(4, [7, 7, 7, 8])).toEqual({ to: [{ id: 7, count: 3 }, { id: 8, count: 1 }] });
    expect(shareShots(5, [7, 8, 9])).toEqual({ to: [{ id: 7, count: 2 }, { id: 8, count: 2 }, { id: 9, count: 1 }] });
    expect(shareShots(3, [])).toEqual({ problem: "none" });
    expect(shareShots(3, [7, 8, 9, 7])).toEqual({ problem: "many" });
    expect(shotsWords(spellShots("Magic Missile")!, 3)).toBe("three darts");
    expect(shotsWords(spellShots("Eldritch Blast")!, 1)).toBe("one beam");
  });
});

describe("darts, rays and beams in a story", () => {
  let t: TestApp;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = falls(15);
    bookDice.die = () => 3;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const sword: Attack = { name: "Longsword", reach: "melee", span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 8, plus: 3, kind: "Slashing" }], rider: "" };
  const casting = (ability: string, level: number, names: string[]) => ({ ability, level, slots: [4, 3, 2], spells: names.map((name) => ({ name })) });
  const ready = async (cls: string, level: number, names: string[], picks: Record<string, string[]> = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), {
      scores: SCORES,
      proficiency: 2 + Math.floor((level - 1) / 4),
      vitals: vitals(40, { hitDice: { count: level, die: 6 } }),
      attacks: [sword],
      casting: casting(cls === "wizard" ? "int" : "cha", level, names),
      character: { cls: `class:${cls}`, level, background: null, species: null, choices: { method: "own", scores: SCORES, picks } },
    });
    setSheet(t.world, sarah(), { scores: PLAIN, proficiency: 2, vitals: vitals(200), attacks: [sword] });
    setSheet(t.world, walter(), { scores: PLAIN, proficiency: 2, vitals: vitals(200), attacks: [sword] });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const cast = (storyId: number, body: Record<string, unknown>, by = sam()): DiceRoll => castSpell(t.world, storyId, { personId: by, ...body }, { writing: false });
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const text = (storyId: number): string => t.world.listMessages(storyId).at(-1)!.text;

  it("Magic Missile strikes without a roll, and its darts go where they are sent", async () => {
    const storyId = await ready("wizard", 3, ["Magic Missile"]);
    // All three at one creature: 3 times 1d4 + 1, a 3 on each die.
    const one = cast(storyId, { spell: "Magic Missile", targets: [sarah()] });
    expect(one.cast!.results).toHaveLength(1);
    expect(one.cast!.results[0]!.attack).toBeUndefined();
    expect(one.cast!.results[0]!.save).toBeUndefined();
    expect(one.cast!.results[0]!.sure).toEqual({ one: "dart", count: 3 });
    expect(one.cast!.results[0]!.damage.map((d) => d.total)).toEqual([4, 4, 4]);
    expect(hp(storyId, sarah())).toBe(200 - 12);
    expect(text(storyId)).toContain("3 darts of Magic Missile strike Sarah. No roll is needed.");
    expect(one.cast!.own).toEqual(["Three darts: 3 at Sarah."]);
    // Two named: the one named first gets the dart left over.
    cast(storyId, { spell: "Magic Missile", targets: [walter(), sarah()] });
    expect(hp(storyId, walter())).toBe(200 - 8);
    expect(hp(storyId, sarah())).toBe(188 - 4);
    // Named twice, they get two. With a level 2 slot there are four darts.
    const four = cast(storyId, { spell: "Magic Missile", slot: 2, targets: [sarah(), sarah(), sarah(), walter()] });
    expect(four.cast!.own).toEqual(["Four darts: 3 at Sarah, 1 at Walter Brask."]);
    expect(hp(storyId, sarah())).toBe(184 - 12);
    expect(hp(storyId, walter())).toBe(192 - 4);
    expect(text(storyId)).toContain("One dart of Magic Missile strikes Walter Brask.");
    // More names than darts is refused, and so is nobody at all.
    expect(() => cast(storyId, { spell: "Magic Missile", targets: [sarah(), sarah(), walter(), walter()] })).toThrow("Magic Missile has three darts with a level 1 spell slot, and more than that were asked for.");
    expect(() => cast(storyId, { spell: "Magic Missile", targets: [] })).toThrow("Say who Magic Missile is cast at.");
    // The form is told what it throws.
    expect(castingView(t.world, storyId).find((c) => c.personId === sam())!.spells.find((s) => s.name === "Magic Missile")!.shots).toEqual(spellShots("Magic Missile"));
  });

  it("Shield lets no dart of Magic Missile through", async () => {
    expect(words("spells/spell-descriptions/shield")).toContain("you have a +5 bonus to AC, including against the triggering attack, and you take no damage from Magic Missile");
    const storyId = await ready("wizard", 3, ["Magic Missile", "Shield"]);
    setSheet(t.world, sarah(), { scores: PLAIN, proficiency: 2, vitals: vitals(200), attacks: [sword], casting: casting("int", 3, ["Shield"]) });
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, { writing: false });
    for (let i = 0; i < 4 && fightNow(t.world, storyId)!.turn !== sam(); i++) fightDo(t.world, storyId, { do: "next" }, { writing: false });
    // Sarah's Shield is up, her Reaction to something before: it holds until her next turn begins.
    castSpell(t.world, storyId, { personId: sarah(), spell: "Shield", targets: [] }, { writing: false, answering: true });
    const before = hp(storyId, sarah());
    const sent = cast(storyId, { spell: "Magic Missile", targets: [sarah(), walter()] });
    const onSarah = sent.cast!.results.find((r) => r.targetId === sarah())!;
    if (onSarah.sure?.stopped) {
      expect(onSarah.damage).toEqual([]);
      expect(hp(storyId, sarah())).toBe(before);
      expect(text(storyId)).toContain("2 darts of Magic Missile fly at Sarah, and their Shield lets none of them through.");
    } else fail("Sarah's Shield should still have been up.");
    expect(hp(storyId, walter())).toBe(200 - 4);
  });

  it("Scorching Ray makes an attack roll for each ray, at one creature or several", async () => {
    const storyId = await ready("wizard", 3, ["Scorching Ray"]);
    // Hit, miss, hit: 2d6 Fire for each ray that hits, a 3 on each die.
    bookDice.d20 = falls(15, 2, 15);
    const rays = cast(storyId, { spell: "Scorching Ray", targets: [sarah()] });
    expect(rays.cast!.results.map((r) => r.targetId)).toEqual([sarah(), sarah(), sarah()]);
    expect(rays.cast!.results.map((r) => r.attack!.hit)).toEqual([true, false, true]);
    expect(hp(storyId, sarah())).toBe(200 - 12);
    expect(text(storyId)).toMatch(/^Spell\. Sam Calloway casts Scorching Ray at Sarah\. /);
    expect(text(storyId).match(/Attack roll for Sam Calloway against Sarah, with Scorching Ray/g)).toHaveLength(3);
    // Two at Walter Brask and one at Sarah, as named.
    bookDice.d20 = falls(15);
    const split = cast(storyId, { spell: "Scorching Ray", targets: [walter(), walter(), sarah()] });
    expect(split.cast!.results.map((r) => r.targetId)).toEqual([walter(), walter(), sarah()]);
    expect(split.cast!.own).toEqual(["Three rays: 2 at Walter Brask, 1 at Sarah."]);
    expect(hp(storyId, walter())).toBe(200 - 12);
    expect(hp(storyId, sarah())).toBe(188 - 6);
    // A level 3 slot throws four.
    const more = cast(storyId, { spell: "Scorching Ray", slot: 3, targets: [sarah()] });
    expect(more.cast!.results).toHaveLength(4);
  });

  it("a ray meant for somebody an earlier ray killed is not thrown", async () => {
    const storyId = await ready("wizard", 3, ["Scorching Ray"]);
    // Somebody with 5 Hit Points who makes no Death Saving Throws: the first ray that hits ends them.
    setSheet(t.world, sarah(), { scores: PLAIN, proficiency: 2, vitals: vitals(5, { deathSaves: false }), attacks: [sword] });
    const rays = cast(storyId, { spell: "Scorching Ray", targets: [sarah()] });
    expect(rays.cast!.results).toHaveLength(1);
    expect(standingIn(t.world, storyId, sarah()).standing.state).toBe("dead");
    expect(rays.cast!.own).toEqual(["Three rays: 3 at Sarah.", "A ray meant for Sarah was not thrown: they were dead before it left.", "A ray meant for Sarah was not thrown: they were dead before it left."]);
  });

  it("Eldritch Blast throws one beam below level 5 and two from there, at the same creature or at two", async () => {
    const storyId = await ready("warlock", 4, ["Eldritch Blast"]);
    const one = cast(storyId, { spell: "Eldritch Blast", targets: [sarah()] });
    expect(one.cast!.results).toHaveLength(1);
    expect(one.cast!.own).toBeUndefined();
    // 1d10 Force: a 3.
    expect(hp(storyId, sarah())).toBe(200 - 3);
    expect(() => cast(storyId, { spell: "Eldritch Blast", targets: [sarah(), walter()] })).toThrow("Eldritch Blast has one beam, and more than that were asked for.");
    setSheet(t.world, sam(), { scores: SCORES, proficiency: 3, vitals: vitals(40), attacks: [sword], casting: casting("cha", 5, ["Eldritch Blast"]), character: { cls: "class:warlock", level: 5, background: null, species: null, choices: { method: "own", scores: SCORES, picks: {} } } });
    const two = cast(storyId, { spell: "Eldritch Blast", targets: [sarah()] });
    expect(two.cast!.results.map((r) => r.targetId)).toEqual([sarah(), sarah()]);
    expect(two.cast!.own).toEqual(["Two beams: 2 at Sarah."]);
    expect(hp(storyId, sarah())).toBe(197 - 6);
    cast(storyId, { spell: "Eldritch Blast", targets: [sarah(), walter()] });
    expect(hp(storyId, sarah())).toBe(191 - 3);
    expect(hp(storyId, walter())).toBe(200 - 3);
  });

  it("Agonizing Blast adds a Warlock's Charisma modifier to each beam's damage", async () => {
    expect(words("classes/warlock/eldritch-invocation-options/agonizing-blast")).toContain("Choose one of your known Warlock cantrips that deals damage. You can add your Charisma modifier to that spell's damage rolls.");
    const storyId = await ready("warlock", 5, ["Chill Touch", "Eldritch Blast"], { invocations: ["agonizing-blast"] });
    // Two beams, each 1d10 (a 3) and Charisma 3.
    const blast = cast(storyId, { spell: "Eldritch Blast", targets: [sarah()] });
    expect(blast.cast!.own).toEqual(["Two beams: 2 at Sarah.", "Agonizing Blast: 3 more on each damage roll, their Charisma modifier."]);
    expect(hp(storyId, sarah())).toBe(200 - 12);
    // It is for the one cantrip: Eldritch Blast when they have it.
    expect(agonized({ spells: [{ name: "Chill Touch" }, { name: "Eldritch Blast" }] as never })).toBe("Eldritch Blast");
    expect(agonized({ spells: [{ name: "Mage Hand" }, { name: "Chill Touch" }, { name: "Poison Spray" }] as never })).toBe("Chill Touch");
    const touch = cast(storyId, { spell: "Chill Touch", targets: [walter()] });
    expect(touch.cast!.own).toBeUndefined();
    // Without the invocation, and below level 2, nothing is added.
    // Another Warlock, made anew: a cantrip is replaced only with a new level (rulebook-spell-swap.ts).
    setSheet(t.world, sam(), { remade: true, scores: SCORES, proficiency: 3, vitals: vitals(40), attacks: [sword], casting: casting("cha", 5, ["Eldritch Blast"]), character: { cls: "class:warlock", level: 5, background: null, species: null, choices: { method: "own", scores: SCORES, picks: {} } } });
    expect(cast(storyId, { spell: "Eldritch Blast", targets: [sarah()] }).cast!.own).toEqual(["Two beams: 2 at Sarah."]);
    expect(hp(storyId, sarah())).toBe(188 - 6);
  });
});
