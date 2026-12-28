// The time of a world, which the app works out and never asks for.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addHours, FIRST_DAY, formatStoryTime, hoursBetween, isLater, startingAt, weekdayOf } from "../../src/shared/time.ts";
import { addPlot } from "../../src/server/rules/plots.ts";
import { newStoryClock, nextSceneClock, worldStands } from "../../src/server/rules/worldclock.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

describe("days that are only counted", () => {
  it("reads as Day 1 and on, never as a year", () => {
    expect(formatStoryTime(FIRST_DAY)).toBe("Day 1, 9:00 am");
    expect(formatStoryTime(FIRST_DAY, { short: true })).toBe("Day 1, 9:00 am");
    expect(formatStoryTime(addHours(FIRST_DAY, 15))).toBe("Day 2, 12:00 am");
    expect(formatStoryTime(addHours(FIRST_DAY, 24 * 400))).toBe("Day 401, 9:00 am");
    expect(formatStoryTime(addHours(FIRST_DAY, 24).slice(0, 10))).toBe("Day 2");
  });

  it("counts back past the first day, and still sorts", () => {
    const before = addHours(FIRST_DAY, -24);
    expect(formatStoryTime(before)).toBe("Day 0, 9:00 am");
    expect(isLater(FIRST_DAY, before)).toBe(true);
    expect(hoursBetween(before, FIRST_DAY)).toBe(24);
    expect(addHours(before, 24)).toBe(FIRST_DAY);
  });

  it("leaves real dates as they were, early years too", () => {
    expect(formatStoryTime("2026-03-03T19:40")).toBe("Tuesday 3 March 2026, 7:40 pm");
    expect(addHours("0412-10-21T17:30", 24)).toBe("0412-10-22T17:30");
    expect(addHours("0050-01-31T10:00", 24)).toBe("0050-02-01T10:00");
    expect(weekdayOf("2026-03-03")).toBe(2);
  });
});

describe("the hour an opening names", () => {
  const at = "2026-03-03T10:00";
  it("is the next such hour", () => {
    expect(startingAt(at, "Late at night in the taproom.")).toBe("2026-03-03T21:00");
    expect(startingAt(at, "It is dawn, and the gate is shut.")).toBe("2026-03-04T06:00");
    expect(startingAt(at, "Midnight.")).toBe("2026-03-04T00:00");
  });
  it("changes nothing when it is some other time than now, or none", () => {
    for (const line of ["", "They meet at the gate.", "She was paid off this morning.", "The night before, someone broke in.", "The end of the night shift."]) expect(startingAt(at, line)).toBe(at);
  });
  it("leaves a clock kept in words alone", () => {
    expect(startingAt("The third night of the siege", "At dawn.")).toBe("The third night of the siege");
  });
});

describe("where a world stands", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
  });
  afterEach(() => t.cleanup());

  const begin = async (storyTime: string): Promise<number> => {
    const id = t.play.createStory(t.world, { title: "Another", playerId: personId(t.world, "Sam Calloway"), scene: { place: "The yard", storyTime, weather: "" }, castIds: [], opening: "" });
    await t.play.settled(t.world, id);
    return id;
  };

  it("a new story starts where the furthest one stands, and what is written is dated by the one played last", async () => {
    await startStory(t);
    await begin("2026-04-01T08:00");
    const last = await begin("2026-03-10T08:00");
    t.world.db.run("UPDATE stories SET last_played_at = '2999-01-01T00:00:00.000Z' WHERE id = ?", last);
    expect(newStoryClock(t.world)).toBe("2026-04-01T08:00");
    expect(worldStands(t.world)).toBe("2026-03-10T08:00");
  });

  it("a sealed story's clock is not used", async () => {
    await startStory(t);
    const sealed = await begin("2026-09-01T08:00");
    t.world.db.run("UPDATE stories SET sealed = 1 WHERE id = ?", sealed);
    expect(newStoryClock(t.world)).toBe("2026-03-03T19:40");
  });

  it("with no story it goes by the record, then by the plots, then counts from Day 1", () => {
    t.world.setMeta("suggested_story", "");
    expect(newStoryClock(t.world)).toBe(FIRST_DAY);
    addPlot(t.world, { title: "The brickyard", who: "The river", wants: "in", where: "The yard", starts: "1953-11-02T09:00", steps: [{ what: "It floods.", afterDays: 1, size: "small", seen: "open" }] });
    expect(newStoryClock(t.world)).toBe("1953-11-02T09:00");
    t.play.addHappening(t.world, { what: "The mill burned", who: "The miller", where: "The yard", when: "1953-11-05T09:00", size: "small", seen: "open", wide: false, cause: "" });
    expect(newStoryClock(t.world)).toBe("1953-11-06T09:00");
  });

  it("what is written into a world with no dates has happened by the time its first story starts", () => {
    t.world.setMeta("suggested_story", "");
    for (const what of ["The mill burned", "The bridge fell"]) t.play.addHappening(t.world, { what, who: "The miller", where: "The yard", when: addHours(worldStands(t.world), -24), size: "small", seen: "open", wide: false, cause: "" });
    expect(newStoryClock(t.world)).toBe(FIRST_DAY);
  });

  it("the next scene goes on from the clock, and is a new morning when nothing moves it", async () => {
    const a = await startStory(t);
    expect(nextSceneClock(t.world, a, true)).toBe("2026-03-03T19:40");
    expect(nextSceneClock(t.world, a, false)).toBe("2026-03-04T08:00");
    const words = await begin("The third night of the siege");
    expect(nextSceneClock(t.world, words, false)).toBe("The third night of the siege");
    // A story from before, whose time was left empty, gets one with its next scene.
    const none = await begin("");
    expect(nextSceneClock(t.world, none, true)).toBe("2026-03-03T19:40");
  });
});
