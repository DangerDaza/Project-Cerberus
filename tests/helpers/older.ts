// Makes the world file an older Cerberus wrote, so a test can open it with this one.

import { DatabaseSync } from "node:sqlite";
import { WORLD_MIGRATIONS } from "../../src/server/db/worlddb.ts";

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
