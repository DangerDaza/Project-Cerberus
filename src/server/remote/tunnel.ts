// The tunnel: a small program from Cloudflare, called cloudflared, that gives
// the outside door an address on the internet without opening anything on
// the router. Cerberus only starts it, reads the address it prints, and
// stops it again.
//
// This is Cloudflare's free "quick tunnel". It needs no account, and its
// address is a new random one every time it starts.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import type { TunnelStatus } from "../../shared/remote.ts";
import type { TunnelControl } from "./remote.ts";

const ADDRESS = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
/** How long to wait for an address before calling it a failure. */
const GIVE_UP_MS = 45_000;

/** Said when the program is nowhere to be found. The screen offers the ways to get it. */
export const HOW_TO_GET_IT = "Cloudflare's tunnel program (cloudflared) is not on this PC yet.";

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

  /**
   * `candidates` are files to look for, best first. If none of them exists,
   * the PC is asked to find a program called `fallback` wherever it keeps its
   * programs. An empty `fallback` means the PC is not asked: the program is
   * one of the candidates or it is missing.
   */
  constructor(opts: { port: number; candidates?: string[]; fallback?: string; giveUpMs?: number }) {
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

  start(): void {
    if (this.child) return;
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
    try {
      child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env });
    } catch {
      this.state = { state: "missing", address: "", problem: HOW_TO_GET_IT };
      return;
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
    const child = this.child;
    this.child = null;
    this.state = { state: "off", address: "", problem: "" };
    child?.kill();
  }
}
