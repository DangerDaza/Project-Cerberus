// Getting Cloudflare's tunnel program for a PC that does not have it: which
// file, from where, checked against what, and what the phone link does with
// it. No test here asks GitHub or fetches the real program: a pretend
// releases page on this machine answers instead.

import { spawn, type ChildProcess } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RemoteStatus, TunnelProgram } from "../../src/shared/remote.ts";
import { createApp } from "../../src/server/app.ts";
import { UserError } from "../../src/server/errors.ts";
import { CLOUDFLARE_RELEASES, Cloudflared, programFile, readRelease, RELEASES_PAGE, type ProgramSource } from "../../src/server/remote/cloudflared.ts";
import { OutsideDoor } from "../../src/server/remote/door.ts";
import { Remote } from "../../src/server/remote/remote.ts";
import { HOW_TO_GET_IT, Tunnel } from "../../src/server/remote/tunnel.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";
import { fakeReleases, releaseAnswer, sha256, standinProgram, type Behaviour, type FakeReleases } from "../helpers/fake-releases.ts";

const FILE = "cloudflared-linux-amd64";
/** Not a program at all: a few thousand made-up bytes are enough to fetch and check. */
const PROGRAM = Buffer.from(Array.from({ length: 6000 }, (_, n) => (n * 31 + 7) % 251));
const NOW = Date.UTC(2026, 11, 26, 6, 0, 0);

let dir: string;
let page: FakeReleases | undefined;
let source: ProgramSource;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "cerberus-program-"));
  page = await fakeReleases({ file: FILE, program: PROGRAM });
  source = { latest: page.latest, files: `${page.url}/` };
});
afterEach(async () => {
  await page?.close();
  page = undefined;
  // Windows lets go of a program's file a moment after the program has stopped.
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** A fetcher for a Linux PC, whatever this machine is, that keeps the program in the test's own folder. */
function fetcher(over: Partial<ConstructorParameters<typeof Cloudflared>[0]> = {}): Cloudflared {
  return new Cloudflared({ path: join(dir, "programs", "cloudflared"), platform: "linux", arch: "x64", source, now: () => NOW, ...over });
}

const behave = (change: Partial<Behaviour>): void => {
  page!.now = { ...page!.now, ...change };
};

const IDLE: TunnelProgram = { canFetch: true, file: FILE, state: "idle", received: 0, total: 0, problem: "", have: null };

// ---- which file ---------------------------------------------------------------------

describe("the file that fits this PC", () => {
  it("is the program itself, ready to run, on Windows and Linux", () => {
    expect(programFile("win32", "x64")).toBe("cloudflared-windows-amd64.exe");
    expect(programFile("win32", "ia32")).toBe("cloudflared-windows-386.exe");
    // Cloudflare publishes none for Windows on ARM; the 64-bit one runs there.
    expect(programFile("win32", "arm64")).toBe("cloudflared-windows-amd64.exe");
    expect(programFile("linux", "x64")).toBe("cloudflared-linux-amd64");
    expect(programFile("linux", "arm64")).toBe("cloudflared-linux-arm64");
    expect(programFile("linux", "arm")).toBe("cloudflared-linux-arm");
    expect(programFile("linux", "ia32")).toBe("cloudflared-linux-386");
  });

  it("is none where Cloudflare only publishes it packed, or not at all", () => {
    expect(programFile("darwin", "arm64")).toBe("");
    expect(programFile("darwin", "x64")).toBe("");
    expect(programFile("freebsd", "x64")).toBe("");
    expect(programFile("linux", "riscv64")).toBe("");
    expect(new Cloudflared({ path: join(dir, "cloudflared"), platform: "darwin", arch: "arm64" }).status()).toMatchObject({ canFetch: false, file: "" });
    expect(() => new Cloudflared({ path: join(dir, "cloudflared"), platform: "darwin", arch: "arm64" }).get()).toThrow(UserError);
  });

  it("comes from Cloudflare's own releases on GitHub unless a test says otherwise", () => {
    expect(CLOUDFLARE_RELEASES).toEqual({
      latest: "https://api.github.com/repos/cloudflare/cloudflared/releases/latest",
      files: "https://github.com/cloudflare/cloudflared/releases/download/",
    });
    expect(RELEASES_PAGE).toBe("https://github.com/cloudflare/cloudflared/releases/latest");
  });
});

// ---- what a release says ---------------------------------------------------------------

describe("reading what GitHub says about a release", () => {
  const url = "https://files.example";
  const from: ProgramSource = { latest: `${url}/latest`, files: `${url}/` };
  const base: Behaviour = { version: "2026.12.2", file: FILE, program: PROGRAM, checksum: "both", how: "whole" };
  const answer = (change: Partial<Behaviour> = {}): Record<string, unknown> => releaseAnswer(url, { ...base, ...change });
  const fileOf = (a: Record<string, unknown>): Record<string, unknown> => (a.assets as Record<string, unknown>[]).find((x) => x.name === FILE)!;

  it("finds the file's address, size and checksum, wherever the checksum is published", () => {
    const want = {
      version: "2026.12.2",
      asset: { name: FILE, size: PROGRAM.length, url: `${url}/cloudflare/cloudflared/releases/download/2026.12.2/${FILE}`, sha256: sha256(PROGRAM) },
    };
    expect(readRelease(answer(), FILE, from)).toEqual(want);
    expect(readRelease(answer({ checksum: "beside" }), FILE, from)).toEqual(want);
    expect(readRelease(answer({ checksum: "notes" }), FILE, from)).toEqual(want);
  });

  it("fetches nothing when no checksum is published, because the file could not be checked", () => {
    expect(() => readRelease(answer({ checksum: "none" }), FILE, from)).toThrow(/publishes no checksum/);
    // Something that only looks like a checksum is none.
    const short = answer({ checksum: "beside" });
    fileOf(short).digest = "sha256:abc123";
    expect(() => readRelease(short, FILE, from)).toThrow(/publishes no checksum/);
    const other = answer({ checksum: "beside" });
    fileOf(other).digest = `sha512:${"a".repeat(128)}`;
    expect(() => readRelease(other, FILE, from)).toThrow(/publishes no checksum/);
  });

  it("fetches nothing when the two published checksums differ", () => {
    const a = answer();
    fileOf(a).digest = `sha256:${"b".repeat(64)}`;
    expect(() => readRelease(a, FILE, from)).toThrow(/two different checksums/);
  });

  it("fetches nothing from an address that is not the releases page's own", () => {
    const a = answer();
    fileOf(a).browser_download_url = `https://somewhere-else.example/${FILE}`;
    expect(() => readRelease(a, FILE, from)).toThrow(/points somewhere unexpected/);
    // An address that merely begins with the same letters is somewhere else too.
    fileOf(a).browser_download_url = `https://files.example.evil.example/${FILE}`;
    expect(() => readRelease(a, FILE, from)).toThrow(/points somewhere unexpected/);
  });

  it("says so when the release has no such file, or the answer is not a release", () => {
    expect(() => readRelease(answer(), "cloudflared-windows-amd64.exe", from)).toThrow(/has no file called cloudflared-windows-amd64\.exe/);
    for (const not of [null, "a page of text", 12, {}, { tag_name: "" }, []]) {
      expect(() => readRelease(not, FILE, from), JSON.stringify(not)).toThrow(/could not be read/);
    }
    expect(() => readRelease({ tag_name: "2026.12.2", assets: "none" }, FILE, from)).toThrow(/has no file called/);
  });

  it("does not take a file far larger than the program ever is", () => {
    const a = answer();
    fileOf(a).size = 2 * 1024 * 1024 * 1024;
    expect(() => readRelease(a, FILE, from)).toThrow(/far larger than the program ever is/);
  });

  it("keeps only plain letters of a release's name", () => {
    const a = answer();
    a.tag_name = '2026.12.2"><script>';
    expect(readRelease(a, FILE, from).version).toBe("2026.12.2script");
  });
});

// ---- fetching -----------------------------------------------------------------------

describe("fetching the program", () => {
  it("asks which release is the newest, fetches the file, checks it and keeps it", async () => {
    const program = fetcher();
    expect(program.status()).toEqual(IDLE);
    await program.get();

    expect(readFileSync(program.path).equals(PROGRAM)).toBe(true);
    expect(program.status()).toEqual({ ...IDLE, have: { version: "2026.12.2", fetched: new Date(NOW).toISOString() } });
    expect(JSON.parse(readFileSync(`${program.path}.json`, "utf8"))).toEqual({
      version: "2026.12.2",
      file: FILE,
      sha256: sha256(PROGRAM),
      fetched: new Date(NOW).toISOString(),
    });
    // Nothing half-fetched is left beside it.
    expect(existsSync(`${program.path}.part`)).toBe(false);
    // Off Windows a program has to be marked as one before it can be started.
    if (process.platform !== "win32") expect(statSync(program.path).mode & 0o111).toBe(0o111);

    // Three questions: the newest release, the file, and where GitHub sent it on to.
    expect(page!.asked.map((a) => a.path)).toEqual([
      "/repos/cloudflare/cloudflared/releases/latest",
      `/cloudflare/cloudflared/releases/download/2026.12.2/${FILE}`,
      `/kept-elsewhere/${FILE}`,
    ]);
  });

  it("says what it is to GitHub, and nothing about the player or the PC", async () => {
    await fetcher().get();
    for (const { headers } of page!.asked) {
      expect(headers["user-agent"]).toBe("cerberus-app");
      expect(headers.cookie).toBeUndefined();
      expect(headers.authorization).toBeUndefined();
      expect(headers.referer).toBeUndefined();
    }
    expect(page!.asked[0]!.headers.accept).toBe("application/vnd.github+json");
  });

  it("works with the checksum published in only one of its two places", async () => {
    for (const checksum of ["beside", "notes"] as const) {
      behave({ checksum });
      const program = fetcher({ path: join(dir, checksum, "cloudflared") });
      await program.get();
      expect(program.status().problem).toBe("");
      expect(readFileSync(program.path).equals(PROGRAM)).toBe(true);
    }
  });

  it("does not keep a file whose checksum is not the published one", async () => {
    const changed = Buffer.from(PROGRAM);
    changed[100] = changed[100]! ^ 1;
    behave({ sends: changed });
    const program = fetcher();
    await program.get();
    expect(program.status()).toMatchObject({ state: "failed", have: null });
    expect(program.status().problem).toMatch(/is not the cloudflared-linux-amd64 that Cloudflare published.*It was not kept/);
    expect(existsSync(program.path)).toBe(false);
    expect(existsSync(`${program.path}.part`)).toBe(false);
    expect(existsSync(`${program.path}.json`)).toBe(false);
  });

  it("does not keep a file that is longer or shorter than the published one", async () => {
    behave({ sends: Buffer.concat([PROGRAM, Buffer.from("and something more")]) });
    const longer = fetcher();
    await longer.get();
    expect(longer.status().problem).toMatch(/More arrived than cloudflared-linux-amd64 is long.*It was not kept/);
    expect(existsSync(longer.path)).toBe(false);
    expect(existsSync(`${longer.path}.part`)).toBe(false);

    behave({ sends: PROGRAM.subarray(0, 5000) });
    const shorter = fetcher();
    await shorter.get();
    expect(shorter.status().problem).toMatch(/It was not kept/);
    expect(existsSync(shorter.path)).toBe(false);
    expect(existsSync(`${shorter.path}.part`)).toBe(false);
  });

  it("fetches nothing when no checksum is published", async () => {
    behave({ checksum: "none" });
    const program = fetcher();
    await program.get();
    expect(program.status().problem).toMatch(/publishes no checksum/);
    expect(page!.asked).toHaveLength(1);
    expect(existsSync(program.path)).toBe(false);
  });

  it("leaves the program it had alone when a newer one does not arrive whole", async () => {
    const program = fetcher();
    await program.get();
    const first = program.status().have;

    const newer = Buffer.from(PROGRAM).reverse();
    behave({ version: "2027.1.0", program: newer, how: "cut" });
    await program.get();
    expect(program.status().state).toBe("failed");
    expect(program.status().problem).toMatch(/The download stopped half way/);
    expect(program.status().have).toEqual(first);
    expect(readFileSync(program.path).equals(PROGRAM)).toBe(true);
    expect(existsSync(`${program.path}.part`)).toBe(false);

    // Tried again once the line holds, the newer one takes its place and the complaint is gone.
    behave({ how: "whole" });
    await program.get();
    expect(program.status()).toMatchObject({ state: "idle", problem: "", have: { version: "2027.1.0" } });
    expect(readFileSync(program.path).equals(newer)).toBe(true);
  });

  it("gives up when nothing more arrives for a long while", async () => {
    behave({ how: "silent" });
    const program = fetcher({ silentMs: 150 });
    await program.get();
    expect(program.status().problem).toMatch(/nothing arrived for a long while/);
    expect(existsSync(program.path)).toBe(false);
    expect(existsSync(`${program.path}.part`)).toBe(false);
  });

  it("says in words why GitHub would not answer", async () => {
    for (const [refuse, words] of [
      [403, /too many were asked in the last hour/],
      [429, /too many were asked in the last hour/],
      [500, /GitHub answered with 500/],
    ] as const) {
      behave({ refuse });
      const program = fetcher();
      await program.get();
      expect(program.status().state, String(refuse)).toBe("failed");
      expect(program.status().problem).toMatch(words);
    }
  });

  it("says the PC may be offline when the releases page cannot be reached", async () => {
    await page!.close();
    page = undefined;
    const program = fetcher();
    await program.get();
    expect(program.status().problem).toMatch(/could not be reached. Check that this PC is online/);
  });

  it("says how far it is while it fetches, and a second press joins the first", async () => {
    behave({ how: "slow", pieces: 6, pauseMs: 40 });
    const program = fetcher();
    const first = program.get();
    const second = program.get();
    expect(second).toBe(first);
    expect(program.status()).toMatchObject({ state: "fetching", problem: "" });

    const seen: TunnelProgram[] = [];
    while (program.status().state === "fetching") {
      seen.push(program.status());
      await new Promise((r) => setTimeout(r, 15));
    }
    await first;
    const part = seen.filter((s) => s.received > 0 && s.received < PROGRAM.length);
    expect(part.length).toBeGreaterThan(0);
    expect(part.every((s) => s.total === PROGRAM.length)).toBe(true);
    // The numbers only ever grow.
    expect(seen.map((s) => s.received)).toEqual([...seen.map((s) => s.received)].sort((a, b) => a - b));
    // One fetching, not two.
    expect(page!.asked.filter((a) => a.path.endsWith("/latest"))).toHaveLength(1);
    expect(program.status()).toMatchObject({ state: "idle", received: 0, total: 0, have: { version: "2026.12.2" } });
  });

  it("tells whoever holds the old program to let go, once, after the new one is checked and before it takes its place", async () => {
    const program = fetcher();
    await program.get();
    const newer = Buffer.from(PROGRAM).reverse();
    behave({ version: "2027.1.0", program: newer });
    const calls: string[] = [];
    await program.get(() => {
      // The new one has arrived whole, and the old one is still where it was.
      calls.push(`${readFileSync(`${program.path}.part`).equals(newer)} ${readFileSync(program.path).equals(PROGRAM)}`);
    });
    expect(calls).toEqual(["true true"]);
    expect(readFileSync(program.path).equals(newer)).toBe(true);

    // A file that fails its check never gets that far.
    behave({ sends: Buffer.from(PROGRAM) });
    let told = 0;
    await program.get(() => {
      told++;
    });
    expect(told).toBe(0);
    expect(readFileSync(program.path).equals(newer)).toBe(true);
  });

  it("takes the place of a program that was running until a moment ago", async () => {
    // Windows will not let a running program's file be replaced. A copy of
    // Node stands in for the old program: it is real, and it stays running.
    const path = join(dir, "programs", process.platform === "win32" ? "cloudflared.exe" : "cloudflared");
    const program = fetcher({ path });
    await program.get();
    copyFileSync(process.execPath, path);
    const old: ChildProcess = spawn(path, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } });
    await new Promise<void>((resolve, reject) => {
      old.once("spawn", () => resolve());
      old.once("error", reject);
    });
    try {
      await program.get(() => old.kill());
      expect(program.status().problem).toBe("");
      expect(readFileSync(path).equals(PROGRAM)).toBe(true);
    } finally {
      old.kill();
    }
  }, 30_000);
});

// ---- with the phone link --------------------------------------------------------------

const LIGHT = { n: 1024, r: 8, p: 1 };
const PASSWORD = "gravel-otter-seventeen-lamps";
const STANDIN = fileURLToPath(new URL("../fixtures/standin-cloudflared.mjs", import.meta.url));

async function until<T>(read: () => T, want: (value: T) => boolean): Promise<T> {
  for (let n = 0; n < 400; n++) {
    const value = read();
    if (want(value)) return value;
    await new Promise((r) => setTimeout(r, 25));
  }
  return read();
}

describe("the phone link and the program", () => {
  let t: TestApp;
  let remote: Remote;
  beforeEach(() => {
    t = makeTestApp();
    remote = new Remote(t.app, { cost: LIGHT });
  });
  afterEach(async () => {
    await remote.shutDown();
    t.cleanup();
  });

  /** A door on a port of its own, a real tunnel that only knows the fetched program, and the fetcher. */
  function attach(program: Cloudflared): Tunnel {
    const port = 47000 + Math.floor(Math.random() * 2000);
    const outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside" });
    const tunnel = new Tunnel({ port, candidates: [program.path], fallback: "" });
    remote.attach(new OutsideDoor({ fetch: outside.fetch, port }), tunnel, program);
    return tunnel;
  }

  it("does not ask the PC to look for the program elsewhere when it is told the only places", () => {
    const tunnel = new Tunnel({ port: 42999, candidates: [join(dir, "not-there")], fallback: "" });
    tunnel.start();
    expect(tunnel.status()).toEqual({ state: "missing", address: "", problem: HOW_TO_GET_IT });
    tunnel.stop();
  });

  it("says nothing can be fetched when no fetcher was handed over", () => {
    expect(remote.status().program).toEqual({ canFetch: false, file: "", state: "idle", received: 0, total: 0, problem: "", have: null });
    expect(() => remote.fetchProgram()).toThrow(UserError);
  });

  it("fetches nothing by itself: not when switched on, not when the tunnel is tried again", async () => {
    const program = fetcher();
    attach(program);
    await remote.setPassword(PASSWORD);
    await remote.turn(true);
    remote.restartTunnel();
    await new Promise((r) => setTimeout(r, 200));
    expect(page!.asked).toHaveLength(0);
    expect(remote.status()).toMatchObject({ on: true, tunnel: { state: "missing", problem: HOW_TO_GET_IT }, program: IDLE });
  });

  // A file that says what runs it stands in for the program. Windows has no such files.
  it.skipIf(process.platform === "win32")("starts the tunnel by itself once the missing program has been fetched", async () => {
    behave({ program: standinProgram(readFileSync(STANDIN, "utf8")), how: "slow", pieces: 4, pauseMs: 30 });
    const program = fetcher();
    const tunnel = attach(program);
    await remote.setPassword(PASSWORD);
    await remote.turn(true);
    expect(remote.status().tunnel.state).toBe("missing");

    remote.fetchProgram();
    expect(remote.status().program.state).toBe("fetching");
    const on = await until(
      () => remote.status(),
      (s) => s.tunnel.state === "on",
    );
    expect(on.tunnel).toEqual({ state: "on", address: "https://stand-in-tunnel-for-tests.trycloudflare.com", problem: "" });
    expect(on.program).toMatchObject({ state: "idle", problem: "", have: { version: "2026.12.2" } });
    expect(tunnel.status().state).toBe("on");
  });

  it.skipIf(process.platform === "win32")("stops a running tunnel to put a newer program in, and starts it again", async () => {
    const script = readFileSync(STANDIN, "utf8");
    behave({ program: standinProgram(script) });
    const program = fetcher();
    const tunnel = attach(program);
    await program.get();
    await remote.setPassword(PASSWORD);
    await remote.turn(true);
    await until(
      () => tunnel.status(),
      (s) => s.state === "on",
    );

    const newer = standinProgram(script.replaceAll("stand-in-tunnel-for-tests", "a-newer-stand-in"));
    behave({ version: "2027.1.0", program: newer });
    remote.fetchProgram();
    const on = await until(
      () => remote.status(),
      (s) => s.program.have?.version === "2027.1.0" && s.tunnel.state === "on",
    );
    // The address is the one the newer program gives, so it is the newer one that runs.
    expect(on.tunnel.address).toBe("https://a-newer-stand-in.trycloudflare.com");
  });

  it("leaves the tunnel off when the program is fetched while the phone link is off", async () => {
    const program = fetcher();
    const tunnel = attach(program);
    await remote.setPassword(PASSWORD);
    remote.fetchProgram();
    await until(
      () => program.status(),
      (s) => s.have !== null,
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(remote.isOn()).toBe(false);
    expect(tunnel.status().state).toBe("off");
  });

  it("says why when the fetching failed, and leaves the tunnel as it was", async () => {
    behave({ refuse: 403 });
    const program = fetcher();
    attach(program);
    await remote.setPassword(PASSWORD);
    await remote.turn(true);
    remote.fetchProgram();
    const failed = await until(
      () => remote.status(),
      (s) => s.program.state === "failed",
    );
    expect(failed.program.problem).toMatch(/too many were asked in the last hour/);
    expect(failed.tunnel.state).toBe("missing");
  });

  describe("at the two doors", () => {
    const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
    const TUNNEL_HOST = "calm-river-example.trycloudflare.com";

    it("is fetched on a press at the PC, and never from another device", async () => {
      const program = fetcher();
      const local = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote });
      const outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside" });
      attach(program);
      await remote.setPassword(PASSWORD);
      await remote.turn(true);

      // A signed-in phone asks, and is refused before anything is fetched.
      const { token } = await remote.login(PASSWORD, PHONE);
      const away = await outside.request("http://localhost/api/remote/program", {
        method: "POST",
        headers: { host: TUNNEL_HOST, "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", "user-agent": PHONE, cookie: `__Host-cerberus=${token}`, "content-type": "application/json" },
        body: "{}",
      });
      expect(away.status).toBe(403);
      expect(((await away.json()) as { error: string }).error).toMatch(/only be done at the PC/);
      await new Promise((r) => setTimeout(r, 100));
      expect(page!.asked).toHaveLength(0);

      // The same press at the PC starts it and answers at once with how the door stands.
      const here = await local.request("http://localhost/api/remote/program", {
        method: "POST",
        headers: { host: "localhost:42070", "content-type": "application/json" },
        body: "{}",
      });
      expect(here.status).toBe(200);
      expect(((await here.json()) as RemoteStatus).program.state).toBe("fetching");
      await until(
        () => program.status(),
        (s) => s.have !== null,
      );
      expect(readFileSync(program.path).equals(PROGRAM)).toBe(true);
    });
  });
});
