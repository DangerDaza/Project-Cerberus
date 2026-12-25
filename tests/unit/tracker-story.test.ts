// The tracker's own test, dry: the story that ships is played with the
// scripted stand-in, which is handed the answer sheet as plain sentences. It
// shows that the tool plays and marks rightly, and that the app keeps a long
// story's state straight when the reader is right. It says nothing about how
// well a real model reads.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { standinHeard } from "../../src/server/ai/standin.ts";
import { TRACKER_RULES_LABEL } from "../../src/server/rules/tracker-reader.ts";
import { playTracker, scoreTracker, standInSentences, type TrackerReport, type TrackerScript, type TrackerStep } from "../../src/server/tools/trackertest.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const script = JSON.parse(readFileSync(join(import.meta.dirname, "..", "fixtures", "tracker-story.json"), "utf8")) as TrackerScript;
const steps = script.scenes.flatMap((s) => s.steps);

describe("the tracker's story", () => {
  it("is a long one, with every kind of change and plenty that is not one", () => {
    expect(steps.length).toBeGreaterThanOrEqual(40);
    expect(steps.filter((s) => s.time).length).toBeGreaterThanOrEqual(8);
    expect(steps.filter((s) => s.place).length).toBeGreaterThanOrEqual(3);
    expect(steps.filter((s) => s.weather).length).toBeGreaterThanOrEqual(5);
    expect(steps.flatMap((s) => s.arrived ?? []).length).toBeGreaterThanOrEqual(6);
    expect(steps.flatMap((s) => s.left ?? []).length).toBeGreaterThanOrEqual(6);
    expect(steps.flatMap((s) => s.voices ?? []).length).toBeGreaterThanOrEqual(2);
    expect(steps.filter((s) => s.stands).length).toBeGreaterThanOrEqual(3);
    expect(steps.filter((s) => s.trap).length).toBeGreaterThanOrEqual(12);
  });

  it("names only its own people and places", () => {
    const people = new Set(script.people.map((p) => p.name));
    const places = new Set(script.places.map((p) => p.name));
    const fields = new Set(script.fields.map((f) => f.name));
    expect(people.has(script.story.player)).toBe(true);
    for (const scene of script.scenes) {
      expect(places.has(scene.place)).toBe(true);
      for (const name of scene.cast) expect(people.has(name)).toBe(true);
    }
    for (const s of steps) {
      for (const name of [...(s.arrived ?? []), ...(s.left ?? []), ...(s.voices ?? []), ...(s.look ?? []).map((l) => l.who), ...(s.doing ?? []).map((d) => d.who)]) expect(people.has(name)).toBe(true);
      if (s.place) expect(places.has(s.place)).toBe(true);
      for (const f of s.fields ?? []) {
        expect(fields.has(f.field)).toBe(true);
        if (f.who) expect(people.has(f.who)).toBe(true);
      }
    }
    for (const [name, place] of Object.entries(script.lastSeen)) {
      expect(people.has(name)).toBe(true);
      expect(places.has(place)).toBe(true);
    }
    for (const place of Object.keys(script.stands ?? {})) expect(places.has(place)).toBe(true);
  });

  it("has whoever is only a voice speak in the reply, and whoever comes by speaking speak too", () => {
    for (const s of steps) for (const name of s.voices ?? []) expect(s.reply).toContain(`[${name}] "`);
  });

  it("never gives away the answer sheet in a real run's lines", () => {
    // The sentences that help the stand-in are added only in a dry run.
    const helped = steps.filter((s) => standInSentences(s) !== "");
    expect(helped.length).toBeGreaterThan(20);
    for (const s of steps) expect(s.say).not.toMatch(/ walks (in|out)\.| minutes pass\.| is only a voice\./);
  });
});

describe("the tracker's test, played dry", () => {
  let t: TestApp;
  let report: TrackerReport;
  /** For each reply: what the tracker was shown, each time it was asked. */
  const shown: string[][] = [];

  beforeAll(async () => {
    t = makeTestApp();
    t.connect({});
    standinHeard.length = 0;
    report = await playTracker(t, script, {
      standIn: true,
      onStep: () => {
        shown.push(standinHeard.filter((h) => h.job === TRACKER_RULES_LABEL).map((h) => h.last));
        standinHeard.length = 0;
      },
    });
  }, 120_000);
  afterAll(() => t.cleanup());

  it("asks the tracker once for each reply, and never for the stand-in narrator's own words", () => {
    expect(report.steps.length).toBe(steps.length);
    expect(shown.map((s) => s.length)).toEqual(steps.map(() => 1));
    steps.forEach((step, i) => expect(shown[i]![0]).toContain(step.reply.split("\n")[0]));
  });

  it("marks a reader that reports the answer sheet as right in everything", () => {
    const score = scoreTracker(report, script);
    expect(score.misses).toEqual([]);
    for (const c of score.counts) expect(c.ok, c.label).toBe(true);
    expect(score.passed).toBe(true);
    const by = new Map(score.counts.map((c) => [c.label, c]));
    expect(by.get("The clock moved as the story said")).toMatchObject({ got: 9, of: 9 });
    expect(by.get("The scene moved with the story")).toMatchObject({ got: 3, of: 3 });
    expect(by.get("The weather turned with the story")).toMatchObject({ got: 5, of: 5 });
    expect(by.get("Comings, goings and voices together")).toMatchObject({ got: 16, of: 16 });
    expect(by.get("A changed look was written down")).toMatchObject({ got: 5, of: 5 });
    expect(by.get("A field of the world's own was kept up")).toMatchObject({ got: 5, of: 5 });
    expect(by.get("How a place itself was left was written down")).toMatchObject({ got: 3, of: 3 });
    expect(by.get("How each changed place stands, at the end")).toMatchObject({ got: 3, of: 3 });
    expect(by.get("At each scene's end: place, day, clock, weather, people")).toMatchObject({ got: 15, of: 15 });
    expect(by.get("Where each person was last seen, at the end")).toMatchObject({ got: 6, of: 6 });
  });

  it("leaves the tracker's own setting as it found it", () => {
    expect(t.app.getTracker().enabled).toBe(true);
  });

  it("counts a wound as written down when it is kept in the world's own field for injuries and not as a look", async () => {
    const wounds = steps.filter((s) => s.look?.some((l) => l.orField));
    expect(wounds.length).toBe(2);
    const play = async (told: (step: TrackerStep) => string) => {
      const app = makeTestApp();
      app.connect({});
      try {
        const score = scoreTracker(await playTracker(app, script, { standIn: true, told }), script);
        return score.counts.find((c) => c.label === "A changed look was written down");
      } finally {
        app.cleanup();
      }
    };
    const noLook = (step: TrackerStep): TrackerStep => ({ ...step, look: step.look?.filter((l) => !l.orField) });
    // The reader files each wound under the field and says nothing of it as a look.
    expect(await play((step) => standInSentences(noLook(step)))).toMatchObject({ got: 5, of: 5 });
    // It writes the wound down nowhere: both are missed.
    expect(await play((step) => standInSentences({ ...noLook(step), fields: step.look?.some((l) => l.orField) ? [] : step.fields }))).toMatchObject({ got: 3, of: 5 });
  }, 120_000);

  it("counts a reader that reports nothing as missing everything, and inventing nothing", async () => {
    const quiet = makeTestApp();
    quiet.connect({});
    try {
      // A real run's lines: no sentence the stand-in understands, so it reports nothing at all.
      const silent = await playTracker(quiet, script, { standIn: false });
      const score = scoreTracker(silent, script);
      const by = new Map(score.counts.map((c) => [c.label, c]));
      expect(score.passed).toBe(false);
      expect(by.get("The clock moved as the story said")).toMatchObject({ got: 0 });
      expect(by.get("The scene moved with the story")).toMatchObject({ got: 0 });
      expect(by.get("The weather turned with the story")).toMatchObject({ got: 0 });
      expect(by.get("A changed look was written down")).toMatchObject({ got: 0 });
      expect(by.get("The clock ran on with nothing to say so")).toMatchObject({ got: 0 });
      expect(by.get("The scene moved when the story did not")).toMatchObject({ got: 0 });
      expect(by.get("The weather changed when the story's did not")).toMatchObject({ got: 0 });
      expect(by.get("A look, a field or a place's state changed where the story showed nothing")).toMatchObject({ got: 0 });
      expect(by.get("How a place itself was left was written down")).toMatchObject({ got: 0, of: 3 });
      // Whoever speaks is put in the scene by the app itself, so those comings are caught without a reader,
      // and the two voices on the telephone are let in.
      expect(by.get("A voice on the telephone was kept out of the scene")).toMatchObject({ got: 0, of: 2 });
      expect(by.get("Someone went, and is out of the scene")).toMatchObject({ got: 0 });
    } finally {
      quiet.cleanup();
    }
  }, 120_000);
});
