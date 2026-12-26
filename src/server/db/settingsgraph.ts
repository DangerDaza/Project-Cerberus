// The file this PC's own settings and AI connections are kept in, and how the
// ones from before the graph come into it.
//
// Before the graph they were in `app.db`, which an earlier Cerberus on the same
// data still uses. That file is only ever read, and only from a copy. What is
// in it is taken over at every start, by one rule: something is taken when it
// has changed there and not here since it was last the same in both. So a
// connection added or a password changed on the one side is not missed on the
// other, and nothing chosen here is laid over.

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Graph } from "./graph.ts";
import { openDb, type Migration } from "./sqlite.ts";

export const SETTINGS_FILE = "settings.graph";
/** Where an earlier Cerberus keeps them. */
export const OLD_SETTINGS_FILE = "app.db";
/** Beside each of the two there may lie the end of what was saved last. */
const BESIDE = [".wal", ".shadow", ".tmp", ".wal.checkpoint"];
const OLD_BESIDE = ["-journal", "-wal"];

/** Everything the settings can be made of on disk, for whoever keeps a copy. */
export const SETTINGS_FILES = ["", ...BESIDE].map((end) => `${SETTINGS_FILE}${end}`);

/** Connections made here are numbered from this on, so that none gets the number of one made by an earlier Cerberus later. */
const MADE_HERE = 1001;

const FIELDS = ["name", "kind", "base_url", "api_key", "default_model", "refusal_fallback"] as const;

export interface ConnectionRow {
  id: number;
  name: string;
  kind: "anthropic" | "openai" | "standin";
  base_url: string;
  api_key: string;
  default_model: string;
  refusal_fallback: number;
}
type Fields = Omit<ConnectionRow, "id">;

// `was` is what the old file had when it was last looked at, as a sum: it is only ever compared, and may stand for a key.
const TABLES = [
  "CREATE NODE TABLE IF NOT EXISTS Setting (name STRING, value STRING, was STRING, PRIMARY KEY (name))",
  `CREATE NODE TABLE IF NOT EXISTS Connection (id INT64, name STRING, kind STRING, base_url STRING, api_key STRING,
    default_model STRING, refusal_fallback INT64, made_at STRING, was STRING, gone INT64, PRIMARY KEY (id))`,
];

/** How the old file was laid out. An empty one is never made; this only says which layouts can be read. */
const OLD_LAYOUT: Migration[] = [
  {
    up: `
      CREATE TABLE connections (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('anthropic','openai','standin')),
        base_url TEXT NOT NULL DEFAULT '',
        api_key TEXT NOT NULL DEFAULT '',
        default_model TEXT NOT NULL DEFAULT '',
        refusal_fallback INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      ) STRICT;
    `,
  },
];

const sum = (text: string): string => createHash("sha256").update(text).digest("hex");
const sumOf = (c: Fields): string => sum(JSON.stringify(FIELDS.map((f) => c[f])));

interface Old {
  connections: ConnectionRow[];
  settings: { key: string; value: string }[];
}

/** Copies a file and what lies beside it into a folder of its own, and hands that to `use`. */
function fromCopy<T>(dataDir: string, file: string, beside: readonly string[], use: (folder: string) => T): T {
  const folder = mkdtempSync(join(tmpdir(), "cerberus-settings-"));
  try {
    for (const end of ["", ...beside]) if (end === "" || existsSync(join(dataDir, `${file}${end}`))) copyFileSync(join(dataDir, `${file}${end}`), join(folder, `${file}${end}`));
    return use(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function readOld(dataDir: string): Old {
  return fromCopy(dataDir, OLD_SETTINGS_FILE, OLD_BESIDE, (folder) => {
    const db = openDb(join(folder, OLD_SETTINGS_FILE), OLD_LAYOUT);
    try {
      return {
        connections: db.all<ConnectionRow>(`SELECT id, ${FIELDS.join(", ")} FROM connections ORDER BY id`),
        settings: db.all<{ key: string; value: string }>("SELECT key, value FROM settings ORDER BY key"),
      };
    } finally {
      db.close();
    }
  });
}

type Kept = ConnectionRow & { was: string; gone: number };

/** The settings as they are kept. All of them are held in memory: they are asked for with every reply. */
export class SettingsGraph {
  private readonly graph: Graph;
  private readonly settings = new Map<string, string>();
  private readonly connections = new Map<number, Kept>();
  private readonly firstId: number;

  constructor(dataDir: string) {
    const path = join(dataDir, SETTINGS_FILE);
    const isNew = !existsSync(path);
    this.firstId = existsSync(join(dataDir, OLD_SETTINGS_FILE)) ? MADE_HERE : 1;
    this.graph = new Graph(path);
    try {
      for (const t of TABLES) this.graph.run([], t);
      this.takeOver(dataDir, isNew);
      for (const s of this.graph.all<{ name: string; value: string }>("MATCH (n:Setting) RETURN n.name AS name, n.value AS value")) this.settings.set(s.name, s.value);
      for (const c of this.keptConnections()) this.connections.set(c.id, c);
    } catch (err) {
      this.graph.close();
      if (isNew) for (const end of ["", ...BESIDE]) rmSync(`${path}${end}`, { force: true });
      throw err;
    }
  }

  private keptConnections(): Kept[] {
    return this.graph.all<Kept>(`MATCH (n:Connection) RETURN n.id AS id, ${FIELDS.map((f) => `n.${f} AS ${f}`).join(", ")}, n.was AS was, n.gone AS gone ORDER BY id`);
  }

  private takeOver(dataDir: string, isNew: boolean): void {
    if (!existsSync(join(dataDir, OLD_SETTINGS_FILE))) return;
    let old: Old;
    try {
      old = readOld(dataDir);
    } catch (err) {
      // With nothing here yet, going on would look like every connection was lost.
      if (isNew) throw err;
      console.error(`The settings of the earlier Cerberus could not be looked at. The ones here are used as they are: ${(err as Error).message}`);
      return;
    }
    this.graph.transaction(() => {
      const mine = new Map(this.graph.all<{ name: string; value: string; was: string }>("MATCH (n:Setting) RETURN n.name AS name, n.value AS value, n.was AS was").map((s) => [s.name, s]));
      for (const { key, value } of old.settings) {
        const here = mine.get(key);
        const now = sum(value);
        if (here?.was === now) continue;
        const take = !here || sum(here.value) === here.was;
        this.graph.run([], "MERGE (n:Setting {name: $name}) SET n.value = $value, n.was = $was", { name: key, value: take ? value : here.value, was: now });
      }
      const kept = new Map(this.keptConnections().map((c) => [c.id, c]));
      for (const c of old.connections) {
        const here = kept.get(c.id);
        const now = sumOf(c);
        if (here?.was === now) continue;
        const take = !here || here.gone === 1 || sumOf(here) === here.was;
        this.write({ ...(take ? c : here), was: now, gone: 0 });
      }
    });
  }

  private write(c: Kept): void {
    const { id, ...rest } = c;
    const names = [...FIELDS, "was", "gone"] as const;
    this.graph.run(
      [],
      `MERGE (n:Connection {id: $id}) ON CREATE SET n.made_at = $made_at SET ${names.map((f) => `n.${f} = $${f}`).join(", ")}`,
      { id, made_at: new Date().toISOString(), ...Object.fromEntries(names.map((f) => [f, rest[f]])) },
    );
  }

  get(key: string): string | undefined {
    return this.settings.get(key);
  }

  set(key: string, value: string): void {
    if (this.settings.get(key) === value) return;
    this.graph.run([], "MERGE (n:Setting {name: $name}) ON CREATE SET n.was = '' SET n.value = $value", { name: key, value });
    this.settings.set(key, value);
  }

  /** Every setting as it is kept. */
  everything(): [string, string][] {
    return [...this.settings];
  }

  list(): ConnectionRow[] {
    return [...this.connections.values()]
      .filter((c) => c.gone === 0)
      .sort((a, b) => a.id - b.id)
      .map(({ was: _was, gone: _gone, ...c }) => c);
  }

  add(fields: Fields): number {
    const id = Math.max(this.firstId - 1, ...this.connections.keys()) + 1;
    this.keep({ ...fields, id, was: "", gone: 0 });
    return id;
  }

  change(id: number, fields: Fields): void {
    const here = this.connections.get(id);
    if (here) this.keep({ ...here, ...fields });
  }

  /** One that an earlier Cerberus still has leaves its number behind, or the next start would bring it back. Its key goes at once. */
  remove(id: number): void {
    const here = this.connections.get(id);
    if (!here) return;
    if (here.was) return this.keep({ ...here, name: "", base_url: "", api_key: "", default_model: "", gone: 1 });
    this.graph.run([], "MATCH (n:Connection {id: $id}) DELETE n", { id });
    this.connections.delete(id);
  }

  private keep(c: Kept): void {
    this.write(c);
    this.connections.set(c.id, c);
  }

  close(): void {
    this.graph.close();
  }
}

/** Hands `use` a folder holding a copy of another folder's settings, which may be in use by a Cerberus that is running. Undefined when it has none. */
export function withSettingsOf<T>(dataDir: string, use: (folder: string) => T): T | undefined {
  if (existsSync(join(dataDir, SETTINGS_FILE))) return fromCopy(dataDir, SETTINGS_FILE, BESIDE, use);
  if (existsSync(join(dataDir, OLD_SETTINGS_FILE))) return fromCopy(dataDir, OLD_SETTINGS_FILE, OLD_BESIDE, use);
  return undefined;
}
