// The worlds folder: one file per world. A world can be backed up by copying
// its file, and restored by dropping the copy back into this folder. The file
// "Save a backup" gives is not such a copy (backupfile.ts): it comes back
// through "Restore a backup", which takes either.
//
// Worlds used to be kept another way, one SQLite file each, in a folder of
// their own. Those are brought over once each, as copies, and the old folder
// is only ever read: an earlier Cerberus opened on the same data still finds
// its worlds there, as it left them.

import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { withoutEnemies } from "../../shared/enemies.ts";
import type { DeletedWorld, WorldInput, WorldSummary } from "../../shared/types.ts";
import { failures } from "../ai/failures.ts";
import { backupKind, unwrapBackup, wrapBackup } from "./backupfile.ts";
import { Graph } from "./graph.ts";
import { BESIDE, bringBack, bringOver, isWrittenOut, removeWorldFile, writeOut } from "./moveover.ts";
import { now } from "./sqlite.ts";
import { WorldDb } from "./worlddb.ts";

/** A backup that can't be used, said in plain words. */
export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BackupError";
  }
}

const SQLITE_HEADER = "SQLite format 3\u0000";
const GRAPH_HEADER = "LBUG";
/** What a world's file ends in, and what one ended in before the graph. */
const END = ".graph";
const OLD_END = ".db";
/** Which old worlds have been brought over, so that none is ever brought twice. */
const BROUGHT = "brought-over.json";

/** An old world as it was when it was brought over. */
interface Brought {
  size: number;
  changedAt: number;
  sha256: string;
  at: string;
}

/** Said on the front page when an old world could not be brought over. */
export interface NotBrought {
  id: string;
  why: string;
}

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

/** Moves a world that has just been closed, with anything that lies beside its file. */
function moveWorld(from: string, to: string): void {
  moveFile(from, to);
  for (const end of BESIDE) if (existsSync(`${from}${end}`)) moveFile(`${from}${end}`, `${to}${end}`);
}

export class Worlds {
  private readonly dir: string;
  private readonly open = new Map<string, WorldDb>();
  /** Old worlds that could not be brought over at this start, and why. */
  readonly notBrought: NotBrought[] = [];
  /** Why a world could not be opened, as the log was told, so that it is told once. */
  private readonly saidUnreadable = new Map<string, string>();

  /** `old` is the folder worlds were kept in before the graph, if there may be one. */
  constructor(dir: string, old?: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    if (old !== undefined && existsSync(old)) {
      this.bringOverAll(old, this.dir);
      if (existsSync(join(old, "deleted"))) this.bringOverAll(join(old, "deleted"), this.deletedDir);
    }
  }

  // ---- worlds from before the graph --------------------------------------------

  /**
   * Brings over every world of the old folder that has not been yet, and every
   * one that was played on in the old way since. What was brought before may
   * have been played on here too, so the newer one comes in beside it and
   * neither is written over. Nothing here stops a start: a world that cannot
   * come is said, and stays where it is.
   */
  private bringOverAll(old: string, into: string): void {
    const listed = join(into, BROUGHT);
    let brought: Record<string, Brought> = {};
    try {
      if (existsSync(listed)) brought = JSON.parse(readFileSync(listed, "utf8")) as Record<string, Brought>;
    } catch {
      // The list cannot be read. Every world that is here already is left alone below.
    }
    for (const file of readdirSync(old).sort()) {
      const id = file.slice(0, -OLD_END.length);
      if (!file.endsWith(OLD_END) || !WORLD_ID.test(id)) continue;
      const from = join(old, file);
      try {
        const { size, mtimeMs: changedAt } = statSync(from);
        const before = brought[id];
        if (before && before.size === size && before.changedAt === changedAt) continue;
        const sha256 = createHash("sha256").update(readFileSync(from)).digest("hex");
        if (before?.sha256 !== sha256) {
          const again = before !== undefined || existsSync(this.path(id)) || existsSync(this.deletedPath(id));
          const newId = again ? this.freeId(id.slice(0, 60)) : id;
          mkdirSync(into, { recursive: true });
          const incoming = this.incoming();
          bringOver(from, incoming);
          if (again) {
            const world = new WorldDb(newId, incoming);
            try {
              world.setMeta("id", newId);
              world.setMeta("name", `${world.getMeta("name") || id} (played on since)`);
            } finally {
              world.close();
            }
          }
          moveWorld(incoming, join(into, `${newId}${END}`));
          console.log(`A world from before the graph was brought over: ${newId}. The old file was only read.`);
        }
        brought[id] = { size, changedAt, sha256, at: now() };
        writeFileSync(`${listed}.new`, `${JSON.stringify(brought, null, 2)}\n`);
        moveFile(`${listed}.new`, listed);
      } catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        this.notBrought.push({ id, why });
        console.error(`The world ${id} could not be brought over and stays in the old folder as it was: ${why}`);
      }
    }
  }

  /** Where a world is made ready before it is one: nothing lists a file of this name. */
  private incoming(): string {
    return join(this.dir, `incoming-${randomBytes(4).toString("hex")}.tmp`);
  }

  private freeId(base: string): string {
    let id = `${base}-${randomBytes(2).toString("hex")}`;
    while (existsSync(this.path(id)) || existsSync(this.deletedPath(id))) id = `${base}-${randomBytes(3).toString("hex")}`;
    return id;
  }

  private path(id: string): string {
    return join(this.dir, `${id}${END}`);
  }

  ids(): string[] {
    return readdirSync(this.dir)
      .filter((f) => f.endsWith(END))
      .map((f) => f.slice(0, -END.length))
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
   * Make a world. `seed` puts in whatever it is handed, inside the same save,
   * so a world whose seeding fails is not left behind half made.
   */
  create(input: WorldInput, opts: { seed?: (world: WorldDb) => void } = {}): WorldDb {
    const id = this.freeId(slug(input.name));
    const world = new WorldDb(id, this.path(id));
    try {
      world.db.transaction(() => {
        world.setMeta("id", id);
        world.setMeta("created_at", now());
        world.setWorldInput(input);
        opts.seed?.(world);
      });
    } catch (err) {
      // Nothing was saved, but the empty file is there: take it away again.
      world.close();
      removeWorldFile(this.path(id));
      throw err;
    }
    this.open.set(id, world);
    return world;
  }

  summaries(): WorldSummary[] {
    return this.list().worlds;
  }

  /**
   * Every world, and apart from them the ids of those whose file can't be read.
   * One of those must not hide the others. It is tried again each time.
   */
  list(): { worlds: WorldSummary[]; unreadable: string[] } {
    const worlds: WorldSummary[] = [];
    const unreadable: string[] = [];
    for (const id of this.ids()) {
      try {
        const world = this.get(id);
        if (world) worlds.push(this.summary(id, world));
        this.saidUnreadable.delete(id);
      } catch (err) {
        unreadable.push(id);
        const why = err instanceof Error ? err.message : String(err);
        if (this.saidUnreadable.get(id) === why) continue;
        this.saidUnreadable.set(id, why);
        console.error(`The world ${id} could not be opened. Its files were left as they are: ${why}`);
      }
    }
    return { worlds, unreadable };
  }

  private summary(id: string, world: WorldDb): WorldSummary {
    const stories = world.listStories();
    const last = stories
      .map((s) => s.lastPlayedAt ?? s.createdAt)
      .sort()
      .at(-1);
    const meta = world.getWorldInput();
    return {
      id,
      name: meta.name || id,
      premise: meta.premise,
      storyCount: stories.length,
      peopleCount: withoutEnemies(world.listPeople()).length,
      lastPlayedAt: last ?? null,
      restoredAt: world.getMeta("restored_at") || null,
    };
  }

  /**
   * A world as one file: everything in it, written out as text (moveover.ts),
   * even while the world is being played. AI keys are not in it; they never leave the settings.
   * It is wrapped, so it can only be read by restoring it.
   */
  backup(id: string): { name: string; bytes: Uint8Array } | undefined {
    const world = this.get(id);
    if (!world) return undefined;
    const day = new Date().toISOString().slice(0, 10);
    return { name: `${id}-${day}.cerberus`, bytes: wrapBackup(writeOut(world.db)) };
  }

  /**
   * Bring a backup in as a new world: one that "Save a backup" gave, now or
   * before the graph, or a plain copy of a world's file, new or old. The file
   * is checked before it is trusted.
   */
  restore(file: Uint8Array): WorldDb {
    if (backupKind(file) === "newer") {
      throw new BackupError("That backup was made by a newer version of Cerberus. Update Cerberus, then restore it.");
    }
    const bytes = unwrapBackup(file);
    const starts = Buffer.from(bytes.subarray(0, 16)).toString("latin1");
    const incoming = this.incoming();
    let id = "";
    try {
      if (isWrittenOut(bytes)) bringBack(bytes, incoming);
      else if (starts === SQLITE_HEADER) {
        const old = `${incoming}.old`;
        try {
          writeFileSync(old, bytes);
          bringOver(old, incoming);
        } finally {
          rmSync(old, { force: true });
        }
      } else if (starts.startsWith(GRAPH_HEADER)) {
        // Read whole and written anew, which is the only sure way to see that nothing in it is missing.
        const plain = `${incoming}.plain`;
        try {
          writeFileSync(plain, bytes);
          const graph = new Graph(plain);
          try {
            bringBack(writeOut(graph), incoming);
          } finally {
            graph.close();
          }
        } finally {
          removeWorldFile(plain);
        }
      } else throw new BackupError("That file is not a Cerberus world backup.");
      const world = new WorldDb("incoming", incoming);
      try {
        id = this.freeId(slug(world.getMeta("name")));
        world.setMeta("id", id);
        // The copy and the world it was saved from share a name; this tells them apart.
        world.setMeta("restored_at", new Date().toISOString());
      } finally {
        world.close();
      }
      moveWorld(incoming, this.path(id));
    } catch (err) {
      removeWorldFile(incoming);
      if (err instanceof BackupError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      throw new BackupError(
        /newer version|does not know/.test(message)
          ? "That backup was made by a newer version of Cerberus. Update Cerberus, then restore it."
          : /^damaged|malformed|not a database/.test(message)
            ? "That backup file is damaged and can't be restored."
            : /no such table/.test(message)
              ? "That file is not a Cerberus world backup."
              : `That file couldn't be read as a Cerberus world backup: ${message}`,
      );
    }
    return this.get(id)!;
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
    return join(this.deletedDir, `${id}${END}`);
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
    world.db.settle();
    // The file has to be closed before it can be moved, on Windows above all.
    world.close();
    this.open.delete(id);
    mkdirSync(this.deletedDir, { recursive: true });
    try {
      // One of the same name can only be left over from a copy made by hand. The newer one wins.
      removeWorldFile(this.deletedPath(id));
      moveWorld(this.path(id), this.deletedPath(id));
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
      if (!file.endsWith(END)) continue;
      const id = file.slice(0, -END.length);
      if (!WORLD_ID.test(id)) continue;
      let name = id;
      let deletedAt = "";
      try {
        deletedAt = statSync(this.deletedPath(id)).mtime.toISOString();
        const probe = new Graph(this.deletedPath(id));
        try {
          const meta = (key: string): string => probe.get<{ value: string }>("MATCH (n:Meta {key: $key}) RETURN n.value AS value", { key })?.value ?? "";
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
    moveWorld(this.deletedPath(id), this.path(id));
    const world = this.get(id);
    world?.setMeta("deleted_at", "");
    return world;
  }

  /** Destroy a deleted world's file. This is the one step that can't be taken back. Says whether there was one. */
  deleteForGood(id: string): boolean {
    if (!WORLD_ID.test(id) || !existsSync(this.deletedPath(id))) return false;
    removeWorldFile(this.deletedPath(id));
    return true;
  }

  closeAll(): void {
    for (const w of this.open.values()) w.close();
    this.open.clear();
  }
}
