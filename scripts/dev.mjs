// Runs the server and the screen together while developing.
// The server restarts when its files change; the screen updates as you type.

import { spawn } from "node:child_process";

const isWindows = process.platform === "win32";
const children = [
  spawn(process.execPath, ["--watch", "src/server/main.ts"], { stdio: "inherit" }),
  spawn(isWindows ? "npx.cmd" : "npx", ["vite"], { stdio: "inherit", shell: isWindows }),
];

function stop() {
  for (const child of children) child.kill();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of children) child.on("exit", stop);
