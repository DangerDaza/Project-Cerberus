// The tracker, reading replies late: those written while it was switched off,
// or at a moment its AI gave no answer, or in a story older than the tracker.
//
// The scripted stand-in reads for it, so every change below is one the
// player's own sentence says outright. What is tested is what reading late
// must not break: the story's order, what was set by hand since, Undo, and a
// scene whose facts were changed before any record of that was kept.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { bringChatIn } from "../../src/server/chatimport.ts";
import { sceneNow } from "../../src/server/rules/tracker.ts";
import { TRACKER_RULES_LABEL } from "../../src/server/rules/tracker-reader.ts";
import { CHAT_LIMITS, readChatFile } from "../../src/shared/stchat.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("replies the tracker has not read", () => {
  let t: TestApp;
  let a: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    a = await startStory(t, ["Nine Coins", "Walter Brask"]);
  });
  afterEach(() => t.cleanup());

  const say = async (text: string): Promise<void> => {
    t.play.send(t.world, a, { text, note: "" });
    await t.play.settled(t.world, a);
  };
  const tracker = (over: Partial<ReturnType<TestApp["app"]["getTracker"]>>): void => t.app.setTracker({ ...t.app.getTracker(), ...over });
  const scene = () => t.play.getState(t.world, a).scene;
  const behind = () => t.play.getState(t.world, a).now!.behind;
  const present = (): string[] =>
    t.play
      .getState(t.world, a)
      .cast.filter((c) => c.present)
      .map((c) => t.world.getPerson(c.personId)!.name);
  const asked = (): number => standinHeard.filter((h) => h.job === TRACKER_RULES_LABEL).length;
  const catchUp = async (): Promise<void> => {
    t.play.readBehind(t.world, a);
    await t.play.settled(t.world, a);
  };

  it("has nothing unread in a story it has read all along", async () => {
    await say("An hour passes.");
    expect(behind()).toEqual({ unread: 0, reading: null, said: "" });
    const before = asked();
    await catchUp();
    expect(asked()).toBe(before);
  });

  it("counts the replies written while it was switched off, and reads them when asked", async () => {
    tracker({ enabled: false });
    await say("20 minutes pass.");
    await say("We go to Hollin's corner shop. An hour passes. Walter walks out.");
    tracker({ enabled: true });
    expect(scene()).toMatchObject({ place: "The kitchen at home", storyTime: "2026-03-03T19:40" });
    expect(behind()).toEqual({ unread: 2, reading: null, said: "" });

    const before = asked();
    await catchUp();
    expect(asked()).toBe(before + 2);
    expect(scene()).toMatchObject({ place: "Hollin's corner shop", storyTime: "2026-03-03T21:00" });
    expect(present()).not.toContain("Walter Brask");
    expect(behind()).toEqual({ unread: 0, reading: null, said: "" });
    // The newest of them is the newest reply, and its reading is shown like any other.
    expect(sceneNow(t.world, a)!.read.changes.map((c) => c.text)).toContain("Left the scene.");
  });

  it("reads them oldest first, each from how things stood before it", async () => {
    tracker({ enabled: false });
    await say("An hour passes. Walter walks out.");
    await say("The next morning comes. Walter walks in.");
    await say("5 minutes pass. Walter is busy with the fuse box.");
    tracker({ enabled: true });
    await catchUp();
    expect(scene().storyTime).toBe("2026-03-04T07:05");
    expect(present()).toContain("Walter Brask");
    const walter = sceneNow(t.world, a)!.people.find((p) => p.name === "Walter Brask")!;
    expect(walter.lines.doing?.text).toBe("Busy with the fuse box.");
  });

  it("lays a late reading where it belongs, so what was set by hand since still stands", async () => {
    tracker({ enabled: false });
    await say("We go to Hollin's corner shop. An hour passes.");
    tracker({ enabled: true });
    // By hand, with that reply on the screen: the place only.
    t.play.updateScene(t.world, a, { place: "The end of the row", storyTime: scene().storyTime, weather: scene().weather });
    await say("5 minutes pass.");
    expect(scene()).toMatchObject({ place: "The end of the row", storyTime: "2026-03-03T19:45" });

    await catchUp();
    // The hour that reply showed is counted in where it went by. The place set after it stands.
    expect(scene()).toMatchObject({ place: "The end of the row", storyTime: "2026-03-03T20:45" });
  });

  it("takes a late reading back with its reply, like any reading", async () => {
    tracker({ enabled: false });
    await say("An hour passes. The weather turns to sleet.");
    tracker({ enabled: true });
    await catchUp();
    expect(scene()).toMatchObject({ storyTime: "2026-03-03T20:40", weather: "sleet" });
    t.play.undo(t.world, a);
    expect(scene()).toMatchObject({ storyTime: "2026-03-03T19:40", weather: "Rain" });
    expect(behind().unread).toBe(0);
  });

  it("lets the story go on while it reads, and loses neither", async () => {
    tracker({ enabled: false });
    await say("20 minutes pass.");
    await say("An hour passes.");
    tracker({ enabled: true });
    t.play.readBehind(t.world, a);
    expect(behind().reading).toEqual({ of: 2, done: 0 });
    // A new reply, written before the reading is through.
    await say("5 minutes pass. We go to Hollin's corner shop.");
    expect(scene()).toMatchObject({ place: "Hollin's corner shop", storyTime: "2026-03-03T21:05" });
    expect(behind()).toEqual({ unread: 0, reading: null, said: "" });
  });

  it("stops when asked and keeps what it had read, and carries on when asked again", async () => {
    tracker({ enabled: false });
    await say("20 minutes pass.");
    await say("An hour passes.");
    tracker({ enabled: true });
    t.play.readBehind(t.world, a);
    t.play.stopReadingBehind(t.world, a);
    expect(behind().reading).toBeNull();
    await t.play.settled(t.world, a);
    expect(behind()).toEqual({ unread: 2, reading: null, said: "" });
    expect(scene().storyTime).toBe("2026-03-03T19:40");

    await catchUp();
    expect(scene().storyTime).toBe("2026-03-03T21:00");
    expect(behind().unread).toBe(0);
  });

  it("reads a reply its AI gave no answer for, once the AI answers again", async () => {
    tracker({ model: "stand-in-fails" });
    await say("An hour passes.");
    // The notes are in. Only the tracker's reading is missing.
    expect(t.play.getState(t.world, a).notes.state).toBe("done");
    expect(behind().unread).toBe(1);
    expect(scene().storyTime).toBe("2026-03-03T19:40");

    // Still no answer: it says so, and the reply stays unread.
    await catchUp();
    expect(behind().unread).toBe(1);
    expect(behind().said).toContain("One reply could not be read");

    tracker({ model: "" });
    await catchUp();
    expect(behind()).toEqual({ unread: 0, reading: null, said: "" });
    expect(scene().storyTime).toBe("2026-03-03T20:40");
  });

  it("gives up after three replies running with no answer, and does not ask for the rest", async () => {
    tracker({ enabled: false });
    for (let i = 0; i < 5; i++) await say("5 minutes pass.");
    tracker({ enabled: true, model: "stand-in-fails" });
    const before = asked();
    await catchUp();
    expect(behind().unread).toBe(5);
    expect(behind().said).toContain("three times running");
    // Each reply is tried twice, as in play: three replies, six asks, and no more.
    expect(asked() - before).toBeLessThanOrEqual(6);
    expect(scene().storyTime).toBe("2026-03-03T19:40");
  });

  it("holds a fact that was changed in the scene before any record of that was kept", async () => {
    tracker({ enabled: false });
    await say("We go to Hollin's corner shop. An hour passes.");
    // As an older version of the app did it: the scene's own row is changed and nothing else is written.
    const row = t.world.rawScene(scene().id)!;
    t.world.updateScene(row.id, { place: row.place, storyTime: "2026-03-03T22:00", weather: row.weather });
    tracker({ enabled: true });
    expect(scene().storyTime).toBe("2026-03-03T22:00");

    await catchUp();
    // Nothing says when the clock was set, so the hour from earlier in the scene is not counted on top of it.
    // The place was never touched, and follows what the story showed.
    expect(scene()).toMatchObject({ place: "Hollin's corner shop", storyTime: "2026-03-03T22:00" });
    // From here on the clock moves with the story again.
    await say("5 minutes pass.");
    expect(scene().storyTime).toBe("2026-03-03T22:05");
  });

  it("refuses in plain words while the tracker is switched off", async () => {
    tracker({ enabled: false });
    await say("An hour passes.");
    expect(() => t.play.readBehind(t.world, a)).toThrow("switched off");
  });

  it("counts nothing for a reply that has no notes, because a reading belongs to its reply's notes", async () => {
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), enabled: false });
    await say("An hour passes.");
    t.app.setNoteTaker({ ...t.app.getNoteTaker(), enabled: true });
    expect(behind().unread).toBe(0);
    expect(personId(t.world, "Walter Brask")).toBeGreaterThan(0);
  });
});

describe("a chat that was brought in", () => {
  let t: TestApp;
  afterEach(() => t.cleanup());

  // A made-up chat of two exchanges, as SillyTavern saves one: a header, then a line for each thing said.
  const line = (name: string, isUser: boolean, mes: string): Record<string, unknown> => ({ name, is_user: isUser, is_system: false, send_date: "November 2, 2026 7:41pm", mes, extra: {} });
  const CHAT = `${[
    { user_name: "Hanne Lund", character_name: "Piet Oduya", create_date: "2026-11-02@19h40m12s", chat_metadata: {} },
    line("Piet Oduya", false, "The stove is lit when you come in."),
    line("Hanne Lund", true, "An hour passes."),
    line("Piet Oduya", false, "The kettle has boiled dry."),
    line("Hanne Lund", true, "The weather turns to sleet."),
    line("Piet Oduya", false, "It rattles on the glass."),
  ]
    .map((r) => JSON.stringify(r))
    .join("\n")}\n`;

  it("is read by the tracker when asked, once its old lines have their notes, and not before", async () => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    const read = readChatFile(CHAT);
    if (!read.ok) throw new Error(read.why);
    const { storyId } = bringChatIn(t.world, read.chat, {
      title: "The stove",
      playerId: null,
      playerName: "Hanne Lund",
      place: "The back room",
      storyTime: "1811-05-14T08:20",
      weather: "Rain",
      quotesAreTheirs: true,
      perScene: CHAT_LIMITS.perScene.usual,
    });
    const now = () => t.play.getState(t.world, storyId);
    const asked = (): number => standinHeard.filter((h) => h.job === TRACKER_RULES_LABEL).length;

    // A reading belongs to the notes of its reply, and a chat arrives with none: nothing is counted yet.
    expect(now().now!.behind.unread).toBe(0);

    // Reading the old lines into memory takes their notes and nothing else: the tracker is not asked.
    t.play.notes.catchUp(t.world, storyId);
    await t.play.notes.settled(t.world, storyId);
    expect(asked()).toBe(0);
    const unread = now().now!.behind.unread;
    expect(unread).toBeGreaterThanOrEqual(2);
    expect(now().scene).toMatchObject({ storyTime: "1811-05-14T08:20", weather: "Rain" });

    // Asked, the tracker reads them in the story's order, once each.
    t.play.readBehind(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect(asked()).toBe(unread);
    expect(now().now!.behind).toEqual({ unread: 0, reading: null, said: "" });
    expect(now().scene).toMatchObject({ storyTime: "1811-05-14T09:20", weather: "sleet" });
  });
});
