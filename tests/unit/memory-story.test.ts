// The long memory test: a scripted story plants 50 facts over seven scenes,
// then asks about each of them over three more.
//
// With the scripted stand-in there is no AI to answer the questions, so this
// measures the part that code decides: whether each planted fact is in front
// of the narrator at the moment it is asked about. Whether a real narrator then
// answers correctly is measured on a PC with `npm run memory-test`.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { playScript, type ScriptReport, type StoryScript } from "../../src/server/tools/scripted.ts";
import { recordAbout, toMark } from "../../src/server/tools/replay.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/memory-story.json", import.meta.url), "utf8")) as StoryScript;

let t: TestApp;
let report: ScriptReport;

beforeAll(async () => {
  t = makeTestApp();
  t.connect({});
  report = await playScript(t.play, t.worlds, script, { standIn: true });
}, 120_000);
afterAll(() => t.cleanup());

describe("a long story with 50 planted facts", () => {
  it("asks about 50 different facts", () => {
    expect(report.asks).toHaveLength(50);
    expect(new Set(report.asks.map((a) => a.id)).size).toBe(50);
  });

  it("puts at least 45 of the 50 in front of the narrator when they are asked about", () => {
    const missing = report.asks.filter((a) => a.reached === "missing").map((a) => `${a.id}: ${a.question}`);
    // The plan asks for 45. All 50 came back when this was written, so the bar sits
    // a little above the plan's, and a slide shows up before it matters.
    expect(missing.length, `not in front of the narrator:\n${missing.join("\n")}`).toBeLessThanOrEqual(2);
    // Most of them have to come back from the notes, not from text that was still on the page.
    expect(report.asks.filter((a) => a.reached === "memory").length).toBeGreaterThanOrEqual(40);
  });

  it("brings back every death and every date", () => {
    const lost = report.asks.filter((a) => a.kind !== "other" && a.reached === "missing").map((a) => a.id);
    expect(lost).toEqual([]);
    expect(report.asks.filter((a) => a.kind === "death")).toHaveLength(2);
    expect(report.asks.filter((a) => a.kind === "date").length).toBeGreaterThanOrEqual(10);
  });

  it("marks a fact as ended when the story replaces it", () => {
    expect(report.replacedEnded).toEqual({ f19: true, f51a: true });
  });

  it("keeps only notes that quote words really in their message", () => {
    expect(report.notesOnRecord).toBeGreaterThanOrEqual(50);
    expect(report.badQuotes).toEqual([]);
    expect(report.noteFailures).toBe(0);
  });

  it("takes a reply's notes back on undo, and gives back what they had ended", () => {
    expect(report.undo).toEqual({ notesGone: true, endingBack: true, restored: true });
  });

  // A real narrator moves the story on between a fact and the question about
  // it. Whoever marks the answer has to be shown that, or a right answer is
  // called wrong.
  it("can show the marker what the record held about a fact when it was asked about", () => {
    const world = t.worlds.get(report.worldId)!;
    const van = recordAbout(world, script, "f51");
    // The first place the van was parked, and that it had ended before the question.
    const old = van.find((l) => l.startsWith("My van is parked on Mill Lane."));
    expect(old, van.join("\n")).toBeDefined();
    expect(old).toContain("[ended before the question:");
    // And where it is now, which had not ended.
    expect(van).toContain("My van is parked behind the chapel.");
    expect(van.length).toBeLessThanOrEqual(12);

    // A fact nothing happened to: its own note, and nothing marked as ended.
    const rent = recordAbout(world, script, "f03");
    expect(rent.some((l) => l.includes("28th"))).toBe(true);
    expect(rent.some((l) => l.includes("[ended"))).toBe(false);

    const shown = toMark(script.facts.f51!.plant, { question: script.facts.f51!.ask!, reply: "Behind the chapel.", record: van });
    expect(shown).toContain("Fact, as first established: My van is parked behind the chapel.");
    expect(shown).toContain("What the story's record held about this when the question was asked:\n- ");
    // With nothing on record the marker is shown no empty heading.
    expect(toMark("A fact.", { question: "A question?", reply: "A reply." })).not.toContain("record");
  });
});
