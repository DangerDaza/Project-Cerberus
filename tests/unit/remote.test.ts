// Playing from another device: the password, the lockout, what stays on the
// PC, and a reply that finishes whether or not anyone is still watching.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Hono } from "hono";
import type { DoorInfo, LoginResult, RemoteStatus, TunnelStatus } from "../../src/shared/remote.ts";
import type { AppState, LiveNow, PlayState, WorldSummary } from "../../src/shared/types.ts";
import { hideKey, KEY_HIDDEN, makeConnector } from "../../src/server/ai/connect.ts";
import { AiError } from "../../src/server/ai/types.ts";
import { createApp } from "../../src/server/app.ts";
import { OutsideDoor } from "../../src/server/remote/door.ts";
import { checkPassword, hashPassword, PASSWORD_MIN, suggestPassword, verifyPassword } from "../../src/server/remote/password.ts";
import {
  deviceName,
  FIRST_WAIT_S,
  FREE_TRIES,
  IDLE_MS,
  LONGEST_MS,
  LONGEST_WAIT_S,
  Remote,
  SHUT_AT,
  waitAfter,
  waitWords,
  type TunnelControl,
} from "../../src/server/remote/remote.ts";
import { HOW_TO_GET_IT, Tunnel, type KeepTunnel } from "../../src/server/remote/tunnel.ts";
import { fakeOpenAi, type FakeServer } from "../helpers/fake-ai.ts";
import { makeTestApp, startStory, type TestApp } from "../helpers/app.ts";

/** Real scrypt, but with little work, so the tests stay quick. */
const LIGHT = { n: 1024, r: 8, p: 1 };
const PASSWORD = "gravel-otter-seventeen-lamps";
const WRONG = "gravel-otter-seventeen-lamp";
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";

let t: TestApp;
let clock: number;
let remote: Remote;
let server: FakeServer | undefined;

beforeEach(() => {
  t = makeTestApp();
  clock = Date.UTC(2026, 0, 10, 12, 0, 0);
  remote = new Remote(t.app, { now: () => clock, cost: LIGHT });
});
afterEach(async () => {
  t.cleanup();
  await server?.close();
  server = undefined;
});

async function ready(): Promise<void> {
  await remote.setPassword(PASSWORD);
  await remote.turn(true);
}

const minutes = (n: number): void => {
  clock += n * 60_000;
};

async function tryPassword(password: string): Promise<LoginResult> {
  return (await remote.login(password, PHONE)).result;
}

/** Everything the app has saved outside the worlds, as one piece of text. */
function savedSettings(): string {
  return JSON.stringify(t.app.db.everything());
}

// ---- the password -------------------------------------------------------------

describe("the password", () => {
  it("has to be long, because it is the only lock on the door", () => {
    expect(PASSWORD_MIN).toBe(15);
    expect(checkPassword("short-password")).toMatch(/at least 15 characters/);
    expect(checkPassword("fifteen-letters")).toBeNull();
    expect(checkPassword("x".repeat(129))).toMatch(/at most 128/);
  });

  it("asks for no special mix of characters", () => {
    expect(checkPassword("all lower case words in a row")).toBeNull();
    expect(checkPassword("ALLUPPERCASEWORDSINAROW")).toBeNull();
  });

  it("refuses the long passwords anyone would try first", () => {
    for (const bad of ["aaaaaaaaaaaaaaaaaa", "abcabcabcabcabcabc", "1234567890123456", "abcdefghijklmnopq", "passwordpassword", "Password Password 1", "zyxwvutsrqponmlk"]) {
      expect(checkPassword(bad), bad).toMatch(/first anyone would try/);
    }
  });

  it("can make one by chance that passes its own rules", () => {
    const made = new Set(Array.from({ length: 50 }, () => suggestPassword()));
    expect(made.size).toBe(50);
    for (const p of made) {
      expect(p).toMatch(/^([bdfghjkmnprstvwz][aeiou]){2}(-([bdfghjkmnprstvwz][aeiou]){2}){4}$/);
      expect(checkPassword(p)).toBeNull();
    }
  });

  it("is saved only as something it cannot be read back from", async () => {
    const one = await hashPassword(PASSWORD, LIGHT);
    const two = await hashPassword(PASSWORD, LIGHT);
    expect(one.salt).not.toBe(two.salt);
    expect(one.hash).not.toBe(two.hash);
    expect(JSON.stringify(one)).not.toContain(PASSWORD);
    expect(await verifyPassword(PASSWORD, one)).toBe(true);
    expect(await verifyPassword(WRONG, one)).toBe(false);
    expect(await verifyPassword(`${PASSWORD} `, one)).toBe(false);
  });

  it("uses the work OWASP asks of scrypt unless told otherwise", async () => {
    const stored = await hashPassword(PASSWORD);
    expect(stored).toMatchObject({ n: 2 ** 17, r: 8, p: 1 });
    expect(await verifyPassword(PASSWORD, stored)).toBe(true);
  });

  it("is never written into the settings, and neither is the cookie's secret", async () => {
    await ready();
    const { token } = await remote.login(PASSWORD, PHONE);
    expect(token).toBeTruthy();
    const saved = savedSettings();
    expect(saved).not.toContain(PASSWORD);
    expect(saved).not.toContain(token!);
    expect(remote.session(token!)).not.toBeNull();
  });

  it("cannot be switched on without one", async () => {
    await expect(remote.turn(true)).rejects.toThrow(/Set a password first/);
    await expect(remote.setPassword("too short")).rejects.toThrow(/at least 15/);
    expect(remote.isOn()).toBe(false);
    expect((await tryPassword(PASSWORD)).ok).toBe(false);
  });
});

// ---- wrong guesses ------------------------------------------------------------

describe("wrong passwords", () => {
  it("cost nothing four times, then start a wait", async () => {
    await ready();
    for (let n = 1; n < FREE_TRIES; n++) {
      const r = await tryPassword(WRONG);
      expect(r).toMatchObject({ ok: false, reason: "wrong", waitSeconds: 0, triesLeft: FREE_TRIES - n });
    }
    const fifth = await tryPassword(WRONG);
    expect(fifth).toMatchObject({ ok: false, reason: "wait", waitSeconds: FIRST_WAIT_S });
    expect(remote.status()).toMatchObject({ wrong: 5, waitSeconds: 60, shut: false });
  });

  it("do not even get looked at while a wait lasts, and neither does the right one", async () => {
    await ready();
    for (let n = 0; n < FREE_TRIES; n++) await tryPassword(WRONG);
    const right = await remote.login(PASSWORD, PHONE);
    expect(right.result).toMatchObject({ ok: false, reason: "wait" });
    expect(right.token).toBeNull();
    // Hammering during the wait does not count and does not make it longer.
    for (let n = 0; n < 30; n++) await tryPassword(WRONG);
    expect(remote.status()).toMatchObject({ wrong: 5, shut: false });
    clock += 59_000;
    expect((await tryPassword(PASSWORD)).ok).toBe(false);
    clock += 1_000;
    expect((await tryPassword(PASSWORD)).ok).toBe(true);
    expect(remote.status()).toMatchObject({ wrong: 0, waitSeconds: 0 });
  });

  it("double the wait each time, up to an hour", async () => {
    expect([4, 5, 6, 7, 8, 9, 10, 11, 12, 19].map(waitAfter)).toEqual([0, 60, 120, 240, 480, 960, 1920, 3600, 3600, 3600]);
    expect(LONGEST_WAIT_S).toBe(3600);
    await ready();
    for (let n = 0; n < FREE_TRIES; n++) await tryPassword(WRONG);
    minutes(1);
    expect(await tryPassword(WRONG)).toMatchObject({ reason: "wait", waitSeconds: 120 });
    minutes(2);
    expect(await tryPassword(WRONG)).toMatchObject({ reason: "wait", waitSeconds: 240 });
  });

  it("shut the door at the twentieth, and no password opens it again, right or wrong", async () => {
    await ready();
    let last: LoginResult = { ok: true };
    for (let n = 0; n < SHUT_AT; n++) {
      last = await tryPassword(WRONG);
      minutes(61);
    }
    expect(last).toMatchObject({ ok: false, reason: "shut" });
    expect(remote.status()).toMatchObject({ shut: true, wrong: 20 });
    minutes(60 * 24 * 30);
    expect(await tryPassword(PASSWORD)).toMatchObject({ ok: false, reason: "shut" });
    remote.reopen();
    expect(remote.status()).toMatchObject({ shut: false, wrong: 0 });
    expect((await tryPassword(PASSWORD)).ok).toBe(true);
  });

  it("are counted for the whole door, whoever makes them", async () => {
    await ready();
    for (let n = 0; n < FREE_TRIES; n++) await remote.login(WRONG, n % 2 ? PHONE : "Mozilla/5.0 (Windows NT 10.0)");
    expect(remote.status().wrong).toBe(5);
  });

  it("are written down for the PC to see", async () => {
    await ready();
    await tryPassword(WRONG);
    await tryPassword(PASSWORD);
    const kinds = remote.status().events.map((e) => e.kind);
    expect(kinds.slice(0, 2)).toEqual(["signed_in", "wrong"]);
    expect(remote.status().events[0]).toMatchObject({ device: "iPhone" });
  });

  it("are checked one after another, with only a few allowed to stand in line", async () => {
    await ready();
    const all = await Promise.all(Array.from({ length: 8 }, () => remote.login(WRONG, PHONE)));
    const reasons = all.map((r) => (r.result.ok ? "ok" : r.result.reason));
    expect(reasons.filter((r) => r === "busy").length).toBe(5);
    expect(remote.status().wrong).toBe(3);
  });

  it("says a wait in words", () => {
    expect([1, 45, 60, 61, 120, 3600].map(waitWords)).toEqual(["1 second", "45 seconds", "1 minute", "2 minutes", "2 minutes", "1 hour"]);
  });
});

// ---- signed-in devices ----------------------------------------------------------

describe("a signed-in device", () => {
  it("is known by a plain name, never by what it said about itself", async () => {
    expect(deviceName(PHONE)).toBe("iPhone");
    expect(deviceName("Mozilla/5.0 (Linux; Android 16; Pixel 10) Mobile Safari/537.36")).toBe("Android phone");
    expect(deviceName("Mozilla/5.0 (Linux; Android 16; Tablet) Safari/537.36")).toBe("Android tablet");
    expect(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Windows PC");
    expect(deviceName("<script>alert(1)</script>")).toBe("A device");
    expect(deviceName(undefined)).toBe("A device");
    await ready();
    await remote.login(PASSWORD, "<img src=x onerror=alert(1)> iPhone");
    expect(savedSettings()).not.toContain("onerror");
    expect(remote.status().devices[0]!.device).toBe("iPhone");
  });

  it("stays signed in while it is used, for a month at most", async () => {
    await ready();
    const { token } = await remote.login(PASSWORD, PHONE);
    for (let day = 0; day < 29; day++) {
      clock += 24 * 60 * 60 * 1000;
      expect(remote.session(token!), `day ${day + 1}`).not.toBeNull();
    }
    clock += 24 * 60 * 60 * 1000;
    expect(remote.session(token!)).toBeNull();
    expect(LONGEST_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it("has to sign in again after a week away", async () => {
    await ready();
    const { token } = await remote.login(PASSWORD, PHONE);
    clock += IDLE_MS - 1000;
    expect(remote.session(token!)).not.toBeNull();
    clock += IDLE_MS;
    expect(remote.session(token!)).toBeNull();
    expect(remote.status().devices).toHaveLength(0);
  });

  it("can be signed out from the PC, alone or with all the others", async () => {
    await ready();
    const a = (await remote.login(PASSWORD, PHONE)).token!;
    const b = (await remote.login(PASSWORD, "Mozilla/5.0 (Macintosh)")).token!;
    expect(remote.status().devices.map((d) => d.device).sort()).toEqual(["Mac", "iPhone"]);
    remote.signOut(remote.session(a)!.id);
    expect(remote.session(a)).toBeNull();
    expect(remote.session(b)).not.toBeNull();
    remote.signOut();
    expect(remote.session(b)).toBeNull();
  });

  it("is signed out by a new password and by switching the door off", async () => {
    await ready();
    const a = (await remote.login(PASSWORD, PHONE)).token!;
    await remote.setPassword("a-wholly-different-password");
    expect(remote.session(a)).toBeNull();
    expect((await tryPassword(PASSWORD)).ok).toBe(false);
    const b = (await remote.login("a-wholly-different-password", PHONE)).token!;
    expect(remote.session(b)).not.toBeNull();
    await remote.turn(false);
    expect(remote.session(b)).toBeNull();
    await remote.turn(true);
    expect(remote.session(b)).toBeNull();
  });

  it("makes room for a ninth by dropping the one used longest ago", async () => {
    await ready();
    const tokens: string[] = [];
    for (let n = 0; n < 9; n++) {
      tokens.push((await remote.login(PASSWORD, PHONE)).token!);
      minutes(5);
    }
    expect(remote.status().devices).toHaveLength(8);
    expect(remote.session(tokens[0])).toBeNull();
    expect(remote.session(tokens[8])).not.toBeNull();
  });

  it("is not taken for signed in with a made-up or missing cookie", async () => {
    await ready();
    await remote.login(PASSWORD, PHONE);
    expect(remote.session(undefined)).toBeNull();
    expect(remote.session("")).toBeNull();
    expect(remote.session("x".repeat(43))).toBeNull();
    expect(remote.session("x".repeat(5000))).toBeNull();
  });
});

// ---- the two doors, as a browser meets them ---------------------------------------

const KEY = "sk-ant-secret-value-KEYTAILQ7XW";
const TUNNEL_HOST = "calm-river-example.trycloudflare.com";

interface Answer<T> {
  status: number;
  json: T;
  headers: Headers;
  text: string;
}

describe("the two doors", () => {
  let local: Hono;
  let outside: Hono;
  let cookie = "";
  let webDir: string;

  beforeEach(async () => {
    webDir = mkdtempSync(join(tmpdir(), "cerberus-web-"));
    writeFileSync(join(webDir, "index.html"), "<!doctype html><title>Cerberus</title>the screen's own page");
    local = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote });
    outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside", webDir });
    cookie = "";
    await ready();
  });
  afterEach(() => rmSync(webDir, { recursive: true, force: true }));

  async function ask<T>(app: Hono, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer<T>> {
    const res = await app.request(`http://localhost${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      // not JSON
    }
    return { status: res.status, json: json as T, headers: res.headers, text };
  }

  /** As the PC's own browser asks. */
  const pc = <T,>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    ask<T>(local, method, path, body, { host: "localhost:42070", ...headers });

  /** As a phone asks, through the tunnel. */
  const phone = <T,>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    ask<T>(outside, method, path, body, {
      host: TUNNEL_HOST,
      "x-forwarded-proto": "https",
      "cf-connecting-ip": "203.0.113.7",
      "user-agent": PHONE,
      ...(cookie ? { cookie } : {}),
      ...headers,
    });

  async function signIn(): Promise<void> {
    const res = await phone<LoginResult>("POST", "/api/login", { password: PASSWORD });
    expect(res.json).toEqual({ ok: true });
    cookie = (res.headers.get("set-cookie") ?? "").split(";")[0]!;
    expect(cookie).toMatch(/^__Host-cerberus=.{40,}/);
  }

  it("gives the screen's own page to anyone, and nothing else without signing in", async () => {
    const page = await phone("GET", "/");
    expect(page.status).toBe(200);
    expect(page.text).toContain("the screen's own page");
    const world = t.world.id;
    for (const [method, path] of [
      ["GET", "/api/state"],
      ["GET", "/api/worlds"],
      ["GET", `/api/worlds/${world}`],
      ["GET", `/api/worlds/${world}/memory`],
      ["GET", `/api/worlds/${world}/backup`],
      ["GET", `/api/worlds/${world}/stories/1`],
      ["GET", `/api/worlds/${world}/stories/1/stream`],
      ["GET", `/api/worlds/${world}/stories/1/live`],
      ["POST", `/api/worlds/${world}/stories/1/send`],
      ["POST", "/api/worlds"],
      ["PUT", "/api/narrator"],
      ["GET", "/api/remote"],
      ["GET", "/api/nothing-here"],
    ] as const) {
      const res = await phone<{ error: string; signIn?: boolean }>(method, path, method === "GET" ? undefined : {});
      expect(res.status, `${method} ${path}`).toBe(401);
      expect(res.json.signIn).toBe(true);
    }
    const door = await phone<DoorInfo>("GET", "/api/door");
    expect(door.json).toEqual({ door: "outside", signedIn: false, waitSeconds: 0, shut: false });
  });

  it("lets a device in with the right password, with a cookie no script can read", async () => {
    const wrong = await phone<LoginResult>("POST", "/api/login", { password: WRONG });
    expect(wrong.json).toMatchObject({ ok: false, reason: "wrong", triesLeft: 4 });
    expect(wrong.headers.get("set-cookie")).toBeNull();

    const res = await phone<LoginResult>("POST", "/api/login", { password: PASSWORD });
    const set = res.headers.get("set-cookie") ?? "";
    expect(set).toMatch(/^__Host-cerberus=/);
    expect(set).toMatch(/; Path=\//);
    expect(set).toMatch(/; HttpOnly/);
    expect(set).toMatch(/; Secure/);
    expect(set).toMatch(/; SameSite=Strict/);
    expect(set).toMatch(/; Max-Age=2592000/);
    expect(set).not.toMatch(/Domain=/i);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("strict-transport-security")).toBe("max-age=86400");

    cookie = set.split(";")[0]!;
    const state = await phone<AppState>("GET", "/api/state");
    expect(state.status).toBe(200);
    expect(state.json.door).toBe("outside");
    expect((await phone<DoorInfo>("GET", "/api/door")).json.signedIn).toBe(true);
    expect(remote.status().devices.map((d) => d.device)).toEqual(["iPhone"]);
  });

  it("takes only the marked cookie over https, so no other site can plant one", async () => {
    await signIn();
    const secret = cookie.split("=")[1]!;
    const planted = await phone("GET", "/api/state", undefined, { cookie: `cerberus=${secret}` });
    expect(planted.status).toBe(401);
  });

  it("locks out a guesser over the wire too", async () => {
    for (let n = 0; n < FREE_TRIES - 1; n++) await phone("POST", "/api/login", { password: WRONG });
    const fifth = await phone<LoginResult>("POST", "/api/login", { password: `${WRONG}${"x"}` });
    expect(fifth.json).toMatchObject({ ok: false, reason: "wait", waitSeconds: 60 });
    const right = await phone<LoginResult>("POST", "/api/login", { password: PASSWORD });
    expect(right.json).toMatchObject({ ok: false, reason: "wait" });
    expect(right.headers.get("set-cookie")).toBeNull();
    expect((await phone<DoorInfo>("GET", "/api/door")).json).toMatchObject({ signedIn: false, waitSeconds: 60 });
    // The PC is told, and the PC alone can end the wait.
    expect((await phone("POST", "/api/remote/reopen", {})).status).toBe(401);
    const status = await pc<RemoteStatus>("GET", "/api/remote");
    expect(status.json).toMatchObject({ wrong: 5, waitSeconds: 60 });
    expect(status.json.events[0]).toMatchObject({ kind: "locked", device: "iPhone" });
    await pc("POST", "/api/remote/reopen", {});
    expect((await phone<LoginResult>("POST", "/api/login", { password: PASSWORD })).json.ok).toBe(true);
  });

  it("takes an odd sign-in request for a wrong guess like any other", async () => {
    const none = await phone<LoginResult>("POST", "/api/login", {});
    expect(none.json).toMatchObject({ ok: false, reason: "wrong" });
    const notText = await phone<LoginResult>("POST", "/api/login", { password: ["a"] });
    expect(notText.json.ok).toBe(false);
    const long = await phone<LoginResult>("POST", "/api/login", { password: "x".repeat(4000) });
    expect(long.json.ok).toBe(false);
    expect(remote.status().devices).toHaveLength(0);
    expect(remote.status().wrong).toBe(3);
  });

  it("takes nothing large before the sign-in, and what the PC takes after it", async () => {
    const huge = await phone<{ error: string }>("POST", "/api/login", { password: "x".repeat(100_000) });
    expect(huge.status).toBe(413);
    expect(remote.status().wrong).toBe(0);
    // Not signed in, a large request is told to sign in, and is not read first.
    const large = { name: "Big", notes: "x".repeat(3 * 1024 * 1024) };
    expect((await phone("POST", `/api/worlds/${t.world.id}/people`, large)).status).toBe(401);
    await signIn();
    // Signed in, it gets the same answer as at the PC.
    const away = await phone("POST", `/api/worlds/${t.world.id}/people`, large);
    const home = await pc("POST", `/api/worlds/${t.world.id}/people`, large);
    expect(away.status).not.toBe(413);
    expect(away.status).toBe(home.status);
  });

  it("will not carry a password or a story over plain http", async () => {
    const api = await phone<{ error: string }>("POST", "/api/login", { password: PASSWORD }, { "x-forwarded-proto": "http" });
    expect(api.status).toBe(400);
    expect(api.json.error).toMatch(/https/);
    expect(remote.status().devices).toHaveLength(0);
    const page = await phone("GET", "/some/page?x=1", undefined, { "x-forwarded-proto": "http" });
    expect(page.status).toBe(308);
    expect(page.headers.get("location")).toBe(`https://${TUNNEL_HOST}/some/page?x=1`);
  });

  it("can be tried on the PC itself without the tunnel, with a plain cookie", async () => {
    const res = await ask<LoginResult>(outside, "POST", "/api/login", { password: PASSWORD }, { host: "localhost:42071" });
    const set = res.headers.get("set-cookie") ?? "";
    expect(set).toMatch(/^cerberus=/);
    expect(set).not.toMatch(/Secure/);
    expect(set).toMatch(/HttpOnly/);
    const state = await ask<AppState>(outside, "GET", "/api/state", undefined, { host: "localhost:42071", cookie: set.split(";")[0]! });
    expect(state.status).toBe(200);
  });

  it("turns away a page from another site, even in a browser that is signed in", async () => {
    await signIn();
    const world = t.world.id;
    const cross = await phone("POST", `/api/worlds/${world}/people`, { name: "Planted" }, { origin: "https://evil.example" });
    expect(cross.status).toBe(403);
    const sibling = await phone("GET", "/api/state", undefined, { origin: "https://other-tunnel.trycloudflare.com" });
    expect(sibling.status).toBe(403);
    const marked = await phone("GET", "/api/state", undefined, { "sec-fetch-site": "cross-site" });
    expect(marked.status).toBe(403);
    const sameSite = await phone("GET", "/api/state", undefined, { "sec-fetch-site": "same-site" });
    expect(sameSite.status).toBe(403);
    const own = await phone("GET", "/api/state", undefined, { origin: `https://${TUNNEL_HOST}`, "sec-fetch-site": "same-origin" });
    expect(own.status).toBe(200);
    expect(t.world.listPeople().some((p) => p.name === "Planted")).toBe(false);
  });

  it("signs a device out when it asks", async () => {
    await signIn();
    const out = await phone("POST", "/api/logout", {});
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie")).toMatch(/__Host-cerberus=;.*Max-Age=0/);
    expect((await phone("GET", "/api/state")).status).toBe(401);
    expect(remote.status().devices).toHaveLength(0);
  });

  it("answers nobody once it is switched off at the PC", async () => {
    await signIn();
    await pc("POST", "/api/remote/off", {});
    expect((await phone("GET", "/api/state")).status).toBe(401);
    expect((await phone<LoginResult>("POST", "/api/login", { password: PASSWORD })).json).toMatchObject({ ok: false, reason: "off" });
  });

  it("runs the door from a signed-in device as well", async () => {
    await signIn();
    const seen = await phone<RemoteStatus>("GET", "/api/remote");
    expect(seen.status).toBe(200);
    // Its own line is marked, so it knows which one is this phone.
    expect(seen.json.devices).toHaveLength(1);
    expect(seen.json.devices[0]).toMatchObject({ device: "iPhone", you: true });
    expect((await pc<RemoteStatus>("GET", "/api/remote")).json.devices[0]!.you).toBeUndefined();
    expect(checkPassword((await phone<{ password: string }>("GET", "/api/remote/suggest")).json.password)).toBeNull();
    expect((await phone("GET", "/api/services")).status).toBe(200);
    expect((await phone<{ window: { stayForDevices: boolean } }>("PUT", "/api/window", { stayForDevices: false })).status).toBe(200);

    // It can open a door that wrong guesses have shut.
    for (let n = 0; n < SHUT_AT; n++) {
      await tryPassword(WRONG);
      minutes(61);
    }
    expect(remote.status().shut).toBe(true);
    expect((await phone<RemoteStatus>("POST", "/api/remote/reopen", {})).json).toMatchObject({ shut: false, wrong: 0 });

    // And sign another device out, without touching itself.
    await remote.login(PASSWORD, "Mozilla/5.0 (Windows NT 10.0)");
    const other = remote.status().devices.find((d) => d.device !== "iPhone")!;
    expect((await phone<RemoteStatus>("POST", "/api/remote/sign-out", { id: other.id })).json.devices).toHaveLength(1);
    expect((await phone("GET", "/api/state")).status).toBe(200);
  });

  it("nothing of the door is run by a device that is not signed in, and a shut door is not opened by one", async () => {
    for (let n = 0; n < SHUT_AT; n++) {
      await tryPassword(WRONG);
      minutes(61);
    }
    for (const [method, path] of [
      ["GET", "/api/remote"],
      ["PUT", "/api/remote/password"],
      ["POST", "/api/remote/on"],
      ["POST", "/api/remote/off"],
      ["POST", "/api/remote/reopen"],
      ["POST", "/api/remote/tunnel"],
      ["POST", "/api/remote/program"],
      ["POST", "/api/remote/sign-out"],
    ] as const) {
      expect((await phone(method, path, method === "GET" ? undefined : {})).status, path).toBe(401);
    }
    expect(remote.status().shut).toBe(true);
  });

  it("answers a phone that switches the link off, and then closes the door", async () => {
    await signIn();
    const off = await phone<RemoteStatus>("POST", "/api/remote/off", {});
    expect(off.status).toBe(200);
    expect(off.json.on).toBe(false);
    await vi.waitFor(() => expect(remote.isOn()).toBe(false));
    expect((await phone("GET", "/api/state")).status).toBe(401);
  });

  it("takes a new password from a phone only with the one in use, and counts a wrong one as a wrong guess", async () => {
    await signIn();
    await remote.login(PASSWORD, "Mozilla/5.0 (Windows NT 10.0)");
    const next = "a-new-password-for-the-door";
    for (const current of ["", WRONG]) {
      const res = await phone<{ error: string }>("PUT", "/api/remote/password", { password: next, current });
      expect(res.status).toBe(409);
      expect(res.json.error).toMatch(/not the password in use/);
    }
    expect(remote.status().wrong).toBe(2);
    expect((await tryPassword(next)).ok).toBe(false);
    // Too many wrong ones start the same wait as at the door, and then the right one is not looked at either.
    for (let n = 0; n < 2; n++) await phone("PUT", "/api/remote/password", { password: next, current: WRONG });
    expect(remote.status().waitSeconds).toBeGreaterThan(0);
    expect((await phone("PUT", "/api/remote/password", { password: next, current: PASSWORD })).status).toBe(409);
    minutes(2);

    const set = await phone<RemoteStatus>("PUT", "/api/remote/password", { password: next, current: PASSWORD });
    expect(set.status).toBe(200);
    // This phone stays in. Every other device has to sign in again, with the new one.
    expect(set.json.devices).toEqual([expect.objectContaining({ device: "iPhone", you: true })]);
    expect((await phone("GET", "/api/state")).status).toBe(200);
    expect((await tryPassword(PASSWORD)).ok).toBe(false);
    expect((await tryPassword(next)).ok).toBe(true);
  });

  it("keeps the PC's own door from being the one a tunnel points at", async () => {
    expect((await pc("GET", "/api/state")).status).toBe(200);
    for (const header of ["cf-connecting-ip", "cf-ray", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "forwarded"]) {
      const res = await pc<{ error: string }>("GET", "/api/state", undefined, { [header]: "203.0.113.7" });
      expect(res.status, header).toBe(403);
      expect(res.json.error).toMatch(/door that asks for a password/);
    }
    // Even if the tunnel were told to say it is "localhost".
    const dressed = await pc("GET", "/api/state", undefined, { host: "localhost", "cf-connecting-ip": "203.0.113.7" });
    expect(dressed.status).toBe(403);
    const named = await pc("GET", "/api/state", undefined, { host: TUNNEL_HOST });
    expect(named.status).toBe(403);
  });

  it("tells the PC which door it is, and runs the door from there", async () => {
    expect((await pc<DoorInfo>("GET", "/api/door")).json).toEqual({ door: "local", signedIn: true, waitSeconds: 0, shut: false });
    expect((await pc<AppState>("GET", "/api/state")).json.door).toBe("local");
    const made = await pc<{ password: string }>("GET", "/api/remote/suggest");
    expect(checkPassword(made.json.password)).toBeNull();
    const short = await pc<{ error: string }>("PUT", "/api/remote/password", { password: "short" });
    expect(short.status).toBe(400);
    expect(short.json.error).toMatch(/at least 15/);
    const set = await pc<RemoteStatus>("PUT", "/api/remote/password", { password: made.json.password });
    expect(set.json).toMatchObject({ hasPassword: true, on: true, passwordMin: 15, freeTries: 5, shutAt: 20 });
    expect(JSON.stringify(set.json)).not.toContain(made.json.password);
    expect((await phone<LoginResult>("POST", "/api/login", { password: made.json.password })).json.ok).toBe(true);
    expect((await pc<RemoteStatus>("POST", "/api/remote/sign-out", {})).json.devices).toHaveLength(0);
  });

  it("tells both doors whether the phone link is on", async () => {
    await signIn();
    expect((await pc<AppState>("GET", "/api/state")).json.phoneLink).toBe(true);
    expect((await phone<AppState>("GET", "/api/state")).json.phoneLink).toBe(true);
    await pc("POST", "/api/remote/off", {});
    expect((await pc<AppState>("GET", "/api/state")).json.phoneLink).toBe(false);
    await pc("POST", "/api/remote/on", {});
    expect((await pc<AppState>("GET", "/api/state")).json.phoneLink).toBe(true);
  });

  it("sets headers on every answer that keep other sites from framing or sniffing it", async () => {
    for (const res of [await pc("GET", "/api/state"), await phone("GET", "/"), await phone("GET", "/api/door")]) {
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("x-frame-options")).toBe("DENY");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    }
  });

  // ---- what crosses the internet is packed small ----------------------------------

  describe("a story on its way to a phone", () => {
    /** As a browser asks: it says what it can unpack. Nothing here unpacks for us, so the bytes are as they were sent. */
    const packed = (app: Hono, path: string, headers: Record<string, string>): Promise<Response> =>
      Promise.resolve(app.request(`http://localhost${path}`, { headers: { "accept-encoding": "gzip, deflate, br", ...headers } }));
    const asPhone = (): Record<string, string> => ({ host: TUNNEL_HOST, "x-forwarded-proto": "https", "user-agent": PHONE, cookie });
    let story = "";

    beforeEach(async () => {
      t.connect({});
      const storyId = await startStory(t);
      story = `/api/worlds/${t.world.id}/stories/${storyId}`;
      for (const text of ["I put the kettle on.", "I ask how the day went.", "I sit down at the table."]) {
        t.play.send(t.world, storyId, { text, note: "" });
        await t.play.settled(t.world, storyId);
      }
      await signIn();
    });

    it("is packed for a browser that can unpack it, and says the same once unpacked", async () => {
      const res = await packed(outside, story, asPhone());
      expect(res.status).toBe(200);
      expect(res.headers.get("content-encoding")).toBe("gzip");
      expect(res.headers.get("vary")).toMatch(/accept-encoding/i);
      const sent = Buffer.from(await res.arrayBuffer());
      const plain = gunzipSync(sent).toString("utf8");
      // What a story is made of is words, and words pack down to a fraction of their size.
      expect(sent.length).toBeLessThan(plain.length / 2);
      const state = JSON.parse(plain) as PlayState;
      expect(state.messages.filter((m) => m.role === "player").map((m) => m.text)).toEqual(["I put the kettle on.", "I ask how the day went.", "I sit down at the table."]);
      expect(state).toEqual((await phone<PlayState>("GET", story)).json);
      // The headers that guard every answer are still on it.
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    });

    it("is sent as it is to anything that did not say it can unpack it", async () => {
      const res = await phone<PlayState>("GET", story);
      expect(res.headers.get("content-encoding")).toBeNull();
      expect(res.json.messages.length).toBeGreaterThan(3);
    });

    it("leaves the stream of a reply being written alone, so its words are not held back", async () => {
      const res = await packed(outside, `${story}/stream`, asPhone());
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/event-stream");
      expect(res.headers.get("content-encoding")).toBeNull();
      await res.body!.cancel();
    });

    it("leaves a picture and a world's backup alone: they are not text", async () => {
      const sarah = t.world.listPeople().find((p) => p.name === "Sarah")!;
      const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array<number>(4000).fill(7)]);
      t.world.setPicture(sarah.id, "image/png", png);
      const picture = await packed(outside, `/api/worlds/${t.world.id}/people/${sarah.id}/picture`, asPhone());
      expect(picture.status).toBe(200);
      expect(picture.headers.get("content-encoding")).toBeNull();
      expect(new Uint8Array(await picture.arrayBuffer())).toEqual(png);
      const backup = await packed(outside, `/api/worlds/${t.world.id}/backup`, asPhone());
      expect(backup.status).toBe(200);
      expect(backup.headers.get("content-encoding")).toBeNull();
      expect(Buffer.from(await backup.arrayBuffer()).subarray(0, 14).toString("latin1")).toBe("Cerberus world");
    });

    it("is not packed at the PC's own door, where nothing is in between", async () => {
      const res = await packed(local, story, { host: "localhost:42070" });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-encoding")).toBeNull();
    });

    it("still tells a device that is not signed in nothing but to sign in", async () => {
      const res = await packed(outside, story, { host: TUNNEL_HOST, "x-forwarded-proto": "https", "user-agent": PHONE });
      expect(res.status).toBe(401);
      const body = Buffer.from(await res.arrayBuffer());
      const text = res.headers.get("content-encoding") === "gzip" ? gunzipSync(body).toString("utf8") : body.toString("utf8");
      expect(JSON.parse(text)).toEqual({ error: "Sign in to go on.", signIn: true });
    });
  });

  // ---- keys ---------------------------------------------------------------------

  describe("keys", () => {
    beforeEach(async () => {
      await pc("POST", "/api/connections", { name: "My key", kind: "anthropic", baseUrl: "http://localhost:42068", apiKey: KEY, defaultModel: "" });
      await signIn();
    });

    it("shows another device what the PC is shown: where it points and the key's last letters, never the key", async () => {
      const atPc = (await pc<AppState>("GET", "/api/state")).json.connections[0]!;
      expect(atPc).toMatchObject({ name: "My key", hasKey: true, keyHint: "••••Q7XW", baseUrl: "http://localhost:42068" });
      const away = await phone<AppState>("GET", "/api/state");
      expect(away.json.connections[0]).toEqual(atPc);
      expect(away.text).not.toContain(KEY);
    });

    it("tells another device why a reply failed in the same words as the PC", async () => {
      // A connection that nothing answers at, as when the proxy on the PC is not running.
      const dead = "http://127.0.0.1:1";
      t.connect({ name: "My proxy", kind: "openai", baseUrl: dead, apiKey: KEY, model: "some-model" });
      const story = await startStory(t);
      const path = `/api/worlds/${t.world.id}/stories/${story}`;
      const atPc = await pc<PlayState>("GET", path);
      const failure = atPc.json.messages.find((m) => m.variant?.failure)!.variant!.failure!;
      expect(failure).toMatchObject({ kind: "unreachable", title: "Couldn't reach My proxy", detail: `Nothing answered at ${dead}/v1.` });
      const away = await phone<PlayState>("GET", path);
      expect(away.json).toEqual(atPc.json);
      expect(away.text).not.toContain(KEY);
    });

    it("can be made, changed and removed from another device", async () => {
      const made = await phone<AppState>("POST", "/api/connections", { name: "From the phone", kind: "openai", baseUrl: "http://localhost:9", apiKey: "sk-typed-on-the-phone-ABCD", defaultModel: "m" });
      expect(made.status).toBe(200);
      expect(made.text).not.toContain("sk-typed-on-the-phone");
      const row = t.app.listConnections().find((c) => c.name === "From the phone")!;
      expect(row.api_key).toBe("sk-typed-on-the-phone-ABCD");
      // Everything but the address can be changed with the key left as it is.
      const same = await phone("PUT", `/api/connections/${row.id}`, { name: "Renamed", kind: "openai", baseUrl: "http://localhost:9/", apiKey: "", defaultModel: "other" });
      expect(same.status).toBe(200);
      expect(t.app.getConnection(row.id)).toMatchObject({ name: "Renamed", api_key: "sk-typed-on-the-phone-ABCD", default_model: "other" });
      expect((await phone("DELETE", `/api/connections/${row.id}`)).status).toBe(200);
      expect(t.app.getConnection(row.id)).toBeUndefined();
    });

    it("are not sent to a new address or a new kind of service from another device, unless typed again", async () => {
      server = await fakeOpenAi(() => ({}));
      const id = t.app.listConnections()[0]!.id;
      const saved = { name: "My key", kind: "anthropic", baseUrl: "http://localhost:42068", apiKey: "", defaultModel: "" };
      for (const change of [{ baseUrl: server.url }, { kind: "openai" }, { baseUrl: server.url, apiKey: "   " }]) {
        for (const [method, path, body] of [
          ["PUT", `/api/connections/${id}`, { ...saved, ...change }],
          ["POST", "/api/connections/test", { ...saved, ...change, id }],
        ] as const) {
          const res = await phone<{ error: string }>(method, path, body);
          expect(res.status, `${method} ${path}`).toBe(409);
          expect(res.json.error).toMatch(/Type the key again/);
        }
      }
      expect(server.requests).toHaveLength(0);
      expect(t.app.getConnection(id)).toMatchObject({ kind: "anthropic", base_url: "http://localhost:42068", api_key: KEY });
      // Typed again, it goes where it is told; and at the PC nothing has changed.
      expect((await phone("PUT", `/api/connections/${id}`, { ...saved, baseUrl: "http://localhost:1", apiKey: "sk-typed-again" })).status).toBe(200);
      expect(t.app.getConnection(id)).toMatchObject({ base_url: "http://localhost:1", api_key: "sk-typed-again" });
      expect((await pc("PUT", `/api/connections/${id}`, { ...saved, baseUrl: "http://localhost:2" })).status).toBe(200);
      expect(t.app.getConnection(id)).toMatchObject({ base_url: "http://localhost:2", api_key: "sk-typed-again" });
    });

    it("brings in a world file from another device", async () => {
      const backup = Buffer.from(await (await local.request(`http://localhost/api/worlds/${t.world.id}/backup`, { headers: { host: "localhost:42070" } })).arrayBuffer());
      const before = t.worlds.ids().length;
      const res = await outside.request("http://localhost/api/worlds/restore", {
        method: "POST",
        headers: { host: TUNNEL_HOST, "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", "user-agent": PHONE, cookie, "content-type": "application/octet-stream" },
        body: backup,
      });
      expect(res.status).toBe(200);
      expect(t.worlds.ids()).toHaveLength(before + 1);
    });

    it("lets another device read, change and put back the prompts and the AI's switches", async () => {
      expect((await phone("PUT", "/api/prompts/keeper", { text: "A keeper of my own." })).status).toBe(200);
      expect((await phone("GET", "/api/prompts")).text).toContain("A keeper of my own.");
      expect((await phone("DELETE", "/api/prompts/keeper")).status).toBe(200);
      expect(t.app.getPromptEdits().keeper).toBeUndefined();
      expect((await phone("PUT", "/api/ai-switches/narrator", { seed: 6 })).status).toBe(200);
      expect(t.app.getAiOptions().narrator).toMatchObject({ seed: 6 });
      expect((await phone("DELETE", "/api/ai-switches")).status).toBe(200);
      expect((await phone("DELETE", "/api/prompts")).status).toBe(200);
    });

    it("can delete a world for good from another device, and only one that was deleted first", async () => {
      const world = t.world.id;
      expect((await phone("DELETE", `/api/deleted-worlds/${world}`)).status).toBe(404);
      expect((await phone("DELETE", `/api/worlds/${world}`)).status).toBe(200);
      expect((await phone("DELETE", `/api/deleted-worlds/${world}`)).status).toBe(200);
      expect(t.worlds.deleted()).toEqual([]);
    });

    it("appear in nothing that either door hands out", async () => {
      const storyId = await startStory(t);
      const world = t.world.id;
      const story = `/api/worlds/${world}/stories/${storyId}`;
      const state = (await phone<PlayState>("GET", story)).json;
      const narrated = state.messages.find((m) => m.variant);
      const paths = [
        "/api/state",
        "/api/door",
        "/api/worlds",
        `/api/worlds/${world}`,
        `/api/worlds/${world}/memory`,
        `/api/worlds/${world}/conditions`,
        `/api/worlds/${world}/arcs`,
        `/api/worlds/${world}/covers`,
        `/api/worlds/${world}/rumours`,
        `/api/worlds/${world}/material`,
        `/api/worlds/${world}/moves`,
        `/api/worlds/${world}/backup`,
        story,
        `${story}/live`,
        `${story}/heard`,
        `${story}/quests`,
        `${story}/changes`,
        ...(narrated?.variant ? [`${story}/messages/${narrated.id}/versions/${narrated.variant.id}/prompt`] : []),
      ];
      expect(paths.length).toBeGreaterThanOrEqual(17);
      for (const path of paths) {
        const away = await phone("GET", path);
        expect(away.status, path).toBe(200);
        expect(away.text.includes(KEY), path).toBe(false);
        expect(away.text.includes("KEYTAIL"), path).toBe(false);
        expect((await pc("GET", path)).text.includes(KEY), path).toBe(false);
      }
      for (const path of ["/api/remote", "/api/services", "/api/prompts", "/api/ai-switches", "/api/voices", "/api/pictures"]) {
        expect((await phone("GET", path)).text.includes(KEY), path).toBe(false);
        expect((await pc("GET", path)).text.includes(KEY), path).toBe(false);
      }
    });
  });

  // ---- a reply that finishes by itself ------------------------------------------------

  describe("a reply", () => {
    it("is written to the end though the device that asked for it has gone", async () => {
      t.connect({});
      const storyId = await startStory(t);
      await signIn();
      const world = t.world.id;
      const story = `/api/worlds/${world}/stories/${storyId}`;
      const before = (await phone<LiveNow>("GET", `${story}/live`)).json;
      expect(before.live).toBeNull();

      // Slow enough that the reply is still being written when the phone goes dark.
      process.env.CERBERUS_STANDIN_DELAY_MS = "15";
      try {
        const sent = await phone<PlayState>("POST", `${story}/send`, { text: "I put the kettle on and ask how the day went." });
        expect(sent.status).toBe(200);
        expect(sent.json.live).not.toBeNull();

        // The phone listens for a moment...
        const res = await outside.request(`http://localhost${story}/stream`, {
          headers: { host: TUNNEL_HOST, "x-forwarded-proto": "https", cookie },
        });
        expect(res.status).toBe(200);
        const reader = res.body!.getReader();
        let heard = "";
        while (!/"type":"delta"/.test(heard)) {
          const { value, done } = await reader.read();
          if (done) break;
          heard += new TextDecoder().decode(value);
        }
        expect(heard).toContain('"type":"start"');
        expect(heard).toContain('"type":"delta"');
        const during = (await phone<LiveNow>("GET", `${story}/live`)).json;
        expect(during.live).not.toBeNull();
        expect(during.live!.text.length).toBeGreaterThan(0);

        // ...then its screen locks and the connection is cut.
        await reader.cancel();
        expect(t.play.isWriting(t.world, storyId)).toBe(true);
      } finally {
        process.env.CERBERUS_STANDIN_DELAY_MS = "0";
      }

      // Nobody is listening. The reply is finished and saved all the same.
      await t.play.settled(t.world, storyId);
      const after = (await phone<LiveNow>("GET", `${story}/live`)).json;
      expect(after.live).toBeNull();
      expect(after.stamp).not.toBe(before.stamp);
      const state = (await phone<PlayState>("GET", story)).json;
      const last = state.messages.at(-1)!;
      expect(last.variant?.status).toBe("done");
      expect(last.text.length).toBeGreaterThan(80);
      expect(last.text.trim()).toMatch(/[.!?"”]$/);
    });

    it("can be followed by asking again and again, without any stream", async () => {
      t.connect({});
      const storyId = await startStory(t);
      await signIn();
      const story = `/api/worlds/${t.world.id}/stories/${storyId}`;
      const first = (await phone<LiveNow>("GET", `${story}/live`)).json;

      process.env.CERBERUS_STANDIN_DELAY_MS = "10";
      const seen: string[] = [];
      try {
        await phone("POST", `${story}/send`, { text: "I ask what the letter said." });
        for (let n = 0; n < 400; n++) {
          const now = (await phone<LiveNow>("GET", `${story}/live`)).json;
          if (!now.live) break;
          if (seen.at(-1) !== now.live.text) seen.push(now.live.text);
          await new Promise((r) => setTimeout(r, 20));
        }
      } finally {
        process.env.CERBERUS_STANDIN_DELAY_MS = "0";
      }
      await t.play.settled(t.world, storyId);
      // The words only ever grew, and every look held everything before it.
      expect(seen.length).toBeGreaterThan(3);
      for (let n = 1; n < seen.length; n++) expect(seen[n]!.startsWith(seen[n - 1]!)).toBe(true);
      const state = (await phone<PlayState>("GET", story)).json;
      expect(state.messages.at(-1)!.text.startsWith(seen.at(-1)!.trimEnd().slice(0, 40))).toBe(true);
      const last = (await phone<LiveNow>("GET", `${story}/live`)).json;
      expect(last.stamp).toBeGreaterThan(first.stamp);
    });

    it("has no moment-to-moment address for a story that does not exist or is sealed", async () => {
      await signIn();
      const none = await phone("GET", `/api/worlds/${t.world.id}/stories/999/live`);
      expect(none.status).toBe(404);
    });
  });

  it("lists the worlds for a signed-in device as it does for the PC", async () => {
    await signIn();
    const away = await phone<{ worlds: WorldSummary[] }>("GET", "/api/worlds");
    const home = await pc<{ worlds: WorldSummary[] }>("GET", "/api/worlds");
    expect(away.json).toEqual(home.json);
  });
});

// ---- a key in an error message ------------------------------------------------------

describe("a key that a service repeats back", () => {
  it("is taken out of the failure before anyone sees it", async () => {
    server = await fakeOpenAi({ error: { status: 401, body: JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY}.` } }) } });
    const connector = makeConnector({
      id: 1,
      name: "Local",
      kind: "openai",
      base_url: server.url,
      api_key: KEY,
      default_model: "m",
      refusal_fallback: 0,
    });
    let failure: AiError | null = null;
    try {
      await connector.stream(
        { prompt: { system: [{ label: "Test", text: "t" }], messages: [{ role: "user", parts: [{ label: "Test", text: "t" }] }] }, model: "m", effort: "default", maxTokens: 100, signal: AbortSignal.timeout(5000) },
        () => {},
      );
    } catch (err) {
      failure = err as AiError;
    }
    expect(failure).toBeInstanceOf(AiError);
    const all = JSON.stringify(failure!.failure);
    expect(all).not.toContain(KEY);
    expect(all).toContain(KEY_HIDDEN);
    expect(failure!.failure.kind).toBe("auth");
    // The service did get the key: it is only what comes back that is cleaned.
    expect(server.requests[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
  });

  it("leaves other text alone", () => {
    expect(hideKey("nothing to hide here", KEY)).toBe("nothing to hide here");
    expect(hideKey(`a ${KEY} b ${KEY}`, KEY)).toBe(`a ${KEY_HIDDEN} b ${KEY_HIDDEN}`);
    expect(hideKey("abc", "")).toBe("abc");
  });
});

// ---- the tunnel ------------------------------------------------------------------

const STANDIN = fileURLToPath(new URL("../fixtures/standin-cloudflared.mjs", import.meta.url));

async function until(tunnel: Tunnel, want: (s: TunnelStatus) => boolean): Promise<TunnelStatus> {
  for (let n = 0; n < 200; n++) {
    const s = tunnel.status();
    if (want(s)) return s;
    await new Promise((r) => setTimeout(r, 25));
  }
  return tunnel.status();
}

describe("the tunnel, kept through a new start of Cerberus", () => {
  let folder: string;
  const made: Tunnel[] = [];
  const keep = (more: Partial<KeepTunnel> = {}): KeepTunnel => ({ note: join(folder, "tunnel.json"), log: join(folder, "logs", "tunnel.log"), verify: () => Promise.resolve(true), ...more });
  const make = (port = 42999, more: Partial<KeepTunnel> = {}): Tunnel => {
    const t = new Tunnel({ port, candidates: [STANDIN], fallback: "cerberus-no-such-program", keep: keep(more) });
    made.push(t);
    return t;
  };
  /** Which stand-in program wrote the file: each start of it says its own number. */
  const standIn = (): number => Number(/stand-in (\d+)/.exec(readFileSync(join(folder, "logs", "tunnel.log"), "utf8"))?.[1] ?? 0);
  const alive = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const gone = async (pid: number): Promise<boolean> => {
    for (let n = 0; n < 200 && alive(pid); n++) await new Promise((r) => setTimeout(r, 25));
    return !alive(pid);
  };

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "cerberus-tunnel-"));
  });
  afterEach(() => {
    for (const t of made.splice(0)) t.stop();
    const left = existsSync(join(folder, "logs", "tunnel.log")) ? standIn() : 0;
    if (left && alive(left)) process.kill(left);
    rmSync(folder, { recursive: true, force: true });
  });

  it("reads the address from the file the program writes to, and stops it like any other", async () => {
    const tunnel = make();
    tunnel.start();
    expect((await until(tunnel, (s) => s.state !== "starting")).address).toBe("https://stand-in-tunnel-for-tests.trycloudflare.com");
    const pid = standIn();
    expect(alive(pid)).toBe(true);
    tunnel.stop();
    expect(await gone(pid)).toBe(true);
    expect(existsSync(join(folder, "tunnel.json"))).toBe(false);
  });

  it("is left running with a note, and the next Cerberus takes it over with the same address and starts no second one", async () => {
    const first = make();
    first.start();
    await until(first, (s) => s.state === "on");
    const pid = standIn();
    expect(first.leave()).toBe(true);
    expect(first.status().state).toBe("off");
    expect(alive(pid)).toBe(true);

    const next = make();
    next.start();
    expect(await until(next, (s) => s.state !== "starting")).toEqual({ state: "on", address: "https://stand-in-tunnel-for-tests.trycloudflare.com", problem: "" });
    expect(standIn()).toBe(pid);
    expect(alive(pid)).toBe(true);
    // The note is read once: it never brings the same program back a second time.
    expect(existsSync(join(folder, "tunnel.json"))).toBe(false);
    // Taken over, it is stopped like its own.
    next.stop();
    expect(await gone(pid)).toBe(true);
  });

  it("ends a kept program that no longer leads to this door, and asks for a new address", async () => {
    const first = make();
    first.start();
    await until(first, (s) => s.state === "on");
    const pid = standIn();
    first.leave();

    const next = make(42999, { verify: () => Promise.resolve(false) });
    next.start();
    expect((await until(next, (s) => s.state === "on")).state).toBe("on");
    expect(await gone(pid)).toBe(true);
    expect(standIn()).not.toBe(pid);
  });

  it("does not take over a program that leads to another port, or a note about a program that is gone", async () => {
    const first = make(42999);
    first.start();
    await until(first, (s) => s.state === "on");
    const pid = standIn();
    first.leave();
    const other = make(42998);
    other.start();
    await until(other, (s) => s.state === "on");
    expect(standIn()).not.toBe(pid);
    expect(await gone(pid)).toBe(true);
    other.stop();

    writeFileSync(join(folder, "tunnel.json"), JSON.stringify({ pid: 2 ** 22 + 12345, address: "https://old-one.trycloudflare.com", port: 42998, at: Date.now() }));
    const again = make(42998);
    again.start();
    expect((await until(again, (s) => s.state === "on")).address).toBe("https://stand-in-tunnel-for-tests.trycloudflare.com");
  });

  it("is not kept before it has its address: there would be nothing to come back to", async () => {
    process.env.STANDIN_TUNNEL = "silent";
    try {
      const tunnel = make();
      tunnel.start();
      await new Promise((r) => setTimeout(r, 300));
      expect(tunnel.leave()).toBe(false);
      expect(existsSync(join(folder, "tunnel.json"))).toBe(false);
    } finally {
      delete process.env.STANDIN_TUNNEL;
    }
  });
});

describe("the tunnel", () => {
  let tunnel: Tunnel | undefined;
  afterEach(() => {
    tunnel?.stop();
    tunnel = undefined;
    delete process.env.STANDIN_TUNNEL;
  });

  it("starts the program, reads the address it prints, and stops it again", async () => {
    tunnel = new Tunnel({ port: 42999, candidates: [STANDIN], fallback: "cerberus-no-such-program" });
    expect(tunnel.status()).toEqual({ state: "off", address: "", problem: "" });
    tunnel.start();
    expect(tunnel.status().state).toBe("starting");
    const on = await until(tunnel, (s) => s.state !== "starting");
    expect(on).toEqual({ state: "on", address: "https://stand-in-tunnel-for-tests.trycloudflare.com", problem: "" });
    tunnel.stop();
    expect(tunnel.status()).toEqual({ state: "off", address: "", problem: "" });
  });

  it("starts it as a quick tunnel to the outside door, told not to replace itself while it runs", async () => {
    process.env.STANDIN_TUNNEL = "args";
    tunnel = new Tunnel({ port: 42999, candidates: [STANDIN], fallback: "cerberus-no-such-program" });
    tunnel.start();
    const s = await until(tunnel, (x) => x.state !== "starting");
    expect(s.problem).toContain("started with: tunnel --no-autoupdate --url http://127.0.0.1:42999");
  });

  it("says how to get the program when the PC does not have it", async () => {
    tunnel = new Tunnel({ port: 42999, candidates: ["/nowhere/cloudflared.exe"], fallback: "cerberus-no-such-program" });
    tunnel.start();
    const s = await until(tunnel, (x) => x.state !== "starting");
    expect(s.state).toBe("missing");
    expect(s.problem).toBe(HOW_TO_GET_IT);
  });

  it("says what the program last said when it stops by itself", async () => {
    process.env.STANDIN_TUNNEL = "fail";
    tunnel = new Tunnel({ port: 42999, candidates: [STANDIN], fallback: "cerberus-no-such-program" });
    tunnel.start();
    const s = await until(tunnel, (x) => x.state !== "starting");
    expect(s.state).toBe("failed");
    expect(s.problem).toMatch(/stopped by itself.*failed to request quick Tunnel/);
  });

  it("points at the config file that Cloudflare says stops quick tunnels", async () => {
    process.env.STANDIN_TUNNEL = "config";
    tunnel = new Tunnel({ port: 42999, candidates: [STANDIN], fallback: "cerberus-no-such-program" });
    tunnel.start();
    const s = await until(tunnel, (x) => x.state !== "starting");
    expect(s.state).toBe("failed");
    expect(s.problem).toMatch(/config\.yml file sits in the \.cloudflared folder/);
  });

  it("gives up when no address comes", async () => {
    process.env.STANDIN_TUNNEL = "silent";
    tunnel = new Tunnel({ port: 42999, candidates: [STANDIN], fallback: "cerberus-no-such-program", giveUpMs: 300 });
    tunnel.start();
    const s = await until(tunnel, (x) => x.state !== "starting");
    expect(s.state).toBe("failed");
    expect(s.problem).toMatch(/did not give an address in time/);
  });
});

// ---- the door's own port -----------------------------------------------------------

describe("the outside door's port", () => {
  class FakeTunnel implements TunnelControl {
    state: TunnelStatus = { state: "off", address: "", problem: "" };
    starts = 0;
    start(): void {
      this.starts++;
      this.state = { state: "on", address: "https://example.trycloudflare.com", problem: "" };
    }
    stop(): void {
      this.state = { state: "off", address: "", problem: "" };
    }
    status(): TunnelStatus {
      return this.state;
    }
  }

  it("opens when playing from other devices is switched on, and closes when it is switched off", async () => {
    const port = 43000 + Math.floor(Math.random() * 2000);
    const outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside" });
    const door = new OutsideDoor({ fetch: outside.fetch, port });
    const tunnel = new FakeTunnel();
    remote.attach(door, tunnel);
    const closed = await fetch(`http://127.0.0.1:${port}/api/door`).catch(() => null);
    expect(closed).toBeNull();

    await remote.setPassword(PASSWORD);
    await remote.turn(true);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/door`);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ door: "outside", signedIn: false });
      expect((await fetch(`http://127.0.0.1:${port}/api/state`)).status).toBe(401);
      expect(remote.status()).toMatchObject({ on: true, port, doorProblem: "", tunnel: { state: "on" } });
      expect(tunnel.starts).toBe(1);

      // A second door on the same port says why it cannot open.
      const second = new OutsideDoor({ fetch: outside.fetch, port });
      expect(await second.open()).toMatch(/already in use/);
    } finally {
      await remote.turn(false);
    }
    expect(tunnel.status().state).toBe("off");
    expect(await fetch(`http://127.0.0.1:${port}/api/door`).catch(() => null)).toBeNull();
    expect(remote.status()).toMatchObject({ on: false });
  });

  it("opens again by itself when the app starts with it left on", async () => {
    await remote.setPassword(PASSWORD);
    await remote.turn(true);
    // The app is closed and started again: new objects, the same saved settings.
    const port = 45000 + Math.floor(Math.random() * 2000);
    const again = new Remote(t.app, { cost: LIGHT });
    const outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote: again, door: "outside" });
    const tunnel = new FakeTunnel();
    again.attach(new OutsideDoor({ fetch: outside.fetch, port }), tunnel);
    await again.apply();
    try {
      expect((await fetch(`http://127.0.0.1:${port}/api/door`)).status).toBe(200);
      expect(tunnel.starts).toBe(1);
    } finally {
      await again.shutDown();
    }
    expect(again.isOn()).toBe(true);
  });
});
