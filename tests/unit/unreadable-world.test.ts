// One world whose file can't be read must not take the rest of Cerberus with it.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { Backups } from "../../src/server/backups.ts";
import type { AppState, UnreadableWorld, WorldSummary } from "../../src/shared/types.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
beforeEach(() => {
  t = makeTestApp();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  t.cleanup();
});

const RUBBISH = "not a world any more\n".repeat(1000);

describe("a world that can't be read", () => {
  it("is named apart from the others, which are all there, and its files stay as they are", async () => {
    const fine = t.worlds.create({ name: "The good one", premise: "", style: "" });
    const lost = t.world;
    const called = lost.getMeta("name");
    const story = lost.createStory("Before", lost.listPeople()[0]!.id, "");
    t.app.setSetting("lastPlayed", { worldId: lost.id, storyId: story.id });
    const backups = new Backups({ app: t.app, worlds: t.worlds, dataDir: t.dir, busy: () => false });
    await backups.all();
    t.worlds.closeAll();
    const file = join(t.dir, "graph", `${lost.id}.graph`);
    writeFileSync(file, RUBBISH);
    const before = readdirSync(join(t.dir, "graph")).sort();

    const app = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", backups: { backups, dataDir: t.dir } } as never);
    const ask = async (): Promise<{ worlds: WorldSummary[]; unreadable: UnreadableWorld[] }> => {
      const res = await app.request("/api/worlds");
      expect(res.status).toBe(200);
      return res.json() as never;
    };
    const first = await ask();
    expect(first.worlds.map((w) => w.id)).toEqual([fine.id]);
    expect(first.unreadable).toEqual([{ id: lost.id, name: called, backedUpAt: expect.stringMatching(/^\d{4}-/) }]);
    expect(await ask()).toEqual(first);
    // Said in the log once, not each time the list is opened.
    expect(vi.mocked(console.error).mock.calls.filter(([said]) => String(said).includes("could not be opened"))).toHaveLength(1);

    // It was the last one played, and the page every other page needs still answers.
    const state = await app.request("/api/state");
    expect(state.status).toBe(200);
    expect(((await state.json()) as AppState).lastPlayed).toBeNull();

    expect(readFileSync(file, "utf8")).toBe(RUBBISH);
    expect(readdirSync(join(t.dir, "graph")).sort()).toEqual(before);
  });
});
