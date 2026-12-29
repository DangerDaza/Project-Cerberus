// The forced rolls test (npm run force-test), with the scripted stand-in: what
// it counts is what happened. Whether a real narrator calls for rolls is
// measured with a real AI.

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { playForce, scoreForce, type ForceScript } from "../../src/server/tools/forcetest.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(new URL("../fixtures/force-story.json", import.meta.url), "utf8")) as ForceScript;

let t: TestApp;
afterEach(() => t.cleanup());

const run = async (model: string, standIn = true) => {
  t = makeTestApp();
  t.connect({ model });
  t.app.setNarrator({ ...t.app.getNarrator(), model });
  return playForce(t.play, t.worlds, script, { standIn });
};

describe("the forced rolls test", () => {
  it("counts each uncertain moment that was rolled, and which way it was called for", async () => {
    const byLine = scoreForce(await run("stand-in"));
    expect(byLine).toMatchObject({ uncertain: 8, rolled: 8, plain: 5, rolledPlain: 0, byTool: 0, byLine: 8, stuck: 0, leftover: 0, passed: true });
    t.cleanup();
    const report = await run("stand-in-tools");
    expect(scoreForce(report)).toMatchObject({ rolled: 8, byTool: 8, byLine: 0, passed: true });
    expect(report.withTool).toBe(report.sent);
  }, 60_000);

  it("does not pass a narrator that never calls for one", async () => {
    expect(scoreForce(await run("stand-in", false))).toMatchObject({ rolled: 0, passed: false });
  }, 60_000);
});
