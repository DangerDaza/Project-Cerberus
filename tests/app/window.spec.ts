// Cerberus as an app: one window, and everything else hidden behind it.

import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { expect, test, type ElectronApplication } from "@playwright/test";
import type { UpdateView } from "../../src/shared/update.ts";
// @ts-expect-error a plain script with no types of its own
import { makeUpdateRepos } from "../fixtures/update-repos.mjs";
import { answers, closeWindow, emptyData, envFor, launch, note, open, root, services, until } from "./helpers.ts";

const apps: ElectronApplication[] = [];
const others: ChildProcess[] = [];

test.afterEach(async () => {
  for (const app of apps.splice(0)) {
    // A test that already closed its app leaves nothing to do here.
    await app.evaluate(({ app: a }) => a.quit()).catch(() => {});
    await app.close().catch(() => {});
  }
  for (const child of others.splice(0)) child.kill();
});

/** Ends a Cerberus that was started by the app and not by a test: found by the story server it keeps. */
function endStartedOver(data: string): void {
  const server = note(data)!.pid;
  const parent =
    process.platform === "win32"
      ? execFileSync("powershell", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter "ProcessId=${server}").ParentProcessId`])
      : execFileSync("ps", ["-o", "ppid=", "-p", String(server)]);
  process.kill(Number(String(parent).trim()));
}

/** The door for other devices tells anyone which door it is, signed in or not. */
async function doorOpen(port: number): Promise<boolean> {
  try {
    return (await fetch(`http://127.0.0.1:${port}/api/door`, { signal: AbortSignal.timeout(800) })).ok;
  } catch {
    return false;
  }
}

test("opens one window that shows Cerberus, and closing it stops everything", async () => {
  const { app, win, data, port } = await open(42300);
  apps.push(app);

  expect(app.windows()).toHaveLength(1);
  await expect(win).toHaveTitle("Cerberus");
  // No menu bar under the title: the window holds the story and nothing else.
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isMenuBarVisible())).toBe(false);

  // The story server is a hidden part of the app, and says so.
  const view = await services(port);
  expect(view.shell).toBe("window");
  expect(view.services.map((s) => [s.id, s.state])).toEqual([
    ["server", "on"],
    ["outside-door", "off"],
    ["tunnel", "off"],
    ["meaning", "off"],
  ]);
  expect(note(data)?.port).toBe(port);

  const closed = app.waitForEvent("close");
  await closeWindow(app);
  await closed;

  expect(await answers(port)).toBe(false);
  // It left by the front door: the note that says "running here" is gone.
  expect(note(data)).toBeNull();
});

test("Settings lists what runs in the background, and offers to stay for other devices", async () => {
  const { app, win } = await open(42302);
  apps.push(app);

  await win.goto("http://127.0.0.1:42302/#/settings/services");
  const section = win.locator("section", { has: win.getByRole("heading", { name: "Running in the background" }) });
  await expect(section).toContainText("Cerberus is this one window.");
  await expect(section.locator('[data-service="server"]')).toContainText("running");
  await expect(section.locator('[data-service="server"]')).toContainText("http://localhost:42302");
  await expect(section.locator('[data-service="tunnel"]')).toContainText("off");

  const stay = section.getByRole("checkbox", { name: /Keep Cerberus running when I close the window/ });
  await expect(stay).toBeChecked();
  await stay.uncheck();
  await expect.poll(async () => (await services(42302)).window.stayForDevices).toBe(false);
});

test("opening Cerberus a second time shows the window that is already there", async () => {
  const { app, data, port } = await open(42304);
  apps.push(app);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.minimize());

  // The second start finds the first and ends at once, without a window of its own.
  const electronPath = (await import("electron")).default as unknown as string;
  const second = spawn(electronPath, [...(process.platform === "linux" ? ["--no-sandbox"] : []), "."], {
    cwd: root,
    env: envFor(data, port),
    stdio: "ignore",
  });
  others.push(second);
  const code = await new Promise<number | null>((done) => second.once("exit", done));
  expect(code).toBe(0);

  expect(app.windows()).toHaveLength(1);
  expect(
    await until(() => app.evaluate(({ BrowserWindow }) => !(BrowserWindow.getAllWindows()[0]?.isMinimized() ?? true))),
    "the first window came back up",
  ).toBe(true);
  expect((await services(port)).instance).toBe(note(data)?.instance);
});

test("a story server that dies is started again, and the window comes back to the page it was on", async () => {
  const { app, win, data, port } = await open(42306);
  apps.push(app);
  const first = note(data)!;
  await win.getByRole("link", { name: "Settings" }).first().click();
  // A small screen gives a small window, where Settings is its list first: a part is picked from it.
  const parts = win.getByRole("navigation", { name: "Parts of Settings" });
  const narrator = parts.getByRole("link", { name: "The narrator" });
  // A part stands under its group, which a narrow window opens with a press.
  await expect(parts).toBeVisible();
  if (!(await narrator.isVisible())) await parts.getByRole("button", { name: "How the story is written" }).click();
  await narrator.click();
  await win.getByRole("heading", { name: "The narrator" }).waitFor();
  const page = win.url().slice(`http://127.0.0.1:${port}`.length);
  expect(page).toBe("/#/settings/narrator");

  process.kill(first.pid);

  expect(await until(() => (note(data)?.instance ?? first.instance) !== first.instance), "a new story server took over").toBe(true);
  await win.waitForURL(`http://127.0.0.1:${note(data)!.port}${page}`);
  await win.getByRole("heading", { name: "The narrator" }).waitFor();
  expect(note(data)!.port).toBe(port);
  expect(app.windows()).toHaveLength(1);
});

test("a Cerberus that already works on these worlds is shown, not doubled", async () => {
  const data = emptyData();
  // The older way of starting, on another port than the app would pick.
  const console_ = spawn(process.execPath, ["dist/server/main.js"], { cwd: root, env: envFor(data, 42320), stdio: "ignore" });
  others.push(console_);
  expect(await until(() => answers(42320)), "the console's Cerberus started").toBe(true);

  const { app, win } = await launch(42308, data);
  apps.push(app);
  await win.waitForURL("http://127.0.0.1:42320/**");
  await win.getByRole("heading", { name: "Cerberus", level: 1 }).first().waitFor();
  // Nothing was started on the app's own port.
  expect(await answers(42308)).toBe(false);

  // Closing the window leaves the Cerberus it did not start alone.
  const closed = app.waitForEvent("close");
  await closeWindow(app);
  await closed;
  expect(await answers(42320)).toBe(true);
});

test("while other devices can play, closing the window leaves Cerberus running by the clock", async () => {
  const { app, data, port } = await open(42310);
  apps.push(app);

  const at = `http://127.0.0.1:${port}`;
  const send = (method: string, path: string, body: unknown = {}): Promise<Response> =>
    fetch(`${at}${path}`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  expect((await send("PUT", "/api/remote/password", { password: "five made up words here" })).ok).toBe(true);
  expect((await send("POST", "/api/remote/on")).ok).toBe(true);
  expect(await until(async () => (await services(port)).services.find((s) => s.id === "tunnel")?.state === "on")).toBe(true);

  await closeWindow(app);

  // The window is gone from the screen, and everything behind it carries on.
  expect(await until(() => app.evaluate(({ BrowserWindow }) => !(BrowserWindow.getAllWindows()[0]?.isVisible() ?? true)))).toBe(true);
  expect(await answers(port)).toBe(true);
  expect(await doorOpen(port + 1), "the door for other devices is still open").toBe(true);
  expect(note(data)?.port).toBe(port);

  // Opening Cerberus again brings the same window back.
  await app.evaluate(({ app: a }) => a.emit("second-instance"));
  expect(await until(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false))).toBe(true);

  // Quit, from the icon by the clock, stops all of it.
  const closed = app.waitForEvent("close");
  await app.evaluate(({ app: a }) => a.quit());
  await closed;
  expect(await answers(port)).toBe(false);
  expect(await doorOpen(port + 1)).toBe(false);
  expect(note(data)).toBeNull();
});

test("with that choice switched off, closing the window stops Cerberus even while other devices can play", async () => {
  const { app, port } = await open(42312);
  apps.push(app);
  const at = `http://127.0.0.1:${port}`;
  const send = (method: string, path: string, body: unknown = {}): Promise<Response> =>
    fetch(`${at}${path}`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  await send("PUT", "/api/remote/password", { password: "five made up words here" });
  await send("POST", "/api/remote/on");
  expect((await send("PUT", "/api/window", { stayForDevices: false })).ok).toBe(true);

  const closed = app.waitForEvent("close");
  await closeWindow(app);
  await closed;
  expect(await answers(port)).toBe(false);
});

test("a link to another site opens in the PC's browser, never inside the window", async () => {
  const { app, win, port } = await open(42314);
  apps.push(app);
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as unknown as { opened: string[] }).opened = opened;
    shell.openExternal = (url: string) => {
      opened.push(url);
      return Promise.resolve();
    };
  });

  await win.evaluate(() => {
    const link = document.createElement("a");
    link.href = "https://example.com/somewhere";
    link.textContent = "out";
    document.body.append(link);
    link.click();
    window.open("https://example.com/a-new-window");
  });

  const opened = (): Promise<string[]> => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened);
  await expect.poll(opened).toEqual(expect.arrayContaining(["https://example.com/somewhere", "https://example.com/a-new-window"]));
  expect(win.url()).toContain(`http://127.0.0.1:${port}/`);
  expect(app.windows()).toHaveLength(1);
});

test("when Cerberus cannot start, the window says why and can try again", async () => {
  const data = emptyData();
  // A folder where the settings file should be: the story server cannot open it.
  mkdirSync(join(data, "app.db"));

  const { app, win } = await launch(42316, data);
  apps.push(app);
  await expect(win.getByRole("heading", { name: "Cerberus could not start" })).toBeVisible();
  await expect(win.getByText("Your worlds are not touched by this.")).toBeVisible();
  expect(app.windows()).toHaveLength(1);

  rmSync(join(data, "app.db"), { recursive: true });
  await win.getByRole("link", { name: "Try again" }).click();
  await win.waitForURL("http://127.0.0.1:42316/**");
  await win.getByRole("heading", { name: "Cerberus", level: 1 }).first().waitFor();
});

test("a version whose database does not load here can be left again, by a press or by itself", async () => {
  test.setTimeout(120_000);
  const pc = makeUpdateRepos();
  expect(pc).not.toBe("");
  const git = (where: string, ...args: string[]): string => execFileSync("git", ["-C", where, ...args], { encoding: "utf8", windowsHide: true }).trim();
  // The branch that is played, and this copy standing on another one.
  git(join(pc, "..", "origin"), "branch", "Graph-Database", "main");
  git(pc, "fetch", "-q");
  git(pc, "checkout", "-q", "another-branch");
  // The database with a part missing, as Windows finds it.
  const broken = join(emptyData(), "engine.cjs");
  writeFileSync(broken, 'throw new Error("The specified module could not be found.");');
  const on = (): string => git(pc, "symbolic-ref", "--short", "HEAD");

  const waits = await launch(42352, emptyData(), { CERBERUS_UPDATE_ROOT: pc, CERBERUS_GRAPH_ENGINE: broken });
  apps.push(waits.app);
  await expect(waits.win.getByRole("heading", { name: "Cerberus could not start" })).toBeVisible();
  await expect(waits.win.getByText("could not load the database").first()).toBeVisible();
  await expect(waits.win.getByText("goes back by itself in 60 seconds")).toBeVisible();
  // There is nothing newer: it says so, and stays.
  await waits.win.getByRole("link", { name: "Get the newest version" }).click();
  await expect(waits.win.getByText("already the newest version").first()).toBeVisible();
  expect(on()).toBe("another-branch");
  await waits.app.close();

  // Nobody is there to press anything.
  const data = emptyData();
  const alone = await launch(42354, data, { CERBERUS_UPDATE_ROOT: pc, CERBERUS_GRAPH_ENGINE: broken, CERBERUS_GOES_BACK_AFTER: "2" });
  apps.push(alone.app);
  expect(await until(() => on() === "Graph-Database", 20_000)).toBe(true);
  // The version it went back to does load. The app starts over by itself and shows it.
  writeFileSync(broken, `module.exports = require(${JSON.stringify(createRequire(import.meta.url).resolve("@ladybugdb/core"))});`);
  const log = join(data, "logs", "cerberus.log");
  const said = (): string => (existsSync(log) ? readFileSync(log, "utf8") : "");
  expect(await until(() => answers(42354), 30_000), said()).toBe(true);
  expect(said()).toContain("Now on Graph-Database");
  endStartedOver(data);
  expect(await until(async () => !(await answers(42354)), 20_000)).toBe(true);
});

test("the window fetches nothing from the internet by itself", async () => {
  // The page engine writes down every request it makes, its own included,
  // when it is asked to. The file is finished when the app closes.
  const written = join(emptyData(), "requests.json");
  const { app, win } = await launch(42318, emptyData(), {}, [`--log-net-log=${written}`]);
  apps.push(app);
  // Every request the window's own session makes, for pages and for itself.
  await app.evaluate(({ session }) => {
    const seen: string[] = [];
    (globalThis as unknown as { seen: string[] }).seen = seen;
    session.defaultSession.webRequest.onBeforeRequest((details, go) => {
      seen.push(details.url);
      go({});
    });
  });
  await win.waitForURL("http://127.0.0.1:42318/**");
  await win.getByRole("heading", { name: "Cerberus", level: 1 }).first().waitFor();
  await win.reload();
  await win.getByRole("heading", { name: "Cerberus", level: 1 }).first().waitFor();

  const seen = await app.evaluate(() => (globalThis as unknown as { seen: string[] }).seen);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((url) => !url.startsWith("http://127.0.0.1:42318/") && !url.startsWith("data:") && !url.startsWith("devtools:"))).toEqual([]);

  // That was what the pages asked for. The engine also fetches things for
  // itself, which no page sees: with spell checking left on it got a word list
  // from Google a few seconds after the first start. Long enough for that.
  await win.waitForTimeout(6000);
  const closed = app.waitForEvent("close");
  await closeWindow(app);
  await closed;
  const asked = [...new Set([...readFileSync(written, "utf8").matchAll(/"url":"([^"]+)"/g)].map((found) => found[1]!))];
  expect(asked.some((url) => url.startsWith("http://127.0.0.1:42318/"))).toBe(true);
  const away = asked.filter((url) => /^(https?|wss?):/i.test(url) && !/^(https?|wss?):\/\/(127\.0\.0\.1|localhost)[:/]/i.test(url));
  expect(away).toEqual([]);
});

test("the settings a shortcut carries are read from the command line, and win", async () => {
  const data = emptyData();
  // The environment says one port and folder; the words after the program's name say another.
  const { app, win } = await launch(42330, emptyData(), {}, ["--cerberus-port=42320", "--cerberus-outside-port=42321", `--cerberus-data=${data}`]);
  apps.push(app);

  await win.waitForURL("http://127.0.0.1:42320/**");
  await win.getByRole("heading", { name: "Cerberus", level: 1 }).first().waitFor();
  expect(note(data)?.port).toBe(42320);
  expect(await answers(42330)).toBe(false);
});

test("after an update from Settings the whole app starts over by itself, and comes back on the same worlds", async () => {
  test.setTimeout(120_000);
  const pc = makeUpdateRepos();
  test.skip(!pc, "this machine has no git");
  const data = emptyData();
  const env = envFor(data, 42350, { CERBERUS_UPDATE_ROOT: pc });
  const logFile = join(data, "logs", "cerberus.log");
  const said = (): string => (existsSync(logFile) ? readFileSync(logFile, "utf8") : "");
  const ask = async (method: string, path: string): Promise<UpdateView & { ok?: boolean }> =>
    (await (await fetch(`http://127.0.0.1:42350${path}`, { method, headers: { "content-type": "application/json" }, body: method === "POST" ? "{}" : undefined })).json()) as UpdateView & { ok?: boolean };

  // Started the way a shortcut starts it, so nothing but the app itself can bring it back.
  const program = createRequire(import.meta.url)("electron") as string;
  const child = spawn(program, [...(process.platform === "linux" ? ["--no-sandbox"] : []), root], { cwd: root, env, stdio: "ignore" });
  others.push(child);
  expect(await until(() => answers(42350), 60_000), said()).toBe(true);
  const before = note(data)!;
  expect(await ask("GET", "/api/update")).toMatchObject({ can: true, canRestart: true, waiting: false });

  // Other devices can play, through a tunnel. Its address is what a phone would lose at a new start.
  const send = (method: string, path: string, body: unknown): Promise<Response> =>
    fetch(`http://127.0.0.1:42350${path}`, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const tunnelNow = async (): Promise<{ state: string; address: string }> => ((await (await fetch("http://127.0.0.1:42350/api/remote")).json()) as { tunnel: { state: string; address: string } }).tunnel;
  /** Which stand-in tunnel program is running: each start of it writes its own number. */
  const tunnelLog = join(data, "logs", "tunnel.log");
  const standIn = (): number => Number(/stand-in (\d+)/.exec(existsSync(tunnelLog) ? readFileSync(tunnelLog, "utf8") : "")?.[1] ?? 0);
  const alive = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  expect((await send("PUT", "/api/remote/password", { password: "gravel-otter-seventeen-lamps" })).ok).toBe(true);
  expect((await send("POST", "/api/remote/on", {})).ok).toBe(true);
  expect(await until(async () => (await tunnelNow()).state === "on", 20_000)).toBe(true);
  const address = (await tunnelNow()).address;
  const tunnel = standIn();
  expect(tunnel).toBeGreaterThan(0);

  expect(await ask("POST", "/api/update")).toMatchObject({ waiting: true, subject: "A door that creaks" });
  expect((await ask("POST", "/api/update/restart")).ok).toBe(true);

  // The first Cerberus ends, and one with another name for itself answers on the same port.
  expect(await until(() => note(data) !== null && note(data)!.instance !== before.instance && answers(42350), 60_000), said()).toBe(true);
  expect(said()).toContain("Updated from Settings. Starting again to get the new version ready.");
  // The one that came back runs the version that was fetched, so nothing waits any more.
  expect(await ask("GET", "/api/update")).toMatchObject({ waiting: false, subject: "A door that creaks" });

  // The tunnel was never stopped: the same program, at the same address, taken over by the Cerberus that came back.
  expect(await until(async () => (await tunnelNow()).state === "on", 20_000), said()).toBe(true);
  expect((await tunnelNow()).address).toBe(address);
  expect(standIn()).toBe(tunnel);
  expect(alive(tunnel)).toBe(true);
  // Switched off, a tunnel that was taken over stops like any other.
  expect((await send("POST", "/api/remote/off", {})).ok).toBe(true);
  expect(await until(() => !alive(tunnel), 10_000)).toBe(true);

  endStartedOver(data);
  expect(await until(async () => !(await answers(42350)), 20_000)).toBe(true);
});

// Last in this file on purpose: it builds Cerberus again, which the tests above should not have happen under them.
test("opened with no starter and newer code, the window rebuilds itself out of sight and starts over", async () => {
  test.setTimeout(300_000);
  const data = emptyData();
  const env = envFor(data, 42324);
  // The other tests switch this off. Here it is the thing being tested.
  delete env.CERBERUS_NO_UPDATE;
  const logFile = join(data, "logs", "cerberus.log");
  const said = (): string => (existsSync(logFile) ? readFileSync(logFile, "utf8") : "");

  // A file of the code is now newer than the last build, as after an update.
  const touched = new Date();
  utimesSync(join(root, "src", "shared", "shell.ts"), touched, touched);

  // Started the way a shortcut starts it: the window's program and this copy, nothing before it.
  const program = createRequire(import.meta.url)("electron") as string;
  const child = spawn(program, [...(process.platform === "linux" ? ["--no-sandbox"] : []), root, "--check"], { cwd: root, env, stdio: "ignore" });
  others.push(child);

  // The first run builds and starts the app over; the second passes the check and ends.
  expect(await until(() => said().includes("Check passed"), 240_000), said()).toBe(true);
  expect(said()).toContain("Getting the new version ready");
  expect(said()).toContain("Built. Starting again with the new version.");
  expect(said()).toContain("Check passed: the window shows Cerberus from port 42324");
  expect(statSync(join(root, "dist", ".built")).mtimeMs).toBeGreaterThanOrEqual(touched.getTime() - 2000);
  expect(await until(async () => !(await answers(42324)) && note(data) === null)).toBe(true);
});

test("the window's own ground is the ground of the theme that is on", async () => {
  const { app, win, port } = await open(42340);
  apps.push(app);
  const ground = (): Promise<string> => app.evaluate(({ BrowserWindow }) => (BrowserWindow.getAllWindows()[0]?.getBackgroundColor() ?? "").toLowerCase());
  const choose = (chosen: string): Promise<Response> =>
    fetch(`http://127.0.0.1:${port}/api/look`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ chosen }) });

  expect(await ground()).toBe("#050202");
  expect(await win.locator("html").getAttribute("data-theme")).toBe("block");

  // A light theme: the page arrives in it, and the window behind the page follows.
  expect((await choose("bone")).ok).toBe(true);
  await win.reload();
  await expect(win.locator("html")).toHaveAttribute("data-theme", "bone");
  expect(await until(async () => (await ground()) === "#f0eadd"), await ground()).toBe(true);

  expect((await choose("black")).ok).toBe(true);
  await win.reload();
  expect(await until(async () => (await ground()) === "#000000"), await ground()).toBe(true);
});

test("on a PC that has never had a world, the window opens on the first launch", async () => {
  // Every other test here starts the old way. This one asks for what a new player gets.
  const { app, win, port } = await launch(42344, emptyData(), { CERBERUS_WELCOME: "on" });
  apps.push(app);
  await win.waitForURL(`http://127.0.0.1:${port}/**`);
  await expect(win.getByRole("heading", { name: "An AI to tell the story" })).toBeVisible();
  await expect(win.getByRole("heading", { name: "Worlds" })).toHaveCount(0);
  expect(app.windows()).toHaveLength(1);

  // Nothing was made behind the player's back: the world they pick will be the first.
  const worlds = async (): Promise<string[]> => ((await (await fetch(`http://127.0.0.1:${port}/api/worlds`)).json()) as { worlds: { name: string }[] }).worlds.map((w) => w.name);
  expect(await worlds()).toEqual([]);

  // Skipped, the window goes to the list of worlds, and still nothing was made.
  await win.getByRole("button", { name: "Skip all of this" }).click();
  await expect(win.getByRole("heading", { name: "Worlds" })).toBeVisible();
  expect(await worlds()).toEqual([]);
});
