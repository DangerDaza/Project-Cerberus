// The one place that touches the graph database. Everything else goes through
// `Graph`, so the database can be swapped without touching the rest of the app.
//
// It is LadybugDB, which runs inside Cerberus and keeps a world in one file:
// things (people, scenes, messages, notes), and links between them. See
// docs/decisions.md for why, and graphschema.ts for what is kept.
//
// What it does not do by itself, and this file does:
//
//   - Numbers. A new thing gets the next number of its kind.
//   - One transaction at a time, joined by anything that asks again inside it.
//   - A stamp for each kind of thing that changes whenever one was written, so
//     something worked out from the database can be kept until then.
//   - Rest. An open database holds on to 50 MB and more, so one that has not
//     been asked anything for a while is closed, and opened again by itself
//     the next time it is asked. Nobody outside this file can tell.
//   - Whole numbers come back as numbers, never as BigInt.

import { createRequire } from "node:module";
import { delimiter } from "node:path";
import { fileURLToPath } from "node:url";
import type * as Ladybug from "@ladybugdb/core";
import { LINKS, NODES, type Column, type Label, type LinkLabel } from "./graphschema.ts";

export type Value = string | number | null;
export type Params = Record<string, Value | readonly Value[] | readonly Record<string, Value>[]>;

/** Room for the pages in use. Taken only as it is needed; too little and a long story cannot be saved. */
const POOL_BYTES = 512 * 1024 * 1024;
/** The most one world may grow to. Without a limit every open world lays claim to 8 TB of address space, and the tenth fails. */
const MOST_BYTES = 64 * 1024 * 1024 * 1024;

/**
 * No index on the numbers things are known by. Each kind of thing would hold
 * 2 MB for its own, used or not: 75 MB for every open world, and seven times
 * the file. Finding something without one was as fast in a story of 2,000
 * replies. The database does not see to it that a number is used only once,
 * then; `nextId` does.
 */
const KEY_INDEX = false;

/**
 * Whether a world refuses to open when its newest writing cannot be read. Not
 * when Cerberus was ended in the middle of a save: what is there of that save
 * is left out, and every save that was finished is kept. Damage with whole
 * saves after it is another matter, and the database refuses that either way,
 * leaving the files as they were.
 */
const REFUSE_HALF_A_SAVE = false;

let engine: typeof Ladybug | undefined;
/**
 * Loaded the first time a world is opened, and not by looking at this file.
 * CERBERUS_GRAPH_ENGINE names another one; only the tests of a PC that cannot load it do.
 */
const ladybug = (): typeof Ladybug => (engine ??= load(process.env.CERBERUS_GRAPH_ENGINE || "@ladybugdb/core"));

/** OpenSSL's libraries for Windows, which the database needs there and Windows does not come with. See vendor/openssl-win-x64/README.md. */
const OPENSSL = fileURLToPath(new URL("../../../vendor/openssl-win-x64", import.meta.url));

function load(name: string): typeof Ladybug {
  const require = createRequire(import.meta.url);
  if (process.platform !== "win32") return require(name) as typeof Ladybug;
  // Windows looks along the PATH for what a library needs. Ours is put first, for as long as the loading takes.
  const before = process.env.PATH ?? "";
  process.env.PATH = `${OPENSSL}${delimiter}${before}`;
  try {
    return require(name) as typeof Ladybug;
  } finally {
    process.env.PATH = before;
  }
}

/** Where Microsoft hands out the one thing the database needs that a new Windows PC may not have. */
export const RUNTIME_PAGE = "https://aka.ms/vs/17/release/vc_redist.x64.exe";

/** Null when the database loads on this PC. Otherwise why not, in sentences for the player. */
export function whyNoEngine(platform: NodeJS.Platform = process.platform): string | null {
  try {
    ladybug();
    return null;
  } catch (err) {
    const said = (err as Error).message.split("\n")[0]!.trim();
    const missing = platform === "win32" ? ` This PC may not have Microsoft's Visual C++ runtime, which it needs: ${RUNTIME_PAGE}` : "";
    return `This version of Cerberus could not load the database it keeps worlds in.${missing} (${said})`;
  }
}

function plain(v: unknown): unknown {
  if (typeof v === "bigint") return Number(v);
  if (Array.isArray(v)) return v.map(plain);
  return v;
}

const columnsOf = (label: Label): Record<string, Column> => NODES[label];
const betweenOf = (kind: LinkLabel): readonly [Label, Label] => LINKS[kind].between;

/** Every property of a kind of thing under its own name, for the end of a query. */
export function all(name: string, label: Label): string {
  return Object.keys(columnsOf(label))
    .map((c) => `${name}.${c} AS ${c}`)
    .join(", ");
}

/** These hold long texts or pictures, and are read one at a time: keeping them would only fill memory. */
const NOT_KEPT: ReadonlySet<Label> = new Set<Label>(["Variant", "ScenePicture", "PersonPicture", "FactMeaning", "LoreMeaning"]);
/** How many answers are kept for each kind of thing. */
const MOST_KEPT = 64;

/** How many worlds are open at once. One more, and the one left alone longest goes to rest. */
const MOST_AWAKE = 3;
/** How long a world is left alone before it goes to rest, in ms. */
const REST_AFTER = 120_000;
/** The worlds that are open, the one used longest ago first. */
const awake = new Set<Graph>();
let watch: NodeJS.Timeout | undefined;

const setters = (name: string, props: Params): string =>
  Object.keys(props)
    .map((k) => `${name}.${k} = $${k}`)
    .join(", ");

export class Graph {
  private readonly path: string;
  private db: Ladybug.Database | undefined;
  private connection: Ladybug.Connection | undefined;
  private used = 0;
  private readonly statements = new Map<string, Ladybug.PreparedStatement>();
  private readonly last = new Map<Label | LinkLabel, number>();
  private readonly stamps = new Map<Label | LinkLabel, number>();
  private readonly answers = new Map<Label, { at: number; rows: Map<string, Record<string, unknown>[]> }>();
  private writes = 0;
  private taken = 0;
  private depth = 0;
  private closed = false;
  /** Closed for good: nothing can be asked of it any more. Resting is not this. */
  get isClosed(): boolean {
    return this.closed;
  }

  constructor(path: string) {
    this.path = path;
    this.wake();
  }

  private wake(): Ladybug.Connection {
    this.used = Date.now();
    if (this.connection) {
      // To the end of the line: the one used last.
      awake.delete(this);
      awake.add(this);
      return this.connection;
    }
    if (this.closed) throw new Error("This world has been closed.");
    const lb = ladybug();
    const db = new lb.Database(this.path, POOL_BYTES, true, false, MOST_BYTES, true, -1, REFUSE_HALF_A_SAVE, true, KEY_INDEX);
    db.initSync();
    const connection = new lb.Connection(db, 2);
    connection.initSync();
    this.db = db;
    this.connection = connection;
    awake.add(this);
    for (const other of awake) {
      if (awake.size <= MOST_AWAKE) break;
      if (other !== this) other.rest();
    }
    watch ??= setInterval(() => {
      for (const g of awake) if (Date.now() - g.used > REST_AFTER) g.rest();
    }, 30_000).unref();
    return connection;
  }

  /** Lets go of the file and the memory it took, until something is asked again. Not in the middle of a change. */
  rest(): void {
    if (!this.connection || this.depth > 0) return;
    awake.delete(this);
    this.statements.clear();
    this.connection.closeSync();
    this.db!.closeSync();
    this.connection = undefined;
    this.db = undefined;
  }

  private ask(cypher: string, params: Params): Record<string, unknown>[] {
    const connection = this.wake();
    let statement = this.statements.get(cypher);
    if (!statement) {
      statement = connection.prepareSync(cypher);
      if (!statement.isSuccess()) throw new Error(`${statement.getErrorMessage()}\n${cypher}`);
      this.statements.set(cypher, statement);
    }
    const answer = connection.executeSync(statement, params as Record<string, Ladybug.LbugValue>);
    const results = Array.isArray(answer) ? answer : [answer];
    try {
      return results.at(-1)!.getAllSync() as Record<string, unknown>[];
    } finally {
      for (const r of results) r.close();
    }
  }

  private wrote(what?: Label | LinkLabel): void {
    this.writes++;
    if (what !== undefined) this.stamps.set(what, (this.stamps.get(what) ?? 0) + 1);
  }

  /** Changes something. `touches` names what is written, for whoever keeps what they worked out from it. */
  run(touches: readonly (Label | LinkLabel)[], cypher: string, params: Params = {}): void {
    this.wrote();
    for (const t of touches) this.wrote(t);
    this.ask(cypher, params);
  }

  /** Changes something and says how many things it changed: the query must end by returning one line for each. */
  change(touches: readonly (Label | LinkLabel)[], cypher: string, params: Params = {}): number {
    for (const t of touches) this.wrote(t);
    return this.ask(cypher, params).length;
  }

  all<T>(cypher: string, params: Params = {}): T[] {
    const rows = this.ask(cypher, params);
    for (const r of rows) for (const k of Object.keys(r)) if (typeof r[k] === "bigint" || Array.isArray(r[k])) r[k] = plain(r[k]);
    return rows as T[];
  }

  get<T>(cypher: string, params: Params = {}): T | undefined {
    return this.all<T>(cypher, params)[0];
  }

  // ---- things ------------------------------------------------------------------

  /**
   * Things of one kind, whole. In `where` the thing is `n`. The same question
   * is asked many times over while a reply is made, so an answer is kept until
   * a thing of that kind is written.
   */
  things<T>(label: Label, where = "", params: Params = {}, order = "n.id"): T[] {
    const read = (): T[] => this.read<T>(label, where, params, order);
    if (NOT_KEPT.has(label)) return read();
    const at = this.version(label);
    let kept = this.answers.get(label);
    if (!kept || kept.at !== at) this.answers.set(label, (kept = { at, rows: new Map() }));
    const question = `${where}\n${order}\n${JSON.stringify(params)}`;
    let rows = kept.rows.get(question);
    if (!rows) {
      rows = read() as Record<string, unknown>[];
      if (kept.rows.size >= MOST_KEPT) kept.rows.delete(kept.rows.keys().next().value!);
      kept.rows.set(question, rows);
    }
    // Everyone is given rows of their own, to do with as they like.
    return rows.map((r) => ({ ...r })) as T[];
  }

  private read<T>(label: Label, where: string, params: Params, order: string): T[] {
    return this.all<T>(`MATCH (n:${label}) ${where && `WHERE ${where}`} RETURN ${all("n", label)} ORDER BY ${order}`, params);
  }

  /** One thing by its number, whole. */
  thing<T>(label: Label, id: number): T | undefined {
    return this.things<T>(label, "n.id = $id", { id })[0];
  }

  has(label: Label, id: number): boolean {
    return this.get(`MATCH (n:${label} {id: $id}) RETURN n.id AS id`, { id }) !== undefined;
  }

  private nextId(label: Label): number {
    const last = this.last.get(label) ?? this.get<{ m: number | null }>(`MATCH (n:${label}) RETURN max(n.id) AS m`)?.m ?? 0;
    this.last.set(label, last + 1);
    return last + 1;
  }

  /** The next place in the order in which links of a kind that keeps one were made. */
  nextOrd(kind: LinkLabel): number {
    const last = this.last.get(kind) ?? this.get<{ m: number | null }>(`MATCH ()-[r:${kind}]->() RETURN max(r.ord) AS m`)?.m ?? 0;
    this.last.set(kind, last + 1);
    return last + 1;
  }

  /** Makes a thing and gives back its number. What is not given takes what graphschema.ts says it starts as. */
  create(label: Label, props: Record<string, Value>): number {
    const id = this.nextId(label);
    this.make(label, id, props);
    return id;
  }

  /** Makes a thing that is known by the number of another: a person's picture, a scene's account. Takes the place of the one there was. */
  put(label: Label, id: number, props: Record<string, Value>): void {
    if (this.has(label, id)) this.remove(label, id);
    this.make(label, id, props);
  }

  private make(label: Label, id: number, props: Record<string, Value>): void {
    this.insert(label, { ...props, id });
  }

  /** Puts a thing in exactly as it is given, number and all. For a whole world coming in. */
  insert(label: Label, props: Record<string, Value>): void {
    const row: Record<string, Value> = {};
    for (const [name, column] of Object.entries(columnsOf(label))) row[name] = props[name] ?? column.start;
    for (const name of Object.keys(props)) if (!(name in row)) throw new Error(`${label} has no ${name}`);
    this.wrote(label);
    this.ask(`CREATE (:${label} {${Object.keys(row).map((k) => `${k}: $${k}`).join(", ")}})`, row);
  }

  /** Changes some of a thing's properties. */
  set(label: Label, id: number, props: Record<string, Value>): void {
    this.wrote(label);
    this.ask(`MATCH (n:${label} {id: $id}) SET ${setters("n", props)}`, { ...props, id });
  }

  /** Changes some properties of every thing that fits. In `where` the thing is `n`; its parameters may not share a name with a property set. */
  setWhere(label: Label, props: Record<string, Value>, where: string, params: Params = {}): number {
    return this.change([label], `MATCH (n:${label}) WHERE ${where} SET ${setters("n", props)} RETURN n.id AS id`, { ...props, ...params });
  }

  /** Takes a thing away for good, and every link it had. */
  remove(label: Label, id: number): void {
    this.removeWhere(label, "n.id = $id", { id });
  }

  removeWhere(label: Label, where: string, params: Params = {}): void {
    this.wrote(label);
    this.ask(`MATCH (n:${label}) WHERE ${where} DETACH DELETE n`, params);
  }

  // ---- links -------------------------------------------------------------------

  /** Links two things, or changes the link there already is. Whether both were there to be linked. */
  link(kind: LinkLabel, from: number, to: number, props: Record<string, Value> = {}): boolean {
    const [a, b] = betweenOf(kind);
    return (
      this.change(
        [kind],
        `MATCH (a:${a} {id: $from_id}), (b:${b} {id: $to_id}) MERGE (a)-[r:${kind}]->(b) ${Object.keys(props).length > 0 ? `SET ${setters("r", props)}` : ""} RETURN 1 AS made`,
        { ...props, from_id: from, to_id: to },
      ) > 0
    );
  }

  /** Links two things once more, beside any link there already is. */
  linkAgain(kind: LinkLabel, from: number, to: number, props: Record<string, Value> = {}): boolean {
    const [a, b] = betweenOf(kind);
    const all = Object.keys(props);
    return (
      this.change(
        [kind],
        `MATCH (a:${a} {id: $from_id}), (b:${b} {id: $to_id}) CREATE (a)-[r:${kind}${all.length > 0 ? ` {${all.map((k) => `${k}: $${k}`).join(", ")}}` : ""}]->(b) RETURN 1 AS made`,
        { ...props, from_id: from, to_id: to },
      ) > 0
    );
  }

  /** Takes away the links of one kind from a thing, to a thing, or between the two. */
  unlink(kind: LinkLabel, from: number | null, to: number | null): void {
    const [a, b] = betweenOf(kind);
    const params: Params = {};
    if (from !== null) params.from_id = from;
    if (to !== null) params.to_id = to;
    this.wrote(kind);
    this.ask(`MATCH (a:${a}${from === null ? "" : " {id: $from_id}"})-[r:${kind}]->(b:${b}${to === null ? "" : " {id: $to_id}"}) DELETE r`, params);
  }

  // ---- all or nothing -----------------------------------------------------------

  /** Runs `fn` so that either all of its writes happen or none do. */
  transaction<T>(fn: () => T): T {
    // Already inside one: join it.
    if (this.depth > 0) return fn();
    this.ask("BEGIN TRANSACTION", {});
    this.depth++;
    try {
      const result = fn();
      this.ask("COMMIT", {});
      return result;
    } catch (err) {
      try {
        this.ask("ROLLBACK", {});
      } catch {
        // Some errors take the transaction back by themselves, and then there is none left to take back.
      }
      // What was written is gone again: so are its numbers, and anything worked out meanwhile is stale.
      this.taken++;
      this.last.clear();
      this.wrote();
      for (const label of [...Object.keys(NODES), ...Object.keys(LINKS)]) this.wrote(label as Label | LinkLabel);
      throw err;
    } finally {
      this.depth--;
    }
  }

  /** A number that is different after anything was written or taken back: anything at all, or only these kinds. */
  version(...of: (Label | LinkLabel)[]): number {
    return of.length === 0 ? this.writes : of.reduce((sum, l) => sum + (this.stamps.get(l) ?? 0), 0);
  }

  /** How often something written was taken back again. Whoever keeps a copy of what is written must read it anew when this changes. */
  takenBack(): number {
    return this.taken;
  }

  /** Everything saved is in the one file, with nothing left beside it. */
  settle(): void {
    this.ask("CHECKPOINT", {});
  }

  close(): void {
    if (this.closed) return;
    this.depth = 0;
    this.rest();
    this.closed = true;
  }
}
