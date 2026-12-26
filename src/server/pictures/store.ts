// What is set for pictures, and the pictures kept under replies.
//
// Where ComfyUI is and how to draw belong to this PC and are kept with the
// app's other settings. A picture under a reply belongs to the story, so it
// is kept in its world's file and goes along when the world is backed up.
//
// Its table is made when the first picture is kept, and not as an upgrade
// every world file goes through: a world with no pictures stays exactly as it
// was, and one with pictures still opens in a Cerberus that knows none.

import { randomBytes } from "node:crypto";
import { START_JOB, START_WAYS, WAY_KINDS, type PictureJob, type PicturesView, type ScenePicture, type Way, type WayInput } from "../../shared/pictures.ts";
import type { AppDb } from "../db/appdb.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import type { Drawn } from "./comfy.ts";

const ADDRESS = "pictures.address";
const WAYS = "pictures.ways";
const JOB = "pictures.job";

export const getAddress = (app: AppDb): string => app.getSetting<string>(ADDRESS, "");
export const setAddress = (app: AppDb, address: string): void => app.setSetting(ADDRESS, address);

function isWay(v: unknown): v is Way {
  if (!v || typeof v !== "object") return false;
  const w = v as Record<string, unknown>;
  return (WAY_KINDS as readonly unknown[]).includes(w.kind) && ["id", "name", "model", "clip", "vae", "workflow", "before", "avoid"].every((k) => typeof w[k] === "string");
}

export function listWays(app: AppDb): Way[] {
  const saved = app.getSetting<unknown>(WAYS, null);
  const ways = Array.isArray(saved) ? saved.filter(isWay) : [];
  return ways.length > 0 ? ways : START_WAYS.map((w) => ({ ...w }));
}

export const setWays = (app: AppDb, ways: Way[]): void => app.setSetting(WAYS, ways);

/** What is chosen. A way that has gone is replaced by the first there is. */
export function getJob(app: AppDb): PictureJob {
  const saved = { ...START_JOB, ...app.getSetting<Partial<PictureJob>>(JOB, {}) };
  const ways = listWays(app);
  const there = (id: string): string => (ways.some((w) => w.id === id) ? id : ways[0]!.id);
  return { portrait: there(saved.portrait), scene: there(saved.scene), every: Number.isInteger(saved.every) && saved.every > 0 ? saved.every : 0 };
}

export const setJob = (app: AppDb, job: PictureJob): void => app.setSetting(JOB, job);

export function addWay(app: AppDb, input: WayInput): void {
  setWays(app, [...listWays(app), { ...input, id: randomBytes(5).toString("hex") }]);
}

export function changeWay(app: AppDb, id: string, input: WayInput): void {
  const ways = listWays(app);
  if (!ways.some((w) => w.id === id)) throw new UserError("That way to draw doesn't exist.", 404);
  setWays(app, ways.map((w) => (w.id === id ? { ...input, id } : w)));
}

export function removeWay(app: AppDb, id: string): void {
  const ways = listWays(app).filter((w) => w.id !== id);
  if (ways.length === 0) throw new UserError("Keep at least one way to draw.");
  setWays(app, ways);
}

export function picturesView(app: AppDb, outside: boolean): PicturesView {
  const address = getAddress(app);
  const ways = listWays(app);
  return {
    on: address !== "",
    address: outside ? "" : address,
    // Another device picks among them by name. What is in them stays on the PC.
    ways: outside ? ways.map((w) => ({ id: w.id, name: w.name, kind: w.kind, model: "", clip: "", vae: "", workflow: "", before: "", avoid: "" })) : ways,
    job: getJob(app),
  };
}

// ---- pictures under replies ---------------------------------------------------------

interface Row {
  id: number;
  message_id: number;
  words: string;
  way: string;
  width: number;
  height: number;
  older: number;
}

const hasTable = (w: WorldDb): boolean => w.db.get("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'scene_pictures'") !== undefined;

function makeTable(w: WorldDb): void {
  // One picture is shown for each version of a reply. The one it took the place of is kept beside it, not shown.
  w.db.exec(`
    CREATE TABLE IF NOT EXISTS scene_pictures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      story_id INTEGER NOT NULL,
      message_id INTEGER NOT NULL,
      variant_id INTEGER NOT NULL,
      shown INTEGER NOT NULL,
      words TEXT NOT NULL,
      way TEXT NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      bytes BLOB NOT NULL,
      made_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS scene_pictures_story ON scene_pictures (story_id, variant_id);
  `);
}

/** The pictures of a story as it now stands: only those of the version of each reply that is showing. */
export function listPictures(w: WorldDb, storyId: number): ScenePicture[] {
  if (!hasTable(w)) return [];
  return w.db
    .all<Row>(
      `SELECT p.id, p.message_id, p.words, p.way, p.width, p.height,
              (SELECT COUNT(*) FROM scene_pictures o WHERE o.variant_id = p.variant_id AND o.shown = 0) AS older
       FROM scene_pictures p JOIN messages m ON m.id = p.message_id AND m.active_variant_id = p.variant_id
       WHERE p.story_id = ? AND p.shown = 1 AND m.undone_at IS NULL ORDER BY p.message_id`,
      storyId,
    )
    .map((r) => ({ id: r.id, messageId: r.message_id, words: r.words, way: r.way, width: r.width, height: r.height, before: r.older > 0 }));
}

/** The replies of a story that were ever drawn, whichever version of them it was. */
export function everDrawn(w: WorldDb, storyId: number): Set<number> {
  if (!hasTable(w)) return new Set();
  return new Set(w.db.all<{ message_id: number }>("SELECT DISTINCT message_id FROM scene_pictures WHERE story_id = ?", storyId).map((r) => r.message_id));
}

export function pictureBytes(w: WorldDb, storyId: number, id: number): Uint8Array | undefined {
  if (!hasTable(w)) return undefined;
  return w.db.get<{ bytes: Uint8Array }>("SELECT bytes FROM scene_pictures WHERE id = ? AND story_id = ?", id, storyId)?.bytes;
}

export function keepPicture(
  w: WorldDb,
  p: { storyId: number; messageId: number; variantId: number; words: string; way: string; width: number; height: number; drawn: Drawn },
): void {
  makeTable(w);
  w.db.transaction(() => {
    w.db.run("DELETE FROM scene_pictures WHERE variant_id = ? AND shown = 0", p.variantId);
    w.db.run("UPDATE scene_pictures SET shown = 0 WHERE variant_id = ?", p.variantId);
    w.db.run(
      "INSERT INTO scene_pictures (story_id, message_id, variant_id, shown, words, way, width, height, bytes, made_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)",
      p.storyId,
      p.messageId,
      p.variantId,
      p.words,
      p.way,
      p.width,
      p.height,
      p.drawn.bytes,
      new Date().toISOString(),
    );
  });
}

/** Puts the picture before in the place of the one shown, and keeps that one in turn. */
export function swapPicture(w: WorldDb, variantId: number): void {
  if (!hasTable(w) || !w.db.get("SELECT 1 FROM scene_pictures WHERE variant_id = ? AND shown = 0", variantId)) throw new UserError("There is no picture before this one.", 404);
  w.db.run("UPDATE scene_pictures SET shown = 1 - shown WHERE variant_id = ?", variantId);
}

export function removePictures(w: WorldDb, variantId: number): void {
  if (hasTable(w)) w.db.run("DELETE FROM scene_pictures WHERE variant_id = ?", variantId);
}

/** An edited reply is a version of its own. The picture stays under it. */
export function carryPicture(w: WorldDb, fromVariant: number, toVariant: number): void {
  if (!hasTable(w)) return;
  w.db.run(
    `INSERT INTO scene_pictures (story_id, message_id, variant_id, shown, words, way, width, height, bytes, made_at)
     SELECT story_id, message_id, ?, shown, words, way, width, height, bytes, made_at FROM scene_pictures WHERE variant_id = ? AND shown = 1`,
    toVariant,
    fromVariant,
  );
}
