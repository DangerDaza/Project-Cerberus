// A spell or a healing told in the story is really cast, by the player's
// character or by anybody else in the scene, and the narrator goes on from it
// (docs/rulebook.md R173).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { plainLine } from "../../src/server/rulebook/spoken.ts";
import { firstCall, readCalls, spellTagsOf, withoutSpellTags } from "../../src/shared/rulebook-spell-call.ts";
import type { StoryMessage } from "../../src/shared/types.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { castingView } from "../../src/server/rulebook/cast.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { changeHitPoints, standingIn } from "../../src/server/rulebook/full.ts";
import { changeGoods } from "../../src/server/rulebook/goods.ts";
import { bookDice, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { usesView } from "../../src/server/rulebook/uses.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const TAG = '<spell who="Sarah" name="Cure Wounds" at="Bob" />';

describe("a call for a spell in the narrator's words", () => {
  it("is read however an AI writes it", () => {
    expect(readCalls(TAG)).toEqual([{ who: "Sarah", name: "Cure Wounds", at: ["Bob"], choice: "" }]);
    expect(readCalls('<spell name="Bless" at="Bob, Sam and Sarah"></spell>')).toEqual([{ who: "", name: "Bless", at: ["Bob", "Sam", "Sarah"], choice: "" }]);
    expect(readCalls(`<spell name='Command' at="Bob" choice="Halt">a word</spell>`)[0]).toMatchObject({ name: "Command", choice: "Halt" });
    expect(readCalls('<spell at="Bob" />')).toEqual([]);
  });

  it("is taken out of the words, finished or half written", () => {
    expect(withoutSpellTags(`She kneels.\n\n${TAG}`)).toBe("She kneels.");
    for (const half of ["<", "<sp", "<spell", '<spell who="Sa']) expect(withoutSpellTags(`She kneels. ${half}`)).toBe("She kneels.");
    expect(withoutSpellTags("2 < 3, and <spellbound>")).toBe("2 < 3, and <spellbound>");
  });

  it("ends the reply after the last of several that follow on each other", () => {
    const two = `She kneels. ${TAG}\n<spell who="Bob" name="Healing Word" at="Sarah" />`;
    expect(firstCall(two)).toMatchObject({ end: two.length, past: false });
    expect(firstCall(`${two} And both are well.`)).toMatchObject({ end: two.length, past: true });
    expect(firstCall(`${TAG} She waits. ${TAG}`)).toMatchObject({ end: TAG.length, past: true });
    // Whichever comes first is the one the reply ends on.
    const check = '<check ability="Wisdom" difficulty="hard">x</check>';
    expect(firstCall(`${check} ${TAG}`)?.roll).toBeDefined();
    expect(firstCall(`${TAG} ${check}`)?.calls).toHaveLength(1);
  });

  it("is the same when it comes as a tool call, and nothing an AI sends throws", () => {
    expect(spellTagsOf({ spells: [{ who: "Sarah", name: "Cure Wounds", at: ["Bob"] }] })).toBe(TAG);
    expect(spellTagsOf({ who: "Sarah", name: "Cure Wounds", at: "Bob" })).toBe(TAG);
    for (const odd of [{}, { spells: null }, { spells: [4, null, { name: 3, at: {} }] }]) expect(() => readCalls(spellTagsOf(odd as never))).not.toThrow();
  });
});

describe("a spell told in the story", () => {
  let t: TestApp;
  let storyId: number;
  const { d20, die } = bookDice as unknown as { d20: () => number; die: (n: number) => number };
  const id = (name: string): number => personId(t.world, name);
  const sam = (): number => id("Sam Calloway");
  const sarah = (): number => id("Sarah");
  const walter = (): number => id("Walter Brask");
  const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 16 };
  const vitals = (hpMax: number) => ({ hpMax, ac: 12, speed: 30, initiative: 0, resist: [], immune: [], vulnerable: [], deathSaves: true });
  const state = () => t.play.getState(t.world, storyId);
  const shown = (): StoryMessage[] => state().messages.filter((m) => m.kind !== "scene");
  const kinds = (): string[] => shown().map((m) => (m.kind === "dice" ? "dice" : m.role));
  const dice = (): string[] => shown().filter((m) => m.kind === "dice").map((m) => m.text);
  const hp = (who: number): number => standingIn(t.world, storyId, who).standing.hp;
  const slots = (who: number): number => castingView(t.world, storyId).find((c) => c.personId === who)!.slots[0]!.left;
  const hurt = (who: number, amount: number) => changeHitPoints(t.world, storyId, { action: "damage", personId: who, amount }, { writing: false });
  const say = async (text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const casting = (names: string[]) => ({ ability: "wis", level: 3, slots: [3], spells: names.map((name) => ({ name })) });

  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), { scores, proficiency: 2, vitals: vitals(24), casting: casting(["Bless", "Healing Word"]) } as never);
    setSheet(t.world, sarah(), { scores, proficiency: 2, vitals: vitals(30), casting: casting(["Cure Wounds", "Spare the Dying", "Healing Word"]), character: { cls: "class:paladin", level: 3, species: null, background: null, choices: { method: "own", scores, subclass: false } } } as never);
    storyId = await startStory(t, ["Sarah", "Walter Brask"]);
    await say("We rest by the wall.");
  });
  afterEach(() => {
    Object.assign(bookDice, { d20, die });
    t.cleanup();
  });

  it("is cast by a companion with nobody pressing anything, and the narrator goes on", async () => {
    hurt(sam(), 20);
    await say("Hold still. This is cast: Cure Wounds at Sam Calloway by Sarah.");
    expect(kinds().slice(-4)).toEqual(["player", "narrator", "dice", "narrator"]);
    expect(hp(sam())).toBeGreaterThan(4);
    expect(slots(sarah())).toBe(2);
    expect(shown().map((m) => m.text).join("\n")).not.toContain("<spell");
    const last = standinHeard.filter((h) => h.last.includes("Who can cast what now")).map((h) => h.last);
    expect(last.at(-2)).toContain("Nobody is healed and no spell works until it is called for");
    expect(last.at(-2)).toContain("- Sarah: Spare the Dying, Cure Wounds, Healing Word, Lay On Hands.");
    expect(last.at(-1)).toContain("The newest <dice> lines settle what was cast");
  });

  it("comes out the same from a tool call, several people at once and the player's own among them", async () => {
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-tools" });
    hurt(sam(), 20);
    hurt(sarah(), 20);
    await say("Now. This is cast: Cure Wounds at Sam Calloway by Sarah; Healing Word at Sarah.");
    expect(kinds().slice(-5)).toEqual(["player", "narrator", "dice", "dice", "narrator"]);
    expect(hp(sam())).toBeGreaterThan(4);
    expect(hp(sarah())).toBeGreaterThan(10);
    expect([slots(sam()), slots(sarah())]).toEqual([2, 2]);
  });

  it("says why when it cannot be cast, and the story goes on", async () => {
    await say("Now. This is cast: Fireball at Walter Brask by Sarah.");
    expect(kinds().slice(-3)).toEqual(["narrator", "dice", "narrator"]);
    expect(dice().at(-1)).toContain("Not cast: Fireball.");
    expect(slots(sarah())).toBe(3);
    await say("Now. This is cast: Lay On Hands at Sarah.");
    expect(dice().at(-1)).toMatch(/^Not done: Lay On Hands\. .*no Lay On Hands/);
  });

  it("works on somebody no count is kept of, and costs its slot", async () => {
    await say("Save him. This is cast: Spare the Dying at the boy by Sarah.");
    expect(dice().at(-1)).toBe("The boy is no longer dying.");
    expect(dice().join("\n")).not.toMatch(/Not (?:cast|done)/);
    await say("More. This is cast: Cure Wounds at the boy by Sarah.");
    expect(dice().join("\n")).not.toMatch(/Not (?:cast|done)/);
    expect(slots(sarah())).toBe(2);
    await say("Your hands. This is cast: Lay On Hands at the boy by Sarah.");
    expect(dice().at(-1)).toContain("lays their hands on the boy");
    expect(usesView(t.world, storyId).find((u) => u.personId === sarah())!.counted.find((c) => c.id === "lay-on-hands")!.left).toBe(10);
    expect(kinds().at(-1)).toBe("narrator");
  });

  it("keeps what the narrator is told to do out of what the player reads", async () => {
    const kept = () => t.world.listMessages(storyId).filter((m) => m.kind === "dice").at(-1)!;
    await say("Save him. This is cast: Spare the Dying at Wat by Sarah.");
    expect(dice().at(-1)).toBe("Wat is no longer dying.");
    expect(kept().text).toContain("write it so");
    expect(standinHeard.some((h) => h.last.includes("Who can cast what now") && h.last.includes("write it so"))).toBe(true);
    await say("More. This is cast: Cure Wounds at the boy by Sarah.");
    expect(dice().at(-1)).toBe("The boy is healed.");
    await say("Now. This is cast: Fireball at Walter Brask by Sarah.");
    expect(dice().at(-1)).toMatch(/^Not cast: Fireball\. /);
    expect(dice().at(-1)).not.toContain("nothing comes of it");
    expect(kept().text).toContain("nothing comes of it");
  });

  it("shows a line kept before the two were told apart as it would be shown now", () => {
    const old = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, words: true as const };
    const tail = "of whom no count is kept. It works on them as its own words say: write it so.";
    expect(plainLine(`Spare the Dying is for Wat, ${tail}`, old)).toBe("Wat is no longer dying.");
    expect(plainLine(`Cure Wounds is for Wat and the smith too, ${tail}`, old)).toBe("Wat and the smith are healed.");
    expect(plainLine(`Bless is for Wat, ${tail}`, old)).toBe("Bless is cast at Wat.");
    expect(plainLine("Not cast: First Aid. Sam is not dying. Nobody is healed and nothing comes of it.", old)).toBe("Not done: First Aid. Sam is not dying.");
    expect(plainLine("Spell. Ada casts Bless at Wat. No sheet is kept of Ada: it does what its own words say.", old)).toBe("Ada casts Bless at Wat.");
    expect(plainLine("Wat falls 30 feet. No count is kept of them: write what a deadly harm does to an ordinary person.", old)).toBe("Wat falls 30 feet.");
    expect(plainLine("The beam does not reach Sam: Maze.", old)).toBe("The beam does not reach Sam: Maze.");
  });

  it("gives what is missing from the pool of Lay On Hands and no more", async () => {
    hurt(sam(), 6);
    await say("Your hands. This is cast: Lay On Hands at Sam Calloway by Sarah.");
    expect(hp(sam())).toBe(24);
    expect(usesView(t.world, storyId).find((u) => u.personId === sarah())!.counted.find((c) => c.id === "lay-on-hands")!.left).toBe(9);
  });

  it("drinks a potion that is carried, and none that is not", async () => {
    hurt(sam(), 20);
    await say("I drink. This is cast: Potion of Healing.");
    expect(dice().at(-1)).toContain("Not done: Potion of Healing.");
    expect(hp(sam())).toBe(4);
    changeGoods(t.world, storyId, { personId: sam(), gains: "Potion of Healing" }, { writing: false });
    await say("I drink. This is cast: Potion of Healing.");
    expect(hp(sam())).toBeGreaterThanOrEqual(8);
  });

  it("gives first aid with a roll, to someone dying", async () => {
    hurt(sarah(), 30);
    bookDice.d20 = () => 15;
    await say("Stay with me. This is cast: First Aid at Sarah.");
    expect(standingIn(t.world, storyId, sarah()).standing.state).toBe("stable");
    expect(kinds().at(-1)).toBe("narrator");
  });

  it("rolls the healing of somebody with no sheet", async () => {
    hurt(sam(), 20);
    await say("Help me. This is cast: Cure Wounds at Sam Calloway by Walter Brask.");
    expect(hp(sam())).toBeGreaterThan(4);
    expect(walter()).toBeGreaterThan(0);
  });

  it("waits again once it is taken back, and is made first when the player goes on", async () => {
    hurt(sam(), 20);
    const { inARow } = t.play as unknown as { inARow: Map<string, number> };
    t.play.send(t.world, storyId, { text: "Hold still. This is cast: Cure Wounds at Sam Calloway by Sarah.", note: "" });
    inARow.set(`${t.world.id}:${storyId}`, 3);
    await t.play.settled(t.world, storyId);
    expect(kinds().at(-1)).toBe("dice");
    expect(() => t.play.regenerate(t.world, storyId)).toThrow(/Undo/);
    t.play.undo(t.world, storyId);
    expect([hp(sam()), slots(sarah())]).toEqual([4, 3]);
    await say("I breathe.");
    expect(kinds().slice(-4)).toEqual(["narrator", "dice", "player", "narrator"]);
    expect(hp(sam())).toBeGreaterThan(4);
  });

  it("is cast with the narrator's asking for rolls switched off", async () => {
    setSetting(t.world, { narratorAsks: false });
    hurt(sam(), 20);
    await say("Hold still. This is cast: Cure Wounds at Sam Calloway by Sarah.");
    expect(hp(sam())).toBeGreaterThan(4);
  });

  it("is left to the fight while one is on, and to nobody in a Light world", async () => {
    hurt(sam(), 20);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: walter(), side: "against", surprised: false }] }, { writing: false });
    await say("Hold still. This is cast: Cure Wounds at Sam Calloway by Sarah.");
    expect(hp(sam())).toBe(4);
    expect(standinHeard.at(-1)?.last ?? "").not.toContain("Who can cast what now");
    setSetting(t.world, { mode: "light" });
    expect(standinHeard.at(-1)?.all).not.toContain("Who can cast what now");
  });
});
