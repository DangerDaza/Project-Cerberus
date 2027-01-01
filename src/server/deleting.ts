// Deleting, and putting back.
//
// Nothing here destroys anything except the one address that says "for good".
// A story, a person or a place that is deleted is written down as deleted in
// its world's file and left out of every list from then on (worlddb.ts). A
// whole world that is deleted has its file moved aside (worlds.ts). Either can
// be put back as it was.

import type { Context, Hono } from "hono";
import type { AppState, DeletedWorld, WorldDetail } from "../shared/types.ts";
import type { WorldDb } from "./db/worlddb.ts";
import { BackupError, type Worlds } from "./db/worlds.ts";
import { UserError, type Play } from "./play.ts";

type LastPlayed = AppState["lastPlayed"];

/** "Continue where you left off" must not lead to something that is no longer there. */
export function lastPlayedStillThere(worlds: Worlds, last: LastPlayed): LastPlayed {
  if (!last) return null;
  try {
    const story = worlds.get(last.worldId)?.getStory(last.storyId);
    return story && story.sealed !== 1 ? last : null;
  } catch {
    // Its world can't be read. The list of worlds says so; every other page must still open.
    return null;
  }
}

/** Whether anything is being written in this world right now: a reply, its notes, or the story the app plays. */
export function busyIn(play: Play, world: WorldDb): boolean {
  if (play.second.status(world)?.playing) return true;
  return world.listStories({ sealed: "all" }).some((s) => play.isWriting(world, s.id) || play.notes.isBusy(world, s.id));
}

export interface DeletingDeps {
  worlds: Worlds;
  play: Play;
  /** Also deletes the copies Cerberus made of a world by itself. */
  forgetBackups?: (id: string) => Promise<void>;
  /** The world an address names, or a refusal in plain words. */
  world: (c: Context) => WorldDb;
  /** A whole number from an address. */
  id: (c: Context, name: string) => number;
  fullWorld: (w: WorldDb) => WorldDetail;
  /** Text from what was sent. */
  title: (c: Context) => Promise<string>;
}

export function deletingRoutes(hono: Hono, d: DeletingDeps): void {
  const { worlds, play } = d;

  // ---- a story -------------------------------------------------------------

  /** Give a story another title. */
  hono.put("/api/worlds/:world/stories/:story", async (c) => {
    const w = d.world(c);
    const title = (await d.title(c)).trim();
    if (!title) throw new UserError("Give the story a title.");
    if (!w.renameStory(d.id(c, "story"), title)) throw new UserError("That story doesn't exist in this world.", 404);
    play.nudge(w, d.id(c, "story"));
    return c.json(d.fullWorld(w));
  });

  hono.delete("/api/worlds/:world/stories/:story", (c) => {
    const w = d.world(c);
    const storyId = d.id(c, "story");
    if (!w.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
    if (play.isWriting(w, storyId)) {
      throw new UserError("The narrator is still writing in this story. Wait for it to finish, or press Stop, then delete it.", 409);
    }
    w.setDeleted("stories", storyId, true);
    // Any screen that still has it open is told to look again, and finds it gone.
    play.nudge(w, storyId);
    return c.json(d.fullWorld(w));
  });

  hono.post("/api/worlds/:world/stories/:story/restore", (c) => {
    const w = d.world(c);
    const storyId = d.id(c, "story");
    // Only what the list of deleted things names can be put back: a story nobody may read is not on it.
    if (!w.listDeleted().stories.some((s) => s.id === storyId)) throw new UserError("That story isn't among the deleted ones.", 404);
    w.db.transaction(() => {
      w.setDeleted("stories", storyId, false);
      // A story can't be played without the one you play in it, so they come back with it.
      const player = w.playerOf(storyId);
      if (player !== undefined) w.setDeleted("people", player, false);
    });
    return c.json(d.fullWorld(w));
  });

  // ---- a person --------------------------------------------------------------

  hono.delete("/api/worlds/:world/people/:id", (c) => {
    const w = d.world(c);
    const person = w.getPerson(d.id(c, "id"));
    if (!person) throw new UserError("That person doesn't exist.", 404);
    const played = w.storiesPlayedBy(person.id).filter((s) => !s.deleted);
    const yours = played.find((s) => !s.sealed);
    if (yours) {
      throw new UserError(`${person.name} is who you play in "${yours.title}". A story can't lose the one you play: delete that story first, or keep ${person.name}.`, 409);
    }
    if (played.length > 0) {
      throw new UserError(`${person.name} is who Cerberus plays in the story it keeps beside yours, so ${person.name} can't be deleted.`, 409);
    }
    w.setDeleted("people", person.id, true);
    return c.json(d.fullWorld(w));
  });

  hono.post("/api/worlds/:world/people/:id/restore", (c) => {
    const w = d.world(c);
    const personId = d.id(c, "id");
    if (!w.listDeleted().people.some((p) => p.id === personId)) throw new UserError("That person isn't among the deleted ones.", 404);
    w.setDeleted("people", personId, false);
    return c.json(d.fullWorld(w));
  });

  // ---- a place ---------------------------------------------------------------

  hono.delete("/api/worlds/:world/places/:id", (c) => {
    const w = d.world(c);
    const placeId = d.id(c, "id");
    if (!w.listPlaces().some((p) => p.id === placeId)) throw new UserError("That place doesn't exist.", 404);
    w.setDeleted("places", placeId, true);
    return c.json(d.fullWorld(w));
  });

  hono.post("/api/worlds/:world/places/:id/restore", (c) => {
    const w = d.world(c);
    const placeId = d.id(c, "id");
    if (!w.listDeleted().places.some((p) => p.id === placeId)) throw new UserError("That place isn't among the deleted ones.", 404);
    w.setDeleted("places", placeId, false);
    return c.json(d.fullWorld(w));
  });

  // ---- a whole world -----------------------------------------------------------

  const deletedWorlds = (): { worlds: DeletedWorld[] } => ({ worlds: worlds.deleted() });

  hono.delete("/api/worlds/:world", (c) => {
    const w = d.world(c);
    if (busyIn(play, w)) {
      throw new UserError("Cerberus is still writing in this world: a reply, or the notes on one. Wait a moment, then delete it.", 409);
    }
    try {
      worlds.delete(w.id);
    } catch (err) {
      if (err instanceof BackupError) throw new UserError(err.message, 500);
      throw err;
    }
    return c.json(deletedWorlds());
  });

  hono.get("/api/deleted-worlds", (c) => c.json(deletedWorlds()));

  hono.post("/api/deleted-worlds/:world/restore", (c) => {
    try {
      const w = worlds.putBack(c.req.param("world") ?? "");
      if (!w) throw new UserError("That world isn't among the deleted ones.", 404);
      return c.json(d.fullWorld(w));
    } catch (err) {
      if (err instanceof BackupError) throw new UserError(err.message, 409);
      throw err;
    }
  });

  /** The one thing here that can't be taken back, so the screen asks a second time. */
  hono.delete(
    "/api/deleted-worlds/:world",
    async (c) => {
      const id = c.req.param("world") ?? "";
      if (!worlds.deleteForGood(id)) throw new UserError("That world isn't among the deleted ones.", 404);
      await d.forgetBackups?.(id);
      return c.json(deletedWorlds());
    },
  );
}
