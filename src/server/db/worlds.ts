// The worlds folder: one file per world. A world can be backed up by copying
// its file, and restored by dropping the copy back into this folder. The file
// "Save a backup" gives is not such a copy (backupfile.ts): it comes back
// through "Restore a backup", which takes either.

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DeletedWorld, WorldInput, WorldSummary } from "../../shared/types.ts";
import { failures } from "../ai/failures.ts";
import { backupKind, unwrapBackup, wrapBackup } from "./backupfile.ts";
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

/**
 * Move a file that was open a moment ago. Windows can hold on to a file for an
 * instant after it is closed (a virus checker looking at it, most often), so a
 * refusal is tried again a few times before it is believed.
 */
function moveFile(from: string, to: string): void {
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (attempt >= 4 || (code !== "EBUSY" && code !== "EPERM" && code !== "EACCES")) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60);
    }
  }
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
        restoredAt: world.getMeta("restored_at") || null,
      });
    }
    return out;
  }

  /**
   * A world as one file: everything in it, tidied and safe to copy even while
   * the world is being played. AI keys are not in it; they never leave app.db.
   * It is wrapped, so it can only be read by restoring it.
   */
  backup(id: string): { name: string; bytes: Uint8Array } | undefined {
    const world = this.get(id);
    if (!world) return undefined;
    const dir = mkdtempSync(join(tmpdir(), "cerberus-backup-"));
    try {
      const file = join(dir, "world.db");
      world.db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
      const day = new Date().toISOString().slice(0, 10);
      return { name: `${id}-${day}.cerberus`, bytes: wrapBackup(readFileSync(file)) };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  /**
   * Bring a backup in as a new world: one that "Save a backup" gave, now or
   * before backups were wrapped, or a plain copy of a world's file. The file
   * is checked before it is trusted.
   */
  restore(file: Uint8Array): WorldDb {
    if (backupKind(file) === "newer") {
      throw new BackupError("That backup was made by a newer version of Cerberus. Update Cerberus, then restore it.");
    }
    const bytes = unwrapBackup(file);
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
      // The copy and the world it was saved from share a name; this tells them apart.
      world.setMeta("restored_at", new Date().toISOString());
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

  // ---- deleting a world, and putting it back ---------------------------------
  //
  // A deleted world is not destroyed. Its file is moved into a folder beside the
  // others, where nothing lists it or opens it, and it stays there, whole, until
  // it is put back or deleted for good. Only deleting it for good removes anything.

  private get deletedDir(): string {
    return join(this.dir, "deleted");
  }

  private deletedPath(id: string): string {
    return join(this.deletedDir, `${id}.db`);
  }

  /** Whether a world of this name was deleted and is waiting to be put back. */
  isDeleted(id: string): boolean {
    return WORLD_ID.test(id) && existsSync(this.deletedPath(id));
  }

  /** Take a world off the list. Says whether there was such a world. */
  delete(id: string): boolean {
    const world = this.get(id);
    if (!world) return false;
    world.setMeta("deleted_at", now());
    // The file has to be closed before it can be moved, on Windows above all.
    world.close();
    this.open.delete(id);
    mkdirSync(this.deletedDir, { recursive: true });
    try {
      // One of the same name can only be left over from a copy made by hand. The newer one wins.
      rmSync(this.deletedPath(id), { force: true });
      moveFile(this.path(id), this.deletedPath(id));
    } catch (err) {
      // It could not be moved, so it was not deleted: it is still a world like any other.
      this.get(id)?.setMeta("deleted_at", "");
      const why = err instanceof Error ? err.message : String(err);
      throw new BackupError(`The world's file could not be moved just now, so nothing was deleted. Try again in a moment. (${why})`);
    }
    return true;
  }

  /** The worlds that were deleted and can still be put back, the latest first. */
  deleted(): DeletedWorld[] {
    if (!existsSync(this.deletedDir)) return [];
    const out: DeletedWorld[] = [];
    for (const file of readdirSync(this.deletedDir)) {
      if (!file.endsWith(".db")) continue;
      const id = file.slice(0, -3);
      if (!WORLD_ID.test(id)) continue;
      let name = id;
      let deletedAt = "";
      try {
        deletedAt = statSync(this.deletedPath(id)).mtime.toISOString();
        const probe = openAsIs(this.deletedPath(id));
        try {
          const meta = (key: string): string => probe.get<{ value: string }>("SELECT value FROM meta WHERE key = ?", key)?.value ?? "";
          name = meta("name") || id;
          deletedAt = meta("deleted_at") || deletedAt;
        } finally {
          probe.close();
        }
      } catch {
        // A file that can't be read is still listed, by its file name, so it can be dealt with.
      }
      out.push({ id, name, deletedAt });
    }
    return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  /** Put a deleted world back on the list, as it was. Nothing when there is no such deleted world. */
  putBack(id: string): WorldDb | undefined {
    if (!WORLD_ID.test(id) || !existsSync(this.deletedPath(id))) return undefined;
    if (existsSync(this.path(id))) throw new BackupError("A world with the same file name is already on the list, so this one can't be put back beside it.");
    moveFile(this.deletedPath(id), this.path(id));
    const world = this.get(id);
    world?.setMeta("deleted_at", "");
    return world;
  }

  /** Destroy a deleted world's file. This is the one step that can't be taken back. Says whether there was one. */
  deleteForGood(id: string): boolean {
    if (!WORLD_ID.test(id) || !existsSync(this.deletedPath(id))) return false;
    rmSync(this.deletedPath(id), { force: true });
    rmSync(`${this.deletedPath(id)}-journal`, { force: true });
    return true;
  }

  closeAll(): void {
    for (const w of this.open.values()) w.close();
    this.open.clear();
  }
}
