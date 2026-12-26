// Deleting a world, a story, a person or a place, and putting each back.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { AppState, DeletedWorld, PlayState, WorldDetail, WorldSummary } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { makeTestApp, personId, startStory, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: Hono;

beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());

async function call<T>(method: string, path: string, body?: unknown, on: Hono = api): Promise<{ status: number; json: T }> {
  const res = await on.request(`http://localhost${path}`, {
    method,
    headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as T };
}

const at = (): string => `/api/worlds/${t.world.id}`;
const world = async (): Promise<WorldDetail> => (await call<WorldDetail>("GET", at())).json;

describe("deleting a story", () => {
  it("takes it off the list, refuses its address in words, and keeps everything for putting back", async () => {
    const storyId = await startStory(t);
    t.play.send(t.world, storyId, { text: "Sam hangs up his coat.", note: "" });
    await t.play.settled(t.world, storyId);
    const before = (await call<PlayState>("GET", `${at()}/stories/${storyId}`)).json;

    const gone = await call<WorldDetail>("DELETE", `${at()}/stories/${storyId}`);
    expect(gone.status).toBe(200);
    expect(gone.json.stories).toHaveLength(0);
    expect(gone.json.deleted.stories).toMatchObject([{ id: storyId, name: "A quiet night" }]);

    const asked = await call<{ error: string }>("GET", `${at()}/stories/${storyId}`);
    expect(asked.status).toBe(404);
    expect(asked.json.error).toMatch(/was deleted.*put back/);
    // Nothing can be sent into it either.
    expect((await call("POST", `${at()}/stories/${storyId}/send`, { text: "Hello?", note: "" })).status).toBe(404);
    // The world's summary stops counting it.
    const listed = (await call<{ worlds: WorldSummary[] }>("GET", "/api/worlds")).json.worlds;
    expect(listed.find((w) => w.id === t.world.id)?.storyCount).toBe(0);

    const back = await call<WorldDetail>("POST", `${at()}/stories/${storyId}/restore`);
    expect(back.status).toBe(200);
    expect(back.json.stories.map((s) => s.id)).toEqual([storyId]);
    expect(back.json.deleted.stories).toHaveLength(0);
    const after = (await call<PlayState>("GET", `${at()}/stories/${storyId}`)).json;
    expect(after.messages.map((m) => m.text)).toEqual(before.messages.map((m) => m.text));
    expect(after.cast).toEqual(before.cast);
  });

  it("is refused while the narrator is still writing in it", async () => {
    const storyId = await startStory(t);
    process.env.CERBERUS_STANDIN_DELAY_MS = "40";
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-slow" });
    t.play.send(t.world, storyId, { text: "Sam waits.", note: "" });
    const res = await call<{ error: string }>("DELETE", `${at()}/stories/${storyId}`);
    expect(res.status).toBe(409);
    expect(res.json.error).toMatch(/still writing/);
    t.play.stop(t.world, storyId);
    await t.play.settled(t.world, storyId);
    expect((await call("DELETE", `${at()}/stories/${storyId}`)).status).toBe(200);
  });

  it("stops Continue where you left off from leading to it", async () => {
    const storyId = await startStory(t);
    expect((await call<AppState>("GET", "/api/state")).json.lastPlayed).toEqual({ worldId: t.world.id, storyId });
    await call("DELETE", `${at()}/stories/${storyId}`);
    expect((await call<AppState>("GET", "/api/state")).json.lastPlayed).toBeNull();
    await call("POST", `${at()}/stories/${storyId}/restore`);
    expect((await call<AppState>("GET", "/api/state")).json.lastPlayed).toEqual({ worldId: t.world.id, storyId });
  });

  it("says so when there is no such story, or it is not deleted", async () => {
    expect((await call("DELETE", `${at()}/stories/99`)).status).toBe(404);
    const storyId = await startStory(t);
    expect((await call("POST", `${at()}/stories/${storyId}/restore`)).status).toBe(404);
  });
});

describe("giving a story another title", () => {
  it("changes the title everywhere it is read", async () => {
    const storyId = await startStory(t);
    const res = await call<WorldDetail>("PUT", `${at()}/stories/${storyId}`, { title: "  A loud night " });
    expect(res.status).toBe(200);
    expect(res.json.stories[0]?.title).toBe("A loud night");
    expect((await call<PlayState>("GET", `${at()}/stories/${storyId}`)).json.story.title).toBe("A loud night");
  });

  it("refuses an empty title and a story that is not there", async () => {
    const storyId = await startStory(t);
    const empty = await call<{ error: string }>("PUT", `${at()}/stories/${storyId}`, { title: "   " });
    expect(empty.status).toBe(400);
    expect(empty.json.error).toMatch(/title/);
    expect((await call("PUT", `${at()}/stories/99`, { title: "Nothing" })).status).toBe(404);
  });
});

describe("deleting a person", () => {
  it("refuses the one you play in a story, and names the story", async () => {
    await startStory(t);
    const sam = personId(t.world, "Sam Calloway");
    const res = await call<{ error: string }>("DELETE", `${at()}/people/${sam}`);
    expect(res.status).toBe(409);
    expect(res.json.error).toContain("A quiet night");
    expect((await world()).people.some((p) => p.id === sam)).toBe(true);
  });

  it("takes them out of the lists and out of the scene, and puts them back where they were", async () => {
    const storyId = await startStory(t);
    const nine = personId(t.world, "Nine Coins");
    const story = async (): Promise<PlayState> => (await call<PlayState>("GET", `${at()}/stories/${storyId}`)).json;
    expect((await story()).cast.some((c) => c.personId === nine && c.present)).toBe(true);

    const gone = await call<WorldDetail>("DELETE", `${at()}/people/${nine}`);
    expect(gone.status).toBe(200);
    expect(gone.json.people.some((p) => p.id === nine)).toBe(false);
    expect(gone.json.deleted.people).toMatchObject([{ id: nine, name: "Nine Coins" }]);
    const without = await story();
    expect(without.people.some((p) => p.id === nine)).toBe(false);
    expect(without.cast.some((c) => c.personId === nine)).toBe(false);

    // To everything that asks, they are not there: they can't be changed, brought into a scene, or cast in a new story.
    expect((await call("PUT", `${at()}/people/${nine}`, { name: "Somebody else", role: "cast" })).status).toBe(404);
    expect((await call("POST", `${at()}/stories/${storyId}/scene/cast`, { personId: nine, present: true, state: "" })).status).toBe(404);
    expect((await call("DELETE", `${at()}/people/${nine}`)).status).toBe(404);
    // The story still plays without them.
    t.play.send(t.world, storyId, { text: "Sam sits down alone.", note: "" });
    await t.play.settled(t.world, storyId);
    expect((await story()).messages.at(-1)?.variant?.status).toBe("done");

    const back = await call<WorldDetail>("POST", `${at()}/people/${nine}/restore`);
    // Nothing that was tried while they were gone changed them.
    expect(back.json.people.find((p) => p.id === nine)?.name).toBe("Nine Coins");
    expect(back.json.deleted.people).toHaveLength(0);
    expect((await story()).cast.some((c) => c.personId === nine && c.present)).toBe(true);
  });

  it("can be deleted once the story they were played in is deleted, and comes back with that story", async () => {
    const storyId = await startStory(t);
    const sam = personId(t.world, "Sam Calloway");
    await call("DELETE", `${at()}/stories/${storyId}`);
    expect((await call("DELETE", `${at()}/people/${sam}`)).status).toBe(200);

    const back = await call<WorldDetail>("POST", `${at()}/stories/${storyId}/restore`);
    expect(back.json.people.some((p) => p.id === sam)).toBe(true);
    expect((await call<PlayState>("GET", `${at()}/stories/${storyId}`)).json.story.playerId).toBe(sam);
  });
});

describe("deleting a place", () => {
  it("takes it off the list and puts it back", async () => {
    const place = (await world()).places[0]!;
    const gone = await call<WorldDetail>("DELETE", `${at()}/places/${place.id}`);
    expect(gone.json.places.some((p) => p.id === place.id)).toBe(false);
    expect(gone.json.deleted.places).toMatchObject([{ id: place.id, name: place.name }]);
    expect((await call("PUT", `${at()}/places/${place.id}`, { name: "Elsewhere", description: "", area: "" })).status).toBe(404);
    expect((await call("DELETE", `${at()}/places/${place.id}`)).status).toBe(404);

    const back = await call<WorldDetail>("POST", `${at()}/places/${place.id}/restore`);
    expect(back.json.places.find((p) => p.id === place.id)).toEqual(place);
  });
});

describe("deleting a whole world", () => {
  const deleted = async (): Promise<DeletedWorld[]> => (await call<{ worlds: DeletedWorld[] }>("GET", "/api/deleted-worlds")).json.worlds;

  it("moves its file aside, whole, and puts it back as it was", async () => {
    const storyId = await startStory(t);
    const id = t.world.id;
    const before = (await call<PlayState>("GET", `${at()}/stories/${storyId}`)).json;

    expect((await call("DELETE", `/api/worlds/${id}`)).status).toBe(200);
    expect((await call<{ worlds: WorldSummary[] }>("GET", "/api/worlds")).json.worlds).toHaveLength(0);
    const asked = await call<{ error: string }>("GET", `/api/worlds/${id}`);
    expect(asked.status).toBe(404);
    expect(asked.json.error).toMatch(/was deleted.*put back/);
    expect(await deleted()).toMatchObject([{ id, name: "Tallow Row" }]);
    // The file is not destroyed: it waits in a folder beside the others.
    expect(existsSync(join(t.dir, "graph", `${id}.graph`))).toBe(false);
    expect(readdirSync(join(t.dir, "graph", "deleted"))).toEqual([`${id}.graph`]);
    expect((await call<AppState>("GET", "/api/state")).json.lastPlayed).toBeNull();

    const back = await call<WorldDetail>("POST", `/api/deleted-worlds/${id}/restore`);
    expect(back.status).toBe(200);
    expect(back.json.id).toBe(id);
    expect(await deleted()).toHaveLength(0);
    const after = (await call<PlayState>("GET", `/api/worlds/${id}/stories/${storyId}`)).json;
    expect(after.messages.map((m) => m.text)).toEqual(before.messages.map((m) => m.text));
  });

  it("is refused while a reply is being written in it", async () => {
    const storyId = await startStory(t);
    process.env.CERBERUS_STANDIN_DELAY_MS = "40";
    t.app.setNarrator({ ...t.app.getNarrator(), model: "stand-in-slow" });
    t.play.send(t.world, storyId, { text: "Sam waits.", note: "" });
    const res = await call<{ error: string }>("DELETE", `/api/worlds/${t.world.id}`);
    expect(res.status).toBe(409);
    expect(res.json.error).toMatch(/still writing/);
    t.play.stop(t.world, storyId);
    await t.play.settled(t.world, storyId);
  });

  it("is destroyed only by deleting it for good, and only at the PC", async () => {
    const id = t.world.id;
    await call("DELETE", `/api/worlds/${id}`);

    // A world still on the list can't be destroyed in one step.
    const other = t.worlds.create({ name: "Another", premise: "", style: "" });
    expect((await call("DELETE", `/api/deleted-worlds/${other.id}`)).status).toBe(404);
    expect(t.worlds.get(other.id)).toBeDefined();

    expect((await call("DELETE", `/api/deleted-worlds/${id}`)).status).toBe(200);
    expect(await deleted()).toHaveLength(0);
    expect(readdirSync(join(t.dir, "graph", "deleted"))).toEqual([]);
    expect((await call("POST", `/api/deleted-worlds/${id}/restore`)).status).toBe(404);
  });

  it("never reaches outside the folder of deleted worlds", async () => {
    await call("DELETE", `/api/worlds/${t.world.id}`);
    for (const name of ["..%2F..%2Fapp", "..", "%2e%2e", "settings.graph"]) {
      expect((await call("DELETE", `/api/deleted-worlds/${name}`)).status).toBe(404);
      expect((await call("POST", `/api/deleted-worlds/${name}/restore`)).status).toBe(404);
    }
    expect(existsSync(join(t.dir, "settings.graph"))).toBe(true);
  });
});
