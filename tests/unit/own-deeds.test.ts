// The same person can be played in two stories of one world. What they were
// there for in one is never news to them in the other: memory carries it,
// because they know it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { buildNotesPrompt, checkNotes, type NotesInput, type RawNotes } from "../../src/server/memory/notetaker.ts";
import { changesView, happeningEntries, waitingChanges } from "../../src/server/rules/happenings.ts";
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

  describe("once it is spoken of here", () => {
    const AGAIN = "Sam painted the door of Hollin's corner shop green this morning.";
    const listed = (): string[] => happeningEntries(t.world.rules.all).map((h) => h.body.what);

    it("does not happen a second time", async () => {
      await say(b, `For all to see: ${PAINTED}`);
      await say(a, `For all to see: ${AGAIN}`);
      expect(listed()).toEqual([PAINTED]);
      // The note is still taken: this story did show them saying so.
      expect(t.world.memory.listFacts().map((f) => f.text)).toContain(AGAIN);
    });

    it("does not either when it was news here, and has been told", async () => {
      const c = await another("Callum Reyes", { place: "The end of the row", storyTime: "2026-03-03T11:00" });
      await say(c, `For all to see: ${PAINTED}`);
      expect(await say(a, "Sam puts the kettle on.")).toContain(PAINTED);
      await say(a, `For all to see: ${AGAIN}`);
      expect(listed()).toEqual([PAINTED]);
    });

    it("asks nobody about a big change twice", async () => {
      await say(b, `For all to see, and it is a big change: ${BURNED}`);
      await nextScene(a, "The kitchen at home", "2026-03-04T08:00");
      t.play.answerChange(t.world, a, t.play.changes(t.world, a).waiting[0]!.id, "let", "");
      await say(a, "For all to see, and it is a big change: Hollin's corner shop burned down to the ground in the night.");
      const c = await another("Callum Reyes", { place: "The end of the row", storyTime: "2026-03-05T11:00" });
      await nextScene(c, "The end of the row", "2026-03-06T11:00");
      expect(waitingChanges(t.world, c)).toBe(0);
    });

    it("is something new when nobody here could know of it, or when it is set later than this", async () => {
      // Shown by a story with nobody in it who is here, and out of reach.
      t.world.createPlace({ name: "The harbour at Osaka", description: "", area: "Japan" });
      const c = await another("Callum Reyes", { place: "The harbour at Osaka", storyTime: "2026-03-03T11:00" });
      await say(c, "For all to see: The ferry lost its bell.");
      await say(a, "For all to see: The ferry lost its bell in the fog.");
      expect(listed()).toEqual(["The ferry lost its bell.", "The ferry lost its bell in the fog."]);
      await nextScene(b, "The end of the row", "2026-03-09T10:00");
      await say(b, `For all to see: ${PAINTED}`);
      await say(a, `For all to see: ${AGAIN}`);
      expect(listed()).toContain(AGAIN);
    });

    it("puts nothing on the world's page when it was shown by a story nobody may read yet", async () => {
      t.world.setStorySealed(b, true);
      await say(b, `For all to see: ${PAINTED}`);
      await say(a, `For all to see: ${AGAIN}`);
      expect(happeningEntries(t.world.rules.open)).toEqual([]);
      expect(everywhereOnScreen()).not.toContain(PAINTED);
    });
  });

  describe("counts from when they came to know it", () => {
    const BEGAN = "2026-03-03T09:00";
    /** As when the note-taker gives the day a thing began, which is before the scene that showed it. */
    const beganEarlier = (): void => {
      const note = t.world.memory.listFacts().find((f) => f.text === PAINTED)!;
      t.world.memory.updateFact(note.id, { ...note, since: BEGAN });
      const line = happeningEntries(t.world.rules.all).find((h) => h.body.what === PAINTED)!;
      t.world.rules.all.setBody(line.id, { ...line.body, when: BEGAN });
    };
    const remembered = (): string => /<memory>[^]*<\/memory>/.exec(handed())?.[0] ?? "";

    it("what they found out on the 9th is news on the 5th, and no memory of theirs", async () => {
      await nextScene(b, "The end of the row", "2026-03-09T10:00");
      await say(b, `For all to see: ${PAINTED}`);
      beganEarlier();
      await nextScene(a, "The kitchen at home", "2026-03-05T08:00");
      await say(a, "Sam asks about Hollin's corner shop.");
      expect(handed()).toContain(`- New, as the talk of this part of the world: ${PAINTED}`);
      expect(remembered()).not.toContain(PAINTED);
      // By the 9th they know it.
      await nextScene(a, "The kitchen at home", "2026-03-09T18:00");
      await say(a, "Sam asks about Hollin's corner shop.");
      expect(remembered()).toContain(PAINTED);
    });

    it("goes by the clock as it stood with the reply that showed it, when time went by inside the scene", async () => {
      await say(b, `For all to see: ${PAINTED}`);
      await say(b, "Six days go by.");
      expect(t.world.currentScene(b)!.storyTime).toBe("2026-03-09T09:00");
      await say(a, "Sam asks about Hollin's corner shop.");
      expect(handed()).not.toContain("<news>");
      expect(remembered()).toContain(PAINTED);
    });

    it("believes a note whose day was put right by hand", async () => {
      await nextScene(b, "The end of the row", "2026-03-09T10:00");
      await say(b, `For all to see: ${PAINTED}`);
      const note = t.world.memory.listFacts().find((f) => f.text === PAINTED)!;
      t.world.memory.updateFact(note.id, { ...note, since: "2026-03-01T09:00" });
      await say(a, "Sam asks about Hollin's corner shop.");
      expect(remembered()).toContain(PAINTED);
      expect(handed()).not.toContain("<news>");
    });
  });
});

describe("telling apart what is told again and what is new", () => {
  const FIRE = { what: "The mill at Harrow Weir burned down.", who: "", where: "The mill at Harrow Weir" };
  const DOOR = { what: PAINTED, who: "Sam Calloway", where: "Hollin's corner shop" };
  const passage = (text: string): NotesInput => ({
    people: [
      { id: 1, name: "Sam Calloway" },
      { id: 2, name: "Callum Reyes" },
      { id: 3, name: "Ned Ropewalk" },
      { id: 4, name: "Piet Oduya" },
    ],
    places: [],
    playerId: 1,
    presentIds: [1, 2],
    scene: { seq: 1, place: "The kitchen at home", storyTime: "2026-03-04T20:00" },
    onRecord: [],
    passage: [{ kind: "narrator", messageId: 1, text }],
  });
  const read = (text: string, on: typeof FIRE): { happened: string; rejected: number } => {
    const raw: RawNotes = { notes: [{ text, quote: text, knows: "present", happened: "open", outside: text }], ended: [], learned: [], over: [], body: [], moved: [], settled: [], said: [], found: [], doubt: [], heard: [] };
    const out = checkNotes(raw, { ...passage(text), elsewhere: [on] });
    return { happened: out.notes[0]!.happened, rejected: out.rejected.length };
  };

  it("is done by code alone: the note-taker is not sent what it is compared with", () => {
    const input = passage("Sam puts the kettle on.");
    expect(buildNotesPrompt({ ...input, elsewhere: [FIRE, DOOR] })).toEqual(buildNotesPrompt(input));
  });

  it.each([
    ["The mill at Harrow Weir burned down last night.", FIRE],
    ["Sam told Callum that the mill at Harrow Weir burned down.", FIRE],
    ["The mill at Harrow Weir burned down three days ago.", FIRE],
    ["The mill at Harrow Weir burned nearly a couple of weeks ago.", FIRE],
    ["Ned Ropewalk was shot by Callum Reyes at Harrow Weir.", { what: "Callum Reyes shot Ned Ropewalk at Harrow Weir.", who: "Callum Reyes, Ned Ropewalk", where: "Harrow Weir" }],
    ["Sam painted Hollin's door green.", DOOR],
    ["The door of Hollin's corner shop has been painted green.", DOOR],
    ["Callum heard that Sam Calloway painted the door of Hollin's corner shop green yesterday.", DOOR],
  ])("told again: %s", (text, on) => {
    // It is dropped from the list and from nowhere else, and nothing says why.
    expect(read(text, on)).toEqual({ happened: "", rejected: 0 });
  });

  it.each([
    ["The mill at Harrow Weir has been rebuilt since it burned down.", FIRE],
    ["Old Tom Pike died when the mill at Harrow Weir burned down.", FIRE],
    ["The bakery at Harrow Weir burned down.", FIRE],
    ["Harrow Weir burned down.", FIRE],
    ["Piet Oduya burned in the mill at Harrow Weir.", FIRE],
    ["Callum Reyes shot Piet Oduya dead on the bridge at Harrow Weir.", { what: "Callum Reyes shot Ned Ropewalk dead on the bridge at Harrow Weir.", who: "Callum Reyes, Ned Ropewalk", where: "Harrow Weir" }],
    ["Ned Ropewalk shot Callum Reyes at Harrow Weir.", { what: "Callum Reyes shot Ned Ropewalk at Harrow Weir.", who: "Callum Reyes, Ned Ropewalk", where: "Harrow Weir" }],
    ["Ned Ropewalk and Piet Oduya drowned in the lock at Harrow Weir.", { what: "Ned Ropewalk drowned in the lock at Harrow Weir.", who: "Ned Ropewalk", where: "Harrow Weir" }],
    ["Ned Ropewalk burned down the mill at Harrow Weir.", { what: "Ned Ropewalk threatened to burn down the mill at Harrow Weir.", who: "Ned Ropewalk", where: "Harrow Weir" }],
    ["The mill at Harrow Weir burned down.", { what: "The mill at Harrow Weir almost burned down.", who: "", where: "Harrow Weir" }],
    ["Ten men drowned when the ferry sank below the lock.", { what: "Two men drowned when the ferry sank below the lock.", who: "", where: "Harrow Weir" }],
    ["The council closed the old stone bridge at Harrow Weir to carts.", { what: "The council opened the old stone bridge at Harrow Weir to carts.", who: "", where: "Harrow Weir" }],
    ["The toll at Harrow Weir has gone down.", { what: "The toll at Harrow Weir has gone up.", who: "", where: "Harrow Weir" }],
    ["The mill at Harrow Weir burned down and killed two men.", FIRE],
    ["The last ferry at Harrow Weir sank.", { what: "The ferry at Harrow Weir sank.", who: "", where: "Harrow Weir" }],
    ["Sam painted the green door of Hollin's corner shop red.", DOOR],
    ["Sam painted the door of the schoolhouse green.", DOOR],
    ["Callum Reyes painted the door of Hollin's corner shop green.", DOOR],
    ["Sam painted the door of Hollin's corner shop green again.", DOOR],
    ["The ferry at Harrow Weir is no longer closed.", { what: "The ferry at Harrow Weir is closed.", who: "", where: "Harrow Weir" }],
    ["Piet Oduya isn't missing.", { what: "Piet Oduya is missing.", who: "Piet Oduya", where: "" }],
  ])("new: %s", (text, on) => {
    expect(read(text, on).happened).toBe("open");
  });
});
