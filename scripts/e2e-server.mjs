// Starts a throwaway Cerberus for the browser tests: its own port, an empty
// data folder made fresh for every run, and a quick stand-in narrator.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.CERBERUS_DATA = mkdtempSync(join(tmpdir(), "cerberus-e2e-"));
process.env.CERBERUS_PORT ??= "42171";
process.env.CERBERUS_STANDIN_DELAY_MS ??= "8";

await import("../dist/server/main.js");
