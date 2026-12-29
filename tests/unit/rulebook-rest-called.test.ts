// A rest told in the story is really taken: what it brings, the hours it puts on the clock, one that is broken, how long
// before the next, and what a Short Rest brings back by itself (docs/rulebook.md R176 to R178).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { firstCall, readCalls, restTagsOf, withoutSpellTags } from "../../src/shared/rulebook-spell-call.ts";
import { BETWEEN_LONG } from "../../src/shared/rulebook-rest.ts";
import type { DiceRoll } from "../../src/shared/types.ts";
import { castSpell } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { castingNow } from "../../src/server/rulebook/hold.ts";
import { srd } from "../../src/server/rulebook/library.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { restView, takeRest } from "../../src/server/rulebook/rest.ts";
import { usesView } from "../../src/server/rulebook/uses.ts";
import { hoursLater, makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const words = (id: string): string =>
  JSON.stringify(srd().section(id)?.section.blocks ?? "").replace(/\u2019/g, "'");

const TAG = '<rest kind="long" who="Bob, Sarah" hour="21:30" />';

describe("a call for a rest", () => {
  it("is read from the line, whatever words an AI chooses", () => {
    expect(readCalls(TAG)).toEqual([{ rest: true, kind: "long", who: ["Bob", "Sarah"], hour: "21:30" }]);
    expect(readCalls('<rest kind="Short Rest"></rest>')[0]).toMatchObject({ kind: "short", who: [] });
    expect(readCalls('<rest kind="long" broken="fight" hours="3" />')[0]).toMatchObject({ broken: "fight", hours: 3 });
    expect(readCalls('<rest kind="nap" />')).toEqual([]);
  });

  it("is the same from a tool, is taken out of the words, and ends the reply", () => {
    expect(restTagsOf({ kind: "long", who: ["Bob", "Sarah"], hour: "21:30" })).toBe(TAG);
    for (const odd of [{}, { kind: 4 }, { kind: "long", who: {}, hours: [] }]) expect(() => readCalls(restTagsOf(odd as never))).not.toThrow();
    for (const end of [TAG, "<re", '<rest kind="lo']) expect(withoutSpellTags(`They lie down. ${end}`)).toBe("They lie down.");
    expect(firstCall(`They lie down. ${TAG} Morning comes.`)).toMatchObject({ past: true });
  });
});

describe("a rest told in the story", () => {
  let t: TestApp;
  let storyId: number;
  const { d20, die } = bookDice;
  const id = (name: string): number => personId(t.world, name);
  const sam = (): number => id("Sam Calloway");
  const sarah = (): number => id("Sarah");
  const scores = { str: 10, dex: 10, con: 10, int: 16, wis: 16, cha: 16 };
  const vitals = (hpMax: number) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true, hitDice: { count: 5, die: 8 } });
  const sheet = (who: number, more = {}): unknown => setSheet(t.world, who, { scores, proficiency: 3, vitals: vitals(40), ...more } as never);
  const classed = (cls: string, level: number, more = {}): object => ({ character: { cls: `class:${cls}`, level, species: null, background: null, choices: { method: "own", scores, subclass: false }, ...more } });
  const casts = (slots: number[], more = {}): object => ({ casting: { ability: "wis", level: 5, slots, spells: [{ name: "Hold Person" }, { name: "Bless" }, { name: "Fly" }], ...more } });
  const shown = () => t.play.getState(t.world, storyId).messages.filter((m) => m.kind !== "scene");
  const kinds = (): string[] => shown().map((m) => (m.kind === "dice" ? "dice" : m.role));
  const last = (): string => shown().filter((m) => m.kind === "dice").at(-1)!.text;
  const told = (): string => t.world.listMessages(storyId).filter((m) => m.kind === "dice").at(-1)!.text;
  const hp = (who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const hurt = (who: number, amount: number): unknown => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount }, { writing: false });
  const now = (): string => t.world.currentScene(storyId)!.storyTime;
  const spent = (who: number): readonly number[] => castingNow(t.world, storyId, who)!.spent;
  const take = (r: object): DiceRoll => takeRest(t.world, storyId, { people: [{ personId: sam() }], ...r }, { writing: false });
  const say = async (text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };

  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    sheet(sam(), casts([4, 3, 2]));
    sheet(sarah());
    storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    await say("We look about.");
    bookDice.d20 = () => 10;
    bookDice.die = () => 4;
  });
  afterEach(() => {
    Object.assign(bookDice, { d20, die });
    t.cleanup();
  });

  it("is a night for everyone here, and the narrator goes on in the morning", async () => {
    hurt(sam(), 25);
    hurt(sarah(), 15);
    castSpell(t.world, storyId, { personId: sam(), spell: "Hold Person", targets: [sarah()], slot: 2 }, { writing: false });
    await say("We sleep. This is a rest: kind=long.");
    expect(kinds().slice(-4)).toEqual(["player", "narrator", "dice", "narrator"]);
    expect(last()).toContain("Long Rest. ");
    expect([hp(sam()), hp(sarah())]).toEqual([40, 40]);
    expect(spent(sam()).every((n) => n === 0)).toBe(true);
    // Eight hours are over at twenty to four, in the dark: they sleep on to the morning.
    expect(now()).toBe("2026-03-04T06:00");
    expect(shown().map((m) => m.text).join("\n")).not.toContain("<rest");
  });

  it("begins at the hour the story has come to, by tool as by line", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-tools" });
    await say("We sleep. This is a rest: kind=long who=Sam Calloway, Sarah hour=22:00.");
    expect(now()).toBe("2026-03-04T06:00");
    expect(last()).not.toContain("Walter");
    hoursLater(t, storyId, 14);
    await say("We sleep in. This is a rest: kind=long until=07:30.");
    expect(now()).toBe("2026-03-05T07:30");
  });

  it("spends just the Hit Point Dice that heal each of them", async () => {
    hurt(sam(), 6);
    hurt(sarah(), 39);
    await say("We stop. This is a rest: kind=short.");
    expect([hp(sam()), hp(sarah())]).toEqual([40, 21]);
    expect(restView(t.world, storyId).slice(0, 2).map((p) => p.hitDice!.left)).toEqual([3, 0]);
    expect(now()).toBe("2026-03-03T20:40");
  });

  it("is taken back whole, and leaves a fight alone", async () => {
    hurt(sam(), 25);
    take({ kind: "long" });
    expect([hp(sam()), now()]).toEqual([40, "2026-03-04T03:40"]);
    t.play.undo(t.world, storyId);
    expect([hp(sam()), now()]).toEqual([15, "2026-03-03T19:40"]);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah(), side: "against", surprised: false }] }, { writing: false });
    await say("I sleep. This is a rest: kind=long.");
    expect([hp(sam()), now()]).toEqual([15, "2026-03-03T19:40"]);
  });

  it("asks 16 hours between two Long Rests, says so, and lets the others rest", async () => {
    expect(words("rules-glossary/rules-definitions/long-rest")).toContain(`you must wait at least ${BETWEEN_LONG} hours before starting another one`);
    take({ kind: "long" });
    expect(() => take({ kind: "long" })).toThrow("Sam Calloway finished a Long Rest less than 16 hours ago");
    expect(restView(t.world, storyId)[0]!.notLong).toContain("less than 16 hours ago");
    hurt(sarah(), 10);
    await say("We sleep. This is a rest: kind=long who=Sam Calloway, Sarah.");
    expect(hp(sarah())).toBe(40);
    expect(last()).not.toContain("Sam Calloway");
    await say("I sleep. This is a rest: kind=long who=Sam Calloway.");
    expect(told()).toContain("Not rested. Sam Calloway finished");
    expect(last()).toContain("No rest. ");
    expect(kinds().at(-1)).toBe("narrator");
    hoursLater(t, storyId, 16);
    expect(() => take({ kind: "long" })).not.toThrow();
  });

  it("counts a night once, however the reader of the story's facts tells it", async () => {
    await say("We sleep. This is a rest: kind=long.");
    const row = t.world.currentScene(storyId)!;
    const lines = t.world.listMessages(storyId);
    const rest = lines.findLast((m) => m.kind === "dice")!;
    const reply = lines.findLast((m) => m.role === "narrator")!;
    const runId = t.world.db.run("INSERT INTO note_runs (story_id, kind, turn_id, message_id, variant_id, status, created_at) VALUES (?, 'reply', ?, ?, ?, 'done', '')", storyId, reply.turn_id, reply.id, reply.active_variant_id).lastId;
    const read = (minutes: number): void =>
      t.world.track.record(storyId, { sceneId: row.id, runId, turnId: reply.turn_id!, messageId: reply.id, since: rest.id }, { facts: [{ fact: "time", value: "", move: { minutes }, quote: "", messageId: reply.id }], lines: [], here: [], rejected: [] });
    // Told as less than the rest took, the rest's own hours stand; told as more, the story's.
    read(400);
    expect(now()).toBe("2026-03-04T06:00");
    read(680);
    expect(now()).toBe("2026-03-04T07:00");
  });

  it("does not hold a rest against someone where the clock is kept in words", () => {
    t.world.updateScene(t.world.currentScene(storyId)!.id, { place: "Here", storyTime: "late at night", weather: "" });
    take({ kind: "long" });
    expect(() => take({ kind: "long" })).not.toThrow();
  });

  it("gives nothing when a Short Rest is broken, or a Long Rest in its first hour", async () => {
    hurt(sam(), 25);
    for (const how of ["kind=short broken=fight", "kind=long broken=harm hours=0.5"]) {
      await say(`We stop. This is a rest: ${how.replace("0.5", "0")}.`);
      expect(last()).toMatch(/^Broken rest\. /);
      expect(hp(sam())).toBe(15);
    }
    expect(() => take({ kind: "short", broken: "effort" })).toThrow("does not break a Short Rest");
  });

  it("gives a Long Rest broken after an hour the good of a Short Rest, and is gone on with an hour longer", () => {
    hurt(sam(), 30);
    castSpell(t.world, storyId, { personId: sam(), spell: "Bless", targets: [sam()] }, { writing: false });
    const made = take({ kind: "long", broken: "fight", hours: 3, people: [{ personId: sam(), dice: 2 }] });
    expect(made.rest).toMatchObject({ kind: "short", lasted: 180, broken: { kind: "long", by: "fight", hours: 3, breaks: 1 } });
    expect(hp(sam())).toBe(18);
    expect(spent(sam())[0]).toBe(1);
    // It was no Long Rest, so nobody waits for the next. Five of the eight hours are left, and one more.
    const again = take({ kind: "long" });
    expect(again.rest).toMatchObject({ kind: "long", resumed: true, hours: 6 });
    expect([hp(sam()), spent(sam())[0]]).toEqual([40, 0]);
  });

  it("is four hours for an elf, who sleeps through none of it and keeps the spell they hold", () => {
    expect(words("character-origins/character-species/species-descriptions/elf")).toContain("You can finish a Long Rest in 4 hours");
    sheet(sam(), { ...casts([4, 3, 2]), ...classed("druid", 5, { species: "species:elf" }) });
    hurt(sam(), 30);
    castSpell(t.world, storyId, { personId: sam(), spell: "Hold Person", targets: [sarah()] }, { writing: false });
    const made = take({ kind: "long" });
    expect(made.rest!.hours).toBe(4);
    expect(now()).toBe("2026-03-03T23:40");
    // A minute's spell has long run out all the same.
    expect(made.stops).toEqual([sam()]);
    expect(castingNow(t.world, storyId, sam())!.holding).toBe("");
    t.play.undo(t.world, storyId);
    expect(take({ kind: "long", people: [{ personId: sam() }, { personId: sarah() }] }).rest!.hours).toBe(8);
  });

  it("brings spell slots back by itself in a Short Rest, the highest first, once before a Long Rest", () => {
    sheet(sam(), { ...casts([4, 3, 2], { ability: "int" }), ...classed("wizard", 5) });
    for (const slot of [3, 1]) castSpell(t.world, storyId, { personId: sam(), spell: "Hold Person", targets: [sarah()], slot: Math.max(slot, 2) }, { writing: false });
    expect(spent(sam()).slice(0, 3)).toEqual([0, 1, 1]);
    // Level 5: three levels of slots.
    expect(take({ kind: "short" }).rest!.results[0]!.recovered).toMatchObject({ id: "arcane-recovery", says: "Back: 1 of level 3." });
    expect(spent(sam()).slice(0, 3)).toEqual([0, 1, 0]);
    expect(usesView(t.world, storyId).find((u) => u.personId === sam())!.counted.find((c) => c.id === "arcane-recovery")!.left).toBe(0);
    expect(take({ kind: "short" }).rest!.results[0]!.recovered).toBeUndefined();
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(spent(sam()).slice(0, 3)).toEqual([0, 1, 1]);
  });
});
