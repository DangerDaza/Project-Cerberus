// A person's colour and the look of a story, as they are kept.

import { afterEach, beforeEach, expect, it } from "vitest";
import type { Hono } from "hono";
import type { AppState, Person, World } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { makeTestApp, personId, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: Hono;

beforeEach(() => {
  t = makeTestApp();
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());

const call = async (method: string, path: string, data?: unknown): Promise<Response> =>
  api.request(`http://localhost${path}`, { method, headers: { host: "localhost:42070", "content-type": "application/json" }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });

it("keeps a person's colour, leaves it alone when a form sends none, and gives the picking back when it is emptied", async () => {
  const name = t.world.listPeople()[0]!.name;
  const at = `/api/worlds/${t.world.id}/people/${personId(t.world, name)}`;
  const now = (): Person => t.world.getPerson(personId(t.world, name))!;
  const { id: _id, picture: _picture, colour, ...plain } = now();
  expect(colour).toBe("");

  const world = (await (await call("PUT", at, { ...plain, colour: "#C9A0DC" })).json()) as World;
  expect(world.people.find((p) => p.name === name)!.colour).toBe("#c9a0dc");
  await call("PUT", at, { ...plain, summary: "Changed." });
  expect(now()).toMatchObject({ summary: "Changed.", colour: "#c9a0dc" });

  const wrong = await call("PUT", at, { ...plain, colour: "lilac" });
  expect(wrong.status).toBe(400);
  expect(now().colour).toBe("#c9a0dc");

  await call("PUT", at, { ...plain, colour: "" });
  expect(now().colour).toBe("");
});

it("keeps how a story is drawn, a piece at a time", async () => {
  const look = async (): Promise<AppState["storyLook"]> => ((await (await call("GET", "/api/state")).json()) as AppState).storyLook;
  expect(await look()).toEqual({ chat: "rows", cast: true, scene: "none" });
  await call("PUT", "/api/storylook", { chat: "cards" });
  await call("PUT", "/api/storylook", { cast: false });
  await call("PUT", "/api/storylook", { scene: "dungeon" });
  expect(await look()).toEqual({ chat: "cards", cast: false, scene: "dungeon" });
  await call("PUT", "/api/storylook", { chat: "bubbles" });
  await call("PUT", "/api/storylook", { scene: "beach" });
  expect(await look()).toMatchObject({ chat: "cards", scene: "dungeon" });
});
