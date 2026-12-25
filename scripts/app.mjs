// What Cerberus.bat runs, and what you can run yourself with: node scripts/app.mjs
//
// Opens Cerberus as one window. There is no console to keep open and no tab
// in a browser: the story server and everything else run hidden inside the
// app, and stop when it is closed.
//
// This script only gets things ready and then gets out of the way. It checks
// that Node is new enough, fetches what the app needs the first time, rebuilds
// when the code has changed, fetches the window's own program the first time,
// starts the app, and ends. Pass --wait to stay until the app is closed.
// Pass --wait --check to open it, make sure its window shows Cerberus, and
// close it again: it ends with 0 when it did.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { build, checkNode, fetchPackages, root, say, stop } from "./prepare.mjs";

const wait = process.argv.includes("--wait");
const passOn = process.argv.slice(2).filter((arg) => arg !== "--wait");

checkNode();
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
    stop([
      "The window's program could not be fetched. The lines above say why.",
      "If it was the internet connection, run this again.",
      "Until then, start.bat still runs Cerberus in your browser.",
    ]);
  }
}

// ---- start -----------------------------------------------------------------------

// Started on its own, so closing this console does not close Cerberus.
const child = spawn(program, [root, ...passOn], {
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
