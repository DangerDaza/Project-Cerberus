// Small things found by playing it every day: what a refusal says, and how a
// world that came from a backup is told from the one it copies.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { Person, WorldDetail, WorldSummary } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: Hono;

beforeEach(() => {
  t = makeTestApp();
  t.connect({});
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(() => t.cleanup());

const HOST = { host: "localhost:42070" };

async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
  const res = await api.request(`http://localhost${path}`, {
    method,
    headers: { ...HOST, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as T };
}

const person = (over: Record<string, string>): Record<string, string> => ({
  name: "Wren Ashby",
  role: "cast",
  summary: "",
  look: "",
  voice: "",
  sampleLines: "",
  want: "",
  refuses: "",
  notes: "",
  privateNotes: "",
  ...over,
});

describe("a box that holds too much", () => {
  it("is refused by the name it has on the screen, with what it holds and what it takes", async () => {
    const refused = await call<{ error: string }>("POST", `/api/worlds/${t.world.id}/people`, person({ notes: "x".repeat(9412) }));
    expect(refused.status).toBe(400);
    expect(refused.json.error).toBe(
      "\u201cAnything else the narrator should know\u201d holds 9,412 characters, and 8,000 is the most it can take. Shorten it by 1,412 and save again.",
    );
    // Nothing was saved.
    expect((await call<WorldDetail>("GET", `/api/worlds/${t.world.id}`)).json.people.some((p) => p.name === "Wren Ashby")).toBe(false);
  });

  it("takes exactly as much as it says it does", async () => {
    const kept = await call<{ person: Person }>("POST", `/api/worlds/${t.world.id}/people`, person({ look: "x".repeat(4000) }));
    expect(kept.status).toBe(200);
    expect(kept.json.person.look).toHaveLength(4000);
  });

  it("still says how much when the box has no name of its own on the list", async () => {
    const refused = await call<{ error: string }>("PUT", `/api/worlds/${t.world.id}`, { name: "n".repeat(81), premise: "", style: "" });
    expect(refused.status).toBe(400);
    expect(refused.json.error).toBe('One of the boxes ("name") holds 81 characters, and 80 is the most it can take. Shorten it by 1 and save again.');
  });
});

describe("a world restored from a backup", () => {
  it("is marked as restored, and the world it was saved from is not", async () => {
    const backup = await api.request(`http://localhost/api/worlds/${t.world.id}/backup`, { headers: HOST });
    expect(backup.status).toBe(200);
    const restored = await api.request("http://localhost/api/worlds/restore", {
      method: "POST",
      headers: { ...HOST, "content-type": "application/octet-stream" },
      body: await backup.arrayBuffer(),
    });
    expect(restored.status).toBe(200);
    const copy = (await restored.json()) as WorldDetail;

    const listed = (await call<{ worlds: WorldSummary[] }>("GET", "/api/worlds")).json.worlds;
    const original = listed.find((w) => w.id === t.world.id)!;
    const again = listed.find((w) => w.id === copy.id)!;
    expect(again.name).toBe(original.name);
    expect(original.restoredAt).toBeNull();
    expect(Date.parse(again.restoredAt!)).toBeGreaterThan(Date.now() - 60_000);
  });
});
