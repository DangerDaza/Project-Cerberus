// What Settings asks about the backups that make themselves, and about the lock on the saved keys.

import type { Context, Hono } from "hono";
import type { KeyLockInfo } from "../shared/backups.ts";
import type { WorldDetail } from "../shared/types.ts";
import type { Backups } from "./backups.ts";
import type { AppDb } from "./db/appdb.ts";
import { clearOldKeys, oldOpenKeys } from "./db/settingsgraph.ts";
import type { WorldDb } from "./db/worlddb.ts";
import { BackupError } from "./db/worlds.ts";
import { UserError } from "./errors.ts";
import { KEPT_FOLDER } from "./keptcopy.ts";
import { listVoiceServices } from "./voice/store.ts";

export interface BackupRouteDeps {
  backups: Backups;
  app: AppDb;
  dataDir: string;
  fullWorld: (w: WorldDb) => WorldDetail;
  /** The folder that was sent. */
  folder: (c: Context) => Promise<string>;
}

export function keyLockInfo(app: AppDb, dataDir: string): KeyLockInfo {
  const { lock } = app.db;
  const { all, open } = app.db.savedKeys();
  const stuck = app.db.stuckKeys();
  return {
    possible: lock.possible,
    keys: all,
    open,
    stuck: [
      ...app.listConnections().filter((c) => stuck.connections.includes(c.id)).map((c) => c.name),
      ...listVoiceServices(app).filter((s) => stuck.voices.includes(s.id)).map((s) => s.name),
    ],
    refused: lock.refused,
    problem: lock.problem,
    older: oldOpenKeys(dataDir, KEPT_FOLDER),
  };
}

export function backupRoutes(hono: Hono, d: BackupRouteDeps): void {
  const { backups } = d;

  hono.get("/api/backups", (c) => c.json(backups.info()));
  hono.post("/api/backups/now", async (c) => c.json(await backups.all()));
  hono.put("/api/backups/second", async (c) => c.json(await backups.choose(await d.folder(c))));

  /** Like any backup it comes back as a new world. Nothing is replaced. */
  hono.post("/api/backups/:world/:file/restore", (c) => {
    try {
      return c.json(d.fullWorld(backups.bringBack(c.req.param("world") ?? "", c.req.param("file") ?? "")));
    } catch (err) {
      if (err instanceof BackupError) throw new UserError(err.message);
      throw err;
    }
  });

  hono.get("/api/keys", (c) => c.json(keyLockInfo(d.app, d.dataDir)));

  /** Takes the keys out of older copies. Only on a press: those copies are the way back to an earlier Cerberus, which will ask for the keys again. */
  hono.post("/api/keys/clear-older", (c) => {
    const failed = clearOldKeys(d.dataDir, KEPT_FOLDER);
    d.app.db.oldIsAsItWas();
    if (failed > 0) throw new UserError(`${failed === 1 ? "One older copy" : `${failed} older copies`} could not be changed. A program may have the file open. Try again after restarting Cerberus.`, 500);
    return c.json(keyLockInfo(d.app, d.dataDir));
  });
}
