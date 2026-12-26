// What Cerberus.bat runs, and what you can run yourself with: node scripts/app.mjs
//
// Opens Cerberus as one window. There is no console to keep open and no tab
// in a browser: the story server and everything else run hidden inside the
// app, and stop when it is closed.
//
// This script only gets things ready and then gets out of the way. It checks
// that this PC has what Cerberus needs, fetches what the app is built from the
// first time, rebuilds when the code has changed, fetches the window's own
// program the first time, starts the app, and ends. Pass --wait to stay until
// the app is closed. Pass --wait --check to open it, make sure its window shows
// Cerberus, and close it again: it ends with 0 when it did.
//
// On Windows it also leaves a shortcut, "Cerberus", beside this copy. The
// shortcut opens the window with no console at all, so this script is only
// needed the first time and when the window itself asks for it.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, fetchPackages, root, say, showSetupCheck, stop } from "./prepare.mjs";
import { checkSetup } from "./setup-check.mjs";
import { makeShortcut, SHORTCUT } from "./shortcut.mjs";

const wait = process.argv.includes("--wait");
const after = Number(process.argv.find((arg) => arg.startsWith("--after="))?.slice("--after=".length) ?? 0);
const passOn = process.argv.slice(2).filter((arg) => arg !== "--wait" && !arg.startsWith("--after="));

await checkSetup();

// The window hands over to this script when packages have to be fetched,
// and names itself with --after. Its files cannot be replaced while it is
// still closing, so this waits until it has gone.
if (after > 0) {
  say("Waiting for the Cerberus window to close.");
  const gone = () => {
    try {
      process.kill(after, 0);
      return false;
    } catch {
      return true;
    }
  };
  for (let waited = 0; waited < 30_000 && !gone(); waited += 200) await new Promise((done) => setTimeout(done, 200));
  // Its helpers are the same program and end a moment after it.
  await new Promise((done) => setTimeout(done, 1500));
}

fetchPackages();
build();

// ---- the window's own program -----------------------------------------------------
//
// The window is made with Electron. Its program is not fetched with the other
// packages; it comes in one piece of about 160 MB the first time it is needed.

const electronDir = join(root, "node_modules", "electron");

function electronProgram() {
  try {
    const file = join(electronDir, "dist", readFileSync(join(electronDir, "path.txt"), "utf8").trim());
    return existsSync(file) ? file : "";
  } catch {
    return "";
  }
}

let program = electronProgram();
if (!program) {
  say("Fetching the window Cerberus opens in. About 160 MB, this one time.");
  const result = spawnSync(process.execPath, [join(electronDir, "install.js")], { cwd: root, stdio: "inherit" });
  program = result.status === 0 ? electronProgram() : "";
  if (!program) {
    showSetupCheck();
    stop([
      "The window's program could not be fetched. The lines above say why.",
      "If it was the internet connection, run this again.",
      "Until then, start.bat still runs Cerberus in your browser.",
    ]);
  }
}

// ---- the shortcut -----------------------------------------------------------------

// The settings this start was given (its ports, its folder) go on the app's
// own command line too, so the shortcut opens the very same Cerberus.
const { argsFromSettings } = await import(pathToFileURL(join(root, "dist", "desktop", "args.js")).href);
const settings = argsFromSettings(process.env);
const shortcut = existsSync(join(root, SHORTCUT));
if (makeShortcut({ root, program, settings }) && !shortcut) {
  say(`From now on, open Cerberus with the shortcut "Cerberus" in this folder. It shows no console.`);
}

// ---- start -----------------------------------------------------------------------

// Started on its own, so closing this console does not close Cerberus.
const child = spawn(program, [root, ...settings, ...passOn], {
  cwd: root,
  stdio: wait ? "inherit" : "ignore",
  detached: !wait,
  windowsHide: false,
});
child.on("error", (err) => stop([`Cerberus could not be opened: ${err.message}`]));

if (wait) {
  child.on("exit", (code) => process.exit(code ?? 0));
} else {
  child.unref();
  // Long enough to hear that it could not start at all, then out of the way.
  setTimeout(() => process.exit(0), 400);
}
