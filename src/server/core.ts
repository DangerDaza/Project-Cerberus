// The switches of Cerberus Core (shared/core.ts). Every piece keeps its switch
// where it always was, so a piece's own part of Settings and this page can
// never say two things.

import { CORE_PIECES, type CoreId, type CoreView } from "../shared/core.ts";
import type { AppDb } from "./db/appdb.ts";
import { linksRead, setLinks, setThings } from "./links/web.ts";
import { getNewcomers, setNewcomers } from "./newcomers/keeping.ts";
import { getBetween, setBetween } from "./rules/between.ts";

const SWITCH: Record<CoreId, { get: (app: AppDb) => boolean; set: (app: AppDb, on: boolean) => void }> = {
  notes: { get: (app) => app.getNoteTaker().enabled, set: (app, on) => app.setNoteTaker({ ...app.getNoteTaker(), enabled: on }) },
  tracker: { get: (app) => app.getTracker().enabled, set: (app, on) => app.setTracker({ ...app.getTracker(), enabled: on }) },
  // One piece here, two switches in Settings (Relationships and Inventory): on while either is, and turned together.
  links: {
    get: linksRead,
    set: (app, on) => {
      setLinks(app, on);
      setThings(app, on);
    },
  },
  between: { get: (app) => getBetween(app).on, set: (app, on) => void setBetween(app, { on }) },
  newcomers: { get: getNewcomers, set: setNewcomers },
};

/** The pieces that were on when all of them were switched off at once. */
const WERE_ON = "core.wereOn";

export function coreView(app: AppDb): CoreView {
  const on = Object.fromEntries(CORE_PIECES.map((p) => [p.id, SWITCH[p.id].get(app)])) as CoreView["on"];
  return { on, any: Object.values(on).some(Boolean) };
}

export function switchCore(app: AppDb, piece: CoreId, on: boolean): CoreView {
  SWITCH[piece].set(app, on);
  return coreView(app);
}

/** All of them off, or back to how they were before that. */
export function switchAllCore(app: AppDb, on: boolean): CoreView {
  const now = coreView(app);
  if (now.any === on) return now;
  if (!on) app.setSetting(WERE_ON, CORE_PIECES.map((p) => p.id).filter((id) => now.on[id]));
  const were = app.getSetting<unknown>(WERE_ON, null);
  const back = Array.isArray(were) && were.length > 0 ? were : CORE_PIECES.map((p) => p.id);
  for (const { id } of CORE_PIECES) SWITCH[id].set(app, on && back.includes(id));
  return coreView(app);
}
