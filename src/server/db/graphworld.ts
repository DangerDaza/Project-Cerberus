// Opens a world's graph and sees to it that it has everything graphschema.ts
// says a world has: all of it for a new world, and what came later for one
// saved by an earlier Cerberus.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Graph } from "./graph.ts";
import { LINKS, NODES, type Column, type Label } from "./graphschema.ts";

/**
 * Goes up by one when a world saved by this Cerberus could not be read rightly
 * by the one before it. Something merely added does not need it.
 */
export const WORLD_LAYOUT = 1;

const sql = (v: Column["start"]): string => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`);
const columns = (of: Record<string, Column>): string[] => Object.entries(of).map(([name, c]) => `${name} ${c.type}`);

/** The links' own columns, whichever kind it is. */
const linkColumns = (kind: keyof typeof LINKS): Record<string, Column> => LINKS[kind].columns;

function bringUpToDate(graph: Graph): void {
  const there = new Set(graph.all<{ name: string }>("CALL show_tables() RETURN name").map((t) => t.name));
  const missing = (table: string, of: Record<string, Column>): [string, Column][] => {
    const has = new Set(graph.all<{ name: string }>(`CALL table_info('${table}') RETURN name`).map((c) => c.name));
    return Object.entries(of).filter(([name]) => !has.has(name));
  };
  const add = (table: string, of: Record<string, Column>): void => {
    for (const [name, c] of missing(table, of)) graph.run([], `ALTER TABLE ${table} ADD ${name} ${c.type} DEFAULT ${sql(c.start)}`);
  };
  for (const [label, of] of Object.entries(NODES) as [Label, Record<string, Column>][]) {
    if (there.has(label)) add(label, of);
    else graph.run([], `CREATE NODE TABLE ${label} (${columns(of).join(", ")}, PRIMARY KEY (${Object.keys(of)[0]}))`);
  }
  for (const [kind, link] of Object.entries(LINKS) as [keyof typeof LINKS, (typeof LINKS)[keyof typeof LINKS]][]) {
    if (there.has(kind)) add(kind, linkColumns(kind));
    else graph.run([], `CREATE REL TABLE ${kind} (${[`FROM ${link.between[0]} TO ${link.between[1]}`, ...columns(linkColumns(kind))].join(", ")})`);
  }
}

/** An empty world as a file, made once and then copied: making every table anew for each world is slow. */
let empty: Buffer | undefined;
function emptyWorld(): Buffer {
  if (empty) return empty;
  const dir = mkdtempSync(join(tmpdir(), "cerberus-empty-"));
  try {
    const file = join(dir, "world.graph");
    const graph = new Graph(file);
    try {
      graph.transaction(() => bringUpToDate(graph));
      graph.settle();
    } finally {
      graph.close();
    }
    return (empty = readFileSync(file));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const LAYOUT = "layout";

/** Opens a world's graph, made new when there is none at `path`. */
export function openWorldGraph(path: string): Graph {
  const isNew = !existsSync(path);
  if (isNew) writeFileSync(path, emptyWorld());
  const graph = new Graph(path);
  try {
    if (!isNew) {
      const layout = Number(graph.get<{ value: string }>("MATCH (n:Meta {key: $key}) RETURN n.value AS value", { key: LAYOUT })?.value ?? WORLD_LAYOUT);
      if (layout > WORLD_LAYOUT) throw new Error(`${path} was written by a newer version of Cerberus (layout ${layout}, this app knows ${WORLD_LAYOUT}).`);
      bringUpToDate(graph);
    }
    graph.run(["Meta"], "MERGE (n:Meta {key: $key}) SET n.value = $value", { key: LAYOUT, value: String(WORLD_LAYOUT) });
    return graph;
  } catch (err) {
    graph.close();
    throw err;
  }
}
