// The telling you left: Undo a few turns, play on differently, and the turns
// that were left can still be gone back to. One telling at a time is the
// story; the other waits, off the story, exactly as Undo leaves a turn.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { keptTellings, MOST_TELLINGS, setTellings } from "../../src/server/tellings.ts";
import { undoneStack } from "../../src/server/putback.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  setTellings(t.app, true);
});
afterEach(() => t.cleanup());

const state = (storyId: number) => t.play.getState(t.world, storyId);
const lines = (storyId: number): string[] => state(storyId).messages.map((m) => `${m.role}:${m.kind ?? ""}:${m.text}`);
const said = (storyId: number): string[] =>
  state(storyId)
    .messages.filter((m) => m.role === "player")
    .map((m) => m.text);
const tellings = (storyId: number) => state(storyId).tellings;

async function say(storyId: number, text: string, note = ""): Promise<void> {
  t.play.send(t.world, storyId, { text, note });
  await t.play.settled(t.world, storyId);
}

/** Swaps to the only telling on offer. */
async function swap(storyId: number): Promise<void> {
  const offered = tellings(storyId);
  expect(offered).toHaveLength(1);
  t.play.swapTelling(t.world, storyId, offered[0]!.id);
  await t.play.settled(t.world, storyId);
}

describe("the telling you left", () => {
  it("is not kept, and nothing is offered, until it is switched on", async () => {
    setTellings(t.app, false);
    const storyId = await startStory(t);
    await say(storyId, "I ask about the dog.");
    t.play.undo(t.world, storyId);
    await say(storyId, "I say nothing after all.");
    expect(tellings(storyId)).toEqual([]);
    expect(() => t.play.swapTelling(t.world, storyId, 0)).toThrow(/switched off/);
    // A second Undo writes over the first, as it always did, and keeps nothing else.
    t.play.undo(t.world, storyId);
    expect(keptTellings(t.world, storyId)).toEqual([]);
    expect(said(storyId)).toEqual([]);
  });

  it("offers the turns you left once you play on differently, and says what they hold", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    await say(storyId, "I open the back door and call the dog in from the rain.");
    await say(storyId, "Third.");
    // Straight after Undo there is nothing to swap to: Put it back does that job.
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    expect(state(storyId).canRedo).toBe(true);
    expect(tellings(storyId)).toEqual([]);

    await say(storyId, "I leave the door shut.");
    expect(state(storyId).canRedo).toBe(false);
    const offered = tellings(storyId);
    expect(offered).toHaveLength(1);
    expect(offered[0]).toMatchObject({ id: 0, turns: 2, events: 0, begins: "I open the back door and call the dog in from the rain." });
    expect(Number.isNaN(Date.parse(offered[0]!.leftAt))).toBe(false);
  });

  it("swaps the story over and back, each time exactly as it stood", async () => {
    const storyId = await startStory(t);
    const brask = personId(t.world, "Walter Brask");
    await say(storyId, "First.");
    t.play.setCast(t.world, storyId, { personId: brask, present: true, state: "At the back door" });
    t.play.rollDice(t.world, storyId, { label: "Listening", sides: 20, bonus: 2 });
    await say(storyId, "I let him in.", "he is out of breath");
    await say(storyId, "I put the kettle on.");
    const first = state(storyId);
    const firstWorld = t.play.worldNow(t.world, storyId);

    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    await say(storyId, "I keep the door shut and the light off.");
    await say(storyId, "I wait.");
    const second = state(storyId);
    const secondWorld = t.play.worldNow(t.world, storyId);
    expect(second.cast.some((c) => c.personId === brask)).toBe(false);

    await swap(storyId);
    // Every part of what the screen is told, but which telling waits: the lines, who is here, the notes, the tracker, quests, the heads.
    expect({ ...state(storyId), tellings: [] }).toEqual({ ...first, tellings: [] });
    expect(t.play.worldNow(t.world, storyId)).toEqual(firstWorld);
    expect(tellings(storyId)).toMatchObject([{ turns: 2, begins: "I keep the door shut and the light off." }]);
    // Nothing can simply be put back now: the swap was not an Undo.
    expect(state(storyId).canRedo).toBe(false);

    await swap(storyId);
    expect({ ...state(storyId), tellings: [] }).toEqual({ ...second, tellings: [] });
    expect(t.play.worldNow(t.world, storyId)).toEqual(secondWorld);
    expect(tellings(storyId)).toMatchObject([{ turns: 2, begins: "I let him in." }]);

    await swap(storyId);
    expect({ ...state(storyId), tellings: [] }).toEqual({ ...first, tellings: [] });
  });

  it("carries the notes with the telling they were taken from", async () => {
    const storyId = await startStory(t);
    await say(storyId, "I ask about the dog.");
    const first = state(storyId).notes.facts.map((f) => f.text);
    t.play.undo(t.world, storyId);
    await say(storyId, "I ask about the car.");
    const second = state(storyId).notes.facts.map((f) => f.text);
    expect(second).not.toEqual(first);

    await swap(storyId);
    expect(state(storyId).notes.facts.map((f) => f.text)).toEqual(first);
    await swap(storyId);
    expect(state(storyId).notes.facts.map((f) => f.text)).toEqual(second);
  });

  it("goes back to the version of the reply each telling was written from", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    await say(storyId, "Second.");
    const first = state(storyId);
    t.play.undo(t.world, storyId);
    // Another version of the reply the two tellings share, and the story goes on from that one.
    t.play.regenerate(t.world, storyId);
    await t.play.settled(t.world, storyId);
    const shared = first.messages.find((m) => m.id === state(storyId).lastNarratorId)!;
    expect(state(storyId).messages.find((m) => m.id === shared.id)!.variantIndex).toBe(1);
    expect(tellings(storyId)).toMatchObject([{ turns: 1, begins: "Second." }]);
    await say(storyId, "Second, differently.");
    const second = state(storyId);

    await swap(storyId);
    expect(state(storyId).messages.find((m) => m.id === shared.id)!.variantIndex).toBe(0);
    expect(lines(storyId)).toEqual(first.messages.map((m) => `${m.role}:${m.kind ?? ""}:${m.text}`));
    await swap(storyId);
    expect(state(storyId).messages.find((m) => m.id === shared.id)!.variantIndex).toBe(1);
    expect(lines(storyId)).toEqual(second.messages.map((m) => `${m.role}:${m.kind ?? ""}:${m.text}`));
  });

  it("takes with it what Undo has already taken off the telling you are in", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    await say(storyId, "Second.");
    t.play.undo(t.world, storyId);
    await say(storyId, "Second, differently.");
    await say(storyId, "Third, differently.");
    const second = said(storyId);
    // One Undo, which could still be put back, and then the swap.
    t.play.undo(t.world, storyId);
    expect(state(storyId).canRedo).toBe(true);
    expect(tellings(storyId)).toMatchObject([{ id: 1, turns: 1, begins: "Second." }]);
    await swap(storyId);
    expect(said(storyId)).toEqual(["First.", "Second."]);
    expect(tellings(storyId)).toMatchObject([{ turns: 2, begins: "Second, differently." }]);
    // The way back returns the whole of it, the turn Undo had taken off included.
    await swap(storyId);
    expect(said(storyId)).toEqual(second);
  });

  it("keeps more than one, and each stays where it parted from the story", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    await say(storyId, "Second.");
    t.play.undo(t.world, storyId);
    await say(storyId, "Second, another way.");
    t.play.undo(t.world, storyId);
    await say(storyId, "Second, a third way.");
    expect(tellings(storyId).map((x) => x.begins)).toEqual(["Second, another way.", "Second."]);

    const oldest = tellings(storyId).find((x) => x.begins === "Second.")!;
    t.play.swapTelling(t.world, storyId, oldest.id);
    expect(said(storyId)).toEqual(["First.", "Second."]);
    expect(tellings(storyId).map((x) => x.begins).sort()).toEqual(["Second, a third way.", "Second, another way."]);
  });

  it("offers a telling inside another only while the line it parted at is in the story", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    await say(storyId, "Second.");
    await say(storyId, "Third.");
    // One telling parts after "Second.", and one, earlier, after "First.".
    t.play.undo(t.world, storyId);
    await say(storyId, "Third, another way.");
    t.play.undo(t.world, storyId);
    t.play.undo(t.world, storyId);
    await say(storyId, "Second, another way.");
    // "Third." parted from a line that is off the story now, so only the newest is offered.
    expect(tellings(storyId).map((x) => x.begins)).toEqual(["Second."]);

    await swap(storyId);
    expect(said(storyId)).toEqual(["First.", "Second.", "Third, another way."]);
    // Back where "Second." stands, the telling that parted after it is in reach again.
    expect(tellings(storyId).map((x) => x.begins).sort()).toEqual(["Second, another way.", "Third."]);
    t.play.swapTelling(t.world, storyId, tellings(storyId).find((x) => x.begins === "Third.")!.id);
    expect(said(storyId)).toEqual(["First.", "Second.", "Third."]);
  });

  it("is not offered below the place the two part, and is again once that is put back", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    await say(storyId, "Second.");
    t.play.undo(t.world, storyId);
    await say(storyId, "Second, differently.");
    t.play.undo(t.world, storyId);
    expect(tellings(storyId)).toHaveLength(1);
    t.play.undo(t.world, storyId);
    expect(tellings(storyId)).toEqual([]);
    t.play.redo(t.world, storyId);
    expect(tellings(storyId)).toMatchObject([{ begins: "Second." }]);
  });

  it("holds a roll or an arrival that was left, and brings it back", async () => {
    const storyId = await startStory(t);
    const brask = personId(t.world, "Walter Brask");
    await say(storyId, "First.");
    t.play.setCast(t.world, storyId, { personId: brask, present: true, state: "Out of breath" });
    const withHim = lines(storyId);
    t.play.undo(t.world, storyId);
    await say(storyId, "I lock the door.");
    expect(tellings(storyId)).toMatchObject([{ turns: 0, events: 1, begins: "" }]);
    expect(state(storyId).cast.some((c) => c.personId === brask)).toBe(false);

    await swap(storyId);
    expect(lines(storyId)).toEqual(withHim);
    expect(state(storyId).cast.find((c) => c.personId === brask)).toEqual({ personId: brask, present: true, state: "Out of breath" });
    await swap(storyId);
    expect(said(storyId)).toEqual(["First.", "I lock the door."]);
    expect(state(storyId).cast.some((c) => c.personId === brask)).toBe(false);
  });

  it("is not offered when it parted at a roll that a later turn took up as its own", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    t.play.rollDice(t.world, storyId, { label: "Listening", sides: 20, bonus: 0 });
    t.play.rollDice(t.world, storyId, { label: "Looking", sides: 20, bonus: 0 });
    // Only the second roll comes off, so the two would part at the first roll.
    t.play.undo(t.world, storyId);
    await say(storyId, "I go to the window.");
    // The first roll is part of that turn now. The turn comes off whole, so there is no stopping at the roll.
    expect(tellings(storyId)).toEqual([]);
    expect(() => t.play.swapTelling(t.world, storyId, 0)).toThrow(/can no longer be gone back to/);
    expect(said(storyId)).toEqual(["First.", "I go to the window."]);
  });

  it("lasts as long as its scene: a new scene settles which telling happened", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    await say(storyId, "Second.");
    t.play.undo(t.world, storyId);
    await say(storyId, "Second, differently.");
    expect(tellings(storyId)).toHaveLength(1);

    const s = state(storyId);
    t.play.endScene(t.world, storyId, { scene: { place: "The yard", storyTime: "2026-03-04T08:00", weather: "Dry" }, castIds: s.cast.map((c) => c.personId) });
    await t.play.settled(t.world, storyId);
    expect(tellings(storyId)).toEqual([]);
    expect(() => t.play.swapTelling(t.world, storyId, 0)).toThrow(/can no longer be gone back to/);
    await say(storyId, "Morning.");
    expect(tellings(storyId)).toEqual([]);
    expect(said(storyId)).toEqual(["First.", "Second, differently.", "Morning."]);
  });

  it("leaves every other story of the world alone", async () => {
    const storyId = await startStory(t);
    const other = await startStory(t);
    await say(other, "Elsewhere, first.");
    await say(other, "Elsewhere, second.");
    t.play.undo(t.world, other);
    await say(other, "Elsewhere, another way.");
    const otherBefore = state(other);

    await say(storyId, "First.");
    await say(storyId, "Second.");
    t.play.undo(t.world, storyId);
    await say(storyId, "Second, differently.");
    await swap(storyId);
    expect(said(storyId)).toEqual(["First.", "Second."]);
    expect(state(other)).toEqual(otherBefore);
    // And the other story's own telling is still its own.
    await swap(other);
    expect(said(other)).toEqual(["Elsewhere, first.", "Elsewhere, second."]);
    expect(said(storyId)).toEqual(["First.", "Second."]);
  });

  it("refuses while a reply is being written, and changes nothing", async () => {
    process.env.CERBERUS_STANDIN_DELAY_MS = "5";
    try {
      const storyId = await startStory(t);
      await say(storyId, "First.");
      t.play.undo(t.world, storyId);
      t.play.send(t.world, storyId, { text: "First, differently.", note: "" });
      expect(tellings(storyId)).toEqual([]);
      expect(() => t.play.swapTelling(t.world, storyId, 0)).toThrow();
      await t.play.settled(t.world, storyId);
      expect(tellings(storyId)).toHaveLength(1);
      expect(said(storyId)).toEqual(["First, differently."]);
    } finally {
      process.env.CERBERUS_STANDIN_DELAY_MS = "0";
    }
  });

  it("does nothing at all when the swap cannot be finished", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    await say(storyId, "Second.");
    t.play.undo(t.world, storyId);
    await say(storyId, "Second, differently.");
    const before = state(storyId);
    const stack = undoneStack(t.world, storyId);
    // A telling whose turn is no longer there to put back: the file was changed under it.
    t.world.setMeta(`undone:${storyId}`, JSON.stringify([{ ...stack[0]!, id: 999_999 }]));
    expect(tellings(storyId)).toEqual([]);
    expect(() => t.play.swapTelling(t.world, storyId, 0)).toThrow(/can no longer be gone back to/);
    expect({ ...state(storyId), tellings: [] }).toEqual({ ...before, tellings: [] });
  });

  it("lets the one left longest ago go once there are more than it keeps", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    for (let i = 0; i < MOST_TELLINGS + 2; i++) {
      await say(storyId, `Way ${i}.`);
      t.play.undo(t.world, storyId);
    }
    await say(storyId, "The last way.");
    const offered = tellings(storyId).map((x) => x.begins);
    // The one just left, and the newest kept ones behind it.
    expect(offered).toHaveLength(MOST_TELLINGS + 1);
    expect(offered[0]).toBe(`Way ${MOST_TELLINGS + 1}.`);
    expect(offered).not.toContain("Way 0.");
    // Nothing was removed from the world's file: the turn that was let go is still there, off the story.
    const rows = t.world.db.all<{ text: string }>("SELECT text FROM messages WHERE story_id = ? AND role = 'player'", storyId);
    expect(rows.map((r) => r.text)).toContain("Way 0.");
  });

  it("is reached by its own address, which answers with the story as it stands", async () => {
    const storyId = await startStory(t);
    await say(storyId, "First.");
    t.play.undo(t.world, storyId);
    await say(storyId, "First, differently.");
    const app = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    const path = `/api/worlds/${t.world.id}/stories/${storyId}/telling`;
    const post = (body: unknown) => app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

    expect((await post({ id: -1 })).status).toBe(404);
    expect((await post({ id: "first" })).status).toBe(404);
    expect((await post({ id: 7 })).status).toBe(409);
    const res = await post({ id: 0 });
    expect(res.status).toBe(200);
    const now = (await res.json()) as ReturnType<typeof state>;
    expect(now.messages.filter((m) => m.role === "player").map((m) => m.text)).toEqual(["First."]);
    expect(now.tellings).toMatchObject([{ begins: "First, differently." }]);

    // The switch has an address too, and the page is told how it stands.
    const off = await app.request("/api/tellings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ on: false }) });
    expect(((await off.json()) as { keepTellings: boolean }).keepTellings).toBe(false);
    expect(tellings(storyId)).toEqual([]);
    expect((await post({ id: 1 })).status).toBe(409);
  });
});
