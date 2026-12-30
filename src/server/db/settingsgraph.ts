// The file this PC's own settings and AI connections are kept in, and how the
// ones from before the graph come into it.
//
// Before the graph they were in `app.db`, which an earlier Cerberus on the same
// data still uses. That file is only ever read, and only from a copy. What is
// in it is taken over at every start, by one rule: something is taken when it
// has changed there and not here since it was last the same in both. So a
// connection added or a password changed on the one side is not missed on the
// other, and nothing chosen here is laid over.
//
// Keys are locked in the file and open in memory (keylock.ts). Everything that
// is written goes through `closed`, and everything that is read through `opened`.

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Graph } from "./graph.ts";
import { isLocked, KeyLock, LOCK_FILE, type Wrapper } from "./keylock.ts";
import { openDb, type Migration } from "./sqlite.ts";

export const SETTINGS_FILE = "settings.graph";
/** Where an earlier Cerberus keeps them. */
export const OLD_SETTINGS_FILE = "app.db";
/** Beside each of the two there may lie the end of what was saved last. */
const BESIDE = [".wal", ".shadow", ".tmp", ".wal.checkpoint"];
const OLD_BESIDE = ["-journal", "-wal"];

/** Everything the settings can be made of on disk, for whoever keeps a copy. */
export const SETTINGS_FILES = [...["", ...BESIDE].map((end) => `${SETTINGS_FILE}${end}`), LOCK_FILE];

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
    // The keys in it can only be read with the lock they were locked with.
    if (existsSync(join(dataDir, LOCK_FILE))) copyFileSync(join(dataDir, LOCK_FILE), join(folder, LOCK_FILE));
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

/** The one setting that holds keys: the voice services, each with its own. */
const VOICE_SERVICES = "voice.services";

/** Hands every key in a setting to `change`, and gives the setting back with what came of them. One without keys comes back as it was, letter for letter. */
function eachKey(name: string, value: string, change: (key: string, service: number) => string): string {
  if (name !== VOICE_SERVICES) return value;
  try {
    const list = JSON.parse(value) as unknown;
    if (!Array.isArray(list)) return value;
    let changed = false;
    for (const s of list as { id?: unknown; apiKey?: unknown }[]) {
      if (!s || typeof s.apiKey !== "string") continue;
      const next = change(s.apiKey, Number(s.id));
      if (next !== s.apiKey) changed = true;
      s.apiKey = next;
    }
    return changed ? JSON.stringify(list) : value;
  } catch {
    return value;
  }
}

/** Saved keys that cannot be read here, by what they belong to. */
export interface StuckKeys {
  connections: number[];
  voices: number[];
}

/** A setting taken over from the earlier Cerberus, whose own keys may have been taken out (`clearOldKeys`): one it no longer has stays as it is here. */
function withKeysOf(name: string, value: string, here: string | undefined): string {
  if (here === undefined) return value;
  const mine = new Map<number, string>();
  eachKey(name, here, (key, id) => (mine.set(id, key), key));
  return eachKey(name, value, (key, id) => key || (mine.get(id) ?? ""));
}

/** The settings as they are kept. All of them are held in memory: they are asked for with every reply. */
export class SettingsGraph {
  private graph: Graph;
  private readonly dataDir: string;
  readonly lock: KeyLock;
  /** Keys that could not be unlocked, as they lie in the file. Each stays there until another is typed in its place. */
  private readonly stuck = new Map<string, string>();
  private readonly settings = new Map<string, string>();
  private readonly connections = new Map<number, Kept>();
  private readonly firstId: number;

  constructor(dataDir: string, by?: Wrapper | null) {
    this.dataDir = dataDir;
    this.lock = new KeyLock(dataDir, by);
    const path = join(dataDir, SETTINGS_FILE);
    const isNew = !existsSync(path);
    this.firstId = existsSync(join(dataDir, OLD_SETTINGS_FILE)) ? MADE_HERE : 1;
    this.graph = new Graph(path);
    try {
      for (const t of TABLES) this.graph.run([], t);
      this.takeOver(dataDir, isNew);
      for (const s of this.graph.all<{ name: string; value: string }>("MATCH (n:Setting) RETURN n.name AS name, n.value AS value")) this.settings.set(s.name, this.opened(s.name, s.value));
      for (const c of this.keptConnections()) this.connections.set(c.id, c);
      this.lockWhatIsOpen();
    } catch (err) {
      this.graph.close();
      if (isNew) for (const end of ["", ...BESIDE]) rmSync(`${path}${end}`, { force: true });
      throw err;
    }
  }

  private keptConnections(): Kept[] {
    return this.rows().map((c) => ({ ...c, api_key: this.openedKey(`c:${c.id}`, c.api_key) }));
  }

  /** As they lie in the file. */
  private rows(): Kept[] {
    return this.graph.all<Kept>(`MATCH (n:Connection) RETURN n.id AS id, ${FIELDS.map((f) => `n.${f} AS ${f}`).join(", ")}, n.was AS was, n.gone AS gone ORDER BY id`);
  }

  // ---- keys -----------------------------------------------------------------------

  private openedKey(whose: string, kept: string): string {
    const key = this.lock.read(kept);
    if (key !== null) return key;
    this.stuck.set(whose, kept);
    return "";
  }

  /** What to save for a key. None in place of one that cannot be read means nobody typed another, so that one stays. */
  private closedKey(whose: string, key: string): string {
    if (!key) return this.stuck.get(whose) ?? "";
    this.stuck.delete(whose);
    return this.lock.close(key);
  }

  private opened(name: string, value: string): string {
    return eachKey(name, value, (key, id) => this.openedKey(`v:${id}`, key));
  }

  private closed(name: string, value: string): string {
    return eachKey(name, value, (key, id) => this.closedKey(`v:${id}`, key));
  }

  /** Locks the keys that were saved before there was a lock, or on a day there could be none. */
  private lockWhatIsOpen(): void {
    const isOpen = (key: string): boolean => key !== "" && !isLocked(key);
    const connections = this.rows().filter((c) => isOpen(c.api_key));
    let voices = false;
    const kept = this.graph.get<{ value: string }>("MATCH (n:Setting {name: $name}) RETURN n.value AS value", { name: VOICE_SERVICES })?.value ?? "";
    eachKey(VOICE_SERVICES, kept, (key) => {
      if (isOpen(key)) voices = true;
      return key;
    });
    if (connections.length === 0 && !voices) return;
    if (!isLocked(this.lock.close("try"))) return;
    this.graph.transaction(() => {
      for (const c of connections) this.write(c);
      if (voices) this.graph.run([], "MATCH (n:Setting {name: $name}) SET n.value = $value", { name: VOICE_SERVICES, value: this.closed(VOICE_SERVICES, this.settings.get(VOICE_SERVICES)!) });
    });
    // What was written over still lies in the file, unused, until something else is put there.
    this.writeAnew();
  }

  /** Writes the whole file afresh, so that nothing it once held is left in it. */
  private writeAnew(): void {
    const path = join(this.dataDir, SETTINGS_FILE);
    const fresh = `${path}.new`;
    const clear = (file: string): void => {
      for (const end of ["", ...BESIDE]) rmSync(`${file}${end}`, { force: true });
    };
    clear(fresh);
    const settings = this.graph.all<{ name: string; value: string; was: string }>("MATCH (n:Setting) RETURN n.name AS name, n.value AS value, n.was AS was");
    const connections = this.graph.all<Kept & { made_at: string }>(`MATCH (n:Connection) RETURN n.id AS id, ${FIELDS.map((f) => `n.${f} AS ${f}`).join(", ")}, n.made_at AS made_at, n.was AS was, n.gone AS gone`);
    try {
      const next = new Graph(fresh);
      try {
        for (const t of TABLES) next.run([], t);
        next.transaction(() => {
          for (const s of settings) next.run([], "CREATE (n:Setting {name: $name, value: $value, was: $was})", { name: s.name, value: s.value, was: s.was ?? "" });
          for (const c of connections) next.run([], `CREATE (n:Connection {${["id", ...FIELDS, "made_at", "was", "gone"].map((f) => `${f}: $${f}`).join(", ")}})`, { ...c });
        });
      } finally {
        next.close();
      }
      this.graph.close();
      // Closed, the old file is whole by itself, and one step puts the new one in its place.
      for (const end of BESIDE) rmSync(`${path}${end}`, { force: true });
      renameSync(fresh, path);
    } catch (err) {
      console.error(`The settings could not be written afresh. The keys are locked, but what was there before may still lie in the file: ${(err as Error).message}`);
      clear(fresh);
    }
    this.graph.close();
    this.graph = new Graph(path);
  }

  stuckKeys(): StuckKeys {
    const of = (kind: string): number[] => [...this.stuck.keys()].filter((k) => k.startsWith(`${kind}:`)).map((k) => Number(k.slice(2)));
    const there = new Set<number>();
    eachKey(VOICE_SERVICES, this.settings.get(VOICE_SERVICES) ?? "", (key, id) => (there.add(id), key));
    return { connections: of("c"), voices: of("v").filter((id) => there.has(id)) };
  }

  /** How many saved keys there are, and how many of them lie in the file as they were typed. */
  savedKeys(): { all: number; open: number } {
    const keys = this.rows().map((c) => c.api_key);
    const voices = this.graph.get<{ value: string }>("MATCH (n:Setting {name: $name}) RETURN n.value AS value", { name: VOICE_SERVICES })?.value;
    if (voices) eachKey(VOICE_SERVICES, voices, (key) => (keys.push(key), key));
    const there = keys.filter((k) => k !== "");
    return { all: there.length, open: there.filter((k) => !isLocked(k)).length };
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
      const mine = new Map(this.graph.all<{ name: string; value: string; was: string }>("MATCH (n:Setting) RETURN n.name AS name, n.value AS value, n.was AS was").map((s) => [s.name, { ...s, value: this.opened(s.name, s.value) }]));
      for (const { key, value } of old.settings) {
        const here = mine.get(key);
        const now = sum(value);
        if (here?.was === now) continue;
        const take = !here || sum(here.value) === here.was;
        const next = take ? withKeysOf(key, value, here?.value) : here.value;
        this.graph.run([], "MERGE (n:Setting {name: $name}) SET n.value = $value, n.was = $was", { name: key, value: this.closed(key, next), was: now });
      }
      const kept = new Map(this.keptConnections().map((c) => [c.id, c]));
      for (const c of old.connections) {
        const here = kept.get(c.id);
        const now = sumOf(c);
        if (here?.was === now) continue;
        const take = !here || here.gone === 1 || sumOf(here) === here.was;
        this.write({ ...(take ? { ...c, api_key: c.api_key || (here?.api_key ?? "") } : here), was: now, gone: 0 });
      }
    });
  }

  private write(c: Kept): void {
    const { id, ...rest } = c;
    const names = [...FIELDS, "was", "gone"] as const;
    this.graph.run(
      [],
      `MERGE (n:Connection {id: $id}) ON CREATE SET n.made_at = $made_at SET ${names.map((f) => `n.${f} = $${f}`).join(", ")}`,
      { id, made_at: new Date().toISOString(), ...Object.fromEntries(names.map((f) => [f, f === "api_key" ? this.closedKey(`c:${id}`, rest.api_key) : rest[f]])) },
    );
  }

  get(key: string): string | undefined {
    return this.settings.get(key);
  }

  set(key: string, value: string): void {
    if (this.settings.get(key) === value) return;
    this.graph.run([], "MERGE (n:Setting {name: $name}) ON CREATE SET n.was = '' SET n.value = $value", { name: key, value: this.closed(key, value) });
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
    this.stuck.delete(`c:${id}`);
    if (here.was) return this.keep({ ...here, name: "", base_url: "", api_key: "", default_model: "", gone: 1 });
    this.graph.run([], "MATCH (n:Connection {id: $id}) DELETE n", { id });
    this.connections.delete(id);
  }

  private keep(c: Kept): void {
    this.write(c);
    this.connections.set(c.id, c);
  }

  /** The earlier Cerberus's file was changed by us, not by anyone playing there: it is not to be taken over as news. */
  oldIsAsItWas(): void {
    if (!existsSync(join(this.dataDir, OLD_SETTINGS_FILE))) return;
    const old = readOld(this.dataDir);
    this.graph.transaction(() => {
      for (const { key, value } of old.settings) this.graph.run([], "MATCH (n:Setting {name: $name}) SET n.was = $was", { name: key, was: sum(value) });
      for (const c of old.connections) {
        const was = sumOf(c);
        this.graph.run([], "MATCH (n:Connection {id: $id}) SET n.was = $was", { id: c.id, was });
        const here = this.connections.get(c.id);
        if (here) here.was = was;
      }
    });
  }

  /** Takes every key out, for a copy nobody plays from. */
  withoutKeys(): void {
    this.stuck.clear();
    this.graph.transaction(() => {
      for (const c of this.rows()) this.write({ ...c, api_key: "" });
      const voices = this.settings.get(VOICE_SERVICES);
      if (voices) this.graph.run([], "MATCH (n:Setting {name: $name}) SET n.value = $value", { name: VOICE_SERVICES, value: eachKey(VOICE_SERVICES, voices, () => "") });
    });
    this.writeAnew();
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

// ---- keys in older copies ----------------------------------------------------------
//
// The lock came later than the keys. The earlier Cerberus's file, and the copies
// kept before an update, still hold them as they were typed. They are the way
// back to an earlier version, so they are only touched when someone asks.

/** Where settings of before may lie: the earlier Cerberus's own file, and every kept copy. */
function oldPlaces(dataDir: string, keptFolder: string): { folder: string; file: string }[] {
  const out: { folder: string; file: string }[] = [];
  const look = (folder: string, files: readonly string[]): void => {
    for (const file of files) if (existsSync(join(folder, file))) out.push({ folder, file });
  };
  look(dataDir, [OLD_SETTINGS_FILE]);
  const kept = join(dataDir, keptFolder);
  if (existsSync(kept)) for (const e of readdirSync(kept, { withFileTypes: true })) if (e.isDirectory()) look(join(kept, e.name), [OLD_SETTINGS_FILE, SETTINGS_FILE]);
  return out;
}

const hasOpenKey = (connections: { api_key: string }[], voices: string | undefined): boolean => {
  let found = connections.some((c) => c.api_key !== "" && !isLocked(c.api_key));
  if (voices) {
    eachKey(VOICE_SERVICES, voices, (key) => {
      if (key !== "" && !isLocked(key)) found = true;
      return key;
    });
  }
  return found;
};

function holdsOpenKey({ folder, file }: { folder: string; file: string }): boolean {
  try {
    if (file === OLD_SETTINGS_FILE) {
      const old = readOld(folder);
      return hasOpenKey(old.connections, old.settings.find((s) => s.key === VOICE_SERVICES)?.value);
    }
    return fromCopy(folder, SETTINGS_FILE, BESIDE, (copy) => {
      const graph = new Graph(join(copy, SETTINGS_FILE));
      try {
        return hasOpenKey(
          graph.all<{ api_key: string }>("MATCH (n:Connection) RETURN n.api_key AS api_key"),
          graph.get<{ value: string }>("MATCH (n:Setting {name: $name}) RETURN n.value AS value", { name: VOICE_SERVICES })?.value,
        );
      } finally {
        graph.close();
      }
    });
  } catch {
    // A copy that cannot be read is nothing anybody can be told about.
    return false;
  }
}

/** How many older files hold a key as it was typed. */
export const oldOpenKeys = (dataDir: string, keptFolder: string): number => oldPlaces(dataDir, keptFolder).filter(holdsOpenKey).length;

/** Takes the keys out of those files and leaves everything else in them. Says how many could not be done. */
export function clearOldKeys(dataDir: string, keptFolder: string): number {
  let failed = 0;
  for (const at of oldPlaces(dataDir, keptFolder).filter(holdsOpenKey)) {
    try {
      if (at.file === OLD_SETTINGS_FILE) clearOldFile(join(at.folder, at.file));
      else clearKeptGraph(at.folder);
    } catch (err) {
      failed++;
      console.error(`The keys could not be taken out of ${join(at.folder, at.file)}: ${(err as Error).message}`);
    }
  }
  return failed;
}

function clearOldFile(path: string): void {
  const db = openDb(path, OLD_LAYOUT);
  try {
    db.exec("PRAGMA secure_delete = ON");
    db.transaction(() => {
      db.run("UPDATE connections SET api_key = ''");
      const voices = db.get<{ value: string }>("SELECT value FROM settings WHERE key = ?", VOICE_SERVICES)?.value;
      if (voices) db.run("UPDATE settings SET value = ? WHERE key = ?", eachKey(VOICE_SERVICES, voices, () => ""), VOICE_SERVICES);
    });
    db.exec("VACUUM");
  } finally {
    db.close();
  }
}

function clearKeptGraph(folder: string): void {
  const settings = new SettingsGraph(folder, null);
  try {
    settings.withoutKeys();
  } finally {
    settings.close();
  }
}
