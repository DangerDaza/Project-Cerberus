// A whole world in or out, as a row of records: every thing in it, then every
// link between them. Three things are made of it:
//
//   - A backup. It does not depend on the graph database: it is lines of text
//     (wrapped by backupfile.ts), so whatever keeps the worlds later can read it.
//   - Bringing a backup back.
//   - Bringing over a world from before the graph, when a world was one SQLite
//     file (oldworld.ts). That file is copied first and only the copy is ever
//     opened, so the file itself stays exactly as it was.
//
// A world that comes in is read back and compared with what it came from before
// anyone is given it. One that differs anywhere is refused, not half kept.

import { createHash, type Hash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { all, type Graph, type Value } from "./graph.ts";
import { LINKS, NODES, type Column, type Label, type LinkLabel } from "./graphschema.ts";
import { openWorldGraph, WORLD_LAYOUT } from "./graphworld.ts";
import { OLD_LORE_LINKS, OLD_TABLES, WORLD_MIGRATIONS } from "./oldworld.ts";
import { openDb, type Db } from "./sqlite.ts";
import { toText } from "./worlddb.ts";

type Row = Record<string, Value>;
export type WorldRecord = { thing: Label; is: Row } | { link: LinkLabel; from: number; to: number; is: Row };

/** A world that cannot be brought in. The message says why, in plain words. */
export class MoveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoveError";
  }
}

const LABELS = Object.keys(NODES) as Label[];
const LINK_LABELS = Object.keys(LINKS) as LinkLabel[];
const columnsOf = (r: WorldRecord): Record<string, Column> => ("thing" in r ? NODES[r.thing] : LINKS[r.link].columns);
const keyOf = (label: Label): string => Object.keys(NODES[label])[0]!;

// ---- out of a graph -------------------------------------------------------------

/** How many things are read at once. A long story's replies carry a lot of text. */
const AT_ONCE = 500;

export function* recordsOf(graph: Graph): Generator<WorldRecord> {
  for (const thing of LABELS) {
    const key = keyOf(thing);
    let last: Value = null;
    for (;;) {
      const rows: Row[] = graph.all<Row>(
        `MATCH (n:${thing}) ${last === null ? "" : `WHERE n.${key} > $last`} RETURN ${all("n", thing)} ORDER BY ${key} LIMIT ${AT_ONCE}`,
        last === null ? {} : { last },
      );
      for (const is of rows) yield { thing, is };
      if (rows.length < AT_ONCE) break;
      last = rows.at(-1)![key]!;
    }
  }
  for (const link of LINK_LABELS) {
    const [a, b] = LINKS[link].between;
    const names = Object.keys(LINKS[link].columns);
    const wanted = names.map((n) => `, r.${n} AS ${n}`).join("");
    for (const row of graph.all<Row & { from_id: number; to_id: number }>(
      `MATCH (a:${a})-[r:${link}]->(b:${b}) RETURN a.id AS from_id, b.id AS to_id${wanted} ORDER BY ${["from_id", "to_id", ...(names.includes("ord") ? ["ord"] : [])].join(", ")}`,
    )) {
      const { from_id, to_id, ...is } = row;
      yield { link, from: from_id, to: to_id, is };
    }
  }
}

// ---- into a graph ---------------------------------------------------------------

/** Adds up a world so that two can be compared: the same records give the same sum, in whatever order they come. */
class Sum {
  private readonly parts = new Map<string, { count: number; sum: Buffer }>();

  add(r: WorldRecord): void {
    // What a record does not say is what it starts as, so that an older world and a newer one can be compared.
    const is = Object.entries(columnsOf(r)).map(([name, c]) => r.is[name] ?? c.start);
    const what = "thing" in r ? r.thing : r.link;
    const hash: Hash = createHash("sha256").update(JSON.stringify("thing" in r ? is : [r.from, r.to, ...is]));
    const one = hash.digest();
    let part = this.parts.get(what);
    if (!part) this.parts.set(what, (part = { count: 0, sum: Buffer.alloc(one.length) }));
    part.count++;
    let carry = 0;
    for (let i = 0; i < one.length; i++) {
      carry += part.sum[i]! + one[i]!;
      part.sum[i] = carry & 255;
      carry >>= 8;
    }
  }

  /** Every kind whose records are not the same in both, with how many each has. */
  differs(other: Sum): string[] {
    return [...new Set([...this.parts.keys(), ...other.parts.keys()])].flatMap((what) => {
      const a = this.parts.get(what);
      const b = other.parts.get(what);
      return a && b && a.count === b.count && a.sum.equals(b.sum) ? [] : [`${what} (${a?.count ?? 0}, came in as ${b?.count ?? 0})`];
    });
  }
}

/** Saved this many records at a time. What is being filled is a file nobody else has yet, so a stop halfway loses nothing. */
const SAVE_EVERY = 2000;

/** Puts a world into an empty graph, then reads it back to see that all of it arrived. */
function fill(graph: Graph, records: Iterable<WorldRecord>): void {
  // The graph begins with a line of its own, about how it is laid out. What comes in says it again.
  graph.removeWhere("Meta", "true");
  const sent = new Sum();
  const waiting: WorldRecord[] = [];
  const save = (): void => {
    graph.transaction(() => {
      for (const r of waiting) {
        if ("thing" in r) graph.insert(r.thing, r.is);
        else if (!graph.linkAgain(r.link, r.from, r.to, r.is)) throw new MoveError(`A ${r.link} link joins something that is not in the world (${r.from} to ${r.to}).`);
      }
    });
    waiting.length = 0;
  };
  for (const r of records) {
    sent.add(r);
    waiting.push(r);
    if (waiting.length >= SAVE_EVERY) save();
  }
  save();
  graph.settle();
  const arrived = new Sum();
  for (const r of recordsOf(graph)) arrived.add(r);
  const wrong = sent.differs(arrived);
  if (wrong.length > 0) throw new MoveError(`Not everything arrived as it was: ${wrong.join(", ")}.`);
}

/** Makes the file at `path` a world with these records in it. Leaves nothing behind when it cannot. */
function make(path: string, records: () => Iterable<WorldRecord>): void {
  const graph = openWorldGraph(path);
  try {
    fill(graph, records());
    graph.run(["Meta"], "MERGE (n:Meta {key: 'layout'}) SET n.value = $value", { value: String(WORLD_LAYOUT) });
    graph.settle();
    graph.close();
  } catch (err) {
    graph.close();
    removeWorldFile(path);
    throw err;
  }
}

/** What may lie beside a world's file: what was saved last and not yet put in its place, and a copy made while that is done. */
export const BESIDE = [".wal", ".shadow", ".tmp", ".wal.checkpoint"];

export function removeWorldFile(path: string): void {
  for (const end of ["", ...BESIDE]) rmSync(`${path}${end}`, { force: true });
}

// ---- backups --------------------------------------------------------------------

const FIRST = "cerberus-world";

/** A world as lines of text: what it is, every record, and last how many there were. */
export function writeOut(graph: Graph): Uint8Array {
  const pieces: Buffer[] = [Buffer.from(`${JSON.stringify({ [FIRST]: WORLD_LAYOUT })}\n`)];
  let count = 0;
  for (const r of recordsOf(graph)) {
    pieces.push(Buffer.from(`${JSON.stringify(r)}\n`));
    count++;
  }
  pieces.push(Buffer.from(`${JSON.stringify({ end: count })}\n`));
  return Buffer.concat(pieces);
}

export const isWrittenOut = (bytes: Uint8Array): boolean => Buffer.from(bytes.subarray(0, FIRST.length + 4)).toString("latin1") === `{"${FIRST}":`;

function* linesOf(bytes: Uint8Array): Generator<Record<string, unknown>> {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 0; at < buffer.length; ) {
    const end = buffer.indexOf(10, at);
    const text = buffer.toString("utf8", at, end < 0 ? buffer.length : end);
    try {
      yield JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new MoveError("damaged");
    }
    at = end < 0 ? buffer.length : end + 1;
  }
}

function* recordsWritten(bytes: Uint8Array): Generator<WorldRecord> {
  let count = -1;
  for (const line of linesOf(bytes)) {
    if (count < 0) {
      if (Number(line[FIRST]) > WORLD_LAYOUT) throw new MoveError("newer version");
      count = 0;
      continue;
    }
    if (typeof line.end === "number") {
      if (line.end !== count) throw new MoveError("damaged");
      return;
    }
    const r = line as unknown as WorldRecord;
    if (!("thing" in r ? r.thing in NODES : r.link in LINKS)) throw new MoveError("newer version");
    if (Object.keys(r.is).some((name) => !(name in columnsOf(r)))) throw new MoveError("newer version");
    count++;
    yield r;
  }
  // The last line is missing: the file was cut short.
  throw new MoveError("damaged");
}

/** Makes a world of a backup. */
export function bringBack(bytes: Uint8Array, path: string): void {
  make(path, () => recordsWritten(bytes));
}

// ---- worlds from before the graph -------------------------------------------------

/** One row of an old table under the names the graph has for it. */
function renamed(table: string, row: Record<string, unknown>, names: Record<string, string | null> | undefined, known: Record<string, Column>, except: readonly string[]): Row {
  const is: Row = {};
  for (const [column, value] of Object.entries(row)) {
    const name = names && column in names ? names[column]! : column;
    if (name === null || except.includes(column)) continue;
    // Something this Cerberus has never heard of must not be dropped without a word.
    if (!(name in known)) throw new MoveError(`This version of Cerberus does not know "${column}" of "${table}".`);
    is[name] = value instanceof Uint8Array ? toText(value) : (value as Value);
  }
  return is;
}

function* recordsOfOld(db: Db): Generator<WorldRecord> {
  const tables = new Set(db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").map((t) => t.name));
  for (const t of tables) if (!(t in OLD_TABLES) && t !== OLD_LORE_LINKS) throw new MoveError(`This version of Cerberus does not know "${t}".`);
  const has = (t: string): boolean => tables.has(t);
  const linked = (table: string, id: unknown): boolean => db.get(`SELECT 1 FROM ${table} WHERE id = ?`, id as number) !== undefined;

  const peopleStamps = new Map(db.all<{ person_id: number; stamp: string }>("SELECT person_id, stamp FROM person_pictures").map((p) => [p.person_id, p.stamp]));
  const books = new Set(has(OLD_LORE_LINKS) ? db.all<{ book_id: number }>(`SELECT book_id FROM ${OLD_LORE_LINKS} WHERE kind = 'world'`).map((l) => l.book_id) : []);

  for (const [table, old] of Object.entries(OLD_TABLES)) {
    if (!has(table) || !("thing" in old.to)) continue;
    const label = old.to.thing;
    const known: Record<string, Column> = NODES[label];
    // One row at a time: a reply's request can be long, and there can be thousands.
    const inOrder = db.all<{ at: number }>(`SELECT rowid AS at FROM ${table} ORDER BY rowid`);
    for (const { at } of inOrder) {
      const is = renamed(table, db.get<Record<string, unknown>>(`SELECT * FROM ${table} WHERE rowid = ?`, at)!, old.names, known, []);
      if (label === "Person") is.picture = peopleStamps.get(is.id as number) ?? "";
      if (label === "LoreBook") is.for_world = books.has(is.id as number) ? 1 : 0;
      if (label === "Meta" && is.key === "layout") continue;
      yield { thing: label, is };
    }
  }
  for (const [table, old] of Object.entries(OLD_TABLES)) {
    if (!has(table) || !("link" in old.to)) continue;
    const { link, from, to } = old.to;
    for (const { at, ...row } of db.all<Record<string, unknown> & { at: number }>(`SELECT rowid AS at, * FROM ${table} ORDER BY rowid`)) {
      const is = renamed(table, row, old.names, LINKS[link].columns, [from, to]);
      if (old.ord) is.ord = at;
      yield { link, from: row[from] as number, to: row[to] as number, is };
    }
  }
  if (!has(OLD_LORE_LINKS)) return;
  for (const l of db.all<{ book_id: number; kind: string; ref_id: number }>(`SELECT book_id, kind, ref_id FROM ${OLD_LORE_LINKS} WHERE kind <> 'world' ORDER BY rowid`)) {
    // Nothing used to keep these from pointing at something long gone, and such a one meant nothing.
    if (!linked("lore_books", l.book_id) || !linked(l.kind === "story" ? "stories" : "people", l.ref_id)) continue;
    yield { link: l.kind === "story" ? "FOR_STORY" : "FOR_PERSON", from: l.book_id, to: l.ref_id, is: {} };
  }
}

/**
 * Makes a world of a file from before the graph. The file is only ever copied:
 * opening it, even to look, could finish a save that was cut off, and it is to
 * stay as it is.
 */
export function bringOver(oldFile: string, path: string): void {
  const dir = mkdtempSync(join(tmpdir(), "cerberus-old-"));
  try {
    const copy = join(dir, "world.db");
    copyFileSync(oldFile, copy);
    // A save that was cut off is undone from this, and only when it lies beside the copy too.
    for (const end of ["-journal", "-wal"]) if (existsSync(`${oldFile}${end}`)) copyFileSync(`${oldFile}${end}`, `${copy}${end}`);
    const db = openDb(copy, WORLD_MIGRATIONS);
    try {
      const check = db.get<{ integrity_check: string }>("PRAGMA integrity_check");
      if (check?.integrity_check !== "ok") throw new MoveError("damaged");
      make(path, () => recordsOfOld(db));
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
