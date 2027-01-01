// Extensions: what a cerberus.json may say, the folder each has, fetching from
// GitHub at an exact version, the closed-off page, and asking an AI within a limit.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { GitHub } from "../../src/server/extensions/github.ts";
import { Extensions } from "../../src/server/extensions/store.ts";
import { readManifest, repoIn, type Extension, type Offered } from "../../src/shared/extensions.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { TRIAL } from "../helpers/extension.ts";

const COMMIT = "a".repeat(40);
let t: TestApp;
let dir: string;
let now: Date;
let store: Extensions;
let api: ReturnType<typeof createApp>;
let asked: string[];
let onGitHub: Record<string, string>;
beforeEach(() => {
  t = makeTestApp();
  dir = mkdtempSync(join(tmpdir(), "cerberus-ext-"));
  now = new Date("2027-01-02T12:00:00");
  store = new Extensions(dir, () => now);
  asked = [];
  onGitHub = {
    "https://api.github.com/repos/someone/trial/commits/HEAD": COMMIT,
    [`https://raw.githubusercontent.com/someone/trial/${COMMIT}/cerberus.json`]: TRIAL.manifest,
    [`https://raw.githubusercontent.com/someone/trial/${COMMIT}/trial.js`]: TRIAL.code,
    [`https://raw.githubusercontent.com/someone/trial/${COMMIT}/trial.css`]: TRIAL.style,
  };
  const github = new GitHub((url) => {
    asked.push(url);
    const text = onGitHub[url];
    return Promise.resolve(text === undefined ? new Response("", { status: 404 }) : new Response(text));
  });
  api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "0.0.test", extensions: store, github });
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  t.cleanup();
});
const send = (method: string, path: string, data: unknown = {}) => api.request(path, { method, body: JSON.stringify(data), headers: { "content-type": "application/json" } });
const list = async (): Promise<Extension[]> => ((await (await api.request("/api/extensions")).json()) as { extensions: Extension[] }).extensions;

describe("cerberus.json", () => {
  const wrong = (change: object): string => {
    const got = readManifest(JSON.stringify({ ...(JSON.parse(TRIAL.manifest) as object), ...change }));
    return "why" in got ? got.why : "";
  };
  it("is read when it is right, and told what is wrong when it is not", () => {
    expect(readManifest(TRIAL.manifest)).toMatchObject({ name: "Trial", uses: ["story", "send", "ai"], code: "trial.js" });
    expect(wrong({ format: 2 })).toContain("newer Cerberus");
    expect(wrong({ name: " " })).toContain("no name");
    expect(wrong({ uses: ["files"] })).toContain('"files"');
    for (const code of ["../app.js", "/etc/x.js", "a//b.js", "x.txt", "https://a.b/c.js"]) expect(wrong({ code })).toContain(".js");
    expect("why" in readManifest("[")).toBe(true);
  });
  it("finds the repository in a link", () => {
    for (const link of ["someone/trial", "https://github.com/someone/trial", "github.com/someone/trial.git", "https://github.com/someone/trial/tree/main?x=1"]) expect(repoIn(link)).toBe("someone/trial");
    for (const link of ["", "trial", "https://evil.com/someone/trial", "https://github.com.evil.com/a/b", "someone/.."]) expect(repoIn(link)).toBeNull();
  });
});

describe("putting one in", () => {
  it("shows it first, then puts in exactly the version that was shown", async () => {
    const offer = (await (await send("POST", "/api/extensions/look", { repo: "https://github.com/someone/trial" })).json()) as Offered;
    expect(offer).toMatchObject({ repo: "someone/trial", commit: COMMIT, here: null });
    expect(await list()).toEqual([]);
    expect((await send("POST", "/api/extensions", { repo: offer.repo, commit: offer.commit })).status).toBe(200);
    expect(await list()).toMatchObject([{ id: "someone--trial", on: true, commit: COMMIT, dayCap: 0.5 }]);
    expect(asked.slice(-3).every((u) => u.includes(COMMIT))).toBe(true);
    expect((await send("POST", "/api/extensions", { repo: offer.repo, commit: "main" })).status).toBe(400);
  });

  it("keeps what was chosen and kept when a newer one takes its place, and says what it newly asks for", async () => {
    await send("POST", "/api/extensions", { repo: "someone/trial", commit: COMMIT });
    await send("PUT", "/api/extensions/someone--trial", { on: false, dayCap: 999 });
    await send("PUT", "/api/extensions/someone--trial/saved", { value: { a: 1 } });
    onGitHub[`https://raw.githubusercontent.com/someone/trial/${COMMIT}/cerberus.json`] = JSON.stringify({ ...(JSON.parse(TRIAL.manifest) as object), uses: [] });
    await send("POST", "/api/extensions", { repo: "someone/trial", commit: COMMIT });
    onGitHub[`https://raw.githubusercontent.com/someone/trial/${COMMIT}/cerberus.json`] = TRIAL.manifest;
    const offer = (await (await send("POST", "/api/extensions/look", { repo: "someone/trial" })).json()) as Offered;
    expect(offer.here).toEqual({ version: "1.0", newUses: ["story", "send", "ai"] });
    expect(await list()).toMatchObject([{ on: false, dayCap: 20, uses: [] }]);
    expect(store.saved("someone--trial")).toEqual({ a: 1 });
    await send("DELETE", "/api/extensions/someone--trial");
    expect(await list()).toEqual([]);
    expect((await send("DELETE", "/api/extensions/..%2F..")).status).toBe(404);
  });
});

describe("its page", () => {
  it("is closed off, holds its code, and is refused while it is off", async () => {
    await send("POST", "/api/extensions/files", TRIAL);
    const res = await api.request("/api/extensions/here--trial/frame");
    const rules = res.headers.get("content-security-policy")!;
    for (const rule of ["sandbox allow-scripts", "default-src 'none'", "connect-src 'none'", "form-action 'none'", "frame-ancestors 'self'"]) expect(rules).toContain(rule);
    expect(rules).not.toContain("allow-same-origin");
    const html = await res.text();
    expect(html.match(/<\/script>/g)).toHaveLength(2 + 1); // the bridge, the code, and the style's own words, which stand inside a style sheet
    expect(html.match(/<\/style>/g)).toHaveLength(2);
    // Every other page may show frames of its own only, and be shown in none.
    const page = await api.request("/api/state");
    expect(page.headers.get("x-frame-options")).toBeTruthy();
    await send("PUT", "/api/extensions/here--trial", { on: false });
    expect((await api.request("/api/extensions/here--trial/frame")).status).toBe(409);
  });
});

describe("asking an AI", () => {
  it("is answered with the words alone, counted, and stopped at its limit until the next day", async () => {
    await send("POST", "/api/connections", { name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "" });
    await send("POST", "/api/extensions/files", TRIAL);
    const ask = () => send("POST", "/api/extensions/here--trial/ask", { text: "Say hello." });
    const first = await ask();
    expect(first.status).toBe(200);
    expect(Object.keys((await first.json()) as object)).toEqual(["text"]);
    expect((await list())[0]!.today.asked).toBe(1);
    store.spent("here--trial", 0.6);
    const stopped = await ask();
    expect(stopped.status).toBe(429);
    now = new Date("2027-01-03T08:00:00");
    expect((await ask()).status).toBe(200);
    expect((await list())[0]!.totalUsd).toBeGreaterThanOrEqual(0.6);
  });

  it("is refused to one that never asked to", async () => {
    await send("POST", "/api/extensions/files", { ...TRIAL, manifest: JSON.stringify({ ...(JSON.parse(TRIAL.manifest) as object), uses: ["story"] }) });
    expect((await send("POST", "/api/extensions/here--trial/ask", { text: "Hi" })).status).toBe(403);
  });
});
