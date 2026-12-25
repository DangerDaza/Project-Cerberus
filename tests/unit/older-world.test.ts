// A world saved by an older Cerberus has to open in this one with nothing lost.
//
// The file in tests/fixtures/older-world was written by the version that came
// before the new look (data version 3: a story and its memory, and none of the
// tables added since), playing a made-up story with the stand-in: three
// scenes, other versions of a reply, a line edited by hand, a roll of the
// dice, Undo, someone leaving and coming back, notes kept, pinned, corrected,
// ended and removed by hand, and a scene's account written by hand. Beside it
// is what that version itself showed of it.
//
// Every later version has to show the same and has to be able to play on.
// When the data version goes up this test needs no change, which is the point
// of it: it fails if a later step drops or rewrites what an older world holds.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { openAsIs } from "../../src/server/db/sqlite.ts";
import type { WorldDb } from "../../src/server/db/worlddb.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

const fixture = (name: string): URL => new URL(`../fixtures/older-world/${name}`, import.meta.url);
const SHOWN = JSON.parse(readFileSync(fixture("as-the-older-version-showed-it.json"), "utf8")) as {
  worldId: string;
  storyId: number;
  state: { messages: unknown[]; scenes: unknown[] };
  memory: { facts: unknown[] };
  world: { people: unknown[]; places: unknown[] };
};
const OLDER_DATA_VERSION = 3;

/**
 * Where what is shown now differs from what the older version showed. Only
 * what the older version showed is looked at: anything new beside it is fine.
 */
function differences(older: unknown, now: unknown, path: string, out: string[] = []): string[] {
  if (out.length >= 20) return out;
  if (older === null || typeof older !== "object") {
    if (JSON.stringify(older) !== JSON.stringify(now)) out.push(`${path}: was ${JSON.stringify(older)}, is ${JSON.stringify(now)}`);
    return out;
  }
  if (now === null || typeof now !== "object") {
    out.push(`${path}: was there, is ${JSON.stringify(now)}`);
    return out;
  }
  if (Array.isArray(older)) {
    if (!Array.isArray(now) || now.length !== older.length) out.push(`${path}: held ${older.length}, holds ${Array.isArray(now) ? now.length : "no list"}`);
    older.forEach((one, i) => differences(one, (now as unknown[])[i], `${path}[${i}]`, out));
    return out;
  }
  for (const [key, value] of Object.entries(older)) differences(value, (now as Record<string, unknown>)[key], `${path}.${key}`, out);
  return out;
}

describe("a world saved by an older version of Cerberus", () => {
  let t: TestApp;
  let api: Hono;
  let file: string;
  const at = `/api/worlds/${SHOWN.worldId}`;
  const story = `${at}/stories/${SHOWN.storyId}`;

  beforeEach(() => {
    t = makeTestApp();
    t.connect({});
    // Always a copy: opening the file brings it up to date, and the fixture must stay as the older version left it.
    file = join(t.dir, "worlds", `${SHOWN.worldId}.db`);
    writeFileSync(file, gunzipSync(readFileSync(fixture("world-at-data-version-3.db.gz"))));
    api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  });
  afterEach(() => t.cleanup());

  const get = async <T>(path: string): Promise<T> => {
    const res = await api.request(path);
    expect(res.status, path).toBe(200);
    return (await res.json()) as T;
  };
  const opened = (): WorldDb => {
    const world = t.worlds.get(SHOWN.worldId);
    if (!world) throw new Error("The older world is not on the list.");
    return world;
  };
  const dataVersion = (world: WorldDb): number => world.db.get<{ user_version: number }>("PRAGMA user_version")?.user_version ?? 0;

  it("is the older kind of file, and holds a story worth the test", () => {
    const db = openAsIs(file);
    try {
      expect(db.get<{ user_version: number }>("PRAGMA user_version")?.user_version).toBe(OLDER_DATA_VERSION);
    } finally {
      db.close();
    }
    expect(SHOWN.state.messages.length).toBeGreaterThan(40);
    expect(SHOWN.state.scenes).toHaveLength(3);
    expect(SHOWN.memory.facts.length).toBeGreaterThan(5);
  });

  it("opens with every line, version, scene, person, place and note the older version showed", async () => {
    expect(differences(SHOWN.state, await get(story), "story")).toEqual([]);
    expect(differences(SHOWN.memory, await get(`${at}/memory`), "memory")).toEqual([]);
    expect(differences(SHOWN.world, await get(at), "world")).toEqual([]);
    // It was brought up to date on the way, and it is whole.
    const world = opened();
    expect(dataVersion(world)).toBeGreaterThan(OLDER_DATA_VERSION);
    expect(world.db.get<{ integrity_check: string }>("PRAGMA integrity_check")?.integrity_check).toBe("ok");
    expect(world.db.all("PRAGMA foreign_key_check")).toEqual([]);
    // And it is on the list of worlds with its story.
    const { worlds } = await get<{ worlds: { id: string; storyCount: number }[] }>("/api/worlds");
    expect(worlds.find((w) => w.id === SHOWN.worldId)?.storyCount).toBe(1);
  });

  it("answers on every page that only reads, the ones built since included", async () => {
    const pages = [
      `${story}/now`,
      `${story}/quests`,
      `${story}/heard`,
      `${story}/changes`,
      `${story}/live`,
      `${story}/usage`,
      `${at}/arcs`,
      `${at}/conditions`,
      `${at}/covers`,
      `${at}/material`,
      `${at}/moves`,
      `${at}/rumours`,
      `${at}/lore`,
      `${at}/rulebook`,
      `${at}/tracker-fields`,
      `${at}/chats/old-lines`,
    ];
    for (const path of pages) await get(path);
    for (const path of [`${story}/file`, `${at}/backup`]) expect((await api.request(path)).status, path).toBe(200);
    // Looking at all of that changed nothing the older version showed.
    expect(differences(SHOWN.state, await get(story), "story")).toEqual([]);
    expect(differences(SHOWN.memory, await get(`${at}/memory`), "memory")).toEqual([]);
  });

  it("can be played on, and Undo reaches back into what the older version wrote without disturbing the rest", async () => {
    const world = opened();
    const lines = (): string[] => t.play.getState(world, SHOWN.storyId).messages.map((m) => `${m.id} ${m.role} ${m.kind ?? ""} ${m.text} ${m.variantCount}`);
    const before = lines();
    const factsBefore = (await get<{ facts: { id: number; text: string }[] }>(`${at}/memory`)).facts;

    t.play.send(world, SHOWN.storyId, { text: "I put the cups away.", note: "" });
    await t.play.settled(world, SHOWN.storyId);
    const played = t.play.getState(world, SHOWN.storyId);
    expect(played.messages.length).toBeGreaterThan(before.length);
    expect(played.messages.at(-1)?.role).toBe("narrator");
    expect(played.messages.at(-1)?.variant?.status).toBe("done");
    expect(played.notes.state).toBe("done");
    // The older lines stand as they were, in front of the new ones.
    expect(lines().slice(0, before.length)).toEqual(before);

    // Undo: the new exchange first, then three exchanges the older version wrote.
    for (let i = 0; i < 4; i++) t.play.undo(world, SHOWN.storyId);
    const left = lines();
    expect(left.length).toBeLessThan(before.length);
    expect(left.length).toBeGreaterThan(before.length - 20);
    expect(left).toEqual(before.slice(0, left.length));

    // Every note the older version held is still held, word for word.
    const factsAfter = new Map((await get<{ facts: { id: number; text: string }[] }>(`${at}/memory`)).facts.map((f) => [f.id, f.text]));
    for (const f of factsBefore) expect(factsAfter.get(f.id), `note ${f.id}`).toBe(f.text);
    expect(world.db.all("PRAGMA foreign_key_check")).toEqual([]);
  });

  it("restores from a backup file the older version saved, as a new world that reads the same", async () => {
    const res = await api.request("/api/worlds/restore", { method: "POST", headers: { "content-type": "application/octet-stream" }, body: gunzipSync(readFileSync(fixture("world-at-data-version-3.db.gz"))) });
    expect(res.status).toBe(200);
    const restored = (await res.json()) as { id: string };
    expect(restored.id).not.toBe(SHOWN.worldId);
    const state = await get<{ world: { id: string } }>(`/api/worlds/${restored.id}/stories/${SHOWN.storyId}`);
    // All but the world's own id, which a restored copy is given afresh.
    expect(differences({ ...SHOWN.state, world: undefined }, { ...state, world: undefined }, "story")).toEqual([]);
  });
});
