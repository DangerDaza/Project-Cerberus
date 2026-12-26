// What is set for pictures, and the pictures kept under replies.
//
// Where ComfyUI is and how to draw belong to this PC and are kept with the
// app's other settings. A picture under a reply belongs to the story, so it
// is kept in its world's file and goes along when the world is backed up.

import { randomBytes } from "node:crypto";
import { START_JOB, START_WAYS, WAY_KINDS, type PictureJob, type PicturesView, type ScenePicture, type Way, type WayInput } from "../../shared/pictures.ts";
import type { AppDb } from "../db/appdb.ts";
import { fromText, toText, type WorldDb } from "../db/worlddb.ts";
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
  story_id: number;
  message_id: number;
  variant_id: number;
  shown: number;
  words: string;
  way: string;
  width: number;
  height: number;
  made_at: string;
}

// One picture is shown for each version of a reply. The one it took the place of is kept beside it, not shown.

/** The pictures of a story as it now stands: only those of the version of each reply that is showing. */
export function listPictures(w: WorldDb, storyId: number): ScenePicture[] {
  const older = new Set(w.db.all<{ v: number }>("MATCH (n:ScenePicture) WHERE n.story_id = $storyId AND n.shown = 0 RETURN DISTINCT n.variant_id AS v", { storyId }).map((r) => r.v));
  return w.db
    .all<Row>(
      `MATCH (p:ScenePicture), (m:Message) WHERE m.id = p.message_id AND m.active_variant_id = p.variant_id AND p.story_id = $storyId AND p.shown = 1 AND m.undone_at IS NULL
       RETURN p.id AS id, p.message_id AS message_id, p.variant_id AS variant_id, p.words AS words, p.way AS way, p.width AS width, p.height AS height ORDER BY message_id`,
      { storyId },
    )
    .map((r) => ({ id: r.id, messageId: r.message_id, words: r.words, way: r.way, width: r.width, height: r.height, before: older.has(r.variant_id) }));
}

/** The replies of a story that were ever drawn, whichever version of them it was. */
export function everDrawn(w: WorldDb, storyId: number): Set<number> {
  return new Set(w.db.all<{ message_id: number }>("MATCH (n:ScenePicture) WHERE n.story_id = $storyId RETURN DISTINCT n.message_id AS message_id", { storyId }).map((r) => r.message_id));
}

export function pictureBytes(w: WorldDb, storyId: number, id: number): Uint8Array | undefined {
  const kept = w.db.thing<{ story_id: number; bytes: string }>("ScenePicture", id);
  return kept?.story_id === storyId ? fromText(kept.bytes) : undefined;
}

export function keepPicture(
  w: WorldDb,
  p: { storyId: number; messageId: number; variantId: number; words: string; way: string; width: number; height: number; drawn: Drawn },
): void {
  w.db.transaction(() => {
    w.db.removeWhere("ScenePicture", "n.variant_id = $variantId AND n.shown = 0", { variantId: p.variantId });
    w.db.setWhere("ScenePicture", { shown: 0 }, "n.variant_id = $variantId", { variantId: p.variantId });
    w.db.create("ScenePicture", {
      story_id: p.storyId,
      message_id: p.messageId,
      variant_id: p.variantId,
      shown: 1,
      words: p.words,
      way: p.way,
      width: p.width,
      height: p.height,
      bytes: toText(p.drawn.bytes),
      made_at: new Date().toISOString(),
    });
  });
}

/** Puts the picture before in the place of the one shown, and keeps that one in turn. */
export function swapPicture(w: WorldDb, variantId: number): void {
  if (!w.db.get("MATCH (n:ScenePicture) WHERE n.variant_id = $variantId AND n.shown = 0 RETURN n.id AS id LIMIT 1", { variantId })) throw new UserError("There is no picture before this one.", 404);
  w.db.run(["ScenePicture"], "MATCH (n:ScenePicture) WHERE n.variant_id = $variantId SET n.shown = 1 - n.shown", { variantId });
}

export function removePictures(w: WorldDb, variantId: number): void {
  w.db.removeWhere("ScenePicture", "n.variant_id = $variantId", { variantId });
}

/** An edited reply is a version of its own. The picture stays under it. */
export function carryPicture(w: WorldDb, fromVariant: number, toVariant: number): void {
  for (const { id: _id, ...kept } of w.db.things<Row & { bytes: string }>("ScenePicture", "n.variant_id = $fromVariant AND n.shown = 1", { fromVariant })) {
    w.db.create("ScenePicture", { ...kept, variant_id: toVariant });
  }
}
