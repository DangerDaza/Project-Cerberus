// A copy of the worlds, kept before a new version of Cerberus first opens them.
//
// A newer Cerberus may change how the worlds are saved, and an older one
// cannot always read them afterwards. So the way back after an update needs
// the worlds as they were. Every start looks which version last had the
// worlds open; when it was another one, the worlds are copied aside before
// anything opens them. That holds however the update was made: by the Update
// button, by hand, or by a newer installer.
//
// Only the last few copies are kept. Nothing here ever stops a start: a copy
// that cannot be made is said in a line and the start goes on.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SETTINGS_FILE, SETTINGS_FILES } from "./db/settingsgraph.ts";

/** How many copies are kept. Older ones go when a new one is made. */
export const KEPT_COPIES = 3;
export const KEPT_FOLDER = "kept-before-update";
const NOTE = "version.json";
/** What a copy holds: the settings and connections, and every world. */
const HELD = ["app.db", "app.db-wal", "app.db-shm", ...SETTINGS_FILES, "worlds", "graph"];

/** Which version of the code this is: git's number for it, else the version written in the package. */
export function codeVersion(root: string, packageVersion: string): string {
  try {
    if (existsSync(join(root, ".git"))) {
      const out = execFileSync("git", ["-C", root, "rev-parse", "--short=12", "HEAD"], { windowsHide: true, timeout: 5000, stdio: ["ignore", "pipe", "ignore"] });
      const commit = String(out).trim();
      if (/^[0-9a-f]{7,40}$/.test(commit)) return commit;
    }
  } catch {
    // No git, or not a git folder after all.
  }
  return `v${packageVersion}`;
}

function lastVersion(dataDir: string): string | null {
  try {
    const note = JSON.parse(readFileSync(join(dataDir, NOTE), "utf8")) as { version?: unknown };
    return typeof note.version === "string" && note.version ? note.version : null;
  } catch {
    return null;
  }
}

const two = (n: number): string => String(n).padStart(2, "0");

/**
 * Call before the worlds are opened. Answers the folder the copy went to, or
 * null when none was needed: the same version as last time, or no worlds yet.
 */
export function keepBeforeNewVersion(dataDir: string, version: string, now = new Date()): string | null {
  let kept: string | null = null;
  try {
    const last = lastVersion(dataDir);
    if (last === version) return null;
    const there = HELD.filter((name) => existsSync(join(dataDir, name)));
    // A folder that has never held a world has nothing to keep. One with no note was last opened by a
    // version from before these copies were made, which is exactly a version change.
    if (there.includes("app.db") || there.includes(SETTINGS_FILE) || there.includes("worlds") || there.includes("graph")) {
      const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
      const safe = (last ?? "earlier").replace(/[^A-Za-z0-9._-]/g, "");
      const folder = join(dataDir, KEPT_FOLDER, `${stamp}-from-${safe}`);
      mkdirSync(folder, { recursive: true });
      for (const name of there) cpSync(join(dataDir, name), join(folder, name), { recursive: true });
      kept = folder;
      const all = readdirSync(join(dataDir, KEPT_FOLDER), { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort();
      for (const old of all.slice(0, Math.max(0, all.length - KEPT_COPIES))) rmSync(join(dataDir, KEPT_FOLDER, old), { recursive: true, force: true });
      console.log(`A newer Cerberus is opening these worlds for the first time. A copy of them as they were is kept in ${folder}`);
    }
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(join(dataDir, NOTE), `${JSON.stringify({ version, since: now.toISOString() }, null, 2)}\n`);
  } catch (err) {
    console.error(`A copy of the worlds from before this version could not be kept: ${(err as Error).message}`);
  }
  return kept;
}
