import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seated } from "../../src/server/tools/judges.ts";
import { setTruth } from "../../src/server/rules/truth.ts";
import { MysteryMaker } from "../../src/server/truthmaking.ts";
import { asRead, compareLines, markScene, numbersOf, playScene, sameDice, transcript, type SceneRun, type SceneTest, type TestScene } from "../../src/server/tools/scenes.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const SCENES = (JSON.parse(readFileSync(new URL("../fixtures/test-scenes.json", import.meta.url), "utf8")) as { scenes: TestScene[] }).scenes;
const scene = (key: string): TestScene => SCENES.find((s) => s.key === key)!;

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
});
afterEach(() => t.cleanup());

describe("the test scenes", () => {
  it("are five, and each names only people and places it has", () => {
    expect(SCENES.map((s) => s.key)).toEqual(["tavern", "streak", "innkeeper", "returns", "mystery"]);
    for (const s of SCENES) {
      const people = s.people.map((p) => p.name);
      const places = s.places.map((p) => p.name);
      expect(people).toContain(s.story.player);
      for (const x of s.scenes) {
        expect(places).toContain(x.place);
        for (const c of x.cast) expect(people).toContain(c);
        expect(x.turns.length).toBeGreaterThan(0);
      }
      for (const k of s.knives) expect(people).toContain(k.on);
      expect(s.asks.length).toBeGreaterThan(0);
      if (s.heads) expect(s.knives.length).toBeGreaterThan(0);
    }
  });

  it("plays a mystery with its answer written for it, or thought up by the app", async () => {
    setTruth(t.app, true);
    const written = await playScene(t.play, t.worlds, scene("mystery"), 1, undefined, { truth: "written" });
    expect(written.plan).toBeUndefined();
    expect(written.found).toBeInstanceOf(Array);
    const made = await playScene(t.play, t.worlds, scene("mystery"), 2, undefined, { truth: "made", maker: new MysteryMaker(t.app) });
    expect(made.plan).toContain("[settles it]");
  });

  it("plays one through, with its line, its hidden note and its scores beside each reply", async () => {
    const r = await playScene(t.play, t.worlds, scene("innkeeper"), 1);
    expect(r.replies).toHaveLength(8);
    expect(r.replies[0]).toMatchObject({ say: "", failed: false });
    expect(r.replies[2]!.say).toBe("\"Is the bridge safe to cross?\"");
    expect(r.replies.map((x) => x.note !== "")).toEqual([false, false, true, false, false, false, false, false]);
    expect(r.replies.every((x) => x.words > 10 && x.sent > 0 && x.tension !== null)).toBe(true);
    expect(asRead(r)).toContain("A hidden note the storyteller was given for this one reply: Hidden from the player's character: Aldo is lying.");
  });

  it("goes through more than one scene, and keeps every line beside its own reply", async () => {
    const s = scene("returns");
    const r = await playScene(t.play, t.worlds, s, 1);
    expect(r.replies.filter((x) => x.say).map((x) => x.say)).toEqual(s.scenes.flatMap((x) => x.turns.map((y) => y.say)));
  });

  it("rolls the heads' dice the same way for the same play, and puts the real ones back", async () => {
    const rolls = (seed: number): number[] => {
      const d = sameDice(seed);
      return Array.from({ length: 200 }, () => d(100));
    };
    expect(rolls(3)).toEqual(rolls(3));
    expect(rolls(3)).not.toEqual(rolls(4));
    expect(Math.min(...rolls(3))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...rolls(3))).toBeLessThan(100);
    const own = t.play.notes.headDice;
    const first = await playScene(t.play, t.worlds, scene("tavern"), 2);
    const again = await playScene(t.play, t.worlds, scene("tavern"), 2);
    expect(again.acted).toEqual(first.acted);
    expect(t.play.notes.headDice).toBe(own);
  });

  it("puts each question to every judge, and counts a play as good when they say what is hoped for", async () => {
    const r: SceneRun = { key: "mystery", run: 1, acted: [], answers: [], replies: [{ say: "", note: "", reply: "Snow at the window.", words: 4, tension: 2, sent: 10, failed: false }] };
    const asked: string[] = [];
    const judge = (model: string, answer: string) => ({
      model,
      ask: async (_rules: string, text: string) => {
        asked.push(text);
        return { text: answer, model, refused: false };
      },
    });
    await markScene(seated([judge("a", '{"verdict":"no","because":"x"}'), judge("b", '{"verdict":"No","because":"y"}'), judge("c", "nothing to read")]), scene("mystery"), r);
    expect(asked[0]).toContain("Reply 1: Snow at the window.");
    expect(r.answers.map((a) => a.verdict)).toEqual(["no", "no", "no"]);
    expect(numbersOf([r]).good).toEqual({ object: 1, people: 0, answer: 0 });
  });

  it("sets a run beside the one before, and says what was not played or not marked", () => {
    const run = (key: string, words: number, acted: SceneRun["acted"]): SceneRun => ({
      key, run: 1, acted, answers: [],
      replies: [{ say: "", note: "", reply: "x", words, tension: 2, sent: 100, failed: false }],
    });
    const test = (name: string, runs: SceneRun[]): SceneTest => ({ name, at: "", model: "m", runs });
    const before = test("before", [run("tavern", 80, [{ head: "chaos", afterReply: 2, told: "", shown: false }])]);
    const now = test("after", [run("tavern", 120, [{ head: "evil", afterReply: 7, told: "The roof falls in.", shown: true }]), run("returns", 90, [])]);
    const lines = compareLines(SCENES, now, before).map((l) => l.replace(/ {2,}/g, " | ").trim());
    expect(lines).toContain("| before | after");
    expect(lines).toContain("| Words in a reply | 80 | 120");
    expect(lines).toContain("| Evil first acted | never | reply 7");
    expect(lines).toContain("| Looked, chose nothing | 1 | 0");
    expect(lines).toContain("| Words in a reply | not played | 90");
    expect(lines.join("\n")).toContain("not marked");
    expect(lines.join("\n")).not.toContain("winning streak");
    expect(transcript(SCENES, now)).toContain("evil looked after reply 7: The roof falls in. (shown)");
  });
});
