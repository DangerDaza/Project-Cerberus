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

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, Menu, nativeImage, screen, session, shell, Tray, utilityProcess } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import { cerberusAnswers, instanceAt } from "../server/running.ts";
import type { ServicesView } from "../shared/services.ts";
import { WINDOW_DEFAULTS } from "../shared/services.ts";
import type { FromService } from "../shared/shell.ts";
import { onClose } from "./closing.ts";
import { openLog } from "./log.ts";
import { actionOf, asUrl, failedPage, startingPage, type PageAction } from "./pages.ts";
import { placesFor } from "./places.ts";
import { ServiceFailure, Supervisor, type ServiceChild } from "./supervisor.ts";
import { parseState, placeOn, SMALLEST } from "./windowState.ts";

const here = dirname(fileURLToPath(import.meta.url));
// From dist/desktop, the project is two folders up.
const root = resolve(here, "..", "..");
const isWindows = process.platform === "win32";
const isMac = process.platform === "darwin";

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
        onGone: (failure) => showFailed(failure.message),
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
    showFailed(err instanceof Error ? err.message : String(err));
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

function showFailed(message: string): void {
  log.say(`Could not start: ${message}`);
  if (checking) {
    console.log(`Check failed: ${message}`);
    void quit(1);
    return;
  }
  void win?.loadURL(asUrl(failedPage({ message, lines: log.tail(12), logFile: log.file })));
}

function act(action: PageAction): void {
  if (action === "again") void connect();
  else if (action === "quit") void quit();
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
    showFailed(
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
  await connect();
}
