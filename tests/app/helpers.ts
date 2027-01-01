// What the app-window tests share: opening Cerberus as an app on its own
// ports with an empty data folder, and asking whether a Cerberus answers.

import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import type { RunningNote } from "../../src/server/running.ts";
import type { ServicesView } from "../../src/shared/services.ts";

export const root = fileURLToPath(new URL("../..", import.meta.url));
const standInTunnel = fileURLToPath(new URL("../fixtures/standin-cloudflared.mjs", import.meta.url));

export function emptyData(): string {
  return mkdtempSync(join(tmpdir(), "cerberus-app-"));
}

export interface Opened {
  app: ElectronApplication;
  win: Page;
  data: string;
  port: number;
}

/** What every Cerberus started by these tests is told: its ports, its folder, and never the real tunnel. */
export function envFor(data: string, port: number, more: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  return {
    ...env,
    CERBERUS_DATA: data,
    CERBERUS_PORT: String(port),
    CERBERUS_OUTSIDE_PORT: String(port + 1),
    CERBERUS_CLOUDFLARED: standInTunnel,
    CERBERUS_STANDIN_DELAY_MS: "8",
    // These tests run what is built. A window that rebuilt by itself whenever a
    // file had been touched would pull the build out from under them.
    CERBERUS_NO_UPDATE: "1",
    // An empty folder opens on the Worlds page, with no world in it. The test of the first launch asks for it.
    CERBERUS_WELCOME: "off",
    ...more,
  };
}

/** Starts the app and hands back its window, without waiting for anything to be shown in it. */
export async function launch(port: number, data = emptyData(), more: Record<string, string> = {}, args: string[] = []): Promise<Opened> {
  const app = await electron.launch({
    // Linux test machines run as root, where the page engine's sandbox cannot start.
    args: [...(process.platform === "linux" ? ["--no-sandbox"] : []), ...args, "."],
    cwd: root,
    env: envFor(data, port, more),
  });
  const win = await app.firstWindow();
  return { app, win, data, port };
}

/** Starts the app and waits until its window shows Cerberus itself. */
export async function open(port: number, data = emptyData(), more: Record<string, string> = {}): Promise<Opened> {
  const opened = await launch(port, data, more);
  await opened.win.waitForURL(`http://127.0.0.1:${port}/**`);
  await opened.win.getByRole("heading", { name: "Cerberus", level: 1 }).first().waitFor();
  // Past what a window opens with: the first press sends it on its way, the second ends it.
  await opened.win.keyboard.press("Escape");
  await opened.win.keyboard.press("Escape");
  return opened;
}

export async function answers(port: number): Promise<boolean> {
  try {
    return (await fetch(`http://127.0.0.1:${port}/api/state`, { signal: AbortSignal.timeout(800) })).ok;
  } catch {
    return false;
  }
}

export async function services(port: number): Promise<ServicesView> {
  return (await (await fetch(`http://127.0.0.1:${port}/api/services`)).json()) as ServicesView;
}

export function note(data: string): RunningNote | null {
  const file = join(data, "running.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as RunningNote) : null;
}

/** Closes the window the way a player does, with the cross in its corner. */
export async function closeWindow(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
}

export async function until(what: () => boolean | Promise<boolean>, ms = 10_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await what()) return true;
    await new Promise((done) => setTimeout(done, 100));
  }
  return false;
}
