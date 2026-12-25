// The same person can be played in two stories of one world. What they were
// there for in one is never news to them in the other: memory carries it,
// because they know it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { changesView, waitingChanges } from "../../src/server/rules/happenings.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const PAINTED = "Sam Calloway painted the door of Hollin's corner shop green.";
const BURNED = "Hollin's corner shop burned down in the night.";

describe("what the player's character was there for in another story", () => {
  let t: TestApp;
  /** The story that is played on: Sam at home, from the evening of 3 March. */
  let a: number;
  /** Another story of the same world, with Sam played in it too, that morning. */
  let b: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    a = await startStory(t);
    b = await another("Sam Calloway", { place: "The end of the row", storyTime: "2026-03-03T10:00" });
    standinHeard.length = 0;
  });
  afterEach(() => t.cleanup());

  const id = (name: string): number => personId(t.world, name);
  async function another(player: string, scene: { place: string; storyTime: string }, cast: string[] = []): Promise<number> {
    const storyId = t.play.createStory(t.world, {
      title: "The other story",
      playerId: id(player),
      scene: { ...scene, weather: "" },
      castIds: cast.map(id),
      opening: `${player} is out and about.`,
    });
    await t.play.settled(t.world, storyId);
    return storyId;
  }
  const say = async (storyId: number, text: string): Promise<string> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
    return t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!.text;
  };
  const nextScene = async (storyId: number, place: string, storyTime: string, cast: string[] = []): Promise<void> => {
    t.play.endScene(t.world, storyId, { scene: { place, storyTime, weather: "" }, castIds: cast.map(id) });
    await t.play.settled(t.world, storyId);
  };
  /** What the narrator was handed for the newest reply. */
  const handed = (): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.last;
  const shown = (storyId: number): string => {
    const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    const view = t.play.promptView(t.world, storyId, last.id, last.variant!.id);
    return view.messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
  };
  const everywhereOnScreen = (): string => JSON.stringify([shown(a), t.play.changes(t.world, a), t.play.moves(t.world), t.play.getState(t.world, a)]);

  it("is never told to them as news: they know it, and memory says so", async () => {
    await say(b, `For all to see: ${PAINTED}`);
    const reply = await say(a, "Sam puts the kettle on.");
    expect(handed()).not.toContain("<news>");
    expect(reply).not.toContain("Word reaches you");
    expect(handed()).toMatch(/<memory>[^]*painted the door of Hollin's corner shop green\. \([^\n]*From another story in this world, "The other story"\./);
    // Nor as something that has reached them, on the page that lists it.
    expect(changesView(t.world, a).moved).toEqual([]);
    // And it never comes later either.
    await say(a, "Sam asks about Hollin's corner shop.");
    expect(handed()).not.toContain("<news>");
  });

  it("is still news to someone else who is played in that world", async () => {
    await say(b, `For all to see: ${PAINTED}`);
    const c = await another("Callum Reyes", { place: "The kitchen at home", storyTime: "2026-03-03T20:00" });
    await say(c, "Callum looks out at the yard.");
    const everHanded = standinHeard.filter((h) => h.job === "The narrator's rules" && h.all.includes("Callum Reyes (the player)")).map((h) => h.last);
    expect(everHanded.join("\n")).toContain(`- New, as the talk of this part of the world: ${PAINTED}`);
  });

  it("is not theirs when it happened without them", async () => {
    // Callum's story, with no Sam in it.
    const c = await another("Callum Reyes", { place: "The end of the row", storyTime: "2026-03-03T11:00" });
    await say(c, `For all to see: ${PAINTED}`);
    await say(a, "Sam puts the kettle on.");
    expect(handed()).toContain(`- New, as the talk of this part of the world: ${PAINTED}`);
  });

  it("counts them as there when they stood by in a story someone else is played in", async () => {
    const c = await another("Callum Reyes", { place: "The end of the row", storyTime: "2026-03-03T11:00" }, ["Sam Calloway"]);
    await say(c, `For all to see: ${PAINTED}`);
    await say(a, "Sam puts the kettle on.");
    expect(handed()).not.toContain("<news>");
    expect(handed()).toContain(PAINTED);
  });

  it("reaches them as news again once someone has corrected the note to say they did not know", async () => {
    await say(b, `For all to see: ${PAINTED}`);
    const note = t.world.memory.listFacts().find((f) => f.text === PAINTED)!;
    t.world.memory.updateFact(note.id, { ...note, knowerIds: [] });
    await say(a, "Sam puts the kettle on.");
    expect(handed()).toContain(`- New, as the talk of this part of the world: ${PAINTED}`);
  });

  describe("in a story set later", () => {
    beforeEach(async () => {
      await nextScene(b, "The end of the row", "2026-03-09T10:00");
    });

    it("does not reach the earlier one by any road", async () => {
      await say(b, `For all to see: ${PAINTED}`);
      await say(a, "Sam asks about Hollin's corner shop and its door.");
      expect(handed()).not.toContain(PAINTED);
      expect(changesView(t.world, a).moved).toEqual([]);
    });

    it("does not reach it through a note that gives its time in words, or one that is pinned", async () => {
      await say(b, `For all to see: ${PAINTED}`);
      const note = t.world.memory.listFacts().find((f) => f.text === PAINTED)!;
      t.world.memory.updateFact(note.id, { ...note, since: "just after breakfast", pinned: true });
      await say(a, "Sam asks about Hollin's corner shop and its door.");
      expect(handed()).not.toContain(PAINTED);
      // Once the clock has come to it, they know it.
      await nextScene(a, "The kitchen at home", "2026-03-10T08:00");
      await say(a, "Sam asks about Hollin's corner shop and its door.");
      expect(handed()).toContain(PAINTED);
      expect(handed()).not.toContain("<news>");
    });

    it("raises no question there about a big change either, until the clock has come to it", async () => {
      await say(b, `For all to see, and it is a big change: ${BURNED}`);
      await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
      expect(waitingChanges(t.world, a)).toBe(0);
      await nextScene(a, "The kitchen at home", "2026-03-10T08:00");
      expect(waitingChanges(t.world, a)).toBe(1);
    });
  });

  it("still asks before a big change counts here, and says they were there", async () => {
    await say(b, `For all to see, and it is a big change: ${BURNED}`);
    await say(a, "Sam walks past Hollin's corner shop.");
    expect(handed()).not.toContain(BURNED);
    await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
    const [ask] = t.play.changes(t.world, a).waiting;
    expect(ask).toMatchObject({ what: BURNED, hears: "Sam Calloway was there when it happened." });
    t.play.answerChange(t.world, a, ask!.id, "let", "");
    const reply = await say(a, "Sam thinks about Hollin's corner shop.");
    expect(reply).not.toContain("Word reaches you");
    expect(handed()).not.toContain("<news>");
    expect(handed()).toContain(BURNED);
  });

  it("asks about one they were there for however far away it was, or they could never remember it", async () => {
    t.world.createPlace({ name: "The harbour at Osaka", description: "", area: "Japan" });
    const FELL = "The great crane fell across the quay.";
    await nextScene(b, "The harbour at Osaka", "2026-03-03T12:00");
    await say(b, `For all to see, and it is a big change: ${FELL}`);
    await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
    expect(t.play.changes(t.world, a).waiting).toMatchObject([{ what: FELL, hears: "Sam Calloway was there when it happened." }]);
  });

  describe("in a story nobody may read yet", () => {
    beforeEach(() => {
      t.world.setStorySealed(b, true);
    });

    it("is no news, and no screen says that there was anything", async () => {
      await say(b, `For all to see: ${PAINTED}`);
      const reply = await say(a, "Sam puts the kettle on.");
      expect(handed()).not.toContain("<news>");
      expect(reply).not.toContain("Word reaches you");
      const screens = everywhereOnScreen();
      expect(screens).not.toContain("painted the door");
      expect(screens).not.toContain("The other story");
      expect(screens).not.toContain("was there");
    });

    it("has its big changes asked about in the words used when they were not there", async () => {
      await say(b, `For all to see, and it is a big change: ${BURNED}`);
      await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
      const [ask] = t.play.changes(t.world, a).waiting;
      expect(ask!.cause).toBe("It happened in another story of this world.");
      expect(ask!.hears).toBe("It would be the talk of the place Sam Calloway is in, within hours.");
      expect(everywhereOnScreen()).not.toContain("was there when it happened");
    });

    it("raises no question that would not have been raised without them there", async () => {
      t.world.createPlace({ name: "The harbour at Osaka", description: "", area: "Japan" });
      await nextScene(b, "The harbour at Osaka", "2026-03-03T12:00");
      await say(b, "For all to see, and it is a big change: The great crane fell across the quay.");
      await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
      expect(waitingChanges(t.world, a)).toBe(0);
    });
  });
});
