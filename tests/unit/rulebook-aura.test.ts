// A Paladin's Aura of Protection for the allies who stand in it (docs/rulebook.md R95): who stands in it is said
// under the Paladin's Features, and from then on the app adds the bonus to every saving throw it rolls for them, a
// Death Saving Throw among them, and keeps off them what Aura of Courage and Aura of Devotion keep off. Each rule is
// held against its own sentence in the rule book, then played in a story.

import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RuleBlock } from "../../src/shared/rulebook.ts";
import { AURA, AURA_CLEAR, AURA_LEVEL, AURA_WIDE_LEVEL, auraBonus, auraFeet, auraNames, auraPlus, auraProof, listed, type Aura } from "../../src/shared/rulebook-aura.ts";
import { CLASS_NOTES, usableStill, type ActionView } from "../../src/shared/rulebook-classes.ts";
import { applyEvent, deathSaveTotal, eventLine, type BookEvent, type Standing } from "../../src/shared/rulebook-full.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { auraKeeps, refusal } from "../../src/shared/rulebook-proof.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { aurasNow, foesOf } from "../../src/server/rulebook/aura.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo, fightNow } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, rollCheckNow, standingIn } from "../../src/server/rulebook/full.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { allConditions, bookDice, countedConditions, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { proofOf } from "../../src/server/rulebook/proof.ts";
import { linesNow } from "../../src/server/rulebook/stance.ts";
import { useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { endCondition, giveCondition, listConditions } from "../../src/server/rules/conditions.ts";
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

const PROTECTION = "classes/paladin/paladin-class-features/level-6-aura-of-protection";

describe("the book's words", () => {
  it("give the aura's bonus to the Paladin and to their allies in it, and put it out while they are Incapacitated", () => {
    expect(words(PROTECTION)).toContain("You radiate a protective, unseeable aura in a 10-foot Emanation that originates from you. The aura is inactive while you have the Incapacitated condition.");
    expect(words(PROTECTION)).toContain("You and your allies in the aura gain a bonus to saving throws equal to your Charisma modifier (minimum bonus of +1).");
    expect(AURA_LEVEL).toBe(6);
    expect([8, 10, 11, 12, 16, 20].map(auraBonus)).toEqual([1, 1, 1, 1, 3, 5]);
  });

  it("let a creature have the good of one aura at a time", () => {
    expect(words(PROTECTION)).toContain("If another Paladin is present, a creature can benefit from only one Aura of Protection at a time; the creature chooses which aura while in them.");
  });

  it("widen it to 30 feet at level 18", () => {
    expect(words("classes/paladin/paladin-class-features/level-18-aura-expansion")).toBe("Your Aura of Protection is now a 30-foot Emanation.");
    expect(AURA_WIDE_LEVEL).toBe(18);
    expect([6, 17, 18, 20].map(auraFeet)).toEqual([10, 10, 30, 30]);
  });

  it("keep Frightened and Charmed off the allies in it, and off one who walks in with either", () => {
    expect(words("classes/paladin/paladin-class-features/level-10-aura-of-courage")).toBe(
      "You and your allies have Immunity to the Frightened condition while in your Aura of Protection. If a Frightened ally enters the aura, that condition has no effect on that ally while there.",
    );
    expect(words("classes/paladin/paladin-subclass-oath-of-devotion/level-7-aura-of-devotion")).toBe(
      "You and your allies have Immunity to the Charmed condition while in your Aura of Protection. If a Charmed ally enters the aura, that condition has no effect on that ally while there.",
    );
  });

  it("call a Death Saving Throw a saving throw, decided by 10 or higher, with the 1 and the 20 read off the die", () => {
    const death = words("playing-the-game/damage-and-healing/dropping-to-0-hit-points/death-saving-throws");
    expect(death).toContain("Unlike other saving throws, this one isn't tied to an ability score.");
    expect(death).toContain("Roll 1d20. If the roll is 10 or higher, you succeed. Otherwise, you fail.");
    expect(death).toContain("When you roll a 1 on the d20 for a Death Saving Throw, you suffer two failures. If you roll a 20 on the d20, you regain 1 Hit Point.");
  });
});

describe("who stands in whose aura", () => {
  const aura = (by: number, who: string, amount: number, ins: number[], more: Partial<Aura> = {}): Aura => ({ by, who, amount, courage: false, devotion: false, in: ins, ...more });

  it("is what was last said of each Paladin in the scene's lines", () => {
    const lines = [{ use: { personId: 1, aura: [2, 3] } }, { use: { personId: 4, aura: [2] } }, {}, { use: { personId: 1 } }, { use: { personId: 1, aura: [3] } }];
    expect([...auraNames(lines)]).toEqual([
      [1, [3]],
      [4, [2]],
    ]);
    // Said to be nobody, it is nobody.
    expect([...auraNames([...lines, { use: { personId: 4, aura: [] } }])]).toEqual([
      [1, [3]],
      [4, []],
    ]);
    expect([...auraNames([])]).toEqual([]);
  });

  it("adds the Paladin's bonus to an ally's saving throw, and nothing to anyone else's", () => {
    const one = [aura(1, "Sam Calloway", 3, [2])];
    expect(auraPlus(one, 2)).toEqual({ amount: 3, who: "Sam Calloway", why: "Aura of Protection (Sam Calloway): +3." });
    expect(auraPlus(one, 3)).toBeUndefined();
    // The Paladin's own is in their roll already (rulebook-play.ts): this is only ever another's.
    expect(auraPlus(one, 1)).toBeUndefined();
    expect(auraPlus([], 2)).toBeUndefined();
  });

  it("gives someone in two auras the stronger one, and never both", () => {
    const two = [aura(1, "Sam Calloway", 2, [3]), aura(4, "Dawn Reyes", 5, [3])];
    expect(auraPlus(two, 3)).toEqual({ amount: 5, who: "Dawn Reyes", why: "Aura of Protection (Dawn Reyes): +5." });
    // A Paladin in another's aura has their own or the other's: the other's adds only what it is stronger by.
    const each = [aura(1, "Sam Calloway", 2, [4]), aura(4, "Dawn Reyes", 5, [1])];
    expect(auraPlus(each, 1)).toEqual({ amount: 3, who: "Dawn Reyes", why: "Aura of Protection (Dawn Reyes's, in place of their own): +3 more." });
    expect(auraPlus(each, 4)).toBeUndefined();
    const even = [aura(1, "Sam Calloway", 3, [4]), aura(4, "Dawn Reyes", 3, [1])];
    expect(auraPlus(even, 1)).toBeUndefined();
  });

  it("keeps off an ally what the aura's Paladin has the feature for, as the Paladin's and not their own", () => {
    const brave = [aura(1, "Sam Calloway", 3, [2], { courage: true })];
    expect(auraProof(brave, 2)).toEqual([{ key: "frightened", by: "Aura of Courage", when: "while they stand in Sam Calloway's aura", own: false }]);
    expect(auraProof(brave, 3)).toEqual([]);
    expect(auraProof(brave, 1)).toEqual([]);
    const both = [aura(1, "Sam Calloway", 3, [2], { courage: true }), aura(4, "Dawn Reyes", 1, [2], { devotion: true })];
    expect(auraProof(both, 2).map((p) => `${p.key}: ${p.by}, ${p.when}`)).toEqual(["frightened: Aura of Courage, while they stand in Sam Calloway's aura", "charmed: Aura of Devotion, while they stand in Dawn Reyes's aura"]);
    expect(refusal("Sarah", "Frightened", auraProof(brave, 2)[0]!)).toBe("Sarah cannot be Frightened while they stand in Sam Calloway's aura: Aura of Courage.");
    expect(auraProof([aura(1, "Sam Calloway", 3, [2])], 2)).toEqual([]);
  });

  it("knows which Paladin's aura keeps what off", () => {
    const of = (cls: string, level: number, sub = true) => ({ cls: `class:${cls}`, level, sub });
    expect(auraKeeps(of("paladin", 6))).toEqual({ paladin: true, courage: false, devotion: false });
    expect(auraKeeps(of("paladin", 7))).toEqual({ paladin: true, courage: false, devotion: true });
    expect(auraKeeps(of("paladin", 10, false))).toEqual({ paladin: true, courage: true, devotion: false });
    expect(auraKeeps(of("paladin", 10))).toEqual({ paladin: true, courage: true, devotion: true });
    expect(auraKeeps(of("cleric", 20))).toEqual({ paladin: false, courage: false, devotion: false });
    expect(auraKeeps(null)).toEqual({ paladin: false, courage: false, devotion: false });
  });

  it("writes names as a sentence has them", () => {
    expect([[], ["Sarah"], ["Sarah", "Walter Brask"], ["Sarah", "Walter Brask", "Dawn Reyes"]].map(listed)).toEqual(["", "Sarah", "Sarah and Walter Brask", "Sarah, Walter Brask and Dawn Reyes"]);
  });

  it("adds to a Death Saving Throw's total, and leaves the 1 and the 20 to the die", () => {
    const dying: Standing = { hp: 0, max: 20, temp: 0, state: "dying", successes: 0, failures: 0, spared: false } as Standing;
    const save = (rolled: number, more: object = {}): Extract<BookEvent, { type: "death-save" }> => ({ type: "death-save", personId: 2, who: "Sarah", rolled, fate: "saves", ...more }) as Extract<BookEvent, { type: "death-save" }>;
    const plus = { plus: { amount: 3, by: "Sam Calloway" } };
    expect(deathSaveTotal(save(8, plus))).toBe(11);
    expect(deathSaveTotal(save(8, { ...plus, off: 4 }))).toBe(7);
    expect(deathSaveTotal(save(8))).toBe(8);
    // A 7 with the aura's 3 is 10: "If the roll is 10 or higher, you succeed."
    expect(applyEvent(dying, save(7, plus))).toMatchObject({ successes: 1, failures: 0 });
    expect(applyEvent(dying, save(6, plus))).toMatchObject({ successes: 0, failures: 1 });
    expect(applyEvent(dying, save(7))).toMatchObject({ successes: 0, failures: 1 });
    // "When you roll a 1 on the d20 ... you suffer two failures": the die, whatever is added.
    const one = save(1, { plus: { amount: 9, by: "Sam Calloway" } });
    expect(deathSaveTotal(one)).toBe(10);
    expect(applyEvent(dying, one)).toMatchObject({ successes: 0, failures: 2 });
    // "If you roll a 20 on the d20": a 17 with 3 is no 20.
    expect(applyEvent(dying, save(17, plus))).toMatchObject({ state: "dying", successes: 1 });
    const line = (e: Extract<BookEvent, { type: "death-save" }>): string => eventLine(e, { before: dying, after: applyEvent(dying, e), max: 20 });
    expect(line(save(8, plus))).toBe("Death Saving Throw for Sarah: d20 rolled 8, plus 3 for Sam Calloway's Aura of Protection, total 11. Succeeded. Sarah is still unconscious and dying.");
    expect(line(save(8, { ...plus, off: 4 }))).toBe("Death Saving Throw for Sarah: d20 rolled 8, minus 4 for Exhaustion, plus 3 for Sam Calloway's Aura of Protection, total 7. Failed. Sarah is still unconscious and dying.");
    // With no aura the line is as it always was.
    expect(line(save(8, { off: 4 }))).toBe("Death Saving Throw for Sarah: d20 rolled 8, minus 4 for Exhaustion, total 4. Failed. Sarah is still unconscious and dying.");
    expect(line(save(12))).toBe("Death Saving Throw for Sarah: d20 rolled 12. Succeeded. Sarah is still unconscious and dying.");
    expect(line(one)).toBe("Death Saving Throw for Sarah: d20 rolled 1, plus 9 for Sam Calloway's Aura of Protection, total 10. Failed. Sarah is still unconscious and dying.");
  });

  it("is written in a Paladin's notes, with nothing of it left for the player to add", () => {
    const note = (name: string) => [...CLASS_NOTES.paladin.own, ...CLASS_NOTES.paladin.sub.features].find((f) => f.name === name) ?? fail(`no note ${name}`);
    expect(note("Aura of Protection").ways).toEqual(["roll"]);
    expect(note("Aura of Protection").does).toContain("under Features, say who stands in the aura");
    for (const name of ["Aura of Courage", "Aura of Devotion"]) {
      expect(note(name).ways).toEqual(["roll"]);
      expect(note(name).does).toContain("Nor can the allies said to stand in their aura");
    }
    expect(note("Aura Expansion").does).toBe("The Aura of Protection reaches 30 feet: that is how far off an ally can be said to stand in it.");
    // Saying who stands where is nothing the Paladin does: being kept from acting does not stop it.
    expect([AURA, AURA_CLEAR].map(usableStill)).toEqual([true, true]);
  });
});

describe("in a story", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;
  let die: (sides: number) => number;
  const quiet = { writing: false };
  // Charisma 16: the aura adds 3. Wisdom 12: a Wisdom saving throw of their own adds 1.
  const SCORES = { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 16 };
  const PLAIN = { str: 12, dex: 12, con: 12, int: 10, wis: 12, cha: 10 };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const walter = (): number => personId(t.world, "Walter Brask");
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const state = (storyId: number): PlayState => t.play.getState(t.world, storyId);
  const last = (storyId: number): string => state(storyId).messages.at(-1)!.text;
  const sentText = (storyId: number): string => {
    const told = state(storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    return JSON.stringify(t.play.promptView(t.world, storyId, told.id, told.variant!.id));
  };
  const vitals = (hpMax: number, initiative: number) => ({ hpMax, ac: 10, speed: 30, initiative, resist: [], immune: [], vulnerable: [], deathSaves: true });
  const fists = { name: "Fists", reach: "melee" as const, span: "reach 5 ft.", bonus: 5, damage: [{ count: 1, sides: 4, plus: 2, kind: "Bludgeoning" as const }], rider: "" };
  const paladin = (level: number, subclass = true, scores = SCORES) => ({ scores, proficiency: 3, attacks: [fists], character: { cls: "class:paladin", level, species: null, background: null, choices: { method: "own", scores, subclass } } });
  const caster = { scores: PLAIN, proficiency: 3, attacks: [fists], casting: { ability: "wis", level: 9, slots: [4, 4, 4, 4, 4], pact: null, dc: null, attack: null, spells: ["Fear", "Hypnotic Pattern"].map((name) => ({ name, per: 0, asLevel: 0 })) } };
  /** Sam is a Paladin of a level, Sarah has no class at all, and Walter casts the spells that frighten and charm. */
  const people = (level: number, subclass = true, sarahIs: object = { scores: PLAIN, proficiency: 2, attacks: [fists] }): void => {
    setSheet(t.world, sam(), { ...paladin(level, subclass), vitals: vitals(60, 9) } as never);
    setSheet(t.world, sarah(), { ...sarahIs, vitals: vitals(30, 5) } as never);
    setSheet(t.world, walter(), { ...caster, vitals: vitals(400, 1) } as never);
  };
  const calm = (): Promise<number> => startStory(t, ["Sarah", "Walter Brask"]);
  /** Sam and Sarah against Walter, with Sam's turn first. */
  const brawl = async (storyId?: number): Promise<number> => {
    const id = storyId ?? (await calm());
    await say(id, "This comes to blows: against Walter Brask; beside Sarah; for a brawl in the kitchen.");
    offMap(t.world, id);
    expect(fightNow(t.world, id)!.fighters.map((f) => f.name)).toEqual(["Sam Calloway", "Sarah", "Walter Brask"]);
    return id;
  };
  const next = (storyId: number): void => fightDo(t.world, storyId, { do: "next" }, quiet);
  const use = (storyId: number, who: number, action: string, more: Record<string, unknown> = {}): DiceRoll => useFeature(t.world, storyId, { personId: who, action, ...more }, quiet);
  const stands = (storyId: number, ...ids: number[]): DiceRoll => use(storyId, sam(), AURA, { targets: ids });
  const cast = (storyId: number, by: number, spell: string, targets: number[]): DiceRoll => castSpell(t.world, storyId, { personId: by, spell, targets }, quiet);
  const view = (storyId: number, who: number) => usesView(t.world, storyId).find((u) => u.personId === who);
  const action = (storyId: number, who: number, id: string): ActionView | undefined => view(storyId, who)?.actions.find((a) => a.id === id);
  const cardOf = (name: string): ConditionInput => ({ ...(BOOK_CONDITIONS.find((c) => c.name === name) ?? fail(`no condition ${name}`)), cause: "", target: "", how: "", strength: 1, seen: "open" });
  /** A card put on someone past the door a player's hand goes through. */
  const leave = (name: string, who: number): void => void giveCondition(t.world, cardOf(name), { personId: who, origin: "player", since: "" });
  const take = (name: string, who: number): void => {
    for (const card of listConditions(t.world.rules.open, { personId: who }).filter((c) => c.name === name)) endCondition(t.world.rules.open, card.id, { reason: "", quote: "", until: "", origin: "player" });
  };
  /** A card given by hand, as the screen gives it. */
  const give = async (name: string, who: number, storyId: number | null): Promise<number> => {
    const res = await api.request(`http://localhost/api/worlds/${t.world.id}/people/${who}/conditions`, {
      method: "POST",
      headers: { host: "localhost:42070", "content-type": "application/json" },
      body: JSON.stringify({ ...cardOf(name), storyId }),
    });
    return res.status;
  };
  const counted = (storyId: number, who: number): string[] => countedConditions(t.world, storyId, who).map((c) => c.name).sort();
  const all = (storyId: number, who: number): string[] => allConditions(t.world, storyId, who).map((c) => c.name).sort();
  /** A saving throw rolled by the app: what was added to it beyond their own modifier and proficiency, how it came out, and why. */
  const rolled = (storyId: number, who: number, kind: "save" | "check", ability: string) => {
    const roll = rollCheckNow(t.world, storyId, { personId: who, kind, ability, dc: 10 }, quiet);
    const c = roll.check!;
    return { extra: roll.bonus - c.modifier - c.proficiency + c.penalty, total: roll.total, success: c.success, mode: c.mode, because: c.because };
  };
  const save = (storyId: number, who: number, ability = "wis") => rolled(storyId, who, "save", ability);
  const check = (storyId: number, who: number) => rolled(storyId, who, "check", "wis");
  const hurt = (storyId: number, who: number, amount: number): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount }, quiet);
  const heal = (storyId: number, who: number, amount: number): DiceRoll => changeHitPoints(t.world, storyId, { action: "heal", personId: who, amount }, quiet);
  const deathSave = (storyId: number, who: number): DiceRoll => changeHitPoints(t.world, storyId, { action: "death-save", personId: who }, quiet);
  const how = (storyId: number, who: number): Standing => standingIn(t.world, storyId, who).standing;
  const inAura = (storyId: number): number[][] => aurasNow(t.world, storyId).map((a) => [...a.in]);
  const AURA_WHY = "Aura of Protection (Sam Calloway): +3.";
  const FEAR = "Willingly move closer to what frightens them";

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = () => 8;
    bookDice.die = () => 4;
    setSetting(t.world, { mode: "full" });
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  it("is said under the Paladin's Features, from level 6, and the newest saying is how things stand", async () => {
    people(6);
    const storyId = await calm();
    expect(action(storyId, sam(), AURA)).toMatchObject({ name: "Aura of Protection: who stands in it", feature: "Aura of Protection", costs: "", why: "" });
    expect(action(storyId, sam(), AURA)!.says).toBe("No action, and at any time: tick the allies who stand within 10 feet of them. From then on the app adds + 3 to every saving throw it rolls for each of them. It stands until it is said anew or the scene ends.");
    expect(action(storyId, sam(), AURA)!.asks).toEqual([{ kind: "targets", label: "Who stands in it" }]);
    expect(action(storyId, sam(), AURA_CLEAR)).toMatchObject({ name: "Aura of Protection: nobody stands in it", why: "Nobody is said to stand in it." });
    expect(view(storyId, sam())!.on).toEqual([]);
    expect(aurasNow(t.world, storyId)).toEqual([]);

    const said = stands(storyId, sarah(), walter());
    expect(said.use).toMatchObject({ action: AURA, aura: [sarah(), walter()], spent: [] });
    expect(last(storyId)).toBe("Class feature. Sarah and Walter Brask stand within 10 feet of Sam Calloway, in their Aura of Protection.");
    expect(said.use!.notes).toEqual(["Each adds + 3 to every saving throw the app rolls for them, a Death Saving Throw among them. The aura is out while Sam Calloway has the Incapacitated condition or is down."]);
    expect(aurasNow(t.world, storyId)).toEqual([{ by: sam(), who: "Sam Calloway", amount: 3, courage: false, devotion: false, in: [sarah(), walter()] }]);
    expect(view(storyId, sam())!.on).toEqual([{ id: AURA, name: "Aura of Protection", note: "Sarah and Walter Brask stand in it" }]);
    expect(action(storyId, sam(), AURA_CLEAR)!.why).toBe("");

    // Said anew, it is exactly who is ticked now.
    stands(storyId, walter());
    expect(last(storyId)).toBe("Class feature. Walter Brask stands within 10 feet of Sam Calloway, in their Aura of Protection. Sarah no longer does.");
    expect(inAura(storyId)).toEqual([[walter()]]);
    expect(view(storyId, sam())!.on).toEqual([{ id: AURA, name: "Aura of Protection", note: "Walter Brask stands in it" }]);

    use(storyId, sam(), AURA_CLEAR);
    expect(last(storyId)).toBe("Class feature. Nobody but Sam Calloway stands in their Aura of Protection now.");
    expect(aurasNow(t.world, storyId)).toEqual([]);
    expect(view(storyId, sam())!.on).toEqual([]);
    expect(() => use(storyId, sam(), AURA_CLEAR)).toThrow("Nobody is said to stand in it.");
  });

  it("is not there for a Paladin of level 5, nor for anyone else", async () => {
    people(5);
    const storyId = await calm();
    expect(action(storyId, sam(), AURA)).toBeUndefined();
    expect(action(storyId, sam(), AURA_CLEAR)).toBeUndefined();
    expect(() => stands(storyId, sarah())).toThrow();
    expect(action(storyId, walter(), AURA)).toBeUndefined();
  });

  it("reaches 30 feet at level 18, and says what it keeps off with the features that keep it", async () => {
    people(18);
    const storyId = await calm();
    expect(action(storyId, sam(), AURA)!.says).toBe(
      "No action, and at any time: tick the allies who stand within 30 feet of them. From then on the app adds + 3 to every saving throw it rolls for each of them, and while they stand there they cannot be Charmed or Frightened. It stands until it is said anew or the scene ends.",
    );
    stands(storyId, sarah());
    expect(last(storyId)).toBe("Class feature. Sarah stands within 30 feet of Sam Calloway, in their Aura of Protection.");
    expect(linesNow(t.world, storyId).at(-1)!.use!.notes).toEqual(["They add + 3 to every saving throw the app rolls for them, a Death Saving Throw among them, and while they stand there they cannot be Charmed or Frightened. The aura is out while Sam Calloway has the Incapacitated condition or is down."]);
    people(10, false);
    expect(action(storyId, sam(), AURA)!.says).toContain("within 10 feet of them");
    expect(action(storyId, sam(), AURA)!.says).toContain("while they stand there they cannot be Frightened.");
    people(7);
    expect(action(storyId, sam(), AURA)!.says).toContain("while they stand there they cannot be Charmed.");
  });

  it("wants someone ticked, alive, in the scene, and other than the Paladin", async () => {
    people(6);
    const storyId = await calm();
    expect(() => stands(storyId)).toThrow("Tick who stands in it: people in the scene, other than themself.");
    expect(() => stands(storyId, sam())).toThrow("Tick who stands in it: people in the scene, other than themself.");
    expect(() => stands(storyId, personId(t.world, "Callum Reyes"))).toThrow();
    changeHitPoints(t.world, storyId, { action: "dead", personId: walter() }, quiet);
    expect(() => stands(storyId, walter())).toThrow("Walter Brask is dead, and the aura does nothing for them.");
    expect(aurasNow(t.world, storyId)).toEqual([]);
    // The Paladin themself is always in it, and is not said again.
    stands(storyId, sarah(), sam());
    expect(inAura(storyId)).toEqual([[sarah()]]);
  });

  it("adds the bonus to every saving throw the app rolls for an ally in it, and to no check and nobody else's roll", async () => {
    people(6);
    const storyId = await calm();
    const before = save(storyId, sarah());
    expect(before).toMatchObject({ extra: 0, total: 9, success: false });
    expect(before.because.join(" ")).not.toContain("Aura of Protection");

    stands(storyId, sarah());
    const helped = save(storyId, sarah());
    // The 8 on the die, 1 for Wisdom, 3 for the aura: 12 against 10.
    expect(helped).toMatchObject({ extra: 3, total: 12, success: true });
    expect(helped.because).toContain(AURA_WHY);
    for (const ability of ["str", "dex", "con", "int", "cha"]) expect(save(storyId, sarah(), ability).because).toContain(AURA_WHY);
    // "a bonus to saving throws": an ability check has none of it.
    expect(check(storyId, sarah())).toMatchObject({ extra: 0 });
    expect(check(storyId, sarah()).because.join(" ")).not.toContain("Aura of Protection");
    // Walter is not said to stand in it.
    expect(save(storyId, walter())).toMatchObject({ extra: 0 });
    // The Paladin has their own, once.
    const own = save(storyId, sam());
    expect(own).toMatchObject({ extra: 3 });
    expect(own.because.filter((b) => b.includes("Aura of Protection"))).toEqual(["Aura of Protection: +3."]);
  });

  it("is at least 1 for a Paladin with no Charisma to speak of", async () => {
    people(6);
    setSheet(t.world, sam(), { ...paladin(6, true, { ...SCORES, cha: 8 }), vitals: vitals(60, 9) } as never);
    const storyId = await calm();
    stands(storyId, sarah());
    expect(save(storyId, sarah())).toMatchObject({ extra: 1 });
    expect(save(storyId, sarah()).because).toContain("Aura of Protection (Sam Calloway): +1.");
  });

  it("is out while the Paladin has the Incapacitated condition or is down, and up again after", async () => {
    people(10);
    const storyId = await calm();
    stands(storyId, sarah());
    leave("Frightened", sarah());
    expect(save(storyId, sarah())).toMatchObject({ extra: 3 });
    expect(counted(storyId, sarah())).toEqual([]);

    // "The aura is inactive while you have the Incapacitated condition." Stunned has it.
    leave("Stunned", sam());
    expect(aurasNow(t.world, storyId)).toEqual([]);
    expect(save(storyId, sarah())).toMatchObject({ extra: 0 });
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
    expect(view(storyId, sam())!.on).toEqual([{ id: AURA, name: "Aura of Protection", note: "Sarah stands in it, and it is out while they have the Incapacitated condition" }]);
    // Who stands where can still be said: it is nothing the Paladin does.
    stands(storyId, sarah(), walter());
    expect(aurasNow(t.world, storyId)).toEqual([]);
    take("Stunned", sam());
    expect(inAura(storyId)).toEqual([[sarah(), walter()]]);
    expect(save(storyId, sarah())).toMatchObject({ extra: 3 });
    expect(counted(storyId, sarah())).toEqual([]);

    // Down at 0 Hit Points they are Unconscious, and so Incapacitated.
    hurt(storyId, sam(), 60);
    expect(how(storyId, sam()).state).toBe("dying");
    expect(aurasNow(t.world, storyId)).toEqual([]);
    expect(save(storyId, sarah())).toMatchObject({ extra: 0 });
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
    heal(storyId, sam(), 5);
    expect(save(storyId, sarah())).toMatchObject({ extra: 3 });
    expect(counted(storyId, sarah())).toEqual([]);
  });

  it("ends with the scene, and leaves out whoever is no longer in it", async () => {
    people(6);
    const storyId = await calm();
    stands(storyId, sarah(), walter());
    expect(inAura(storyId)).toEqual([[sarah(), walter()]]);
    t.play.endScene(t.world, storyId, { scene: { place: "The corner shop", storyTime: "2026-03-04T08:00", weather: "" }, castIds: [sarah(), walter()] });
    expect(aurasNow(t.world, storyId)).toEqual([]);
    expect(save(storyId, sarah())).toMatchObject({ extra: 0 });
    expect(view(storyId, sam())!.on).toEqual([]);
    stands(storyId, sarah(), walter());
    expect(inAura(storyId)).toEqual([[sarah(), walter()]]);
  });

  it("is for allies: in a fight nobody on the other side is ticked, and one ticked before it began has nothing of it", async () => {
    people(6);
    const storyId = await calm();
    stands(storyId, sarah(), walter());
    expect(save(storyId, walter())).toMatchObject({ extra: 3 });
    await brawl(storyId);
    expect(foesOf(linesNow(t.world, storyId), sam())).toEqual([walter()]);
    expect(inAura(storyId)).toEqual([[sarah()]]);
    expect(save(storyId, walter())).toMatchObject({ extra: 0 });
    expect(save(storyId, sarah())).toMatchObject({ extra: 3 });
    expect(view(storyId, sam())!.on).toEqual([{ id: AURA, name: "Aura of Protection", note: "Sarah stands in it" }]);
    expect(() => stands(storyId, sarah(), walter())).toThrow("Walter Brask fights against them, and the aura is for their allies.");
    // Saying it takes nothing of a turn, and is said in anyone's turn.
    const turnBefore = fightNow(t.world, storyId)!.turn;
    stands(storyId, sarah());
    expect(linesNow(t.world, storyId).at(-1)!.spends?.costs ?? []).toEqual([]);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).not.toBe(turnBefore);
    expect(action(storyId, sam(), AURA)!.why).toBe("");
    use(storyId, sam(), AURA_CLEAR);
    expect(aurasNow(t.world, storyId)).toEqual([]);
  });

  it("goes on the saving throw a spell asks of an ally in it", async () => {
    people(6);
    const storyId = await brawl();
    stands(storyId, sarah());
    next(storyId);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    const fear = cast(storyId, walter(), "Fear", [sarah(), sam()]);
    const of = (id: number) => fear.cast!.results.find((r) => r.targetId === id)!.save!;
    expect(of(sarah()).because).toContain(AURA_WHY);
    expect(of(sarah()).bonus).toBe(4);
    expect(of(sam()).because.filter((b) => b.includes("Aura of Protection"))).toEqual(["Aura of Protection: +3."]);
  });

  it("Aura of Courage: a Frightened ally in the aura is not Frightened while there, and is again when they leave it", async () => {
    people(10, false);
    const storyId = await calm();
    leave("Frightened", sarah());
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
    expect(check(storyId, sarah()).mode).toBe("disadvantage");
    await say(storyId, "I look her over.");
    expect(sentText(storyId).split(FEAR).length - 1).toBe(1);

    // "If a Frightened ally enters the aura, that condition has no effect on that ally while there."
    stands(storyId, sarah());
    expect(all(storyId, sarah())).toEqual(["Frightened"]);
    expect(counted(storyId, sarah())).toEqual([]);
    expect(proofOf(t.world, storyId, sarah())).toEqual([{ key: "frightened", by: "Aura of Courage", when: "while they stand in Sam Calloway's aura", own: false }]);
    expect(check(storyId, sarah()).mode).toBe("normal");
    await say(storyId, "I stand beside her.");
    expect(sentText(storyId)).not.toContain(FEAR);

    use(storyId, sam(), AURA_CLEAR);
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
    expect(check(storyId, sarah()).mode).toBe("disadvantage");
    // The card is still given by hand to an ally: it is the Paladin's aura that keeps it off, and they may walk out of it.
    take("Frightened", sarah());
    stands(storyId, sarah());
    expect(await give("Frightened", sarah(), storyId)).toBeLessThan(300);
    expect(all(storyId, sarah())).toEqual(["Frightened"]);
    expect(counted(storyId, sarah())).toEqual([]);
    // Charmed is another feature's, and this Paladin took no oath.
    take("Frightened", sarah());
    leave("Charmed", sarah());
    expect(counted(storyId, sarah())).toEqual(["Charmed"]);
  });

  it("Aura of Courage: a spell leaves no fear on an ally in the aura, and the line says why", async () => {
    people(10, false);
    const storyId = await brawl();
    stands(storyId, sarah());
    next(storyId);
    next(storyId);
    // A 2 on the die fails the saving throw even with the aura's 3.
    bookDice.d20 = () => 2;
    const fear = cast(storyId, walter(), "Fear", [sarah()]);
    expect(fear.cast!.results[0]!.save).toMatchObject({ success: false });
    expect(fear.cast!.own).toContain("Sarah cannot be Frightened while they stand in Sam Calloway's aura: Aura of Courage.");
    expect(all(storyId, sarah())).toEqual([]);
    // Out of the aura, the same spell takes hold.
    use(storyId, sam(), AURA_CLEAR);
    next(storyId);
    next(storyId);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(walter());
    const again = cast(storyId, walter(), "Fear", [sarah()]);
    expect(again.cast!.own ?? []).toEqual([]);
    expect(all(storyId, sarah())).toEqual(["Frightened"]);
  });

  it("Aura of Devotion: the same of Charmed, for a Paladin of the Oath of Devotion from level 7", async () => {
    people(7);
    const storyId = await brawl();
    leave("Charmed", sarah());
    expect(counted(storyId, sarah())).toEqual(["Charmed"]);
    stands(storyId, sarah());
    expect(counted(storyId, sarah())).toEqual([]);
    expect(proofOf(t.world, storyId, sarah())).toEqual([{ key: "charmed", by: "Aura of Devotion", when: "while they stand in Sam Calloway's aura", own: false }]);
    take("Charmed", sarah());
    next(storyId);
    next(storyId);
    bookDice.d20 = () => 2;
    const pattern = cast(storyId, walter(), "Hypnotic Pattern", [sarah()]);
    expect(pattern.cast!.own).toContain("Sarah cannot be Charmed while they stand in Sam Calloway's aura: Aura of Devotion.");
    // Nothing that rides on the charm is left on them either.
    expect(all(storyId, sarah())).toEqual([]);
    // Level 7 has no Aura of Courage yet.
    leave("Frightened", sarah());
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
    // Without the oath there is no Aura of Devotion.
    people(7, false);
    take("Frightened", sarah());
    leave("Charmed", sarah());
    expect(counted(storyId, sarah())).toEqual(["Charmed"]);
  });

  it("adds to the Death Saving Throw of an ally in it, from Hit Points and at the start of their turn in a fight", async () => {
    people(6);
    const storyId = await calm();
    stands(storyId, sarah());
    hurt(storyId, sarah(), 30);
    expect(how(storyId, sarah()).state).toBe("dying");
    // An 8 fails on its own, and with the aura's 3 it is 11.
    const byHand = deathSave(storyId, sarah());
    expect(byHand).toMatchObject({ rolled: 8, bonus: 3, total: 11, book: { type: "death-save", rolled: 8, plus: { amount: 3, by: "Sam Calloway" } } });
    expect(last(storyId)).toBe("Death Saving Throw for Sarah: d20 rolled 8, plus 3 for Sam Calloway's Aura of Protection, total 11. Succeeded. Sarah is still unconscious and dying.");
    expect(how(storyId, sarah())).toMatchObject({ successes: 1, failures: 0 });
    // A 1 on the die is two failures whatever is added.
    bookDice.d20 = () => 1;
    expect(deathSave(storyId, sarah())).toMatchObject({ rolled: 1, total: 4 });
    expect(how(storyId, sarah())).toMatchObject({ successes: 1, failures: 2 });

    // In a fight the app rolls it as their turn begins.
    bookDice.d20 = () => 8;
    await brawl(storyId);
    next(storyId);
    expect(fightNow(t.world, storyId)!.turn).toBe(sarah());
    const inFight = state(storyId).messages.filter((m) => m.kind === "dice").at(-1)!.dice!;
    expect(inFight).toMatchObject({ rolled: 8, bonus: 3, total: 11, book: { type: "death-save", plus: { amount: 3, by: "Sam Calloway" } } });
    expect(last(storyId)).toContain("Death Saving Throw for Sarah: d20 rolled 8, plus 3 for Sam Calloway's Aura of Protection, total 11. Succeeded.");
    expect(how(storyId, sarah())).toMatchObject({ successes: 2, failures: 2 });
  });

  it("adds nothing to a Death Saving Throw of the Paladin's own, nor to an ally's while the Paladin is down", async () => {
    people(6);
    const storyId = await calm();
    stands(storyId, sarah());
    hurt(storyId, sam(), 60);
    hurt(storyId, sarah(), 30);
    const own = deathSave(storyId, sam());
    expect(own).toMatchObject({ rolled: 8, bonus: 0, total: 8 });
    expect(own.book).not.toHaveProperty("plus");
    expect(last(storyId)).toBe("Death Saving Throw for Sam Calloway: d20 rolled 8. Failed. Sam Calloway is still unconscious and dying.");
    const ally = deathSave(storyId, sarah());
    expect(ally).toMatchObject({ rolled: 8, bonus: 0, total: 8 });
    expect(ally.book).not.toHaveProperty("plus");
  });

  it("gives a Paladin who stands in a stronger Paladin's aura that one in place of their own, and never both", async () => {
    // Sarah is a Paladin too, with Charisma 12: her own aura adds 1.
    people(6, true, paladin(6, true, { ...PLAIN, cha: 12 }));
    const storyId = await calm();
    expect(save(storyId, sarah())).toMatchObject({ extra: 1 });
    stands(storyId, sarah());
    use(storyId, sarah(), AURA, { targets: [sam()] });
    expect(aurasNow(t.world, storyId).map((a) => [a.who, a.amount, [...a.in]])).toEqual([
      ["Sam Calloway", 3, [sarah()]],
      ["Sarah", 1, [sam()]],
    ]);
    const hers = save(storyId, sarah());
    expect(hers).toMatchObject({ extra: 3 });
    expect(hers.because.filter((b) => b.includes("Aura of Protection"))).toEqual(["Aura of Protection: +1.", "Aura of Protection (Sam Calloway's, in place of their own): +2 more."]);
    const his = save(storyId, sam());
    expect(his).toMatchObject({ extra: 3 });
    expect(his.because.filter((b) => b.includes("Aura of Protection"))).toEqual(["Aura of Protection: +3."]);
  });

  it("is no part of a world played Light", async () => {
    people(10);
    const storyId = await calm();
    stands(storyId, sarah());
    leave("Frightened", sarah());
    expect(counted(storyId, sarah())).toEqual([]);
    setSetting(t.world, { mode: "light" });
    expect(aurasNow(t.world, storyId)).toEqual([]);
    expect(counted(storyId, sarah())).toEqual(["Frightened"]);
  });
});
