// The tunnel: a small program from Cloudflare, called cloudflared, that gives
// the outside door an address on the internet without opening anything on
// the router. Cerberus only starts it, reads the address it prints, and
// stops it again.
//
// This is Cloudflare's free "quick tunnel". It needs no account, and its
// address is a new random one every time it starts.

import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { TunnelStatus } from "../../shared/remote.ts";
import type { TunnelControl } from "./remote.ts";

const ADDRESS = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
/** How long to wait for an address before calling it a failure. */
const GIVE_UP_MS = 45_000;

/** Said when the program is nowhere to be found. The screen offers the ways to get it. */
export const HOW_TO_GET_IT = "Cloudflare's tunnel program (cloudflared) is not on this PC yet.";

/**
 * Keeping the tunnel through a new start of Cerberus.
 *
 * A quick tunnel's address is a new one every time the program starts, and a
 * phone that is playing has no way to learn the new one. So when Cerberus
 * starts over after an update, the tunnel's program is left running: it keeps
 * its address and simply finds nobody home for a moment. The Cerberus that
 * comes up reads a note the old one left, makes sure the program is still
 * there and still leads to this door, and takes it over.
 *
 * For that the program must not hang on Cerberus: it is started on its own,
 * and it writes to a file instead of to Cerberus, since a program whose
 * listener has gone is ended by the first line it tries to say.
 */
export interface KeepTunnel {
  /** The note one Cerberus leaves the next: which program, and its address. */
  note: string;
  /** The file the program writes what it says to. */
  log: string;
  /** Whether the address still leads to this Cerberus's door. Left out: the door is asked through the address. */
  verify?: (address: string) => Promise<boolean>;
  /** How old a note may be. Left out: half an hour, which covers a new start that has to fetch packages. */
  maxAgeMs?: number;
}

interface KeptNote {
  pid: number;
  address: string;
  port: number;
  at: number;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // "Not allowed" still means there is such a program.
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

function end(pid: number): void {
  try {
    process.kill(pid);
  } catch {
    // Already gone.
  }
}

/** Asks the door, through the tunnel's address, whether it is this kind of door. */
async function leadsToTheDoor(address: string): Promise<boolean> {
  for (let tries = 0; tries < 6; tries++) {
    try {
      const reply = await fetch(`${address}/api/door`, { signal: AbortSignal.timeout(5000) });
      if (reply.ok && ((await reply.json()) as { door?: string }).door === "outside") return true;
    } catch {
      // Not yet, or not at all.
    }
    await new Promise((done) => setTimeout(done, 2000));
  }
  return false;
}

export class Tunnel implements TunnelControl {
  private readonly port: number;
  private readonly candidates: string[];
  private readonly fallback: string;
  private readonly giveUpMs: number;
  private child: ChildProcess | null = null;
  private state: TunnelStatus = { state: "off", address: "", problem: "" };
  private lastLine = "";
  private sawConfig = false;
  private timer: NodeJS.Timeout | undefined;
  private readonly keep: KeepTunnel | null;
  /** While the program writes to a file: how far the file has been read, and what reads on. */
  private readAt = 0;
  private tail: NodeJS.Timeout | undefined;
  /** A program taken over from the Cerberus before this one. It is not this one's child. */
  private adopted = 0;
  private watch: NodeJS.Timeout | undefined;

  /**
   * `candidates` are files to look for, best first. If none of them exists,
   * the PC is asked to find a program called `fallback` wherever it keeps its
   * programs. An empty `fallback` means the PC is not asked: the program is
   * one of the candidates or it is missing.
   */
  constructor(opts: { port: number; candidates?: string[]; fallback?: string; giveUpMs?: number; keep?: KeepTunnel }) {
    this.keep = opts.keep ?? null;
    this.port = opts.port;
    this.candidates = opts.candidates?.filter(Boolean) ?? [];
    this.fallback = opts.fallback ?? "cloudflared";
    this.giveUpMs = opts.giveUpMs ?? GIVE_UP_MS;
  }

  status(): TunnelStatus {
    return { ...this.state };
  }

  private program(): { command: string; args: string[]; env?: NodeJS.ProcessEnv } | null {
    // The program is told not to replace itself with a newer one while it
    // runs. Cloudflare's own program can do that where it runs by itself in
    // the background, and restarts when it has: a quick tunnel would come back
    // with a new address nobody at the phone could see, and the file on the PC
    // would no longer be the one that was checked. A newer one is fetched on a
    // press instead. (On Windows the program never replaces itself, and the
    // word changes nothing there.)
    const args = ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${this.port}`];
    const found = this.candidates.find((c) => existsSync(c));
    if (!found) return this.fallback ? { command: this.fallback, args } : null;
    // A script stands in for the real program in tests. Inside the app window
    // "the program running this" is the app itself, which only runs a script
    // when it is told to behave as plain Node.
    if (/\.m?js$/.test(found)) {
      return { command: process.execPath, args: [found, ...args], env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } };
    }
    return { command: found, args };
  }

  /** Takes the note the Cerberus before this one left, if there is one. It is read once and never twice. */
  private takeNote(): KeptNote | null {
    if (!this.keep) return null;
    try {
      const note = JSON.parse(readFileSync(this.keep.note, "utf8")) as Partial<KeptNote>;
      rmSync(this.keep.note, { force: true });
      if (typeof note.pid !== "number" || !Number.isInteger(note.pid) || note.pid <= 0) return null;
      if (typeof note.address !== "string" || !ADDRESS.test(note.address)) return null;
      return { pid: note.pid, address: note.address, port: Number(note.port), at: Number(note.at) };
    } catch {
      return null;
    }
  }

  /** Takes over the program the Cerberus before this one left running. False when there is none to take. */
  private adopt(): boolean {
    const note = this.takeNote();
    if (!note || !this.keep) return false;
    const fresh = Date.now() - note.at < (this.keep.maxAgeMs ?? 30 * 60_000);
    if (!fresh || note.port !== this.port || !alive(note.pid)) {
      // A program that leads to another port, or was left too long ago to be sure of, is not kept.
      if (fresh && alive(note.pid)) end(note.pid);
      return false;
    }
    const pid = note.pid;
    this.adopted = pid;
    this.state = { state: "starting", address: "", problem: "" };
    void (this.keep.verify ?? leadsToTheDoor)(note.address)
      .catch(() => false)
      .then((leads) => {
        if (this.adopted !== pid) return;
        if (leads && alive(pid)) {
          this.state = { state: "on", address: note.address.toLowerCase(), problem: "" };
          this.watch = setInterval(() => {
            if (this.adopted !== pid || alive(pid)) return;
            clearInterval(this.watch);
            this.adopted = 0;
            this.state = { state: "failed", address: "", problem: "The tunnel stopped by itself. Check that this PC is online, then try again." };
          }, 5000);
          this.watch.unref();
          return;
        }
        // It no longer leads here: end it and ask Cloudflare for a new address.
        this.adopted = 0;
        end(pid);
        this.state = { state: "off", address: "", problem: "" };
        this.start();
      });
    return true;
  }

  /**
   * Lets go of the tunnel without stopping it, and leaves a note for the
   * Cerberus that starts next. Only a tunnel that has its address is kept.
   * Answers whether it was.
   */
  leave(): boolean {
    const pid = this.child?.pid ?? this.adopted;
    if (!this.keep || !pid || this.state.state !== "on") {
      this.stop();
      return false;
    }
    try {
      mkdirSync(dirname(this.keep.note), { recursive: true });
      writeFileSync(this.keep.note, JSON.stringify({ pid, address: this.state.address, port: this.port, at: Date.now() } satisfies KeptNote));
    } catch {
      this.stop();
      return false;
    }
    clearTimeout(this.timer);
    clearInterval(this.tail);
    clearInterval(this.watch);
    this.child?.unref();
    this.child = null;
    this.adopted = 0;
    this.state = { state: "off", address: "", problem: "" };
    return true;
  }

  start(): void {
    if (this.child || this.adopted) return;
    if (this.adopt()) return;
    const program = this.program();
    if (!program) {
      this.state = { state: "missing", address: "", problem: HOW_TO_GET_IT };
      return;
    }
    const { command, args, env } = program;
    this.state = { state: "starting", address: "", problem: "" };
    this.lastLine = "";
    this.sawConfig = false;

    let child: ChildProcess;
    let log = -1;
    try {
      if (this.keep) {
        // On its own and writing to a file, so it can outlive this Cerberus. See KeepTunnel.
        mkdirSync(dirname(this.keep.log), { recursive: true });
        log = openSync(this.keep.log, "w");
        child = spawn(command, args, { stdio: ["ignore", log, log], windowsHide: true, env, detached: true });
      } else {
        child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env });
      }
    } catch {
      this.state = { state: "missing", address: "", problem: HOW_TO_GET_IT };
      return;
    } finally {
      // The program has its own hold on the file now.
      if (log >= 0) closeSync(log);
    }
    this.child = child;

    const read = (chunk: Buffer): void => {
      if (this.child !== child) return;
      for (const line of chunk.toString("utf8").split(/\r?\n/)) {
        const text = line.trim();
        if (!text) continue;
        this.lastLine = text;
        if (/config\.ya?ml/i.test(text)) this.sawConfig = true;
        const address = ADDRESS.exec(text)?.[0];
        // "api.trycloudflare.com" is where the program asks for an address, not the address.
        if (address && !/\/\/api\./i.test(address) && this.state.state === "starting") {
          clearTimeout(this.timer);
          this.state = { state: "on", address: address.toLowerCase(), problem: "" };
        }
      }
    };
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    if (this.keep) {
      const file = this.keep.log;
      this.readAt = 0;
      const more = (): void => {
        try {
          const from = openSync(file, "r");
          try {
            const chunk = Buffer.alloc(64 * 1024);
            for (let got = readSync(from, chunk, 0, chunk.length, this.readAt); got > 0; got = readSync(from, chunk, 0, chunk.length, this.readAt)) {
              this.readAt += got;
              read(chunk.subarray(0, got));
            }
          } finally {
            closeSync(from);
          }
        } catch {
          // Read again at the next look.
        }
      };
      clearInterval(this.tail);
      this.tail = setInterval(() => {
        if (this.child !== child) return clearInterval(this.tail);
        more();
      }, 200);
      this.tail.unref();
      // What it said last, just before it went, says why it went.
      child.once("exit", more);
    }

    child.on("error", (err: NodeJS.ErrnoException) => {
      if (this.child !== child) return;
      this.child = null;
      clearTimeout(this.timer);
      this.state =
        err.code === "ENOENT"
          ? { state: "missing", address: "", problem: HOW_TO_GET_IT }
          : { state: "failed", address: "", problem: `The tunnel could not be started: ${err.message}` };
    });

    child.on("exit", () => {
      if (this.child !== child) return;
      this.child = null;
      clearTimeout(this.timer);
      this.state = { state: "failed", address: "", problem: this.why("The tunnel stopped by itself.") };
    });

    this.timer = setTimeout(() => {
      if (this.child !== child || this.state.state !== "starting") return;
      this.child = null;
      child.kill();
      this.state = { state: "failed", address: "", problem: this.why("Cloudflare did not give an address in time.") };
    }, this.giveUpMs);
    this.timer.unref();
  }

  private why(what: string): string {
    if (this.sawConfig) {
      return `${what} Cloudflare's quick tunnels do not work while a config.yml file sits in the .cloudflared folder of your user folder. Rename that file, then try again.`;
    }
    const last = this.lastLine.replace(/\s+/g, " ").slice(0, 200);
    return last ? `${what} The last thing it said: ${last}` : `${what} Check that this PC is online, then try again.`;
  }

  stop(): void {
    clearTimeout(this.timer);
    clearInterval(this.tail);
    clearInterval(this.watch);
    const child = this.child;
    const adopted = this.adopted;
    this.child = null;
    this.adopted = 0;
    this.state = { state: "off", address: "", problem: "" };
    child?.kill();
    if (adopted) end(adopted);
  }
}
