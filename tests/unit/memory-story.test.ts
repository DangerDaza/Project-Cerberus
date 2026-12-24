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
});
