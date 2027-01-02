// Opens the saved worlds and starts answering.
//
// Nothing here runs by itself. `startCerberus` is called by whatever shows
// Cerberus to its player: the console (main.ts) or the app window, which runs
// it in a hidden process of its own (service.ts). It never ends the process;
// it hands back a `stop` instead, so the caller decides when.

import { keepRequests } from "./ai/connect.ts";
import { PromptLog } from "./promptlog.ts";
import { getLogging } from "./promptlogroutes.ts";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import type { ServiceState, ShellKind } from "../shared/services.ts";
import { createApp } from "./app.ts";
import { Backups } from "./backups.ts";
import { busyIn } from "./deleting.ts";
import { AppDb } from "./db/appdb.ts";
import { whyNoEngine } from "./db/graph.ts";
import { Worlds } from "./db/worlds.ts";
import { Welcome } from "./welcome.ts";
import { Extensions } from "./extensions/store.ts";
import { Play } from "./play.ts";
import { Cloudflared } from "./remote/cloudflared.ts";
import { OutsideDoor } from "./remote/door.ts";
import { Remote } from "./remote/remote.ts";
import { Tunnel } from "./remote/tunnel.ts";
import { alreadyRunning, clearRunning, writeRunning } from "./running.ts";
import { Services } from "./services.ts";
import { BuiltinVoice, engineFrom } from "./voice/builtin.ts";
import { codeVersion, keepBeforeNewVersion } from "./keptcopy.ts";
import { Updater } from "./update.ts";

const here = dirname(fileURLToPath(import.meta.url));
// From src/server (run directly) or dist/server (built), the project is two folders up.
const projectRoot = resolve(here, "..", "..");

export interface StartOptions {
  /** The port the PC's own screen uses. Left out: CERBERUS_PORT, else 42070. */
  port?: number;
  /** Left out: CERBERUS_HOST, else this PC only. */
  host?: string;
  /** The port of the door for other devices. Left out: CERBERUS_OUTSIDE_PORT, else 42071. */
  outsidePort?: number;
  /** Where worlds and settings are saved. Left out: CERBERUS_DATA, else `data` beside the code. */
  dataDir?: string;
  /** How Cerberus is shown to its player. Left out: CERBERUS_SHELL, else the console. */
  shell?: ShellKind;
  /**
   * When the port is taken by another program, take any free one instead of
   * giving up. For the app window, where nobody has to type the address.
   */
  anyPort?: boolean;
  /**
   * Whether a PC that has never had a world is met by the first launch.
   * Left out: on, unless CERBERUS_WELCOME is "off", which makes a fresh copy
   * open on an empty list of worlds.
   */
  welcome?: boolean;
  /**
   * Starts the whole app over, so a version that was just fetched runs. Only
   * the app window can; left out, the Update part of Settings says to close
   * Cerberus and start it again.
   */
  restart?: (unattended: boolean) => void;
}

/** Why Cerberus could not start. `message` is a sentence for the player. */
export class StartError extends Error {
  /** "port": the port is taken. "running": another Cerberus already works on these worlds. "engine": the database does not load on this PC. */
  readonly code: "port" | "running" | "engine" | "other";
  /** The port that was taken, or the port the other Cerberus answers on. */
  readonly port: number;

  constructor(code: StartError["code"], port: number, message: string) {
    super(message);
    this.name = "StartError";
    this.code = code;
    this.port = port;
  }
}

export interface Running {
  port: number;
  dataDir: string;
  /** Made up afresh at every start. Tells this Cerberus from any other. */
  instance: string;
  services: Services;
  /** True when playing from other devices was left on, so its door is open again. */
  outsideOn: boolean;
  /** Stops answering, lets a reply that is being written save what it has, and closes the worlds. */
  stop(): Promise<void>;
}

function version(root: string): string {
  try {
    return (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version?: string }).version ?? "0";
  } catch {
    return "0";
  }
}

type Fetch = (request: Request) => Response | Promise<Response>;

function listen(fetch: Fetch, port: number, hostname: string): Promise<Server> {
  return new Promise((done, failed) => {
    const server = serve({ fetch, port, hostname }) as Server;
    // Whoever asks again over a connection that was quiet for a while may do so just as it is shut for that, and is cut
    // off. Node shuts one after 5 seconds, which is about as long as somebody reads before they press something.
    server.keepAliveTimeout = 65_000;
    server.once("listening", () => done(server));
    server.once("error", failed);
  });
}

export async function startCerberus(options: StartOptions = {}): Promise<Running> {
  const env = process.env;
  const wanted = options.port ?? Number(env.CERBERUS_PORT ?? 42070);
  // This door asks for no password, so it answers only on this PC.
  const host = options.host ?? env.CERBERUS_HOST ?? "127.0.0.1";
  // Other devices come in by a second door, which asks for one.
  const outsidePort = options.outsidePort ?? Number(env.CERBERUS_OUTSIDE_PORT ?? 42071);
  const dataDir = resolve(options.dataDir ?? env.CERBERUS_DATA ?? join(projectRoot, "data"));
  const shell: ShellKind = options.shell ?? (env.CERBERUS_SHELL === "window" ? "window" : "console");
  const anyPort = options.anyPort ?? env.CERBERUS_ANY_PORT === "1";
  const webDir = join(projectRoot, "dist", "web");
  const instance = randomBytes(12).toString("hex");

  mkdirSync(dataDir, { recursive: true });

  // Two copies on the same worlds would write over each other.
  const other = await alreadyRunning(dataDir);
  if (other) {
    throw new StartError(
      "running",
      other,
      `Cerberus is already running with these worlds, at http://localhost:${other}. Use that one, or stop it first.`,
    );
  }

  // Asked before anything is read or written, so a PC that cannot load it is left as it was.
  const noEngine = whyNoEngine();
  if (noEngine) throw new StartError("engine", wanted, noEngine);

  // A newer version than the one that last had these worlds open: keep them as they were first.
  keepBeforeNewVersion(dataDir, codeVersion(projectRoot, version(projectRoot)));

  const app = new AppDb(dataDir);
  const worlds = new Worlds(join(dataDir, "graph"), join(dataDir, "worlds"));
  const play = new Play(app, { modelsDir: join(dataDir, "models") });
  // Cerberus's own voice keeps its files beside the model for search by meaning. Nothing is fetched until someone asks.
  const builtinVoice = new BuiltinVoice({ modelsDir: join(dataDir, "models"), ...(await engineFrom(env.CERBERUS_VOICE_ENGINE)) });

  // Every request to an AI, kept with its answer. See promptlog.ts.
  const extensions = new Extensions(join(dataDir, "extensions"));
  const promptLog = new PromptLog(join(dataDir, "prompt-log"), () => getLogging(app));
  keepRequests((log, req, connection, came) => promptLog.add(log, req, connection, came));

  // Someone new is met by the first launch, which makes their first world.
  // Someone who already has worlds never sees it. See welcome.ts.
  const welcome = new Welcome(app, worlds, options.welcome ?? env.CERBERUS_WELCOME !== "off");
  welcome.atStart();

  // Every world that changed is copied by itself once play goes quiet. See backups.ts.
  const made = new Backups({ app, worlds, dataDir, busy: (w) => busyIn(play, w) });
  const backups = { backups: made, dataDir };

  const remote = new Remote(app);
  const services = new Services();
  const closeFiles = (): void => {
    worlds.closeAll();
    app.db.close();
  };

  // CERBERUS_UPDATE_ROOT points the Update button at another folder. The tests use it, so none ever updates the code it runs from.
  const updater = new Updater({ root: resolve(env.CERBERUS_UPDATE_ROOT ?? projectRoot), canRestart: options.restart !== undefined });
  // Starting over after an update leaves the tunnel running, so a phone keeps its address. If the new start
  // never comes, the word is taken back, so that an ordinary close still stops the tunnel.
  let keepTunnel = false;
  const restart = options.restart
    ? (unattended: boolean): void => {
        keepTunnel = true;
        setTimeout(() => (keepTunnel = false), 60_000).unref();
        options.restart!(unattended);
      }
    : undefined;

  const hono = createApp({
    app,
    worlds,
    play,
    version: version(projectRoot),
    webDir,
    allowedHosts: (env.CERBERUS_ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean),
    remote,
    services,
    shell,
    instance,
    welcome,
    builtinVoice,
    promptLog,
    extensions,
    backups,
    update: updater,
    restart,
  });

  // The same app again, as other devices get it: nothing without signing in.
  const outside = createApp({ app, worlds, play, version: version(projectRoot), webDir, remote, services, shell, instance, door: "outside", welcome, builtinVoice, promptLog, extensions, backups, update: updater, restart });
  // Cloudflare's tunnel program. Said where it is (CERBERUS_CLOUDFLARED), it
  // is looked for there and nowhere else. Otherwise: beside Cerberus, then the
  // copy Cerberus fetched itself, then wherever the PC keeps its programs.
  const named = env.CERBERUS_CLOUDFLARED ?? "";
  // A fetched copy lives with the worlds, so an update of Cerberus never takes
  // it away. Named, it goes where it was said to be (unless that is a script,
  // which stands in for the program in tests and is never written over).
  const releases = env.CERBERUS_CLOUDFLARED_RELEASES ?? "";
  const program = new Cloudflared({
    path: named && !/\.m?js$/.test(named) ? named : join(dataDir, "programs", process.platform === "win32" ? "cloudflared.exe" : "cloudflared"),
    // Where the newest release is asked for. Only tests say; left alone it is Cloudflare's own page on GitHub.
    ...(releases ? { source: { latest: releases, files: new URL("/", releases).href } } : {}),
  });
  const tunnel = new Tunnel({
    port: outsidePort,
    candidates: named ? [named] : [join(projectRoot, "cloudflared.exe"), join(projectRoot, "cloudflared"), program.path],
    fallback: named ? "" : "cloudflared",
    keep: {
      note: join(dataDir, "tunnel.json"),
      log: join(dataDir, "logs", "tunnel.log"),
      // A script that stands in for the program in tests opens no tunnel, so there is no address to ask through.
      ...(/\.m?js$/.test(named) ? { verify: () => Promise.resolve(true) } : {}),
    },
  });
  remote.attach(new OutsideDoor({ fetch: outside.fetch, port: outsidePort }), tunnel, program);

  let server: Server;
  try {
    server = await listen(hono.fetch, wanted, host);
  } catch (first) {
    const taken = (first as NodeJS.ErrnoException).code === "EADDRINUSE";
    try {
      if (!taken || !anyPort) throw first;
      // Port 0 asks the PC for any port that is free.
      server = await listen(hono.fetch, 0, host);
    } catch (err) {
      closeFiles();
      if (taken) {
        throw new StartError(
          "port",
          wanted,
          `Port ${wanted} is already in use, so Cerberus can't start. ` +
            `If Cerberus is already running, open http://localhost:${wanted} in your browser. ` +
            "Otherwise close the program that uses the port, or pick another by setting CERBERUS_PORT.",
        );
      }
      throw new StartError("other", wanted, `Cerberus couldn't start: ${(err as Error).message}`);
    }
  }
  const port = (server.address() as AddressInfo).port;

  services.add({
    id: "server",
    name: "The story server",
    what: "Keeps your worlds, writes to the AI, and hands the screen its pages.",
    status: () => ({ state: "on", detail: `Answers this PC at http://localhost:${port}.` }),
  });
  services.add({
    id: "outside-door",
    name: "The door for other devices",
    what: "Lets a phone or another computer play, after it has signed in.",
    status: () => {
      const s = remote.status();
      if (!s.on) return { state: "off", detail: "Switched off." };
      if (s.doorProblem) return { state: "failed", detail: s.doorProblem };
      const signedIn = s.devices.length === 1 ? "1 device is signed in" : `${s.devices.length} devices are signed in`;
      return { state: "on", detail: `Open on port ${s.port}, to this PC and the tunnel only. ${signedIn}.` };
    },
  });
  services.add({
    id: "tunnel",
    name: "The tunnel",
    what: "Gives the door for other devices an address on the internet.",
    status: () => {
      const t = tunnel.status();
      const state: ServiceState = t.state === "missing" ? "failed" : t.state;
      const detail =
        t.state === "on" ? `Its address is ${t.address}` : t.state === "starting" ? "Asking Cloudflare for an address." : t.problem;
      return { state, detail: detail || (t.state === "off" ? "Not started. It starts with the door for other devices." : "") };
    },
  });
  services.add({
    id: "meaning",
    name: "Search by meaning",
    what: "Finds the memory notes that mean what was just said, when they share no words with it.",
    status: () => play.meaning.service(),
  });

  writeRunning(dataDir, { instance, port, pid: process.pid, since: services.since.toISOString() });

  made.start();

  // If playing from other devices was left on, open that door again.
  await remote.apply();

  let stopping: Promise<void> | null = null;
  const stop = (): Promise<void> => {
    stopping ??= (async () => {
      play.stopAll();
      if (!keepTunnel) tunnel.stop();
      server.close();
      await remote.shutDown(keepTunnel);
      // Give a reply that was being written a moment to save what it has.
      await new Promise((done) => setTimeout(done, 300));
      // Screens that are still listening would keep the port open for ever.
      server.closeAllConnections();
      await made.stop();
      await promptLog.settled();
      keepRequests(null);
      closeFiles();
      clearRunning(dataDir, instance);
    })();
    return stopping;
  };

  return { port, dataDir, instance, services, outsideOn: remote.isOn(), stop };
}
