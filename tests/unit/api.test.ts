import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Hono } from "hono";
import type { AppState, ConnectionTestResult, PlayState, World } from "../../src/shared/types.ts";
import { createApp } from "../../src/server/app.ts";
import { fakeAnthropic, type FakeServer } from "../helpers/fake-ai.ts";
import { makeTestApp, personId, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: Hono;
let server: FakeServer | undefined;

beforeEach(() => {
  t = makeTestApp();
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
});
afterEach(async () => {
  t.cleanup();
  await server?.close();
  server = undefined;
});

async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: T }> {
  const res = await api.request(`http://localhost${path}`, {
    method,
    headers: { host: "localhost:42070", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as T };
}

const standin = { name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "" };

describe("who may talk to Cerberus", () => {
  it("answers this PC's own browser", async () => {
    expect((await call("GET", "/api/state")).status).toBe(200);
    expect((await call("GET", "/api/state", undefined, { host: "127.0.0.1:42070" })).status).toBe(200);
  });

  it("turns away a request addressed to another name (DNS rebinding)", async () => {
    const res = await call<{ error: string }>("GET", "/api/state", undefined, { host: "evil.example:42070" });
    expect(res.status).toBe(403);
  });

  it("turns away a web page from somewhere else trying to use it", async () => {
    const res = await call<{ error: string }>("POST", "/api/connections", standin, { origin: "https://evil.example" });
    expect(res.status).toBe(403);
    expect(t.app.listConnections()).toHaveLength(0);
    const ok = await call("POST", "/api/connections", standin, { origin: "http://localhost:5173" });
    expect(ok.status).toBe(200);
  });

  it("can be told about another name it is allowed to answer to", async () => {
    const open = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", allowedHosts: ["cerberus.example"] });
    const res = await open.request("http://cerberus.example/api/state", { headers: { host: "cerberus.example" } });
    expect(res.status).toBe(200);
  });
});

describe("connections", () => {
  it("gives the first connection the narrator's job and never sends a key back", async () => {
    const res = await call<AppState>("POST", "/api/connections", {
      name: "My key",
      kind: "anthropic",
      baseUrl: "",
      apiKey: "sk-ant-secret-value-9876",
      defaultModel: "",
    });
    expect(res.status).toBe(200);
    expect(res.json.narrator.connectionId).toBe(res.json.connections[0]!.id);
    expect(res.json.connections[0]).toMatchObject({ hasKey: true, keyHint: "••••9876" });
    expect(JSON.stringify(res.json)).not.toContain("sk-ant-secret-value");
    expect(JSON.stringify((await call("GET", "/api/state")).json)).not.toContain("sk-ant-secret-value");
  });

  it("keeps the saved key when a connection is edited without typing it again", async () => {
    const made = await call<AppState>("POST", "/api/connections", { name: "Proxy", kind: "anthropic", baseUrl: "http://localhost:42068", apiKey: "abc12345", defaultModel: "" });
    const id = made.json.connections[0]!.id;
    await call("PUT", `/api/connections/${id}`, { name: "My proxy", kind: "anthropic", baseUrl: "http://localhost:42068/v1", apiKey: "", defaultModel: "claude-opus-5-6" });
    const row = t.app.getConnection(id)!;
    expect(row.name).toBe("My proxy");
    expect(row.api_key).toBe("abc12345");
  });

  it("explains what is wrong with a connection that can't be saved", async () => {
    const noName = await call<{ error: string }>("POST", "/api/connections", { ...standin, name: " " });
    expect(noName.status).toBe(400);
    expect(noName.json.error).toMatch(/name/);
    const badAddress = await call<{ error: string }>("POST", "/api/connections", { name: "x", kind: "openai", baseUrl: "localhost:1234", apiKey: "", defaultModel: "" });
    expect(badAddress.json.error).toMatch(/http:\/\//);
  });

  it("tests a connection before it is saved and reports what came back", async () => {
    server = await fakeAnthropic({ text: ["ready"] });
    const res = await call<ConnectionTestResult>("POST", "/api/connections/test", {
      name: "Proxy",
      kind: "anthropic",
      baseUrl: `${server.url}/v1`,
      apiKey: "",
      defaultModel: "",
    });
    expect(res.json.ok).toBe(true);
    expect(res.json.sample).toBe("ready");
    expect(res.json.model).toBe("claude-opus-5-6");
    expect(t.app.listConnections()).toHaveLength(0);
  });

  it("reports a failed test in plain words", async () => {
    const res = await call<ConnectionTestResult>("POST", "/api/connections/test", {
      name: "Proxy",
      kind: "anthropic",
      baseUrl: "http://127.0.0.1:1",
      apiKey: "",
      defaultModel: "",
    });
    expect(res.json.ok).toBe(false);
    expect(res.json.failure?.kind).toBe("unreachable");
  });

  it("forgets the narrator's connection when that connection is deleted", async () => {
    const made = await call<AppState>("POST", "/api/connections", standin);
    const id = made.json.connections[0]!.id;
    const after = await call<AppState>("DELETE", `/api/connections/${id}`);
    expect(after.json.connections).toHaveLength(0);
    expect(after.json.narrator.connectionId).toBeNull();
  });
});

describe("worlds and stories over the web address", () => {
  it("creates a world, a person and a story, and plays a turn", async () => {
    await call("POST", "/api/connections", standin);
    const world = await call<World>("POST", "/api/worlds", { name: "Saltmarsh", premise: "A drowned coast.", style: "" });
    expect(world.status).toBe(200);
    const made = await call<{ person: { id: number } }>("POST", `/api/worlds/${world.json.id}/people`, { name: "Mara", role: "player" });
    const story = await call<{ storyId: number }>("POST", `/api/worlds/${world.json.id}/stories`, {
      title: "Low tide",
      playerId: made.json.person.id,
      scene: { place: "The quay", storyTime: "", weather: "" },
      castIds: [],
      opening: "",
    });
    expect(story.status).toBe(200);
    const base = `/api/worlds/${world.json.id}/stories/${story.json.storyId}`;
    const w = t.worlds.get(world.json.id)!;
    await t.play.settled(w, story.json.storyId);

    const sent = await call<PlayState>("POST", `${base}/send`, { text: "I walk out along the quay.", note: "" });
    expect(sent.status).toBe(200);
    expect(sent.json.live).not.toBeNull();
    await t.play.settled(w, story.json.storyId);

    const state = await call<PlayState>("GET", base);
    expect(state.json.messages.map((m) => m.role)).toEqual(["event", "narrator", "player", "narrator"]);
    const last = state.json.messages.at(-1)!;
    const prompt = await call<{ system: unknown[] }>("GET", `${base}/messages/${last.id}/versions/${last.variant!.id}/prompt`);
    expect(prompt.status).toBe(200);
    expect(prompt.json.system).toHaveLength(3);

    const undone = await call<{ restored: { text: string }; state: PlayState }>("POST", `${base}/undo`);
    expect(undone.json.restored.text).toBe("I walk out along the quay.");
    expect(undone.json.state.messages).toHaveLength(2);
  });

  it("answers mistakes with a sentence, not a crash", async () => {
    expect((await call("GET", "/api/worlds/no-such-world")).status).toBe(404);
    expect((await call("GET", "/api/worlds/..%2F..%2Fetc")).status).toBe(404);
    expect((await call("GET", "/api/nope")).status).toBe(404);
    const noPlayer = await call<{ error: string }>("POST", `/api/worlds/${t.world.id}/stories`, { title: "x", playerId: 9999, scene: {}, castIds: [], opening: "" });
    expect(noPlayer.status).toBe(400);
    expect(noPlayer.json.error).toMatch(/who you play/);
    const res = await api.request("http://localhost/api/connections", { method: "POST", headers: { host: "localhost", "content-type": "application/json" }, body: "{not json" });
    expect(res.status).toBe(400);
  });

  it("keeps what a proof shows when it is sent from the screen, and only for proof", async () => {
    const nine = personId(t.world, "Nine Coins");
    const cover = {
      matter: "the evening of the storm",
      truth: "TRUTH-A she was up at the quarry",
      because: "",
      story: "she was at her sister's",
      admits: "",
      clues: [
        { what: "a bus ticket", where: "the kitchen table", innocent: "her sister lives out that way", proof: false, holds: "HOLDS-HINT never kept" },
        { what: "quarry dust in her coat pocket", where: "her coat in the hall", innocent: "", proof: true, holds: "HOLDS-PROOF grey dust and a stub of fuse" },
      ],
    };
    type Listed = { covers: { id: number; clues: { id: number; proof: boolean; holds?: string }[] }[] };
    const saved = await call<Listed>("PUT", `/api/worlds/${t.world.id}/people/${nine}/covers`, { covers: [cover], skill: "ordinary" });
    expect(saved.status).toBe(200);
    const [hint, proof] = saved.json.covers[0]!.clues;
    expect(hint).not.toHaveProperty("holds");
    expect(proof).toMatchObject({ proof: true, holds: "HOLDS-PROOF grey dust and a stub of fuse" });
    // Sent back as the screen got it, nothing is lost.
    const again = await call<Listed>("PUT", `/api/worlds/${t.world.id}/people/${nine}/covers`, { covers: [{ ...cover, id: saved.json.covers[0]!.id, clues: saved.json.covers[0]!.clues }], skill: "ordinary" });
    expect(again.json.covers[0]!.clues[1]).toMatchObject({ id: proof!.id, holds: "HOLDS-PROOF grey dust and a stub of fuse" });
  });

  it("refuses a person's name that would break the speaker tags", async () => {
    const res = await call<{ error: string }>("POST", `/api/worlds/${t.world.id}/people`, { name: "Bad [Name]", role: "cast" });
    expect(res.status).toBe(400);
    expect(t.world.listPeople().some((p) => p.name.includes("["))).toBe(false);
    expect(personId(t.world, "Nine Coins")).toBeGreaterThan(0);
  });
});
