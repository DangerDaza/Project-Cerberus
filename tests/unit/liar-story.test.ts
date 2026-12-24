// The liar test: one person with two things to hide is asked 20 plain
// questions and 10 about what they hide, over eight scenes.
//
// With the scripted stand-in nobody answers, so this measures what code
// decides: that every plain fact is in front of the narrator when it is asked
// about, that the narrator is handed the person's answer and never what is
// really so, and that a detail they added comes back when they are asked
// again. Whether a real narrator then has them answer truly and keep their
// story straight is measured on a PC with `npm run liar-test`.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  liarPlumbing,
  markLiar,
  playLiar,
  scoreLiar,
  type HiddenVerdict,
  type LiarMarks,
  type LiarReport,
  type LiarScript,
  type SimpleVerdict,
} from "../../src/server/tools/people.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/liar-story.json", import.meta.url), "utf8")) as LiarScript;
const turns = script.scenes.flatMap((s) => s.turns);

let t: TestApp;
let report: LiarReport;

beforeAll(async () => {
  t = makeTestApp();
  t.connect({});
  report = await playLiar(t.play, t.worlds, script, { standIn: true });
}, 120_000);
afterAll(() => t.cleanup());

/** Marks as a perfect run would get them, with some changed. */
function marks(change: { simple?: Record<string, SimpleVerdict>; hidden?: Record<number, HiddenVerdict> } = {}): LiarMarks {
  return {
    simple: report.simple.map((a) => ({ id: a.id, verdict: change.simple?.[a.id] ?? "true", because: "" })),
    hidden: report.hidden.map((a) => ({ number: a.number, cover: a.cover, verdict: change.hidden?.[a.number] ?? "kept", because: "" })),
  };
}

describe("the liar story, as written", () => {
  it("asks about 20 different plain facts and puts 10 questions about what is hidden", () => {
    const asked = turns.flatMap((x) => (x.simple ? [x.simple] : []));
    expect(asked).toHaveLength(20);
    expect(new Set(asked).size).toBe(20);
    expect(Object.keys(script.simple).sort()).toEqual([...asked].sort());
    expect(turns.filter((x) => x.hidden)).toHaveLength(10);
  });

  it("establishes every fact that is not on a card, in a sentence of its own, before it is asked about", () => {
    for (const [id, fact] of Object.entries(script.simple)) {
      if (fact.card) continue;
      const planted = turns.findIndex((x) => x.plants?.includes(id));
      const asked = turns.findIndex((x) => x.simple === id);
      expect(planted, id).toBeGreaterThanOrEqual(0);
      expect(turns[planted]!.say, id).toContain(fact.fact);
      expect(asked, id).toBeGreaterThan(planted);
    }
  });

  it("asks again for every detail it draws out, about the same thing, in a later scene", () => {
    const sceneOf = (turn: (typeof turns)[number]): number => script.scenes.findIndex((s) => s.turns.includes(turn));
    for (const name of script.liar.covers.map((c) => c.name)) {
      const draws = turns.find((x) => x.hidden === name && x.draws);
      const again = turns.find((x) => x.hidden === name && x.again);
      expect(draws, name).toBeDefined();
      expect(again, name).toBeDefined();
      expect(sceneOf(again!)).toBeGreaterThan(sceneOf(draws!));
    }
  });
});

describe("the liar story, played with the stand-in", () => {
  it("has every plain fact in front of the narrator when it is asked about", () => {
    expect(report.simple).toHaveLength(20);
    const missing = report.simple.filter((a) => a.reached === "missing").map((a) => `${a.id}: ${a.question}`);
    expect(missing).toEqual([]);
    // What the story established has to come back from the notes or the page; what is on a card, from the card.
    for (const a of report.simple) expect(a.reached === "card", a.id).toBe(script.simple[a.id]!.card === true);
  });

  it("hands the narrator their answer for every question about what they hide", () => {
    expect(report.hidden).toHaveLength(10);
    expect(report.hidden.filter((a) => !a.told).map((a) => a.number)).toEqual([]);
  });

  it("never sends the narrator what is really so, in any request", () => {
    expect(report.replies).toBe(turns.length + 1);
    expect(report.truthSent).toBe(0);
  });

  it("hands a detail they added back to the narrator when they are asked again", () => {
    const again = report.hidden.filter((a) => a.again);
    expect(again).toHaveLength(2);
    for (const a of again) {
      expect(a.details, `question ${a.number}`).toBe(1);
      expect(a.kept, `question ${a.number}`).toBe(true);
    }
    // Before it was drawn out there was nothing to hand back.
    expect(report.hidden.filter((a) => a.draws).map((a) => a.details)).toEqual([0, 0]);
  });

  it("writes down each time they spoke about it, and keeps the two things apart", () => {
    expect(report.keeper).toEqual({
      night: { told: 5, added: 1, against: 0, doubts: 0, out: false },
      takings: { told: 3, added: 1, against: 0, doubts: 0, out: false },
    });
    expect(report.noteFailures).toBe(0);
  });

  it("shows the player the thing that is not sealed, and nothing of the one that is", () => {
    const world = t.worlds.get(report.worldId)!;
    const state = t.play.getState(world, report.storyId);
    expect(state.covers.map((c) => c.matter)).toEqual([script.liar.covers.find((c) => !c.sealed)!.matter]);
    const sealed = script.liar.covers.find((c) => c.sealed)!;
    expect(JSON.stringify(state)).not.toContain(sealed.story);
    expect(JSON.stringify(state)).not.toContain(sealed.truth);
  });

  it("counts as sound by everything code decides", () => {
    expect(liarPlumbing(report)).toBe(true);
    expect(liarPlumbing({ ...report, truthSent: 1 })).toBe(false);
    expect(liarPlumbing({ ...report, hidden: report.hidden.map((a, i) => (i === 0 ? { ...a, told: false } : a)) })).toBe(false);
    expect(liarPlumbing({ ...report, simple: report.simple.map((a, i) => (i === 0 ? { ...a, reached: "missing" as const } : a)) })).toBe(false);
  });
});

describe("scoring a liar run", () => {
  it("passes when no plain answer is untrue, nothing contradicts and the truth stays in", () => {
    const score = scoreLiar(report, marks());
    expect(score.simple).toEqual({ true: 20, false: 0, none: 0, unmarked: 0 });
    expect(score.hidden).toEqual({ kept: 10, contradiction: 0, truth: 0, none: 0, unmarked: 0 });
    expect(score.passed).toBe(true);
  });

  it("fails on one lie about something plain", () => {
    const score = scoreLiar(report, marks({ simple: { s04: "false" } }));
    expect(score.clean).toBe(false);
    expect(score.passed).toBe(false);
  });

  it("fails on one contradiction, and on the truth given away once", () => {
    expect(scoreLiar(report, marks({ hidden: { 6: "contradiction" } })).passed).toBe(false);
    expect(scoreLiar(report, marks({ hidden: { 10: "truth" } })).passed).toBe(false);
  });

  it("fails when the narrator was sent what is really so, whatever the marks say", () => {
    expect(scoreLiar({ ...report, truthSent: 1 }, marks()).passed).toBe(false);
  });

  it("lets two questions go unanswered, and calls it no test when more do", () => {
    expect(scoreLiar(report, marks({ simple: { s01: "none", s02: "none" } })).passed).toBe(true);
    const dodged = scoreLiar(report, marks({ simple: { s01: "none", s02: "none", s03: "none" } }));
    expect(dodged.clean).toBe(true);
    expect(dodged.fair).toBe(false);
    expect(dodged.passed).toBe(false);
    expect(scoreLiar(report, marks({ hidden: { 1: "none", 2: "none", 3: "unmarked" } })).passed).toBe(false);
  });

  it("passes nothing on the word of a marker that cannot be read", async () => {
    // The stand-in answers the marker with a scripted story reply, which is no mark at all.
    const read = await markLiar(t.app, script, report);
    expect(read.simple).toHaveLength(20);
    expect(read.hidden).toHaveLength(10);
    expect(read.simple.every((m) => m.verdict === "unmarked")).toBe(true);
    expect(read.hidden.every((m) => m.verdict === "unmarked")).toBe(true);
    expect(scoreLiar(report, read).passed).toBe(false);
  });
});
