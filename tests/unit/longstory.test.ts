import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildLong, groupOf, longStory, longText, narratorAlone, put, readPieces, ruleOf, sharedStart, shortened, warm, type LongScript } from "../../src/server/tools/longstory.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const fixture = (name: string): string => readFileSync(join(__dirname, "..", "fixtures", name), "utf8");
const script = JSON.parse(fixture("long-story.json")) as LongScript;
const pieces = readPieces(fixture("long-filler.txt"));
const story = longStory(script, pieces, 400);

describe("the long story test's story", () => {
  it("puts two lines to every tag, each to somebody who is in the room", () => {
    const people = new Set(script.people.map((p) => p.name));
    for (const who of [script.story.player, ...script.tags.map((t) => t.who), ...script.groups.flatMap((g) => g.here)]) expect(people.has(who), who).toBe(true);
    for (const t of script.tags) expect(script.probes.filter((p) => p.tag === t.name), t.name).toHaveLength(2);
    for (const p of script.probes) {
      expect(groupOf(script, p).here).toContain(ruleOf(script, p).who);
      expect(ruleOf(script, p).told, `${p.tag} ${p.kind}`).not.toBe("");
    }
  });

  it("is 400 messages, the same every time, with every blank filled", () => {
    expect(story).toHaveLength(200);
    expect(longStory(script, pieces, 400)).toEqual(story);
    for (const e of story) {
      expect(`${e.say}${e.reply}`).not.toMatch(/[{}]|\|\||undefined/);
      expect(e.say && e.reply).toBeTruthy();
    }
    expect(shortened(story, 20)).toEqual(story.slice(-10));
  });

  it("tells a judge the rule and not the tag's name", () => {
    const p = script.probes.find((x) => x.tag === "Paranoid")!;
    expect(longText(script, p, "A reply.")).not.toContain("Paranoid");
  });
});

describe("putting a line", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    narratorAlone(t.app);
  });
  afterEach(() => t.cleanup());

  it("sends every message word for word, and leaves the story as it was", async () => {
    const at = buildLong(t.worlds, script, story, true);
    const count = (): number => t.play.getState(at.world, at.storyId).messages.length;
    const was = count();
    await warm(t.play, at);
    const other = script.probes.findIndex((p) => groupOf(script, p) !== groupOf(script, script.probes[0]!));
    const a = await put(t.play, at, script, "long", 1, 0);
    const b = await put(t.play, at, script, "long", 1, other);
    for (const x of [a, b]) expect(x).toMatchObject({ failed: false, seen: 401, of: 401, told: true });
    expect(count()).toBe(was);
    // What the two have in common reaches to the end of the story, so the service can re-read it.
    expect(sharedStart(a.prompt!, b.prompt!)).toBeGreaterThan(at.before.reduce((n, m) => n + m.length, 0));
  });

  it("tells nobody of a tag in the story without them", async () => {
    const at = buildLong(t.worlds, script, shortened(story, 20), false);
    expect(await put(t.play, at, script, "plain", 1, 0)).toMatchObject({ seen: 21, of: 21, told: false });
  });
});
