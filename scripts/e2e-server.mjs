// Starts a throwaway Cerberus for the browser tests: its own port, an empty
// data folder made fresh for every run, and a quick stand-in narrator.

import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.CERBERUS_DATA = mkdtempSync(join(tmpdir(), "cerberus-e2e-"));
process.env.CERBERUS_PORT ??= "42171";
process.env.CERBERUS_STANDIN_DELAY_MS ??= "8";
// A connection nobody is using stays open for the whole run: a test's request sent as the server closes one is lost.
process.env.CERBERUS_KEEP_ALIVE_MS ??= "600000";
// The heads start asleep and their dice always come up lowest, so every run plays the same story.
process.env.CERBERUS_HEADS ??= "off";
process.env.CERBERUS_HEAD_DICE ??= "low";
// The rule book's d20 always comes up 12, so a check comes out the same on every run.
process.env.CERBERUS_BOOK_D20 ??= "12";
process.env.CERBERUS_BOOK_DIE ??= "3";
// The door for other devices gets its own port, and a script stands in for
// Cloudflare's tunnel program, so no test ever opens a real tunnel.
process.env.CERBERUS_OUTSIDE_PORT ??= "42172";
// The pretend voice hums each paragraph for a third of a second, so reading a reply aloud is over quickly.
process.env.CERBERUS_PRETEND_VOICE_MS ??= "300";
// A stand-in for the engine behind Cerberus's own voice, and for the place its files come from:
// it hums and writes a few small files, so no test ever downloads the real model.
process.env.CERBERUS_VOICE_ENGINE ??= fileURLToPath(new URL("../tests/fixtures/standin-voice-engine.mjs", import.meta.url));
process.env.CERBERUS_CLOUDFLARED = fileURLToPath(new URL("../tests/fixtures/standin-cloudflared.mjs", import.meta.url));
// The first launch has a server of its own to be tested on. Here the tests' own street is already there.
process.env.CERBERUS_WELCOME ??= "off";
const { Worlds } = await import("../dist/server/db/worlds.js");
const { seedStarter } = await import("../dist/server/db/starter.js");
const street = JSON.parse(readFileSync(new URL("../tests/fixtures/street.json", import.meta.url), "utf8"));
const worlds = new Worlds(join(process.env.CERBERUS_DATA, "graph"));
worlds.create(street.world, { seed: (world) => seedStarter(world, street) });
worlds.closeAll();

// The Update button works on two throwaway git folders, never on the code these tests run from.
const { makeUpdateRepos } = await import("../tests/fixtures/update-repos.mjs");
process.env.CERBERUS_UPDATE_ROOT ??= makeUpdateRepos() || join(process.env.CERBERUS_DATA, "no-git");

await import("../dist/server/main.js");
