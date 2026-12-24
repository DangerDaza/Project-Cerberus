// What start.bat runs, and what you can run yourself with: node scripts/start.mjs
//
// It checks that Node is new enough, fetches what the app needs the first time,
// rebuilds when the code has changed since the last build, starts Cerberus, and
// opens it in the browser. Pass --no-open to leave the browser alone.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.CERBERUS_PORT ?? 42070);
const address = `http://localhost:${port}`;
const openBrowser = !process.argv.includes("--no-open") && !process.env.CERBERUS_NO_OPEN;

function say(text) {
  console.log(`  ${text}`);
}

function stop(lines) {
  console.error("");
  for (const line of lines) console.error(`  ${line}`);
  console.error("");
  process.exit(1);
}

// ---- Node itself ---------------------------------------------------------------

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  stop([
    `Cerberus needs Node.js 22.13 or newer. This PC has ${process.versions.node}.`,
    "Get the current LTS version from https://nodejs.org, install it over the old one,",
    "then run this again. SillyTavern keeps working with the newer version.",
  ]);
}

// ---- already running? ----------------------------------------------------------

async function answers() {
  try {
    const reply = await fetch(`http://127.0.0.1:${port}/api/state`, { signal: AbortSignal.timeout(800) });
    if (!reply.ok) return false;
    const body = await reply.json();
    return typeof body === "object" && body !== null && "narrator" in body;
  } catch {
    return false;
  }
}

function open(url) {
  const [command, args] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  try {
    const child = spawn(command, args, { stdio: "ignore", detached: true });
    // No browser to open is not a reason to stop: the address is printed as well.
    child.on("error", () => {});
    child.unref();
  } catch {
    // Same.
  }
}

if (await answers()) {
  say(`Cerberus is already running at ${address}.`);
  if (openBrowser) open(address);
  process.exit(0);
}

// ---- what the app needs ----------------------------------------------------------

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

function run(what, args) {
  // npm is a .cmd file on Windows, which only starts through the shell.
  const result = spawnSync("npm", args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
  if (result.error || result.status !== 0) {
    stop([
      `${what} didn't finish. The lines above say why.`,
      "If it was the internet connection, run this again.",
    ]);
  }
}

// npm writes node_modules/.package-lock.json when it installs, so a newer
// package-lock.json means the code was updated and wants different packages.
const lock = join(root, "package-lock.json");
const installed = join(root, "node_modules", ".package-lock.json");
if (!existsSync(installed) || modified(lock) > modified(installed)) {
  say("Fetching what Cerberus needs. This takes a minute the first time.");
  run("Fetching the packages", ["ci", "--no-audit", "--no-fund"]);
}

const stamp = join(root, "dist", ".built");
const sources = Math.max(
  newestIn(join(root, "src")),
  modified(join(root, "package.json")),
  modified(join(root, "vite.config.ts")),
  modified(join(root, "tsconfig.json")),
  modified(join(root, "tsconfig.server.json")),
);
const built =
  existsSync(join(root, "dist", "server", "main.js")) && existsSync(join(root, "dist", "web", "index.html"));
if (!built || sources > modified(stamp)) {
  say("Building Cerberus. This takes a few seconds.");
  run("The build", ["run", "build", "--silent"]);
  mkdirSync(join(root, "dist"), { recursive: true });
  writeFileSync(stamp, new Date().toISOString());
}

// ---- start -----------------------------------------------------------------------

await import(pathToFileURL(join(root, "dist", "server", "main.js")).href);

if (openBrowser) {
  for (let tries = 0; tries < 40; tries++) {
    if (await answers()) {
      open(address);
      break;
    }
    await new Promise((done) => setTimeout(done, 250));
  }
}
