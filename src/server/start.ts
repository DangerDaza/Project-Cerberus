// Opens the saved worlds and starts answering the browser.

import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { AppDb } from "./db/appdb.ts";
import { STARTER_WORLD } from "./db/starter.ts";
import { Worlds } from "./db/worlds.ts";
import { Play } from "./play.ts";

const here = dirname(fileURLToPath(import.meta.url));
// From src/server (run directly) or dist/server (built), the project is two folders up.
const root = resolve(here, "..", "..");

const port = Number(process.env.CERBERUS_PORT ?? 42070);
// Cerberus answers only on this PC until remote access is built (step 6).
const host = process.env.CERBERUS_HOST ?? "127.0.0.1";
const dataDir = resolve(process.env.CERBERUS_DATA ?? join(root, "data"));
const webDir = join(root, "dist", "web");

function version(): string {
  try {
    return (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version?: string }).version ?? "0";
  } catch {
    return "0";
  }
}

mkdirSync(dataDir, { recursive: true });
const app = new AppDb(join(dataDir, "app.db"));
const worlds = new Worlds(join(dataDir, "worlds"));
const play = new Play(app);

// A fresh install gets the starter world, so there is something to play at once.
if (worlds.ids().length === 0) worlds.create(STARTER_WORLD, { starter: true });

const hono = createApp({
  app,
  worlds,
  play,
  version: version(),
  webDir,
  allowedHosts: (process.env.CERBERUS_ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean),
});

const server = serve({ fetch: hono.fetch, port, hostname: host }, (info) => {
  console.log(`\n  Cerberus is running.\n  Open http://localhost:${info.port} in your browser.\n  Your worlds are saved in ${dataDir}\n  Press Ctrl+C to stop.\n`);
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      `\n  Port ${port} is already in use, so Cerberus can't start.\n` +
        `  If Cerberus is already running, open http://localhost:${port} in your browser.\n` +
        `  Otherwise close the program that uses the port, or pick another by setting CERBERUS_PORT.\n`,
    );
  } else {
    console.error(`\n  Cerberus couldn't start: ${error.message}\n`);
  }
  process.exit(1);
});

function shutdown(): void {
  play.stopAll();
  server.close();
  // Give a reply that was being written a moment to save what it has.
  setTimeout(() => {
    worlds.closeAll();
    app.db.close();
    process.exit(0);
  }, 300);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
