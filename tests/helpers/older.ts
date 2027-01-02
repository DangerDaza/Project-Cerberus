// Makes the world file an older Cerberus wrote, so a test can open it with this one.
// Before the graph a world was one SQLite file: writeOldFile makes one of a world,
// and asWrittenBy takes it further back.

import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { recordsOf } from "../../src/server/db/moveover.ts";
import { OLD_LORE_LINKS, OLD_TABLES, WORLD_MIGRATIONS } from "../../src/server/db/oldworld.ts";
import type { WorldDb } from "../../src/server/db/worlddb.ts";

/** Writes a world as the last Cerberus before the graph kept it. */
export function writeOldFile(world: WorldDb, file: string): void {
  const db = new DatabaseSync(file);
  for (const m of WORLD_MIGRATIONS) db.exec(m.up);
  db.exec(`PRAGMA user_version = ${WORLD_MIGRATIONS.length}; PRAGMA foreign_keys = OFF; BEGIN`);
  const insert = (table: string, row: Record<string, unknown>): void => {
    const names = Object.keys(row);
    // The tables made only when they were first needed.
    db.exec(`CREATE TABLE IF NOT EXISTS ${table} (${names.map((n) => (n === "id" ? "id INTEGER PRIMARY KEY" : n)).join(", ")})`);
    db.prepare(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`).run(...(Object.values(row) as SQLInputValue[]));
  };
  const stamps = new Map<number, string>();
  for (const r of recordsOf(world.db)) {
    // Places inside places came with the graph.
    if ("link" in r && r.link === "INSIDE") continue;
    if ("link" in r && (r.link === "FOR_STORY" || r.link === "FOR_PERSON")) {
      insert(OLD_LORE_LINKS, { book_id: r.from, kind: r.link === "FOR_STORY" ? "story" : "person", ref_id: r.to });
      continue;
    }
    const [table, old] = Object.entries(OLD_TABLES).find(([, o]) => ("thing" in r ? "thing" in o.to && o.to.thing === r.thing : "link" in o.to && o.to.link === r.link))!;
    const was = Object.fromEntries(Object.entries(old.names ?? {}).flatMap(([before, now]) => (now === null ? [] : [[now, before]])));
    const row: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(r.is)) row[was[name] ?? name] = value;
    if ("link" in r && "link" in old.to) {
      row[old.to.from] = r.from;
      row[old.to.to] = r.to;
      if (old.ord) {
        row.rowid = row.ord;
        delete row.ord;
      }
    }
    for (const bytes of ["bytes", "numbers"]) if (bytes in row) row[bytes] = Buffer.from(row[bytes] as string, "base64");
    if (table === "people") {
      stamps.set(row.id as number, row.picture as string);
      delete row.picture;
    }
    if (table === "person_pictures") row.stamp = stamps.get(row.person_id as number)!;
    if (table === "lore_books") {
      if (row.for_world === 1) insert(OLD_LORE_LINKS, { book_id: row.id, kind: "world", ref_id: 0 });
      delete row.for_world;
    }
    if (table === "places") {
      delete row.size;
      delete row.formerly;
      delete row.found_in;
    }
    if (table === "meta" && row.key === "layout") continue;
    insert(table, row);
  }
  db.exec("COMMIT");
  db.close();
}

/**
 * Turns a world file into what a Cerberus that knew only the first `count`
 * upgrades would have written: nothing in it that came later, and that many
 * upgrades on record. What came later is worked out from the upgrades
 * themselves, so this keeps working as more are added.
 */
export function asWrittenBy(file: string, count: number): void {
  type Thing = { type: string; name: string };
  const things = (db: DatabaseSync): Thing[] =>
    db.prepare("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").all() as unknown as Thing[];
  const columns = (db: DatabaseSync, table: string): string[] =>
    (db.prepare(`PRAGMA table_info("${table}")`).all() as unknown as { name: string }[]).map((c) => c.name);

  const then = new DatabaseSync(":memory:");
  for (const m of WORLD_MIGRATIONS.slice(0, count)) then.exec(m.up);
  const known = new Set(things(then).map((o) => `${o.type} ${o.name}`));

  const older = new DatabaseSync(file);
  older.exec("PRAGMA foreign_keys = OFF");
  for (const type of ["view", "trigger", "index", "table"]) {
    for (const o of things(older)) {
      if (o.type === type && !known.has(`${o.type} ${o.name}`)) older.exec(`DROP ${type.toUpperCase()} IF EXISTS "${o.name}"`);
    }
  }
  for (const o of things(then)) {
    if (o.type !== "table") continue;
    const had = new Set(columns(then, o.name));
    for (const c of columns(older, o.name)) if (!had.has(c)) older.exec(`ALTER TABLE "${o.name}" DROP COLUMN "${c}"`);
  }
  older.exec(`PRAGMA user_version = ${count}`);
  then.close();
  older.close();
}
