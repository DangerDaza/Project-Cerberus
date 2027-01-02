// What works behind every story: the five pieces that come with Cerberus and
// are on from the start. Each is switched in its own row of Settings, under
// Memory. This only reads them, for the bug report, which says first of all
// whether any of them is off.

import type { AppDb } from "./db/appdb.ts";
import { linksRead } from "./links/web.ts";
import { getNewcomers } from "./newcomers/keeping.ts";
import { getBetween } from "./rules/between.ts";

export const CORE_PIECES = [
  { id: "notes", name: "Remember the story", on: (app: AppDb) => app.getNoteTaker().enabled },
  { id: "tracker", name: "Scene tracker", on: (app: AppDb) => app.getTracker().enabled },
  // One line here, two switches in Settings: on while either is.
  { id: "links", name: "Relationships and Inventory", on: linksRead },
  { id: "between", name: "Feelings change over time", on: (app: AppDb) => getBetween(app).on },
  { id: "newcomers", name: "Keep characters the narrator invents", on: getNewcomers },
] as const;

export type CoreId = (typeof CORE_PIECES)[number]["id"];

/** Which of the five are on. */
export type CoreView = Record<CoreId, boolean>;

export const coreView = (app: AppDb): CoreView => Object.fromEntries(CORE_PIECES.map((p) => [p.id, p.on(app)])) as CoreView;
