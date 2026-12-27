// Class features in a story, the Full way. Using one is a dice line; what is
// left of each is read back from the story's own lines, so rests bring uses
// back and Undo takes a use back whole.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { UseRoll, UsesView } from "../../src/shared/rulebook-classes.ts";
import { BOOK_CONDITIONS } from "../../src/shared/rulebook-play.ts";
import { slotsLeft } from "../../src/shared/rulebook-spells.ts";
import type { ConditionInput } from "../../src/shared/rules.ts";
import type { DiceRoll, PlayState } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { takeRest } from "../../src/server/rulebook/rest.ts";
import { bookPartUses, useFeature, usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const falls = (...numbers: number[]): (() => number) => {
  let i = 0;
  return () => numbers[i++ % numbers.length]!;
};

describe("class features in a story", () => {
  let t: TestApp;
  let api: Hono;
  let d20: () => number;
  let die: (sides: number) => number;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    d20 = bookDice.d20;
    die = bookDice.die;
    bookDice.d20 = falls(10);
    bookDice.die = () => 4;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    bookDice.die = die;
    t.cleanup();
  });

  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const sam = (): number => personId(t.world, "Sam Calloway");
  const sarah = (): number => personId(t.world, "Sarah");
  const vitals = (hpMax: number, more: Record<string, unknown> = {}) => ({ hpMax, ac: 13, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, ...more });
  const character = (cls: string, level: number, choices: Record<string, unknown> | null = null) => ({ cls: `class:${cls}`, level, background: null, species: null, choices });
  /** Sam is of a class and a level, with 30 Hit Points. Sarah has 40 and no class. */
  const ready = async (cls: string, level: number, more: Record<string, unknown> = {}): Promise<number> => {
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), {
      scores: { str: 16, dex: 14, con: 14, int: 10, wis: 16, cha: 16 },
      proficiency: level >= 5 ? 3 : 2,
      vitals: vitals(30, { hitDice: { count: level, die: 10 } }),
      character: character(cls, level),
      ...more,
    });
    setSheet(t.world, sarah(), { vitals: vitals(40) });
    return startStory(t, ["Sarah", "Walter Brask"]);
  };
  const use = (storyId: number, action: string, more: Record<string, unknown> = {}): UseRoll => useFeature(t.world, storyId, { personId: sam(), action, ...more }, { writing: false }).use!;
  const hurt = (storyId: number, who: number, amount: number): DiceRoll => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount }, { writing: false });
  const hp = (storyId: number, who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const lines = (storyId: number) => t.play.getState(t.world, storyId).messages.filter((m) => m.kind === "dice");
  const last = (storyId: number): string => lines(storyId).at(-1)!.text;
  const view = (storyId: number): UsesView => usesView(t.world, storyId).find((u) => u.personId === sam())!;
  const left = (storyId: number, id: string): number => view(storyId).counted.find((c) => c.id === id)!.left;
  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    const res = await api.request(`http://localhost${path}`, {
      method,
      headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as T };
  }

  it("is used only in a world played the Full way, by someone in the scene whose sheet names a class", async () => {
    const plain = await startStory(t, ["Sarah"]);
    expect(() => use(plain, "second-wind")).toThrow(/Full way/);
    const storyId = await ready("fighter", 2);
    expect(() => useFeature(t.world, storyId, { personId: sam(), action: "second-wind" }, { writing: true })).toThrow(/still writing/);
    expect(() => useFeature(t.world, storyId, { personId: personId(t.world, "Dawn Reyes"), action: "second-wind" }, { writing: false })).toThrow(/Dawn Reyes is not in the scene/);
    expect(() => useFeature(t.world, storyId, { personId: sarah(), action: "second-wind" }, { writing: false })).toThrow(/does not say which class they are/);
    expect(() => use(storyId, "rage")).toThrow(/not something their class and level give them/);
    expect(() => use(storyId, "nonsense")).toThrow(/not something their class and level give them/);
    // Nobody without a class is listed, and Sam is, as the person played.
    expect(usesView(t.world, storyId).map((u) => [u.name, u.own, u.title])).toEqual([["Sam Calloway", true, "Level 2 Fighter"]]);
  });

  it("a Fighter's Second Wind heals, is counted, comes back with rests, and comes off with Undo", async () => {
    const storyId = await ready("fighter", 2);
    expect(view(storyId).counted.map((c) => [c.name, c.left, c.max])).toEqual([
      ["Second Wind", 2, 2],
      ["Action Surge", 1, 1],
    ]);
    hurt(storyId, sam(), 20);
    expect(hp(storyId, sam())).toBe(10);
    const first = use(storyId, "second-wind");
    // 1d10 (a 4) + the Fighter's level.
    expect(first).toMatchObject({ who: "Sam Calloway", name: "Second Wind", spent: [{ id: "second-wind", by: 1 }], dice: [4], sides: 10, plus: 2, total: 6 });
    expect(hp(storyId, sam())).toBe(16);
    // The story's line says what happened and never a number of Hit Points.
    expect(last(storyId)).toBe("Class feature. Sam Calloway draws on a Second Wind. Sam Calloway is healed. Sam Calloway is now hurt.");
    expect(left(storyId, "second-wind")).toBe(1);
    use(storyId, "second-wind");
    expect(left(storyId, "second-wind")).toBe(0);
    expect(hp(storyId, sam())).toBe(22);
    expect(() => use(storyId, "second-wind")).toThrow(/none is left|no use|None left|left/i);
    expect(lines(storyId).filter((l) => l.text.startsWith("Class feature.")).length).toBe(2);

    // "You regain one expended use when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest."
    const short = takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, { writing: false }).rest!;
    expect(short.results.find((r) => r.personId === sam())!.back).toEqual(["Second Wind: 1 use back"]);
    expect(last(storyId)).not.toMatch(/Second Wind/);
    expect(left(storyId, "second-wind")).toBe(1);
    use(storyId, "action-surge");
    expect(left(storyId, "action-surge")).toBe(0);
    expect(() => use(storyId, "action-surge")).toThrow();
    const long = takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: false }).rest!;
    expect(long.results.find((r) => r.personId === sam())!.back).toEqual(["Second Wind: all back", "Action Surge: all back"]);
    expect([left(storyId, "second-wind"), left(storyId, "action-surge")]).toEqual([2, 1]);

    // A use belongs to the reply it comes before. Undo takes the reply, the use and what it healed with it.
    await say(storyId, "I get up.");
    hurt(storyId, sam(), 5);
    const before = hp(storyId, sam());
    use(storyId, "second-wind");
    await say(storyId, "I breathe.");
    expect(left(storyId, "second-wind")).toBe(1);
    t.play.undo(t.world, storyId);
    expect(left(storyId, "second-wind")).toBe(2);
    expect(hp(storyId, sam())).toBe(before + 5);
  });

  it("someone who is down, dead or cannot act uses nothing", async () => {
    const storyId = await ready("fighter", 2);
    const card = BOOK_CONDITIONS.find((c) => c.name === "Stunned")!;
    const input: ConditionInput = { ...card, cause: "", target: "", how: "", strength: 1, seen: "open" };
    giveCondition(t.world, input, { personId: sam(), origin: "player", since: "" });
    expect(() => use(storyId, "second-wind")).toThrow(/Stunned: Sam Calloway can take no action, Bonus Action or Reaction/);
    hurt(storyId, sam(), 30);
    expect(() => use(storyId, "second-wind")).toThrow(/Sam Calloway is down/);
    expect(lines(storyId).some((l) => l.text.startsWith("Class feature."))).toBe(false);
  });

  it("a Barbarian's Rage is switched on, is counted, and ends with the fight", async () => {
    const storyId = await ready("barbarian", 1);
    expect(view(storyId).counted.map((c) => [c.name, c.left, c.max])).toEqual([["Rage", 2, 2]]);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with" }, { personId: sarah(), side: "against" }] }, { writing: false });
    const rage = use(storyId, "rage");
    expect(rage).toMatchObject({ on: "rage", spent: [{ id: "rage", by: 1 }] });
    expect(last(storyId)).toMatch(/^Class feature\. Sam Calloway enters a Rage\./);
    expect(view(storyId).on).toEqual([{ id: "rage", name: "Rage" }]);
    expect(() => use(storyId, "rage")).toThrow(/raging already/);
    fightDo(t.world, storyId, { do: "end" }, { writing: false });
    expect(view(storyId).on).toEqual([]);
    expect(left(storyId, "rage")).toBe(1);
    // Ended by hand, too.
    use(storyId, "rage");
    use(storyId, "rage-end");
    expect(view(storyId).on).toEqual([]);
    expect(left(storyId, "rage")).toBe(0);
    // "You regain one expended use when you finish a Short Rest."
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, { writing: false });
    expect(left(storyId, "rage")).toBe(1);
  });

  it("a Monk's Stunning Strike has the one who was hit roll the save, in the same line", async () => {
    const storyId = await ready("monk", 5);
    expect(left(storyId, "focus")).toBe(5);
    // DC 8 + Wisdom +3 + Proficiency Bonus 3 = 14. Sarah rolls a 10 with no bonus: failed.
    const strike = use(storyId, "stunning-strike", { target: sarah() });
    expect(strike.saves).toHaveLength(1);
    expect(strike.saves![0]).toMatchObject({ target: "Sarah", ability: "con", dc: 14, dice: [10], success: false });
    expect(last(storyId)).toBe("Class feature. Sam Calloway follows the hit on Sarah with a Stunning Strike. Saving throw for Sarah, Constitution: d20 rolled 10, total 10 against 14. Failed. Sarah is Stunned until the start of Sam Calloway's next turn.");
    expect(left(storyId, "focus")).toBe(4);
    bookDice.d20 = falls(19);
    const second = use(storyId, "stunning-strike", { target: sarah() });
    expect(second.saves![0]!.success).toBe(true);
    expect(last(storyId)).toMatch(/Sarah keeps its feet/);
    expect(() => use(storyId, "stunning-strike", { target: sam() })).toThrow(/someone else in the scene/);
    // "you regain all expended points when you finish a Short or Long Rest."
    takeRest(t.world, storyId, { kind: "short", people: [{ personId: sam() }] }, { writing: false });
    expect(left(storyId, "focus")).toBe(5);
  });

  it("a Cleric's Divine Spark hurts on a failed save and halves on a success, and a Paladin's Lay On Hands is a pool", async () => {
    const storyId = await ready("cleric", 2);
    expect(left(storyId, "channel-divinity")).toBe(2);
    // 1d8 (a 4) + Wisdom +3 = 7 on a failed Constitution save against DC 13.
    const spark = use(storyId, "divine-spark-harm", { target: sarah(), choice: "radiant" });
    expect(spark.saves![0]).toMatchObject({ ability: "con", dc: 13, success: false });
    expect(hp(storyId, sarah())).toBe(33);
    expect(spark.results).toHaveLength(1);
    bookDice.d20 = falls(20);
    use(storyId, "divine-spark-harm", { target: sarah(), choice: "necrotic" });
    // Half of 7, rounded down.
    expect(hp(storyId, sarah())).toBe(30);
    expect(left(storyId, "channel-divinity")).toBe(0);
    const healed = () => use(storyId, "divine-spark-heal", { target: sarah() });
    expect(healed).toThrow();

    setSheet(t.world, sam(), { scores: { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 16 }, proficiency: 2, vitals: vitals(30), character: character("paladin", 2) });
    // The pool is five times the Paladin's level.
    expect(view(storyId).counted.find((c) => c.id === "lay-on-hands")).toMatchObject({ left: 10, max: 10 });
    use(storyId, "lay-on-hands", { target: sarah(), amount: 7 });
    expect(hp(storyId, sarah())).toBe(37);
    expect(left(storyId, "lay-on-hands")).toBe(3);
    expect(() => use(storyId, "lay-on-hands", { target: sarah(), amount: 4 })).toThrow();
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    expect(left(storyId, "lay-on-hands")).toBe(10);
  });

  it("a Sorcerer turns a spell slot into Sorcery Points and points into a slot, and the Cast panel sees both", async () => {
    const storyId = await ready("sorcerer", 3, { casting: { ability: "cha", level: 3, slots: [4, 2], spells: [{ name: "Fire Bolt" }, { name: "Burning Hands" }] } });
    const slots = (): number[] => slotsLeft({ slots: [4, 2], pact: null }, castingNow(t.world, storyId, sam())).map((s) => s.left);
    expect(slots()).toEqual([4, 2]);
    expect(left(storyId, "sorcery-points")).toBe(3);
    use(storyId, "points-to-slot", { choice: "1" });
    // A level 1 slot costs 2 Sorcery Points.
    expect(left(storyId, "sorcery-points")).toBe(1);
    expect(slots()).toEqual([5, 2]);
    use(storyId, "slot-to-points", { choice: "slot-2" });
    // A level 2 slot gives 2 points, up to the most a Sorcerer of that level holds.
    expect(left(storyId, "sorcery-points")).toBe(3);
    expect(slots()).toEqual([5, 1]);
    // "Any spell slot you create with this feature vanishes when you finish a Long Rest."
    takeRest(t.world, storyId, { kind: "long", people: [{ personId: sam() }] }, { writing: false });
    expect(slots()).toEqual([4, 2]);
    expect(left(storyId, "sorcery-points")).toBe(3);
  });

  it("tells the narrator what a class feature's line is, and never a number of uses", async () => {
    const storyId = await ready("fighter", 2);
    hurt(storyId, sam(), 12);
    use(storyId, "second-wind");
    await say(storyId, "I get up.");
    const reply = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const sent = t.play.promptView(t.world, storyId, reply.id, reply.variant!.id);
    const parts = sent.messages.flatMap((m) => m.parts);
    expect(parts.filter((p) => p.label === "Dice").map((p) => p.text).at(-1)).toMatch(/^<dice>Class feature\. Sam Calloway draws on a Second Wind\./);
    const everything = [...sent.system, ...parts].map((p) => p.text).join("\n");
    expect(everything).toContain('Class features\nA dice line that begins "Class feature" says that someone used something');
    expect(everything).not.toMatch(/\d+ of \d+ (use|point)|uses? left|1d10/);
    setSetting(t.world, { mode: "light" });
    expect(bookPartUses(t.world)).not.toContain("Class features\n");
  });

  it("answers at its address, and the play screen is told what each person can use", async () => {
    const storyId = await ready("fighter", 2);
    const worldId = t.world.id;
    const got = await call<PlayState>("GET", `/api/worlds/${worldId}/stories/${storyId}`);
    const mine = got.json.rulebook!.uses!.find((u) => u.personId === sam())!;
    expect(mine.actions.map((a) => a.id)).toEqual(["second-wind", "tactical-mind", "action-surge"]);
    // Tactical Mind waits for an ability check of theirs to fail; everything else is ready.
    expect(mine.actions.every((a) => a.says.length > 0 && (a.id === "tactical-mind" ? a.why.includes("has just failed") : a.why === ""))).toBe(true);
    const used = await call<PlayState>("POST", `/api/worlds/${worldId}/stories/${storyId}/book/use`, { personId: sam(), action: "action-surge" });
    expect(used.status).toBe(200);
    expect(used.json.messages.at(-1)!.text).toMatch(/^Class feature\. Sam Calloway pushes past their limits/);
    const after = used.json.rulebook!.uses!.find((u) => u.personId === sam())!;
    expect(after.counted.find((c) => c.id === "action-surge")!.left).toBe(0);
    expect(after.actions.find((a) => a.id === "action-surge")!.why).not.toBe("");
    const again = await call<{ error: string }>("POST", `/api/worlds/${worldId}/stories/${storyId}/book/use`, { personId: sam(), action: "action-surge" });
    expect(again.status).toBe(409);
    // In a world played Light the screen is told nothing of it.
    setSetting(t.world, { mode: "light" });
    const light = await call<PlayState>("GET", `/api/worlds/${worldId}/stories/${storyId}`);
    expect(light.json.rulebook!.uses).toBeUndefined();
  });
});
