// Two throwaway git folders for the tests of the Update button: one stands in
// for the place Cerberus's code comes from, one for the copy on the PC. The
// copy is one change behind, and there are two more branches to switch to: one
// whose code can switch branches from a signed-in device, as main's can, and
// an older one whose code cannot. No
// test ever updates the code it is itself run from.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Answers the folder that stands in for the copy on the PC, or "" when this machine has no git. */
export function makeUpdateRepos() {
  try {
    const dir = mkdtempSync(join(tmpdir(), "cerberus-update-"));
    const origin = join(dir, "origin");
    const pc = join(dir, "pc");
    const git = (cwd, ...args) =>
      execFileSync("git", ["-C", cwd, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { stdio: "ignore", windowsHide: true });
    const commit = (file, text, message) => {
      writeFileSync(join(origin, file), text);
      git(origin, "add", "-A");
      git(origin, "commit", "-q", "-m", message);
    };
    mkdirSync(origin);
    git(origin, "init", "-q", "-b", "main");
    commit("story.txt", "zero\n", "Before there was a way back");
    git(origin, "branch", "another-branch");
    mkdirSync(join(origin, "src", "shared"), { recursive: true });
    writeFileSync(join(origin, "src", "shared", "update.ts"), "export const SWITCH_FROM_AWAY = 1;\n");
    commit("story.txt", "one\n", "The first version");
    git(origin, "branch", "phone-branch");
    execFileSync("git", ["clone", "-q", origin, pc], { stdio: "ignore", windowsHide: true });
    commit("story.txt", "two\n", "A door that creaks");
    return pc;
  } catch {
    return "";
  }
}
