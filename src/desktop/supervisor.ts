// Keeps the hidden story server running for the window.
//
// It starts the server, waits for it to say it is ready, starts it again if
// it dies by itself, and stops it when the window says so. It knows nothing
// about how a hidden process is made: it is handed a `fork` that makes one,
// so the same code runs under the app window and in the tests.

import type { FromService, ToService } from "../shared/shell.ts";

/** A hidden process, reduced to the four things done with it. */
export interface ServiceChild {
  send(message: ToService): void;
  kill(): void;
  onMessage(listener: (message: FromService) => void): void;
  onExit(listener: (code: number | null) => void): void;
}

export interface Ready {
  port: number;
  instance: string;
  dataDir: string;
}

/** Why the story server is not running. `message` is a sentence for the player. */
export class ServiceFailure extends Error {
  /** "port", "running", "engine" and "other" come from the server itself. "timeout" and "exit" are seen from outside. */
  readonly code: "port" | "running" | "engine" | "other" | "timeout" | "exit";
  /** With "running": the port the other Cerberus answers on. */
  readonly port: number;

  constructor(code: ServiceFailure["code"], port: number, message: string) {
    super(message);
    this.name = "ServiceFailure";
    this.code = code;
    this.port = port;
  }
}

export interface SupervisorOptions {
  fork: () => ServiceChild;
  /** How long it may take to say it is ready. */
  readyMs?: number;
  /** How long it gets to save and stop before it is ended. */
  stopMs?: number;
  /** How many times it is started again by itself, within `withinMs`, before giving up. */
  restarts?: number;
  withinMs?: number;
  /** It died by itself and is being started again. */
  onDown?: () => void;
  /** It is running again after dying, perhaps on another port. */
  onBack?: (ready: Ready) => void;
  /** It asks for the whole app to be started over, after an update. */
  onRestart?: (unattended: boolean) => void;
  /** It died and was not brought back. */
  onGone?: (failure: ServiceFailure) => void;
}

export class Supervisor {
  private readonly opts: Required<Pick<SupervisorOptions, "readyMs" | "stopMs" | "restarts" | "withinMs">> & SupervisorOptions;
  private child: ServiceChild | null = null;
  private stopping = false;
  private deaths: number[] = [];
  private exited: (() => void) | null = null;

  constructor(opts: SupervisorOptions) {
    this.opts = { readyMs: 30_000, stopMs: 6_000, restarts: 2, withinMs: 60_000, ...opts };
  }

  /** Starts the server. Settles when it says it is ready, or with a ServiceFailure when it cannot start. */
  start(): Promise<Ready> {
    this.stopping = false;
    this.deaths = [];
    return this.launch();
  }

  get running(): boolean {
    return this.child !== null;
  }

  private launch(): Promise<Ready> {
    return new Promise<Ready>((done, failed) => {
      let settled = false;
      let said: ServiceFailure | null = null;
      let child: ServiceChild;
      try {
        child = this.opts.fork();
      } catch (err) {
        failed(new ServiceFailure("other", 0, `The story server could not be started: ${(err as Error).message}`));
        return;
      }
      this.child = child;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill();
        failed(new ServiceFailure("timeout", 0, "The story server did not get ready in time."));
      }, this.opts.readyMs);

      child.onMessage((message) => {
        if (message.type === "failed") {
          said = new ServiceFailure(message.code, message.port, message.message);
        } else if (message.type === "restart") {
          if (settled && !this.stopping) this.opts.onRestart?.(message.unattended === true);
        } else if (message.type === "ready" && !settled) {
          settled = true;
          clearTimeout(timer);
          done({ port: message.port, instance: message.instance, dataDir: message.dataDir });
        }
      });

      child.onExit((code) => {
        clearTimeout(timer);
        if (this.child === child) this.child = null;
        const wasRunning = settled;
        if (!settled) {
          settled = true;
          failed(said ?? new ServiceFailure("exit", 0, `The story server stopped while it was starting (code ${code ?? "none"}).`));
        }
        this.exited?.();
        this.exited = null;
        if (wasRunning && !this.stopping) void this.died(code);
      });
    });
  }

  private async died(code: number | null): Promise<void> {
    const now = Date.now();
    this.deaths = this.deaths.filter((at) => now - at < this.opts.withinMs);
    if (this.deaths.length >= this.opts.restarts) {
      this.opts.onGone?.(
        new ServiceFailure("exit", 0, `The story server keeps stopping by itself (code ${code ?? "none"}), so it was not started again.`),
      );
      return;
    }
    this.deaths.push(now);
    this.opts.onDown?.();
    try {
      const ready = await this.launch();
      if (!this.stopping) this.opts.onBack?.(ready);
    } catch (err) {
      if (!this.stopping) this.opts.onGone?.(err as ServiceFailure);
    }
  }

  /**
   * Asks the server to stop and waits until it has: a reply that was being
   * written gets to save what it has. If it does not stop in time it is ended.
   */
  stop(): Promise<void> {
    this.stopping = true;
    const child = this.child;
    if (!child) return Promise.resolve();
    return new Promise<void>((done) => {
      const timer = setTimeout(() => {
        this.exited = null;
        child.kill();
        done();
      }, this.opts.stopMs);
      this.exited = () => {
        clearTimeout(timer);
        done();
      };
      try {
        child.send({ type: "stop" });
      } catch {
        child.kill();
      }
    });
  }
}
