// What start.bat runs, and what you can run yourself with: node scripts/start.mjs
//
// The older way of starting Cerberus: it runs in this console, which has to
// stay open, and shows itself in a tab of your browser. Cerberus.bat (or
// node scripts/app.mjs) opens it as one window of its own instead.
//
// It checks that this PC has what Cerberus needs, fetches what the app is built
// from the first time, rebuilds when the code has changed since the last build,
// starts Cerberus, and opens it in the browser. Pass --no-open to leave the
// browser alone.

import { spawn } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, fetchPackages, root, say } from "./prepare.mjs";
import { checkSetup } from "./setup-check.mjs";

const port = Number(process.env.CERBERUS_PORT ?? 42070);
const address = `http://localhost:${port}`;
const openBrowser = !process.argv.includes("--no-open") && !process.env.CERBERUS_NO_OPEN;

await checkSetup();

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

fetchPackages();
build();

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
