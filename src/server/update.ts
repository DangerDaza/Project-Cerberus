// The Update button.
//
// A copy of Cerberus run from its code is a git folder, and updating it is
// what a person would type there: fetch, and move the branch in use forward.
// This file does that from the Settings page, lists the branches there are,
// and switches to another one. It asks git and nothing else: no package is
// fetched and nothing is built here. The start that follows sees that the
// code is newer and does both, as it does after an update made by hand.
//
// Three things it never does. It never writes over a file that was changed
// on this PC: it refuses and names the file. It never moves anywhere but
// forward: a copy with changes of its own is left as it is. And it never
// touches the worlds, which are not git's.

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { BRANCHES_IN_USE, type UpdateView } from "../shared/update.ts";
import { UserError } from "./errors.ts";

export interface GitAnswer {
  code: number;
  out: string;
  err: string;
  /** True when there is no git program on this PC to ask. */
  missing: boolean;
}

/** Asks git one thing in Cerberus's folder. Never throws. */
export type Git = (args: string[], timeoutMs?: number) => Promise<GitAnswer>;

export function gitIn(root: string): Git {
  return (args, timeoutMs = 20_000) =>
    new Promise((done) => {
      execFile(
        "git",
        ["-C", root, "-c", "core.quotepath=off", ...args],
        {
          timeout: timeoutMs,
          windowsHide: true,
          maxBuffer: 4 * 1024 * 1024,
          // Git must never stop to ask for a password: nobody would see the question.
          env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", LC_ALL: "C" },
        },
        (error, stdout, stderr) => {
          const failure = error as (NodeJS.ErrnoException & { code?: number | string }) | null;
          done({
            code: failure ? (typeof failure.code === "number" ? failure.code : 1) : 0,
            out: String(stdout),
            err: String(stderr),
            missing: failure?.code === "ENOENT",
          });
        },
      );
    });
}

/** A branch's name as git may be handed it: nothing that could be read as an option or a path trick. */
export function isBranchName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/.test(name) && !name.includes("..") && !name.endsWith("/") && !name.endsWith(".lock");
}

/** The branch in use first, then main, then the rest by name. */
export function orderBranches(names: string[], current: string): string[] {
  const weight = (n: string): number => (n === current ? 0 : n === "main" ? 1 : n === "master" ? 2 : 3);
  return [...new Set(names)].sort((a, b) => weight(a) - weight(b) || a.localeCompare(b));
}

const NO_GIT = "Git was not found on this PC, so Cerberus cannot fetch a newer version by itself. Install Git for Windows, then start Cerberus again.";
const NOT_FETCHED =
  "This copy of Cerberus was not fetched with git, so it cannot update itself. An installed Cerberus is updated by running a newer installer.";
const BUSY = "Cerberus is already fetching a version. Wait until that is done.";

/** The last line git said that says something, for under our own sentence. */
function lastWord(answer: GitAnswer): string {
  const lines = `${answer.err}\n${answer.out}`
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const telling = lines.filter((l) => /^(fatal|error):/i.test(l));
  return (telling.at(-1) ?? lines.at(-1) ?? "").slice(0, 300);
}

export interface UpdaterOptions {
  /** The folder Cerberus's code is in. */
  root: string;
  git?: Git;
  /** True when this Cerberus can start itself over. */
  canRestart?: boolean;
  now?: () => Date;
}

export class Updater {
  private readonly root: string;
  private readonly git: Git;
  private readonly canRestart: boolean;
  private readonly now: () => Date;
  /** The version that was on this PC when this Cerberus started: the one that is running. */
  private readonly running: Promise<string>;
  private looked: string | null = null;
  private busy = false;

  constructor(options: UpdaterOptions) {
    this.root = options.root;
    this.git = options.git ?? gitIn(options.root);
    this.canRestart = options.canRestart ?? false;
    this.now = options.now ?? (() => new Date());
    this.running = this.isGitFolder() ? this.head() : Promise.resolve("");
  }

  private isGitFolder(): boolean {
    return existsSync(join(this.root, ".git"));
  }

  private async head(): Promise<string> {
    const answer = await this.git(["rev-parse", "HEAD"]);
    return answer.code === 0 ? answer.out.trim() : "";
  }

  private cannot(why: string): UpdateView {
    return { can: false, why, branch: "", commit: "", when: "", subject: "", branches: [], behind: null, news: [], looked: this.looked, changed: [], waiting: false, canRestart: this.canRestart };
  }

  private async branchNow(): Promise<string> {
    const answer = await this.git(["symbolic-ref", "--short", "-q", "HEAD"]);
    return answer.code === 0 ? answer.out.trim() : "";
  }

  /** Every branch, as [name, here on this PC, at the place it was fetched from]. */
  private async branchList(): Promise<Map<string, { local: boolean; remote: boolean }>> {
    const found = new Map<string, { local: boolean; remote: boolean }>();
    const answer = await this.git(["for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes/origin"]);
    for (const line of answer.out.split("\n")) {
      const ref = line.trim();
      const local = ref.startsWith("refs/heads/");
      const name = local ? ref.slice("refs/heads/".length) : ref.startsWith("refs/remotes/origin/") ? ref.slice("refs/remotes/origin/".length) : "";
      if (!name || name === "HEAD" || !isBranchName(name)) continue;
      const was = found.get(name) ?? { local: false, remote: false };
      if (local) was.local = true;
      else was.remote = true;
      found.set(name, was);
    }
    return found;
  }

  private async changedFiles(): Promise<string[]> {
    const answer = await this.git(["status", "--porcelain", "--untracked-files=no"]);
    return answer.out
      .split("\n")
      .filter((l) => l.length > 3)
      .map((l) => l.slice(3).trim());
  }

  /** Where this copy stands, without asking the internet anything. */
  async view(): Promise<UpdateView> {
    if (!this.isGitFolder()) return this.cannot(NOT_FETCHED);
    const last = await this.git(["log", "-1", "--format=%H%x00%h%x00%cI%x00%s"]);
    if (last.missing) return this.cannot(NO_GIT);
    if (last.code !== 0) return this.cannot(`${NOT_FETCHED} (${lastWord(last)})`);
    const [full = "", commit = "", when = "", subject = ""] = last.out.trim().split("\0");
    const branch = await this.branchNow();
    const list = await this.branchList();
    let behind: number | null = null;
    let news: string[] = [];
    if (branch && list.get(branch)?.remote && this.looked) {
      const count = await this.git(["rev-list", "--count", `HEAD..refs/remotes/origin/${branch}`]);
      if (count.code === 0) behind = Number(count.out.trim()) || 0;
      if (behind) {
        const lines = await this.git(["log", "--format=%s", "-n", "8", `HEAD..refs/remotes/origin/${branch}`]);
        news = lines.out
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
      }
    }
    const running = await this.running;
    return {
      can: true,
      why: "",
      branch,
      commit,
      when,
      subject,
      branches: orderBranches([...list.keys()], branch),
      behind,
      news,
      looked: this.looked,
      changed: await this.changedFiles(),
      waiting: running !== "" && full !== "" && running !== full,
      canRestart: this.canRestart,
    };
  }

  private async alone<T>(work: () => Promise<T>): Promise<T> {
    if (this.busy) throw new UserError(BUSY, 409);
    this.busy = true;
    try {
      return await work();
    } finally {
      this.busy = false;
    }
  }

  private async ready(): Promise<void> {
    const first = await this.view();
    if (!first.can) throw new UserError(first.why, 409);
  }

  private async fetch(): Promise<void> {
    const answer = await this.git(["fetch", "--prune", "origin"], 120_000);
    if (answer.code !== 0) {
      throw new UserError(`Cerberus could not look for a newer version. Is this PC on the internet? Git said: ${lastWord(answer) || "nothing"}`, 502);
    }
    this.looked = this.now().toISOString();
  }

  /**
   * This copy beside the official one: which files differ from where the two
   * last agreed, whether changed by hand or by commits of this PC's own. Only
   * names, and it asks nobody outside this PC. Null when it can't be told.
   */
  async against(): Promise<{ branch: string; commit: string; when: string; files: string[] } | null> {
    if (!this.isGitFolder()) return null;
    const last = await this.git(["log", "-1", "--format=%h%x00%cI"]);
    if (last.code !== 0) return null;
    const [commit = "", when = ""] = last.out.trim().split("\0");
    const branch = await this.branchNow();
    const list = await this.branchList();
    // The main version is the official one. A copy fetched from somewhere that has no such branch is held against its own.
    const official = [BRANCHES_IN_USE[0]!.name, branch].find((name) => list.get(name)?.remote);
    if (!official) return null;
    const met = await this.git(["merge-base", "HEAD", `refs/remotes/origin/${official}`]);
    if (met.code !== 0) return null;
    const changed = await this.git(["diff", "--name-only", met.out.trim()]);
    if (changed.code !== 0) return null;
    return { branch, commit, when, files: changed.out.split("\n").map((l) => l.trim()).filter(Boolean) };
  }

  private async refuseIfChanged(doing: "update" | "switch"): Promise<void> {
    const changed = await this.changedFiles();
    if (changed.length === 0) return;
    const names = changed.slice(0, 5).join(", ") + (changed.length > 5 ? ` and ${changed.length - 5} more` : "");
    throw new UserError(
      `Cerberus's own files were changed on this PC (${names}), and the ${doing} would write over them. Nothing was changed. Put those files back as they were, or move them aside, then try again.`,
      409,
    );
  }

  /** Asks where the code comes from whether there is anything newer. Changes nothing on this PC but what git knows. */
  look(): Promise<UpdateView> {
    return this.alone(async () => {
      await this.ready();
      await this.fetch();
      return this.view();
    });
  }

  /** Moves the branch in use forward to its newest version. */
  update(): Promise<UpdateView> {
    return this.alone(async () => {
      await this.ready();
      const branch = await this.branchNow();
      if (!branch) throw new UserError("This copy stands on one fixed version and follows no branch, so there is nothing to update it to. Pick a branch below and switch to it.", 409);
      await this.fetch();
      if (!(await this.branchList()).get(branch)?.remote) {
        throw new UserError(`The branch "${branch}" is only on this PC, so there is nowhere a newer version of it could come from.`, 409);
      }
      await this.refuseIfChanged("update");
      await this.forward(branch);
      return this.view();
    });
  }

  private async forward(branch: string): Promise<void> {
    const answer = await this.git(["merge", "--ff-only", `refs/remotes/origin/${branch}`], 60_000);
    if (answer.code !== 0) {
      throw new UserError(
        `The update did not go in, and nothing was changed. This copy most likely has changes of its own that the newer version does not hold. Git said: ${lastWord(answer) || "nothing"}`,
        409,
      );
    }
  }

  /**
   * Whether a branch's Cerberus could itself be moved to another branch from a device that signed in.
   * Read from that branch's own code as git holds it here, without switching to it or fetching anything.
   */
  async wayBack(name: string): Promise<boolean> {
    if (!isBranchName(name)) return false;
    const found = (await this.branchList()).get(name);
    if (!found) return false;
    const ref = found.remote ? `refs/remotes/origin/${name}` : `refs/heads/${name}`;
    const answer = await this.git(["show", `${ref}:src/shared/update.ts`]);
    return answer.code === 0 && /\bSWITCH_FROM_AWAY\b/.test(answer.out);
  }

  /** Switches to another branch, at its newest version. */
  switchTo(name: string): Promise<UpdateView> {
    return this.alone(async () => {
      await this.ready();
      if (!isBranchName(name)) throw new UserError("That is not the name of a branch.");
      await this.fetch();
      const found = (await this.branchList()).get(name);
      if (!found) throw new UserError(`There is no branch called "${name}" any more. Look for updates to see the ones there are.`, 404);
      if (name === (await this.branchNow())) throw new UserError(`Cerberus is already on "${name}". Update fetches its newest version.`, 409);
      await this.refuseIfChanged("switch");
      const out = found.local
        ? await this.git(["checkout", name], 60_000)
        : await this.git(["checkout", "-b", name, "--track", `refs/remotes/origin/${name}`], 60_000);
      if (out.code !== 0) {
        throw new UserError(`Cerberus could not switch to "${name}", and stays where it was. Git said: ${lastWord(out) || "nothing"}`, 409);
      }
      // A branch that was here already may be behind: bring it to its newest version too.
      if (found.local && found.remote) await this.forward(name);
      return this.view();
    });
  }
}
