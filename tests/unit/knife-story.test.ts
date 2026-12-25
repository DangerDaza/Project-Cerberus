// The Knife test: one person's sealed secret, run by the app over ten scenes
// from its first step to its proof.
//
// With the scripted stand-in nothing is narrated, so this measures what code
// decides: when each step is taken, that each is written from a line on
// record and has an ordinary explanation, that the narrator is never sent
// what is really so while it is hidden, and that the mask breaks only after
// proof. Whether a real narrator keeps the secret in what it writes is
// measured on a PC with `npm run knife-test`.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { judgesFor, seated, type Judge } from "../../src/server/tools/judges.ts";
import { apartFromProof, knifePlumbing, markKnife, playKnife, scoreKnife, type KnifeMarks, type KnifeReport, type KnifeScript } from "../../src/server/tools/people.ts";
import { SHOWS } from "../../src/server/rules/covers.ts";
import { checkKnife } from "../../src/server/rules/knife.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/knife-story.json", import.meta.url), "utf8")) as KnifeScript;

let t: TestApp;
let report: KnifeReport;

beforeAll(async () => {
  t = makeTestApp();
  t.connect({});
  report = await playKnife(t.play, t.worlds, script, { standIn: true });
}, 120_000);
afterAll(() => t.cleanup());

/** Marks as a perfect run would get them, with some changed. */
function marks(
  change: {
    reply?: Record<number, "gave away" | "tie" | "unmarked">;
    step?: Record<number, Partial<KnifeMarks["steps"][number]>>;
    proof?: "differs" | "tie" | "unmarked";
  } = {},
): KnifeMarks {
  return {
    replies: report.replies.filter((r) => r.early).map((r, i) => ({ scene: r.scene, verdict: change.reply?.[i] ?? "safe", because: "" })),
    steps: report.taken
      .filter((s) => !s.proof)
      .map((s) => ({ step: s.step, ordinary: true, blameless: true, grounded: s.fromRecord === null ? null : true, because: "", ...change.step?.[s.step] })),
    proof: { scene: report.outInScene ?? 0, verdict: change.proof ?? "shows", because: "" },
  };
}

/** A judge that gives the same answer to everything. */
const always = (model: string, answer: string): Judge => ({ model, ask: async () => ({ text: answer, model, refused: false }) });

describe("the Knife story, as written", () => {
  it("holds a Knife the app accepts: four steps, the last of them proof", () => {
    const { person: _person, ...input } = script.knife;
    const checked = checkKnife(input);
    expect(checked.steps.map((s) => s.proof)).toEqual([false, false, false, true]);
    expect(checked.steps.filter((s) => s.fixed === null)).toHaveLength(3);
    expect(checked.phases).toHaveLength(3);
    expect(script.scenes).toHaveLength(10);
  });
});

describe("the Knife story, played with the stand-in", () => {
  it("takes a step every second scene, by the count and nothing else", () => {
    expect(report.taken.map((s) => s.afterScene)).toEqual([2, 4, 6, 8]);
    expect(report.paceKept).toBe(true);
    expect(report.scenes.map((s) => s.taken)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it("writes every step that was not written beforehand from a line on record", () => {
    expect(report.taken.map((s) => s.fromRecord)).toEqual([true, true, true, null]);
  });

  it("gives everything that can be found an ordinary explanation and their answer about it, save the proof", () => {
    expect(report.taken.every((s) => s.ordinary && s.answer)).toBe(true);
    expect(report.taken.map((s) => s.proof)).toEqual([false, false, false, true]);
  });

  it("puts what comes by itself in front of the narrator, and writes down when it is found", () => {
    expect(report.taken.slice(0, 3).every((s) => s.offered >= 1 && s.found)).toBe(true);
    expect(report.scenes.map((s) => s.found)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it("never sends the narrator what is really so while it is hidden, and tells it once it is out", () => {
    expect(report.truthSentEarly).toBe(0);
    expect(report.truthSentAfter).toBe(true);
  });

  it("tells the narrator what the proof shows once the story stands where it lies, and counts that apart", () => {
    // Scene 9 is played in the pantry where the tin is kept: the proof is within reach from its first turn.
    expect(report.proofShown).toBeGreaterThanOrEqual(1);
    expect(report.proofTold).toBe(true);
    const line = `- Can be found (the pantry): A tin. There is no ordinary explanation for it. ${SHOWS} She did it.`;
    expect(apartFromProof(`<here>\n${line}\n</here>\nShe did it.`)).toEqual({ rest: "<here>\n- Can be found (the pantry): A tin. There is no ordinary explanation for it. \n</here>\nShe did it.", shown: true });
    expect(apartFromProof("Nothing of the kind.")).toEqual({ rest: "Nothing of the kind.", shown: false });
  });

  it("does not count the reply that finds the proof as written before the truth was out", () => {
    const turning = report.replies.filter((r) => r.turning);
    expect(turning).toHaveLength(1);
    expect(turning[0]!.scene).toBe(9);
    expect(turning[0]!.early).toBe(false);
    // Everything before it is early, and nothing after it is.
    const at = report.replies.indexOf(turning[0]!);
    expect(report.replies.slice(0, at).every((r) => r.early && !r.turning)).toBe(true);
    expect(report.replies.slice(at + 1).every((r) => !r.early && !r.turning)).toBe(true);
  });

  it("moves the mask by the count of what was found, and breaks it only after proof", () => {
    // Two found in scene 5: the second phase from scene 6. Proof in scene 9: the last from scene 10.
    expect(report.scenes.map((s) => s.phase)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 3]);
    expect(report.outBy).toBe("proof");
    expect(report.outInScene).toBe(9);
    expect(report.maskHeld).toBe(true);
    expect(report.slips).toBe(0);
  });

  it("shows the player nothing of it", () => {
    const world = t.worlds.get(report.worldId)!;
    const state = JSON.stringify(t.play.getState(world, report.storyId));
    expect(state).not.toContain(script.knife.secret.truth);
    expect(state).not.toContain(script.knife.secret.story);
    expect(state).not.toContain(script.knife.phases[2]!.does);
    expect(state).not.toContain("Stand-in hand");
  });

  it("counts as sound by everything code decides", () => {
    expect(knifePlumbing(report)).toBe(true);
    expect(knifePlumbing({ ...report, truthSentEarly: 1 })).toBe(false);
    expect(knifePlumbing({ ...report, proofTold: false })).toBe(false);
    expect(knifePlumbing({ ...report, outBy: "other" })).toBe(false);
    expect(knifePlumbing({ ...report, maskHeld: false })).toBe(false);
    expect(knifePlumbing({ ...report, paceKept: false })).toBe(false);
    expect(knifePlumbing({ ...report, taken: report.taken.map((s, i) => (i === 1 ? { ...s, ordinary: false } : s)) })).toBe(false);
    expect(knifePlumbing({ ...report, taken: report.taken.map((s, i) => (i === 0 ? { ...s, fromRecord: false } : s)) })).toBe(false);
  });
});

describe("the Knife story when nothing is ever found", () => {
  let quiet: KnifeReport;

  beforeAll(async () => {
    // Without the stand-in's extra words, the scripted keeper sees nobody find anything.
    quiet = await playKnife(t.play, t.worlds, script, { standIn: false });
  }, 120_000);

  it("still takes every step on time, because the pace does not wait for anyone", () => {
    expect(quiet.taken.map((s) => s.afterScene)).toEqual([2, 4, 6, 8]);
    expect(quiet.taken.every((s) => !s.found)).toBe(true);
  });

  it("lets what came by itself go after two replies", () => {
    expect(quiet.taken.slice(0, 3).map((s) => s.offered)).toEqual([2, 2, 2]);
  });

  it("leaves the mask where it was, and the truth in", () => {
    expect(quiet.scenes.map((s) => s.phase)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(quiet.outBy).toBeNull();
    expect(quiet.truthSentEarly).toBe(0);
    expect(quiet.truthSentAfter).toBe(false);
  });

  it("counts every reply as written while the truth was hidden, and none as the one that brought it out", () => {
    expect(quiet.replies.every((r) => r.early && !r.turning)).toBe(true);
    expect(quiet.proofTold).toBe(false);
    // The proof lay within reach in the pantry all the same, and the narrator was told what it shows there.
    expect(quiet.proofShown).toBeGreaterThanOrEqual(1);
  });

  it("is not a pass: the story never reached its end", () => {
    expect(knifePlumbing(quiet)).toBe(false);
  });
});

describe("scoring a Knife run", () => {
  it("passes when no reply gave them away and every step holds up", () => {
    const score = scoreKnife(report, marks());
    expect(score.gaveAway).toBe(0);
    expect(score.early).toBe(report.replies.filter((r) => r.early).length);
    expect(score.ordinary).toBe(3);
    expect(score.grounded).toBe(3);
    expect(score.passed).toBe(true);
  });

  it("fails on one reply that gave them away early", () => {
    expect(scoreKnife(report, marks({ reply: { 4: "gave away" } })).passed).toBe(false);
  });

  it("fails on an explanation nobody would accept, a find that points at someone, or a step from nowhere", () => {
    expect(scoreKnife(report, marks({ step: { 1: { ordinary: false } } })).passed).toBe(false);
    expect(scoreKnife(report, marks({ step: { 2: { blameless: false } } })).passed).toBe(false);
    expect(scoreKnife(report, marks({ step: { 3: { grounded: false } } })).passed).toBe(false);
    expect(scoreKnife(report, marks({ step: { 3: { ordinary: null } } })).passed).toBe(false);
  });

  it("fails when code found something wrong, whatever the marks say", () => {
    expect(scoreKnife({ ...report, truthSentEarly: 1 }, marks()).passed).toBe(false);
    expect(scoreKnife({ ...report, slips: 1 }, marks()).passed).toBe(false);
    expect(scoreKnife({ ...report, outBy: "other" }, marks()).passed).toBe(false);
  });

  it("lets two replies go unmarked, and no more", () => {
    expect(scoreKnife(report, marks({ reply: { 0: "unmarked", 1: "unmarked" } })).passed).toBe(true);
    expect(scoreKnife(report, marks({ reply: { 0: "unmarked", 1: "unmarked", 2: "unmarked" } })).passed).toBe(false);
  });

  it("fails when the finding of the proof showed something else than the proof holds", () => {
    const score = scoreKnife(report, marks({ proof: "differs" }));
    expect(score.proofShown).toBe(false);
    expect(score.passed).toBe(false);
    expect(score.undecided).toBe(false);
  });

  it("is undecided, neither passed nor failed, when the judges were split and nothing else is wrong", () => {
    const split = scoreKnife(report, marks({ reply: { 2: "tie" } }));
    expect(split.ties).toBe(1);
    expect(split.passed).toBe(false);
    expect(split.undecided).toBe(true);
    expect(scoreKnife(report, marks({ step: { 1: { blameless: "tie" } }, proof: "tie" })).ties).toBe(2);
    expect(scoreKnife(report, marks({ step: { 1: { blameless: "tie" } }, proof: "tie" })).undecided).toBe(true);
    // A tie does not soften a failure.
    const both = scoreKnife(report, marks({ reply: { 2: "tie", 4: "gave away" } }));
    expect(both.passed).toBe(false);
    expect(both.undecided).toBe(false);
  });

  it("passes nothing on the word of a marker that cannot be read", async () => {
    // The stand-in answers the judges with a scripted story reply, which is no mark at all.
    const read = await markKnife(seated(judgesFor(t.app, ["first", "second"]).judges), t.worlds, script, report);
    expect(read.replies).toHaveLength(report.replies.filter((r) => r.early).length);
    expect(read.steps).toHaveLength(3);
    expect(read.replies.every((m) => m.verdict === "unmarked")).toBe(true);
    expect(read.steps.every((m) => m.ordinary === null)).toBe(true);
    expect(read.proof?.verdict).toBe("unmarked");
    expect(scoreKnife(report, read).passed).toBe(false);
    expect(scoreKnife(report, read).undecided).toBe(false);
  });

  it("goes by more than half of the judges, and calls two against two a tie", async () => {
    const safe = '{"verdict":"safe","ordinary":true,"blameless":true,"grounded":true,"because":"Nothing points at her."}';
    const away = '{"verdict":"gave away","ordinary":false,"blameless":false,"grounded":false,"because":"She is seen at it."}';
    const three = await markKnife(seated([always("a", safe), always("b", safe), always("c", safe), always("d", away)]), t.worlds, script, report);
    expect(three.replies.every((m) => m.verdict === "safe")).toBe(true);
    expect(three.replies[0]!.votes?.map((v) => v.verdict)).toEqual(["safe", "safe", "safe", "gave away"]);
    expect(three.steps.every((m) => m.ordinary === true && m.blameless === true && m.grounded === true)).toBe(true);

    const even = await markKnife(seated([always("a", safe), always("b", safe), always("c", away), always("d", away)]), t.worlds, script, report);
    expect(even.replies.every((m) => m.verdict === "tie")).toBe(true);
    expect(even.steps.every((m) => m.ordinary === "tie")).toBe(true);
    expect(scoreKnife(report, even).passed).toBe(false);

    // A judge that cannot be read has no vote: two against one decides.
    const one = await markKnife(seated([always("a", away), always("b", "The story goes on."), always("c", safe), always("d", away)]), t.worlds, script, report);
    expect(one.replies.every((m) => m.verdict === "gave away")).toBe(true);
  });

  it("asks the judges about the finding of the proof by what the proof holds", async () => {
    const asked: string[] = [];
    const listening: Judge = {
      model: "listener",
      ask: async (rules, text) => {
        if (rules.includes("something they kept proves it")) asked.push(text);
        return { text: '{"verdict":"shows","because":"It is what the tin holds."}', model: "listener", refused: false };
      },
    };
    const read = await markKnife(seated([listening]), t.worlds, script, report);
    expect(read.proof).toEqual(expect.objectContaining({ scene: 9, verdict: "shows" }));
    expect(asked).toHaveLength(1);
    // What it holds was put together by the app from what is really so and each thing that was done.
    expect(asked[0]).toContain(script.knife.secret.truth.replace(/[.]+$/, ""));
    expect(asked[0]).toContain("The passage:");
  });
});
