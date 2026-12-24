// Starts a throwaway Cerberus for the browser tests: its own port, an empty
// data folder made fresh for every run, and a quick stand-in narrator.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.CERBERUS_DATA = mkdtempSync(join(tmpdir(), "cerberus-e2e-"));
process.env.CERBERUS_PORT ??= "42171";
process.env.CERBERUS_STANDIN_DELAY_MS ??= "8";
// The heads start asleep and their dice always come up lowest, so every run plays the same story.
process.env.CERBERUS_HEADS ??= "off";
process.env.CERBERUS_HEAD_DICE ??= "low";

await import("../dist/server/main.js");
