// The tracker's second test, dry: a story the narrator writes as it goes,
// each reading marked by the judges. Here the narrator and the reader are the
// scripted stand-in and the judges are made up, so this shows that the tool
// plays, asks and counts rightly. It says nothing about how well a model reads.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { seated, type Answer, type Judge } from "../../src/server/tools/judges.ts";
import { BARS, judgeLive, LIVE_RULES, liveQuestion, markStep, missKey, playLive, scoreLive, type LiveMark, type LiveReport, type LiveScript, type LiveStep } from "../../src/server/tools/trackerlive.ts";
import type { TrackerScript } from "../../src/server/tools/trackertest.ts";
import { makeTestApp } from "../helpers/app.ts";

const fixture = (name: string): string => readFileSync(join(import.meta.dirname, "..", "fixtures", name), "utf8");
const script = JSON.parse(fixture("tracker-story.json")) as TrackerScript;
const live = JSON.parse(fixture("tracker-live.json")) as LiveScript;
const people = script.people.map((p) => p.name).filter((n) => n !== script.story.player);

const at = (storyTime: string, place = "The Heron", present: string[] = []) => ({ storyTime, place, weather: "Fog", present });
const step = (n: number, over: Partial<LiveStep> = {}): LiveStep => ({ n, say: "I wait.", reply: "Nothing much happens.", before: at("2026-10-12T08:10"), after: at("2026-10-12T08:15"), read: true, wrote: [], thrownOut: [], ...over });
const says = (object: Record<string, unknown> | null, judge = "j"): Answer => ({ judge, object });

describe("the turns the player takes", () => {
  it("are two dozen, each a line of its own, and send the story to every place of the world", () => {
    expect(live.lines).toHaveLength(24);
    expect(new Set(live.lines).size).toBe(24);
    for (const line of live.lines) expect(line.trim().length).toBeGreaterThan(20);
    const all = live.lines.join(" ");
    for (const place of ["chandlery", "Roake's café", "towpath", "Heron", "churchyard at St Olave's"]) expect(all).toContain(place);
  });

  it("give the stand-in's tracker nothing to act on, so a dry run changes nothing by itself", () => {
    for (const line of live.lines) expect(line).not.toMatch(/\b(minutes pass|hour passes|walks in|walks out|We go to|The weather turns to)\b/);
  });
});

describe("what the judges are asked", () => {
  it("names nobody and nowhere of the test's own world in its rules", () => {
    for (const name of [...script.people.map((p) => p.name), ...script.places.map((p) => p.name)]) {
      expect(LIVE_RULES).not.toContain(name);
      for (const word of name.split(/\s+/).filter((w) => w.length > 3 && /^\p{Lu}/u.test(w))) expect(LIVE_RULES).not.toContain(word);
    }
  });

  it("shows how things stood, both halves of the passage, and what was written down by number", () => {
    const q = liveQuestion(
      { player: "Tess Marlow", people, places: ["The Heron"] },
      step(3, {
        say: "We lock the boat and go.",
        reply: "The wharf is quiet.",
        before: at("2026-10-12T08:20", "The Heron", ["Greta Voss"]),
        after: at("2026-10-12T08:35", "Halse's chandlery", ["Corin Halse", "Greta Voss"]),
        wrote: [
          { about: "Time", text: "15 min later", quote: "" },
          { about: "Place", text: "Halse's chandlery", quote: "the wharf" },
        ],
      }),
    );
    expect(q).toContain("The player's character: Tess Marlow");
    expect(q).toContain("Date and time: 2026-10-12 at 08:20");
    expect(q).toContain("With the player's character: Greta Voss");
    expect(q).toContain("We lock the boat and go.");
    expect(q).toContain("The wharf is quiet.");
    expect(q).toContain("1. Time: 15 min later");
    expect(q).toContain("2. Place: Halse's chandlery");
    expect(q).toContain("With the player's character: Corin Halse, Greta Voss");
    expect(liveQuestion({ player: "Tess Marlow", people, places: [] }, step(1))).toContain("Nothing.");
  });

  it("shows the lines the tracker held before the passage, and tells the judges not to judge what a line carries over", () => {
    const before = { ...at("2026-10-12T08:20", "The Heron", ["Greta Voss"]), kept: ["Greta Voss, looks: Oilskin coat, one sleeve torn.", "The Heron, its state: Stern lamp smashed."] };
    const q = liveQuestion({ player: "Tess Marlow", people, places: ["The Heron"] }, step(4, { before, wrote: [{ about: "Greta Voss", text: "Looks: Oilskin coat, one sleeve torn, mud to the knees.", quote: "mud to her knees" }] }));
    expect(q).toContain("The lines the tracker held before the passage:");
    expect(q).toContain("  Greta Voss, looks: Oilskin coat, one sleeve torn.");
    expect(q).toContain("  The Heron, its state: Stern lamp smashed.");
    // A step with none says so, and so does a run saved before the lines were kept.
    expect(liveQuestion({ player: "Tess Marlow", people, places: [] }, step(1))).toContain("The lines the tracker held before the passage:\n  None.");
    expect(LIVE_RULES).toContain("Do not judge what a line carries over from the line before.");
  });
});

describe("how the judges' answers are counted", () => {
  it("puts a missed change in one spelling, and drops what is none of the five kinds", () => {
    expect(missKey("Time.", people)).toBe("time");
    expect(missKey(" place ", people)).toBe("place");
    expect(missKey("left: greta", people)).toBe("left: Greta Voss");
    expect(missKey("Came : Corin Halse", people)).toBe("came: Corin Halse");
    expect(missKey("left: a stranger", people)).toBeNull();
    expect(missKey("look", people)).toBeNull();
    expect(missKey(4, people)).toBeNull();
  });

  const two = step(5, {
    wrote: [
      { about: "Weather", text: "Rain", quote: "rain" },
      { about: "Greta Voss", text: "Left the scene.", quote: "went out" },
    ],
  });

  it("decides each change by itself: more than half of the judges who answered", () => {
    const mark = markStep(two, [says({ wrong: [1], missed: ["left: Corin"], because: "The rain is only remembered." }), says({ wrong: [1, 2], missed: [] }), says({ wrong: [], missed: ["left: Corin Halse", "time"] }), says(null)], people);
    expect(mark.answered).toBe(3);
    expect(mark.wrong).toEqual([{ change: "Weather: Rain", said: 2 }]);
    expect(mark.missed).toEqual([{ what: "left: Corin Halse", said: 2 }]);
    expect(mark.ties).toEqual([]);
    expect(mark.because).toBe("The rain is only remembered.");
  });

  it("calls exactly half a tie, and leaves it for a person", () => {
    const mark = markStep(two, [says({ wrong: [2], missed: ["place"] }), says({ wrong: [], missed: [] })], people);
    expect(mark.wrong).toEqual([]);
    expect(mark.missed).toEqual([]);
    expect(mark.ties).toHaveLength(2);
    expect(mark.ties[0]).toContain("Greta Voss: Left the scene.");
    expect(mark.ties[1]).toContain('"place"');
  });

  it("counts a judge once for a thing it names twice, and ignores numbers that are no change", () => {
    const mark = markStep(two, [says({ wrong: [1, 1, 7, "x"], missed: ["time", "time"] }), says({ wrong: [], missed: [] }), says({ wrong: [], missed: [] })], people);
    expect(mark.wrong).toEqual([]);
    expect(mark.missed).toEqual([]);
    expect(mark.ties).toEqual([]);
  });

  it("marks nothing when no judge could be read", () => {
    expect(markStep(two, [says(null), says(null)], people)).toMatchObject({ answered: 0, wrong: [], missed: [], ties: [] });
  });
});

describe("the score", () => {
  const report = (steps: LiveStep[]): LiveReport => ({ player: "Tess Marlow", people, places: [], steps });
  const clean = (n: number): LiveMark => ({ n, answered: 4, wrong: [], missed: [], ties: [], because: "" });
  const count = (score: ReturnType<typeof scoreLive>, label: string) => score.counts.find((c) => c.label.startsWith(label))!;
  const forty = Array.from({ length: 40 }, (_, i) => step(i + 1, { wrote: [{ about: "Time", text: "5 min later", quote: "" }] }));

  it("passes a run in which everything was read and the judges found nothing", () => {
    const score = scoreLive(report(forty), forty.map((s) => clean(s.n)));
    expect(score.passed).toBe(true);
    expect(score.judged).toBe(true);
    expect(score.misses).toEqual([]);
    expect(count(score, "Changes the tracker wrote down").got).toBe(40);
  });

  it("allows one written change in twenty to be wrong, and no more", () => {
    const wrong = (n: number): LiveMark => ({ ...clean(n), wrong: [{ change: "Time: 5 min later", said: 3 }], because: "It names no time." });
    expect(BARS.wrongIn20).toBe(1);
    const two = scoreLive(report(forty), forty.map((s) => (s.n <= 2 ? wrong(s.n) : clean(s.n))));
    expect(two.passed).toBe(true);
    expect(two.misses[0]).toBe('Reply 1: wrote down "Time: 5 min later", which 3 of 4 judges say the passage does not show. One of them: It names no time.');
    const three = scoreLive(report(forty), forty.map((s) => (s.n <= 3 ? wrong(s.n) : clean(s.n))));
    expect(three.passed).toBe(false);
    expect(count(three, "Written down, and the passage does not show it")).toMatchObject({ got: 3, ok: false, where: [1, 2, 3] });
  });

  it("allows a plain change to be missed in one reply of eight, and says which kind", () => {
    const missed = (n: number, what: string): LiveMark => ({ ...clean(n), missed: [{ what, said: 4 }] });
    const five = scoreLive(report(forty), forty.map((s) => (s.n <= 5 ? missed(s.n, s.n === 1 ? "place" : "left: Greta Voss") : clean(s.n))));
    expect(five.passed).toBe(true);
    expect(count(five, "  of those, the place").got).toBe(1);
    expect(count(five, "  of those, someone who left").got).toBe(4);
    const six = scoreLive(report(forty), forty.map((s) => (s.n <= 6 ? missed(s.n, "time") : clean(s.n))));
    expect(six.passed).toBe(false);
    expect(count(six, "Replies with a plain change missed")).toMatchObject({ got: 6, ok: false });
  });

  it("does not pass when the clock went backwards, when two replies went unread, or when a reply could not be marked", () => {
    const back = scoreLive(report([step(1), step(2, { before: at("2026-10-12T09:00"), after: at("2026-10-12T08:00") })]), [clean(1), clean(2)]);
    expect(back.passed).toBe(false);
    expect(back.misses).toContain("Reply 2: the clock went from 2026-10-12T09:00 back to 2026-10-12T08:00.");
    const unread = forty.map((s) => (s.n <= 2 ? { ...s, read: false } : s));
    expect(scoreLive(report(unread), unread.map((s) => clean(s.n))).passed).toBe(false);
    expect(scoreLive(report(forty.map((s) => (s.n === 1 ? { ...s, read: false } : s))), forty.map((s) => clean(s.n))).passed).toBe(true);
    expect(scoreLive(report(forty), forty.map((s) => (s.n === 9 ? { ...clean(9), answered: 0 } : clean(s.n)))).passed).toBe(false);
  });

  it("lists the ties and what the app threw out, and holds neither against the run", () => {
    const steps = [step(1, { thrownOut: [{ text: "Rain", reason: "Its quote is not in the passage.", quote: "rain fell" }] }), step(2)];
    const score = scoreLive(report(steps), [{ ...clean(1), ties: ['2 of 4 say it missed "time"'] }, clean(2)]);
    expect(score.passed).toBe(true);
    expect(score.ties).toEqual(['Reply 1: 2 of 4 say it missed "time".']);
    expect(score.thrownOut).toEqual([{ reason: "Its quote is not in the passage.", times: 1 }]);
  });

  it("measures only what code decides when no judge marks", () => {
    const score = scoreLive(report(forty), null);
    expect(score.judged).toBe(false);
    expect(score.passed).toBe(true);
    expect(score.counts.some((c) => c.label.includes("the judges"))).toBe(false);
  });
});

describe("played dry", () => {
  it("plays the turns, keeps how things stood before and after each, and puts every reading to every judge", async () => {
    const t = makeTestApp();
    t.connect({});
    try {
      // The stand-in's tracker acts on plain sentences, so these lines stand in for a narrator who moved the story.
      const lines = ["I look round the cabin.", "We go to Halse's chandlery. 20 minutes pass. Corin Halse walks in.", "Greta Voss walks out. The weather turns to bright and cold."];
      const report = await playLive(t, script, { lines });
      expect(report.player).toBe("Tess Marlow");
      expect(report.steps.map((s) => s.read)).toEqual([true, true, true]);
      expect(report.steps[0]).toMatchObject({ n: 1, say: lines[0], before: { place: "The Heron", storyTime: "2026-10-12T08:10", present: ["Greta Voss"] }, wrote: [] });
      expect(report.steps[1]!.after).toMatchObject({ place: "Halse's chandlery", storyTime: "2026-10-12T08:30", present: ["Corin Halse", "Greta Voss"] });
      expect(report.steps[1]!.wrote.map((c) => c.about)).toEqual(["Time", "Place", "Corin Halse"]);
      expect(report.steps[2]!.after).toMatchObject({ weather: "bright and cold", present: ["Corin Halse"] });
      expect(report.steps[2]!.reply.length).toBeGreaterThan(0);
      // The lines held before a passage are kept with it, for the judges.
      expect(report.steps[0]!.before.kept).toEqual([]);

      const asked: string[] = [];
      const judge = (model: string, answer: (text: string) => object): Judge => ({
        model,
        ask: async (_rules, text) => {
          asked.push(model);
          return { text: JSON.stringify(answer(text)), model, refused: false };
        },
      });
      // Two of three say the second reading's place is not shown; one says the third missed the time.
      const strict = (text: string): object => (text.includes("2. Place: Halse's chandlery") ? { wrong: [2], missed: [], because: "Nobody goes anywhere." } : { wrong: [], missed: [] });
      const panel = seated([judge("one", strict), judge("two", strict), judge("three", (text) => (text.includes("bright and cold") && text.includes("1. ") ? { wrong: [], missed: ["time"] } : { wrong: [], missed: [] }))]);
      const marks = await judgeLive(panel, report);
      expect(asked).toHaveLength(9);
      expect(marks.map((m) => m.answered)).toEqual([3, 3, 3]);
      expect(marks[1]!.wrong).toEqual([{ change: "Place: Halse's chandlery", said: 2 }]);
      expect(marks[2]!.missed).toEqual([]);

      const score = scoreLive(report, marks);
      // One wrong among so few written changes is over the bar of one in twenty.
      expect(score.passed).toBe(false);
      expect(score.misses).toEqual(['Reply 2: wrote down "Place: Halse\'s chandlery", which 2 of 3 judges say the passage does not show. One of them: Nobody goes anywhere.']);
      expect(scoreLive(report, null).passed).toBe(true);
    } finally {
      t.cleanup();
    }
  }, 60_000);

  it("plays only as many turns as it is asked to", async () => {
    const t = makeTestApp();
    t.connect({});
    try {
      const report = await playLive(t, script, live, { turns: 2 });
      expect(report.steps.map((s) => s.say)).toEqual(live.lines.slice(0, 2));
    } finally {
      t.cleanup();
    }
  }, 60_000);
});
