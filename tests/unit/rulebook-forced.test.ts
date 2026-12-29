// A roll the narrator calls for in the story is made at once, cannot be waved
// away, and the narrator goes on from it (docs/rulebook.md R152).

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkTagOf, firstCheck, ROLLS_IN_A_ROW } from "../../src/shared/rulebook-force.ts";
import { BOOK_CONDITIONS, readCheckTag } from "../../src/shared/rulebook-play.ts";
import type { StoryMessage } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { giveCondition } from "../../src/server/rules/conditions.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { fightDo } from "../../src/server/rulebook/fight.ts";
import { bookDice, openAsk, setSetting, setSheet } from "../../src/server/rulebook/light.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const TAG = '<check ability="Dexterity" skill="Stealth" difficulty="hard">crossing unseen</check>';

describe("a request for a roll in the narrator's words", () => {
  it("is found where it ends, and what follows it is story only when it is no other line for the app", () => {
    expect(firstCheck("No roll here.")).toBeNull();
    expect(firstCheck(`I step out. ${TAG}`)).toMatchObject({ past: false, ask: { ability: "dex", skill: "stealth" } });
    expect(firstCheck(`I step out. ${TAG}\n\n`)?.past).toBe(false);
    expect(firstCheck(`I step out. ${TAG}\n<gets who="Sam">a key</gets>`)?.past).toBe(false);
    expect(firstCheck(`I step out. ${TAG} And it works.`)?.past).toBe(true);
    // One that says nothing the book knows is passed over, and the next is read.
    expect(firstCheck(`<check ability="Luck" difficulty="hard">x</check> ${TAG}`)?.ask.ability).toBe("dex");
  });

  it("is the same request when it comes as a tool call", () => {
    const line = checkTagOf({ kind: "save", ability: "Wisdom", difficulty: "hard", against: "frightened", who: "Sarah", edge: "advantage", because: 'a "friend" <helps>', reason: "the howl" });
    expect(readCheckTag(line)).toMatchObject({ kind: "save", ability: "wis", who: "Sarah", edge: "advantage", because: "a friend helps", why: "the howl" });
    // Anything at all can come back from an AI, and none of it throws.
    expect(readCheckTag(checkTagOf({ ability: 4, difficulty: null, reason: ["x"] }))).toBeUndefined();
  });
});

describe("a roll the narrator calls for", () => {
  let t: TestApp;
  let storyId: number;
  const d20 = bookDice.d20;
  const sam = (): number => personId(t.world, "Sam Calloway");
  const state = () => t.play.getState(t.world, storyId);
  const kinds = (): string[] => state().messages.filter((m) => m.kind !== "scene").map((m) => (m.dice?.check ? "roll" : m.role));
  const replies = (): StoryMessage[] => state().messages.filter((m) => m.role === "narrator");
  const say = async (text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const model = (name: string): void => {
    t.app.setNarrator({ ...t.app.getNarrator(), model: name });
  };

  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    storyId = await startStory(t);
    setSetting(t.world, { mode: "light" });
    setSheet(t.world, sam(), { scores: { dex: 14 }, skills: ["stealth"] });
    bookDice.d20 = () => 17;
  });
  afterEach(() => {
    bookDice.d20 = d20;
    t.cleanup();
  });

  it("is rolled with nobody pressing anything, and the narrator writes what came of it", async () => {
    await say("I slip out. This needs a roll: Dexterity (Stealth), hard.");
    expect(kinds().slice(-4)).toEqual(["player", "narrator", "roll", "narrator"]);
    const roll = state().messages.findLast((m) => m.dice?.check)!.dice!;
    expect(roll.check).toMatchObject({ ability: "dex", skill: "stealth", dc: 20, success: true });
    expect(replies().at(-2)!.text).not.toContain("<check");
    expect(replies().at(-1)!.text).toContain("Sam Calloway manages it.");
    expect(openAsk(t.world, storyId)).toBeNull();
    // The last word on it, near the end of what the narrator reads: before the roll, and after it.
    const last = standinHeard.filter((h) => h.all.includes("Asking for a roll")).slice(-2).map((h) => h.last);
    expect(last[0]).toContain("stop at the attempt and ask for the roll");
    // A world's own words may say the opposite, so it says which counts.
    expect(last[0]).toContain("even where this world's own words say that an action resolves in the same reply");
    expect(last[1]).toContain("The newest <dice> line settles");
  });

  it("comes out the same from a tool call", async () => {
    model("stand-in-tools");
    await say("I slip out. This needs a roll: Dexterity (Stealth), hard.");
    expect(kinds().slice(-4)).toEqual(["player", "narrator", "roll", "narrator"]);
    expect(state().messages.findLast((m) => m.dice?.check)!.dice!.check).toMatchObject({ skill: "stealth", dc: 20 });
    expect(replies().at(-1)!.text).toContain("Sam Calloway manages it.");
  });

  it("throws away what the narrator wrote past it", async () => {
    model("stand-in-runs-on");
    await say("I slip out. This needs a roll: Dexterity (Stealth), hard.");
    expect(kinds().slice(-4)).toEqual(["player", "narrator", "roll", "narrator"]);
    expect(replies().at(-2)!.variant?.status).toBe("done");
    expect(replies().map((m) => m.text).join("\n")).not.toContain("goes perfectly");
  });

  it("is not a way round the die: another version of the reply waits until the roll is taken back", async () => {
    // As if it were one too many in a row: the roll is made, and stands last.
    const { inARow } = t.play as unknown as { inARow: Map<string, number> };
    t.play.send(t.world, storyId, { text: "I slip out. This needs a roll: Dexterity (Stealth), hard.", note: "" });
    inARow.set(`${t.world.id}:${storyId}`, ROLLS_IN_A_ROW);
    await t.play.settled(t.world, storyId);
    expect(kinds().slice(-2)).toEqual(["narrator", "roll"]);
    expect(() => t.play.regenerate(t.world, storyId)).toThrow(/Undo/);
    t.play.undo(t.world, storyId);
    expect(state().rulebook?.ask).toMatchObject({ must: true, skill: "stealth" });
    // Whatever the player does next, it is rolled first.
    await say("I wait instead.");
    expect(kinds().slice(-4)).toEqual(["narrator", "roll", "player", "narrator"]);
  });

  it("cannot be skipped through its address", async () => {
    const app = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    t.play.rollsAtOnce = false;
    await say("I slip out. This needs a roll: Dexterity (Stealth), hard.");
    t.play.rollsAtOnce = true;
    const ask = state().rulebook!.ask!;
    const res = await app.request(`/api/worlds/${t.worlds.ids()[0]!}/stories/${storyId}/check/asks/${ask.id}/skip`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(409);
    expect(openAsk(t.world, storyId)?.id).toBe(ask.id);
    t.play.continueStory(t.world, storyId, { note: "" });
    await t.play.settled(t.world, storyId);
    expect(kinds().slice(-3)).toEqual(["narrator", "roll", "narrator"]);
  });

  it("stops after a few in a row, with every roll made", async () => {
    const { inARow } = t.play as unknown as { inARow: Map<string, number> };
    // As if the narrator had already called for that many.
    t.play.send(t.world, storyId, { text: "I slip out. This needs a roll: Dexterity (Stealth), hard.", note: "" });
    inARow.set(`${t.world.id}:${storyId}`, ROLLS_IN_A_ROW);
    await t.play.settled(t.world, storyId);
    expect(kinds().slice(-2)).toEqual(["narrator", "roll"]);
  });

  it("waits for the player when only they can say whether what frightens them is in sight", async () => {
    const card = BOOK_CONDITIONS.find((c) => c.name === "Frightened")!;
    giveCondition(t.world, { ...card, cause: "", target: "", how: "", strength: 2, seen: "open" }, { personId: personId(t.world, "Sarah"), origin: "player", since: "" });
    await say("I wave her across. This needs a roll: Dexterity (Stealth), hard, for Sarah.");
    expect(kinds().at(-1)).toBe("narrator");
    expect(state().rulebook?.ask).toMatchObject({ must: true });
  });

  it("waits while a failed roll can still be mended, then goes on", async () => {
    const scores = { str: 12, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), { scores, proficiency: 2, vitals: { hpMax: 20, ac: 12, speed: 30, initiative: 0 }, character: { cls: "class:fighter", level: 2, species: null, background: null, choices: { method: "own", scores, subclass: false } } } as never);
    bookDice.d20 = () => 12;
    await say("I climb. This needs a roll: Strength (Athletics), medium.");
    expect(kinds().slice(-2)).toEqual(["narrator", "roll"]);
    const roll = state().messages.at(-1)!;
    expect(roll.dice?.check?.success).toBe(false);
    expect(state().rulebook?.owed).toBe(roll.id);
    // Let stand: the narrator goes on, and it is not rolled again.
    t.play.continueStory(t.world, storyId, { note: "" });
    await t.play.settled(t.world, storyId);
    expect(kinds().slice(-3)).toEqual(["narrator", "roll", "narrator"]);
    expect(state().rulebook?.owed).toBeUndefined();
  });

  it("leaves a fight as it was: a request there waits, and may be waved away", async () => {
    const sarah = personId(t.world, "Sarah");
    const vitals = { hpMax: 20, ac: 12, speed: 30, initiative: 0 };
    setSetting(t.world, { mode: "full" });
    setSheet(t.world, sam(), { scores: { dex: 14 }, skills: ["stealth"], vitals } as never);
    setSheet(t.world, sarah, { scores: { dex: 10 }, vitals } as never);
    fightDo(t.world, storyId, { do: "start", fighters: [{ personId: sam(), side: "with", surprised: false }, { personId: sarah, side: "against", surprised: false }] }, { writing: false });
    await say("I duck behind the counter. This needs a roll: Dexterity (Stealth), hard.");
    expect(state().messages.some((m) => m.dice?.check)).toBe(false);
    expect(state().rulebook?.ask).toMatchObject({ skill: "stealth" });
    expect(state().rulebook?.ask?.must).toBeUndefined();
    expect(standinHeard.at(-1)?.all).not.toContain("stop at the attempt and ask for the roll");
  });

  it("asks nothing and sends no tool with the narrator's asking switched off", async () => {
    setSetting(t.world, { narratorAsks: false });
    await say("I slip out. This needs a roll: Dexterity (Stealth), hard.");
    expect(kinds().slice(-2)).toEqual(["player", "narrator"]);
    expect(standinHeard.at(-1)?.last ?? "").not.toContain("ask for the roll");
  });
});
