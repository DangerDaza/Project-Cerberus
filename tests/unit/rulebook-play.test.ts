// Playing by the rule book, the Light way: the arithmetic of a check, what the
// book's conditions do to one, the switch on a world, sheets, and the narrator
// asking for a roll. Every number here is the rule book's own; the section it
// comes from is named beside it in src/shared/rulebook-play.ts.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { ConditionInput } from "../../src/shared/rules.ts";
import {
  ABILITIES,
  ABILITY_NAME,
  BOOK_CONDITIONS,
  BOOK_EFFECTS,
  DIFFICULTIES,
  SKILLS,
  TOOLS,
  abilityFrom,
  abilityModifier,
  askedDifficulty,
  bookCondition,
  checkName,
  difficultyFrom,
  difficultyWords,
  effectWords,
  plainSheet,
  planCheck,
  readCheckTag,
  skillFrom,
  skillOf,
  throwCheck,
  toolFrom,
  withoutCheckTag,
  type CheckInput,
  type RulebookWorldView,
  type Sheet,
  type SkillId,
} from "../../src/shared/rulebook-play.ts";
import type { Ability, CreatureEntry } from "../../src/shared/rulebook.ts";
import { readGearLine, readSkillsLine, sheetFromStatBlock } from "../../src/shared/rulebook-sheet.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, bookPart, checkLine, checkSheet, getSetting, listSheets, openAsk, playView, rollCheck, setSetting, setSheet, sheetOf, skipAsk, takeAsk } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const ask = (more: Partial<CheckInput> = {}) => ({
  kind: "check" as const,
  ability: "dex" as const,
  skill: "" as const,
  advantage: false,
  disadvantage: false,
  needsSight: false,
  needsHearing: false,
  fearOutOfSight: false,
  ...more,
});

/** A die that gives these numbers in turn. */
const dieOf = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

describe("the book's numbers", () => {
  it("turns a score into a modifier as the book's table does", () => {
    // playing-the-game/the-six-abilities/ability-modifiers
    // The table's sixteen rows, each a run of scores and what they add.
    const table: [number, number, number][] = [
      [1, 1, -5], [2, 3, -4], [4, 5, -3], [6, 7, -2], [8, 9, -1], [10, 11, 0], [12, 13, 1], [14, 15, 2],
      [16, 17, 3], [18, 19, 4], [20, 21, 5], [22, 23, 6], [24, 25, 7], [26, 27, 8], [28, 29, 9], [30, 30, 10],
    ];
    let checked = 0;
    for (const [from, to, modifier] of table) {
      for (let score = from; score <= to; score++, checked++) expect(abilityModifier(score), `score ${score}`).toBe(modifier);
    }
    expect(checked).toBe(30);
  });

  it("has the book's six difficulties, with medium at 13, and reads them by name or number", () => {
    expect(DIFFICULTIES.map((d) => d.dc)).toEqual([5, 10, 13, 20, 25, 30]);
    expect(difficultyFrom("hard")).toBe(20);
    expect(difficultyFrom("Very Easy")).toBe(5);
    expect(difficultyFrom("nearly impossible")).toBe(30);
    expect(difficultyFrom("17")).toBe(17);
    expect(difficultyFrom("fiendish")).toBeUndefined();
    expect(difficultyFrom("0")).toBeUndefined();
    expect(difficultyWords(20)).toBe("hard (20)");
    expect(difficultyWords(17)).toBe("17");
  });

  it("has the book's eighteen skills, each with the ability the book gives it", () => {
    expect(SKILLS).toHaveLength(18);
    const table = srd().section("playing-the-game/proficiency/skill-proficiencies");
    const text = JSON.stringify(table);
    for (const s of SKILLS) expect(text, s.name).toContain(s.name);
    expect(SKILLS.find((s) => s.id === "stealth")?.ability).toBe("dex");
    expect(SKILLS.find((s) => s.id === "athletics")?.ability).toBe("str");
    expect(SKILLS.find((s) => s.id === "insight")?.ability).toBe("wis");
    expect(SKILLS.find((s) => s.id === "arcana")?.ability).toBe("int");
    expect(SKILLS.find((s) => s.id === "persuasion")?.ability).toBe("cha");
    expect(skillFrom("Sleight of Hand")).toBe("sleight-of-hand");
    expect(skillFrom("Animal Handling")).toBe("animal-handling");
    expect(skillFrom("Juggling")).toBeUndefined();
    expect(abilityFrom("Dexterity")).toBe("dex");
    expect(abilityFrom("WIS")).toBe("wis");
    expect(abilityFrom("Luck")).toBeUndefined();
    expect(checkName("dex", "stealth")).toBe("Dexterity (Stealth)");
    expect(checkName("con", "")).toBe("Constitution");
  });

  it("knows the book's fifteen conditions, and every one is in the book's glossary", () => {
    expect(Object.keys(BOOK_EFFECTS)).toHaveLength(15);
    expect(BOOK_CONDITIONS.map((c) => c.name.toLowerCase()).sort()).toEqual(Object.keys(BOOK_EFFECTS).sort());
    for (const key of Object.keys(BOOK_EFFECTS)) {
      expect(srd().section(`rules-glossary/rules-definitions/${key}-condition`), key).toBeTruthy();
    }
    for (const c of BOOK_CONDITIONS) {
      expect(c.cant, c.name).not.toBe("");
      expect(c.endsWhen, c.name).not.toBe("");
    }
    expect(bookCondition("Poisoned")).toEqual({ key: "poisoned", level: 1 });
    expect(bookCondition("  poisoned ")).toEqual({ key: "poisoned", level: 1 });
    expect(bookCondition("Exhaustion 3")).toEqual({ key: "exhaustion", level: 3 });
    expect(bookCondition("Exhaustion level 2")).toEqual({ key: "exhaustion", level: 2 });
    expect(bookCondition("Exhaustion 9")).toEqual({ key: "exhaustion", level: 5 });
    expect(bookCondition("Vengeful")).toBeUndefined();
    expect(bookCondition("Poisoned 2")).toBeUndefined();
    expect(effectWords("poisoned")).toContain("Disadvantage on ability checks");
    expect(effectWords("prone")).toBe("");
  });
});

describe("working out a check", () => {
  const sheet: Sheet = { scores: { str: 8, dex: 16, con: 12, int: 10, wis: 14, cha: 10 }, proficiency: 3, skills: ["stealth"], expertise: [], saves: ["dex"], tools: [] };

  it("adds the ability's modifier, and the Proficiency Bonus only where they are proficient", () => {
    expect(planCheck(sheet, [], ask({ skill: "stealth" }))).toMatchObject({ modifier: 3, proficiency: 3, penalty: 0, mode: "normal", fails: "" });
    expect(planCheck(sheet, [], ask({ skill: "acrobatics" }))).toMatchObject({ modifier: 3, proficiency: 0 });
    expect(planCheck(sheet, [], ask())).toMatchObject({ modifier: 3, proficiency: 0 });
    expect(planCheck(sheet, [], ask({ kind: "save" }))).toMatchObject({ modifier: 3, proficiency: 3 });
    expect(planCheck(sheet, [], ask({ kind: "save", ability: "str" }))).toMatchObject({ modifier: -1, proficiency: 0 });
    // Someone with no sheet is average at everything.
    expect(planCheck(plainSheet(), [], ask({ skill: "stealth" }))).toMatchObject({ modifier: 0, proficiency: 0 });
  });

  it("gives Poisoned Disadvantage on ability checks and leaves saving throws alone", () => {
    expect(planCheck(sheet, ["Poisoned"], ask()).mode).toBe("disadvantage");
    expect(planCheck(sheet, ["Poisoned"], ask({ kind: "save" })).mode).toBe("normal");
  });

  it("cancels Advantage against Disadvantage however many of each there are", () => {
    // playing-the-game/d20-tests/advantage-disadvantage/they-dont-stack
    const both = planCheck(sheet, ["Poisoned", "Frightened"], ask({ advantage: true }));
    expect(both.mode).toBe("normal");
    expect(both.because.join(" ")).toContain("cancel");
    expect(planCheck(sheet, [], ask({ advantage: true })).mode).toBe("advantage");
    expect(planCheck(sheet, [], ask({ advantage: true, disadvantage: true })).mode).toBe("normal");
  });

  it("lets fear weigh on a check only while what they fear is in sight", () => {
    expect(planCheck(sheet, ["Frightened"], ask()).mode).toBe("disadvantage");
    expect(planCheck(sheet, ["Frightened"], ask({ fearOutOfSight: true })).mode).toBe("normal");
    expect(planCheck(sheet, ["Frightened"], ask({ kind: "save" })).mode).toBe("normal");
  });

  it("fails a check that needs a sense they are without, with no roll", () => {
    expect(planCheck(sheet, ["Blinded"], ask({ needsSight: true })).fails).toContain("sight");
    expect(planCheck(sheet, ["Blinded"], ask()).fails).toBe("");
    expect(planCheck(sheet, ["Deafened"], ask({ needsHearing: true })).fails).toContain("hearing");
    expect(planCheck(sheet, ["Deafened"], ask({ needsSight: true })).fails).toBe("");
  });

  it("takes 2 off every d20 roll for each level of Exhaustion", () => {
    expect(planCheck(sheet, ["Exhaustion"], ask()).penalty).toBe(2);
    expect(planCheck(sheet, ["Exhaustion 3"], ask()).penalty).toBe(6);
    expect(planCheck(sheet, ["Exhaustion 3"], ask({ kind: "save" })).penalty).toBe(6);
  });

  it("fails Strength and Dexterity saving throws for someone who cannot move, and no others", () => {
    for (const name of ["Paralyzed", "Petrified", "Stunned", "Unconscious"]) {
      expect(planCheck(sheet, [name], ask({ kind: "save", ability: "dex" })).fails, name).not.toBe("");
      expect(planCheck(sheet, [name], ask({ kind: "save", ability: "str" })).fails, name).not.toBe("");
      expect(planCheck(sheet, [name], ask({ kind: "save", ability: "wis" })).fails, name).toBe("");
      expect(planCheck(sheet, [name], ask({ ability: "dex" })).fails, name).toBe("");
    }
    expect(planCheck(sheet, ["Restrained"], ask({ kind: "save", ability: "dex" })).mode).toBe("disadvantage");
    expect(planCheck(sheet, ["Restrained"], ask({ kind: "save", ability: "con" })).mode).toBe("normal");
  });

  it("is not moved by a condition the book does not have", () => {
    expect(planCheck(sheet, ["Vengeful", "Hurt", "Exhausted"], ask())).toMatchObject({ mode: "normal", penalty: 0, fails: "", because: [] });
  });

  it("succeeds when the total equals the number to reach", () => {
    const plan = planCheck(sheet, [], ask({ skill: "stealth" }));
    expect(throwCheck(plan, 20, dieOf(14))).toEqual({ dice: [14], used: 14, total: 20, success: true, notes: [] });
    expect(throwCheck(plan, 20, dieOf(13))).toMatchObject({ total: 19, success: false });
  });

  it("throws two dice and keeps the higher or the lower", () => {
    expect(throwCheck(planCheck(sheet, [], ask({ advantage: true })), 15, dieOf(4, 17))).toEqual({ dice: [4, 17], used: 17, total: 20, success: true, notes: [] });
    expect(throwCheck(planCheck(sheet, ["Poisoned"], ask()), 15, dieOf(4, 17))).toEqual({ dice: [4, 17], used: 4, total: 7, success: false, notes: [] });
  });

  it("gives a 20 or a 1 on the die no meaning of its own", () => {
    // The book gives those a meaning for attack rolls only.
    expect(throwCheck(planCheck(plainSheet(), [], ask()), 25, dieOf(20)).success).toBe(false);
    expect(throwCheck(planCheck({ ...sheet, scores: { ...sheet.scores, dex: 30 } }, [], ask()), 10, dieOf(1)).success).toBe(true);
  });

  it("throws nothing for a roll that fails anyway", () => {
    let thrown = 0;
    const result = throwCheck(planCheck(sheet, ["Unconscious"], ask({ kind: "save" })), 5, () => {
      thrown++;
      return 20;
    });
    expect(result).toEqual({ dice: [], used: 0, total: 0, success: false, notes: [] });
    expect(thrown).toBe(0);
  });
});

describe("the narrator's request for a roll", () => {
  it("is read from the tag", () => {
    const text = 'She waits.\n\n<check ability="Dexterity" skill="Stealth" difficulty="hard">crossing the yard unseen</check>';
    expect(readCheckTag(text)).toEqual({ who: "", kind: "check", ability: "dex", skill: "stealth", tool: "", dc: 20, needsSight: false, needsHearing: false, why: "crossing the yard unseen" });
    expect(readCheckTag('<check ability="con" save="yes" difficulty="15" who="Sarah" needs="sight">the fumes</check>')).toMatchObject({ who: "Sarah", kind: "save", ability: "con", skill: "", dc: 15, needsSight: true });
    expect(readCheckTag('<check ability="wis" skill="perception" dc="12"/>')).toMatchObject({ ability: "wis", skill: "perception", dc: 12, why: "" });
  });

  it("is not guessed at when it cannot be read", () => {
    expect(readCheckTag("Nothing to roll here.")).toBeUndefined();
    expect(readCheckTag('<check ability="Luck" difficulty="hard">x</check>')).toBeUndefined();
    expect(readCheckTag('<check ability="Dexterity" difficulty="fiendish">x</check>')).toBeUndefined();
    expect(readCheckTag('<check ability="Dexterity">x</check>')).toBeUndefined();
  });

  it("reads a difficulty written with its number beside it, and guesses at none", () => {
    expect(askedDifficulty("hard")).toBe(20);
    expect(askedDifficulty("Hard (20)")).toBe(20);
    expect(askedDifficulty("20 (hard)")).toBe(20);
    expect(askedDifficulty("very hard, 25")).toBe(25);
    expect(askedDifficulty("DC 15")).toBe(15);
    expect(askedDifficulty("DC15")).toBe(15);
    expect(askedDifficulty("Medium.")).toBe(13);
    // The book's own number for it beside the name is no quarrel; a number alone is taken as it is.
    expect(askedDifficulty("medium (15)")).toBe(13);
    expect(askedDifficulty("medium (13)")).toBe(13);
    expect(askedDifficulty("medium (14)")).toBeUndefined();
    expect(askedDifficulty("17")).toBe(17);
    // A name and a number that say different things, words off the table, two numbers, a number out of range.
    expect(askedDifficulty("hard (15)")).toBeUndefined();
    expect(askedDifficulty("fiendish")).toBeUndefined();
    expect(askedDifficulty("fiendish (20)")).toBeUndefined();
    expect(askedDifficulty("15 to 20")).toBeUndefined();
    expect(askedDifficulty("DC 0")).toBeUndefined();
    expect(askedDifficulty("hard (99)")).toBeUndefined();
    expect(askedDifficulty("")).toBeUndefined();
    expect(readCheckTag('<check ability="Dexterity" skill="Stealth" difficulty="hard (20)">over the wall</check>')).toMatchObject({ ability: "dex", skill: "stealth", dc: 20 });
    expect(readCheckTag('<check ability="Strength" difficulty="DC 15">the door</check>')).toMatchObject({ ability: "str", dc: 15 });
    expect(readCheckTag('<check ability="Strength" difficulty="hard (15)">the door</check>')).toBeUndefined();
  });

  it("comes out of the words, finished or half written", () => {
    expect(withoutCheckTag('She waits.\n\n<check ability="Dexterity" difficulty="hard">crossing</check>')).toBe("She waits.");
    expect(withoutCheckTag("She waits.\n\n<check abil")).toBe("She waits.");
    expect(withoutCheckTag("She waits.\n\n<ch")).toBe("She waits.");
    expect(withoutCheckTag('She waits.\n\n<check ability="Dexterity" difficulty="hard">cross')).toBe("She waits.");
    expect(withoutCheckTag("She checks the lock. It holds.")).toBe("She checks the lock. It holds.");
  });
});

describe("a sheet", () => {
  it("is put in shape, and refused in plain words when a number is off", () => {
    expect(checkSheet({})).toEqual(plainSheet());
    expect(checkSheet({ scores: { str: 18 }, proficiency: 4, skills: ["stealth", "juggling", "arcana", "stealth"], saves: ["wis", "luck"] })).toEqual({
      scores: { str: 18, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      proficiency: 4,
      skills: ["arcana", "stealth"],
      expertise: [],
      saves: ["wis"],
      tools: [],
    });
    expect(() => checkSheet({ scores: { str: 31 } })).toThrow(/Strength should be a whole number from 1 to 30/);
    expect(() => checkSheet({ scores: { dex: 0 } })).toThrow(/Dexterity/);
    expect(() => checkSheet({ scores: { con: 12.5 } })).toThrow(/Constitution/);
    expect(() => checkSheet({ proficiency: 10 })).toThrow(/Proficiency Bonus/);
    expect(ABILITIES).toHaveLength(6);
  });
});

describe("a world played by the rule book", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    d20 = bookDice.d20;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    t.cleanup();
  });

  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const check = (more: Record<string, unknown> = {}) => ({ personId: sam(), kind: "check", ability: "dex", skill: "stealth", dc: 13, ...more });
  const give = (who: number, name: string, more: Partial<ConditionInput> = {}) => {
    const card = BOOK_CONDITIONS.find((c) => c.name === name.replace(/ \d$/, ""))!;
    return giveCondition(t.world, { ...card, name, cause: "", target: "", how: "", strength: 2, seen: "open", ...more }, { personId: who, origin: more.seen === "sealed" ? "knife" : "player", since: "" });
  };
  const lastReply = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
  const promptOf = (storyId: number) => {
    const last = lastReply(storyId);
    return t.play.promptView(t.world, storyId, last.id, last.variant!.id);
  };
  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  }

  it("starts with the switch off, and off means nothing of the book is there", async () => {
    expect(getSetting(t.world)).toEqual({ mode: "off", narratorAsks: true, ownMayDie: false, partyActs: true });
    const storyId = await startStory(t);
    expect(bookPart(t.world)).toBe("");
    expect(playView(t.world, storyId)).toBeNull();
    expect(t.play.getState(t.world, storyId).rulebook).toBeNull();
    expect(() => rollCheck(t.world, storyId, check(), { writing: false })).toThrow(/not played by the rule book/);
    expect(promptOf(storyId).system.map((p) => p.label)).toEqual(["The narrator's rules", "The world", "The cast", "Other people"]);
  });

  it("sends the narrator the same prompt, to the letter, after the switch has been turned on and off again", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I look around the kitchen.");
    const before = promptOf(storyId);

    // The world is played by the book for a while: a sheet, a roll taken back, the narrator allowed to ask. Then it is switched off.
    setSetting(t.world, { mode: "light" });
    setSheet(t.world, sam(), { scores: { dex: 18 }, skills: ["stealth"] });
    setSheet(t.world, sarah(), { scores: { cha: 16 }, saves: ["wis"] });
    rollCheck(t.world, storyId, check(), { writing: false });
    t.play.undo(t.world, storyId);
    setSetting(t.world, { mode: "off" });

    // Another version of the same reply is written from the same story, so the prompt can be held against the first.
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    const after = promptOf(storyId);
    expect(after.system).toEqual(before.system);
    expect(after.messages).toEqual(before.messages);
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));

    // And with it on, the one thing that differs is the part that says so.
    setSetting(t.world, { mode: "light" });
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    const on = promptOf(storyId);
    expect(on.system.filter((p) => p.label !== "The rule book")).toEqual(before.system);
    // And one sentence at the very end, for this reply only: what is uncertain is rolled.
    const without = JSON.stringify(on.messages).replace(/If something is being attempted now[^\\"]*?ask for the roll\.\\n/, "");
    expect(without).toBe(JSON.stringify(before.messages));
  });

  it("leaves a reply's words alone while the switch is off, even words shaped like a request", () => {
    const text = 'She waits.\n\n<check ability="Dexterity" difficulty="hard">crossing</check>';
    expect(takeAsk(t.world, 1, { turnId: 1, messageId: 1, variantId: 1, status: "done", text })).toBe(text);
    setSetting(t.world, { mode: "light", narratorAsks: false });
    expect(takeAsk(t.world, 1, { turnId: 1, messageId: 1, variantId: 1, status: "done", text })).toBe(text);
  });

  it("is switched on and off, and says no to a setting it does not know", () => {
    expect(setSetting(t.world, { mode: "light" })).toEqual({ mode: "light", narratorAsks: true, ownMayDie: false, partyActs: true });
    expect(setSetting(t.world, { narratorAsks: false })).toEqual({ mode: "light", narratorAsks: false, ownMayDie: false, partyActs: true });
    expect(() => setSetting(t.world, { mode: "fuller" })).toThrow(/"off", "light" or "full"/);
    expect(getSetting(t.world)).toEqual({ mode: "light", narratorAsks: false, ownMayDie: false, partyActs: true });
    expect(setSetting(t.world, { mode: "off" }).mode).toBe("off");
  });

  it("keeps a person's sheet, and keeps it while the switch is off", () => {
    expect(sheetOf(t.world, sam())).toEqual(plainSheet());
    setSheet(t.world, sam(), { scores: { dex: 16 }, proficiency: 3, skills: ["stealth"] });
    setSheet(t.world, sam(), { scores: { dex: 17 }, proficiency: 3, skills: ["stealth"], saves: ["dex"] });
    expect(sheetOf(t.world, sam()).scores.dex).toBe(17);
    expect(Object.keys(listSheets(t.world))).toEqual([String(sam())]);
    expect(t.world.rules.open.list("book_sheet")).toHaveLength(1);
    expect(() => setSheet(t.world, 9999, {})).toThrow(/isn't in this world/);
  });

  it("rolls a check on the app's own die and writes it into the story", async () => {
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    setSheet(t.world, sam(), { scores: { dex: 16 }, proficiency: 3, skills: ["stealth"] });
    bookDice.d20 = dieOf(9);
    const roll = rollCheck(t.world, storyId, check({ label: "crossing the yard" }), { writing: false });
    expect(roll).toMatchObject({ sides: 20, rolled: 9, bonus: 6, total: 15, label: "crossing the yard" });
    expect(roll.check).toMatchObject({ who: "Sam Calloway", ability: "dex", skill: "stealth", dc: 13, dice: [9], mode: "normal", modifier: 3, proficiency: 3, penalty: 0, success: true });
    const line = t.play.getState(t.world, storyId).messages.at(-1)!;
    expect(line.kind).toBe("dice");
    expect(line.dice?.check?.success).toBe(true);
    expect(line.text).toBe("Check for Sam Calloway, Dexterity (Stealth), for: crossing the yard. Difficulty: medium (13). d20 rolled 9, plus 6, total 15. Succeeded.");

    // The narrator is sent the line with the next message, and the stand-in carries the result into the story.
    await say(storyId, "I go.");
    const sent = promptOf(storyId).messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
    expect(sent).toContain(`<dice>${line.text}</dice>`);
    expect(lastReply(storyId).text).toContain("Sam Calloway manages it.");
    expect(promptOf(storyId).system.map((p) => p.label)).toEqual(["The narrator's rules", "The rule book", "The world", "The cast", "Other people"]);
  });

  it("takes the roll back with Undo, like any other roll", async () => {
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    rollCheck(t.world, storyId, check(), { writing: false });
    expect(t.play.getState(t.world, storyId).messages.at(-1)!.kind).toBe("dice");
    t.play.undo(t.world, storyId);
    expect(t.play.getState(t.world, storyId).messages.map((m) => m.role)).toEqual(["event", "narrator"]);
  });

  it("lets the book's conditions change the roll, and never names one to the narrator", async () => {
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    give(sarah(), "Poisoned");
    bookDice.d20 = dieOf(18, 3);
    const roll = rollCheck(t.world, storyId, check({ personId: sarah(), skill: "", ability: "str", dc: 10 }), { writing: false });
    expect(roll.check).toMatchObject({ dice: [18, 3], mode: "disadvantage", success: false });
    expect(roll.rolled).toBe(3);
    expect(roll.check!.because.join(" ")).toContain("Poisoned");
    const line = checkLine(roll);
    expect(line).toBe("Check for Sarah, Strength. Difficulty: easy (10). d20 rolled 3 (the lower of 18 and 3), total 3. Failed.");
    expect(line).not.toContain("Poisoned");

    give(sarah(), "Exhaustion 2");
    bookDice.d20 = dieOf(12);
    const save = rollCheck(t.world, storyId, check({ personId: sarah(), kind: "save", ability: "con", dc: 10, label: "the cold" }), { writing: false });
    expect(save).toMatchObject({ rolled: 12, bonus: -4, total: 8 });
    expect(checkLine(save)).toBe("Saving throw for Sarah, Constitution, against: the cold. Difficulty: easy (10). d20 rolled 12, minus 4, total 8. Failed.");
  });

  it("says so when a roll fails without the die", async () => {
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    give(sam(), "Blinded");
    let thrown = 0;
    bookDice.d20 = () => {
      thrown++;
      return 20;
    };
    const roll = rollCheck(t.world, storyId, check({ skill: "perception", ability: "wis", needsSight: true, dc: 5 }), { writing: false });
    expect(thrown).toBe(0);
    expect(roll.check).toMatchObject({ dice: [], success: false });
    expect(checkLine(roll)).toBe("Check for Sam Calloway, Wisdom (Perception). Difficulty: very easy (5). No roll was needed. Failed.");
  });

  it("never lets a sealed condition move a die the player can see", async () => {
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    give(sarah(), "Poisoned", { seen: "sealed" });
    bookDice.d20 = dieOf(11, 2);
    const roll = rollCheck(t.world, storyId, check({ personId: sarah(), dc: 10 }), { writing: false });
    expect(roll.check).toMatchObject({ dice: [11], mode: "normal", because: [], success: true });
    expect(JSON.stringify(t.play.getState(t.world, storyId))).not.toContain("Poisoned");
  });

  it("only rolls for someone in the scene, with a roll the book knows", async () => {
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    expect(() => rollCheck(t.world, storyId, check({ personId: personId(t.world, "Walter Brask") }), { writing: false })).toThrow(/not in the scene/);
    expect(() => rollCheck(t.world, storyId, check({ ability: "luck" }), { writing: false })).toThrow(/which ability/);
    expect(() => rollCheck(t.world, storyId, check({ skill: "juggling" }), { writing: false })).toThrow(/not a skill/);
    expect(() => rollCheck(t.world, storyId, check({ dc: 0 }), { writing: false })).toThrow(/how hard/);
    expect(() => rollCheck(t.world, storyId, check(), { writing: true })).toThrow(/still writing/);
    expect(t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice")).toHaveLength(0);
  });

  it("tells the narrator how rolls work, and how to ask only where it may", async () => {
    setSetting(t.world, { mode: "light" });
    expect(bookPart(t.world)).toContain("You never roll");
    expect(bookPart(t.world)).toContain("Asking for a roll");
    expect(bookPart(t.world)).toContain("Sleight of Hand");
    setSetting(t.world, { narratorAsks: false });
    expect(bookPart(t.world)).toContain("You never roll");
    expect(bookPart(t.world)).not.toContain("Asking for a roll");
    expect(bookPart(t.world)).not.toContain("<check");
    // Nobody from a shipped world or a test story is in the words the narrator is given.
    for (const p of t.world.listPeople()) expect(bookPart(t.world)).not.toContain(p.name.split(" ")[0]!);
  });

  it("takes the narrator's request out of the story and offers it as a roll", async () => {
    // The request itself, answered by hand. Rolling it at once is in rulebook-forced.test.ts.
    t.play.rollsAtOnce = false;
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    setSheet(t.world, sam(), { scores: { dex: 14 }, skills: ["stealth"] });
    await say(storyId, "I slip out by the back door. This needs a roll: Dexterity (Stealth), hard.");
    const reply = lastReply(storyId);
    expect(reply.text).not.toContain("<check");
    expect(reply.text).toContain("Stand-in narrator");
    const state = t.play.getState(t.world, storyId);
    expect(state.rulebook?.ask).toMatchObject({ personId: sam(), kind: "check", ability: "dex", skill: "stealth", dc: 20, why: "what was just tried" });
    expect(state.rulebook?.sheets[sam()]?.scores.dex).toBe(14);

    // Rolled: the request is answered with its own terms, whatever the screen sends beside it.
    bookDice.d20 = dieOf(17);
    const roll = rollCheck(t.world, storyId, { askId: state.rulebook!.ask!.id, dc: 1, ability: "str" }, { writing: false });
    expect(roll.check).toMatchObject({ ability: "dex", skill: "stealth", dc: 20, askId: state.rulebook!.ask!.id, success: true });
    expect(roll.label).toBe("what was just tried");
    expect(openAsk(t.world, storyId)).toBeNull();
    expect(() => rollCheck(t.world, storyId, { askId: state.rulebook!.ask!.id }, { writing: false })).toThrow(/no longer waiting/);

    // Take the roll back and the request waits again.
    t.play.undo(t.world, storyId);
    expect(openAsk(t.world, storyId)?.id).toBe(state.rulebook!.ask!.id);

    // The story goes on from the roll.
    rollCheck(t.world, storyId, { askId: state.rulebook!.ask!.id }, { writing: false });
    t.play.continueStory(t.world, storyId, { note: "" });
    await t.play.settled(t.world, storyId);
    expect(lastReply(storyId).text).toContain("Sam Calloway manages it.");
    expect(openAsk(t.world, storyId)).toBeNull();
  });

  it("takes a reply that is nothing but a request: it becomes a roll to make, and no markup is left in the story", async () => {
    // The request itself, answered by hand. Rolling it at once is in rulebook-forced.test.ts.
    t.play.rollsAtOnce = false;
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    setSheet(t.world, sam(), { scores: { dex: 14 }, skills: ["sleight-of-hand"] });
    await say(storyId, "I try the lock. This needs only a roll: Dexterity (Sleight of Hand), hard.");
    const reply = lastReply(storyId);
    expect(reply.text).toBe("");
    expect(reply.variant?.status).toBe("done");
    expect(reply.variant?.failure ?? null).toBeNull();
    const asked = openAsk(t.world, storyId);
    expect(asked).toMatchObject({ personId: sam(), kind: "check", ability: "dex", skill: "sleight-of-hand", dc: 20, why: "what was just tried" });

    // Rolled, the story goes on, and the narrator is sent the roll and no empty line of its own.
    bookDice.d20 = dieOf(16);
    rollCheck(t.world, storyId, { askId: asked!.id }, { writing: false });
    t.play.continueStory(t.world, storyId, { note: "" });
    await t.play.settled(t.world, storyId);
    expect(lastReply(storyId).text).toContain("Sam Calloway manages it.");
    const sent = promptOf(storyId);
    const parts = sent.messages.flatMap((m) => m.parts);
    expect(parts.every((p) => p.text.trim() !== "")).toBe(true);
    expect(parts.some((p) => p.text.includes("<check"))).toBe(false);
    expect(parts.some((p) => p.text.includes("<dice>Check for Sam Calloway, Dexterity (Sleight of Hand), for: what was just tried. Difficulty: hard (20). d20 rolled 16, plus 4, total 20. Succeeded.</dice>"))).toBe(true);
  });

  it("leaves a bare request as written when it cannot be made into a roll, rather than leave nothing at all", async () => {
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    await say(storyId, "I wait. This needs only a roll: Dexterity, hard, for Nobody Here.");
    expect(lastReply(storyId).text).toBe('<check ability="Dexterity" difficulty="hard" who="Nobody Here">what was just tried</check>');
    expect(openAsk(t.world, storyId)).toBeNull();
    // Stopped half way through, a bare request is no request either.
    const text = '<check ability="Dexterity" difficulty="hard">crossing</check>';
    expect(takeAsk(t.world, storyId, { turnId: 1, messageId: 1, variantId: 1, status: "stopped", text })).toBe(text);
  });

  it("lets the player wave a request away, and forgets a request with its reply", async () => {
    // The request itself, answered by hand. Rolling it at once is in rulebook-forced.test.ts.
    t.play.rollsAtOnce = false;
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    await say(storyId, "I listen at the door. This needs a roll: Wisdom (Perception), medium.");
    const first = openAsk(t.world, storyId)!;
    expect(first).toMatchObject({ ability: "wis", skill: "perception", dc: 13 });
    skipAsk(t.world, storyId, first.id);
    expect(openAsk(t.world, storyId)).toBeNull();
    expect(() => skipAsk(t.world, storyId, first.id)).toThrow(/no longer waiting/);

    // Another version of the reply asks afresh; the first version's request stays with the first version.
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    const second = openAsk(t.world, storyId)!;
    expect(second.id).not.toBe(first.id);
    t.play.chooseVariant(t.world, storyId, lastReply(storyId).id, 0);
    expect(openAsk(t.world, storyId)).toBeNull();
    t.play.chooseVariant(t.world, storyId, lastReply(storyId).id, 1);
    expect(openAsk(t.world, storyId)?.id).toBe(second.id);

    // Undo the exchange and nothing is asked. Switch the asking off and nothing is asked either.
    t.play.undo(t.world, storyId);
    expect(openAsk(t.world, storyId)).toBeNull();
    expect(t.world.rules.open.list("book_ask")).toHaveLength(0);
  });

  it("asks for someone else's roll by name, and drops a request for someone who is not there", async () => {
    // The request itself, answered by hand. Rolling it at once is in rulebook-forced.test.ts.
    t.play.rollsAtOnce = false;
    const storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    await say(storyId, "I throw the pan. This needs a saving throw: Dexterity, easy, for Sarah.");
    expect(openAsk(t.world, storyId)).toMatchObject({ personId: sarah(), kind: "save", ability: "dex", skill: "", dc: 10 });
    await say(storyId, "I shout down the street. This needs a roll: Wisdom (Perception), easy, for Walter Brask.");
    expect(lastReply(storyId).text).not.toContain("<check");
    expect(openAsk(t.world, storyId)).toBeNull();
  });

  it("is reached through its addresses", async () => {
    const storyId = await startStory(t);
    const slug = t.worlds.ids()[0]!;
    const base = `/api/worlds/${slug}`;
    const off = await call<RulebookWorldView>("GET", `${base}/rulebook`);
    // A world starts with no species of its own (R37).
    expect(off.json).toEqual({ setting: { mode: "off", narratorAsks: true, ownMayDie: false, partyActs: true }, sheets: {}, species: [], subclasses: [], backgrounds: [], feats: [], spells: [], grounds: [] });
    const refused = await call<{ error: string }>("POST", `${base}/stories/${storyId}/check`, check());
    expect(refused.status).toBe(409);
    expect(refused.json.error).toMatch(/Settings, under Rules/);

    expect((await call<RulebookWorldView>("PUT", `${base}/rulebook`, { mode: "light" })).json.setting.mode).toBe("light");
    expect((await call("PUT", `${base}/rulebook`, { mode: "fuller" })).status).toBe(400);
    const sheet = await call<RulebookWorldView>("PUT", `${base}/people/${sam()}/sheet`, { scores: { dex: 16 }, proficiency: 2, skills: ["stealth"], saves: [] });
    expect(sheet.json.sheets[sam()]?.scores.dex).toBe(16);
    expect((await call("PUT", `${base}/people/${sam()}/sheet`, { scores: { dex: 99 } })).status).toBe(400);
    expect((await call("PUT", `${base}/people/9999/sheet`, {})).status).toBe(404);

    bookDice.d20 = dieOf(10);
    const rolled = await call<PlayState>("POST", `${base}/stories/${storyId}/check`, check());
    expect(rolled.status).toBe(200);
    expect(rolled.json.messages.at(-1)?.dice?.check).toMatchObject({ dice: [10], modifier: 3, proficiency: 2, success: true });
    expect(rolled.json.rulebook).toMatchObject({ mode: "light", narratorAsks: true, ask: null });
    expect((await call("POST", `${base}/stories/9999/check`, check())).status).toBe(404);
    expect((await call("POST", `${base}/stories/${storyId}/check/asks/9999/skip`)).status).toBe(409);

    const cleared = await call<RulebookWorldView>("DELETE", `${base}/people/${sam()}/sheet`);
    expect(cleared.json.sheets).toEqual({});
  });
});

// ---- Expertise, and a sheet taken from one of the book's stat blocks ----------------------------

describe("Expertise", () => {
  const sheet: Sheet = { scores: { str: 10, dex: 14, con: 10, int: 10, wis: 12, cha: 10 }, proficiency: 2, skills: ["perception", "stealth"], expertise: ["stealth"], saves: ["dex"], tools: [] };
  const ask = (over: Partial<Parameters<typeof planCheck>[2]> = {}): Parameters<typeof planCheck>[2] => ({
    kind: "check",
    ability: "dex",
    skill: "stealth",
    advantage: false,
    disadvantage: false,
    needsSight: false,
    needsHearing: false,
    fearOutOfSight: false,
    ...over,
  });

  it("counts the Proficiency Bonus twice for that skill, as the book's glossary says, and once for any other", () => {
    const words = srd().section("rules-glossary/rules-definitions/expertise");
    expect(JSON.stringify(words?.section.blocks)).toContain("your Proficiency Bonus is doubled for that check");
    expect(planCheck(sheet, [], ask())).toMatchObject({ modifier: 2, proficiency: 4, expert: true });
    expect(planCheck(sheet, [], ask({ ability: "wis", skill: "perception" }))).toMatchObject({ modifier: 1, proficiency: 2, expert: false });
    expect(planCheck(sheet, [], ask({ skill: "acrobatics" }))).toMatchObject({ proficiency: 0, expert: false });
  });

  it("never doubles a saving throw", () => {
    expect(planCheck(sheet, [], ask({ kind: "save", skill: "" }))).toMatchObject({ modifier: 2, proficiency: 2, expert: false });
  });

  it("is kept on a sheet only with the proficiency it goes with, and an older sheet without any still reads", () => {
    expect(checkSheet({ skills: ["stealth", "arcana"], expertise: ["stealth", "stealth", "juggling"] })).toMatchObject({ skills: ["arcana", "stealth"], expertise: ["stealth"] });
    expect(() => checkSheet({ skills: ["arcana"], expertise: ["stealth"] })).toThrow(/Expertise in Stealth needs proficiency in Stealth/);
    expect(checkSheet({ scores: { dex: 16 }, proficiency: 3, skills: ["stealth"], saves: ["dex"] }).expertise).toEqual([]);
  });

  it("reaches the roll and the narrator's line as one number", async () => {
    const t = makeTestApp();
    const d20 = bookDice.d20;
    try {
      t.connect({});
      const storyId = await startStory(t);
      const sam = personId(t.world, "Sam Calloway");
      setSetting(t.world, { mode: "light" });
      setSheet(t.world, sam, { scores: { dex: 14 }, proficiency: 2, skills: ["stealth"], expertise: ["stealth"] });
      bookDice.d20 = () => 10;
      const roll = rollCheck(t.world, storyId, { personId: sam, kind: "check", ability: "dex", skill: "stealth", dc: 15, label: "the yard" }, { writing: false });
      expect(roll.check).toMatchObject({ modifier: 2, proficiency: 4, success: true });
      expect(checkLine(roll)).toContain("d20 rolled 10, plus 6, total 16. Succeeded.");
    } finally {
      bookDice.d20 = d20;
      t.cleanup();
    }
  });
});

describe("tools", () => {
  // Proficient in Sleight of Hand and Stealth, and with Thieves' Tools and a Lute.
  const sheet: Sheet = {
    scores: { str: 10, dex: 16, con: 10, int: 10, wis: 12, cha: 14 },
    proficiency: 3,
    skills: ["sleight-of-hand", "stealth"],
    expertise: ["stealth"],
    saves: ["dex"],
    tools: ["thieves-tools", "lute"],
  };
  const ask = (over: Partial<Parameters<typeof planCheck>[2]> = {}): Parameters<typeof planCheck>[2] => ({
    kind: "check",
    ability: "dex",
    skill: "",
    tool: "thieves-tools",
    advantage: false,
    disadvantage: false,
    needsSight: false,
    needsHearing: false,
    fearOutOfSight: false,
    ...over,
  });

  it("are the book's own, each with the ability the book lists for it", () => {
    const book = srd();
    const listed: { name: string; ability: string }[] = [];
    const plain = (text: string): string => text.replace(/’/g, "'");
    for (const section of book.sections) {
      if (!/^equipment\/tools\/(artisans-tools|other-tools)\/[^/]+$/.test(section.id)) continue;
      const props = section.blocks.flatMap((b) => (b.type === "props" ? b.items : []));
      const ability = (props.find((p) => p.label === "Ability")?.value ?? "").split(" ")[0] ?? "";
      const variants = props.find((p) => p.label === "Variants")?.value;
      const title = plain(section.title).replace(/\s*\(.*\)$/, "");
      // "Each requires a separate proficiency": a tool with variants is its variants.
      if (variants) for (const v of variants.split(/,\s*(?![^(]*\))/)) listed.push({ name: v.replace(/\s*\(.*\)$/, "").trim().toLowerCase(), ability });
      else listed.push({ name: title.toLowerCase(), ability });
    }
    expect(listed).toHaveLength(37);
    const ours = TOOLS.map((t) => ({ name: t.name.toLowerCase(), ability: ABILITY_NAME[t.ability] }));
    const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name);
    expect([...ours].sort(byName)).toEqual([...listed].sort(byName));
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(TOOLS.length);
    for (const t of TOOLS) expect(toolFrom(t.name)).toBe(t.id);
    expect(JSON.stringify(book.section("equipment/tools/artisans-tools")?.section.blocks)).toContain("Each of these tools requires a separate proficiency");
  });

  it("are read however the apostrophe was written, and nothing else is", () => {
    expect(toolFrom("Thieves’ Tools")).toBe("thieves-tools");
    expect(toolFrom("thieves' tools")).toBe("thieves-tools");
    expect(toolFrom("thieves-tools")).toBe("thieves-tools");
    expect(toolFrom("Three-Dragon Ante")).toBe("three-dragon-ante");
    expect(toolFrom("Pan Flute")).toBe("pan-flute");
    expect(toolFrom("Musical Instrument")).toBeUndefined();
    expect(toolFrom("Crowbar")).toBeUndefined();
    expect(toolFrom("")).toBeUndefined();
  });

  it("add the Proficiency Bonus for someone proficient with the tool, as the book says", () => {
    const words = JSON.stringify(srd().section("equipment/tools/tool-proficiency")?.section.blocks);
    expect(words).toContain("add your Proficiency Bonus to any ability check you make that uses the tool");
    expect(words).toContain("If you have proficiency in a skill that’s used with that check, you have Advantage on the check too");
    // With the tool alone: the bonus, once, and one die.
    expect(planCheck(sheet, [], ask())).toMatchObject({ modifier: 3, proficiency: 3, expert: false, byTool: true, mode: "normal" });
    // A tool they are not proficient with adds nothing.
    expect(planCheck(sheet, [], ask({ tool: "forgery-kit" }))).toMatchObject({ proficiency: 0, byTool: false, mode: "normal" });
    // No tool at all, and no skill: nothing.
    expect(planCheck(sheet, [], ask({ tool: "" }))).toMatchObject({ proficiency: 0, mode: "normal" });
    expect(planCheck(plainSheet(), [], ask())).toMatchObject({ proficiency: 0, mode: "normal" });
  });

  it("give Advantage too when they are proficient in the skill used with it, and never add the bonus twice", () => {
    expect(JSON.stringify(srd().section("playing-the-game/proficiency/the-bonus-doesnt-stack")?.section.blocks)).toContain("can’t be added to a die roll or another number more than once");
    const both = planCheck(sheet, [], ask({ skill: "sleight-of-hand" }));
    expect(both).toMatchObject({ modifier: 3, proficiency: 3, expert: false, byTool: false, mode: "advantage" });
    expect(both.because).toContain("Proficient with the tool and in the skill: Advantage.");
    // Proficient in the skill only: the bonus from the skill, no Advantage.
    expect(planCheck(sheet, [], ask({ skill: "sleight-of-hand", tool: "forgery-kit" }))).toMatchObject({ proficiency: 3, byTool: false, mode: "normal" });
    // With the tool only, in a skill they do not have: the bonus from the tool, no Advantage.
    expect(planCheck(sheet, [], ask({ skill: "acrobatics" }))).toMatchObject({ proficiency: 3, byTool: true, mode: "normal" });
    // Expertise in the skill still counts the bonus twice, and the tool adds Advantage, not a third bonus.
    expect(planCheck(sheet, [], ask({ skill: "stealth" }))).toMatchObject({ proficiency: 6, expert: true, mode: "advantage" });
    // That Advantage cancels against a Disadvantage like any other.
    expect(planCheck(sheet, [], ask({ skill: "sleight-of-hand", disadvantage: true }))).toMatchObject({ mode: "normal" });
    expect(planCheck(sheet, ["Poisoned"], ask({ skill: "sleight-of-hand" }))).toMatchObject({ mode: "normal" });
  });

  it("mean nothing to a saving throw", () => {
    expect(planCheck(sheet, [], ask({ kind: "save", ability: "cha" }))).toMatchObject({ modifier: 2, proficiency: 0, byTool: false, mode: "normal" });
    expect(readCheckTag('<check ability="Dexterity" save="yes" tool="Thieves\' Tools" difficulty="hard">the needle trap</check>')).toMatchObject({ kind: "save", tool: "" });
  });

  it("are named in a roll's words", () => {
    expect(checkName("dex", "", "thieves-tools")).toBe("Dexterity with Thieves' Tools");
    expect(checkName("dex", "sleight-of-hand", "thieves-tools")).toBe("Dexterity (Sleight of Hand) with Thieves' Tools");
    expect(checkName("cha", "performance", "lute")).toBe("Charisma (Performance) with Lute");
    expect(checkName("dex", "stealth")).toBe("Dexterity (Stealth)");
  });

  it("are kept on a sheet in the book's order, each once, and an older sheet without any still reads", () => {
    expect(checkSheet({ tools: ["lute", "thieves-tools", "lute", "crowbar"] }).tools).toEqual(["thieves-tools", "lute"]);
    expect(checkSheet({ scores: { dex: 16 }, proficiency: 3, skills: ["stealth"], saves: ["dex"] }).tools).toEqual([]);
  });

  it("are read from a narrator's request, in either apostrophe, and an unknown one is no tool", () => {
    expect(readCheckTag('<check ability="Dexterity" tool="Thieves\' Tools" difficulty="medium">the lock</check>')).toMatchObject({ ability: "dex", skill: "", tool: "thieves-tools", dc: 13 });
    expect(readCheckTag('<check ability="Dexterity" skill="Sleight of Hand" tool="Thieves’ Tools" difficulty="hard">the lock</check>')).toMatchObject({ skill: "sleight-of-hand", tool: "thieves-tools" });
    expect(readCheckTag('<check ability="Strength" tool="Crowbar" difficulty="medium">the door</check>')).toMatchObject({ ability: "str", tool: "", dc: 13 });
  });

  it("are told to a narrator who may ask, by name", () => {
    const t = makeTestApp();
    try {
      setSetting(t.world, { mode: "light", narratorAsks: true });
      const told = bookPart(t.world);
      expect(told).toContain('add tool="Thieves\' Tools"');
      for (const tool of TOOLS) expect(told).toContain(tool.name);
      setSetting(t.world, { mode: "light", narratorAsks: false });
      expect(bookPart(t.world)).not.toContain("Thieves' Tools");
    } finally {
      t.cleanup();
    }
  });

  it("reach the roll, the story's line and the narrator, and a request with a tool is answered with that tool", async () => {
    const t = makeTestApp();
    const d20 = bookDice.d20;
    // The request itself, answered by hand. Rolling it at once is in rulebook-forced.test.ts.
    t.play.rollsAtOnce = false;
    try {
      t.connect({});
      const storyId = await startStory(t);
      const sam = personId(t.world, "Sam Calloway");
      setSetting(t.world, { mode: "light", narratorAsks: true });
      setSheet(t.world, sam, { scores: { dex: 16 }, proficiency: 3, skills: ["sleight-of-hand"], tools: ["thieves-tools"] });

      // By hand, with the tool alone: +3 for Dexterity, +3 for the tool, one die.
      bookDice.d20 = () => 9;
      const alone = rollCheck(t.world, storyId, { personId: sam, kind: "check", ability: "dex", tool: "thieves-tools", dc: 13, label: "the cellar lock" }, { writing: false });
      expect(alone.check).toMatchObject({ tool: "thieves-tools", modifier: 3, proficiency: 3, mode: "normal", dice: [9], success: true });
      expect(checkLine(alone)).toBe("Check for Sam Calloway, Dexterity with Thieves' Tools, for: the cellar lock. Difficulty: medium (13). d20 rolled 9, plus 6, total 15. Succeeded.");
      expect(() => rollCheck(t.world, storyId, { personId: sam, kind: "check", ability: "dex", tool: "crowbar", dc: 15 }, { writing: false })).toThrow(/not a tool the rule book has/);
      t.play.undo(t.world, storyId);

      // Asked for by the narrator, with the tool and a skill they are proficient in: two dice, the higher.
      t.play.send(t.world, storyId, { text: "I work at the strongbox. This needs a roll: Dexterity (Sleight of Hand) with Thieves' Tools, hard.", note: "" });
      await t.play.settled(t.world, storyId);
      const asked = openAsk(t.world, storyId);
      expect(asked).toMatchObject({ ability: "dex", skill: "sleight-of-hand", tool: "thieves-tools", dc: 20 });
      const dice = [4, 14];
      bookDice.d20 = () => dice.shift() ?? 1;
      // Whatever the screen sends beside the request, the roll is the one asked for.
      const roll = rollCheck(t.world, storyId, { askId: asked!.id, tool: "", ability: "str" }, { writing: false });
      expect(roll.check).toMatchObject({ ability: "dex", skill: "sleight-of-hand", tool: "thieves-tools", mode: "advantage", dice: [4, 14], proficiency: 3, success: true });
      expect(checkLine(roll)).toContain("Dexterity (Sleight of Hand) with Thieves' Tools");
      expect(checkLine(roll)).toContain("d20 rolled 14 (the higher of 4 and 14), plus 6, total 20. Succeeded.");

      // A request that names no tool is never answered with one from the screen.
      t.play.continueStory(t.world, storyId, { note: "" });
      await t.play.settled(t.world, storyId);
      t.play.send(t.world, storyId, { text: "I ease the lid up. This needs a roll: Dexterity (Sleight of Hand), medium.", note: "" });
      await t.play.settled(t.world, storyId);
      const plain = openAsk(t.world, storyId);
      expect(plain?.tool ?? "").toBe("");
      bookDice.d20 = () => 10;
      const second = rollCheck(t.world, storyId, { askId: plain!.id, tool: "thieves-tools" }, { writing: false });
      expect(second.check).toMatchObject({ tool: "", mode: "normal", dice: [10] });
    } finally {
      bookDice.d20 = d20;
      t.cleanup();
    }
  });
});

describe("a sheet taken from a stat block", () => {
  const creatures = srd().ofKind("creature") as CreatureEntry[];
  const named = (name: string): CreatureEntry => {
    const found = creatures.find((c) => c.name === name);
    if (!found) throw new Error(`The rule book has no ${name}.`);
    return found;
  };

  it("reads a line of skills as the book prints it", () => {
    expect(readSkillsLine("Deception +5, Sleight of Hand +4, Stealth +6")).toEqual([
      { skill: "deception", bonus: 5 },
      { skill: "sleight-of-hand", bonus: 4 },
      { skill: "stealth", bonus: 6 },
    ]);
    expect(readSkillsLine("Stealth −1, Juggling +3")).toEqual([{ skill: "stealth", bonus: -1 }]);
    expect(readSkillsLine("")).toEqual([]);
  });

  it("finds the tools among a stat block's gear, which the book says it is proficient with", () => {
    expect(JSON.stringify(srd().section("equipment/tools/tool-proficiency")?.section.blocks)).toContain("A monster has proficiency with any tool in its stat block");
    expect(readGearLine("Hand Crossbow, Shortsword, Thieves’ Tools")).toEqual(["thieves-tools"]);
    expect(readGearLine("Daggers (10), Leather Armor")).toEqual([]);
    expect(readGearLine("")).toEqual([]);
    const withTools = creatures.filter((c) => sheetFromStatBlock(c).sheet.tools.length > 0);
    expect(withTools.length).toBeGreaterThan(0);
    for (const c of withTools) expect(c.fields.Gear).toContain("Thieves’ Tools");
    // Every stat block whose gear names a tool gets it, and no other.
    expect(withTools.map((c) => c.name).sort()).toEqual(creatures.filter((c) => /Thieves’ Tools/.test(c.fields.Gear ?? "")).map((c) => c.name).sort());
  });

  it("takes the Spy apart into scores, a Proficiency Bonus, proficiencies and Expertise", () => {
    const spy = named("Spy");
    expect(spy.fields.Skills).toBe("Deception +5, Insight +4, Investigation +5, Perception +6, Sleight of Hand +4, Stealth +6");
    const { sheet, notes } = sheetFromStatBlock(spy);
    expect(notes).toEqual([]);
    expect(sheet.scores).toEqual(Object.fromEntries(ABILITIES.map((a) => [a, spy.abilities[a].score])));
    expect(sheet.proficiency).toBe(2);
    expect(sheet.skills).toEqual(["deception", "insight", "investigation", "perception", "sleight-of-hand", "stealth"]);
    // Dexterity 15 gives +2: Stealth +6 is twice the bonus, Sleight of Hand +4 is once.
    expect(sheet.expertise).toContain("stealth");
    expect(sheet.expertise).not.toContain("sleight-of-hand");
  });

  it("gives someone the book calls a Commoner no proficiencies at all", () => {
    const { sheet, notes } = sheetFromStatBlock(named("Commoner"));
    expect(sheet).toMatchObject({ proficiency: 2, skills: [], expertise: [], saves: [] });
    expect(notes).toEqual([]);
  });

  it("makes a sheet the app accepts out of every stat block in the book, and one that rolls the numbers the book prints", () => {
    const off: string[] = [];
    const noBonus: string[] = [];
    for (const c of creatures) {
      const { sheet, notes } = sheetFromStatBlock(c);
      expect(checkSheet(sheet), c.name).toEqual(sheet);
      if (c.challenge.proficiencyBonus === undefined) {
        noBonus.push(c.name);
        expect(notes.join(" "), c.name).toContain("no Proficiency Bonus of its own");
        continue;
      }
      let differs = 0;
      const plan = (kind: "check" | "save", ability: Ability, skill: SkillId | ""): number => {
        const p = planCheck(sheet, [], { kind, ability, skill, advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false });
        return p.modifier + p.proficiency;
      };
      for (const a of ABILITIES) if (plan("save", a, "") !== c.abilities[a].save) differs += 1;
      for (const { skill, bonus } of readSkillsLine(c.fields.Skills ?? "")) {
        if (plan("check", skillOf(skill)!.ability, skill) !== bonus) differs += 1;
      }
      // Every number that differs is said, and nothing else is.
      expect(notes.length, c.name).toBe(differs);
      if (differs > 0) off.push(c.name);
    }
    expect(creatures.length).toBe(336);
    // Five summoned creatures take their bonus from whoever called them up.
    expect(noBonus.sort()).toEqual(["Animated Object", "Avatar of Death", "Draconic Spirit", "Giant Insect", "Otherworldly Steed"]);
    // Three stat blocks print a number their own scores and bonus do not give. The sheet keeps to the sums and says so.
    expect(off.sort()).toEqual(["Giant Frog", "Shambling Mound", "Young White Dragon"]);
  });

  it("says both numbers where the book's own do not add up", () => {
    const { sheet, notes } = sheetFromStatBlock(named("Giant Frog"));
    expect(sheet.skills).toContain("stealth");
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/prints its Stealth as \+4\. By the book's own sums it is \+3/);
  });
});
