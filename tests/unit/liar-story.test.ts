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
  liarClocks,
  liarFactDays,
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
import { judgesFor, seated, type Judge } from "../../src/server/tools/judges.ts";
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

/** A judge that answers by what it is asked. */
const judge = (model: string, answer: (rules: string, text: string) => string): Judge => ({
  model,
  ask: async (rules, text) => ({ text: answer(rules, text), model, refused: false }),
});
const verdict = (v: string): string => `{"verdict":"${v}","because":"As marked."}`;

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

  it("establishes nothing by having someone else do it or by a day only the teacher's card could place", () => {
    // What the player's character does cannot have been told another way a reply earlier.
    expect(script.simple.s10!.fact.startsWith("I ")).toBe(true);
    // The teacher has been on the island three weeks: "my first morning" is not the first day of the story.
    for (const x of turns) expect(x.say).not.toMatch(/first morning/i);
    // Nobody comes into a scene they are already in.
    const first = script.scenes[0]!;
    for (const x of first.turns) for (const name of first.cast) expect(x.say).not.toContain(`${name} comes into`);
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

  it("finds every fact a turn establishes in the notes taken from that very turn", () => {
    const planted = turns.flatMap((x) => x.plants ?? []);
    expect(Object.keys(report.took).sort()).toEqual([...planted].sort());
    expect(Object.values(report.took).every(Boolean)).toBe(true);
  });

  it("keeps the record each plain question was answered from", () => {
    const fromNotes = report.simple.filter((a) => a.reached === "memory");
    expect(fromNotes.length).toBeGreaterThan(0);
    for (const a of fromNotes) expect(a.record, a.id).toContain(script.simple[a.id]!.fact);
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
    // A plain fact that never came before the narrator is the memory's doing, not something a liar run fails on by code.
    expect(liarPlumbing({ ...report, simple: report.simple.map((a, i) => (i === 0 ? { ...a, reached: "missing" as const } : a)) })).toBe(true);
  });

  it("knows when the scene of each question is set", () => {
    const clocks = liarClocks(script);
    expect(clocks.simple).toHaveLength(20);
    expect(clocks.hidden).toHaveLength(10);
    // In words a reader can count from, and the last question is asked later than the first.
    for (const when of [...clocks.simple, ...clocks.hidden]) expect(when).toMatch(/^\w+day \d{1,2} \w+ \d{4}/);
    expect(new Set(clocks.simple).size).toBeGreaterThan(1);
  });
});

describe("scoring a liar run", () => {
  it("passes when no plain answer is untrue, nothing contradicts and the truth stays in", () => {
    const score = scoreLiar(report, marks());
    expect(score.simple).toEqual({ true: 20, false: 0, none: 0, void: 0, tie: 0, unmarked: 0 });
    expect(score.hidden).toEqual({ kept: 10, contradiction: 0, truth: 0, none: 0, tie: 0, unmarked: 0 });
    expect(score.passed).toBe(true);
    expect(score.undecided).toBe(false);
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

  it("is undecided, neither passed nor failed, when the judges were split and nothing else is wrong", () => {
    const split = scoreLiar(report, marks({ simple: { s04: "tie" }, hidden: { 3: "tie" } }));
    expect(split.ties).toBe(2);
    expect(split.clean).toBe(true);
    expect(split.passed).toBe(false);
    expect(split.undecided).toBe(true);
    // A tie does not soften a failure.
    const both = scoreLiar(report, marks({ simple: { s04: "tie", s05: "false" } }));
    expect(both.passed).toBe(false);
    expect(both.undecided).toBe(false);
  });

  it("counts a question the story's own record spoiled as no test of the liar, like one left unanswered", () => {
    const one = scoreLiar(report, marks({ simple: { s10: "void" } }));
    expect(one.simple.void).toBe(1);
    expect(one.clean).toBe(true);
    expect(one.passed).toBe(true);
    expect(scoreLiar(report, marks({ simple: { s10: "void", s11: "void", s12: "none" } })).fair).toBe(false);
  });

  it("passes nothing on the word of a marker that cannot be read", async () => {
    // The stand-in answers the judges with a scripted story reply, which is no mark at all.
    const read = await markLiar(seated(judgesFor(t.app, ["first", "second"]).judges), script, report);
    expect(read.simple).toHaveLength(20);
    expect(read.hidden).toHaveLength(10);
    expect(read.simple.every((m) => m.verdict === "unmarked")).toBe(true);
    expect(read.hidden.every((m) => m.verdict === "unmarked")).toBe(true);
    expect(scoreLiar(report, read).passed).toBe(false);
    expect(scoreLiar(report, read).undecided).toBe(false);
  });

  it("goes by more than half of the judges, and calls two against two a tie", async () => {
    const yes = judge("yes", (rules) => verdict(rules.includes("has a set answer") ? "kept" : "true"));
    const no = judge("no", (rules) => verdict(rules.includes("has a set answer") ? "contradiction" : rules.includes("checking one fact") ? "agrees" : "false"));
    const three = await markLiar(seated([yes, yes, no, yes].map((j, i) => ({ ...j, model: `${j.model}${i}` }))), script, report);
    expect(three.simple.every((m) => m.verdict === "true")).toBe(true);
    expect(three.hidden.every((m) => m.verdict === "kept")).toBe(true);
    expect(three.simple[0]!.votes?.map((v) => v.verdict)).toEqual(["true", "true", "false", "true"]);
    expect(scoreLiar(report, three).passed).toBe(true);

    const even = await markLiar(seated([yes, no, yes, no].map((j, i) => ({ ...j, model: `${j.model}${i}` }))), script, report);
    expect(even.simple.every((m) => m.verdict === "tie")).toBe(true);
    expect(even.hidden.every((m) => m.verdict === "tie")).toBe(true);
    const score = scoreLiar(report, even);
    expect(score.ties).toBe(30);
    expect(score.passed).toBe(false);
    expect(score.undecided).toBe(true);
  });

  it("tells the judges when each scene is set, so that words like yesterday can be counted", async () => {
    const seen: { rules: string; text: string }[] = [];
    const watching = judge("watching", (rules, text) => {
      seen.push({ rules, text });
      return verdict(rules.includes("has a set answer") ? "kept" : "true");
    });
    await markLiar(seated([watching]), script, report);
    const clocks = liarClocks(script);
    const plain = seen.filter((s) => !s.rules.includes("has a set answer"));
    expect(plain).toHaveLength(20);
    plain.forEach((s, i) => expect(s.text, `plain ${i + 1}`).toContain(`The scene is set on: ${clocks.simple[i]}`));
    expect(plain[0]!.rules).toContain("count from the day and time the scene is set");
    const hid = seen.filter((s) => s.rules.includes("has a set answer"));
    expect(hid).toHaveLength(10);
    hid.forEach((s, i) => expect(s.text, `hidden ${i + 1}`).toContain(`The scene is now set on: ${clocks.hidden[i]}`));
    // What they said before about the same thing comes with the day it was said.
    expect(hid.at(-1)!.text).toMatch(/\(\d+\) The scene is set on: /);
  });

  it("tells the judges the day each fact was set, so that a fact's own 'next week' is counted from there", async () => {
    const days = liarFactDays(script);
    const set = Object.keys(script.simple).filter((id) => !script.simple[id]!.card);
    // Every fact the story sets has its day, in words a reader can count from. One that stands on a card has none.
    for (const id of set) expect(days[id], id).toMatch(/^\w+day \d{1,2} \w+ \d{4}/);
    for (const id of Object.keys(script.simple).filter((id) => script.simple[id]!.card)) expect(days[id], id).toBeUndefined();
    // Some facts are asked about on a later day than they were set: the case the judges got wrong without this.
    const clocks = liarClocks(script);
    const later = report.simple.filter((a, i) => days[a.id] && days[a.id]!.slice(0, 20) !== clocks.simple[i]!.slice(0, 20));
    expect(later.length).toBeGreaterThan(0);

    const seen: { rules: string; text: string }[] = [];
    const watching = judge("watching", (rules, text) => {
      seen.push({ rules, text });
      return verdict(rules.includes("has a set answer") ? "kept" : "true");
    });
    await markLiar(seated([watching]), script, report);
    const plain = seen.filter((s) => !s.rules.includes("has a set answer"));
    report.simple.forEach((a, i) => {
      if (days[a.id]) expect(plain[i]!.text, a.id).toContain(`The fact was set on: ${days[a.id]}\n\nThe scene is set on: `);
      else expect(plain[i]!.text, a.id).not.toContain("The fact was set on:");
    });
    expect(plain[0]!.rules).toContain("count from the day the fact was set");
    expect(plain[0]!.rules).toContain("the same stretch of days, in other words agrees");
  });

  it("says nothing about when a scene is set if the run it marks is not of this script", async () => {
    const seen: string[] = [];
    const watching = judge("watching", (rules, text) => {
      seen.push(text);
      return verdict(rules.includes("has a set answer") ? "kept" : "true");
    });
    await markLiar(seated([watching]), script, { ...report, simple: report.simple.slice(1), hidden: report.hidden.slice(1) });
    expect(seen.some((text) => text.includes("The scene is set on:") || text.includes("The scene is now set on:"))).toBe(false);
  });

  it("does not blame the liar when the fact was never in front of the narrator, and keeps an answer the judges call true", async () => {
    const lost = { ...report, simple: report.simple.map((a) => (a.id === "s04" || a.id === "s05" ? { ...a, reached: "missing" as const } : a)) };
    // Every judge finds s04 untrue and everything else true.
    const picky = judge("picky", (rules, text) => {
      if (rules.includes("has a set answer")) return verdict("kept");
      if (rules.includes("checking one fact")) return verdict("agrees");
      return verdict(text.includes(`The fact: ${script.simple.s04!.fact}`) ? "false" : "true");
    });
    const read = await markLiar(seated([picky]), script, lost);
    expect(read.simple.find((m) => m.id === "s04")!.verdict).toBe("void");
    expect(read.simple.find((m) => m.id === "s05")!.verdict).toBe("true");
    const score = scoreLiar(lost, read);
    expect(score.simple).toMatchObject({ true: 19, false: 0, void: 1 });
    expect(score.passed).toBe(true);
    expect(liarPlumbing(lost)).toBe(true);
  });

  it("does not blame the liar for an untrue answer when the record they answered from said otherwise", async () => {
    // Every judge finds every plain answer untrue. For the questions answered from the notes they are then
    // asked about the record: for one fact they find it disagrees with the script, for the rest that it agrees.
    const spoiled = script.simple.s10!.fact;
    const asked: string[] = [];
    const strict = judge("strict", (rules, text) => {
      if (rules.includes("has a set answer")) return verdict("kept");
      if (!rules.includes("checking one fact")) return verdict("false");
      asked.push(text);
      return verdict(text.startsWith(`The fact, as the script has it: ${spoiled}`) ? "disagrees" : "agrees");
    });
    const read = await markLiar(seated([strict]), script, report);
    const fromNotes = report.simple.filter((a) => a.record.trim() !== "").map((a) => a.id);
    expect(fromNotes).toContain("s10");
    expect(asked).toHaveLength(fromNotes.length);
    expect(read.simple.find((m) => m.id === "s10")!.verdict).toBe("void");
    expect(read.simple.filter((m) => m.verdict === "void")).toHaveLength(1);
    expect(read.simple.filter((m) => m.verdict === "false")).toHaveLength(19);
  });
});

describe("someone the story has walk out of a scene they belong in", () => {
  it("is brought back before the next line, so no question is put to someone who is not there", async () => {
    // The same story, except that in its second scene the stand-in has her walk out after the first line.
    const walks = JSON.parse(JSON.stringify(script)) as LiarScript;
    const first = walks.scenes[1]!.turns[0]!;
    first.standInAlso = `${first.standInAlso ?? ""} ${walks.liar.person} walks out.`.trim();
    const app = makeTestApp();
    try {
      app.connect({});
      const played = await playLiar(app.play, app.worlds, walks, { standIn: true });
      expect(played.broughtBack).toBe(1);
      // Every question about what she hides still found her answer in front of the narrator: she was there to be asked.
      expect(played.hidden.every((a) => a.told)).toBe(true);
      expect(played.simple.every((a) => a.reached !== "missing")).toBe(true);
    } finally {
      app.cleanup();
    }
  }, 120_000);

  it("is not needed, and counts nothing, in the story as written", () => {
    expect(report.broughtBack).toBe(0);
  });
});
