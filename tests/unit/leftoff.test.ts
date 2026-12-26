// Where you left off: what a story hands its screen to say after hours away.
// Every part is something already kept: when the newest line was written, the
// account of the scene before this one, and the quests that are open.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { MOST_QUESTS, setLeftOff } from "../../src/server/leftoff.ts";
import type { AppState } from "../../src/shared/types.ts";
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
  it("hands the screen nothing until it is switched on", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I hang up my coat.");
    expect(state(storyId).leftOff).toBeNull();
  });

  it("says when the newest line was written, and follows Undo", async () => {
    setLeftOff(t.app, true);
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
    setLeftOff(t.app, true);
    const storyId = await startStory(t);
    await say(storyId, "I hang up my coat.");
    const first = state(storyId).scene;
    t.play.endScene(t.world, storyId, { scene: { place: "The back garden", storyTime: "2026-03-03T21:00", weather: "Rain" }, castIds: [personId(t.world, "Nine Coins")] });
    await t.play.settled(t.world, storyId);

    // A finished scene with no account yet says nothing rather than something half true.
    t.world.memory.clearSceneNote(first.id);
    expect(state(storyId).leftOff!.before).toBeNull();

    t.world.memory.setSceneNote(first.id, "  Sam came home late and found the dog gone.  ", { runId: null, edited: true });
    expect(state(storyId).leftOff!.before).toEqual({ place: "The kitchen at home", text: "Sam came home late and found the dog gone." });
  });

  it("names the quests that are open, a handful at most, and counts the rest", async () => {
    setLeftOff(t.app, true);
    const storyId = await startStory(t);
    for (let i = 1; i <= MOST_QUESTS + 2; i++) t.play.addQuest(t.world, storyId, { kind: "promise", text: `Promise number ${i}` });
    const left = state(storyId).leftOff!;
    expect(left.quests).toHaveLength(MOST_QUESTS);
    expect(left.moreQuests).toBe(2);
    for (const q of left.quests) expect(q).toMatch(/^Promise number \d$/);
  });

  it("leaves other stories of the world out of it", async () => {
    setLeftOff(t.app, true);
    const one = await startStory(t);
    const two = await startStory(t);
    t.play.addQuest(t.world, one, { kind: "debt", text: "Owed in the first story" });
    expect(state(two).leftOff!.quests).toEqual([]);
    expect(state(one).leftOff!.quests).toEqual(["Owed in the first story"]);
  });

  it("is switched on and off at its own address, and the app's state says which", async () => {
    const app = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    const get = async (): Promise<AppState> => (await app.request("/api/state")).json() as Promise<AppState>;
    expect((await get()).leftOff).toBe(false);
    const on = await app.request("/api/leftoff", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ on: true }) });
    expect(on.status).toBe(200);
    expect((await get()).leftOff).toBe(true);
    await app.request("/api/leftoff", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ on: false }) });
    expect((await get()).leftOff).toBe(false);
  });
});
