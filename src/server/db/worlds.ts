// The worlds folder: one file per world. A world can be backed up by copying
// its file, and restored by dropping the file back into this folder.

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WorldInput, WorldSummary } from "../../shared/types.ts";
import { failures } from "../ai/failures.ts";
import { now, openAsIs } from "./sqlite.ts";
import { seedStarterWorld } from "./starter.ts";
import { WorldDb } from "./worlddb.ts";

/** A backup that can't be used, said in plain words. */
export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

const SQLITE_HEADER = "SQLite format 3\u0000";

const WORLD_ID = /^[a-z0-9][a-z0-9-]{0,80}$/;

function slug(name: string): string {
  const s = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return s || "world";
}

export class Worlds {
  private readonly dir: string;
  private readonly open = new Map<string, WorldDb>();

  constructor(dir: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
  }

  private path(id: string): string {
    return join(this.dir, `${id}.db`);
  }

  ids(): string[] {
    return readdirSync(this.dir)
      .filter((f) => f.endsWith(".db"))
      .map((f) => f.slice(0, -3))
      .filter((id) => WORLD_ID.test(id))
      .sort();
  }

  get(id: string): WorldDb | undefined {
    if (!WORLD_ID.test(id)) return undefined;
    const cached = this.open.get(id);
    if (cached) return cached;
    if (!existsSync(this.path(id))) return undefined;
    const world = new WorldDb(id, this.path(id));
    // A reply that was mid-way when the app last closed can never finish.
    world.failInterruptedVariants(failures.interrupted());
    world.memory.failInterruptedRuns(failures.notesInterrupted());
    this.open.set(id, world);
    return world;
  }

  /**
   * Make a world. `starter` puts Tallow Row in it, as it always did; `seed`
   * puts in whatever it is handed, inside the same save, so a world whose
   * seeding fails is not left behind half made.
   */
  create(input: WorldInput, opts: { starter?: boolean; seed?: (world: WorldDb) => void } = {}): WorldDb {
    let id = `${slug(input.name)}-${randomBytes(2).toString("hex")}`;
    while (existsSync(this.path(id))) id = `${slug(input.name)}-${randomBytes(3).toString("hex")}`;
    const world = new WorldDb(id, this.path(id));
    try {
      world.db.transaction(() => {
        world.setMeta("id", id);
        world.setMeta("created_at", now());
        world.setWorldInput(input);
        if (opts.starter) seedStarterWorld(world);
        opts.seed?.(world);
      });
    } catch (err) {
      // Nothing was saved, but the empty file is there: take it away again.
      world.close();
      rmSync(this.path(id), { force: true });
      throw err;
    }
    this.open.set(id, world);
    return world;
  }

  summaries(): WorldSummary[] {
    const out: WorldSummary[] = [];
    for (const id of this.ids()) {
      const world = this.get(id);
      if (!world) continue;
      const stories = world.listStories();
      const last = stories
        .map((s) => s.lastPlayedAt ?? s.createdAt)
        .sort()
        .at(-1);
      const meta = world.getWorldInput();
      out.push({
        id,
        name: meta.name || id,
        premise: meta.premise,
        storyCount: stories.length,
        peopleCount: world.listPeople().length,
        lastPlayedAt: last ?? null,
      });
    }
    return out;
  }

  /**
   * A world as one file: everything in it, tidied and safe to copy even while
   * the world is being played. AI keys are not in it; they never leave app.db.
   */
  backup(id: string): { name: string; bytes: Uint8Array } | undefined {
    const world = this.get(id);
    if (!world) return undefined;
    const dir = mkdtempSync(join(tmpdir(), "cerberus-backup-"));
    try {
      const file = join(dir, "world.db");
      world.db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
      const day = new Date().toISOString().slice(0, 10);
      return { name: `${id}-${day}.cerberus.db`, bytes: readFileSync(file) };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  /** Bring a backup in as a new world. The file is checked before it is trusted. */
  restore(bytes: Uint8Array): WorldDb {
    if (bytes.length < 100 || Buffer.from(bytes.subarray(0, 16)).toString("latin1") !== SQLITE_HEADER) {
      throw new BackupError("That file is not a Cerberus world backup.");
    }
    const incoming = join(this.dir, `incoming-${randomBytes(4).toString("hex")}.tmp`);
    writeFileSync(incoming, bytes);
    let id = "";
    try {
      // Look before adopting it: is it whole, and is it a world?
      const probe = openAsIs(incoming);
      let name = "";
      try {
        const check = probe.get<{ integrity_check: string }>("PRAGMA integrity_check");
        if (check?.integrity_check !== "ok") throw new BackupError("That backup file is damaged and can't be restored.");
        const tables = new Set(probe.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map((t) => t.name));
        for (const needed of ["meta", "people", "stories", "messages"]) {
          if (!tables.has(needed)) throw new BackupError("That file is not a Cerberus world backup.");
        }
        name = probe.get<{ value: string }>("SELECT value FROM meta WHERE key = 'name'")?.value ?? "";
      } finally {
        probe.close();
      }
      id = `${slug(name)}-${randomBytes(2).toString("hex")}`;
      while (existsSync(this.path(id))) id = `${slug(name)}-${randomBytes(3).toString("hex")}`;
      renameSync(incoming, this.path(id));
    } catch (err) {
      rmSync(incoming, { force: true });
      if (err instanceof BackupError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      throw new BackupError(`That file couldn't be read as a Cerberus world backup: ${message}`);
    }
    try {
      const world = new WorldDb(id, this.path(id));
      world.setMeta("id", id);
      world.failInterruptedVariants(failures.interrupted());
      world.memory.failInterruptedRuns(failures.notesInterrupted());
      this.open.set(id, world);
      return world;
    } catch (err) {
      rmSync(this.path(id), { force: true });
      const message = err instanceof Error ? err.message : String(err);
      throw new BackupError(
        /newer version/.test(message)
          ? "That backup was made by a newer version of Cerberus. Update Cerberus, then restore it."
          : `That backup couldn't be opened: ${message}`,
      );
    }
  }

  closeAll(): void {
    for (const w of this.open.values()) w.close();
    this.open.clear();
  }
}
