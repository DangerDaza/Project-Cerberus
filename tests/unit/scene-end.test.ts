// The end of a scene: when it is offered, and what is said once it has ended.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spanWords } from "../../src/shared/time.ts";
import type { PlayState } from "../../src/shared/types.ts";
import { newsFor, storyArea } from "../../src/server/rules/happenings.ts";
import { addPlot } from "../../src/server/rules/plots.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const WHAT = "The brickyard at the end of town flooded and was shut.";

describe("the end of a scene", () => {
  let t: TestApp;
  let a: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    a = await startStory(t);
  });
  afterEach(() => t.cleanup());

  const state = (): PlayState => t.play.getState(t.world, a);
  const set = (now: { place?: string; storyTime?: string }): void => {
    const s = state().scene;
    t.play.updateScene(t.world, a, { place: s.place, storyTime: s.storyTime, weather: s.weather, ...now });
  };
  const end = async (storyTime: string, place = "The kitchen at home"): Promise<void> => {
    t.play.endScene(t.world, a, { scene: { place, storyTime, weather: "" }, castIds: [] });
    await t.play.settled(t.world, a);
  };
  const plot = (sealed: boolean): number =>
    addPlot(
      t.world,
      { title: "The brickyard", who: "The river", wants: "in", where: "The kitchen at home", starts: "2026-03-05T06:00", steps: [{ what: WHAT, afterDays: 0, size: "small", seen: "open" }] },
      { sealed },
    );

  it("is not offered for going somewhere, nor for hours of one day", () => {
    set({ place: "Hollin's corner shop" });
    expect(state().moved).toBeNull();
    set({ place: "Hollin's corner shop, on the way home", storyTime: "2026-03-03T23:50" });
    expect(state().moved).toBeNull();
    // Past midnight, but the same evening.
    set({ storyTime: "2026-03-04T00:30" });
    expect(state().moved).toBeNull();
  });

  it("is offered on another day, and after \"Not yet\" only when one more has come", () => {
    set({ storyTime: "2026-03-04T07:00" });
    expect(state().moved).toEqual({ from: "Tuesday 3 March 2026, 7:40 pm", to: "Wednesday 4 March 2026, 7:00 am" });
    t.play.stayInScene(t.world, a);
    expect(state().moved).toBeNull();
    set({ place: "Hollin's corner shop", storyTime: "2026-03-04T22:00" });
    expect(state().moved).toBeNull();
    set({ storyTime: "2026-03-05T08:00" });
    expect(state().moved).not.toBeNull();
  });

  it("is not held back in the next scene by a \"Not yet\" in this one", async () => {
    set({ storyTime: "2026-03-04T07:00" });
    t.play.stayInScene(t.world, a);
    await end("2026-03-04T08:00");
    expect(state().moved).toBeNull();
    t.play.send(t.world, a, { text: "I wait.", note: "" });
    await t.play.settled(t.world, a);
    set({ storyTime: "2026-03-05T08:00" });
    expect(state().moved).not.toBeNull();
  });

  it("says what it did until the new scene has a reply, and Undo takes that back", async () => {
    expect(state().sinceScene).toBeNull();
    plot(false);
    await end("2026-03-05T19:40");
    expect(state().sinceScene).toMatchObject({ hours: 48, turned: [], news: [{ what: WHAT }], moreNews: 0 });
    t.play.undo(t.world, a);
    expect(state().sinceScene).toBeNull();
    await end("2026-03-05T19:40");
    t.play.send(t.world, a, { text: "I wait.", note: "" });
    await t.play.settled(t.world, a);
    expect(state().sinceScene).toBeNull();
  });

  it("says the same when something sealed has moved as when nothing has", async () => {
    await end("2026-03-05T19:40");
    const nothing = state().sinceScene;
    t.play.undo(t.world, a);
    plot(true);
    await end("2026-03-05T19:40");
    expect(newsFor(t.world, a, null, { facts: [], recentText: "" }).text).toContain(WHAT);
    expect(state().sinceScene).toEqual(nothing);
    expect(JSON.stringify(state())).not.toContain("brickyard");
  });

  it("keeps a story in its part of the world on a street that is on no list", () => {
    const places = t.world.listPlaces();
    const home = storyArea(t.world, a, places);
    t.world.createPlace({ name: "Kiln Square", description: "", area: "Dunbury" });
    set({ place: "Potter's Rise" });
    expect(storyArea(t.world, a, t.world.listPlaces())).toBe(home);
    set({ place: "Kiln Square" });
    set({ place: "Potter's Rise, outside a shop" });
    expect(storyArea(t.world, a, t.world.listPlaces())).toBe("dunbury");
  });

  it("puts a length of time in words", () => {
    expect([0.5, 1, 5.6, 25, 71].map(spanWords)).toEqual(["less than an hour", "about an hour", "about 6 hours", "about a day", "about 3 days"]);
  });
});
