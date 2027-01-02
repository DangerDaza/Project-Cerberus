// Each world has settings of its own, over the ones Cerberus had before there were any.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { inWorld } from "../../src/server/atworld.ts";
import type { WorldDb } from "../../src/server/db/worlddb.ts";
import type { AppState } from "../../src/shared/types.ts";
import { WORLD_HEADER } from "../../src/shared/worldheader.ts";
import { SETTINGS_SECTIONS } from "../../src/web/screens/settingsOrder.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let other: WorldDb;
let server: ReturnType<typeof createApp>;
beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  server = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
  other = t.worlds.create({ name: "Elsewhere", premise: "", style: "" });
});
afterEach(() => t.cleanup());

const state = async (of?: string): Promise<AppState> => (await (await server.request("/api/state", of ? { headers: { [WORLD_HEADER]: of } } : {})).json()) as AppState;
const put = (path: string, of: string | null, body: unknown, method = "PUT"): Promise<Response> =>
  Promise.resolve(server.request(path, { method, headers: { "content-type": "application/json", ...(of ? { [WORLD_HEADER]: of } : {}) }, body: JSON.stringify(body) }));

describe("a world's own settings", () => {
  it("are changed in that world and in no other", async () => {
    const before = await state();
    expect((await put("/api/newcomers", t.world.id, { on: !before.newcomers })).ok).toBe(true);
    await put("/api/narrator", t.world.id, { ...before.narrator, model: "stand-in-two" });
    expect(await state(t.world.id)).toMatchObject({ settingsOf: t.world.id, newcomers: !before.newcomers, narrator: { model: "stand-in-two" } });
    expect(await state(other.id)).toMatchObject({ settingsOf: other.id, newcomers: before.newcomers, narrator: { model: before.narrator.model } });
    expect(await state()).toMatchObject({ settingsOf: null, newcomers: before.newcomers });
  });

  it("go on from what Cerberus was set to, until the world sets its own", async () => {
    await put("/api/links", null, { on: false });
    expect((await state(t.world.id)).links).toBe(false);
    await put("/api/links", other.id, { on: true });
    await put("/api/links", null, { on: false });
    expect([(await state(t.world.id)).links, (await state(other.id)).links]).toEqual([false, true]);
  });

  it("are not handed on to a request that names no world, whatever was going on as it came in", async () => {
    const before = await state();
    await put("/api/newcomers", t.world.id, { on: !before.newcomers });
    const got = await inWorld(t.world, () => state());
    expect(got).toMatchObject({ settingsOf: null, newcomers: before.newcomers });
  });

  it("hold for what the story does, and not only for the page", () => {
    const job = inWorld(t.world, () => t.app.getNarrator());
    inWorld(t.world, () => t.app.setNarrator({ ...job, model: "only-here" }));
    expect(inWorld(t.world, () => t.app.getNarrator().model)).toBe("only-here");
    expect(inWorld(other, () => t.app.getNarrator().model)).not.toBe("only-here");
  });

  it("leave the look the same everywhere", async () => {
    await put("/api/look", t.world.id, { chosen: "block" });
    expect((await state(other.id)).look.chosen).toBe("block");
  });

  it("are copied whole, and part ways again after", async () => {
    await put("/api/ideas", other.id, { on: true });
    await put("/api/prompts/" + (await firstPrompt()), other.id, { text: "Say it shorter." });
    const copied = (await (await put(`/api/worlds/${t.world.id}/settings/copy`, null, { from: other.id }, "POST")).json()) as AppState;
    expect(copied).toMatchObject({ settingsOf: t.world.id, ideas: true });
    await put("/api/ideas", t.world.id, { on: false });
    expect((await state(other.id)).ideas).toBe(true);
  });

  it("can be what a new world starts with", async () => {
    await put("/api/word", other.id, { on: true });
    const made = (await (await put("/api/worlds", null, { name: "New", premise: "", style: "", settingsFrom: other.id }, "POST")).json()) as { id: string };
    const plain = (await (await put("/api/worlds", null, { name: "Plain", premise: "", style: "" }, "POST")).json()) as { id: string };
    expect([(await state(made.id)).word, (await state(plain.id)).word]).toEqual([true, false]);
  });

  it("fall back to Cerberus's AI when the connection a world used is deleted", async () => {
    const base = (await state()).narrator.connectionId;
    const second = t.app.createConnection({ name: "Second", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
    await put("/api/narrator", t.world.id, { ...(await state()).narrator, connectionId: second.id, model: "" });
    expect((await state(t.world.id)).narrator.connectionId).toBe(second.id);
    await put(`/api/connections/${second.id}`, t.world.id, {}, "DELETE");
    expect((await state(t.world.id)).narrator.connectionId).toBe(base);
  });

  it("name the world to show first when none was asked for, and take a world that is gone for none", async () => {
    expect((await state()).settingsFirst).not.toBeNull();
    expect(await state("no-such-world")).toMatchObject({ settingsOf: null });
  });

  const firstPrompt = async (): Promise<string> => ((await (await server.request("/api/prompts")).json()) as { prompts: { id: string }[] }).prompts[0]!.id;
});

describe("the list of Settings", () => {
  it("names every part once, and no section by a longer name that holds another's", () => {
    const parts = SETTINGS_SECTIONS.flatMap((s) => s.parts);
    expect(new Set(parts.map(([id]) => id)).size).toBe(parts.length);
    for (const a of SETTINGS_SECTIONS) for (const b of SETTINGS_SECTIONS) if (a !== b) expect(a.name).not.toContain(b.name);
  });
});
