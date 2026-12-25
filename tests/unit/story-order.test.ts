// Two rules for stories of one world that touch the same person. What a
// screen says goes by what the stories that may be read have shown, and what
// a later story did to someone has not happened yet in an earlier one.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { countedConditions } from "../../src/server/rulebook/light.ts";
import { countsAt, listConditions } from "../../src/server/rules/conditions.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

const CRANE = "The great crane fell across the quay.";
const CRANE_NED = "The great crane fell on Ned Ropewalk at the quay.";
const OSAKA = "The harbour at Osaka";
const ROW = "The end of the row";
const HOME = "The kitchen at home";

describe("stories of one world that touch the same person", () => {
  let t: TestApp;
  /** The story that is played on: Sam at home, from the evening of 3 March. */
  let a: number;
  beforeEach(async () => {
    t = makeTestApp();
    t.connect({});
    a = await startStory(t);
    t.world.createPerson({ name: "Ned Ropewalk", role: "cast", summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" });
    t.world.createPlace({ name: OSAKA, description: "", area: "Japan" });
    standinHeard.length = 0;
  });
  afterEach(() => t.cleanup());

  const id = (name: string): number => personId(t.world, name);
  async function another(player: string, place: string, storyTime: string, opts: { cast?: string[]; sealed?: boolean; title?: string } = {}): Promise<number> {
    const storyId = t.play.createStory(t.world, {
      title: opts.title ?? "The other story",
      playerId: id(player),
      scene: { place, storyTime, weather: "" },
      castIds: (opts.cast ?? []).map(id),
      opening: `${player} is out and about.`,
    });
    if (opts.sealed) t.world.setStorySealed(storyId, true);
    await t.play.settled(t.world, storyId);
    return storyId;
  }
  const say = async (storyId: number, text: string): Promise<void> => {
    t.play.send(t.world, storyId, { text, note: "" });
    await t.play.settled(t.world, storyId);
  };
  const nextScene = async (storyId: number, place: string, storyTime: string, cast: string[] = []): Promise<void> => {
    t.play.endScene(t.world, storyId, { scene: { place, storyTime, weather: "" }, castIds: cast.map(id) });
    await t.play.settled(t.world, storyId);
  };
  /** What the narrator was handed for the newest reply. */
  const handed = (): string => standinHeard.filter((h) => h.job === "The narrator's rules").at(-1)!.last;
  /** What the screen shows of what was sent for the newest reply of a story. */
  const shown = (storyId: number): string => {
    const last = t.play.getState(t.world, storyId).messages.filter((m) => m.role === "narrator").at(-1)!;
    return t.play.promptView(t.world, storyId, last.id, last.variant!.id).messages.flatMap((m) => m.parts.map((p) => p.text)).join("\n");
  };
  const page = (storyId: number) => t.play.changes(t.world, storyId);
  const chips = (storyId: number, name: string): string[] =>
    t.play
      .getState(t.world, storyId)
      .conditions.filter((c) => c.personId === id(name))
      .map((c) => `${c.name}: ${c.target}`);

  describe("a question about a big change, and the page of what has moved", () => {
    /** A story nobody may read yet, by the water in Osaka, with these people in it. */
    const away = (cast: string[]): Promise<number> => another("Callum Reyes", OSAKA, "2026-03-03T10:00", { cast, sealed: true });
    const PLAIN = "It could find its way to Sam Calloway.";

    it("is asked as before, in words the open stories can account for", async () => {
      const b = await away(["Sam Calloway", "Ned Ropewalk"]);
      await say(b, "Ned Ropewalk mends nets by the water.");
      await say(b, `For all to see, and it is a big change: ${CRANE_NED}`);
      await nextScene(a, HOME, "2026-03-10T08:00");
      expect(page(a).waiting).toMatchObject([{ what: CRANE_NED, hears: PLAIN, cause: "It happened in another story of this world.", touches: ["A quiet night", "Another story in this world"] }]);
      // And it still comes once it is let through.
      t.play.answerChange(t.world, a, page(a).waiting[0]!.id, "let", "");
      await say(a, "Sam thinks about Ned Ropewalk and the crane.");
      expect(handed()).toContain(CRANE_NED);
    });

    it("is asked in the same words when only those who were there saw it", async () => {
      const b = await away(["Sam Calloway"]);
      await say(b, `Seen only by those here, and it is a big change: ${CRANE}`);
      await nextScene(a, HOME, "2026-03-10T08:00");
      expect(page(a).waiting).toMatchObject([{ what: CRANE, hears: PLAIN }]);
    });

    it("still says how it would be heard when anyone could work that out", async () => {
      const b = await another("Callum Reyes", ROW, "2026-03-03T10:00", { cast: ["Sam Calloway"], sealed: true });
      await say(b, "For all to see, and it is a big change: The low wall was destroyed.");
      await nextScene(a, HOME, "2026-03-04T08:00");
      expect(page(a).waiting[0]!.hears).toBe("It would be the talk of the place Sam Calloway is in, within hours.");
    });

    it("still says that word would be sent about someone they know from a story that may be read", async () => {
      await nextScene(a, HOME, "2026-03-03T20:00", ["Ned Ropewalk"]);
      const b = await away(["Ned Ropewalk"]);
      await say(b, `For all to see, and it is a big change: ${CRANE_NED}`);
      await nextScene(a, HOME, "2026-03-10T08:00");
      expect(page(a).waiting[0]!.hears).toContain("Word would be sent to Sam Calloway, because it is about someone they know.");
    });

    it("still says that someone who was there could tell them, when that story may be read", async () => {
      await nextScene(a, HOME, "2026-03-03T20:00", ["Ned Ropewalk"]);
      const b = await another("Callum Reyes", OSAKA, "2026-03-03T10:00", { cast: ["Ned Ropewalk"] });
      await say(b, `Seen only by those here, and it is a big change: ${CRANE}`);
      await nextScene(a, HOME, "2026-03-10T08:00");
      expect(page(a).waiting[0]!.hears).toBe("Sam Calloway could hear it from someone who was there.");
    });

    it("names another story you play only when what may be read says it touches it", async () => {
      await another("Dawn Reyes", HOME, "2026-03-10T08:00", { title: "Dawn's morning" });
      const b = await away(["Sam Calloway", "Dawn Reyes"]);
      await say(b, `Seen only by those here, and it is a big change: ${CRANE}`);
      await nextScene(a, HOME, "2026-03-10T08:00");
      expect(page(a).waiting[0]!.touches).toEqual(["A quiet night", "Another story in this world"]);
      // One in plain sight for that story too is named, as before.
      const near = await another("Nine Coins", ROW, "2026-03-03T10:00", { sealed: true });
      await say(near, "For all to see, and it is a big change: The low wall was destroyed.");
      await nextScene(a, HOME, "2026-03-11T08:00");
      expect(page(a).waiting.find((w) => w.what.includes("low wall"))!.touches).toContain("Dawn's morning");
    });

    it("lists a line on the page when the open stories account for it, or once the story has told it", async () => {
      const b = await away(["Sam Calloway", "Ned Ropewalk"]);
      await say(b, "Ned Ropewalk mends nets by the water.");
      const BOAT = "Ned Ropewalk lost the boat.";
      t.play.addHappening(t.world, { what: BOAT, who: "Ned Ropewalk", where: OSAKA, when: "2026-03-03T12:00", size: "small", seen: "open", wide: false, cause: "" });
      await nextScene(a, HOME, "2026-03-10T08:00");
      expect(page(a).moved).toEqual([]);
      // The narrator is handed it as before. This one fails, so the story has not told it.
      t.connect({ model: "stand-in-fails" });
      await say(a, "Sam reads the post.");
      expect(handed()).toContain(`- New, as word sent to Sam Calloway, the way it would come in life: ${BOAT}`);
      expect(shown(a)).not.toContain(BOAT);
      expect(page(a).moved).toEqual([]);
      t.connect({});
      await say(a, "Sam reads the post again.");
      expect(page(a).moved).toMatchObject([{ what: BOAT, how: "as the story told it", told: true }]);
      // Known to them now, and nobody has to wonder how.
      await say(a, "Sam thinks about Ned Ropewalk.");
      expect(shown(a)).toContain(`- Known to Sam Calloway already: ${BOAT}`);
    });
  });

  describe("what a later story did to someone", () => {
    const WRIST = "a broken wrist";
    beforeEach(async () => {
      const june = await another("Sam Calloway", ROW, "2026-06-09T10:00", { cast: ["Ned Ropewalk"] });
      await say(june, `Sam Calloway is now hurt: ${WRIST}.`);
      await say(june, "Ned Ropewalk is now exhausted.");
      expect(chips(june, "Sam Calloway")).toEqual([`Hurt: ${WRIST}`]);
    });

    it("does not bind them, show on them or count for a roll in an earlier one", async () => {
      await nextScene(a, HOME, "2026-03-04T08:00", ["Ned Ropewalk"]);
      await say(a, "Sam puts the kettle on for Ned.");
      expect(handed()).not.toContain("<conditions>");
      expect(shown(a)).not.toContain(WRIST);
      expect(chips(a, "Sam Calloway")).toEqual([]);
      expect(chips(a, "Ned Ropewalk")).toEqual([]);
      expect(countedConditions(t.world, a, id("Sam Calloway"))).toEqual([]);
    });

    it("does, once the clock of that story has come to it", async () => {
      await nextScene(a, HOME, "2026-06-10T08:00", ["Ned Ropewalk"]);
      await say(a, "Sam puts the kettle on for Ned.");
      expect(handed()).toContain(WRIST);
      expect(chips(a, "Sam Calloway")).toEqual([`Hurt: ${WRIST}`]);
      expect(chips(a, "Ned Ropewalk")).toHaveLength(1);
      expect(countedConditions(t.world, a, id("Sam Calloway")).map((c) => c.name)).toEqual(["Hurt"]);
    });

    it("cannot be ended by the earlier one, and does not stand in the way of a hurt of its own", async () => {
      await say(a, "Sam Calloway is no longer hurt.");
      expect(listConditions(t.world.rules.open, { personId: id("Sam Calloway") })).toHaveLength(1);
      await say(a, "Sam Calloway is now hurt: a burned hand.");
      expect(t.play.getState(t.world, a).notes.rejected).toEqual([]);
      expect(chips(a, "Sam Calloway")).toEqual(["Hurt: a burned hand"]);
      await say(a, "Sam puts the kettle on.");
      expect(handed()).toContain("a burned hand");
      expect(handed()).not.toContain(WRIST);
      // It is over in the earlier one without touching the later one's.
      await say(a, "Sam Calloway is no longer hurt.");
      expect(chips(a, "Sam Calloway")).toEqual([]);
      expect(listConditions(t.world.rules.open, { personId: id("Sam Calloway") }).map((c) => c.target)).toEqual([WRIST]);
    });
  });

  it("carries what an earlier story did to someone into a later one, as before", async () => {
    await say(a, "Sam Calloway is now hurt: a burned hand.");
    const june = await another("Sam Calloway", ROW, "2026-06-09T10:00");
    await say(june, "Sam looks at the wall.");
    expect(handed()).toContain("a burned hand");
    expect(chips(june, "Sam Calloway")).toEqual(["Hurt: a burned hand"]);
  });

  it("notes a hurt that the open story shows, whatever a story nobody may read yet has done", async () => {
    const b = await another("Callum Reyes", ROW, "2026-03-03T10:00", { cast: ["Sam Calloway"], sealed: true });
    await say(b, "Sam Calloway is now hurt: a cut knee.");
    await say(a, "Sam Calloway is now hurt: a burned hand.");
    expect(t.play.getState(t.world, a).notes.rejected).toEqual([]);
    expect(chips(a, "Sam Calloway")).toEqual(["Hurt: a burned hand"]);
  });

  it("holds back only what another story showed, and only by a date it can count with", () => {
    const c = { origin: "notes" as const, storyId: 2, since: "2026-06-09T10:00" };
    expect(countsAt(c, 1, "2026-03-04T08:00")).toBe(false);
    expect(countsAt(c, 1, "2026-06-09T10:00")).toBe(true);
    expect(countsAt(c, 2, "2026-03-04T08:00")).toBe(true);
    expect(countsAt({ ...c, storyId: null }, 1, "2026-03-04T08:00")).toBe(true);
    expect(countsAt({ ...c, origin: "player" }, 1, "2026-03-04T08:00")).toBe(true);
    expect(countsAt({ ...c, since: "early summer" }, 1, "2026-03-04T08:00")).toBe(true);
    expect(countsAt(c, 1, "one morning in March")).toBe(true);
  });
});
