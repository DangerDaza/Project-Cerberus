// The story server as a hidden part of the app window.
//
// The app window starts this file in a process of its own that has no window
// and no console. The two talk in short messages: this side says when it is
// ready and on which port, or why it could not start; the window says when it
// is time to stop. It also runs under plain Node (child_process.fork), which
// is how the tests start it.

import "./quiet.ts";
import type { FromService, ToService } from "../shared/shell.ts";

const { startCerberus, StartError } = await import("./start.ts");

/** What Electron gives a hidden process to talk to the app that started it. */
interface ParentPort {
  postMessage(message: unknown): void;
  on(event: "message", listener: (event: { data: unknown }) => void): void;
}
const parentPort = (process as unknown as { parentPort?: ParentPort }).parentPort;

function tell(message: FromService): void {
  if (parentPort) parentPort.postMessage(message);
  else process.send?.(message);
}

let stop: (() => Promise<void>) | null = null;
let ending = false;

async function end(): Promise<void> {
  if (ending) return;
  ending = true;
  try {
    await stop?.();
  } finally {
    tell({ type: "stopped" });
    process.exit(0);
  }
}

function hear(message: unknown): void {
  if ((message as ToService | null)?.type === "stop") void end();
}
if (parentPort) parentPort.on("message", (event) => hear(event.data));
else process.on("message", hear);

// If the window that started this goes away without a word, stop as well:
// nothing is left that could show this Cerberus or stop it later.
process.on("disconnect", () => void end());
process.on("SIGINT", () => void end());
process.on("SIGTERM", () => void end());

try {
  const running = await startCerberus({ shell: "window", restart: (unattended) => tell({ type: "restart", unattended }) });
  stop = running.stop;
  console.log(`Cerberus is answering on port ${running.port}. Worlds are saved in ${running.dataDir}`);
  tell({ type: "ready", port: running.port, instance: running.instance, dataDir: running.dataDir });
} catch (err) {
  const known = err instanceof StartError;
  const message = known ? err.message : `Cerberus couldn't start: ${(err as Error).message}`;
  console.error(message);
  tell({ type: "failed", code: known ? err.code : "other", port: known ? err.port : 0, message });
  // Let the message leave before the process does.
  setTimeout(() => process.exit(known ? 3 : 1), 50);
}
