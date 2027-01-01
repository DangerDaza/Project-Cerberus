// Which world something is being done for.
//
// A request names a world, in its address or beside it (the page of Settings
// says which world it is showing). From then on that world is known for as long
// as the request lasts, with everything it sets going: the reply, the notes
// taken from it, the heads thinking after it. So a world's own settings
// (db/appdb.ts) and its own spells (rulebook/ownspells.ts) can be asked for
// from anywhere, and two worlds that are asked for at once never see each
// other's.

import { AsyncLocalStorage } from "node:async_hooks";
import type { WorldDb } from "./db/worlddb.ts";

const playing = new AsyncLocalStorage<WorldDb>();

/** The world this is being done for, or nothing when it is for no world in particular. One that was closed meanwhile has nothing left to say. */
export const worldNow = (): WorldDb | undefined => {
  const world = playing.getStore();
  return world?.db.isClosed ? undefined : world;
};
/** Everything done in here, and everything it sets going, is of this world. */
export const inWorld = <T>(world: WorldDb, work: () => T): T => playing.run(world, work);
/** Done for no world in particular, whatever world it was asked from. */
export const inNoWorld = <T>(work: () => T): T => playing.exit(work);
/** From here on this world is the one that is played: for tests and tools, which have no request. */
export const enterWorld = (world: WorldDb): void => playing.enterWith(world);
