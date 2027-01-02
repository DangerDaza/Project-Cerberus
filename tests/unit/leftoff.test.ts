// Where you left off: what a story hands its screen to say after hours away.
// Every part is something already kept: when the newest line was written, the
// account of the scene before this one, and the quests that are open.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MOST_QUESTS } from "../../src/server/leftoff.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
});
afterEach(() => t.cleanup());

const state = (storyId: number) => t.play.getState(t.world, storyId);

async function say(storyId: number, text: string): Promise<void> {
  t.play.send(t.world, storyId, { text, note: "" });
  await t.play.settled(t.world, storyId);
}

describe("where you left off", () => {
  it("is always there: it has no switch, and an older setting of off is not looked at", async () => {
    t.app.setSetting("leftoff.on", false);
    const storyId = await startStory(t);
    await say(storyId, "I hang up my coat.");
    expect(state(storyId).leftOff).not.toBeNull();
  });

  it("says when the newest line was written, and follows Undo", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I hang up my coat.");
    // Times in the world's file are made to look days old, as they would be after time away.
    t.world.db.setWhere("Message", { created_at: "2026-01-01T10:00:00.000Z" }, "n.story_id = $storyId", { storyId });
    await say(storyId, "I put the kettle on.");
    const newest = state(storyId).leftOff!.at;
    expect(newest > "2026-01-01T10:00:00.000Z").toBe(true);

    // With the newest exchange taken off, the story was last written in when the older lines were.
    t.play.undo(t.world, storyId);
    expect(state(storyId).leftOff!.at).toBe("2026-01-01T10:00:00.000Z");
    expect(state(storyId).leftOff!.before).toBeNull();
    expect(state(storyId).leftOff!.quests).toEqual([]);
  });

  it("gives the account of the scene before this one, once there is one", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I hang up my coat.");
    const first = state(storyId).scene;
    t.play.endScene(t.world, storyId, { scene: { place: "The back garden", storyTime: "2026-03-03T21:00", weather: "Rain" }, castIds: [personId(t.world, "Sarah")] });
    await t.play.settled(t.world, storyId);

    // A finished scene with no account yet says nothing rather than something half true.
    t.world.memory.clearSceneNote(first.id);
    expect(state(storyId).leftOff!.before).toBeNull();

    t.world.memory.setSceneNote(first.id, "  Sam came home late and found the dog gone.  ", { runId: null, edited: true });
    expect(state(storyId).leftOff!.before).toEqual({ place: "The kitchen at home", text: "Sam came home late and found the dog gone." });
  });

  it("names the quests that are open, a handful at most, and counts the rest", async () => {
    const storyId = await startStory(t);
    for (let i = 1; i <= MOST_QUESTS + 2; i++) t.play.addQuest(t.world, storyId, { kind: "promise", text: `Promise number ${i}` });
    const left = state(storyId).leftOff!;
    expect(left.quests).toHaveLength(MOST_QUESTS);
    expect(left.moreQuests).toBe(2);
    for (const q of left.quests) expect(q).toMatch(/^Promise number \d$/);
  });

  it("leaves other stories of the world out of it", async () => {
    const one = await startStory(t);
    const two = await startStory(t);
    t.play.addQuest(t.world, one, { kind: "debt", text: "Owed in the first story" });
    expect(state(two).leftOff!.quests).toEqual([]);
    expect(state(one).leftOff!.quests).toEqual(["Owed in the first story"]);
  });
});
