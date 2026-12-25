// Insight reads the person who said something, never the thing said. Code
// decides from the record whether they are keeping something back; the die
// only decides whether that could be seen. The number is never kept.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LiarSkill } from "../../src/shared/rules.ts";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { coverOut, listCovers, setCovers } from "../../src/server/rules/covers.ts";
import { addRumour } from "../../src/server/rules/rumours.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const ALIBI = "Walter says that he was at the allotment all evening.";
const PLAIN = "Walter says that the bus was late again.";

describe("Insight", () => {
  let t: TestApp;
  let storyId: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    storyId = await startStory(t, ["Walter Brask", "Callum Reyes"]);
  });
  afterEach(() => t.cleanup());

  const id = (name: string): number => personId(t.world, name);
  const say = async (text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const narrator = () => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!;
  const hides = (skill: LiarSkill, byHand = true): void => {
    setCovers(
      t.world,
      id("Walter Brask"),
      [{ matter: "where he was the evening the hives died", truth: "TRUTH-I he was on the green with a tin of paraffin", because: "", story: "he was at the allotment all evening", admits: "" }],
      skill,
      { byHand },
    );
  };
  const line = (text: string) => t.play.heard(t.world, storyId).find((l) => l.text === text)!;
  const read = (text: string, die: number) => {
    t.play.insightDie = () => die;
    return t.play.insight(t.world, storyId, line(text).factId);
  };

  it("lists what your character was told and by whom, and not what you said yourself", async () => {
    await say(`${PLAIN} Sam says that he is tired. I sit down.`);
    expect(t.play.heard(t.world, storyId)).toMatchObject([{ text: PLAIN, saidById: id("Walter Brask"), sceneSeq: 1, quote: PLAIN, read: null, canRead: true }]);
  });

  it("gives what was said apart from who said it, and tells a person's own line from words read off someone else's", async () => {
    await say(PLAIN);
    // The note was read from the player's own message, so the quote is not Walter's voice.
    expect(line(PLAIN)).toMatchObject({ claim: "The bus was late again.", spoken: false });
    // The storyteller gave Walter one line of his own. A note that rests on those words is his voice.
    const reply = t.world.listMessages(storyId).filter((m) => m.role === "narrator").at(-1)!;
    const own = /\[Walter Brask\] "(.+?)"/.exec(reply.text)![1]!;
    const OWES = "Walter Brask said that Callum Reyes owes him for the fence.";
    t.world.memory.addFact({
      storyId,
      sceneId: t.world.currentScene(storyId)!.id,
      runId: null,
      messageId: reply.id,
      text: OWES,
      about: ["Walter Brask", "Callum Reyes"],
      aboutIds: [id("Walter Brask"), id("Callum Reyes")],
      knowerIds: [t.world.getStory(storyId)!.player_id],
      quote: own,
      since: "",
      origin: "notes",
      saidById: id("Walter Brask"),
    });
    expect(line(OWES)).toMatchObject({ claim: "Callum Reyes owes him for the fence.", spoken: true, quote: own });
    // Words of the narration, or of someone else's line, are not his voice either.
    const NARRATED = "Walter Brask said that the gate was left open.";
    t.world.memory.addFact({
      storyId,
      sceneId: t.world.currentScene(storyId)!.id,
      runId: null,
      messageId: reply.id,
      text: NARRATED,
      about: ["Walter Brask"],
      aboutIds: [id("Walter Brask")],
      knowerIds: [t.world.getStory(storyId)!.player_id],
      quote: "Nothing else happens",
      since: "",
      origin: "notes",
      saidById: id("Walter Brask"),
    });
    expect(line(NARRATED)).toMatchObject({ claim: "The gate was left open.", spoken: false });
  });

  it("reads someone with nothing to hide as believing it, when the die allows", async () => {
    await say(PLAIN);
    expect(read(PLAIN, 6)).toBe("sincere");
    expect(line(PLAIN)).toMatchObject({ read: "sincere", canRead: false });
  });

  it("reads nothing on a poor throw, and never the wrong way", async () => {
    hides("clumsy");
    await say(`${PLAIN} ${ALIBI}`);
    expect(read(PLAIN, 5)).toBe("unclear");
    expect(read(ALIBI, 7)).toBe("unclear");
  });

  it("gives one look at each thing said", async () => {
    await say(PLAIN);
    read(PLAIN, 1);
    expect(() => read(PLAIN, 20)).toThrow(/read them on this already/);
    expect(line(PLAIN).read).toBe("unclear");
  });

  it("reads a person as they speak: not after the scene has moved on, and not once they have left", async () => {
    await say(`${PLAIN} ${ALIBI}`);
    t.play.setCast(t.world, storyId, { personId: id("Walter Brask"), present: false, state: "" });
    expect(line(PLAIN).canRead).toBe(false);
    expect(() => read(PLAIN, 20)).toThrow(/moment has passed/);
    t.play.setCast(t.world, storyId, { personId: id("Walter Brask"), present: true, state: "" });
    expect(line(PLAIN).canRead).toBe(true);
    t.play.endScene(t.world, storyId, { scene: { place: "The street", storyTime: "2026-03-04T08:00", weather: "" }, castIds: [id("Walter Brask")] });
    await t.play.settled(t.world, storyId);
    expect(line(PLAIN).canRead).toBe(false);
    expect(() => read(ALIBI, 20)).toThrow(/moment has passed/);
  });

  it.each([
    ["clumsy", 8],
    ["ordinary", 12],
    ["skilled", 16],
  ] as const)("sees that a %s liar is keeping something back only from %i up", async (skill, needs) => {
    hides(skill);
    await say(`${ALIBI} Walter says that he was at the allotment the whole evening, digging.`);
    expect(read(ALIBI, needs)).toBe("hiding");
    expect(read("Walter says that he was at the allotment the whole evening, digging.", needs - 1)).toBe("unclear");
  });

  it("reads the same person as sincere about everything they do not hide", async () => {
    hides("clumsy");
    await say(PLAIN);
    expect(read(PLAIN, 20)).toBe("sincere");
  });

  it("finds someone worn down easier to read", async () => {
    hides("skilled");
    await say("Walter is now exhausted.");
    await say(ALIBI);
    expect(read(ALIBI, 12)).toBe("hiding");
  });

  it("has nothing left to see once the truth is out", async () => {
    hides("clumsy");
    const cover = listCovers(t.world.rules.all, { personId: id("Walter Brask") })[0]!;
    coverOut(t.world.rules.all, cover.id, { quote: "", reason: "Said by hand.", at: "", origin: "player", messageId: null, runId: null });
    await say(ALIBI);
    expect(read(ALIBI, 20)).toBe("sincere");
  });

  it("reads someone passing on a false rumour in good faith as sincere, and the one who made it up as keeping something back", async () => {
    addRumour(
      t.world,
      { about: "what happened to the hives on the green", text: "The hives on the green were poisoned in the night", truth: "They died of damp.", sourceId: id("Callum Reyes"), sourceKnows: true, holderIds: [id("Walter Brask")] },
      { byHand: true },
    );
    const walter = "Walter says that the hives on the green were poisoned in the night.";
    const callum = "Callum says that the hives on the green were poisoned in the night.";
    await say(`Walter passes on what he heard. ${walter}`);
    await say(`Callum passes on what he heard. ${callum}`);
    expect(read(walter, 6)).toBe("sincere");
    expect(read(callum, 12)).toBe("hiding");
  });

  it("tells the narrator the read as a private impression, and nothing when it told nothing", async () => {
    hides("clumsy");
    await say(`${PLAIN} ${ALIBI}`);
    read(PLAIN, 1);
    await say("I nod.");
    expect(narrator().last).not.toContain("<insight>");
    read(ALIBI, 20);
    await say("I look at him.");
    expect(narrator().last).toContain(`<insight>\n- Sam Calloway watched Walter Brask as this was said, and judges that Walter Brask is keeping something back about it: ${ALIBI}\n</insight>`);
    // Only while he is there to be acted on.
    t.play.setCast(t.world, storyId, { personId: id("Walter Brask"), present: false, state: "" });
    await say("I wait.");
    expect(narrator().last).not.toContain("<insight>");
  });

  it("keeps the read and nothing behind it: a sealed secret stays sealed", async () => {
    hides("clumsy", false);
    await say(ALIBI);
    expect(read(ALIBI, 20)).toBe("hiding");
    const heard = JSON.stringify(t.play.heard(t.world, storyId));
    const state = JSON.stringify(t.play.getState(t.world, storyId));
    const file = readFileSync(join(t.dir, "worlds", `${t.world.id}.db`)).toString("latin1");
    for (const text of [heard, state, file]) expect(text).not.toContain("TRUTH-I");
    // No number is kept anywhere: not the throw, and not what it had to reach.
    expect(t.world.rules.open.list("insight").map((e) => e.body)).toEqual([{ factId: line(ALIBI).factId, read: "hiding", at: "2026-03-03T19:40" }]);
  });

  it("goes with the reply when the reply is undone", async () => {
    await say(PLAIN);
    read(PLAIN, 20);
    t.play.undo(t.world, storyId);
    expect(t.play.heard(t.world, storyId)).toEqual([]);
    await say("I look at him.");
    expect(narrator().last).not.toContain("<insight>");
  });

  it("waits for the narrator to finish", async () => {
    await say(PLAIN);
    const factId = line(PLAIN).factId;
    t.play.send(t.world, storyId, { text: "I wait.", note: "" });
    expect(() => t.play.insight(t.world, storyId, factId)).toThrow(/still writing/);
    await t.play.settled(t.world, storyId);
  });
});
