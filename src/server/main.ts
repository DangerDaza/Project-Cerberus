// Starts Cerberus on this PC from a console: `npm start`, or start.bat.
//
// The quiet filter has to be in place before the database code is even
// loaded, so the rest of the app is loaded in a second step.

import "./quiet.ts";

const { startCerberus, StartError } = await import("./start.ts");

try {
  const running = await startCerberus();
  console.log(
    `\n  Cerberus is running.\n  Open http://localhost:${running.port} in your browser.\n` +
      `  Your worlds are saved in ${running.dataDir}\n  Press Ctrl+C to stop.\n`,
  );
  if (running.outsideOn) console.log("  Playing from other devices is on. Its address is in Settings.\n");

  const shutdown = (): void => {
    void running.stop().then(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
} catch (err) {
  const message = err instanceof StartError ? err.message : `Cerberus couldn't start: ${(err as Error).message}`;
  // One sentence to a line, as the window is narrow.
  console.error(`\n  ${message.replace(/\. (?=[A-Z])/g, ".\n  ")}\n`);
  process.exit(1);
}
