// What the test tools of the later steps share: a folder of their own to
// play in, the app's connections copied into it, and the small things every
// one of them prints.
//
// A real run plays in its own folder under data/, with the connections
// copied from the app's settings as they stand, so Cerberus can stay open
// while it runs and its list of worlds is left alone. Run from a second copy
// of the code, set CERBERUS_SETTINGS_FROM to the data folder of the copy the
// app runs from, and the connections are taken from there.

import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { AppDb, type ConnectionRow } from "../db/appdb.ts";
import { withSettingsOf } from "../db/settingsgraph.ts";
import { Worlds } from "../db/worlds.ts";
import { Play } from "../play.ts";
import { setHeadsChat } from "../rules/headschat.ts";

const here = dirname(fileURLToPath(import.meta.url));
/** From src/server/tools (run directly) or dist/server/tools (built), the project is three folders up. */
export const projectRoot = resolve(here, "..", "..", "..");

export interface Bench {
  app: AppDb;
  worlds: Worlds;
  play: Play;
  dataDir: string;
  standIn: boolean;
  /** The narrator's connection. Undefined when none is set up. */
  narrator: ConnectionRow | undefined;
  /** "claude-opus-5-6", or the connection's own default. */
  narratorModel: string;
  /** A stamp for file names, to the minute. */
  stamp: string;
  minutes: () => number;
  /** What the run has cost, where the AI reports one. */
  cost: () => string;
  close: (code: number) => never;
}

/**
 * Opens the folder a tool plays in. A dry run gets a throwaway folder and the
 * scripted stand-in for every job. A real run gets the app's own connections.
 */
export function openBench(name: string, opts: { standIn: boolean; heads: boolean }): Bench {
  const mainDir = resolve(join(projectRoot, "data"));
  const dataDir = opts.standIn ? mkdtempSync(join(tmpdir(), `cerberus-${name}-`)) : resolve(process.env.CERBERUS_DATA ?? join(mainDir, name));
  mkdirSync(dataDir, { recursive: true });
  const app = new AppDb(dataDir);
  const worlds = new Worlds(join(dataDir, "graph"));
  const play = new Play(app);
  const started = Date.now();

  const close = (code: number): never => {
    play.stopAll();
    worlds.closeAll();
    app.db.close();
    process.exit(code);
  };

  if (opts.standIn) {
    process.env.CERBERUS_STANDIN_DELAY_MS = "0";
    const made = app.createConnection({ name: "Stand-in", kind: "standin", baseUrl: "", apiKey: "", defaultModel: "", refusalFallback: false });
    app.setNarrator({ ...app.getNarrator(), connectionId: made.id });
  } else {
    // The data folder whose settings a real run copies. None when the folder it plays in was named outright: that one has its own.
    const from = process.env.CERBERUS_SETTINGS_FROM ? resolve(process.env.CERBERUS_SETTINGS_FROM) : process.env.CERBERUS_DATA ? null : mainDir;
    if (from !== null && from !== dataDir) borrowSettings(app, from);
  }
  for (const head of ["evil", "chaos"] as const) app.setHead(head, { ...app.getHead(head), enabled: opts.heads });
  // Their talk beside the story is one more request every few replies, and no test but its own measures it.
  setHeadsChat(app, { on: false });

  const narratorJob = app.getNarrator();
  const narrator = narratorJob.connectionId === null ? undefined : app.getConnection(narratorJob.connectionId);
  return {
    app,
    worlds,
    play,
    dataDir,
    standIn: opts.standIn,
    narrator,
    narratorModel: narratorJob.model || narrator?.default_model || "its default model",
    stamp: new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-"),
    minutes: () => Math.round((Date.now() - started) / 60000),
    cost: () => `$${app.getSetting<number>("cost.total", 0).toFixed(2)}`,
    close,
  };
}

/** Copies the app's connections and its choice of AI for each job into this folder, as they stand now. */
export function borrowSettings(app: AppDb, from: string): void {
  withSettingsOf(from, (folder) => takeFrom(app, folder));
}

function takeFrom(app: AppDb, folder: string): void {
  const main = new AppDb(folder);
  try {
    for (const c of app.listConnections()) app.deleteConnection(c.id);
    const ids = new Map<number, number>();
    for (const c of main.listConnections()) {
      const copy = app.createConnection({
        name: c.name,
        kind: c.kind,
        baseUrl: c.base_url,
        apiKey: c.api_key,
        defaultModel: c.default_model,
        refusalFallback: c.refusal_fallback === 1,
      });
      ids.set(c.id, copy.id);
    }
    const mine = (id: number | null): number | null => (id === null ? null : (ids.get(id) ?? null));
    const narrator = main.getNarrator();
    app.setNarrator({ ...narrator, connectionId: mine(narrator.connectionId) });
    const notes = main.getNoteTaker();
    app.setNoteTaker({ ...notes, connectionId: mine(notes.connectionId) });
    for (const head of ["evil", "chaos"] as const) {
      const own = main.getHead(head);
      app.setHead(head, { ...own, connectionId: mine(own.connectionId) });
    }
    const pretend = main.getPretend();
    app.setPretend({ ...pretend, connectionId: mine(pretend.connectionId) });
  } finally {
    main.db.close();
  }
}

export function show(lines: string[]): void {
  console.log(`\n${lines.map((l) => `  ${l}`).join("\n")}\n`);
}

export const row = (label: string, value: string): string => `${label.padEnd(62)} ${value}`;

/** Asks before a run that costs money. True to go on. */
export async function confirm(args: ReadonlySet<string>): Promise<boolean> {
  if (args.has("--yes")) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question("  Press Enter to start, or type n and Enter to cancel: ");
  rl.close();
  return !answer.trim().toLowerCase().startsWith("n");
}

/** The one JSON object in an AI's answer. Null when there is none. */
export function readObject(answer: string): Record<string, unknown> | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const v: unknown = JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1"));
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** JSON that can sit inside a script tag whatever a story wrote. */
export function embed(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/** Something to keep from plain sight in a saved page: not readable by anyone who only opens the file. */
export function seal(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

export function unseal<T>(sealed: string): T {
  return JSON.parse(Buffer.from(sealed, "base64").toString("utf8")) as T;
}
