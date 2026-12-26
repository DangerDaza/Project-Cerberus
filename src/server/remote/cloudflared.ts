// Getting Cloudflare's tunnel program for a PC that does not have it.
//
// The tunnel is a program from Cloudflare called cloudflared (tunnel.ts). A
// PC that has never had it could only be told where to find it. This file
// fetches it instead, when the player presses for it at the PC, and never
// otherwise.
//
// Where from: Cloudflare publishes the program on its own releases page on
// GitHub, and its downloads page links nowhere else. Cerberus asks GitHub
// which release is the newest, takes the one file that fits this PC, and
// compares what arrived with the SHA-256 that GitHub and Cloudflare publish
// for that file. A file that is not letter for letter the published one is
// not kept, and the tunnel is never started from it.

import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { dirname } from "node:path";
import type { TunnelProgram } from "../../shared/remote.ts";
import { UserError } from "../errors.ts";

/** Where Cloudflare's newest release is asked for, and where its files may come from. */
export interface ProgramSource {
  /** Answers the newest release as GitHub's API does: its name, its notes and its files. */
  latest: string;
  /** A file is only fetched from an address that begins with this. */
  files: string;
}

export const CLOUDFLARE_RELEASES: ProgramSource = {
  latest: "https://api.github.com/repos/cloudflare/cloudflared/releases/latest",
  files: "https://github.com/cloudflare/cloudflared/releases/download/",
};

/** The releases page a player can open, to get the program by hand or to see where it comes from. */
export const RELEASES_PAGE = "https://github.com/cloudflare/cloudflared/releases/latest";

/** The program is some 60 MB. Anything far beyond that is not it. */
const LARGEST = 400 * 1024 * 1024;
/** How long the question "which release is the newest" may take. */
const ASK_MS = 20_000;
/** How long nothing at all may arrive before the fetching is given up. */
const SILENT_MS = 60_000;

/**
 * The file on Cloudflare's releases page that is the program itself, ready to
 * run, for this kind of computer. Empty where there is none: a Mac's comes
 * packed, and is better got with Homebrew.
 */
export function programFile(platform: string, arch: string): string {
  if (platform === "win32") {
    // Cloudflare publishes no program for Windows on ARM; the 64-bit one runs there.
    if (arch === "x64" || arch === "arm64") return "cloudflared-windows-amd64.exe";
    if (arch === "ia32") return "cloudflared-windows-386.exe";
    return "";
  }
  if (platform === "linux") {
    if (arch === "x64") return "cloudflared-linux-amd64";
    if (arch === "arm64") return "cloudflared-linux-arm64";
    if (arch === "arm") return "cloudflared-linux-arm";
    if (arch === "ia32") return "cloudflared-linux-386";
  }
  return "";
}

interface Asset {
  name: string;
  size: number;
  url: string;
  sha256: string;
}

const HEX = /^[0-9a-f]{64}$/;

/**
 * Reads GitHub's answer about a release: its name, and for one file its size,
 * its address and its SHA-256. The SHA-256 is published twice, by GitHub
 * beside the file and by Cloudflare in the release's notes. Whichever is
 * there is used, and where both are there they have to agree.
 */
export function readRelease(answer: unknown, file: string, source: ProgramSource): { version: string; asset: Asset } {
  const release = (typeof answer === "object" && answer !== null ? answer : {}) as Record<string, unknown>;
  const version = typeof release.tag_name === "string" ? release.tag_name.replace(/[^0-9A-Za-z.+-]/g, "").slice(0, 40) : "";
  if (!version) throw new UserError("GitHub's answer about Cloudflare's newest release could not be read. Try again in a while, or get the program by hand.");

  const assets = Array.isArray(release.assets) ? (release.assets as Record<string, unknown>[]) : [];
  const found = assets.find((a) => typeof a === "object" && a !== null && a.name === file);
  if (!found) throw new UserError(`Cloudflare's newest release (${version}) has no file called ${file}. Get the program by hand.`);

  const url = typeof found.browser_download_url === "string" ? found.browser_download_url : "";
  if (!url.startsWith(source.files)) {
    throw new UserError(`Cloudflare's newest release (${version}) points somewhere unexpected for ${file}, so nothing was fetched. Get the program by hand.`);
  }

  const beside = typeof found.digest === "string" && found.digest.startsWith("sha256:") ? found.digest.slice(7).toLowerCase() : "";
  const notes = typeof release.body === "string" ? release.body : "";
  const line = notes.split(/\r?\n/).find((l) => l.trim().startsWith(`${file}:`));
  const inNotes = line ? line.trim().slice(file.length + 1).trim().toLowerCase() : "";
  const published = [beside, inNotes].filter((sum) => HEX.test(sum));
  if (published.length === 0) {
    throw new UserError(`Cloudflare's newest release (${version}) publishes no checksum for ${file}, so the file could not be checked. Nothing was fetched. Get the program by hand.`);
  }
  if (published.some((sum) => sum !== published[0])) {
    throw new UserError(`Cloudflare's newest release (${version}) publishes two different checksums for ${file}. Nothing was fetched. Get the program by hand.`);
  }

  const size = typeof found.size === "number" && Number.isInteger(found.size) && found.size > 0 ? found.size : 0;
  if (size > LARGEST) throw new UserError(`Cloudflare's newest release (${version}) says ${file} is far larger than the program ever is. Nothing was fetched.`);
  return { version, asset: { name: file, size, url, sha256: published[0]! } };
}

interface Kept {
  version: string;
  file: string;
  sha256: string;
  fetched: string;
}

export interface CloudflaredOptions {
  /** Where the fetched program is kept, as a whole path with the file's name. */
  path: string;
  platform?: string;
  arch?: string;
  source?: ProgramSource;
  fetch?: typeof fetch;
  now?: () => number;
  /** How long nothing may arrive before giving up. For tests. */
  silentMs?: number;
}

export class Cloudflared {
  /** Where the fetched program is, or will be. */
  readonly path: string;
  private readonly file: string;
  private readonly source: ProgramSource;
  private readonly ask: typeof fetch;
  private readonly now: () => number;
  private readonly silentMs: number;
  private running: Promise<void> | null = null;
  private received = 0;
  private total = 0;
  private problem = "";

  constructor(opts: CloudflaredOptions) {
    this.path = opts.path;
    this.file = programFile(opts.platform ?? process.platform, opts.arch ?? process.arch);
    this.source = opts.source ?? CLOUDFLARE_RELEASES;
    this.ask = opts.fetch ?? fetch;
    this.now = opts.now ?? Date.now;
    this.silentMs = opts.silentMs ?? SILENT_MS;
  }

  /** The note kept beside the program: which version it is and when it came. */
  private get notePath(): string {
    return `${this.path}.json`;
  }

  private kept(): Kept | null {
    if (!existsSync(this.path)) return null;
    try {
      const note = JSON.parse(readFileSync(this.notePath, "utf8")) as Partial<Kept>;
      if (typeof note.version !== "string" || typeof note.fetched !== "string") return null;
      return { version: note.version, file: String(note.file ?? ""), sha256: String(note.sha256 ?? ""), fetched: note.fetched };
    } catch {
      return null;
    }
  }

  status(): TunnelProgram {
    const kept = this.kept();
    return {
      canFetch: this.file !== "",
      file: this.file,
      state: this.running ? "fetching" : this.problem ? "failed" : "idle",
      received: this.running ? this.received : 0,
      total: this.running ? this.total : 0,
      problem: this.running ? "" : this.problem,
      have: kept ? { version: kept.version, fetched: kept.fetched } : null,
    };
  }

  /**
   * Fetch the newest program and put it in place. Pressed twice, the second
   * press joins the first. `beforeSwap` runs once the new file has been
   * checked and just before it takes the old one's place, which is the moment
   * a running tunnel has to let go of the old one.
   *
   * It never throws for something that went wrong on the way: `status()`
   * says so in words. It throws only when it cannot even begin.
   */
  get(beforeSwap?: () => void): Promise<void> {
    if (!this.file) {
      throw new UserError("Cerberus cannot fetch Cloudflare's tunnel program for this kind of computer. Get it by hand from Cloudflare's downloads page.");
    }
    this.running ??= this.fetchIt(beforeSwap)
      .then(() => {
        this.problem = "";
      })
      .catch((err: unknown) => {
        this.problem =
          err instanceof UserError ? err.message : `Cloudflare's tunnel program could not be fetched: ${err instanceof Error ? err.message : String(err)}`;
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  private async fetchIt(beforeSwap?: () => void): Promise<void> {
    this.received = 0;
    this.total = 0;

    // Which release is the newest, and what is its file for this PC?
    let answer: unknown;
    try {
      const reply = await this.ask(this.source.latest, {
        // GitHub wants every asker to say what it is. No word about the player or the PC goes along.
        headers: { accept: "application/vnd.github+json", "user-agent": "cerberus-app", "x-github-api-version": "2022-11-28" },
        signal: AbortSignal.timeout(ASK_MS),
      });
      if (!reply.ok) {
        throw new UserError(
          reply.status === 403 || reply.status === 429
            ? "GitHub is not answering questions from this PC's address for now (too many were asked in the last hour). Try again later, or get the program by hand."
            : `GitHub answered with ${reply.status} when asked for Cloudflare's newest release. Try again in a while, or get the program by hand.`,
        );
      }
      answer = await reply.json();
    } catch (err) {
      if (err instanceof UserError) throw err;
      throw new UserError("Cloudflare's releases page on GitHub could not be reached. Check that this PC is online, then try again.");
    }
    const { version, asset } = readRelease(answer, this.file, this.source);
    this.total = asset.size;

    // Fetch it into a file of its own beside where it will live, checking as it comes.
    mkdirSync(dirname(this.path), { recursive: true });
    const part = `${this.path}.part`;
    rmSync(part, { force: true });
    const sum = createHash("sha256");
    const giveUp = new AbortController();
    let silent: NodeJS.Timeout | undefined;
    const heard = (): void => {
      clearTimeout(silent);
      silent = setTimeout(() => giveUp.abort(), this.silentMs);
      silent.unref();
    };
    try {
      heard();
      const reply = await this.ask(asset.url, { headers: { "user-agent": "cerberus-app" }, signal: giveUp.signal });
      if (!reply.ok || !reply.body) throw new UserError(`GitHub answered with ${reply.status} when asked for ${asset.name}. Try again in a while, or get the program by hand.`);
      const into = await open(part, "w");
      try {
        const reader = reply.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          heard();
          this.received += value.byteLength;
          if (this.received > (asset.size || LARGEST)) {
            giveUp.abort();
            throw new UserError(`More arrived than ${asset.name} is long, so it is not the file Cloudflare published. It was not kept.`);
          }
          sum.update(value);
          await into.write(value);
        }
      } finally {
        await into.close();
      }
    } catch (err) {
      rmSync(part, { force: true });
      if (err instanceof UserError) throw err;
      throw new UserError(
        giveUp.signal.aborted
          ? "The download stopped half way: nothing arrived for a long while. Check that this PC is online, then try again."
          : "The download stopped half way. Check that this PC is online, then try again.",
      );
    } finally {
      clearTimeout(silent);
    }

    if ((asset.size && this.received !== asset.size) || sum.digest("hex") !== asset.sha256) {
      rmSync(part, { force: true });
      throw new UserError(
        `What arrived is not the ${asset.name} that Cloudflare published: its checksum is different. It was not kept. Try again; if it happens a second time, get the program by hand.`,
      );
    }

    try {
      if (process.platform !== "win32") chmodSync(part, 0o755);
      beforeSwap?.();
      await this.swap(part);
      const note: Kept = { version, file: asset.name, sha256: asset.sha256, fetched: new Date(this.now()).toISOString() };
      writeFileSync(this.notePath, JSON.stringify(note, null, 2));
    } catch (err) {
      rmSync(part, { force: true });
      throw new UserError(`The program arrived whole, but could not be put in ${dirname(this.path)}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Put the new file where the program lives. Windows will not let go of a
   * program for a moment after it stops, or while a virus checker reads a
   * file that has just been written, so this is tried a few times.
   */
  private async swap(part: string): Promise<void> {
    for (let tries = 0; ; tries++) {
      try {
        renameSync(part, this.path);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code ?? "";
        if (tries >= 14 || !["EPERM", "EBUSY", "EACCES"].includes(code)) throw err;
        await new Promise((done) => setTimeout(done, 200));
      }
    }
  }
}
