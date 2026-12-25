// What both ways of starting Cerberus do once the PC has been found ready
// (setup-check.mjs): fetch what the app is built from the first time, and
// build it again when the code has changed since the last build.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function say(text) {
  console.log(`  ${text}`);
}

export function stop(lines) {
  console.error("");
  for (const line of lines) console.error(`  ${line}`);
  console.error("");
  process.exit(1);
}

/** Prints everything there is to know about whether this PC is ready, for when fetching went wrong. */
export function showSetupCheck() {
  spawnSync(process.execPath, [join(root, "scripts", "setup-check.mjs")], { cwd: root, stdio: "inherit", windowsHide: process.env.CERBERUS_HIDDEN === "1" });
}

function modified(path) {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

function newestIn(folder) {
  let newest = 0;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    newest = Math.max(newest, entry.isDirectory() ? newestIn(path) : modified(path));
  }
  return newest;
}

function run(what, args, { outside = false } = {}) {
  // npm is a .cmd file on Windows, which only starts through the shell. There
  // the whole command goes as one line, which is what the shell is given
  // anyway; every word of it is written in this file, none comes from outside.
  // Run from the app window there is no console, and without this each step
  // would open one of its own.
  const options = { cwd: root, stdio: "inherit", windowsHide: process.env.CERBERUS_HIDDEN === "1" };
  const result = process.platform === "win32" ? spawnSync(["npm", ...args].join(" "), { ...options, shell: true }) : spawnSync("npm", args, options);
  if (result.error || result.status !== 0) {
    if (outside) showSetupCheck();
    stop([
      `${what} didn't finish. The lines above say why.`,
      "If it was the internet connection, run this again.",
      "If Cerberus is open, close it first: its files cannot be replaced while it runs.",
      "If none of that helps, send everything in this window to whoever is helping you.",
    ]);
  }
}

function packagesStale() {
  // npm writes node_modules/.package-lock.json when it installs, so a newer
  // package-lock.json means the code was updated and wants different packages.
  const lock = join(root, "package-lock.json");
  const installed = join(root, "node_modules", ".package-lock.json");
  return !(existsSync(installed) && modified(lock) <= modified(installed));
}

const stamp = join(root, "dist", ".built");

function buildStale() {
  const sources = Math.max(
    newestIn(join(root, "src")),
    modified(join(root, "package.json")),
    modified(join(root, "vite.config.ts")),
    modified(join(root, "tsconfig.json")),
    modified(join(root, "tsconfig.server.json")),
  );
  const built =
    existsSync(join(root, "dist", "server", "main.js")) &&
    existsSync(join(root, "dist", "desktop", "main.js")) &&
    existsSync(join(root, "dist", "web", "index.html"));
  return !(built && sources <= modified(stamp));
}

/** What is out of date, without doing anything about it. The app window asks this when it opens. */
export function stale() {
  return { packages: packagesStale(), build: buildStale() };
}

/** Fetches the packages when there are none yet, or when the code now wants different ones. */
export function fetchPackages() {
  if (!packagesStale()) return;
  say("Fetching what Cerberus needs. This can take a few minutes the first time.");
  run("Fetching the packages", ["ci", "--no-audit", "--no-fund"], { outside: true });
}

/** Builds the app when it has never been built, or when the code is newer than the last build. */
export function build() {
  if (!buildStale()) return;
  say("Building Cerberus. This takes a few seconds.");
  run("The build", ["run", "build", "--silent"]);
  mkdirSync(join(root, "dist"), { recursive: true });
  writeFileSync(stamp, new Date().toISOString());
}
