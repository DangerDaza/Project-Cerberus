// The Update button: fetching a newer version of Cerberus from Settings,
// switching to another branch, starting over afterwards, and the copy of the
// worlds that is kept before a new version first opens them.
//
// The git here is the real one, at work on throwaway folders: one stands in
// for the place the code comes from, one for the copy on the PC.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Supervisor, type ServiceChild } from "../../src/desktop/supervisor.ts";
import { createApp } from "../../src/server/app.ts";
import { KEPT_COPIES, KEPT_FOLDER, keepBeforeNewVersion } from "../../src/server/keptcopy.ts";
import { Remote } from "../../src/server/remote/remote.ts";
import { isBranchName, orderBranches, Updater, type Git } from "../../src/server/update.ts";
import type { FromService, ToService } from "../../src/shared/shell.ts";
import { branchesOffered, branchLabel, type UpdateView } from "../../src/shared/update.ts";
import { makeTestApp, type TestApp } from "../helpers/app.ts";

let dir: string;
let origin: string;
let pc: string;

const git = (cwd: string, ...args: string[]): string =>
  String(execFileSync("git", ["-C", cwd, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { stdio: ["ignore", "pipe", "pipe"] })).trim();

function commit(cwd: string, file: string, text: string, message: string): void {
  writeFileSync(join(cwd, file), text);
  git(cwd, "add", "-A");
  git(cwd, "commit", "-q", "-m", message);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cerberus-update-"));
  origin = join(dir, "origin");
  pc = join(dir, "pc");
  mkdirSync(origin);
  git(origin, "init", "-q", "-b", "main");
  commit(origin, "story.txt", "one\n", "The first version");
  git(origin, "branch", "side");
  execFileSync("git", ["clone", "-q", origin, pc], { stdio: "ignore" });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("where this copy stands", () => {
  it("names the branch and the version in use, and has not looked yet", async () => {
    const view = await new Updater({ root: pc }).view();
    expect(view).toMatchObject({ can: true, branch: "main", subject: "The first version", behind: null, looked: null, changed: [], waiting: false, canRestart: false });
    expect(view.commit).toBe(git(pc, "rev-parse", "--short", "HEAD"));
    expect(view.branches).toEqual(["main", "side"]);
  });

  it("says so in a sentence when the folder was not fetched with git, and when there is no git", async () => {
    const plain = join(dir, "plain");
    mkdirSync(plain);
    const view = await new Updater({ root: plain }).view();
    expect(view.can).toBe(false);
    expect(view.why).toContain("installer");
    await expect(new Updater({ root: plain }).update()).rejects.toThrow(/installer/);

    const none: Git = () => Promise.resolve({ code: 1, out: "", err: "", missing: true });
    expect((await new Updater({ root: pc, git: none }).view()).why).toContain("Git was not found");
  });

  it("puts the branch in use first, then main, then the rest by name", () => {
    expect(orderBranches(["zeta", "main", "alpha", "claude/x", "alpha"], "claude/x")).toEqual(["claude/x", "main", "alpha", "zeta"]);
  });

  it("offers the branches in use by a name that says what they are, and the rest only when asked", () => {
    const old = "claude/step-7-new-front-end";
    const all = [old, "Graph-Database", "claude/a-fix", "claude/b-fix"];
    // On the version that is played there is nothing to switch to until the rest is asked for.
    expect(branchesOffered(all, "Graph-Database", false)).toEqual([]);
    expect(branchesOffered(all, "Graph-Database", true)).toEqual([old, "claude/a-fix", "claude/b-fix"]);
    expect(branchesOffered(all, old, false)).toEqual(["Graph-Database"]);
    expect(branchesOffered(all, "claude/a-fix", false)).toEqual(["Graph-Database"]);
    // A copy that has none of them offers what it has.
    expect(branchesOffered(["main", "side"], "main", false)).toEqual(["side"]);
    expect(branchLabel("Graph-Database")).toBe("Main version");
    expect(branchLabel(old)).toBe("Old version, before the graph database");
    expect(branchLabel("side")).toBe("side");
  });

  it("takes nothing for a branch's name that git could read as something else", () => {
    for (const good of ["main", "claude/step-7-new-front-end", "v1.2_x"]) expect(isBranchName(good)).toBe(true);
    for (const bad of ["", "-f", "--upload-pack=x", "a..b", "a b", "a;b", "x/", "x.lock", "a:b", "$(x)"]) expect(isBranchName(bad)).toBe(false);
  });
});

describe("looking for updates and fetching one", () => {
  it("counts what waits, names it, and changes no file until Update is pressed", async () => {
    const updater = new Updater({ root: pc });
    commit(origin, "story.txt", "two\n", "A second version");
    commit(origin, "more.txt", "more\n", "And a third");

    const looked = await updater.look();
    expect(looked).toMatchObject({ behind: 2, news: ["And a third", "A second version"], waiting: false });
    expect(looked.looked).not.toBeNull();
    expect(readFileSync(join(pc, "story.txt"), "utf8")).toBe("one\n");

    const updated = await updater.update();
    expect(updated).toMatchObject({ behind: 0, news: [], waiting: true, subject: "And a third" });
    expect(readFileSync(join(pc, "story.txt"), "utf8")).toBe("two\n");
    expect(existsSync(join(pc, "more.txt"))).toBe(true);
  });

  it("is not waiting to start over when there was nothing newer", async () => {
    const updated = await new Updater({ root: pc }).update();
    expect(updated).toMatchObject({ behind: 0, waiting: false });
  });

  it("refuses to write over a file changed on this PC, names it, and changes nothing", async () => {
    const updater = new Updater({ root: pc });
    commit(origin, "story.txt", "two\n", "A second version");
    writeFileSync(join(pc, "story.txt"), "mine\n");
    expect((await updater.view()).changed).toEqual(["story.txt"]);
    await expect(updater.update()).rejects.toThrow(/story\.txt.*Nothing was changed/);
    expect(readFileSync(join(pc, "story.txt"), "utf8")).toBe("mine\n");
    await expect(updater.switchTo("side")).rejects.toThrow(/story\.txt/);
    expect(git(pc, "symbolic-ref", "--short", "HEAD")).toBe("main");
  });

  it("only ever moves forward: a copy with changes of its own is left as it is", async () => {
    const updater = new Updater({ root: pc });
    commit(pc, "own.txt", "own\n", "Made on this PC");
    commit(origin, "story.txt", "two\n", "A second version");
    const before = git(pc, "rev-parse", "HEAD");
    await expect(updater.update()).rejects.toThrow(/did not go in/);
    expect(git(pc, "rev-parse", "HEAD")).toBe(before);
  });

  it("says the internet could not be asked when the place the code comes from is gone", async () => {
    const updater = new Updater({ root: pc });
    rmSync(origin, { recursive: true, force: true });
    await expect(updater.look()).rejects.toThrow(/could not look for a newer version/);
  });

  it("has nothing to update a copy to that follows no branch, and says to pick one", async () => {
    git(pc, "checkout", "-q", "--detach");
    const updater = new Updater({ root: pc });
    expect((await updater.view()).branch).toBe("");
    await expect(updater.update()).rejects.toThrow(/follows no branch/);
    expect((await updater.switchTo("main")).branch).toBe("main");
  });

  it("does one thing at a time", async () => {
    const updater = new Updater({ root: pc });
    const first = updater.look();
    await expect(updater.update()).rejects.toThrow(/already fetching/);
    await first;
  });
});

describe("switching to another branch", () => {
  it("fetches a branch that is not on this PC yet, at its newest version", async () => {
    const updater = new Updater({ root: pc });
    git(origin, "checkout", "-q", "-b", "newer");
    commit(origin, "newer.txt", "new\n", "Only on the new branch");
    git(origin, "checkout", "-q", "main");

    const view = await updater.switchTo("newer");
    expect(view).toMatchObject({ branch: "newer", subject: "Only on the new branch", waiting: true });
    expect(view.branches[0]).toBe("newer");
    expect(existsSync(join(pc, "newer.txt"))).toBe(true);
  });

  it("brings a branch that was here already up to its newest version", async () => {
    const updater = new Updater({ root: pc });
    await updater.switchTo("side");
    await updater.switchTo("main");
    git(origin, "checkout", "-q", "side");
    commit(origin, "side.txt", "side\n", "Newer on the side");
    git(origin, "checkout", "-q", "main");
    expect((await updater.switchTo("side")).subject).toBe("Newer on the side");
  });

  it("refuses a branch there is not, one it is on already, and a name that is none", async () => {
    const updater = new Updater({ root: pc });
    await expect(updater.switchTo("nowhere")).rejects.toThrow(/no branch called "nowhere"/);
    await expect(updater.switchTo("main")).rejects.toThrow(/already on "main"/);
    await expect(updater.switchTo("--force")).rejects.toThrow(/not the name of a branch/);
    expect(git(pc, "symbolic-ref", "--short", "HEAD")).toBe("main");
  });
});

describe("the Update button's addresses", () => {
  let t: TestApp;
  beforeEach(() => {
    t = makeTestApp();
  });
  afterEach(() => t.cleanup());

  const send = (app: ReturnType<typeof createApp>, method: string, path: string, body?: unknown, headers: Record<string, string> = { host: "localhost:42070" }): Promise<Response> =>
    Promise.resolve(
      app.request(`http://localhost${path}`, {
        method,
        headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );

  it("look, update and switch from the PC's own door", async () => {
    const api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", update: new Updater({ root: pc, canRestart: true }) });
    commit(origin, "story.txt", "two\n", "A second version");
    expect(((await (await send(api, "GET", "/api/update")).json()) as UpdateView).behind).toBeNull();
    expect(((await (await send(api, "POST", "/api/update/look", {})).json()) as UpdateView).behind).toBe(1);
    const updated = (await (await send(api, "POST", "/api/update", {})).json()) as UpdateView;
    expect(updated).toMatchObject({ waiting: true, canRestart: true, subject: "A second version" });
    const switched = await send(api, "POST", "/api/update/switch", { branch: "side" });
    expect(((await switched.json()) as UpdateView).branch).toBe("side");
    const bad = await send(api, "POST", "/api/update/switch", { branch: 7 });
    expect(bad.status).toBe(400);
  });

  it("says so, and does nothing, in a Cerberus that was handed no way to update", async () => {
    const api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test" });
    expect(((await (await send(api, "GET", "/api/update")).json()) as UpdateView).can).toBe(false);
    expect((await send(api, "POST", "/api/update", {})).status).toBe(409);
    expect((await send(api, "POST", "/api/update/restart", {})).status).toBe(409);
  });

  it("starts the app over only when it was handed a way to, after it has answered", async () => {
    let restarts = 0;
    const api = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", restart: () => restarts++ });
    const res = await send(api, "POST", "/api/update/restart", {});
    expect(res.status).toBe(200);
    expect(restarts).toBe(0);
    await new Promise((done) => setTimeout(done, 250));
    expect(restarts).toBe(1);
  });

  const PHONE = { host: "calm-river-example.trycloudflare.com", "x-forwarded-proto": "https", "cf-connecting-ip": "203.0.113.7", "user-agent": "a phone" };

  it("answers nothing at the door for other devices to a device that has not signed in", async () => {
    let asked = 0;
    const spy: Git = () => {
      asked++;
      return Promise.resolve({ code: 1, out: "", err: "", missing: false });
    };
    let restarts = 0;
    const remote = new Remote(t.app);
    const outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside", update: new Updater({ root: pc, git: spy }), restart: () => restarts++ });
    const before = asked;
    for (const [method, path] of [
      ["GET", "/api/update"],
      ["POST", "/api/update/look"],
      ["POST", "/api/update"],
      ["POST", "/api/update/switch"],
      ["POST", "/api/update/restart"],
    ] as const) {
      const res = await send(outside, method, path, method === "POST" ? { branch: "side" } : undefined, PHONE);
      expect(res.status, `${method} ${path}`).toBe(401);
    }
    await new Promise((done) => setTimeout(done, 250));
    expect(asked).toBe(before);
    expect(restarts).toBe(0);
  });

  it("lets a signed-in device look, update, switch branch and start Cerberus over, and warns before a branch it could not leave again", async () => {
    const restarts: boolean[] = [];
    const remote = new Remote(t.app, { cost: { n: 1024, r: 8, p: 1 } });
    await remote.setPassword("gravel-otter-seventeen-lamps");
    await remote.turn(true);
    const updater = new Updater({ root: pc, canRestart: true });
    const restart = (unattended: boolean): void => void restarts.push(unattended);
    const local = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, update: updater, restart });
    const outside = createApp({ app: t.app, worlds: t.worlds, play: t.play, version: "test", remote, door: "outside", update: updater, restart });
    const signIn = await send(outside, "POST", "/api/login", { password: "gravel-otter-seventeen-lamps" }, PHONE);
    expect(signIn.status).toBe(200);
    const phone = { ...PHONE, cookie: (signIn.headers.get("set-cookie") ?? "").split(";")[0]!, origin: `https://${PHONE.host}` };

    commit(origin, "story.txt", "two\n", "A second version");
    expect(((await (await send(outside, "GET", "/api/update", undefined, phone)).json()) as UpdateView).branch).toBe("main");
    expect(((await (await send(outside, "POST", "/api/update/look", {}, phone)).json()) as UpdateView).behind).toBe(1);
    const updated = await send(outside, "POST", "/api/update", {}, phone);
    expect(updated.status).toBe(200);
    expect((await updated.json()) as UpdateView).toMatchObject({ waiting: true, canRestart: true, subject: "A second version" });
    expect(readFileSync(join(pc, "story.txt"), "utf8")).toBe("two\n");

    // A branch whose own code can switch branches from a signed-in device, and "side", whose code cannot.
    git(origin, "checkout", "-q", "-b", "ready");
    mkdirSync(join(origin, "src", "shared"), { recursive: true });
    commit(origin, "src/shared/update.ts", "export const SWITCH_FROM_AWAY = 1;\n", "A way back");
    git(origin, "checkout", "-q", "main");
    await send(outside, "POST", "/api/update/look", {}, phone);
    expect(await (await send(outside, "POST", "/api/update/branch", { branch: "ready" }, phone)).json()).toEqual({ back: true });
    expect(await (await send(outside, "POST", "/api/update/branch", { branch: "side" }, phone)).json()).toEqual({ back: false });
    expect(await (await send(outside, "POST", "/api/update/branch", { branch: "no-such" }, phone)).json()).toEqual({ back: false });

    // The phone would be stuck on "side": refused, in words, until it says it means it.
    const stuck = await send(outside, "POST", "/api/update/switch", { branch: "side" }, phone);
    expect(stuck.status).toBe(409);
    expect(JSON.stringify(await stuck.json())).toContain("at the PC only");
    expect(git(pc, "symbolic-ref", "--short", "HEAD")).toBe("main");

    const there = await send(outside, "POST", "/api/update/switch", { branch: "ready" }, phone);
    expect(there.status).toBe(200);
    expect(((await there.json()) as UpdateView).branch).toBe("ready");
    expect(git(pc, "symbolic-ref", "--short", "HEAD")).toBe("ready");
    const meant = await send(outside, "POST", "/api/update/switch", { branch: "side", anyway: true }, phone);
    expect(meant.status).toBe(200);
    expect(git(pc, "symbolic-ref", "--short", "HEAD")).toBe("side");
    // At the PC nothing needs saying twice.
    expect((await send(local, "POST", "/api/update/switch", { branch: "main" })).status).toBe(200);
    expect(git(pc, "symbolic-ref", "--short", "HEAD")).toBe("main");

    // Asked from a phone, nobody is at the PC to answer a question on the way back up; asked at the PC, somebody is.
    expect((await send(outside, "POST", "/api/update/restart", {}, phone)).status).toBe(200);
    await new Promise((done) => setTimeout(done, 250));
    expect((await send(local, "POST", "/api/update/restart", {})).status).toBe(200);
    await new Promise((done) => setTimeout(done, 250));
    expect(restarts).toEqual([true, false]);
  });
});

describe("the hidden story server asking for a new start", () => {
  class Child implements ServiceChild {
    private listeners: ((m: FromService) => void)[] = [];
    private exits: ((code: number | null) => void)[] = [];
    send(_message: ToService): void {
      queueMicrotask(() => this.exits.forEach((l) => l(0)));
    }
    kill(): void {}
    onMessage(listener: (m: FromService) => void): void {
      this.listeners.push(listener);
    }
    onExit(listener: (code: number | null) => void): void {
      this.exits.push(listener);
    }
    say(message: FromService): void {
      for (const l of this.listeners) l(message);
    }
  }

  it("is passed on to the window once the server is ready, and not while it is being stopped", async () => {
    const child = new Child();
    let asked = 0;
    const supervisor = new Supervisor({ fork: () => child, onRestart: () => asked++ });
    const start = supervisor.start();
    child.say({ type: "restart" });
    expect(asked).toBe(0);
    child.say({ type: "ready", port: 5000, instance: "one", dataDir: "/data" });
    await start;
    child.say({ type: "restart" });
    expect(asked).toBe(1);
    const stopped = supervisor.stop();
    child.say({ type: "restart" });
    await stopped;
    expect(asked).toBe(1);
  });
});

describe("the copy of the worlds kept before a new version opens them", () => {
  let data: string;
  beforeEach(() => {
    data = join(dir, "data");
    mkdirSync(join(data, "worlds"), { recursive: true });
  });
  const fill = (text: string): void => {
    writeFileSync(join(data, "app.db"), `app ${text}`);
    writeFileSync(join(data, "worlds", "tallow.db"), `world ${text}`);
  };
  const copies = (): string[] => (existsSync(join(data, KEPT_FOLDER)) ? readdirSync(join(data, KEPT_FOLDER)).sort() : []);

  it("keeps nothing in a folder that has never held a world, and notes the version", () => {
    rmSync(join(data, "worlds"), { recursive: true });
    expect(keepBeforeNewVersion(data, "aaa")).toBeNull();
    expect(copies()).toEqual([]);
    expect(JSON.parse(readFileSync(join(data, "version.json"), "utf8"))).toMatchObject({ version: "aaa" });
  });

  it("keeps nothing while the version stays the same, and a copy when it changes", () => {
    fill("one");
    keepBeforeNewVersion(data, "aaa", new Date(2026, 0, 1, 10, 0, 0));
    const first = copies();
    // Worlds from before these copies were made: the first start with them is a change of version.
    expect(first).toHaveLength(1);
    fill("two");
    expect(keepBeforeNewVersion(data, "aaa", new Date(2026, 0, 1, 11, 0, 0))).toBeNull();
    expect(copies()).toEqual(first);

    const kept = keepBeforeNewVersion(data, "bbb", new Date(2026, 0, 2, 9, 5, 7));
    expect(kept).toBe(join(data, KEPT_FOLDER, "2026-01-02-090507-from-aaa"));
    expect(readFileSync(join(kept!, "app.db"), "utf8")).toBe("app two");
    expect(readFileSync(join(kept!, "worlds", "tallow.db"), "utf8")).toBe("world two");
    // The worlds themselves are where they were.
    expect(readFileSync(join(data, "worlds", "tallow.db"), "utf8")).toBe("world two");
  });

  it("keeps only the last few", () => {
    fill("x");
    for (let i = 0; i < KEPT_COPIES + 2; i++) keepBeforeNewVersion(data, `v${i}`, new Date(2026, 0, 1 + i, 8, 0, 0));
    const all = copies();
    expect(all).toHaveLength(KEPT_COPIES);
    expect(all.at(-1)).toContain(`from-v${KEPT_COPIES}`);
  });

  it("never stops a start: a copy that cannot be made is passed over, and tried again next time", () => {
    fill("x");
    writeFileSync(join(data, KEPT_FOLDER), "in the way");
    expect(() => keepBeforeNewVersion(data, "aaa")).not.toThrow();
    expect(existsSync(join(data, "version.json"))).toBe(false);
  });
});
