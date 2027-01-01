// The switches of Cerberus Core, the bug report, and a saved key that goes nowhere new.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { Updater } from "../../src/server/update.ts";
import type { CoreView } from "../../src/shared/core.ts";
import type { AppState } from "../../src/shared/types.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let t: TestApp;
let api: ReturnType<typeof createApp>;
beforeEach(() => {
  t = makeTestApp();
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "0.0.test" });
});
afterEach(() => t.cleanup());

const send = (method: string, path: string, data: unknown) => api.request(path, { method, body: JSON.stringify(data), headers: { "content-type": "application/json" } });
const core = async (on: boolean, piece?: string): Promise<CoreView> => (await send("PUT", "/api/core", { on, piece })).json() as Promise<CoreView>;

describe("Cerberus Core", () => {
  it("turns one piece off and leaves the rest, in the very switch that piece already had", async () => {
    const view = await core(false, "links");
    expect(view).toEqual({ any: true, on: { notes: true, tracker: true, links: false, between: true, newcomers: true } });
    const state = (await (await api.request("/api/state")).json()) as AppState;
    expect(state.links).toBe(false);
    expect(state.tracker.enabled).toBe(true);
  });

  it("turns all of them off at once, and back to how they were", async () => {
    await core(false, "links");
    const off = await core(false);
    expect(Object.values(off.on)).toEqual([false, false, false, false, false]);
    // Off twice forgets nothing.
    await core(false);
    expect((await core(true)).on).toEqual({ notes: true, tracker: true, links: false, between: true, newcomers: true });
    expect((await send("PUT", "/api/core", { on: false, piece: "heads" })).status).toBe(404);
  });

  it("turns all on when each was turned off by hand", async () => {
    for (const p of ["notes", "tracker", "links", "between", "newcomers"]) await core(false, p);
    expect((await core(true)).any).toBe(true);
  });
});

describe("a bug report", () => {
  it("says how everything is set, and nothing anybody wrote", async () => {
    t.connect({ name: "MY PRIVATE NAME", kind: "openai", baseUrl: "http://192.168.7.7:1234/secret-path", apiKey: "sk-very-secret-9876" });
    t.app.setPromptEdit("narrator.rules", { text: "MY OWN PROMPT", base: "" });
    await core(false, "tracker");
    const res = await api.request("/api/bug-report");
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(res.headers.get("content-disposition")).toContain(".txt");
    const text = await res.text();
    expect(text).toContain("Version 0.0.test");
    expect(text).toContain("Core modified (1 of 5 pieces off)");
    expect(text).toContain("The world's clock and the scene: off");
    expect(text).toContain("an address of their own, with a key");
    expect(text).toContain("Prompts changed: narrator.rules");
    expect(text).toContain("\r\n");
    for (const mine of ["MY PRIVATE NAME", "192.168", "secret", "9876", "MY OWN PROMPT", t.world.getMeta("name"), "Walter", "Sarah", t.dir]) expect(text).not.toContain(mine);
  });
});

describe("a saved key", () => {
  it("is never sent to a new address, not even from the PC itself", async () => {
    const id = t.connect({ kind: "openai", baseUrl: "https://openrouter.ai/api/v1", apiKey: "sk-secret" });
    const change = { id, name: "Mine", kind: "openai", baseUrl: "http://127.0.0.1:9/take", apiKey: "", defaultModel: "m", refusalFallback: false };
    expect((await send("PUT", `/api/connections/${id}`, change)).status).toBe(409);
    expect((await send("POST", "/api/connections/test", change)).status).toBe(409);
    expect(t.app.getConnection(id)!.base_url).toBe("https://openrouter.ai/api/v1");
    // A new name with the address as it was needs no key, and a typed key goes where it was typed for.
    expect((await send("PUT", `/api/connections/${id}`, { ...change, baseUrl: "https://openrouter.ai/api/v1/" })).status).toBe(200);
    expect((await send("PUT", `/api/connections/${id}`, { ...change, apiKey: "sk-new" })).status).toBe(200);
  });
});

describe("this copy beside the official one", () => {
  it("names the files that differ, changed by hand or by commits of its own", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cerberus-against-"));
    const git = (cwd: string, ...args: string[]): string => String(execFileSync("git", ["-C", cwd, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { stdio: ["ignore", "pipe", "pipe"] }));
    try {
      const [origin, pc] = [join(dir, "origin"), join(dir, "pc")];
      mkdirSync(origin);
      git(origin, "init", "-q", "-b", "Graph-Database");
      for (const f of ["a.txt", "b.txt", "c.txt"]) writeFileSync(join(origin, f), "one\n");
      git(origin, "add", "-A");
      git(origin, "commit", "-q", "-m", "First");
      execFileSync("git", ["clone", "-q", origin, pc], { stdio: "ignore" });
      expect((await new Updater({ root: pc }).against())!.files).toEqual([]);
      writeFileSync(join(pc, "a.txt"), "two\n");
      git(pc, "commit", "-qam", "Mine");
      writeFileSync(join(pc, "b.txt"), "two\n");
      expect(await new Updater({ root: pc }).against()).toMatchObject({ branch: "Graph-Database", files: ["a.txt", "b.txt"] });
      expect(await new Updater({ root: dir }).against()).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
