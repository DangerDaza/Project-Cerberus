// The one place that touches the SQLite driver. Everything else goes through
// `Db`, so the driver can be swapped without touching the rest of the app.
// Node's built-in module is a release candidate from Node 25.7 and still marked
// experimental on Node 22 and 24; see docs/decisions.md.

import { DatabaseSync, type StatementSync, type SQLInputValue } from "node:sqlite";

export type Param = string | number | bigint | null | Uint8Array;

export interface Db {
  exec(sql: string): void;
  run(sql: string, ...params: Param[]): { changes: number; lastId: number };
  get<T>(sql: string, ...params: Param[]): T | undefined;
  all<T>(sql: string, ...params: Param[]): T[];
  /** Runs `fn` so that either all of its writes happen or none do. */
  transaction<T>(fn: () => T): T;
  /**
   * A number that is different after anything this connection wrote or took
   * back. Something worked out from the database can be kept for as long as
   * this stays the same.
   */
  version(): number;
  close(): void;
}

export interface Migration {
  /** Migrations run in order; a database remembers how many it has had. */
  up: string;
}

class NodeSqliteDb implements Db {
  private readonly db: DatabaseSync;
  private readonly statements = new Map<string, StatementSync>();
  private depth = 0;
  private writes = 0;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    // One file per world: keep the plain rollback journal so a world at rest
    // is a single file that can be copied as a backup.
    // trusted_schema is off because a world file can come from someone else
    // (a restored backup): views and triggers inside it get no special powers.
    this.db.exec("PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON; PRAGMA trusted_schema = OFF;");
  }

  private prepare(sql: string): StatementSync {
    let s = this.statements.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this.statements.set(sql, s);
    }
    return s;
  }

  exec(sql: string): void {
    this.writes++;
    this.db.exec(sql);
  }

  run(sql: string, ...params: Param[]): { changes: number; lastId: number } {
    this.writes++;
    const r = this.prepare(sql).run(...(params as SQLInputValue[]));
    return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
  }

  get<T>(sql: string, ...params: Param[]): T | undefined {
    return this.prepare(sql).get(...(params as SQLInputValue[])) as T | undefined;
  }

  all<T>(sql: string, ...params: Param[]): T[] {
    return this.prepare(sql).all(...(params as SQLInputValue[])) as T[];
  }

  transaction<T>(fn: () => T): T {
    if (this.depth > 0) {
      // Already inside a transaction: join it.
      return fn();
    }
    this.db.exec("BEGIN IMMEDIATE");
    this.depth++;
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      // What was written is gone again, so anything worked out meanwhile is stale.
      this.writes++;
      throw err;
    } finally {
      this.depth--;
    }
  }

  version(): number {
    return this.writes;
  }

  close(): void {
    this.statements.clear();
    this.db.close();
  }
}

/** Open a database file as it is, without bringing it up to date. For looking before trusting. */
export function openAsIs(path: string): Db {
  return new NodeSqliteDb(path);
}

/** Open a database file (or ":memory:") and bring it up to date. */
export function openDb(path: string, migrations: readonly Migration[]): Db {
  const db = new NodeSqliteDb(path);
  const current = db.get<{ user_version: number }>("PRAGMA user_version")?.user_version ?? 0;
  if (current > migrations.length) {
    db.close();
    throw new Error(
      `${path} was written by a newer version of Cerberus (data version ${current}, this app knows ${migrations.length}).`,
    );
  }
  for (let i = current; i < migrations.length; i++) {
    const m = migrations[i]!;
    db.transaction(() => {
      db.exec(m.up);
      db.exec(`PRAGMA user_version = ${i + 1}`);
    });
  }
  return db;
}

export function now(): string {
  return new Date().toISOString();
}
