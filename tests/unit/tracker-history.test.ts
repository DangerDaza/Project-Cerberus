// How it came to be so: the past of what the tracker keeps.
//
// The scripted stand-in reads for the tracker, so every change below is one
// the player's own sentence says outright. What is tested is what the page
// may and may not hold: the changes of this story in their order, each with
// its words and its line, and nothing of another story, of an undone reply,
// of someone deleted, or of a story nobody may read.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { createApp } from "../../src/server/app.ts";
import { trackHistory } from "../../src/server/rules/tracker-history.ts";
import { setOwnFields } from "../../src/server/rules/tracker.ts";
import type { TrackHistory } from "../../src/shared/tracker.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("how it came to be so", () => {
  let t: TestApp;
  let a: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    a = await startStory(t, ["Nine Coins", "Walter Brask"]);
  });
  afterEach(() => t.cleanup());

  const id = (name: string): number => personId(t.world, name);
  const say = async (text: string, storyId = a): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const past = (storyId = a) => trackHistory(t.world, storyId);
  const of = (name: string, storyId = a) => past(storyId).people.find((p) => p.name === name);
  const line = (name: string, key: string, storyId = a) => of(name, storyId)?.lines.find((l) => l.key === key)?.steps ?? [];
  const lastReply = (storyId = a): number => t.play.getState(t.world, storyId).lastNarratorId!;

  it("lists each change of a look newest first, with the words that showed it and the line they are in", async () => {
    await say("Walter now wears a wet oilskin.");
    const first = lastReply();
    await say("An hour passes.");
    await say("Walter now wears a dry jersey.");
    const second = lastReply();
    const steps = line("Walter Brask", "look");
    expect(steps.map((s) => s.text)).toEqual(["Wears a dry jersey.", "Wears a wet oilskin."]);
    expect(steps.map((s) => s.quote)).toEqual(["Walter now wears a dry jersey.", "Walter now wears a wet oilskin."]);
    // The message a step leads to is one of this story's own, and holds the words quoted.
    const mine = t.play.getState(t.world, a).messages;
    for (const s of steps) expect(mine.find((m) => m.id === s.messageId)?.text ?? "").toContain(s.quote);
    expect(steps.every((s) => s.scene === 1 && s.by === "tracker")).toBe(true);
    // The story's clock as it stood at each step.
    expect(steps.map((s) => s.when)).toEqual(["2026-03-03T20:40", "2026-03-03T19:40"]);
    expect(first).toBeLessThan(second);
    expect(of("Walter Brask")?.lines.map((l) => l.label)).toEqual(["Looks"]);
  });

  it("leaves out what someone is doing, which is over as soon as it is read", async () => {
    await say("Walter is busy with the fuse box.");
    expect(past().people).toEqual([]);
  });

  it("keeps who came and went, and a change made by hand with no line to go to", async () => {
    await say("Walter walks out.");
    await say("Walter walks in.");
    expect(line("Walter Brask", "here").map((s) => `${s.text}: ${s.quote}`)).toEqual(["Came in: Walter walks in.", "Left: Walter walks out."]);
    t.play.setTrackLine(t.world, a, { personId: id("Walter Brask"), line: "look", text: "Soaked to the skin." });
    expect(line("Walter Brask", "look")).toMatchObject([{ text: "Soaked to the skin.", by: "hand", quote: "" }]);
  });

  it("does not count a reading the tracker set aside because the line was fixed by hand, nor words that only say again what stood", async () => {
    await say("Walter now wears a wet oilskin.");
    t.play.setTrackLock(t.world, a, { what: "look", personId: id("Walter Brask"), locked: true });
    await say("Walter now wears a dry jersey.");
    expect(line("Walter Brask", "look").map((s) => s.text)).toEqual(["Wears a wet oilskin."]);
    t.play.setTrackLock(t.world, a, { what: "look", personId: id("Walter Brask"), locked: false });
    await say("Walter now wears a wet oilskin.");
    expect(line("Walter Brask", "look").map((s) => s.text)).toEqual(["Wears a wet oilskin."]);
  });

  it("counts a line carried into the next scene as no change, and lets go of a fixed line that was not carried", async () => {
    const walter = id("Walter Brask");
    await say("Walter now wears a wet oilskin.");
    // The same evening: the look goes along, and going along is no step.
    t.play.endScene(t.world, a, { scene: { place: "The end of the row", storyTime: "2026-03-03T22:00", weather: "" }, castIds: [id("Nine Coins"), walter] });
    await t.play.settled(t.world, a);
    expect(line("Walter Brask", "look").map((s) => `${s.scene}: ${s.text}`)).toEqual(["1: Wears a wet oilskin."]);
    // Fixed by hand, then a new day: the look is not carried, so nothing holds the next reading back.
    t.play.setTrackLock(t.world, a, { what: "look", personId: walter, locked: true });
    t.play.endScene(t.world, a, { scene: { place: "The kitchen at home", storyTime: "2026-03-04T08:00", weather: "" }, castIds: [id("Nine Coins"), walter] });
    await t.play.settled(t.world, a);
    await say("Walter now wears a dry jersey.");
    expect(line("Walter Brask", "look").map((s) => `${s.scene}: ${s.text}`)).toEqual(["3: Wears a dry jersey.", "1: Wears a wet oilskin."]);
  });

  it("shows how a place was left by this story, and the fields of your own", async () => {
    setOwnFields(t.world, [
      { name: "Moon", about: "scene", hint: "The phase of the moon." },
      { name: "Wounds", about: "person", hint: "Injuries that show." },
    ]);
    await say("This place is now front window broken.");
    await say("This place is now front window boarded up.");
    expect(past().places).toMatchObject([{ name: "The kitchen at home", steps: [{ text: "front window boarded up" }, { text: "front window broken", quote: "This place is now front window broken." }] }]);
    await say("The moon is now waning. Walter's wounds is now a split lip.");
    await say("The moon is now dark.");
    expect(past().scene.map((l) => `${l.label}: ${l.steps.map((s) => s.text).join(" < ")}`)).toEqual(["Moon: dark < waning"]);
    expect(of("Walter Brask")?.lines.map((l) => `${l.label}: ${l.steps.map((s) => s.text).join(" < ")}`)).toEqual(["Wounds: a split lip"]);
  });

  it("takes a step back with its reply when the turn is undone", async () => {
    await say("Walter now wears a wet oilskin.");
    await say("Walter now wears a dry jersey.");
    t.play.undo(t.world, a);
    expect(line("Walter Brask", "look").map((s) => s.text)).toEqual(["Wears a wet oilskin."]);
    t.play.undo(t.world, a);
    expect(past().people).toEqual([]);
  });

  it("holds nothing of another story of the world, not even how that story left a place this one is in", async () => {
    const b = t.play.createStory(t.world, {
      title: "The other story",
      playerId: id("Callum Reyes"),
      scene: { place: "The kitchen at home", storyTime: "2026-03-02T10:00", weather: "" },
      castIds: [id("Dawn Reyes"), id("Walter Brask")],
      opening: "Callum is out and about.",
    });
    await t.play.settled(t.world, b);
    await say("Walter now wears a borrowed coat. Dawn now wears a red scarf. This place is now back door kicked in.", b);
    // The other story has its own past.
    expect(line("Walter Brask", "look", b).map((s) => s.text)).toEqual(["Wears a borrowed coat."]);
    expect(past(b).places.map((p) => p.name)).toEqual(["The kitchen at home"]);
    // This one has read none of those lines, so none of it is here.
    expect(past()).toEqual({ people: [], places: [], scene: [] });
    await say("Walter now wears a wet oilskin.");
    const mine = new Set(t.play.getState(t.world, a).messages.map((m) => m.id));
    const all = past();
    expect(all.people.map((p) => p.name)).toEqual(["Walter Brask"]);
    expect(all.places).toEqual([]);
    for (const p of all.people) for (const l of p.lines) for (const s of l.steps) expect(mine.has(s.messageId!)).toBe(true);
  });

  it("has no past at all for a story nobody may read yet", async () => {
    const b = t.play.createStory(t.world, {
      title: "The other story",
      playerId: id("Callum Reyes"),
      scene: { place: "Hollin's corner shop", storyTime: "2026-03-05T10:00", weather: "" },
      castIds: [id("Dawn Reyes")],
      opening: "Callum is out and about.",
    });
    await t.play.settled(t.world, b);
    await say("Dawn now wears a red scarf.", b);
    expect(line("Dawn Reyes", "look", b)).toHaveLength(1);
    t.world.setStorySealed(b, true);
    await say("Dawn now wears a black veil. This place is now shutters torn off.", b);
    expect(past(b)).toEqual({ people: [], places: [], scene: [] });
    expect(t.world.track.past(b)).toEqual({ lines: [], here: [] });
  });

  it("leaves out someone who was deleted, and a place taken off the list, and has them back when they are put back", async () => {
    await say("We go to Hollin's corner shop. Walter now wears a wet oilskin. This place is now shutters torn off.");
    const walter = id("Walter Brask");
    t.world.setDeleted("people", walter, true);
    expect(past().people).toEqual([]);
    t.world.setDeleted("people", walter, false);
    expect(past().people.map((p) => p.name)).toEqual(["Walter Brask"]);
    const shop = t.world.listPlaces().find((p) => p.name === "Hollin's corner shop")!;
    t.world.setDeleted("places", shop.id, true);
    expect(past().places).toEqual([]);
    t.world.setDeleted("places", shop.id, false);
    expect(past().places.map((p) => p.name)).toEqual(["Hollin's corner shop"]);
  });

  it("is switched off to begin with, and the address gives nothing until it is switched on", async () => {
    const api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    const ask = async (): Promise<TrackHistory> => (await api.request(`/api/worlds/${t.world.id}/stories/${a}/track/history`)).json() as Promise<TrackHistory>;
    await say("Walter now wears a wet oilskin.");
    expect(t.app.getTracker().history).toBe(false);
    expect(await ask()).toEqual({ on: false, people: [], places: [], scene: [] });
    const put = (body: unknown) => api.request("/api/tracker", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    await put({ ...t.app.getTracker(), history: true });
    const on = await ask();
    expect(on.on).toBe(true);
    expect(on.people.map((p) => p.name)).toEqual(["Walter Brask"]);
    // A page that knows nothing of the switch leaves it as it is.
    const { history: _left, ...older } = t.app.getTracker();
    await put(older);
    expect(t.app.getTracker().history).toBe(true);
    expect((await api.request(`/api/worlds/${t.world.id}/stories/999/track/history`)).status).toBe(404);
  });

  it("asks no AI anything", async () => {
    await say("Walter now wears a wet oilskin. This place is now front window broken.");
    const before = standinHeard.length;
    past();
    past();
    expect(standinHeard.length).toBe(before);
  });
});
