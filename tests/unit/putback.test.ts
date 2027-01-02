// Undo has a way back: what it took off a story can be put back, while
// nothing else has happened to the story in between.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
});
afterEach(() => t.cleanup());

const state = (storyId: number) => t.play.getState(t.world, storyId);
const lines = (storyId: number): string[] => state(storyId).messages.map((m) => `${m.role}:${m.kind ?? ""}:${m.text}`);

async function say(storyId: number, text: string, note = ""): Promise<void> {
  t.play.send(t.world, storyId, { text, note });
  await t.play.settled(t.world, storyId);
}

describe("putting back what Undo took off", () => {
  it("puts the last exchange back exactly as it was, notes and all", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I ask about the dog.", "slowly");
    const before = state(storyId);
    expect(before.canRedo).toBe(false);
    expect(before.notes.state).toBe("done");

    t.play.undo(t.world, storyId);
    const undone = state(storyId);
    expect(undone.messages).toHaveLength(2);
    expect(undone.canRedo).toBe(true);

    const line = t.play.redo(t.world, storyId);
    // What Undo had handed to the line comes back with it, so the screen can take it off the line.
    expect(line).toEqual({ text: "I ask about the dog.", note: "slowly" });
    await t.play.settled(t.world, storyId);
    const after = state(storyId);
    expect(after.messages).toEqual(before.messages);
    expect(after.notes.facts.map((f) => f.text)).toEqual(before.notes.facts.map((f) => f.text));
    expect(after.lastNarratorId).toBe(before.lastNarratorId);
    expect(after.canUndo).toBe(true);
    expect(after.canRedo).toBe(false);
    expect(() => t.play.redo(t.world, storyId)).toThrow(/nothing to put back/);
  });

  it("leaves the whole story, and everything the app keeps about it, exactly as it was before Undo", async () => {
    const storyId = await startStory(t);
    const brask = personId(t.world, "Walter Brask");
    await say(storyId, "I ask about the dog.");
    t.play.setCast(t.world, storyId, { personId: brask, present: true, state: "At the back door" });
    t.play.rollDice(t.world, storyId, { label: "Listening", sides: 20, bonus: 2 });
    await say(storyId, "I let him in.", "he is out of breath");
    const before = state(storyId);
    const worldBefore = t.play.worldNow(t.world, storyId);

    t.play.undo(t.world, storyId);
    expect(state(storyId)).not.toEqual(before);
    t.play.redo(t.world, storyId);
    await t.play.settled(t.world, storyId);

    // Every part of what the screen is told: the lines, the scene and who is in it, the notes, the tracker, quests, the heads.
    expect(state(storyId)).toEqual(before);
    expect(t.play.worldNow(t.world, storyId)).toEqual(worldBefore);
  });

  it("deletes a line and everything below it in one go, hands back what was written there, and can be put back a step at a time", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    await say(storyId, "Second.", "quietly");
    t.play.rollDice(t.world, storyId, { label: "Listening", sides: 20, bonus: 2 });
    await say(storyId, "Third.");
    const whole = lines(storyId);
    const all = state(storyId).messages;
    const reply = all[all.findIndex((m) => m.text === "Second.") + 1]!;
    expect(reply.role).toBe("narrator");

    // A reply takes what was written to get it along: the two are one exchange.
    expect(t.play.cutFrom(t.world, storyId, reply.id)).toEqual({ text: "Second.", note: "quietly", took: "Second." });
    expect(state(storyId).messages.at(-1)!.role).toBe("narrator");
    expect(lines(storyId)).toEqual(whole.slice(0, all.findIndex((m) => m.text === "Second.")));
    expect(() => t.play.cutFrom(t.world, storyId, reply.id)).toThrow(/not in this story any more/);

    while (state(storyId).canRedo) t.play.redo(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(lines(storyId)).toEqual(whole);

    // The opening stays, and a Delete that would take it leaves the story as it was.
    expect(() => t.play.cutFrom(t.world, storyId, state(storyId).messages.find((m) => m.role === "narrator")!.id)).toThrow(/opening of a story stays/);
    expect(lines(storyId)).toEqual(whole);
  });

  it("puts several Undos back one at a time, the last one taken off first", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    await say(storyId, "Second.");
    await say(storyId, "Third.");
    const whole = lines(storyId);

    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(lines(storyId)).toEqual(whole.slice(0, 4));

    t.play.redo(t.world, storyId);
    expect(lines(storyId)).toEqual(whole.slice(0, 6));
    expect(state(storyId).canRedo).toBe(true);
    t.play.redo(t.world, storyId);
    expect(lines(storyId)).toEqual(whole);
    expect(state(storyId).canRedo).toBe(false);
  });

  it("is no longer offered once the story has moved on", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I ask about the dog.");
    t.play.undo(t.world, storyId);
    expect(state(storyId).canRedo).toBe(true);

    await say(storyId, "I say nothing after all.");
    expect(state(storyId).canRedo).toBe(false);
    expect(() => t.play.redo(t.world, storyId)).toThrow(/Something else has happened/);
    // The line that was undone stays out of the story.
    expect(lines(storyId).some((l) => l.includes("about the dog"))).toBe(false);

    // Undoing the new line can be put back, and only that: the older Undo is gone for good.
    t.play.undo(t.world, storyId);
    t.play.redo(t.world, storyId);
    expect(lines(storyId).some((l) => l.includes("nothing after all"))).toBe(true);
    expect(state(storyId).canRedo).toBe(false);
  });

  it("is not offered once the reply it would follow has been changed by hand", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I ask about the dog.");
    t.play.undo(t.world, storyId);
    const opening = state(storyId).lastNarratorId!;
    t.play.editMessage(t.world, storyId, opening, "Sam gets home, and the house is dark.");
    await t.play.settled(t.world, storyId);
    expect(state(storyId).canRedo).toBe(false);
  });

  it("puts back things done since the last reply one at a time, with people as they stood", async () => {
    const storyId = await startStory(t);
    const brask = personId(t.world, "Walter Brask");
    t.play.setCast(t.world, storyId, { personId: brask, present: true, state: "Out of breath" });
    t.play.rollDice(t.world, storyId, { label: "Listening", sides: 20, bonus: 0 });
    const whole = lines(storyId);

    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(state(storyId).cast.some((c) => c.personId === brask)).toBe(false);
    expect(lines(storyId)).toEqual(whole.slice(0, 2));

    expect(t.play.redo(t.world, storyId)).toEqual({ text: "", note: "" });
    expect(state(storyId).cast.find((c) => c.personId === brask)).toEqual({ personId: brask, present: true, state: "Out of breath" });
    expect(lines(storyId)).toEqual(whole.slice(0, 3));
    t.play.redo(t.world, storyId);
    // The roll comes back as it fell, not rolled again.
    expect(lines(storyId)).toEqual(whole);
    expect(state(storyId).canRedo).toBe(false);
  });

  it("puts someone the exchange moved back where the exchange left them", async () => {
    const storyId = await startStory(t);
    const sarah = personId(t.world, "Sarah");
    t.play.setCast(t.world, storyId, { personId: sarah, present: true, state: "Cheerful, cooking" });
    t.play.setCast(t.world, storyId, { personId: sarah, present: false, state: "Gone up to bed" });
    await say(storyId, "I wait for her to go.");
    const before = state(storyId);
    expect(before.cast.find((c) => c.personId === sarah)).toEqual({ personId: sarah, present: false, state: "Gone up to bed" });

    t.play.undo(t.world, storyId);
    expect(state(storyId).cast.find((c) => c.personId === sarah)?.present).toBe(true);
    t.play.redo(t.world, storyId);
    const after = state(storyId);
    expect(after.cast).toEqual(before.cast);
    expect(after.messages).toEqual(before.messages);
  });

  it("cannot put back the start of a new scene, and says so by not offering it", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I ask about the dog.");
    t.play.undo(t.world, storyId);
    expect(state(storyId).canRedo).toBe(true);
    await say(storyId, "I go to bed.");
    t.play.endScene(t.world, storyId, {
      scene: { place: "The end of the row", storyTime: "2026-03-04T08:10", weather: "Clear, cold" },
      castIds: [personId(t.world, "Walter Brask")],
    });
    await t.play.settled(t.world, storyId);
    expect(state(storyId).scenes).toHaveLength(2);

    t.play.undo(t.world, storyId);
    expect(state(storyId).scenes).toHaveLength(1);
    expect(state(storyId).canRedo).toBe(false);
    expect(() => t.play.redo(t.world, storyId)).toThrow(/nothing to put back/);
    // An ordinary Undo after it can be put back as usual.
    t.play.undo(t.world, storyId);
    expect(state(storyId).canRedo).toBe(true);
    t.play.redo(t.world, storyId);
    expect(lines(storyId).some((l) => l.includes("I go to bed."))).toBe(true);
  });

  it("is kept in the world's file, so it is still there after the app is started again", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I ask about the dog.");
    t.play.undo(t.world, storyId);
    expect(t.world.getMeta(`undone:${storyId}`)).toContain('"kind":"turn"');
    // A line of the file that cannot be read counts as nothing to put back.
    t.world.setMeta(`undone:${storyId}`, "{not json");
    expect(state(storyId).canRedo).toBe(false);
    expect(() => t.play.redo(t.world, storyId)).toThrow(/nothing to put back/);
  });

  it("is refused while the narrator is writing", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I ask about the dog.");
    t.play.undo(t.world, storyId);
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-slow" });
    t.play.continueStory(t.world, storyId, { note: "" });
    expect(state(storyId).canRedo).toBe(false);
    expect(() => t.play.redo(t.world, storyId)).toThrow(/still writing/);
    t.play.stop(t.world, storyId);
    await t.play.settled(t.world, storyId);
  });
});
