// Cerberus as one window.
//
// This is what runs when Cerberus is opened as an app. It shows one window
// and nothing else: no console, no browser tab. The story server, and with it
// the door for other devices, the tunnel and everything later, runs in a
// hidden process that this file starts, watches and stops.
//
// The window holds Cerberus's ordinary screen, loaded from the story server on
// this PC, exactly as a browser would get it. Nothing in the screen knows or
// needs to know that it is inside an app.

import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { app, BrowserWindow, Menu, nativeImage, screen, session, shell, Tray, utilityProcess } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import { Updater } from "../server/update.ts";
import { cerberusAnswers, instanceAt } from "../server/running.ts";
import type { ServicesView } from "../shared/services.ts";
import { BRANCHES_IN_USE, branchLabel } from "../shared/update.ts";
import { WINDOW_DEFAULTS } from "../shared/services.ts";
import type { FromService } from "../shared/shell.ts";
import { settingsFromArgs } from "./args.ts";
import { onClose } from "./closing.ts";
import { openLog } from "./log.ts";
import { actionOf, asUrl, failedPage, needsPackagesPage, NO_WAY_OUT, startingPage, type PageAction, type WaysOut } from "./pages.ts";
import { placesFor } from "./places.ts";
import { ServiceFailure, Supervisor, type ServiceChild } from "./supervisor.ts";
import { update, type Stale } from "./update.ts";
import { parseState, placeOn, SMALLEST } from "./windowState.ts";

const here = dirname(fileURLToPath(import.meta.url));
// From dist/desktop, the project is two folders up.
const root = resolve(here, "..", "..");
const isWindows = process.platform === "win32";
const isMac = process.platform === "darwin";

// A shortcut cannot set the environment, so it writes the ports and the
// folder after the program's name. From here on they are settings like any other.
Object.assign(process.env, settingsFromArgs(process.argv));

app.setName("Cerberus");
const places = placesFor({ root, packaged: app.isPackaged, appData: app.getPath("appData"), env: process.env });
mkdirSync(places.profile, { recursive: true });
// Everything the window keeps goes beside the worlds, so one folder holds all of Cerberus.
app.setPath("userData", places.profile);
if (isWindows) app.setAppUserModelId("app.cerberus.desktop");

const log = openLog(places.logFile);
const stateFile = join(places.profile, "window.json");
const preferredPort = Number(process.env.CERBERUS_PORT ?? 42070);
/**
 * `--check`: open, make sure the window really shows Cerberus, and close
 * again. Ends with 0 when it did and 1 when it did not. A quick way to find
 * out whether the app works on a PC without playing anything.
 */
const checking = process.argv.includes("--check");

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let supervisor: Supervisor | null = null;
/** True when this window started the story server itself, so it also stops it. */
let owned = false;
let port = 0;
let quitting = false;
let toldStillRunning = false;

// ---- one Cerberus, one window --------------------------------------------------

// Opening Cerberus a second time brings the window that is already there to
// the front, instead of starting another.
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  app.on("second-instance", () => show());
  app.on("activate", () => show());
  // Closing the window is decided in one place, below; never by default.
  app.on("window-all-closed", () => {});
  app.on("before-quit", (event) => {
    if (quitting) return;
    event.preventDefault();
    void quit();
  });
  void app.whenReady().then(begin);
}

// ---- the hidden story server ---------------------------------------------------

function forkService(): ServiceChild {
  const child = utilityProcess.fork(join(root, "dist", "server", "service.js"), [], {
    serviceName: "Cerberus story server",
    stdio: "pipe",
    cwd: root,
    env: { ...process.env, CERBERUS_DATA: places.dataDir, CERBERUS_SHELL: "window", CERBERUS_ANY_PORT: "1" },
  });
  child.stdout?.on("data", (chunk: Buffer) => log.write(chunk));
  child.stderr?.on("data", (chunk: Buffer) => log.write(chunk));
  return {
    send: (message) => child.postMessage(message),
    kill: () => void child.kill(),
    onMessage: (listener) => void child.on("message", (message: FromService) => listener(message)),
    onExit: (listener) => void child.on("exit", (code) => listener(code)),
  };
}

const appUrl = (): string => `http://127.0.0.1:${port}/`;
/** The page the window was on when the story server stopped by itself, without the address in front. */
let pageBefore = "";
const isOwn = (url: string): boolean => port > 0 && url.startsWith(appUrl());

async function servicesNow(): Promise<ServicesView | null> {
  try {
    const reply = await fetch(`${appUrl()}api/services`, { signal: AbortSignal.timeout(1500) });
    return reply.ok ? ((await reply.json()) as ServicesView) : null;
  } catch {
    return null;
  }
}

// ---- a newer version of the code -------------------------------------------------
//
// Opened from its shortcut there is no console and no starter script, so the
// window itself looks whether the code is newer than what was built, and has
// it built out of sight. See update.ts for the deciding.

/** Asks the starter's own code what is out of date, so there is one answer and not two. */
async function whatIsStale(): Promise<Stale> {
  const prepare = (await import(pathToFileURL(join(root, "scripts", "prepare.mjs")).href)) as { stale(): Stale };
  return prepare.stale();
}

/** Builds with no window of its own. What it prints goes to the log. */
function buildHidden(): Promise<number> {
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(root, "scripts", "ready.mjs")], {
      cwd: root,
      // The app's own program runs the script as plain Node, and every step it starts stays hidden too.
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", CERBERUS_HIDDEN: "1" },
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", (chunk: Buffer) => log.write(chunk));
    child.stderr.on("data", (chunk: Buffer) => log.write(chunk));
    child.on("error", (err) => {
      log.say(`The build could not be started: ${err.message}`);
      done(1);
    });
    child.on("exit", (code) => done(code ?? 1));
  });
}

const UNATTENDED = "--unattended";

/** Ends this run and starts the app over, so it runs what was just built. */
function startOver(why = "Built. Starting again with the new version.", built = true, unattended = false): void {
  log.say(why);
  // "--updated" says the build is done. After an update from Settings it is not: the next start looks and builds.
  // "--unattended" says nobody is at the PC: the update was asked for from another device, which is cut off
  // until Cerberus is back. It is carried through the build, and no further.
  const carried = process.argv.slice(1).filter((arg) => arg !== "--updated" && arg !== UNATTENDED);
  const alone = unattended || (built && process.argv.includes(UNATTENDED));
  app.relaunch({ args: [...carried, ...(built ? ["--updated"] : []), ...(alone ? [UNATTENDED] : [])] });
  void quit();
}

/**
 * Fetching packages replaces the window's own program, which cannot be done
 * while it is open. So the window closes and Cerberus.bat does it in a
 * console, where the fetching can be watched, and opens the window again.
 */
function handOver(): void {
  if (!isWindows) return;
  log.say("Handing over to Cerberus.bat to fetch what the new version needs.");
  // One line for the shell, quoted as a whole, since the path may hold spaces.
  // A check that was asked for is carried over, so the Cerberus that opens afterwards still does it.
  const line = `""${join(root, "Cerberus.bat")}" --after=${process.pid}${checking ? " --check" : ""}"`;
  spawn(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", line], {
    cwd: root,
    detached: true,
    stdio: "ignore",
    windowsVerbatimArguments: true,
  }).unref();
  void quit();
}

/** What runs when the app opens, and again when "Try again" is pressed. */
async function start(): Promise<void> {
  if (!win) return;
  await win.loadURL(asUrl(startingPage()));
  const result = await update({
    fromCode: !app.isPackaged,
    justRebuilt: process.argv.includes("--updated"),
    off: process.env.CERBERUS_NO_UPDATE === "1",
    stale: whatIsStale,
    tell: (what) => {
      log.say(what);
      void win?.loadURL(asUrl(startingPage(what)));
    },
    build: buildHidden,
  });
  if (result.kind === "rebuilt") {
    startOver();
  } else if (result.kind === "failed") {
    void showFailed(result.message);
  } else if (result.kind === "packages") {
    log.say("The code wants packages that are not fetched yet.");
    // Whoever starts Cerberus can say beforehand what to do, and is then not asked.
    // With nobody at the PC there is nobody to ask, and the device that asked for the update waits outside:
    // the packages are fetched where that can be done alone, and otherwise the version from before opens.
    const told = process.env.CERBERUS_WHEN_PACKAGES ?? (process.argv.includes(UNATTENDED) ? (isWindows ? "fetch" : "old") : undefined);
    if (told === "fetch" && isWindows) {
      handOver();
      return;
    }
    if (told === "old") {
      await connect();
      return;
    }
    if (checking) {
      console.log("Check failed: the code wants packages that are not fetched yet. Run the starter once.");
      void quit(1);
      return;
    }
    await win.loadURL(asUrl(needsPackagesPage({ canFetch: isWindows })));
  } else {
    await connect();
  }
}

/** Finds a Cerberus to show, or starts one, and puts it in the window. */
async function connect(): Promise<void> {
  if (!win) return;
  await win.loadURL(asUrl(startingPage()));
  try {
    // An older Cerberus that is already running on the usual port cannot say
    // which worlds it works on. It is most likely this copy's own, started
    // another way, so it is shown instead of starting a second one on top.
    if ((await cerberusAnswers(preferredPort)) && !(await instanceAt(preferredPort))) {
      owned = false;
      port = preferredPort;
      log.say(`Showing the Cerberus that was already running on port ${port}.`);
    } else {
      supervisor ??= new Supervisor({
        fork: forkService,
        onDown: () => {
          log.say("The story server stopped by itself. Starting it again.");
          // Which page was up, so the window can come back to it.
          const shown = win?.webContents.getURL() ?? "";
          if (isOwn(shown)) pageBefore = shown.slice(appUrl().length);
          void win?.loadURL(asUrl(startingPage("Starting again")));
        },
        onBack: (ready) => {
          port = ready.port;
          void win?.loadURL(appUrl() + pageBefore);
          pageBefore = "";
        },
        onRestart: (unattended) => startOver("Updated from Settings. Starting again to get the new version ready.", false, unattended),
        onGone: (failure) => void showFailed(failure.message),
      });
      try {
        const ready = await supervisor.start();
        owned = true;
        port = ready.port;
      } catch (err) {
        // Another Cerberus already works on these worlds: show that one.
        if (err instanceof ServiceFailure && err.code === "running" && err.port) {
          owned = false;
          port = err.port;
          log.say(`Showing the Cerberus that already works on these worlds, on port ${port}.`);
        } else {
          throw err;
        }
      }
    }
    await win?.loadURL(appUrl());
    if (checking) await check();
  } catch (err) {
    void showFailed(err instanceof Error ? err.message : String(err), err instanceof ServiceFailure && err.code === "engine");
  }
}

/** For `--check`: is Cerberus's own screen really in the window? Says so and ends. */
async function check(): Promise<void> {
  let drawn = false;
  for (let tries = 0; tries < 100 && !drawn && win && !win.isDestroyed(); tries++) {
    drawn = (await win.webContents.executeJavaScript("(document.querySelector('#root')?.childElementCount ?? 0) > 0").catch(() => false)) === true;
    if (!drawn) await new Promise((done) => setTimeout(done, 100));
  }
  const view = await servicesNow();
  const parts = view?.services.map((s) => `${s.id} ${s.state}`).join(", ") ?? "the story server did not say";
  const line = drawn
    ? `Check passed: the window shows Cerberus from port ${port}. Running in the background: ${parts}.`
    : "Check failed: the window opened, but Cerberus's screen never appeared in it.";
  log.say(line);
  console.log(line);
  await quit(drawn ? 0 : 1);
}

// ---- a version that does not start -----------------------------------------------
//
// The Update page is inside Cerberus, so a version that cannot start could
// never be left again without git. The window can do the two things that help
// by itself: fetch a newer version, and go back to the main one.

/** The branch that is played. */
const MAIN = BRANCHES_IN_USE[0]!.name;
/** How long the page of a version this PC cannot run waits for a press before it goes back by itself, in seconds. */
const GOES_BACK_AFTER = Number(process.env.CERBERUS_GOES_BACK_AFTER ?? 60);
let goingBack: NodeJS.Timeout | undefined;

const updaterHere = (): Updater => new Updater({ root: resolve(process.env.CERBERUS_UPDATE_ROOT ?? root), canRestart: true });

async function waysOut(alone: boolean): Promise<WaysOut> {
  if (app.isPackaged) return NO_WAY_OUT;
  try {
    const at = await updaterHere().view();
    if (!at.can) return NO_WAY_OUT;
    const main = at.branch !== MAIN && at.branches.includes(MAIN) ? branchLabel(MAIN) : "";
    return { newest: at.branch !== "", main, alone: main && alone ? GOES_BACK_AFTER : 0 };
  } catch {
    return NO_WAY_OUT;
  }
}

async function leaveVersion(to: "newest" | "main"): Promise<void> {
  await win?.loadURL(asUrl(startingPage(to === "main" ? `Going back to: ${branchLabel(MAIN)}` : "Looking for a newer version")));
  try {
    const updater = updaterHere();
    const before = await updater.view();
    const after = to === "main" ? await updater.switchTo(MAIN) : await updater.update();
    if (after.commit === before.commit && after.branch === before.branch) {
      await showFailed("This is already the newest version there is, and it does not start on this PC.");
      return;
    }
    // As when nobody is there to ask: whatever packages that version wants are part of what was pressed.
    startOver(`Now on ${after.branch} at ${after.commit}. Starting again.`, false, true);
  } catch (err) {
    await showFailed(err instanceof Error ? err.message : String(err));
  }
}

/** `alone`: nothing on this PC will make this version start, so it is left by itself when nobody is there to press. */
async function showFailed(message: string, alone = false): Promise<void> {
  log.say(`Could not start: ${message}`);
  if (checking) {
    console.log(`Check failed: ${message}`);
    void quit(1);
    return;
  }
  const ways = await waysOut(alone);
  clearTimeout(goingBack);
  if (ways.alone) goingBack = setTimeout(() => void leaveVersion("main"), ways.alone * 1000);
  void win?.loadURL(asUrl(failedPage({ message, lines: log.tail(12), logFile: log.file, ways })));
}

function act(action: PageAction): void {
  clearTimeout(goingBack);
  if (action === "again") void start();
  else if (action === "newest" || action === "main") void leaveVersion(action);
  else if (action === "quit") void quit();
  else if (action === "fetch") handOver();
  // "Not now": what is built still fits the packages that are here.
  else if (action === "old") void connect();
  else shell.showItemInFolder(log.file);
}

// ---- the window ----------------------------------------------------------------

function icon(): Electron.NativeImage {
  return nativeImage.createFromPath(join(root, "assets", isWindows ? "icon.ico" : "icon.png"));
}

function saveState(): void {
  if (!win || win.isDestroyed()) return;
  try {
    writeFileSync(stateFile, JSON.stringify({ box: win.getNormalBounds(), maximized: win.isMaximized() }));
  } catch {
    // The window opens at its usual size next time.
  }
}

function show(): void {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function makeMenu(): void {
  // On Windows the menu is never seen. It is there for its keys: copy and
  // paste, zoom, full screen, reload.
  const view: MenuItemConstructorOptions[] = [
    { role: "reload" },
    { type: "separator" },
    { role: "resetZoom" },
    { role: "zoomIn" },
    { role: "zoomIn", accelerator: "CommandOrControl+=", visible: false },
    { role: "zoomOut" },
    { type: "separator" },
    { role: "togglefullscreen" },
    { role: "toggleDevTools" },
  ];
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: "appMenu" } as MenuItemConstructorOptions] : []),
    { role: "editMenu" },
    { label: "View", submenu: view },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function makeWindow(): BrowserWindow {
  let saved: string | null = null;
  try {
    saved = readFileSync(stateFile, "utf8");
  } catch {
    // First start.
  }
  const state = parseState(saved);
  const box = placeOn(
    state,
    screen.getAllDisplays().map((d) => d.workArea),
  );

  const made = new BrowserWindow({
    ...box,
    minWidth: SMALLEST.width,
    minHeight: SMALLEST.height,
    show: false,
    title: "Cerberus",
    backgroundColor: "#000000",
    icon: icon(),
    autoHideMenuBar: false,
    webPreferences: {
      // The page is an ordinary web page and gets nothing more than a browser would give it.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Spell checking would fetch word lists from Google without asking.
      spellcheck: false,
    },
  });
  if (!isMac) made.setMenuBarVisibility(false);

  made.once("ready-to-show", () => {
    if (state.maximized) made.maximize();
    made.show();
  });

  const contents = made.webContents;

  // The window's own ground, seen at its edge while it is dragged larger, is
  // the ground of the theme that is on. The page says which colour that is.
  contents.on("did-change-theme-color", (_event, colour) => {
    if (typeof colour === "string" && /^#[0-9a-f]{6}$/i.test(colour) && !made.isDestroyed()) made.setBackgroundColor(colour);
  });

  // The window shows Cerberus and its own two pages. Any other address a
  // link leads to is opened in the PC's browser, never inside the window.
  contents.on("will-navigate", (event, url) => {
    const action = actionOf(url);
    if (action) {
      event.preventDefault();
      act(action);
      return;
    }
    if (isOwn(url)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !isOwn(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  // The page went away under the window: the Cerberus it showed has stopped.
  contents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
    // -3 is "stopped on purpose", which every change of page causes.
    if (!isMainFrame || code === -3 || !isOwn(url)) return;
    if (owned && supervisor?.running) return;
    void showFailed(
      owned
        ? `The story server did not answer (${description}).`
        : "The Cerberus this window was showing has stopped. Try again starts it here.",
    );
  });
  contents.on("render-process-gone", (_event, details) => {
    if (quitting || details.reason === "clean-exit") return;
    log.say(`The window's page stopped (${details.reason}). Loading it again.`);
    if (port) void made.loadURL(appUrl());
  });

  made.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    void closing();
  });
  // Windows is shutting down or the player is signing out: no time to ask anything.
  made.on("session-end", () => void quit());
  return made;
}

function makeTray(): Tray | null {
  try {
    const image = isWindows ? icon() : nativeImage.createFromPath(join(root, "assets", "tray.png"));
    const made = new Tray(image);
    made.setToolTip("Cerberus");
    made.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Open Cerberus", click: () => show() },
        { type: "separator" },
        { label: "Quit Cerberus", click: () => void quit() },
      ]),
    );
    made.on("click", () => show());
    return made;
  } catch (err) {
    log.say(`No icon by the clock: ${(err as Error).message}`);
    return null;
  }
}

// ---- closing and quitting --------------------------------------------------------

async function closing(): Promise<void> {
  const view = owned ? await servicesNow() : null;
  const action = onClose({
    owned,
    stayForDevices: view?.window.stayForDevices ?? WINDOW_DEFAULTS.stayForDevices,
    outsideOn: view?.services.some((s) => s.id === "outside-door" && s.state === "on") ?? false,
    hasTray: tray !== null,
  });
  if (action === "quit") {
    await quit();
    return;
  }
  saveState();
  win?.hide();
  tray?.setToolTip("Cerberus is running. Other devices can play.");
  if (!toldStillRunning && isWindows) {
    toldStillRunning = true;
    tray?.displayBalloon({
      title: "Cerberus is still running",
      content: "Other devices can keep playing. Click this icon to open Cerberus again, or right-click it to quit.",
    });
  }
}

async function quit(code = 0): Promise<void> {
  if (quitting) return;
  quitting = true;
  saveState();
  win?.hide();
  // The story server saves what it has and closes the worlds before anything else goes.
  if (owned) await supervisor?.stop();
  tray?.destroy();
  app.exit(code);
}

// ---- start -----------------------------------------------------------------------

async function begin(): Promise<void> {
  // The window fetches nothing from the internet by itself. Left alone, its
  // spell checker would get a word list from Google at the first start.
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setSpellCheckerEnabled(false);
  // Copying an address to the clipboard and going full screen are all the page may ask for.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, allow) => {
    allow(permission === "clipboard-sanitized-write" || permission === "fullscreen");
  });
  makeMenu();
  win = makeWindow();
  tray = makeTray();
  await start();
}
